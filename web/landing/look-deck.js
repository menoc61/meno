import './look-deck.css';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const precisePointer = matchMedia('(hover: hover) and (pointer: fine)');

for (const deck of document.querySelectorAll('[data-look-deck]')) {
  const stage = deck.querySelector('.look-deck-stage');
  const rig = deck.querySelector('.look-deck-rig');
  const detail = deck.querySelector('.look-deck-detail');
  const planes = [...deck.querySelectorAll('[data-look-plane]')];
  const buttons = [...deck.querySelectorAll('[data-look-choose]')];
  let frame = 0;
  let bounds;

  function resetTilt() {
    cancelAnimationFrame(frame);
    frame = 0;
    rig.style.removeProperty('--tilt-x');
    rig.style.removeProperty('--tilt-y');
  }

  buttons.forEach((button, selected) => button.addEventListener('click', () => {
    buttons.forEach((item, index) => item.setAttribute('aria-pressed', String(index === selected)));
    planes.forEach((plane, index) => {
      plane.dataset.slot = String((index - selected + planes.length) % planes.length);
    });
    detail.textContent = button.dataset.lookDetail;
  }));

  stage.addEventListener('pointerenter', () => { bounds = stage.getBoundingClientRect(); });
  stage.addEventListener('pointermove', event => {
    if (!bounds || event.pointerType === 'touch' || !precisePointer.matches ||
        reducedMotion.matches || document.body.classList.contains('motion-paused')) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      rig.style.setProperty('--tilt-x', `${(0.5 - (event.clientY - bounds.top) / bounds.height) * 12}deg`);
      rig.style.setProperty('--tilt-y', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 16}deg`);
    });
  });
  stage.addEventListener('pointerleave', resetTilt);
  reducedMotion.addEventListener('change', resetTilt);
  new MutationObserver(() => {
    if (document.body.classList.contains('motion-paused')) resetTilt();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
