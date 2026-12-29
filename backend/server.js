'use strict';
// Local development server: API plus the static files in /public (nothing else).
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./config/apiConfig');
const handle = require('./app');

const root = path.join(__dirname, '../public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

function serveStatic(req, res) {
  let file;
  try { file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); }
  catch { res.statusCode = 400; return res.end(); }
  if (file !== root && !file.startsWith(root + path.sep)) { res.statusCode = 403; return res.end(); }
  if (file === root || file === root + path.sep) file = path.join(root, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}

const server = http.createServer((req, res) => req.url.startsWith('/api/') ? handle(req, res) : serveStatic(req, res));
if (require.main === module) server.listen(config.port, () => console.log(`GoalKick on http://localhost:${config.port}`));
module.exports = server;
