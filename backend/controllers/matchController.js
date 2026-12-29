'use strict';
const engine = require('../services/playerMatchService');

// live / upcoming / recent / national-teams are all scoped to the user's favourites.
const view = name => async ({ user }) => {
  const feed = await engine.forUser(user);
  return { matches: engine.select[name](feed.matches), warnings: feed.warnings };
};

module.exports = {
  live: view('live'),
  upcoming: view('upcoming'),
  recent: view('recent'),
  nationalTeams: view('national'),
  async favourites({ user }) {
    const feed = await engine.forUser(user);
    return { matches: engine.select.feed(feed.matches), warnings: feed.warnings };
  },
  async player({ params }) {
    const feed = await engine.forPlayer(params.playerId);
    return { matches: engine.select.feed(feed.matches), warnings: feed.warnings };
  },
  leagues: ({ user }) => engine.leagues(user)
};
