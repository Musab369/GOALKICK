'use strict';
// Request handler shared by the local server and the Vercel function.
const crypto = require('crypto');
const config = require('./config/apiConfig');
const store = require('./utils/store');
const { AppError } = require('./utils/errors');
const { ok, fail } = require('./utils/responseFormatter');

const routes = [...require('./routes/playerRoutes'), ...require('./routes/matchRoutes'), ...require('./routes/leagueRoutes')].map(([method, path, handler]) => ({
  method, handler, pattern: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}/?$`)
}));

const hits = new Map();
async function throttle(req) {
  // On Vercel the platform sets x-forwarded-for; elsewhere it can be spoofed, so use the socket.
  const ip = (process.env.VERCEL && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket?.remoteAddress || 'unknown';
  const key = `throttle:${ip}:${Math.floor(Date.now() / 60_000)}`;
  let count;
  if (store.persistent) {
    try {
      count = await store.redis('INCR', key);
      if (count === 1) await store.redis('EXPIRE', key, 90);
    } catch { count = undefined; }
  }
  if (count === undefined) {
    if (hits.size > 5000) hits.clear();
    count = (hits.get(key) || 0) + 1;
    hits.set(key, count);
  }
  if (count > config.throttlePerMinute) throw new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests. Please wait a minute.');
}

// Anonymous identity: the app has no login, so each browser gets a random ID.
function identify(req, res) {
  const match = /(?:^|;\s*)gk_uid=([a-f0-9]{32})(?:;|$)/.exec(req.headers.cookie || '');
  if (match) return match[1];
  const id = crypto.randomBytes(16).toString('hex');
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', `gk_uid=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`);
  return id;
}

function checkOrigin(req, res) {
  const origin = req.headers.origin;
  if (!origin) return;
  let sameHost = false;
  try { sameHost = new URL(origin).host === req.headers.host; } catch { /* "null" origin */ }
  if (sameHost) return;
  if (!config.allowedOrigins.includes(origin)) throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'This origin is not allowed.');
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
}

async function readBody(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || ''))
    throw new AppError(415, 'UNSUPPORTED_TYPE', 'Send JSON with Content-Type: application/json.');
  // Vercel may already have parsed the body.
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 2048) throw new AppError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
  }
  return JSON.parse(raw || '{}');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

module.exports = async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    checkOrigin(req, res);
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    await throttle(req);

    const route = routes.find(r => r.method === req.method && r.pattern.test(url.pathname));
    if (!route) throw new AppError(404, 'NOT_FOUND', 'Unknown endpoint.');
    const params = { ...route.pattern.exec(url.pathname).groups };
    let body;
    if (req.method === 'POST') {
      try { body = await readBody(req); }
      catch (e) { throw e instanceof AppError ? e : new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.'); }
    }
    const data = await route.handler({ params, query: url.searchParams, body, user: identify(req, res) });
    send(res, 200, ok(data));
  } catch (err) {
    if (err instanceof AppError) return send(res, err.status, fail(err.code, err.publicMessage));
    console.error('Unhandled error:', err.message);
    send(res, 500, fail('INTERNAL_ERROR', 'Something went wrong.'));
  }
};
