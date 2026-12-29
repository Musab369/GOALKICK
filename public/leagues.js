/* League choices and saved selection, shared by both pages. Codes match backend/config/leagues.js. */
(function () {
  const flag = body => `<svg viewBox="0 0 24 16" aria-hidden="true">${body}</svg>`;
  const bands = (colours, vertical) => colours.map((c, i) => vertical
    ? `<rect x="${i * 8}" width="8" height="16" fill="${c}"/>`
    : `<rect y="${i * 16 / 3}" width="24" height="5.4" fill="${c}"/>`).join('');
  const europe = flag('<rect width="24" height="16" fill="#003399"/><circle cx="12" cy="8" r="4.5" fill="none" stroke="#FFCC00" stroke-width="1.6" stroke-dasharray="1.2 1.15"/>');

  // League logos come from API-Football's image server, by league id.
  const IDS = { epl: 39, laliga: 140, seriea: 135, bundesliga: 78, ligue1: 61, ucl: 2, uel: 3, mls: 253 };
  const league = (code, name, country, short, flagSvg) =>
    ({ code, name, country, short, flag: flagSvg, logo: `https://media.api-sports.io/football/leagues/${IDS[code]}.png` });

  window.GoalKick = {
    KEY: 'goalkick.leagues',
    // Puts the logo inside `holder` once it loads; the text already there stays if it fails.
    showLogo(holder, url) {
      if (!url || !/^https:\/\//.test(url)) return;
      const img = new Image();
      img.alt = '';
      img.onload = () => { holder.replaceChildren(img); holder.classList.add('has-logo'); };
      img.src = url;
    },
    LEAGUES: [
      league('epl', 'Premier League', 'England', 'PL', flag('<rect width="24" height="16" fill="#fff"/><path d="M12 0v16M0 8h24" stroke="#CE1124" stroke-width="3.2"/>')),
      league('laliga', 'La Liga', 'Spain', 'LL', flag('<rect width="24" height="16" fill="#AA151B"/><rect y="4" width="24" height="8" fill="#F1BF00"/>')),
      league('seriea', 'Serie A', 'Italy', 'SA', flag(bands(['#009246', '#fff', '#CE2B37'], true))),
      league('bundesliga', 'Bundesliga', 'Germany', 'BL', flag(bands(['#000', '#DD0000', '#FFCE00']))),
      league('ligue1', 'Ligue 1', 'France', 'L1', flag(bands(['#0055A4', '#fff', '#EF4135'], true))),
      league('ucl', 'Champions League', 'Europe', 'UCL', europe),
      league('uel', 'Europa League', 'Europe', 'UEL', europe),
      league('mls', 'MLS', 'USA', 'MLS', flag('<rect width="24" height="16" fill="#fff"/><path d="M0 1h24M0 5h24M0 9h24M0 13h24" stroke="#B22234" stroke-width="2"/><rect width="11" height="8" fill="#3C3B6E"/>'))
    ],
    QUOTES: [
      'Talent wins games, but teamwork wins championships.',
      "Football is not just a game. It's an emotion.",
      'Some play football. Others make history.',
      'Greatness is earned, never given.'
    ],
    load() {
      try {
        const codes = JSON.parse(localStorage.getItem(this.KEY));
        return this.LEAGUES.filter(l => codes.includes(l.code)).map(l => l.code);
      } catch { return []; }
    },
    save(codes) {
      try { localStorage.setItem(this.KEY, JSON.stringify(codes)); } catch { /* continue without persistence */ }
    }
  };
})();
