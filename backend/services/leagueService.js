'use strict';
// League information from API Ninjas, live scores from API-Football.
const config = require('../config/apiConfig');
const LEAGUES = require('../config/leagues');
const api1 = require('./footballApi1');
const api2 = require('./footballApi2');
const { dedupe, sameMatch } = require('./matchService');
const { cached } = require('../utils/cache');
const { findLogo } = require('../utils/logos');
const { teamKey } = require('../utils/playerMatcher');
const { warnings } = require('../utils/responseFormatter');
const { AppError } = require('../utils/errors');

const DAY = 86400_000;
const time = m => new Date(m.startTime).getTime();
const seasonFor = league => {
  const now = new Date();
  return league.calendarYear || now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
};

async function attempt(errors, key, ttl, load) {
  try { return (await cached(key, ttl, load)).value; }
  catch (e) { errors.push(e); return null; }
}

// Providers spell some clubs differently, so also accept same kickoff plus one matching side.
const sameGame = (a, b) => sameMatch(a, b) || (Math.abs(time(a) - time(b)) < 15 * 60_000
  && (teamKey(a.homeTeam.name) === teamKey(b.homeTeam.name) || teamKey(a.awayTeam.name) === teamKey(b.awayTeam.name)));

const logoUrl = league => `https://media.api-sports.io/football/leagues/${league.id1}.png`;

async function get(code) {
  const league = LEAGUES.find(l => l.code === code);
  if (!league) throw new AppError(404, 'UNKNOWN_LEAGUE', 'That league is not available.');
  const errors = [];
  const season = seasonFor(league);

  const [schedule, today, table] = await Promise.all([
    attempt(errors, `api2:season:${code}:${season}`, 3 * 3600, () => api2.getSeasonMatches(code, season)),
    attempt(errors, `api2:today:${code}`, 10 * 60, () => api2.getTodayMatches(code)),
    attempt(errors, `api2:table:${code}:${season}`, 3600, () => api2.getStandings(code, season))
  ]);

  let matches = dedupe([...(today || []), ...(schedule || [])]);

  if (!schedule) {
    // Backup: API-Football's three-day window, shared by every league.
    for (const offset of [-1, 0, 1]) {
      const date = new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
      const list = await attempt(errors, `api1:date:${date}`, config.ttl.fixtures, () => api1.getFixturesByDate(date));
      if (list) matches = dedupe([...list.filter(m => m.leagueId === league.id1), ...matches]);
    }
  }

  // Yesterday's games from API-Football: only these IDs can open ratings, scorers and statistics.
  const yesterday = new Date(Date.now() - DAY).toISOString().slice(0, 10);
  const played = (await attempt(errors, `api1:date:${yesterday}`, 3600, () => api1.getFixturesByDate(yesterday)) || [])
    .filter(m => m.leagueId === league.id1);
  matches = [...played, ...matches.filter(m => !played.some(p => sameGame(p, m)))];

  // Today's IDs let line-ups be opened before kick-off.
  const todayDate = new Date().toISOString().slice(0, 10);
  const todays = (await attempt(errors, `api1:date:${todayDate}`, 30 * 60, () => api1.getFixturesByDate(todayDate)) || [])
    .filter(m => m.leagueId === league.id1);
  matches = [...todays, ...matches.filter(m => !todays.some(t => t.matchId === m.matchId || sameGame(t, m)))];

  // Save quota: ask for live scores only when a game could be in progress.
  const mayBeLive = !schedule?.length || matches.some(m => {
    const since = Date.now() - time(m);
    return m.status === 'LIVE' || (m.status === 'SCHEDULED' && since > -10 * 60_000 && since < 3.5 * 3600_000);
  });
  if (mayBeLive) {
    const all = await attempt(errors, 'api1:live', config.ttl.live, () => api1.getLiveFixtures());
    const live = (all || []).filter(m => m.leagueId === league.id1);
    // A cached list can still say "live" after full time; the live request is the authority.
    matches = [...live, ...matches.filter(m => !(all && m.status === 'LIVE') && !live.some(l => sameGame(l, m)))];
  }

  // Team lists change once a season. Free API-Football keys cannot read the current one,
  // so use a recent season that they can. A logo failure never breaks the page.
  const logoSeason = Number(process.env.LOGO_SEASON) || 2024;
  const clubs = await attempt([], `api1:logos:${league.id1}:${logoSeason}`, 7 * 86400,
    () => api1.getLeagueTeams(league.id1, logoSeason)) || [];
  // Fixtures from API-Football already carry logos, which also covers newly promoted clubs.
  const known = [...clubs];
  for (const m of matches) {
    for (const t of [m.homeTeam, m.awayTeam]) {
      if (t.logo && !known.some(k => teamKey(k.name) === teamKey(t.name))) known.push(t);
    }
  }
  const withLogo = t => ({ ...t, logo: t.logo || findLogo(t.name, known) });
  matches = matches.map(m => ({ ...m, homeTeam: withLogo(m.homeTeam), awayTeam: withLogo(m.awayTeam) }));

  return {
    league: { code, logo: logoUrl(league), name: league.name, country: league.country, season },
    live: matches.filter(m => m.status === 'LIVE'),
    upcoming: matches.filter(m => m.status === 'SCHEDULED' && time(m) > Date.now() - 3.5 * 3600_000)
      .sort((a, b) => time(a) - time(b)).slice(0, 30),
    recent: matches.filter(m => m.status === 'FINISHED').sort((a, b) => time(b) - time(a)).slice(0, 30),
    standings: (table || []).map(r => ({ ...r, logo: findLogo(r.team, known) })),
    warnings: warnings(errors)
  };
}

module.exports = { get, list: () => LEAGUES.map(l => ({ code: l.code, name: l.name, country: l.country, logo: logoUrl(l) })) };
