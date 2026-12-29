'use strict';
// Shared HTTP client: timeout, error classification and rate-limit protection.
const config = require('../config/apiConfig');

class UpstreamError extends Error {
  constructor(kind, source) {
    super(`${source}: ${kind}`);
    this.kind = kind; // timeout | rate_limit | auth | plan | not_configured | bad_response
    this.source = source;
  }
}

const blockedUntil = new Map();
const nextMidnightUtc = () => new Date().setUTCHours(24, 0, 0, 0);

async function getJson(source, url, headers) {
  if ((blockedUntil.get(source) || 0) > Date.now()) throw new UpstreamError('rate_limit', source);
  let res, body;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(config.timeoutMs) });
    body = await res.json().catch(() => null);
  } catch (err) {
    throw new UpstreamError(err.name === 'TimeoutError' ? 'timeout' : 'bad_response', source);
  }

  if (res.headers.get('x-ratelimit-requests-remaining') === '0') blockedUntil.set(source, nextMidnightUtc());
  else if (res.headers.get('x-ratelimit-remaining') === '0') blockedUntil.set(source, Date.now() + 60_000);

  if (res.status === 429) {
    blockedUntil.set(source, Math.max(blockedUntil.get(source) || 0, Date.now() + 60_000));
    throw new UpstreamError('rate_limit', source);
  }
  if (res.status === 401 || res.status === 403) throw new UpstreamError('auth', source);
  // API Ninjas reports premium-only features as HTTP 400 with an explanatory message.
  if (!res.ok) throw new UpstreamError(/premium/i.test(JSON.stringify(body)) ? 'plan' : 'bad_response', source);
  if (body === null) throw new UpstreamError('bad_response', source);
  return body;
}

module.exports = { getJson, UpstreamError, block: (s, ms) => blockedUntil.set(s, Date.now() + ms), reset: () => blockedUntil.clear() };
