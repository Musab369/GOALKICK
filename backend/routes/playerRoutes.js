'use strict';
const c = require('../controllers/playerController');
// Order matters: fixed paths before :playerId.
module.exports = [
  ['GET', '/api/players/search', c.search],
  ['GET', '/api/players/favourites', c.listFavourites],
  ['POST', '/api/players/favourites', c.addFavourite],
  ['DELETE', '/api/players/favourites/:playerId', c.removeFavourite],
  ['GET', '/api/players/:playerId', c.get]
];
