// GoalKick server. Keeps the API key private, caches replies and converts
// API-Football data into the shapes the screens use. Needs Node 18+.
const http = require('http');
const fs = require('fs');
const path = require('path');

try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

const KEY = process.env.API_FOOTBALL_KEY;
const BASE = process.env.API_BASE || 'https://v3.football.api-sports.io';
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const LIVE_TTL = Number(process.env.LIVE_REFRESH_SECONDS || 120) * 1000;
if (!KEY) {
  console.warn('API_FOOTBALL_KEY is not configured.');
}

const LIVE = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'INT', 'LIVE'];
const DONE = ['FT', 'AET', 'PEN', 'AWD', 'WO'];
const state = s => LIVE.includes(s) ? 'live' : DONE.includes(s) ? 'finished' : s === 'NS' || s === 'TBD' ? 'scheduled' : 'other';

// ---- adapter: the only place that knows the provider's field names ----
function toMatch(f) {
  const team = side => ({ id: f.teams[side].id, name: f.teams[side].name, logo: f.teams[side].logo, score: f.goals[side] });
  return {
    id: f.fixture.id,
    kickoff: f.fixture.date,
    status: state(f.fixture.status.short),
    short: f.fixture.status.short,
    minute: f.fixture.status.elapsed,
    extra: f.fixture.status.extra,
    venue: f.fixture.venue && f.fixture.venue.name,
    pens: f.score && f.score.penalty && f.score.penalty.home != null ? f.score.penalty : null,
    league: { id: f.league.id, name: f.league.name, country: f.league.country, logo: f.league.logo },
    home: team('home'),
    away: team('away'),
  };
}
function toEvent(e) {
  return {
    minute: e.time.elapsed, extra: e.time.extra, teamId: e.team.id, team: e.team.name,
    type: e.type, detail: e.detail, comments: e.comments, player: e.player && e.player.name, assist: e.assist && e.assist.name,
  };
}
function toLineup(l) {
  return {
    teamId: l.team.id, team: l.team.name, formation: l.formation,
    players: (l.startXI || []).map(x => ({ name: x.player.name, number: x.player.number, grid: x.player.grid })),
    subs: (l.substitutes || []).map(x => ({ name: x.player.name, number: x.player.number })),
  };
}
const toMatches = list => list.map(toMatch);
const toDetail = list => list[0] ? {
  match: toMatch(list[0]),
  events: (list[0].events || []).map(toEvent),
  lineups: (list[0].lineups || []).map(toLineup),
  stats: (list[0].statistics || []).map(x => ({ teamId: x.team.id, items: x.statistics || [] })),
} : null;

// ---- cache, so many screen refreshes cost one API request ----
const cache = new Map();
const pending = new Map();

let remaining = null; // daily requests left, as reported by API-Football

function ttlFor(data) {
  const list = Array.isArray(data) ? data : data ? [data.match] : [];
  if (!list.length || !list[0] || !list[0].status) return 10 * 60e3;
  // Slow down when the daily quota is nearly used up.
  const live = remaining !== null && remaining <= 10 ? LIVE_TTL * 5 : LIVE_TTL;
  if (list.some(m => m.status === 'live')) return live;
  if (list.every(m => m.status === 'finished' || m.status === 'other')) return 6 * 3600e3;
  // Expire at the next kick-off, so a match does not stay "upcoming" after it starts.
  let ttl = 10 * 60e3;
  for (const m of list) {
    if (m.status !== 'scheduled') continue;
    const wait = Date.parse(m.kickoff) - Date.now();
    if (wait > -3 * 3600e3) ttl = Math.min(ttl, Math.max(wait, live));
  }
  return ttl;
}

async function load(url, adapt) {
  const hit = cache.get(url);
  if (hit && Date.now() < hit.expires) return { data: hit.data, updated: hit.updated, stale: hit.stale, error: hit.error };
  if (pending.has(url)) return pending.get(url);
  const job = (async () => {
    try {
      const res = await fetch(BASE + url, { headers: { 'x-apisports-key': KEY }, signal: AbortSignal.timeout(15000) });
      const left = res.headers.get('x-ratelimit-requests-remaining');
      if (left !== null) remaining = Number(left);
      if (!res.ok) throw new Error('API replied with status ' + res.status);
      const body = await res.json();
      // API-Football reports problems (quota, plan limits) inside a 200 reply.
      const errors = Object.values(body.errors || {});
      if (errors.length) throw new Error(errors.join(' '));
      const data = adapt(body.response || []);
      const entry = { data, updated: Date.now(), expires: Date.now() + ttlFor(data), stale: false };
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      cache.set(url, entry);
      return { data, updated: entry.updated, stale: false };
    } catch (err) {
      // Keep showing the last good data. Wait longer if a request limit was hit.
      const entry = { data: hit ? hit.data : null, updated: hit ? hit.updated : null, expires: Date.now() + (/limit|429/i.test(err.message) ? 5 * 60e3 : 60e3), stale: !!(hit && hit.data), error: err.message };
      cache.set(url, entry);
      return { data: entry.data, updated: entry.updated, stale: entry.stale, error: entry.error };
    } finally {
      pending.delete(url);
    }
  })();
  pending.set(url, job);
  return job;
}

// ---- La Liga from API Ninjas (separate key) ----
const NINJA_KEY = process.env.API_NINJAS_KEY;
const NINJA = process.env.NINJA_BASE || 'https://api.api-ninjas.com';
const LALIGA_TTL = Number(process.env.LALIGA_CACHE_HOURS || 3) * 3600e3;
let liga = null, ligaJob = null;

async function ninja(url) {
  const res = await fetch(NINJA + url, { headers: { 'X-Api-Key': NINJA_KEY }, signal: AbortSignal.timeout(15000) });
  const body = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(body)) throw new Error((body && (body.error || body.message)) || 'API Ninjas replied with status ' + res.status);
  return body;
}
const toRow = r => ({ rank: r.league_rank, id: r.team.team_id, name: r.team.name, code: r.team.abbreviation,
  p: r.games_played, w: r.wins, d: r.draws, l: r.losses, gd: r.goal_difference, pts: r.points });
const toGame = g => ({ id: g.game_id, date: g.date, start: g.start_time, status: g.status, round: g.round,
  venue: g.venue && g.venue.name, periods: g.period_scores,
  home: { name: g.home_team.name, code: g.home_team.abbreviation, score: g.home_score },
  away: { name: g.away_team.name, code: g.away_team.abbreviation, score: g.away_score } });

async function fetchLiga() {
  const now = new Date();
  const season = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1; // 2026 means 2026-27
  const standings = (await ninja(`/v1/soccerstandings?league=laliga&season=${season}`)).map(toRow);
  const matches = [];
  let warning;
  // 50 matches per page on the free plan; a season has 380.
  for (let offset = 0; offset < 500; offset += 50) {
    let page;
    try { page = await ninja(`/v1/soccermatches?league=laliga&season=${season}&offset=${offset}`); }
    catch (err) { if (!offset) throw err; warning = 'Some matches are missing: ' + err.message; break; }
    matches.push(...page.map(toGame));
    if (page.length < 50) break;
  }
  return { standings, matches, warning };
}
async function loadLiga() {
  if (!NINJA_KEY) return { data: null, error: 'Add API_NINJAS_KEY to the .env file.' };
  if (liga && Date.now() < liga.expires) return liga;
  ligaJob = ligaJob || fetchLiga()
    .then(data => liga = { data, updated: Date.now(), expires: Date.now() + (data.warning ? 10 * 60e3 : LALIGA_TTL), stale: false })
    .catch(err => liga = { data: liga && liga.data, updated: liga && liga.updated, expires: Date.now() + 5 * 60e3, stale: !!(liga && liga.data), error: err.message })
    .finally(() => ligaJob = null);
  return ligaJob;
}

// ---- La Liga club logos (from API-Football; API Ninjas has none) ----
const LOGO_FILE = path.join(__dirname, 'logos.json');
let spain = null, logoRetry = 0;
try { spain = JSON.parse(fs.readFileSync(LOGO_FILE, 'utf8')); } catch {}

async function spanishClubs() {
  if (spain || Date.now() < logoRetry) return spain || [];
  logoRetry = Date.now() + 10 * 60e3;
  // One request returns every Spanish club. It is saved, so it is asked only once.
  const r = await load('/teams?country=Spain', list => list.map(x => ({ name: x.team.name, logo: x.team.logo })));
  if (r.data && r.data.length) {
    spain = r.data;
    try { fs.writeFileSync(LOGO_FILE, JSON.stringify(spain)); } catch {}
  }
  return spain || [];
}
const words = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[^a-z0-9]+/).filter(w => w && !['fc', 'cf', 'cd', 'ud', 'rc', 'rcd', 'sd', 'ca', 'sad', 'club', 'de'].includes(w));
const ALIASES = { 'athletic bilbao': 'athletic', 'celta vigo': 'celta', 'real betis balompie': 'real betis', 'deportivo alaves': 'alaves', 'espanyol barcelona': 'espanyol' };
const clubKey = name => { const k = words(name).join(' '); return ALIASES[k] || k; };

function findLogo(name, clubs) {
  const key = clubKey(name);
  const exact = clubs.find(c => clubKey(c.name) === key);
  if (exact) return exact.logo;
  // Otherwise accept a partial name only if exactly one senior club fits.
  const a = key.split(' ');
  const close = clubs.filter(c => {
    const b = clubKey(c.name).split(' ');
    if (b.some(w => /^(b|ii|w|u\d+)$/.test(w))) return false;
    return a.every(w => b.includes(w)) || b.every(w => a.includes(w));
  });
  return close.length === 1 ? close[0].logo : '';
}
async function ligaWithLogos() {
  const result = await loadLiga();
  if (!result.data) return result;
  const clubs = await spanishClubs();
  const add = team => ({ ...team, logo: findLogo(team.name, clubs) });
  return { ...result, data: { ...result.data,
    standings: result.data.standings.map(add),
    matches: result.data.matches.map(g => ({ ...g, home: add(g.home), away: add(g.away) })) } };
}

// Tapping a La Liga result: for yesterday to tomorrow, find the same match in
// API-Football, which has goal scorers. Older results use API Ninjas data only.
async function ligaGame(id) {
  const result = await ligaWithLogos();
  const game = result.data && result.data.matches.find(g => String(g.id) === id);
  if (!game) return { data: null, error: result.error || 'Match not found.' };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  if (Math.abs(Date.parse(game.date) - Date.parse(today)) > 864e5) return { data: { game } };

  const day = await load(`/fixtures?date=${game.date}&timezone=Europe%2FMadrid`, toMatches);
  const same = (a, b) => !!findLogo(a, [{ name: b, logo: 'yes' }]);
  const found = (day.data || []).find(m => m.league.id === 140 && same(game.home.name, m.home.name) && same(game.away.name, m.away.name));
  return { data: { game, fixtureId: found && found.id, reason: found ? undefined : day.error || 'API-Football has no matching game.' } };
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'index.html')), 'text/html');
  if (url.pathname === '/api/matches') {
    const date = url.searchParams.get('date') || '';
    const tz = url.searchParams.get('tz') || 'Asia/Kolkata';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[A-Za-z_+\-/0-9]{1,40}$/.test(tz)) return send(res, 400, { error: 'Bad date or timezone' });
    return send(res, 200, await load(`/fixtures?date=${date}&timezone=${encodeURIComponent(tz)}`, toMatches));
  }
  if (url.pathname === '/api/laliga') return send(res, 200, await ligaWithLogos());
  const g = url.pathname.match(/^\/api\/laliga\/game\/([\w-]{1,80})$/);
  if (g) return send(res, 200, await ligaGame(g[1]));
  const m = url.pathname.match(/^\/api\/match\/(\d{1,10})$/);
  if (m) return send(res, 200, await load(`/fixtures?id=${m[1]}`, toDetail)); // events + lineups in one request
  send(res, 404, { error: 'Not found' });
}

module.exports = handler;

// Start the normal server when running locally
if (require.main === module) {
  http.createServer(handler).listen(PORT, HOST, () => {
    console.log(`GoalKick running at http://${HOST}:${PORT}`);
  });
}
