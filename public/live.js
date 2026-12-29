/* Live match panel: scoreboard with scorers, commentary, line-ups and key players. */
window.GoalKickLive = function ({ el, mode = 'live' }) {
  const finished = mode === 'finished', upcoming = mode === 'upcoming';
  const TABS = upcoming ? ['Line-ups'] : finished ? ['Line-ups', 'Key players', 'Stats', 'Events'] : ['Commentary', 'Line-ups', 'Key players', 'Stats'];
  let matches = [], selected = null, tab = 0, data = null, message = '', stats = null;
  const root = el('div', 'live');

  const when = e => e.minute == null ? '' : `${e.minute}${e.extra ? `+${e.extra}` : ''}'`;
  const isGoal = e => e.type === 'goal' && e.detail !== 'Missed Penalty';

  function crest(team) {
    const node = el('span', 'crest big', team.name.slice(0, 1));
    window.GoalKick.showLogo(node, team.logo);
    return node;
  }

  // Own goals go to whichever side the score shows is a goal short.
  function scorers(match, events) {
    const sides = [match.homeTeam.id, match.awayTeam.id];
    const goals = events.filter(isGoal);
    const lists = sides.map(id => goals.filter(g => g.detail !== 'Own Goal' && g.teamId === id));
    for (const g of goals.filter(x => x.detail === 'Own Goal')) {
      const score = [match.score.home ?? 0, match.score.away ?? 0];
      let side = lists.findIndex((list, i) => list.length < score[i]);
      if (side < 0) side = g.teamId === sides[0] ? 0 : 1;
      lists[side].push(g);
    }
    return lists.map(list => {
      const byName = new Map();
      for (const g of list) {
        const name = g.player?.name || 'Scorer not listed';
        const mark = g.detail === 'Own Goal' ? ' (OG)' : g.detail === 'Penalty' ? ' (P)' : '';
        byName.set(name, [...(byName.get(name) || []), when(g) + mark]);
      }
      return [...byName].map(([name, times]) => `${name} ${times.join(', ')}`);
    });
  }

  function scoreboard(match, events) {
    const box = el('div', 'board');
    const top = el('div', 'match-top');
    const date = new Date(match.startTime).toLocaleDateString([], { day: 'numeric', month: 'short' });
    const kickoff = new Date(match.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    top.append(el('span', mode === 'live' ? 'live-pill' : 'done-pill', finished ? 'Full time' : upcoming ? 'Upcoming' : 'Live'), el('span', null, match.competition || ''),
      el('span', 'state', finished ? date : upcoming ? kickoff : match.minute != null ? `${match.minute}'` : ''));
    const row = el('div', 'versus');
    const side = team => { const node = el('div', 'side-team'); node.append(crest(team), el('strong', null, team.name)); return node; };
    const middle = el('div', 'middle');
    middle.append(el('span', 'big-score', `${match.score.home ?? '–'} : ${match.score.away ?? '–'}`), el('span', 'vs', 'Vs'));
    row.append(side(match.homeTeam), middle, side(match.awayTeam));
    const goals = el('div', 'scorers');
    goals.append(...scorers(match, events).map(list => {
      const ul = el('ul');
      ul.append(...list.map(line => el('li', null, `⚽ ${line}`)));
      return ul;
    }));
    box.append(top, row, goals, window.GoalKickExtras.shareLink(match));
    return box;
  }

  // Written only from the provider's events; nothing is invented.
  function describe(e, team) {
    const who = e.player?.name || 'a player';
    if (e.type === 'goal') {
      if (e.detail === 'Missed Penalty') return ['✖', `Penalty missed by ${who} (${team}).`];
      if (e.detail === 'Own Goal') return ['⚽', `Own goal by ${who}.`];
      const assist = e.assist ? ` Assist: ${e.assist.name}.` : '';
      return ['⚽', `Goal for ${team}! ${who} scores${e.detail === 'Penalty' ? ' from the penalty spot' : ''}.${assist}`];
    }
    if (e.type === 'card') return [/red/i.test(e.detail) ? '🟥' : '🟨', `${e.detail || 'Card'}: ${who} (${team}).${e.note ? ` ${e.note}.` : ''}`];
    if (e.type === 'subst') return ['⇄', `${team} substitution: ${[e.player?.name, e.assist?.name].filter(Boolean).join(' and ')}.`];
    return ['•', `${e.type === 'var' ? 'VAR' : e.type}: ${[e.detail, e.player?.name].filter(Boolean).join(', ')} (${team}).`];
  }

  function commentary(match, events) {
    if (!events.length) return el('p', 'empty', 'No key events yet.');
    const list = el('ol', 'feed');
    const names = { [match.homeTeam.id]: match.homeTeam.name, [match.awayTeam.id]: match.awayTeam.name };
    list.append(...events.map((e, i) => [e, i]).sort(([a, i], [b, j]) => (b.minute - a.minute) || ((b.extra || 0) - (a.extra || 0)) || j - i)
      .map(([e]) => {
        const [icon, text] = describe(e, names[e.teamId] || '');
        const item = el('li', isGoal(e) ? 'goal' : null);
        item.append(el('b', null, when(e)), el('span', 'icon', icon), el('p', null, text));
        return item;
      }));
    return list;
  }

  const grade = r => r >= 7 ? 'high' : r >= 5 ? 'mid' : 'poor';

  // Goals, assists, cards and substitutions for each player, taken from the match events.
  function marks(events, starterIds) {
    const found = new Map();
    const of = id => {
      if (!found.has(id)) found.set(id, { goals: 0, assists: 0, card: null, off: null, on: null });
      return found.get(id);
    };
    for (const e of events) {
      if (isGoal(e) && e.detail !== 'Own Goal') {
        if (e.player?.id) of(e.player.id).goals += 1;
        if (e.assist?.id) of(e.assist.id).assists += 1;
      } else if (e.type === 'card' && e.player?.id) {
        const card = of(e.player.id);
        if (/red/i.test(e.detail)) card.card = 'red'; else card.card ||= 'yellow';
      } else if (e.type === 'subst') {
        // The provider does not fix which name is leaving: it is whoever was already playing.
        const pair = [e.player?.id, e.assist?.id].filter(Boolean);
        const out = pair.find(id => starterIds.has(id) || of(id).on != null);
        if (!out) continue;
        of(out).off = when(e);
        const into = pair.find(id => id !== out);
        if (into) { of(into).on = when(e); }
      }
    }
    return id => found.get(id) || {};
  }

  function face(p, mark, rating) {
    const node = el('span', 'face');
    const photo = el('span', 'mugshot');
    if (p.id) window.GoalKick.showLogo(photo, `https://media.api-sports.io/football/players/${p.id}.png`);
    node.append(photo);
    const badge = (cls, text, label) => { const b = el('i', cls, text); b.title = label; b.setAttribute('aria-label', label); node.append(b); };
    if (mark.off) badge('mark off', '↓', `Substituted ${mark.off}`);
    if (mark.card) badge(`mark booked ${mark.card}`, '', `${mark.card} card`);
    if (mark.goals) badge('mark scored', `⚽${mark.goals > 1 ? mark.goals : ''}`, `${mark.goals} goal${mark.goals > 1 ? 's' : ''}`);
    if (mark.assists) badge('mark assisted', `👟${mark.assists > 1 ? mark.assists : ''}`, `${mark.assists} assist${mark.assists > 1 ? 's' : ''}`);
    if (rating) badge(`score ${grade(rating)}`, rating.toFixed(1), `Rating ${rating.toFixed(1)}`);
    return node;
  }

  function rowsOf(players) {
    const rows = new Map();
    const order = { G: 1, D: 2, M: 3, F: 4 };
    for (const p of players) {
      const [row, col] = /^\d+:\d+$/.test(p.grid || '') ? p.grid.split(':').map(Number) : [order[p.position] || 5, 0];
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push({ ...p, col });
    }
    return [...rows.keys()].sort((a, b) => a - b).map(k => rows.get(k).sort((a, b) => a.col - b.col));
  }

  // One line-up: faces before and during a match, the same pitch with ratings after it.
  function lineups(match, teams, events, ratings) {
    if (!teams.some(t => t.players.length))
      return el('p', 'empty', upcoming ? 'Line-ups are not announced yet. They usually appear shortly before kick-off.' : 'Line-ups are not available for this match.');
    const rated = new Map(finished ? ratings.flatMap(t => t.players).map(p => [p.id, p.rating]) : []);
    const mark = marks(events, new Set(teams.flatMap(t => t.players.map(p => p.id))));
    const sides = [match.homeTeam, match.awayTeam].map(team => ({ team, lineup: teams.find(t => t.teamId === team.id) }));
    const wrap = el('div', 'lineup');
    if (finished && !rated.size) wrap.append(el('p', 'warnings', 'Player ratings are not available for this match.'));

    const title = ({ team, lineup }) => {
      const bar = el('div', 'team-bar');
      const logo = el('span', 'crest', team.name.slice(0, 1));
      window.GoalKick.showLogo(logo, team.logo);
      bar.append(logo, el('strong', null, team.name), el('span', 'formation', lineup?.formation || ''));
      return bar;
    };
    const pitch = el('div', 'ground');
    sides.forEach(({ lineup }, i) => {
      const half = el('div', `half ${i ? 'lower' : 'upper'}`);
      for (const players of rowsOf(lineup?.players || [])) {
        const line = el('div', 'line');
        line.append(...players.map(p => {
          const spot = el('div', 'spot');
          spot.append(face(p, mark(p.id), rated.get(p.id)), el('span', 'label', `${p.number ?? ''} ${p.name}`));
          spot.title = p.name;
          return spot;
        }));
        half.append(line);
      }
      pitch.append(half);
    });

    const bench = el('div', 'dugout');
    bench.append(el('h4', null, 'Bench'));
    const columns = el('div', 'benches');
    sides.forEach(({ lineup }, i) => {
      const list = el('ul', i ? 'right' : null);
      // After a substitution, those who came on are listed first.
      const subs = [...(lineup?.substitutes || [])].sort((a, b) => Boolean(mark(b.id).on) - Boolean(mark(a.id).on));
      list.append(...subs.map(p => {
        const item = el('li');
        const info = el('div');
        info.append(el('strong', null, p.name), el('small', null, mark(p.id).on ? `↑ ${mark(p.id).on}` : `${p.number ?? ''}`));
        item.append(face(p, mark(p.id), rated.get(p.id)), info);
        return item;
      }));
      columns.append(list);
    });
    bench.append(columns);
    wrap.append(title(sides[0]), pitch, title(sides[1]), bench);
    return wrap;
  }

  // Players who have scored or assisted in this match.
  function keyPlayers(match, events, teams) {
    const found = new Map();
    const add = (p, e, key) => {
      if (!p) return;
      const entry = found.get(p.id ?? p.name) || { ...p, teamId: e.teamId, goals: 0, assists: 0 };
      entry[key] += 1;
      found.set(p.id ?? p.name, entry);
    };
    events.filter(e => isGoal(e) && e.detail !== 'Own Goal').forEach(e => { add(e.player, e, 'goals'); add(e.assist, e, 'assists'); });
    if (!found.size) return el('p', 'empty', 'No goals or assists yet.');
    const squad = teams.flatMap(t => t.players);
    const grid = el('div', 'stars');
    grid.append(...[...found.values()].sort((a, b) => b.goals - a.goals || b.assists - a.assists).map(p => {
      const card = el('article', 'star');
      const number = squad.find(s => s.id === p.id)?.number;
      const photo = el('span', 'photo', p.name.slice(0, 1));
      if (p.id) window.GoalKick.showLogo(photo, `https://media.api-sports.io/football/players/${p.id}.png`);
      const team = p.teamId === match.homeTeam.id ? match.homeTeam.name : match.awayTeam.name;
      const tally = [p.goals && `${p.goals} goal${p.goals > 1 ? 's' : ''}`, p.assists && `${p.assists} assist${p.assists > 1 ? 's' : ''}`].filter(Boolean).join(', ');
      card.append(el('span', 'number', number ?? ''), photo, el('strong', null, p.name), el('small', null, `${team} · ${tally}`));
      return card;
    }));
    return grid;
  }

  // [provider's name, label shown]
  const STATS = [['Ball Possession', 'Ball possession'], ['Total Shots', 'Total shots'], ['Shots on Goal', 'Shots on target'],
    ['Passes %', 'Passing accuracy'], ['Corner Kicks', 'Corners'], ['Offsides', 'Offsides'], ['Fouls', 'Fouls committed'],
    ['Yellow Cards', 'Yellow cards'], ['Red Cards', 'Red cards']];

  function statTable(match) {
    if (!stats) return el('p', 'empty', 'Loading statistics…');
    const [home, away] = [match.homeTeam, match.awayTeam].map(t => stats.find(s => s.teamId === t.id)?.values || {});
    const known = new Map(STATS);
    const keys = [...new Set([...known.keys(), ...Object.keys(home), ...Object.keys(away)])];
    const rows = keys.filter(key => home[key] != null || away[key] != null)
      .map(key => [key, known.get(key) || key.replace(/_/g, ' ')]);
    if (!rows.length) return el('p', 'empty', 'Statistics are not available for this match.');
    const table = el('div', 'stats');
    const row = (a, label, b, cls) => {
      const node = el('div', cls || 'stat');
      node.append(el('b', null, a), el('span', null, label), el('b', null, b));
      return node;
    };
    table.append(row(match.homeTeam.name, `${match.score.home ?? '–'} : ${match.score.away ?? '–'}`, match.awayTeam.name, 'stat head'),
      ...rows.map(([key, label]) => row(home[key] ?? '–', label, away[key] ?? '–')));
    return table;
  }

  async function loadStats() {
    const id = selected;
    if (!id || TABS[tab] !== 'Stats') return;
    try {
      const body = await (await fetch(`/api/live/${encodeURIComponent(id)}/stats`)).json();
      if (id !== selected) return;
      stats = body.success ? body.statistics : stats || [];
    } catch { if (id !== selected) return; stats = stats || []; }
    render();
  }

  const sideName = (match, teamId) => teamId === match.homeTeam.id ? match.homeTeam.name : match.awayTeam.name;

  // After full time the key players are the three best rated on each side.
  function topRated(match, ratings) {
    const grid = el('div', 'stars');
    for (const team of ratings) {
      for (const p of team.players.filter(x => x.rating).sort((a, b) => b.rating - a.rating).slice(0, 3)) {
        const card = el('article', 'star');
        const photo = el('span', 'photo', p.name.slice(0, 1));
        if (p.id) window.GoalKick.showLogo(photo, `https://media.api-sports.io/football/players/${p.id}.png`);
        card.append(el('span', 'number', p.number ?? ''), photo, el('strong', null, p.name),
          el('small', null, sideName(match, team.teamId)), el('b', 'rating', p.rating.toFixed(1)));
        grid.append(card);
      }
    }
    return grid;
  }

  function render() {
    if (!matches.length) return root.replaceChildren(...(mode === 'live' ? [el('p', 'empty', 'No live matches right now.')] : []));
    if (!selected) return root.replaceChildren(); // upcoming line-ups load only when asked for
    const nodes = [];
    if (matches.length > 1 && !upcoming) {
      const picker = el('div', 'chips match-picker');
      picker.append(...matches.map(m => {
        const chip = el('button', 'chip', `${m.homeTeam.name} v ${m.awayTeam.name}`);
        chip.type = 'button';
        chip.setAttribute('aria-pressed', String(m.matchId === selected));
        chip.onclick = () => select(m.matchId);
        return chip;
      }));
      nodes.push(picker);
    }
    const match = data?.match || matches.find(m => m.matchId === selected);
    const events = data?.events || [];
    const teams = data?.lineups || [];
    const ratings = data?.ratings || [];
    nodes.push(scoreboard(match, events));
    if (message) nodes.push(el('p', 'warnings', message));
    if (data) {
      const tabs = el('div', finished ? 'sub-tabs many' : 'sub-tabs');
      tabs.append(...TABS.map((label, i) => {
        const button = el('button', 'chip', label);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(i === tab));
        button.onclick = () => { tab = i; render(); loadStats(); };
        return button;
      }));
      const panel = el('div', 'panel-body');
      const views = {
        Commentary: () => commentary(match, events),
        Events: () => commentary(match, events),
        'Line-ups': () => lineups(match, teams, events, ratings),
        'Key players': () => ratings.some(t => t.players.some(p => p.rating)) ? topRated(match, ratings) : keyPlayers(match, events, teams),
        Stats: () => statTable(match)
      };
      panel.append(views[TABS[tab]]());
      nodes.push(tabs, panel);
    }
    root.replaceChildren(...nodes);
  }

  async function load() {
    const id = selected;
    if (!id) return;
    try {
      const body = await (await fetch(`/api/live/${encodeURIComponent(id)}`)).json();
      if (id !== selected) return;
      if (!body.success) message = body.error.message;
      else {
        data = body;
        message = [body.stale && 'Updates are paused, showing the last data received.', ...body.warnings].filter(Boolean).join(' ');
      }
    } catch { if (id !== selected) return; message = 'Live details could not be loaded.'; }
    render();
    await loadStats();
  }

  function choose(id) {
    if (id !== selected) { selected = id; data = null; stats = null; message = ''; }
  }
  function select(id) { choose(id); render(); load(); }

  return {
    setMatches(list) {
      matches = list;
      choose(list.some(m => m.matchId === selected) ? selected : upcoming ? null : list[0]?.matchId || null);
      render();
    },
    element: () => root,
    load,
    select
  };
};
