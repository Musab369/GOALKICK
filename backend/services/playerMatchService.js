'use strict';
// The discovery engine: favourites -> current teams -> fixtures -> one feed.
const config = require('../config/apiConfig');
const players = require('./playerService');
const { fixturesForTeam, dedupe, sameMatch } = require('./matchService');
const api1 = require('./footballApi1');
const { cached } = require('../utils/cache');
const { teamKey } = require('../utils/playerMatcher');
const { warnings } = require('../utils/responseFormatter');

async function collect(playerList) {
  const teams = new Map(); // one entry per team, even when several favourites share it
  const notices = [];
  const errors = [];

  for (const p of playerList) {
    for (const type of ['club', 'national']) {
      const t = p.teams[type];
      if (!t) {
        notices.push(`No current ${type === 'club' ? 'club' : 'national team'} is listed for ${p.playerName}.`);
        continue;
      }
      const key = `${type}:${teamKey(t.name)}`;
      if (!teams.has(key)) teams.set(key, { ...t, type, players: [] });
      teams.get(key).players.push(p.playerName);
    }
  }

  const all = [];
  // Sequential on purpose: free plans allow only a few requests per minute.
  for (const team of teams.values()) {
    const result = await fixturesForTeam(team);
    errors.push(...result.errors);
    for (const m of result.matches) all.push({ ...m, favouritePlayers: team.players, teamTypes: [team.type] });
  }

  const merged = dedupe(all).map(m => {
    const twins = all.filter(o => o.matchId === m.matchId || sameMatch(m, o));
    return {
      ...m,
      favouritePlayers: [...new Set(twins.flatMap(o => o.favouritePlayers))],
      teamTypes: [...new Set(twins.flatMap(o => o.teamTypes))]
    };
  });
  return { matches: merged, warnings: [...warnings(errors), ...new Set(notices)] };
}

async function forUser(user) {
  const favourites = await players.listFavourites(user);
  const loaded = [];
  const failed = [];
  for (const f of favourites) {
    try { loaded.push(await players.getPlayer(f.playerId)); }
    catch { failed.push(`Details for ${f.playerName} could not be loaded right now.`); }
  }
  const feed = await collect(loaded);
  return { ...feed, players: loaded, warnings: [...failed, ...feed.warnings] };
}

async function forPlayer(id) {
  return collect([await players.getPlayer(id)]);
}

const time = m => new Date(m.startTime).getTime();
const select = {
  live: list => list.filter(m => m.status === 'LIVE'),
  upcoming: list => list.filter(m => m.status === 'SCHEDULED' && time(m) > Date.now() - 3.5 * 3600_000)
    .sort((a, b) => time(a) - time(b)).slice(0, 30),
  recent: list => list.filter(m => m.status === 'FINISHED').sort((a, b) => time(b) - time(a)).slice(0, 30),
  national: list => list.filter(m => m.teamTypes.includes('national')),
  // Live first, then upcoming, then results.
  feed: list => [...select.live(list), ...select.upcoming(list),
    ...list.filter(m => m.status === 'POSTPONED'), ...select.recent(list)]
};

async function leagues(user) {
  const feed = await forUser(user);
  const found = new Map();
  for (const p of feed.players) {
    for (const t of [p.teams.club, p.teams.national]) {
      if (!t?.api1) continue;
      try {
        const { value } = await cached(`leagues:${t.api1}`, config.ttl.league, () => api1.getTeamLeagues(t.api1));
        value.forEach(l => found.set(l.name, l));
      } catch { /* fixtures below still name their competitions */ }
    }
  }
  for (const m of feed.matches) {
    if (m.competition && !found.has(m.competition))
      found.set(m.competition, { name: m.competition, type: null, logo: m.competitionLogo, country: null });
  }
  return { leagues: [...found.values()], warnings: feed.warnings };
}

module.exports = { forUser, forPlayer, leagues, select };
