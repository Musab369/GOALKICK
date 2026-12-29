'use strict';
const c = require('../controllers/matchController');
module.exports = [
  ['GET', '/api/matches/live', c.live],
  ['GET', '/api/matches/upcoming', c.upcoming],
  ['GET', '/api/matches/recent', c.recent],
  ['GET', '/api/matches/favourites', c.favourites],
  ['GET', '/api/matches/national-teams', c.nationalTeams],
  ['GET', '/api/matches/leagues', c.leagues],
  ['GET', '/api/matches/player/:playerId', c.player]
];
