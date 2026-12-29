/* Favourite teams, kick-off countdown, WhatsApp sharing and app installation. */
(function () {
  const KEY = 'goalkick.teams';
  // Providers spell some clubs differently ("Wolves", "Newcastle United").
  const ALIASES = { wolves: 'wolverhampton wanderers', 'bayern munich': 'bayern munchen', spurs: 'tottenham', psg: 'paris saint germain' };
  const OPTIONAL = new Set(['united', 'city', 'hotspur', 'wanderers', 'albion', 'town', 'calcio', 'milan', 'bilbao', 'ac', 'as', 'ss', 'ssc', 'rc', 'rcd', 'ud', 'sv', 'fsv', 'vfl', 'vfb', 'tsg', '1', '1899', '04', '05']);
  const plain = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9 ]+/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const keyOf = name => {
    const key = plain(name).split(' ').filter(w => !['fc', 'cf', 'afc', 'sc', 'club', 'de', 'cd'].includes(w)).join(' ');
    return ALIASES[key] || key;
  };
  function sameTeam(a, b) {
    const [short, long] = [keyOf(a).split(' '), keyOf(b).split(' ')].sort((x, y) => x.length - y.length);
    return short.every(w => long.includes(w)) && long.every(w => short.includes(w) || OPTIONAL.has(w));
  }

  let teams = [];
  try { teams = JSON.parse(localStorage.getItem(KEY)).filter(t => typeof t === 'string'); } catch { /* none saved */ }
  const isFavourite = name => teams.some(t => sameTeam(t, name));
  function toggle(name) {
    teams = isFavourite(name) ? teams.filter(t => !sameTeam(t, name)) : [...teams, name];
    try { localStorage.setItem(KEY, JSON.stringify(teams)); } catch { /* kept until the page closes */ }
  }
  const hasFavourite = m => isFavourite(m.homeTeam.name) || isFavourite(m.awayTeam.name);
  const favouritesFirst = list => [...list].sort((a, b) => hasFavourite(b) - hasFavourite(a));

  function countdown(start) {
    const minutes = Math.ceil((new Date(start) - Date.now()) / 60000);
    if (minutes <= 0) return minutes > -10 ? 'Starting now' : 'Waiting for an update';
    const d = Math.floor(minutes / 1440), h = Math.floor(minutes % 1440 / 60), m = minutes % 60;
    return `Starts in ${d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`}`;
  }
  setInterval(() => document.querySelectorAll('[data-start]').forEach(n => { n.textContent = countdown(n.dataset.start); }), 15000);

  function shareLink(m) {
    const { homeTeam: h, awayTeam: a, score } = m;
    const when = new Date(m.startTime).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    let text = m.status === 'SCHEDULED' ? `${h.name} vs ${a.name}, ${when}`
      : `${h.name} ${score.home ?? '–'} - ${score.away ?? '–'} ${a.name} (${m.status === 'LIVE' ? `Live${m.minute ? ` ${m.minute}'` : ''}` : m.status === 'FINISHED' ? 'Full time' : 'Postponed'})`;
    if (m.competition) text += ` · ${m.competition}`;
    text += ' · via GoalKick';
    // A localhost address would be useless to the person receiving it.
    if (location.protocol === 'https:') text += ` ${location.origin}`;
    const link = document.createElement('a');
    link.className = 'share';
    link.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Share ↗';
    link.setAttribute('aria-label', `Share ${h.name} against ${a.name} on WhatsApp`);
    for (const type of ['click', 'keydown']) link.addEventListener(type, e => e.stopPropagation());
    return link;
  }

  // Install: Chrome and Edge offer a prompt; iPhone uses Safari's "Add to Home Screen".
  let prompt = null;
  const installButton = () => document.getElementById('install');
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    prompt = e;
    if (installButton()) installButton().hidden = false;
  });
  document.addEventListener('click', async e => {
    if (e.target.id !== 'install' || !prompt) return;
    prompt.prompt();
    await prompt.userChoice;
    prompt = null;
    e.target.hidden = true;
  });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.register('/sw.js').catch(() => { /* the site still works */ });

  window.GoalKickExtras = { plain, sameTeam, isFavourite, toggle, hasFavourite, favouritesFirst, countdown, shareLink };
})();
