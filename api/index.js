'use strict';
// Vercel entry point. vercel.json sends every /api/* request here.
const handle = require('../backend/app');

module.exports = (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.searchParams.get('__path');
  if (path !== null) {
    url.searchParams.delete('__path');
    url.searchParams.delete('path');
    req.url = `/api/${path}${url.search}`;
  }
  return handle(req, res);
};
