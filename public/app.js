(function () {
  const { LEAGUES, QUOTES } = window.GoalKick;
  const rail = document.getElementById('rail');
  const status = document.getElementById('status');
  const hint = document.getElementById('hint');
  const selected = new Set(window.GoalKick.load());

  LEAGUES.forEach((l, i) => {
    const li = document.createElement('li');
    li.style.setProperty('--i', i);
    li.innerHTML = `
      <button type="button" class="card" data-code="${l.code}" aria-pressed="false">
        <span class="portrait">
          <span class="fallback" aria-hidden="true">${l.short}</span>
          <span class="check" aria-hidden="true">&#10003;</span>
        </span>
        <span class="name">${l.name}</span>
        <span class="meta">${l.flag}${l.country}</span>
      </button>`;
    window.GoalKick.showLogo(li.querySelector('.fallback'), l.logo);
    rail.append(li);
  });

  function render() {
    rail.querySelectorAll('.card').forEach(card =>
      card.setAttribute('aria-pressed', String(selected.has(card.dataset.code))));
    hint.textContent = selected.size
      ? `${selected.size} ${selected.size === 1 ? 'league' : 'leagues'} selected.`
      : 'No pick? You will see every league.';
  }

  rail.addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card) return;
    const { code } = card.dataset;
    const name = LEAGUES.find(l => l.code === code).name;
    if (selected.delete(code)) status.textContent = `${name} removed`;
    else { selected.add(code); status.textContent = `${name} selected`; }
    render();
  });

  const quote = document.getElementById('quote');
  let q = 0;
  setInterval(() => {
    if (document.hidden) return;
    quote.classList.add('out');
    setTimeout(() => {
      q = (q + 1) % QUOTES.length;
      quote.textContent = QUOTES[q];
      quote.classList.remove('out');
    }, 500);
  }, 5000);

  document.getElementById('start').addEventListener('click', () => {
    const leagues = [...selected];
    window.GoalKick.save(leagues);
    // A single-page app can call preventDefault() and use its own router.
    const event = new CustomEvent('goalkick:continue', { detail: { leagues }, cancelable: true });
    if (window.dispatchEvent(event)) window.location.assign(document.body.dataset.home);
  });

  render();
})();
