(() => {
  const section = document.querySelector('#films');
  const stage = document.querySelector('[data-film-stage]');
  const player = document.querySelector('#film-main');
  const play = document.querySelector('#film-play');
  if (!section || !stage || !player || !play) return;
  const title = document.querySelector('#film-title');
  const detail = document.querySelector('#film-detail');
  const overline = document.querySelector('.film-overline');
  const choices = [...document.querySelectorAll('[data-film]')];
  const films = {
    creator: { number: '01', title: 'Natural conversation.', detail: 'A voice, a glance and the rhythm between them.', src: '/media/creator-source-loop.mp4', poster: '/media/creator-source-poster.jpg', label: 'Unaltered source footage of a person speaking to camera' },
    portrait: { number: '02', title: 'Small expressions.', detail: 'The little shifts of gaze that make a portrait feel present.', src: '/media/portrait-fashion-source-loop.mp4', poster: '/media/portrait-fashion-source-poster.jpg', label: 'Unaltered source portrait footage of a woman looking to camera' },
    duo: { number: '03', title: 'A shared frame.', detail: 'Two people, one moment, and a natural exchange.', src: '/media/duo-creator-source-loop.mp4', poster: '/media/duo-creator-source-poster.jpg', label: 'Unaltered source footage of two adults in a home workspace' }
  };
  let switchTimer;
  function syncPlayLabel() {
    const paused = player.paused;
    play.setAttribute('aria-label', paused ? 'Play source footage' : 'Pause source footage');
    play.classList.toggle('is-playing', !paused);
    play.querySelector('.film-play-label').textContent = paused ? 'Play film' : 'Pause film';
  }
  play.addEventListener('click', () => {
    if (player.paused) { player.preload = 'metadata'; player.play().catch(() => {}); }
    else player.pause();
  });
  player.addEventListener('play', syncPlayLabel);
  player.addEventListener('pause', syncPlayLabel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) player.pause(); });
  choices.forEach(button => button.addEventListener('click', () => {
    const film = films[button.dataset.film];
    if (!film || button.getAttribute('aria-pressed') === 'true') return;
    clearTimeout(switchTimer);
    player.pause();
    stage.classList.add('is-switching');
    choices.forEach(choice => { const selected = choice === button; choice.classList.toggle('selected', selected); choice.setAttribute('aria-pressed', String(selected)); });
    title.textContent = film.title;
    detail.textContent = film.detail;
    overline.textContent = `CAMERA STUDY / ${film.number}`;
    player.setAttribute('aria-label', film.label);
    switchTimer = setTimeout(() => {
      player.querySelector('source').src = film.src;
      player.poster = film.poster;
      player.preload = 'none';
      player.load();
      requestAnimationFrame(() => stage.classList.remove('is-switching'));
    }, 210);
  }));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  document.body.classList.add('film-js');
  function syncMotion() { document.body.classList.toggle('film-reduced', reduced.matches); if (reduced.matches) stage.style.removeProperty('--film-scale'); else updateZoom(); }
  let scheduled = false;
  function updateZoom() {
    scheduled = false;
    if (reduced.matches) return;
    const rect = section.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (innerHeight - rect.top) / (innerHeight + rect.height * .3)));
    stage.style.setProperty('--film-scale', (0.84 + progress * .16).toFixed(4));
  }
  function scheduleZoom() { if (!scheduled) { scheduled = true; requestAnimationFrame(updateZoom); } }
  addEventListener('scroll', scheduleZoom, { passive: true });
  addEventListener('resize', scheduleZoom);
  reduced.addEventListener('change', syncMotion);
  syncMotion();
  const items = document.querySelectorAll('[data-film-appear]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }, { threshold: .08 });
    items.forEach(item => observer.observe(item));
  } else items.forEach(item => item.classList.add('is-visible'));
})();
(() => {
  const hero = document.querySelector('.hero');
  const process = document.querySelector('.process-visual');
  if (!hero || !process) return;
  const syncVisibility = () => document.body.classList.toggle('meno-ambient-paused', document.hidden);
  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();
  if (!('IntersectionObserver' in window)) {
    hero.classList.add('ambient-in-view');
    process.classList.add('is-in-view');
    return;
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle(entry.target === hero ? 'ambient-in-view' : 'is-in-view', entry.isIntersecting);
    }
  }, { rootMargin: '100px 0px', threshold: 0 });
  observer.observe(hero);
  observer.observe(process);
})();
