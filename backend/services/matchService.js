'use strict';
// Fetches fixtures for one team, choosing whichever provider can answer.
const config = require('../config/apiConfig');
const api1 = require('./footballApi1');
const api2 = require('./footballApi2');
const { cached } = require('../utils/cache');
const { teamKey } = require('../utils/playerMatcher');

const DAY = 86400_000;
const isoDay = offset => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

// Two providers describe one game with different IDs, so match on teams and time.
function sameMatch(a, b) {
  return teamKey(a.homeTeam.name) === teamKey(b.homeTeam.name)
    && teamKey(a.awayTeam.name) === teamKey(b.awayTeam.name)
    && Math.abs(new Date(a.startTime) - new Date(b.startTime)) < 0.75 * DAY;
}

const RANK = { LIVE: 3, FINISHED: 2, POSTPONED: 1, SCHEDULED: 0 };

// Keeps the most advanced state and fills any gaps from the duplicate.
function dedupe(matches) {
  const out = [];
  for (const m of matches) {
    const i = out.findIndex(o => o.matchId === m.matchId || sameMatch(o, m));
    if (i < 0) { out.push(m); continue; }
    const [main, other] = RANK[m.status] > RANK[out[i].status] ? [m, out[i]] : [out[i], m];
    out[i] = {
      ...main,
      competition: main.competition || other.competition,
      homeTeam: { ...main.homeTeam, logo: main.homeTeam.logo || other.homeTeam.logo },
      awayTeam: { ...main.awayTeam, logo: main.awayTeam.logo || other.awayTeam.logo },
      score: { home: main.score.home ?? other.score.home, away: main.score.away ?? other.score.away }
    };
  }
  return out;
}

async function attempt(errors, key, ttl, load) {
  try {
    const { value, stale } = await cached(key, ttl, load);
    if (stale) errors.push({ source: key.startsWith('api2') ? 'api2' : 'api1', kind: 'bad_response' });
    return value;
  } catch (e) { errors.push(e); return null; }
}

const involves = (match, id) => match.homeTeam.id === String(id) || match.awayTeam.id === String(id);

// team = { api1, api2, name }
async function fixturesForTeam(team) {
  const errors = [];
  const found = [];
  let needsFallback = !team.api1;

  if (team.api1) {
    for (const direction of ['next', 'last']) {
      const list = await attempt(errors, `api1:${direction}:${team.api1}`, config.ttl.fixtures,
        () => api1.getTeamFixtures(team.api1, direction));
      if (list) found.push(...list); else needsFallback = true;
    }
    if (errors.some(e => e.kind === 'plan')) {
      // One request per day covers every team, so this is shared by all users.
      for (const offset of [-1, 0, 1]) {
        const date = isoDay(offset);
        const list = await attempt(errors, `api1:date:${date}`, config.ttl.fixtures, () => api1.getFixturesByDate(date));
        if (list) found.push(...list.filter(m => involves(m, team.api1)));
      }
    }
  }

  let covered = !needsFallback;
  if (needsFallback && team.api2) {
    const list = await attempt(errors, `api2:team:${team.api2}`, config.ttl.fixtures, () => api2.getTeamMatches(team.api2));
    if (list) { found.push(...list); covered = true; }
  }

  let matches = dedupe(found);

  // Spend a live request only when one of this team's games could be in progress.
  const inPlayWindow = m => {
    const since = Date.now() - new Date(m.startTime);
    return m.status === 'LIVE' || (m.status === 'SCHEDULED' && since > -10 * 60_000 && since < 3.5 * 3600_000);
  };
  if (team.api1 && matches.some(inPlayWindow)) {
    const live = await attempt(errors, 'api1:live', config.ttl.live, () => api1.getLiveFixtures());
    if (live) matches = dedupe([...live.filter(m => involves(m, team.api1)), ...matches]);
  }

  // A "plan" restriction that the fallback covered is expected, not a problem to report.
  return { matches, errors: errors.filter(e => !(covered && e.kind === 'plan')) };
}

module.exports = { fixturesForTeam, dedupe, sameMatch };
