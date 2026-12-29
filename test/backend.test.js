'use strict';
// Provider responses below are invented test fixtures (fictional teams), never shown to users.
process.env.FOOTBALL_API_1_KEY = 'test-key-one';
process.env.FOOTBALL_API_2_KEY = 'test-key-two';
process.env.UPSTASH_REDIS_REST_URL = '';
process.env.KV_REST_API_URL = '';
process.env.VERCEL = '1'; // keeps test favourites in memory only

const test = require('node:test');
const assert = require('node:assert');
const server = require('../backend/server');
const cache = require('../backend/utils/cache');
const upstream = require('../backend/utils/upstream');

const realFetch = global.fetch;
const calls = [];
let mode = 'free';
const soon = new Date(Date.now() + 5 * 3600_000).toISOString();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const af = response => json({ errors: [], response });
const fixture = { fixture: { id: 1, date: soon, status: { short: 'NS' } }, teams: { home: { id: 10, name: 'Test Club FC' }, away: { id: 11, name: 'Other FC' } }, goals: { home: null, away: null }, league: { name: 'Test League' } };
const ninja = { game_id: 'x1', league: 'epl', status: 'scheduled', start_time: soon, home_team: { team_id: 'soccer-test-club', name: 'Test Club' }, away_team: { team_id: 'soccer-other', name: 'Other' }, home_score: null, away_score: null };

global.fetch = async (input, options) => {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, options);
  calls.push(url.pathname + url.search);
  if (mode === 'timeout') throw Object.assign(new Error(), { name: 'TimeoutError' });
  if (mode === 'badkey') return json({ message: 'secret provider detail test-key-one' }, 401);
  if (url.hostname.includes('ninjas')) {
    if (url.pathname.endsWith('soccerstandings')) return json([{ league_rank: 1, team: { name: 'Test Club' }, games_played: 3, wins: 3, draws: 0, losses: 0, goal_difference: 5, points: 9 }]);
    if (url.pathname.endsWith('soccerclubs')) return json([{ team_id: 'soccer-test-club', name: 'Test Club', team_type: 'club' }]);
    if (url.pathname.endsWith('soccerplayers')) return url.searchParams.has('league') ? json([]) : json({ error: 'Missing league parameter.' }, 400);
    return json([ninja]);
  }
  if (url.pathname === '/players/profiles') return af([{ player: { id: 7, name: 'T. Player', firstname: 'Test', lastname: 'Player', position: 'Attacker', nationality: 'Nowhere' } }]);
  if (url.pathname === '/players/squads') return af([{ team: { id: 10, name: 'Test Club' } }]);
  if (url.pathname === '/teams') return af([{ team: { id: 10, name: 'Test Club', national: false } }]);
  if (url.searchParams.has('next') || url.searchParams.has('last')) return json({ errors: { plan: 'Free plans do not have access to the Next parameter.' }, response: [] });
  if (url.searchParams.has('date')) return af(url.searchParams.get('date') === soon.slice(0, 10) ? [fixture] : []);
  return af([]);
};

let base, cookie = '';
const req = async (path, options = {}) => {
  const res = await fetch(base + path, { ...options, headers: { cookie, ...options.headers } });
  cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
  return { status: res.status, body: await res.json() };
};
const reset = next => { mode = next; cache.clear(); upstream.reset(); calls.length = 0; };

test.before(() => new Promise(done => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; done(); })));
test.after(() => server.close());

test('search, follow and build a de-duplicated feed with fallback', async () => {
  reset('free');
  const search = await req('/api/players/search?name=Test%20Player');
  assert.equal(search.body.players[0].playerId, '7');
  const add = await req('/api/players/favourites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"playerId":"7"}' });
  assert.equal(add.body.player.club, 'Test Club');
  const feed = await req('/api/matches/favourites');
  assert.equal(feed.body.matches.length, 1, 'same game from both providers appears once');
  assert.deepEqual(feed.body.matches[0].favouritePlayers, ['T. Player']);
  assert.ok(calls.some(c => c.includes('soccermatches')), 'second provider was used');
});

test('concurrent and repeat requests are served from cache', async () => {
  calls.length = 0;
  await Promise.all([req('/api/matches/favourites'), req('/api/matches/upcoming')]);
  assert.equal(calls.length, 0);
});

test('every listed endpoint answers', async () => {
  for (const p of ['/api/players/7', '/api/players/favourites', '/api/matches/live', '/api/matches/upcoming', '/api/matches/recent', '/api/matches/player/7', '/api/matches/national-teams', '/api/matches/leagues']) {
    const r = await req(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.body.success, true, p);
  }
});

test('input validation and origin checks', async () => {
  assert.equal((await req('/api/players/search?name=a')).status, 400);
  assert.equal((await req('/api/players/..%2F..')).status, 400);
  assert.equal((await req('/api/players/favourites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 400);
  assert.equal((await req('/api/players/favourites', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' })).status, 400);
  assert.equal((await req('/api/matches/live', { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await req('/api/nope')).status, 404);
});

test('provider failures give safe errors', async () => {
  for (const m of ['badkey', 'timeout']) {
    reset(m);
    const r = await req('/api/players/search?name=messi');
    assert.equal(r.status, 503);
    assert.ok(!JSON.stringify(r.body).includes('test-key'));
    assert.ok(!JSON.stringify(r.body).includes('secret'));
  }
});

test('second provider name search sends a league', async () => {
  reset('free');
  assert.deepEqual(await require('../backend/services/footballApi2').searchPlayers('messi'), []);
  assert.ok(calls.every(c => c.includes('league=')));
});

test('league page returns fixtures and table', async () => {
  reset('free');
  const r = await req('/api/leagues/epl');
  assert.equal(r.body.upcoming.length, 1, 'today and season copies are merged');
  assert.equal(r.body.standings[0].points, 9);
  assert.ok(!calls.some(c => c.includes('live=')), 'no live request when nothing can be in play');
  assert.equal((await req('/api/leagues')).body.leagues.length, 8);
  assert.equal((await req('/api/leagues/nope')).status, 404);
});

test('logos are matched only when unambiguous', () => {
  const { findLogo } = require('../backend/utils/logos');
  const clubs = ['Wolves', 'Newcastle', 'Paris Saint Germain', 'Manchester City', 'Manchester United', 'Inter', 'AC Milan']
    .map(name => ({ name, logo: name }));
  assert.equal(findLogo('Wolverhampton Wanderers', clubs), 'Wolves');
  assert.equal(findLogo('Newcastle United', clubs), 'Newcastle');
  assert.equal(findLogo('Inter Milan', clubs), 'Inter');
  assert.equal(findLogo('Paris FC', clubs), null);
  assert.equal(findLogo('Manchester', clubs), null);
});

test('live details serve events and line-ups only for matches in play', async () => {
  reset('free');
  const saved = global.fetch;
  global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === '127.0.0.1') return realFetch(input, options);
    calls.push(url.pathname);
    if (url.pathname === '/fixtures/lineups') return af([{ team: { id: 10 }, formation: '4-3-3', startXI: [{ player: { id: 1, name: 'A Keeper', number: 1, grid: '1:1' } }] }]);
    return af([{ ...fixture, fixture: { id: 5, date: soon, status: { short: '1H', elapsed: 12 } }, events: [{ time: { elapsed: 9 }, team: { id: 10 }, player: { id: 2, name: 'B Scorer' }, assist: {}, type: 'Goal', detail: 'Normal Goal' }] }]);
  };
  try {
    const r = await req('/api/live/af-5');
    assert.equal(r.body.events[0].player.name, 'B Scorer');
    assert.equal(r.body.lineups[0].formation, '4-3-3');
    assert.ok(!calls.includes('/fixtures/events'), 'embedded events cost no extra request');
    assert.equal((await req('/api/live/af-999')).status, 404);
    assert.equal((await req('/api/live/af-999/stats')).status, 404);
    assert.equal((await req('/api/live/af-5/stats')).status, 200);
    assert.equal((await req('/api/live/an-x')).status, 400);
  } finally { global.fetch = saved; }
});

test('a match finished yesterday opens with ratings, and blocked sections are named', async () => {
  reset('free');
  const saved = global.fetch;
  const then = new Date(Date.now() - 86400_000).toISOString();
  global.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === '127.0.0.1') return realFetch(input, options);
    if (url.pathname === '/fixtures/players') return af([{ team: { id: 10 }, players: [{ player: { id: 2, name: 'B Scorer' }, statistics: [{ games: { rating: '8.4', minutes: 90 }, goals: { total: 1 } }] }] }]);
    if (url.pathname === '/fixtures/lineups') return json({ errors: { plan: 'no' }, response: [] });
    if (url.pathname === '/fixtures/events') return af([]);
    if (url.searchParams.get('date') === then.slice(0, 10)) return af([{ ...fixture, fixture: { id: 8, date: then, status: { short: 'FT' } } }]);
    return af([]);
  };
  try {
    const r = await req('/api/live/af-8');
    assert.equal(r.body.ratings[0].players[0].rating, 8.4);
    assert.ok(r.body.warnings.some(w => w.includes('line-ups')));
  } finally { global.fetch = saved; }
});

test('favourites can be removed, and static server hides secrets', async () => {
  reset('free');
  assert.deepEqual((await req('/api/players/favourites/7', { method: 'DELETE' })).body.favourites, []);
  for (const p of ['/.env', '/..%2F.env', '/%2e%2e/backend/app.js'])
    assert.notEqual((await realFetch(base + p)).status, 200, p);
});

test('per-client throttling', async () => {
  let last;
  for (let i = 0; i < 65; i++) last = await req('/api/players/favourites');
  assert.equal(last.status, 429);
});

test('favourite teams match across provider spellings only for the same club', () => {
  const vm = require('node:vm');
  const window = { addEventListener() {} };
  vm.runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/features.js'), 'utf8'), {
    window, navigator: {}, location: { protocol: 'file:' }, setInterval() {}, Date,
    localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {}, querySelectorAll: () => [] }
  });
  const { sameTeam, countdown } = window.GoalKickExtras;
  for (const [a, b] of [['Arsenal FC', 'Arsenal'], ['Newcastle', 'Newcastle United'], ['Wolves', 'Wolverhampton Wanderers'], ['Atlético Madrid', 'Atletico Madrid'], ['Inter', 'Inter Milan']])
    assert.ok(sameTeam(a, b), `${a} / ${b}`);
  for (const [a, b] of [['Manchester United', 'Manchester City'], ['Real Madrid', 'Atletico Madrid'], ['Inter', 'AC Milan'], ['Milan', 'Inter Milan'], ['Paris FC', 'Paris Saint Germain']])
    assert.ok(!sameTeam(a, b), `${a} / ${b}`);
  assert.match(countdown(new Date(Date.now() + 135 * 60000 - 1000)), /^Starts in 2h 15m$/);
});
