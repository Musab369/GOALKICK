/* Player data. To show a photo, put a licensed image at the `photo` path
   (portrait, about 600x750). Until then the card shows a designed fallback. */
(function () {
  const stripe = (dir, colours) => colours.map(([c, start, size]) => dir === 'v'
    ? `<rect x="${start}" width="${size}" height="16" fill="${c}"/>`
    : `<rect y="${start}" width="24" height="${size}" fill="${c}"/>`).join('');
  const flag = body => `<svg viewBox="0 0 24 16" aria-hidden="true">${body}</svg>`;

  const FLAGS = {
    Argentina: flag(stripe('h', [['#74ACDF', 0, 16], ['#fff', 5.33, 5.34]]) + '<circle cx="12" cy="8" r="1.8" fill="#F6B40E"/>'),
    Portugal: flag(stripe('v', [['#FF0000', 0, 24], ['#006600', 0, 9.6]]) + '<circle cx="9.6" cy="8" r="3" fill="#FFCC00"/><circle cx="9.6" cy="8" r="1.6" fill="#fff"/>'),
    France: flag(stripe('v', [['#0055A4', 0, 8], ['#fff', 8, 8], ['#EF4135', 16, 8]])),
    Norway: flag('<rect width="24" height="16" fill="#BA0C2F"/><path d="M8 0v16M0 8h24" stroke="#fff" stroke-width="4"/><path d="M8 0v16M0 8h24" stroke="#00205B" stroke-width="2"/>'),
    Brazil: flag('<rect width="24" height="16" fill="#009C3B"/><path d="M12 2l10 6-10 6L2 8z" fill="#FFDF00"/><circle cx="12" cy="8" r="3.4" fill="#002776"/>'),
    Spain: flag(stripe('h', [['#AA151B', 0, 16], ['#F1BF00', 4, 8]])),
    England: flag('<rect width="24" height="16" fill="#fff"/><path d="M12 0v16M0 8h24" stroke="#CE1124" stroke-width="3.2"/>')
  };

  const player = (id, name, country, position, initials) =>
    ({ id, name, country, position, initials, photo: `assets/players/${id}.webp` });

  window.GoalKick = {
    FLAGS,
    STORAGE_KEY: 'goalkick.favouritePlayer',
    PLAYERS: [
      player('messi', 'Lionel Messi', 'Argentina', 'Forward', 'LM'),
      player('ronaldo', 'Cristiano Ronaldo', 'Portugal', 'Forward', 'CR'),
      player('mbappe', 'Kylian Mbappé', 'France', 'Forward', 'KM'),
      player('haaland', 'Erling Haaland', 'Norway', 'Striker', 'EH'),
      player('neymar', 'Neymar Jr.', 'Brazil', 'Forward', 'NJ'),
      player('yamal', 'Lamine Yamal', 'Spain', 'Winger', 'LY'),
      player('bellingham', 'Jude Bellingham', 'England', 'Midfielder', 'JB'),
      player('vinicius', 'Vinícius Jr.', 'Brazil', 'Winger', 'VJ')
    ],
    QUOTES: [
      'Talent wins games, but teamwork wins championships.',
      "Football is not just a game. It's an emotion.",
      'Some play football. Others make history.',
      'Greatness is earned, never given.'
    ],
    // Storage can be blocked (private mode, strict settings); never let that break the page.
    load() {
      try { return JSON.parse(localStorage.getItem(this.STORAGE_KEY)); } catch { return null; }
    },
    save(p) {
      try {
        if (p) localStorage.setItem(this.STORAGE_KEY, JSON.stringify(p));
        else localStorage.removeItem(this.STORAGE_KEY);
      } catch { /* continue without persistence */ }
    }
  };
})();
