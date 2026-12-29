'use strict';
const { normalize, teamKey } = require('./playerMatcher');

// Spellings that differ completely between providers.
const ALIASES = { wolves: 'wolverhampton wanderers', 'bayern munich': 'bayern munchen', spurs: 'tottenham', psg: 'paris saint germain' };
// Words that can be left out of a club name without meaning a different club.
const OPTIONAL = new Set(['united', 'city', 'hotspur', 'wanderers', 'albion', 'town', 'calcio', 'milan', 'bilbao', 'balompie',
  'ac', 'as', 'acf', 'bc', 'ss', 'ssc', 'rc', 'rcd', 'ud', 'sv', 'fsv', 'vfl', 'vfb', 'tsg', 'bsc', 'ogc', 'losc', 'stade', '1', '1899', '04', '05']);

const keyOf = name => ALIASES[teamKey(name)] || teamKey(name) || normalize(name);

// Returns a logo only when exactly one club fits; a missing logo is better than a wrong one.
function findLogo(name, teams) {
  const key = keyOf(name);
  let found = teams.filter(t => keyOf(t.name) === key);
  if (!found.length) {
    found = teams.filter(t => {
      const [short, long] = [key.split(' '), keyOf(t.name).split(' ')].sort((a, b) => a.length - b.length);
      return short.every(w => long.includes(w)) && long.every(w => short.includes(w) || OPTIONAL.has(w));
    });
  }
  return found.length === 1 ? found[0].logo : null;
}

module.exports = { findLogo };
