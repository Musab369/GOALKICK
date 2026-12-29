'use strict';
// API-Football v3. Errors can arrive with HTTP 200 inside `errors`.
const config = require('../config/apiConfig');
const { getJson, UpstreamError, block } = require('../utils/upstream');
const { cached } = require('../utils/cache');

const SOURCE = 'api1';

async function call(path, params) {
  if (!config.api1.key) throw new UpstreamError('not_configured', SOURCE);
  const url = `${config.api1.baseUrl}${path}?${new URLSearchParams(params)}`;
  const body = await getJson(SOURCE, url, { 'x-apisports-key': config.api1.key });
  const errors = body.errors && !Array.isArray(body.errors) ? body.errors : {};
  if (errors.plan) throw new UpstreamError('plan', SOURCE);
  if (errors.rateLimit || errors.requests) {
    block(SOURCE, errors.requests ? 3600_000 : 60_000);
    throw new UpstreamError('rate_limit', SOURCE);
  }
  if (errors.token || errors.access) throw new UpstreamError('auth', SOURCE);
  if (Object.keys(errors).length || !Array.isArray(body.response)) throw new UpstreamError('bad_response', SOURCE);
  return body.response;
}

const LIVE = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'INT', 'LIVE']);
const DONE = new Set(['FT', 'AET', 'PEN']);
const OFF = new Set(['PST', 'CANC', 'ABD', 'SUSP', 'AWD', 'WO']);
const toStatus = s => LIVE.has(s) ? 'LIVE' : DONE.has(s) ? 'FINISHED' : OFF.has(s) ? 'POSTPONED' : 'SCHEDULED';

const team = t => ({ id: String(t.id), name: t.name, logo: t.logo || null });

const person = p => p?.name ? { id: p.id ?? null, name: p.name } : null;
const event = e => ({
  minute: e.time?.elapsed ?? null, extra: e.time?.extra ?? null, teamId: String(e.team?.id),
  type: String(e.type || '').toLowerCase(), detail: e.detail || null, note: e.comments || null,
  player: person(e.player), assist: person(e.assist)
});
const squadPlayer = ({ player: p }) => ({ id: p.id ?? null, name: p.name, number: p.number ?? null, position: p.pos || null, grid: p.grid || null });
const lineup = l => ({
  teamId: String(l.team.id), formation: l.formation || null,
  players: (l.startXI || []).map(squadPlayer),
  substitutes: (l.substitutes || []).map(squadPlayer)
});

function normalizeFixture(f) {
  const status = toStatus(f.fixture.status.short);
  return {
    matchId: `af-${f.fixture.id}`,
    homeTeam: team(f.teams.home),
    awayTeam: team(f.teams.away),
    leagueId: f.league?.id ?? null,
    competition: f.league?.name || null,
    competitionLogo: f.league?.logo || null,
    status,
    events: Array.isArray(f.events) ? f.events.map(event) : undefined,
    minute: status === 'LIVE' ? f.fixture.status.elapsed ?? null : null,
    score: { home: f.goals?.home ?? null, away: f.goals?.away ?? null },
    startTime: new Date(f.fixture.date).toISOString()
  };
}

const profile = ({ player: p }) => ({
  playerId: String(p.id), name: p.name, firstName: p.firstname, lastName: p.lastname,
  position: p.position || null, nationality: p.nationality || null, age: p.age ?? null
});

const fixtures = async params => (await call('/fixtures', params)).map(normalizeFixture);

// A plan restriction will not change within minutes: remember it instead of spending quota.
async function planAware(feature, run) {
  const probe = await cached(`api1:restricted:${feature}`, config.ttl.restricted, async () => {
    try { await run.probe(); return false; }
    catch (e) { if (e.kind === 'plan') return true; throw e; }
  });
  if (probe.value) throw new UpstreamError('plan', SOURCE);
}

module.exports = {
  searchProfiles: async term => (await call('/players/profiles', { search: term })).map(profile),
  getProfile: async id => (await call('/players/profiles', { player: id })).map(profile)[0] || null,
  // Teams whose current squad contains the player: normally the club and the national team.
  getPlayerTeams: async id => (await call('/players/squads', { player: id })).map(r => team(r.team)),
  getTeam: async id => {
    const [r] = await call('/teams', { id });
    return r ? { ...team(r.team), national: Boolean(r.team.national) } : null;
  },
  getEvents: async id => (await call('/fixtures/events', { fixture: id })).map(event),
  getLineups: async id => (await call('/fixtures/lineups', { fixture: id })).map(lineup),
  getStatistics: async id => (await call('/fixtures/statistics', { fixture: id })).map(r => ({
    teamId: String(r.team.id),
    values: Object.fromEntries((r.statistics || []).map(s => [s.type, s.value]))
  })),
  getRatings: async id => (await call('/fixtures/players', { fixture: id })).map(r => ({
    teamId: String(r.team.id),
    players: (r.players || []).map(({ player: p, statistics: [s = {}] = [] }) => ({
      id: p.id ?? null, name: p.name, number: s.games?.number ?? null, position: s.games?.position || null,
      minutes: s.games?.minutes ?? null, substitute: Boolean(s.games?.substitute), rating: Number(s.games?.rating) || null,
      goals: s.goals?.total || 0, assists: s.goals?.assists || 0
    }))
  })),
  getLeagueTeams: async (league, season) => (await call('/teams', { league, season })).map(r => team(r.team)),
  getTeamLeagues: async id => (await call('/leagues', { team: id, current: 'true' })).map(r => ({
    name: r.league.name, type: r.league.type || null, logo: r.league.logo || null, country: r.country?.name || null
  })),
  // `next` / `last` are unavailable on some plans.
  async getTeamFixtures(teamId, direction) {
    let result;
    const load = async () => { result = await fixtures({ team: teamId, [direction]: 10 }); };
    await planAware(direction, { probe: load });
    if (!result) await load();
    return result;
  },
  getFixturesByDate: date => fixtures({ date }),
  getLiveFixtures: () => fixtures({ live: 'all' }),
  normalizeFixture
};
