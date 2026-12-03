import { gsap } from 'gsap';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function manageMotion(setup) {
  const toggle = document.querySelector('#motion-toggle');
  let paused = false;
  let context;
  let dispose;

  function sync() {
    const disabled = reducedMotion.matches || paused;
    document.body.classList.toggle('motion-paused', disabled);

    if (toggle) {
      toggle.disabled = reducedMotion.matches;
      toggle.setAttribute('aria-pressed', String(disabled));
      toggle.textContent = reducedMotion.matches
        ? 'Reduced motion'
        : paused ? 'Resume motion' : 'Pause motion';
    }

    if (disabled) {
      dispose?.();
      context?.revert();
      context = undefined;
      dispose = undefined;
    } else if (!context) {
      context = gsap.context(scope => {
        dispose = setup(scope);
      });
    }
  }

  toggle?.addEventListener('click', () => {
    paused = !paused;
    sync();
  });
  reducedMotion.addEventListener('change', sync);
  sync();
}

export function observeReveals(animate) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      animate(entry.target);
    }
  }, { threshold: 0.12 });

  document.querySelectorAll('.reveal').forEach(element => observer.observe(element));
  return () => observer.disconnect();
}
