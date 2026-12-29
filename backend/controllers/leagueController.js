'use strict';
const service = require('../services/leagueService');
module.exports = {
  async list() { return { leagues: service.list() }; },
  async live({ params }) { return require('../services/liveService').details(params.matchId); },
  async stats({ params }) { return require('../services/liveService').statistics(params.matchId); },
  async get({ params }) { return service.get(params.code); }
};
