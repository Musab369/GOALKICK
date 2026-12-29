'use strict';
// Calls both providers with YOUR keys and saves the real responses in samples/.
const fs = require('fs');
const config = require('../backend/config/apiConfig');

fs.mkdirSync('samples', { recursive: true });
const year = new Date().getUTCMonth() >= 6 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;

async function probe(label, base, path, headers) {
  try {
    const res = await fetch(base + path, { headers, signal: AbortSignal.timeout(config.timeoutMs) });
    const body = await res.json().catch(() => null);
    fs.writeFileSync(`samples/${label}.json`, JSON.stringify(body, null, 2));
    const errors = body && !Array.isArray(body) && body.errors && Object.keys(body.errors).length ? body.errors : body?.error;
    const count = Array.isArray(body) ? body.length : body?.results ?? '-';
    console.log(`${label.padEnd(16)} HTTP ${res.status}  results: ${count}${errors ? `  ERROR: ${JSON.stringify(errors).slice(0, 200)}` : ''}`);
  } catch (e) {
    console.log(`${label.padEnd(16)} FAILED: ${e.name}`);
  }
}

(async () => {
  const one = (label, path) => probe(label, config.api1.baseUrl, path, { 'x-apisports-key': config.api1.key });
  const two = (label, path) => probe(label, config.api2.baseUrl, path, { 'X-Api-Key': config.api2.key });
  if (!config.api1.key) console.log('API 1 key missing');
  else {
    await one('api1-live', '/fixtures?live=all');
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    await one('api1-yesterday', `/fixtures?date=${yesterday}`);
    // Try one finished top-league match to see what the plan allows for details.
    let fixture;
    try {
      const saved = JSON.parse(fs.readFileSync('samples/api1-yesterday.json', 'utf8'));
      fixture = saved.response.find(f => [39, 140, 135, 78, 61, 2, 3, 253].includes(f.league.id) && f.fixture.status.short === 'FT')?.fixture.id;
    } catch { /* reported above */ }
    if (!fixture) console.log('No finished top-league match yesterday to test details with.');
    else for (const part of ['events', 'lineups', 'players', 'statistics']) await one(`match-${part}`, `/fixtures/${part}?fixture=${fixture}`);
  }
  if (!config.api2.key) console.log('API 2 key missing');
  else {
    await two('api2-today', '/soccermatches?league=epl');
    await two('api2-season', `/soccermatches?league=epl&season=${year}`);
    await two('api2-page2', `/soccermatches?league=epl&season=${year}&offset=50`);
    for (const league of ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'ucl', 'uel', 'mls'])
      await two(`table-${league}`, `/soccerstandings?league=${league}`);
  }
  console.log('\nReal responses saved in samples/.');
})();
