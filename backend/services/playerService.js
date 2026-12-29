'use strict';
const config = require('../config/apiConfig');
const api1 = require('./footballApi1');
const api2 = require('./footballApi2');
const store = require('../utils/store');
const { cached } = require('../utils/cache');
const { searchTerm, rank, teamKey } = require('../utils/playerMatcher');
const { AppError } = require('../utils/errors');

// IDs are "<number>" (API-Football) or "soccer-p-..." (API Ninjas).
const isValidId = id => /^(\d{1,10}|soccer-p-[a-z0-9]{4,40})$/.test(id);

function unavailable(errors) {
  if (errors.some(e => e.kind === 'rate_limit'))
    return new AppError(429, 'UPSTREAM_RATE_LIMIT', 'The football data limit has been reached. Try again later.');
  return new AppError(503, 'DATA_UNAVAILABLE', 'Football data is temporarily unavailable.');
}

async function search(name) {
  const term = searchTerm(name);
  if (!term) throw new AppError(400, 'INVALID_NAME', 'Enter at least 3 letters of the player\'s name.');
  const errors = [];
  let answered = false;
  for (const [key, load] of [
    [`search:1:${term}`, () => api1.searchProfiles(term)],
    [`search:2:${term}`, () => api2.searchPlayers(term)]
  ]) {
    try {
      const { value } = await cached(key, config.ttl.player, load);
      answered = true;
      const players = rank(name, value).slice(0, 10).map(({ score, team, ...p }) => ({ ...p, score, club: team?.name || null }));
      if (players.length) return players;
    } catch (e) { errors.push(e); }
  }
  if (!answered) throw unavailable(errors);
  return [];
}

async function teamsFromApi1(id) {
  const player = await api1.getProfile(id);
  if (!player) return null;
  let squads;
  try { squads = await api1.getPlayerTeams(id); }
  catch (error) {
    // Fall back to the second provider, only on an unambiguous name match.
    const fullName = `${player.firstName || ''} ${player.lastName || ''}`.trim() || player.name;
    const matches = await api2.searchPlayers(searchTerm(fullName)).catch(() => []);
    const same = rank(player.name, matches).filter(p => p.score >= 1 && p.nationality === player.nationality);
    if (same.length !== 1) throw error;
    const other = await teamsFromApi2(same[0].playerId);
    return { player, club: other.club, national: other.national, source: 'api2' };
  }
  const teams = [];
  for (const t of squads) {
    const { value } = await cached(`team:1:${t.id}`, config.ttl.league, () => api1.getTeam(t.id));
    if (value) teams.push(value);
  }
  return { player, club: teams.find(t => !t.national) || null, national: teams.find(t => t.national) || null };
}

// Find the same team in the other provider, so its fixtures can be used as a fallback.
async function api2Team(team, national) {
  if (!team) return null;
  try {
    const { value } = await cached(`team:2:${teamKey(team.name)}:${national}`, config.ttl.league,
      () => api2.findTeams(team.name));
    const same = value.filter(t => t.national === national);
    return same.find(t => teamKey(t.name) === teamKey(team.name)) || (same.length === 1 ? same[0] : null);
  } catch { return null; }
}

async function teamsFromApi2(id) {
  const player = await api2.getPlayer(id);
  if (!player) return null;
  let national = null;
  if (player.nationality) {
    const teams = await api2.findTeams(player.nationality);
    national = teams.find(t => t.national && teamKey(t.name) === teamKey(player.nationality)) || null;
  }
  return { player, club: player.team, national };
}

async function getPlayer(id) {
  if (!isValidId(id)) throw new AppError(400, 'INVALID_PLAYER_ID', 'That player ID is not valid.');
  const fromApi2 = id.startsWith('soccer-p-');
  let result;
  try {
    result = await cached(`player:${id}`, config.ttl.player, async () => {
      const found = fromApi2 ? await teamsFromApi2(id) : await teamsFromApi1(id);
      if (!found) return null;
      const { player, club, national } = found;
      const viaApi2 = fromApi2 || found.source === 'api2';
      const ids = async (team, isNational) => team && {
        name: team.name, logo: team.logo,
        api1: viaApi2 ? null : team.id,
        api2: viaApi2 ? team.id : (await api2Team(team, isNational))?.id || null
      };
      return {
        playerId: id,
        playerName: player.name,
        position: player.position || null,
        nationality: player.nationality || null,
        club: club?.name || null,
        nationalTeam: national?.name || null,
        teams: { club: await ids(club, false), national: await ids(national, true) },
        updatedAt: new Date().toISOString()
      };
    });
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw unavailable([e]);
  }
  if (!result.value) throw new AppError(404, 'PLAYER_NOT_FOUND', 'No player was found with that ID.');
  return { ...result.value, stale: result.stale };
}

const favKey = user => `favourites:${user}`;
const listFavourites = async user => (await store.get(favKey(user))) || [];

async function addFavourite(user, id) {
  const player = await getPlayer(id);
  const list = await listFavourites(user);
  const rest = list.filter(f => f.playerId !== id);
  if (rest.length >= config.maxFavourites)
    throw new AppError(400, 'TOO_MANY_FAVOURITES', `You can follow up to ${config.maxFavourites} players.`);
  const next = [...rest, { playerId: id, playerName: player.playerName }];
  await store.set(favKey(user), next);
  return { player, favourites: next };
}

async function removeFavourite(user, id) {
  const list = await listFavourites(user);
  const next = list.filter(f => f.playerId !== id);
  if (next.length === list.length) throw new AppError(404, 'NOT_A_FAVOURITE', 'That player is not in your favourites.');
  await store.set(favKey(user), next);
  return next;
}

module.exports = { search, getPlayer, listFavourites, addFavourite, removeFavourite, isValidId };
