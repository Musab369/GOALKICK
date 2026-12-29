'use strict';
// Everything the live panel needs for one match in play.
const config = require('../config/apiConfig');
const api1 = require('./footballApi1');
const { cached } = require('../utils/cache');
const { warnings } = require('../utils/responseFormatter');
const { AppError } = require('../utils/errors');

const day = offset => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);
const FINAL = 12 * 3600;

// Only today's matches, matches in play and yesterday's results, so arbitrary IDs cannot use up the quota.
async function locate(matchId) {
  const found = /^af-(\d{1,12})$/.exec(matchId);
  if (!found) throw new AppError(400, 'INVALID_MATCH_ID', 'Details are not available for that match.');
  const sources = [
    [`api1:date:${day(-1)}`, 3600, () => api1.getFixturesByDate(day(-1))],
    ['api1:live', config.ttl.live, () => api1.getLiveFixtures()],
    [`api1:date:${day(0)}`, config.ttl.fixtures, () => api1.getFixturesByDate(day(0))]
  ];
  let failed = false;
  for (const [key, ttl, load] of sources) {
    try {
      const { value, stale } = await cached(key, ttl, load);
      const match = value.find(m => m.matchId === matchId && ['LIVE', 'FINISHED', 'SCHEDULED'].includes(m.status));
      if (match) return { id: found[1], match, stale, finished: match.status === 'FINISHED' };
    } catch { failed = true; }
  }
  if (failed) throw new AppError(503, 'DATA_UNAVAILABLE', 'Match data is temporarily unavailable.');
  throw new AppError(404, 'NOT_AVAILABLE', 'Details for this match are no longer available.');
}

// A plan restriction is remembered (and reported) instead of being requested again and again.
async function optional(notes, errors, label, key, ttl, load) {
  try {
    const { value } = await cached(key, ttl, async () => {
      try { return await load(); }
      catch (e) { if (e.kind === 'plan') return 'restricted'; throw e; }
    });
    if (value !== 'restricted') return value;
    notes.push(`Your data plan does not include ${label} for this match.`);
  } catch (e) { errors.push(e); }
  return [];
}

// Fetched only when the Stats tab is open, because it costs a request of its own.
async function statistics(matchId) {
  const { id, finished } = await locate(matchId);
  const notes = [], errors = [];
  const teams = await optional(notes, errors, 'statistics', `api1:stats:${id}:${finished}`,
    finished ? FINAL : 180, () => api1.getStatistics(id));
  return { statistics: teams, warnings: [...notes, ...warnings(errors)] };
}

async function details(matchId) {
  const { id, match, stale, finished } = await locate(matchId);
  const notes = [], errors = [];
  const upcoming = match.status === 'SCHEDULED';
  const ttl = finished ? FINAL : config.ttl.live;
  // The live request normally includes events, which costs nothing extra.
  const events = upcoming ? [] : match.events || await optional(notes, errors, 'match events', `api1:events:${id}:${finished}`, ttl, () => api1.getEvents(id));
  const lineups = await optional(notes, errors, 'line-ups', `api1:lineups:${id}:${finished}`,
    finished ? FINAL : upcoming ? 5 * 60 : 10 * 60, () => api1.getLineups(id)); // announced shortly before kick-off
  const ratings = finished
    ? await optional(notes, errors, 'player ratings', `api1:ratings:${id}`, FINAL, () => api1.getRatings(id)) : [];

  const { events: _, ...summary } = match;
  return { match: summary, events, lineups, ratings, stale, warnings: [...notes, ...warnings(errors)] };
}

module.exports = { details, statistics };
