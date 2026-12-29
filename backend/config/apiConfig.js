'use strict';
const fs = require('fs');
const path = require('path');

// Minimal .env loader for local runs. Real environment variables always win.
try {
  const file = fs.readFileSync(path.join(__dirname, '../../.env'), 'utf8');
  for (const line of file.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch { /* no .env file (for example on Vercel) */ }

const env = (...names) => names.map(n => process.env[n]).find(Boolean) || '';

module.exports = {
  api1: {
    key: env('FOOTBALL_API_1_KEY', 'API_FOOTBALL_KEY'),
    baseUrl: env('FOOTBALL_API_1_BASE_URL') || 'https://v3.football.api-sports.io'
  },
  api2: {
    key: env('FOOTBALL_API_2_KEY', 'API_NINJAS_KEY'),
    baseUrl: env('FOOTBALL_API_2_BASE_URL') || 'https://api.api-ninjas.com/v1'
  },
  redis: {
    url: env('UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL'),
    token: env('UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_TOKEN')
  },
  port: Number(env('PORT')) || 3000,
  allowedOrigins: env('ALLOWED_ORIGINS').split(',').map(s => s.trim()).filter(Boolean),
  timeoutMs: Number(env('API_TIMEOUT_MS')) || 8000,
  throttlePerMinute: Number(env('THROTTLE_PER_MINUTE')) || 60,
  maxFavourites: 10,
  ttl: { live: Number(env('LIVE_CACHE_SECONDS')) || 90, fixtures: 12 * 60, player: 9 * 3600, league: 24 * 3600, restricted: 6 * 3600 }
};
