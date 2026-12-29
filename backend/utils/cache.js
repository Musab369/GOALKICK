'use strict';
// Memory cache + optional shared Redis cache, with in-flight deduplication
// and "serve stale on failure".
const store = require('./store');

const memory = new Map();
const inflight = new Map();
const MAX_ENTRIES = 500;
const STALE_SECONDS = 24 * 3600;

async function readShared(key) {
  if (!store.persistent) return null;
  try { return JSON.parse(await store.redis('GET', `cache:${key}`) || 'null'); } catch { return null; }
}

async function write(key, entry) {
  memory.delete(key);
  memory.set(key, entry);
  if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value);
  if (!store.persistent) return;
  const body = JSON.stringify(entry);
  if (body.length > 900_000) return; // stay under request size limits
  try { await store.redis('SET', `cache:${key}`, body, 'EX', STALE_SECONDS); } catch { /* cache is optional */ }
}

// Resolves to { value, stale }.
function cached(key, ttlSeconds, loader) {
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    let entry = memory.get(key);
    if (!entry || entry.expires <= Date.now()) entry = (await readShared(key)) || entry;
    if (entry && entry.expires > Date.now()) return { value: entry.value, stale: false };
    try {
      const value = await loader();
      await write(key, { value, expires: Date.now() + ttlSeconds * 1000 });
      return { value, stale: false };
    } catch (err) {
      if (entry) return { value: entry.value, stale: true };
      throw err;
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

module.exports = { cached, clear: () => { memory.clear(); inflight.clear(); } };
