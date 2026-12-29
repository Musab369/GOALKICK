'use strict';
const normalize = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/ø/gi, 'o').replace(/[^a-z0-9 ]+/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

const nameTokens = s => normalize(s).split(' ').filter(t => t && !['jr', 'junior'].includes(t));

// The provider searches by a single name, so use the most distinctive one.
const searchTerm = name => {
  const tokens = nameTokens(name);
  return tokens.reverse().find(t => t.length >= 3) || '';
};

function score(query, candidate) {
  const wanted = nameTokens(query);
  const full = new Set(nameTokens(`${candidate.name} ${candidate.firstName || ''} ${candidate.lastName || ''}`));
  if (!wanted.length) return 0;
  const hits = wanted.filter(t => full.has(t)).length / wanted.length;
  return hits + (normalize(candidate.name) === normalize(query) ? 1 : 0);
}

const rank = (query, list) => list.map(p => ({ ...p, score: score(query, p) }))
  .filter(p => p.score > 0).sort((a, b) => b.score - a.score);

// Club names differ between providers ("Manchester City FC" vs "Manchester City").
const teamKey = name => normalize(name).split(' ')
  .filter(t => !['fc', 'cf', 'afc', 'sc', 'club', 'de', 'cd'].includes(t)).join(' ');

module.exports = { normalize, nameTokens, searchTerm, rank, teamKey };
