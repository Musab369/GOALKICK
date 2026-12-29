'use strict';
const service = require('../services/playerService');
const { AppError } = require('../utils/errors');

module.exports = {
  async search({ query }) {
    const name = (query.get('name') || '').trim();
    if (name.length < 3 || name.length > 60 || !/^[\p{L}\p{M} .'-]+$/u.test(name))
      throw new AppError(400, 'INVALID_NAME', 'Enter a player name of 3 to 60 letters.');
    return { players: (await service.search(name)).map(({ score, ...p }) => ({ ...p, exact: score >= 1 })) };
  },
  async get({ params }) {
    return { player: await service.getPlayer(params.playerId) };
  },
  async addFavourite({ body, user }) {
    if (!body || typeof body.playerId !== 'string') throw new AppError(400, 'MISSING_PLAYER_ID', 'playerId is required.');
    return service.addFavourite(user, body.playerId);
  },
  async listFavourites({ user }) {
    return { favourites: await service.listFavourites(user) };
  },
  async removeFavourite({ params, user }) {
    return { favourites: await service.removeFavourite(user, params.playerId) };
  }
};
