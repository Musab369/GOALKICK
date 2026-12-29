'use strict';
// API Ninjas Football. Returns plain arrays; some fields are premium-only strings.
const config = require('../config/apiConfig');
const { getJson, UpstreamError } = require('../utils/upstream');

const SOURCE = 'api2';

async function call(path, params) {
  if (!config.api2.key) throw new UpstreamError('not_configured', SOURCE);
  const url = `${config.api2.baseUrl}${path}?${new URLSearchParams(params)}`;
  const body = await getJson(SOURCE, url, { 'X-Api-Key': config.api2.key });
  if (!Array.isArray(body)) throw new UpstreamError('bad_response', SOURCE);
  return body;
}

const STATUS = { scheduled: 'SCHEDULED', delayed: 'SCHEDULED', in_progress: 'LIVE', final: 'FINISHED',
  postponed: 'POSTPONED', canceled: 'POSTPONED', suspended: 'POSTPONED' };
// Premium-only values arrive as explanatory text; treat those as unknown.
const number = v => typeof v === 'number' ? v : null;
const team = t => ({ id: t.team_id, name: t.name, logo: null });

const LEAGUES = { epl: 'Premier League', laliga: 'La Liga', bundesliga: 'Bundesliga', seriea: 'Serie A', ligue1: 'Ligue 1',
  ucl: 'UEFA Champions League', uel: 'UEFA Europa League', uecl: 'UEFA Conference League', mls: 'MLS',
  saudiproleague: 'Saudi Pro League', brasileirao: 'Brasileirão', worldcup: 'FIFA World Cup', friendlies: 'International Friendlies',
  nationsleague: 'UEFA Nations League', euro: 'UEFA Euro', copaamerica: 'Copa América' };

function normalizeMatch(m) {
  return {
    matchId: `an-${m.game_id}`,
    homeTeam: team(m.home_team),
    awayTeam: team(m.away_team),
    competition: m.league ? LEAGUES[m.league] || m.league : null,
    competitionLogo: null,
    status: STATUS[m.status] || 'SCHEDULED',
    minute: null,
    score: { home: number(m.home_score), away: number(m.away_score) },
    startTime: m.start_time ? new Date(m.start_time).toISOString() : null
  };
}

// A name search requires a league, so try the leagues where followed stars are most likely to play.
const SEARCH_LEAGUES = ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1', 'mls', 'saudiproleague', 'brasileirao'];

async function playersByName(name) {
  const results = await Promise.allSettled(SEARCH_LEAGUES.map(league => call('/soccerplayers', { league, name })));
  const answered = results.filter(r => r.status === 'fulfilled');
  if (!answered.length) throw results[0].reason;
  return [...new Map(answered.flatMap(r => r.value).map(p => [p.player_id, p])).values()];
}

module.exports = {
  searchPlayers: async name => (await playersByName(name)).map(p => ({
    playerId: p.player_id, name: p.name, firstName: p.first_name, lastName: p.last_name,
    position: { G: 'Goalkeeper', D: 'Defender', M: 'Midfielder', F: 'Attacker' }[p.position] || null,
    nationality: p.nationality || null,
    team: p.team ? team(p.team) : null
  })),
  getPlayer: async id => {
    const [p] = await call('/soccerplayers', { player_id: id });
    return p ? { playerId: p.player_id, name: p.name, position: p.position, nationality: p.nationality || null,
      team: p.team ? team(p.team) : null } : null;
  },
  findTeams: async name => (await call('/soccerclubs', { team: name })).filter(c => c.gender !== 'women')
    .map(c => ({ id: c.team_id, name: c.name, logo: null, national: c.team_type === 'national' })),
  getTeamMatches: async teamId => (await call('/soccermatches', { team: teamId })).map(normalizeMatch),
  normalizeMatch,
  // The free plan returns 50 matches a page.
  async getSeasonMatches(league, season) {
    const all = [];
    for (let page = 0; page < 12; page++) {
      const rows = await call('/soccermatches', { league, season, offset: page * 50 });
      all.push(...rows);
      if (rows.length < 50) break;
    }
    return all.map(normalizeMatch);
  },
  getTodayMatches: async league => (await call('/soccermatches', { league })).map(normalizeMatch),
  getStandings: async (league, season) => (await call('/soccerstandings', { league, season })).map(r => ({
    rank: r.group_rank ?? r.conference_rank ?? r.league_rank ?? null,
    group: r.group || r.conference || null,
    team: r.team?.name || 'Unknown team',
    played: r.games_played ?? null, won: r.wins ?? null, drawn: r.draws ?? null, lost: r.losses ?? null,
    goalDifference: r.goal_difference ?? null, points: r.points ?? null,
    qualification: r.qualification || null
  })).sort((a, b) => String(a.group).localeCompare(String(b.group)) || a.rank - b.rank)
};
