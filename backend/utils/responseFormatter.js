'use strict';
const ok = data => ({ success: true, ...data });
const fail = (code, message) => ({ success: false, error: { code, message } });

const MESSAGES = {
  timeout: 'did not respond in time',
  rate_limit: 'has reached its request limit',
  auth: 'rejected its API key',
  plan: 'does not include this data on the current plan',
  not_configured: 'is not configured',
  bad_response: 'is temporarily unavailable'
};
const PROVIDERS = { api1: 'Primary football data source', api2: 'Backup football data source' };

// Safe, de-duplicated descriptions of upstream problems.
const warnings = errors => [...new Set(errors.map(e =>
  `${PROVIDERS[e.source] || 'A data source'} ${MESSAGES[e.kind] || MESSAGES.bad_response}.`))];

module.exports = { ok, fail, warnings };
