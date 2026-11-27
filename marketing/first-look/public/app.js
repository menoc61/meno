const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
let motionPaused = false;
const mediaToggle = document.querySelector('.media-toggle');
const header = document.querySelector('.header');
const menuButton = document.querySelector('.menu-button');
const navigation = document.querySelector('#site-navigation');
const main = document.querySelector('main');
const footer = document.querySelector('.footer');
const loader = document.querySelector('.intro-loader');
const curtain = document.querySelector('.route-curtain');

const autoVideos = [...document.querySelectorAll('.hero-shot video, [data-play-on-view]')];
const visibleVideos = new WeakSet();
function syncVideo(video) {
  const visible = visibleVideos.has(video) && video.getClientRects().length > 0;
  if (visible && window.menoPreferences?.enhanced && !motionPaused && !reducedMotion.matches && !document.hidden && !document.body.classList.contains('menu-open')) {
    video.play().catch(() => {});
  } else {
    video.pause();
  }
}
function syncVideos() { autoVideos.forEach(syncVideo); }
if ('IntersectionObserver' in window) {
  const mediaObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) {
        visibleVideos.add(video);
        video.preload = 'metadata';
      } else visibleVideos.delete(video);
      syncVideo(video);
    }
  }, { rootMargin: '80px 0px', threshold: .1 });
  autoVideos.forEach(video => mediaObserver.observe(video));
} else {
  autoVideos.forEach(video => visibleVideos.add(video));
  syncVideos();
}
reducedMotion.addEventListener('change', syncVideos);
document.addEventListener('visibilitychange', syncVideos);
mediaToggle?.addEventListener('click', () => {
  motionPaused = !motionPaused;
  mediaToggle.setAttribute('aria-pressed', String(motionPaused));
  mediaToggle.textContent = motionPaused ? 'Resume videos' : 'Pause videos';
  syncVideos();
});
function updateMotionControl() {
  mediaToggle.hidden = reducedMotion.matches || !window.menoPreferences?.enhanced;
  syncVideos();
}
reducedMotion.addEventListener('change', updateMotionControl);
window.addEventListener('meno-preferences-change', updateMotionControl);
updateMotionControl();
let menuTween;


function setMenu(open, restoreFocus = false) {
  if (!header || !menuButton || !navigation) return;
  header.dataset.menuOpen = String(open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.querySelector('.menu-word').textContent = open ? 'Close' : 'Navigate';
  navigation.inert = !open;
  if (main) main.inert = open;
  if (footer) footer.inert = open;
  document.body.classList.toggle('menu-open', open);
  syncVideos();
  menuTween?.kill();
  if (gsap && !reducedMotion.matches) {
    const links = navigation.querySelectorAll('a');
    if (open) {
      menuTween = gsap.fromTo(links, { autoAlpha: 0, y: 35 }, {
        autoAlpha: 1, y: 0, duration: .65, ease: 'power3.out', stagger: .065,
        clearProps: 'transform,opacity,visibility'
      });
    } else {
      menuTween = gsap.to(links, { autoAlpha: 0, y: -12, duration: .22,
        stagger: .025, overwrite: true, onComplete: () => gsap.set(links, { clearProps: 'all' }) });
    }
  }
  if (open) requestAnimationFrame(() => navigation.querySelector('a')?.focus());
  else if (restoreFocus) menuButton.focus();
}
if (header && menuButton && navigation) {
  menuButton.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true', true));
  navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') setMenu(false, true);
  });
}

const film = document.querySelector('#film-player');
const filmTitle = document.querySelector('#film-caption-title');
const filmChoices = [...document.querySelectorAll('.film-choice')];
const clips = new Set(['creator-source', 'portrait-fashion', 'duo-creator']);
filmChoices.forEach(button => button.addEventListener('click', () => {
  const clip = button.dataset.video;
  if (!film || !clips.has(clip) || button.classList.contains('selected')) return;
  film.pause();
  film.querySelector('source').src = `/${clip}.mp4`;
  film.poster = `/${clip}.jpg`;
  film.load();
  filmTitle.textContent = button.dataset.title;
  filmChoices.forEach(choice => {
    const selected = choice === button;
    choice.classList.toggle('selected', selected);
    choice.setAttribute('aria-pressed', String(selected));
  });
  film.play().catch(() => {});
}));

window.setupSiteForm?.(document.querySelector('#interest'));

if (gsap && !reducedMotion.matches) {
  const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
  if (loader && performance.now() < 1300) {
    loader.style.animation = 'none';
    loader.querySelector('.loader-track i').style.animation = 'none';
    intro.fromTo('.loader-track i', { scaleX: 0 }, { scaleX: 1, duration: .7 })
      .to(loader, { autoAlpha: 0, duration: .45, pointerEvents: 'none' }, '+=.08');
  } else if (loader) loader.hidden = true;
  intro.fromTo('.hero-media', { opacity: 0, scale: 1.035 }, { opacity: 1, scale: 1, duration: 1.15 }, '-=.3')
    .fromTo('.hero-eyebrow', { autoAlpha: 0, y: 15 }, { autoAlpha: 1, y: 0, duration: .5 }, '-=.8')
    .fromTo('.hero h1', { autoAlpha: 0, y: 42 }, { autoAlpha: 1, y: 0, duration: .9 }, '-=.45')
    .fromTo('.hero-bottom', { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: .65 }, '-=.35');


} else if (reducedMotion.matches && loader) {
  loader.hidden = true;
}

// A short curtain gives the model page an intentional transition without
// intercepting external links, form posts, or the browser's back button.
document.querySelectorAll('a[href="/model"]').forEach(link => link.addEventListener('click', event => {
  if (!gsap || reducedMotion.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  setMenu(false);
  curtain.style.pointerEvents = 'auto';
  gsap.fromTo(curtain, { scaleY: 0, transformOrigin: 'bottom' }, {
    scaleY: 1, duration: .42, ease: 'power3.inOut', onComplete: () => { location.href = '/model'; }
  });
}));

// Native document navigation retains browser history; restore its curtain on Back.
window.addEventListener('pageshow', () => {
  if (gsap) gsap.set(curtain, { scaleY: 0, clearProps: 'pointerEvents' });
  else curtain.style.transform = 'scaleY(0)';
  setMenu(false);
  syncVideos();
});
if (gsap && ScrollTrigger) {
  const motion = gsap.matchMedia();
  motion.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.to('.page-progress', { scaleX: 1, ease: 'none', scrollTrigger: {
      trigger: document.documentElement, start: 0, end: 'max', scrub: .15
    }});
    gsap.to('.hero-media', { yPercent: 14, ease: 'none', scrollTrigger: {
      trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true
    }});
    gsap.to('.hero-content', { y: -65, opacity: .25, ease: 'none', scrollTrigger: {
      trigger: '.hero', start: '30% top', end: 'bottom top', scrub: .4
    }});
    document.querySelectorAll('.section h2, .statement-copy, .motion-copy p, .film-heading p, .join-copy>p, #interest, .footer-invitation, .footer-directory').forEach(node => {
      gsap.from(node, { y: 35, opacity: 0, duration: .85, ease: 'power3.out', scrollTrigger: {
        trigger: node, start: 'top 92%', toggleActions: 'play none none reverse'
      }});
    });
    document.querySelectorAll('.process-card').forEach((card, index) => {
      gsap.from(card.querySelector('.process-image'), { clipPath: 'inset(18% 0 0 0)', scale: .96,
        ease: 'none', scrollTrigger: { trigger: card, start: 'top 95%', end: 'top 40%', scrub: .5 }});
      gsap.from(card.querySelector('.process-card-copy'), { y: 24, opacity: 0, duration: .7,
        delay: innerWidth > 700 ? index * .08 : 0, scrollTrigger: { trigger: card, start: 'top 75%', toggleActions: 'play none none reverse' }});
    });
    gsap.fromTo('.motion-shot:first-child', { y: 45 }, { y: -35, ease: 'none', scrollTrigger: {
      trigger: '.motion-stage', start: 'top bottom', end: 'bottom top', scrub: .6
    }});
    gsap.fromTo('.motion-shot:nth-child(2)', { y: -20 }, { y: 55, ease: 'none', scrollTrigger: {
      trigger: '.motion-stage', start: 'top bottom', end: 'bottom top', scrub: .6
    }});
    gsap.fromTo('.zoom-frame', { scale: .78, borderRadius: '22px' }, { scale: 1, borderRadius: '0px', ease: 'none', scrollTrigger: {
      trigger: '.zoom-story', start: 'top 85%', end: 'bottom bottom', scrub: .65
    }});
    gsap.fromTo('.zoom-frame video', { scale: 1.14 }, { scale: 1, ease: 'none', scrollTrigger: {
      trigger: '.zoom-story', start: 'top 85%', end: 'bottom bottom', scrub: .65
    }});
    gsap.from('.zoom-content > *', { y: 35, opacity: 0, duration: .8, stagger: .12, ease: 'power3.out', scrollTrigger: {
      trigger: '.zoom-story', start: 'top 45%', toggleActions: 'play none none reverse'
    }});
    gsap.from('.film-frame', { clipPath: 'inset(0 6% 0 6%)', ease: 'none', scrollTrigger: {
      trigger: '.film-frame', start: 'top 95%', end: 'top 35%', scrub: .4
    }});
    gsap.from('.signature-fill', { clipPath: 'inset(0 100% 0 0)', ease: 'none', scrollTrigger: {
      trigger: '.footer-signature', start: 'top 95%', end: 'bottom 95%', scrub: .7
    }});
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
  });
}

// Stageshow-inspired miniature: one real Studio decision per beat.
const tourSteps = {
  reference: ['Start with a reference.', 'Use an image you own or have permission to use.'],
  look: ['Choose a direction.', 'Try a local look and adjust the prompt to suit your idea.'],
  ready: ['Make the moment yours.', 'Start your camera when you are ready. The local demo uses no API credits.']
};
const tourButtons = [...document.querySelectorAll('[data-tour]')];
const tourTitle = document.querySelector('#tour-detail-title');
const tourText = document.querySelector('#tour-detail-text');
const tourLook = document.querySelector('#tour-look-label');
const tourStatus = document.querySelector('#tour-status');
const tourPrompt = document.querySelector('#tour-prompt');
let tourTimeout;
function selectTour(step) {
  if (!tourSteps[step]) return;
  tourButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tour === step)));
  if (gsap && !reducedMotion.matches) {
    gsap.fromTo([tourTitle,tourText], { opacity: .2, y: 8 }, { opacity: 1, y: 0, duration: .4, ease: 'power2.out' });
  }
  [tourTitle.textContent,tourText.textContent] = tourSteps[step];
  tourLook.textContent = step === 'reference' ? 'Studio look' : 'Neon nights';
  tourStatus.textContent = step === 'ready' ? 'Ready to open the Studio' : 'Ready when you are';
  tourPrompt.textContent = step === 'reference' ? 'A balanced, cinematic studio portrait' : 'A cinematic night scene with blue light';
  document.querySelectorAll('[data-effect]').forEach(effect => effect.classList.toggle('selected',effect.dataset.effect === (step === 'reference' ? 'studio' : 'neon')));
}
tourButtons.forEach(button => button.addEventListener('click', () => {
  clearTimeout(tourTimeout);
  selectTour(button.dataset.tour);
}));
if ('IntersectionObserver' in window && tourButtons.length) {
  const tourObserver = new IntersectionObserver(([entry]) => {
    clearTimeout(tourTimeout);
    if (!entry.isIntersecting || reducedMotion.matches) return;
    let index = 0;
    const cycle = () => {
      if (document.hidden) return;
      selectTour(['reference','look','ready'][index % 3]);
      index++;
      tourTimeout = setTimeout(cycle, index % 3 === 0 ? 3800 : 2600);
    };
    cycle();
  }, { threshold: .35 });
  tourObserver.observe(document.querySelector('.studio-tour'));
}
