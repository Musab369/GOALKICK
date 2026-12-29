'use strict';
// Key/value storage: Upstash Redis (REST) when configured, otherwise local.
const fs = require('fs');
const path = require('path');
const config = require('../config/apiConfig');

const persistent = Boolean(config.redis.url && config.redis.token);
const file = path.join(__dirname, '../../.data/store.json');
let local = null;

async function redis(...command) {
  const res = await fetch(config.redis.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.redis.token}` },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(4000)
  });
  if (!res.ok) throw new Error(`store error ${res.status}`);
  return (await res.json()).result;
}

function readLocal() {
  if (!local) {
    try { local = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { local = {}; }
  }
  return local;
}

module.exports = {
  persistent,
  redis,
  async get(key) {
    if (persistent) return JSON.parse(await redis('GET', key) || 'null');
    return readLocal()[key] ?? null;
  },
  async set(key, value) {
    if (persistent) return redis('SET', key, JSON.stringify(value));
    readLocal()[key] = value;
    // Vercel's filesystem is read-only; without Redis, data there lasts only as long as the instance.
    if (process.env.VERCEL) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(local, null, 2));
  }
};
