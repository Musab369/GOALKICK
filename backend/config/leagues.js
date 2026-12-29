'use strict';
// id1 = API-Football league id, code = API Ninjas league code.
// calendarYear: the season runs January to December rather than August to May.
module.exports = [
  { code: 'epl', id1: 39, name: 'Premier League', country: 'England' },
  { code: 'laliga', id1: 140, name: 'La Liga', country: 'Spain' },
  { code: 'seriea', id1: 135, name: 'Serie A', country: 'Italy' },
  { code: 'bundesliga', id1: 78, name: 'Bundesliga', country: 'Germany' },
  { code: 'ligue1', id1: 61, name: 'Ligue 1', country: 'France' },
  { code: 'ucl', id1: 2, name: 'Champions League', country: 'Europe' },
  { code: 'uel', id1: 3, name: 'Europa League', country: 'Europe' },
  { code: 'mls', id1: 253, name: 'MLS', country: 'USA', calendarYear: true }
];
