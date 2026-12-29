'use strict';
const c = require('../controllers/leagueController');
module.exports = [
  ['GET', '/api/leagues', c.list],
  ['GET', '/api/leagues/:code', c.get],
  ['GET', '/api/live/:matchId', c.live],
  ['GET', '/api/live/:matchId/stats', c.stats]
];
