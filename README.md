# GoalKick

## Run
1. Install Node.js 18 or newer (nodejs.org).
2. Unzip, open a terminal in this folder and run `npm start`.
3. Open http://localhost:3000

To open it on a phone on the same Wi-Fi: add `HOST=0.0.0.0` to `.env`, restart,
and visit http://YOUR-COMPUTER-IP:3000. Anyone on that network can then use it.

## Your API key
It is in `.env`. Only the server reads it. Never commit or share that file, and
never paste the key into the web page or a mobile app.

## Request limit
The free plan allows 100 requests a day. The server caches replies; while a match
is live it asks again every 120 seconds (LIVE_REFRESH_SECONDS), so roughly 1.5 to 3 hours
of live viewing can use up the day's quota. Raise the number to make it last longer.

## La Liga, inside Scores > Leagues (API Ninjas)
Standings, fixtures and results use `API_NINJAS_KEY` in `.env`. On the free plan
scores appear only after a match ends, there are no team logos, and commercial
use is not allowed. The server keeps the season for 3 hours
(LALIGA_CACHE_HOURS); one reload can cost about 9 requests.

## Live updates
The page checks the server every 30 seconds while a match is live, otherwise
every 2 minutes. The server asks API-Football for live data at most every
LIVE_REFRESH_SECONDS (120), so scores can be about 2 minutes behind. With a paid
plan you can set it to 30. It slows down when few daily requests are left.
API-Football has no written commentary; the Commentary tab lists real match events.

## Where things are
- server.js: API calls, caching, and the adapter (toMatch, toEvent, toLineup)
- public/index.html: the screens
