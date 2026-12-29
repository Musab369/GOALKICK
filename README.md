# GoalKick

Pick leagues, get live scores, fixtures, results and tables. Node 18+, no dependencies.

## Setup and local testing
    unzip goalkick.zip && cd goalkick
    cp .env.example .env          # then paste your two keys
    npm test                      # offline tests, no quota used
    npm run check:apis             # real calls (about 12 requests); saves samples/
    npm run dev                   # http://localhost:3000

No `npm install` is needed.

    curl -c jar -b jar "http://localhost:3000/api/players/search?name=messi"
    curl -c jar -b jar -H "Content-Type: application/json" -d '{"playerId":"ID_FROM_SEARCH"}' http://localhost:3000/api/players/favourites
    curl -c jar -b jar http://localhost:3000/api/matches/favourites

## Deploy to Vercel
1. Create an Upstash Redis database (Vercel Marketplace). Without it, favourites are lost whenever an instance restarts.
2. `npm i -g vercel`, then `vercel link`.
3. Add each variable with `vercel env add NAME production`: FOOTBALL_API_1_KEY, FOOTBALL_API_2_KEY,
   UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN (KV_REST_API_URL / KV_REST_API_TOKEN also work).
4. `vercel --prod`. Framework preset "Other", no build command. `public/` is served statically;
   `vercel.json` sends `/api/*` to `api/index.js`.

## Providers
| | API-Football (API 1) | API Ninjas (API 2) |
|---|---|---|
| Auth header | x-apisports-key | X-Api-Key |
| Used for | player search, current teams, fixtures, live, leagues | fallback search and season fixtures |
| Free plan (from docs and public reports; run check:apis) | 100 requests/day, low per-minute cap, current season and next/last reportedly blocked | current season; live scores are premium |

If API 1 refuses next/last, the backend reads API 1's matches for yesterday, today and tomorrow and
takes the rest of the season from API 2.

## League pages (what the app uses now)
GET /api/leagues lists the leagues. GET /api/leagues/:code returns league, live[], upcoming[], recent[],
standings[], warnings[]. Fixtures and tables come from API Ninjas, live scores from API-Football.
Add or remove leagues in backend/config/leagues.js and public/leagues.js.
The player endpoints below still work but the pages no longer call them.

## Live panel
GET /api/live/:matchId returns a match in play with its events and line-ups. Commentary is written from
events (goals, cards, substitutions, VAR); neither provider supplies text commentary.
Live data is reused for LIVE_CACHE_SECONDS (default 90): watching one full match can use most of 100 daily requests.

## Finished matches
Results tab: games finished yesterday (UTC) open with scorers, events, line-ups, statistics and player ratings,
about 5 requests per match, cached 12 hours. Plan restrictions are shown in the panel.
Run `npm run check:apis` to see which sections your key allows.

## Endpoints
All return `{"success":true,...}` or `{"success":false,"error":{"code","message"}}`.

| Endpoint | Returns |
|---|---|
| GET /api/players/search?name= | players[] |
| GET /api/players/:playerId | player (current club, national team) |
| GET, POST {playerId}, DELETE /:playerId on /api/players/favourites | favourites[] |
| GET /api/matches/favourites | matches[] (live, upcoming, postponed, recent), warnings[] |
| GET /api/matches/live, upcoming, recent, national-teams | same, filtered to your favourites |
| GET /api/matches/player/:playerId | same, one player |
| GET /api/matches/leagues | leagues[] for your favourites' teams |

A match: matchId, homeTeam{id,name,logo}, awayTeam{...}, competition, competitionLogo, status
(SCHEDULED, LIVE, FINISHED, POSTPONED), minute, score{home,away}, startTime, favouritePlayers[], teamTypes[].
Unknown values are null.

## Limits to know
- `favouritePlayers` means the player's **team** is playing, not that he is in the line-up.
- National team comes from the provider's squad list; an uncalled or retired player may have none.
- No login: favourites belong to an anonymous browser cookie.
- On free plans a first load with many players can hit per-minute limits; it fills in on later refreshes.
- Fixtures refresh every 12 minutes, live every 60 seconds (only near kickoff), players every 9 hours, leagues daily.

## Fan features

- **Favourite team:** tap ☆ in a table. That club's matches show first. Saved in the browser.
- **Countdown, search and WhatsApp share:** on the leagues page.
- **Table zones:** colours follow the qualification labels sent by API Ninjas.
- **Install as an app:** needs the site on HTTPS (for example Vercel) or `localhost`.
  Android/desktop Chrome: open the menu (☰) and choose *Install app*, or use the browser's install option.
  iPhone: in Safari, tap Share, then *Add to Home Screen*.
