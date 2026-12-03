import './look-deck.js';
import { gsap } from 'gsap';
import { manageMotion, observeReveals } from './motion.js';

fetch('/api/v1/public/launch-status', { cache: 'no-store' })
  .then(response => response.ok ? response.json() : null)
  .then(status => {
    if (!status?.prelaunch) return;
    const entries = document.querySelectorAll('a[href^="/studio/"]');
    const destination = location.pathname === '/landing/start/' ? '/' : '/landing/start/';
    for (const entry of entries) {
      entry.href = destination;
      entry.dataset.prelaunch = 'true';
      entry.setAttribute('aria-label', 'Coming soon. Read how to prepare for your first studio session.');
      entry.title = 'MenoSwap is coming soon';
      if (!entry.classList.contains('hero-cta')) {
        const text = [...entry.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        if (text) text.textContent = ' Coming soon ';
      }
    }
    const banner = document.createElement('p');
    banner.className = 'prelaunch-banner';
    banner.id = 'prelaunch-banner';
    banner.setAttribute('role', 'status');
    banner.textContent = 'MenoSwap is coming soon. Explore the site while we prepare the studio.';
    document.querySelector('main')?.prepend(banner);
  })
  .catch(() => {});

// Video posters are useful as a preview but compete with the first-screen image
// if every poster is requested at page load. Fetch each poster only as its video
// approaches the viewport; the videos themselves remain user-started.
const posterVideos = [...document.querySelectorAll('video[data-poster]')];
if ('IntersectionObserver' in window) {
  const posterObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const video = entry.target;
      video.poster = video.dataset.poster;
      delete video.dataset.poster;
      observer.unobserve(video);
    }
  }, { rootMargin: '500px 0px' });
  posterVideos.forEach(video => posterObserver.observe(video));
} else {
  posterVideos.forEach(video => {
    video.poster = video.dataset.poster;
    delete video.dataset.poster;
  });
}

const toggle = document.querySelector('.menu-toggle');
const menu = document.querySelector('#mobile-menu');
function setMenu(open) {
  menu.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
}

if (toggle && menu) {
  toggle.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) setMenu(false);
  });
  addEventListener('keydown', event => {
    if (event.key !== 'Escape' || menu.hidden) return;
    setMenu(false);
    toggle.focus();
  });
}

if (document.body.classList.contains('editorial-page')) {
  manageMotion(context => observeReveals(context.add(null, target => {
    gsap.from(target, { y: 18, opacity: 0.5, duration: 0.55, ease: 'power2.out' });
  })));
}

const progress = document.querySelector('.reading-progress');
if (progress) {
  let frame = 0;
  function updateProgress() {
    frame = 0;
    const distance = document.documentElement.scrollHeight - innerHeight;
    const ratio = distance > 0 ? Math.max(0, Math.min(1, scrollY / distance)) : 0;
    progress.style.setProperty('--read', String(ratio));
  }
  function scheduleProgress() {
    if (!frame) frame = requestAnimationFrame(updateProgress);
  }
  addEventListener('scroll', scheduleProgress, { passive: true });
  addEventListener('resize', scheduleProgress);
  new ResizeObserver(scheduleProgress).observe(document.body);
  updateProgress();
}
const copy=document.querySelector('[data-copy-prompt]');
copy?.addEventListener('click',async()=>{const text=document.querySelector('.prompt-note blockquote')?.textContent?.trim(),status=document.querySelector('.copy-status');try{await navigator.clipboard.writeText(text);status.textContent='Copied. Refine this prompt for your own scene.'}catch{status.textContent='Select and copy the prompt above.'}});
const checks=[...document.querySelectorAll('.preflight input[type=checkbox]')],status=document.querySelector('[data-checklist-status]');
checks.forEach(check=>check.addEventListener('change',()=>{const checked=checks.filter(input=>input.checked).length;status.textContent=checked===checks.length?'Your preparation is ready. The studio will ask before opening the camera.':`${checked} of ${checks.length} preparation checks complete. Nothing has been uploaded.`}));
const video=document.querySelector('#character-demo');
if(video){
 // No autoplay or hidden network preload. Pause offscreen and when the tab is backgrounded.
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(!entry.isIntersecting)video.pause()}),{threshold:.05});observer.observe(video);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause()});
}
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.querySelectorAll('.journal-card,.prestudio-option').forEach(card => {
    let frame = 0;
    card.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || document.body.classList.contains('motion-paused')) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
        card.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
      });
    });
    card.addEventListener('pointerleave', () => cancelAnimationFrame(frame));
  });
}
