(function () {
  const { LEAGUES } = window.GoalKick;
  const extras = window.GoalKickExtras;
  const $ = id => document.getElementById(id);
  const chosen = window.GoalKick.load();
  const shown = LEAGUES.filter(l => !chosen.length || chosen.includes(l.code));
  let current = shown[0].code;
  let timer;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text; // API text is never inserted as HTML
    return node;
  };

  function teamRow(team, goals) {
    const row = el('div', 'team');
    const crest = el('span', 'crest', team.name.slice(0, 1));
    window.GoalKick.showLogo(crest, team.logo);
    const name = el('span', 'team-name', team.name);
    if (extras.isFavourite(team.name)) name.append(el('span', 'fav-mark', ' ★'));
    row.append(crest, name, el('b', 'goals', goals ?? '–'));
    return row;
  }

  function matchCard(m) {
    const card = el('article', `match ${m.status.toLowerCase()}`);
    const top = el('div', 'match-top');
    const when = new Date(m.startTime).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const label = m.status === 'LIVE' ? `Live${m.minute ? ` ${m.minute}'` : ''}` : m.status === 'FINISHED' ? 'Full time' : 'Upcoming';
    top.append(el('span', null, when), el('span', 'state', label));
    card.append(top, teamRow(m.homeTeam, m.score.home), teamRow(m.awayTeam, m.score.away));
    const actions = el('div', 'card-actions');
    const timer = el('span', 'countdown');
    if (m.status === 'SCHEDULED') {
      timer.dataset.start = m.startTime;
      timer.textContent = extras.countdown(m.startTime);
    }
    actions.append(timer, extras.shareLink(m));
    card.append(actions);
    card.dataset.teams = extras.plain(`${m.homeTeam.name} ${m.awayTeam.name}`);
    if (extras.hasFavourite(m)) card.classList.add('favourite');
    return card;
  }

  let view = null; // selected view; chosen automatically on first load of a league
  const VIEWS = ['Live', 'Upcoming', 'Results', 'Table'];

  function matchList(matches, emptyText) {
    const grid = el('div', 'panels');
    grid.append(...(matches.length ? matches.map(matchCard) : [el('p', 'empty', emptyText)]));
    return grid;
  }

  // Swipeable strip of the most relevant matches, with position dots.
  function carousel(matches) {
    const wrap = el('section', 'carousel');
    if (!matches.length) return wrap;
    const track = el('div', 'track');
    track.append(...matches.map(matchCard));
    const dots = el('div', 'dots');
    dots.setAttribute('aria-hidden', 'true');
    dots.append(...matches.map((_, i) => el('i', i ? null : 'on')));
    track.addEventListener('scroll', () => {
      const max = track.scrollWidth - track.clientWidth;
      const at = max > 0 ? Math.round(track.scrollLeft / max * (matches.length - 1)) : 0;
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
    }, { passive: true });
    wrap.append(track, dots);
    return wrap;
  }

  // Tabs above pages that can also be swiped, like a scorecard.
  function pager(pages) {
    const tabs = el('div', 'views');
    tabs.setAttribute('role', 'tablist');
    const track = el('div', 'pager');
    const buttons = VIEWS.map((label, i) => {
      const button = el('button', null, label);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.onclick = () => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
      return button;
    });
    const panels = pages.map((content, i) => {
      const panel = el('div', 'page');
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-label', VIEWS[i]);
      panel.append(content);
      return panel;
    });
    function sync() {
      if (!track.isConnected || !panels[view]) return; // replaced by a newer render
      buttons.forEach((b, i) => b.setAttribute('aria-selected', String(i === view)));
      panels.forEach((p, i) => { p.inert = i !== view; });
      track.style.height = `${panels[view].offsetHeight}px`;
    }
    track.addEventListener('scroll', () => {
      if (!track.clientWidth) return;
      const next = Math.round(track.scrollLeft / track.clientWidth);
      if (next !== view) { view = next; sync(); if (view === 2) played.load(); }
    }, { passive: true });
    tabs.append(...buttons);
    track.append(...panels);
    // Height follows the visible page; also realigns after rotation or resize.
    // Realign only when the width changes: a height change must not interrupt a swipe.
    let width = 0;
    new ResizeObserver(() => {
      if (track.clientWidth !== width) { width = track.clientWidth; track.scrollLeft = view * width; }
      sync();
    }).observe(track);
    panels.forEach(p => new ResizeObserver(sync).observe(p));
    const wrap = el('div');
    wrap.append(tabs, track);
    return wrap;
  }

  const COLUMNS = [['#', 'rank'], ['Team', 'team'], ['P', 'played'], ['W', 'won', 1], ['D', 'drawn', 1], ['L', 'lost', 1], ['GD', 'goalDifference'], ['Pts', 'points']];

  // The label comes from the data provider; the colour only groups similar ones.
  const zone = q => !q ? '' : /relegat/i.test(q) ? 'down' : /champions/i.test(q) ? 'ucl' : /europa/i.test(q) ? 'uel' : /conference/i.test(q) ? 'uecl' : 'other';

  function tableOf(rows) {
    const table = el('table', 'table');
    const head = el('tr');
    head.append(...COLUMNS.map(([label, , extra]) => el('th', extra ? 'extra' : null, label)));
    table.append(head, ...rows.map(r => {
      const tr = el('tr', zone(r.qualification) ? `zone ${zone(r.qualification)}` : null);
      if (r.qualification) tr.title = r.qualification;
      tr.append(...COLUMNS.map(([, key, extra]) => el('td', extra ? 'extra' : null, r[key] ?? '–')));
      const favourite = extras.isFavourite(r.team);
      if (favourite) tr.classList.add('favourite');
      const star = el('button', 'star-button', favourite ? '★' : '☆');
      star.type = 'button';
      star.setAttribute('aria-pressed', String(favourite));
      star.setAttribute('aria-label', `${favourite ? 'Unfollow' : 'Follow'} ${r.team}`);
      star.onclick = async () => {
        extras.toggle(r.team);
        const label = `${extras.isFavourite(r.team) ? 'Unfollow' : 'Follow'} ${r.team}`;
        render(latest);
        [...$('content').querySelectorAll('.star-button')].find(b => b.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
        await live.load();
      };
      const crest = el('span', 'crest small', r.team.slice(0, 1));
      window.GoalKick.showLogo(crest, r.logo);
      const name = el('span', 'club');
      name.append(star, crest, el('span', null, r.team));
      tr.children[1].replaceChildren(name);
      return tr;
    }));
    const scroller = el('div', 'table-wrap');
    scroller.append(table);
    return scroller;
  }

  function standings(rows) {
    const wrap = el('section');
    if (!rows.length) { wrap.append(el('p', 'empty', 'The table is not available right now.')); return wrap; }
    const mine = rows.filter(r => extras.isFavourite(r.team));
    if (mine.length) wrap.append(el('h3', 'section-title', 'Your team'), tableOf(mine), el('h3', 'section-title', 'Full table'));
    else wrap.append(el('p', 'empty hint-line', 'Tap ☆ to follow a team. Its matches will show first.'));
    for (const group of [...new Set(rows.map(r => r.group))]) {
      if (group) wrap.append(el('h3', 'empty', group));
      wrap.append(tableOf(rows.filter(r => r.group === group)));
    }
    const labels = [...new Set(rows.map(r => r.qualification).filter(Boolean))];
    if (labels.length) {
      const legend = el('ul', 'legend');
      legend.append(...labels.map(label => el('li', zone(label), label)));
      wrap.append(legend);
    }
    return wrap;
  }

  function applyFilter() {
    const query = extras.plain($('filter').value);
    $('content').querySelectorAll('.pager .panels').forEach(list => {
      list.querySelector('.no-result')?.remove();
      const cards = [...list.querySelectorAll('.match')];
      cards.forEach(card => { card.hidden = !card.dataset.teams.includes(query); });
      if (cards.length && cards.every(card => card.hidden)) list.append(el('p', 'empty no-result', 'No matches for that team here.'));
    });
  }
  $('filter').addEventListener('input', () => {
    applyFilter();
    // Live and Table have no list to filter, so jump to Upcoming.
    if ($('filter').value && (view === 0 || view === 3)) $('content').querySelectorAll('.views button')[1]?.click();
  });

  const live = window.GoalKickLive({ el });
  const played = window.GoalKickLive({ el, mode: 'finished' });
  const next = window.GoalKickLive({ el, mode: 'upcoming' });

  function clickable(card, open) {
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.onclick = open;
    card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  }

  // Cards that have details open them in the panel above the list.
  function detailsView(panel, matches, openable, emptyText, hint) {
    const wrap = el('div', 'results-view');
    const list = matchList(matches, emptyText);
    [...list.querySelectorAll('.match')].forEach((card, i) => {
      if (!openable(matches[i])) return;
      card.append(el('p', 'match-foot', hint));
      clickable(card, () => { panel.select(matches[i].matchId); panel.element().scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    });
    panel.setMatches(matches.filter(openable));
    wrap.append(panel.element(), list);
    return wrap;
  }
  const hasDetails = m => m.matchId.startsWith('af-');
  const today = m => hasDetails(m) && m.startTime.slice(0, 10) === new Date().toISOString().slice(0, 10);
  const resultsView = matches => detailsView(played, matches, hasDetails, 'No recent results available.', 'Tap for line-ups, ratings and stats');
  const upcomingView = matches => detailsView(next, matches, today, 'No upcoming matches available.', 'Tap for line-ups');

  let latest = null;
  function render(data) {
    latest = data;
    const body = { ...data, live: extras.favouritesFirst(data.live), upcoming: extras.favouritesFirst(data.upcoming), recent: extras.favouritesFirst(data.recent) };
    view ??= body.live.length ? 0 : body.upcoming.length ? 1 : body.recent.length ? 2 : 3;
    const scrolled = $('content').querySelector('.track')?.scrollLeft || 0;
    const featured = [...body.live, ...body.upcoming.slice(0, 4), ...body.recent.slice(0, 3)];
    live.setMatches(body.live);
    $('content').replaceChildren(carousel(featured), pager([
      live.element(),
      upcomingView(body.upcoming),
      resultsView(body.recent),
      standings(body.standings)]));
    const track = $('content').querySelector('.track');
    if (track) track.scrollLeft = scrolled; // keep the reader's place on refresh
    applyFilter();
    // Tapping a card in the top strip opens it in the matching view.
    $('content').querySelectorAll('.carousel .match').forEach((card, i) => {
      const match = featured[i];
      const [panel, index] = match.status === 'LIVE' ? [live, 0]
        : match.status === 'SCHEDULED' && today(match) ? [next, 1]
        : match.status === 'FINISHED' && hasDetails(match) ? [played, 2] : [];
      if (!panel) return;
      clickable(card, () => {
        panel.select(match.matchId);
        const views = $('content').querySelectorAll('.views button');
        views[index].click();
        $('content').querySelector('.views').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  async function refresh() {
    clearTimeout(timer);
    const code = current;
    let delay = 5 * 60_000;
    try {
      let body;
      try { body = await (await fetch(`/api/leagues/${code}`)).json(); }
      catch { throw new Error('The GoalKick server could not be reached.'); }
      if (code !== current) return; // the user switched leagues meanwhile
      if (!body.success) throw new Error(body.error.message);
      $('warnings').replaceChildren(...body.warnings.map(w => el('li', null, w)));
      render(body);
      await live.load();
      if (view === 1) await next.load();
      if (view === 2) await played.load();
      if (body.live.length) delay = 60_000;
    } catch (err) {
      if (code !== current) return;
      $('warnings').replaceChildren();
      $('content').replaceChildren(el('p', 'empty', err.message));
    }
    // Do not spend requests while the tab is in the background.
    timer = setTimeout(function tick() {
      if (document.hidden) timer = setTimeout(tick, delay);
      else refresh();
    }, delay);
  }

  $('tabs').append(...shown.map(l => {
    const tab = el('button', 'chip', l.name);
    tab.type = 'button';
    const badge = el('span', 'tab-logo');
    tab.prepend(badge);
    window.GoalKick.showLogo(badge, l.logo);
    tab.setAttribute('aria-pressed', String(l.code === current));
    tab.onclick = () => {
      current = l.code;
      view = null;
      tab.scrollIntoView({ block: 'nearest', inline: 'center' });
      for (const t of $('tabs').children) t.setAttribute('aria-pressed', String(t === tab));
      $('content').replaceChildren(el('p', 'empty', `Loading ${l.name}…`));
      refresh();
    };
    return tab;
  }));
  // Spin while loading, always for at least one full turn so a click is visibly received.
  $('refresh').onclick = async () => {
    const button = $('refresh');
    button.disabled = true;
    button.classList.add('spinning');
    await Promise.all([refresh(), new Promise(done => setTimeout(done, 800))]);
    button.classList.remove('spinning');
    button.disabled = false;
  };

  // Sidebar: its buttons drive the same league tabs, so both stay in step.
  const side = $('side'), menu = $('menu');
  const wide = window.matchMedia('(min-width: 900px)');
  const tabs = [...$('tabs').children];
  const links = shown.map((l, i) => {
    const link = el('button', 'side-item');
    link.type = 'button';
    const badge = el('span', 'side-badge', l.short);
    window.GoalKick.showLogo(badge, l.logo);
    link.append(badge, el('span', null, l.name));
    link.onclick = () => { tabs[i].click(); setOpen(false); };
    return link;
  });
  $('side-leagues').append(...links);
  const mark = () => links.forEach((link, i) => link.setAttribute('aria-current', String(shown[i].code === current)));
  $('tabs').addEventListener('click', mark);

  function setOpen(open) {
    const drawer = !wide.matches;
    const wasOpen = document.body.classList.contains('menu-open');
    open = open && drawer;
    document.body.classList.toggle('menu-open', open);
    menu.setAttribute('aria-expanded', String(open));
    side.inert = drawer && !open;
    for (const node of document.querySelectorAll('.topbar, main, .refresh')) node.inert = open;
    if (open) $('side-close').focus();
    else if (wasOpen && drawer) menu.focus();
  }
  menu.onclick = () => setOpen(true);
  $('side-close').onclick = $('scrim').onclick = () => setOpen(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  wide.addEventListener('change', () => setOpen(false));
  // Swipe left on the open drawer to close it.
  let startX = null;
  side.addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
  side.addEventListener('touchend', e => {
    if (startX !== null && startX - e.changedTouches[0].clientX > 60) setOpen(false);
    startX = null;
  }, { passive: true });

  setOpen(false);
  mark();
  refresh();
})();
