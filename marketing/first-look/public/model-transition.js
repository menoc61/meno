// A document exit paired with the first-look transition; history remains native.
(() => {
  const curtain = document.createElement('div');
  curtain.setAttribute('aria-hidden', 'true');
  Object.assign(curtain.style, { position: 'fixed', inset: '0', zIndex: '999',
    background: '#090d16', transform: 'scaleY(0)', transformOrigin: 'bottom', pointerEvents: 'none' });
  document.body.append(curtain);
  const reset = () => {
    if (window.gsap) window.gsap.killTweensOf(curtain);
    curtain.style.transform = 'scaleY(0)';
    curtain.style.pointerEvents = 'none';
  };
  window.addEventListener('pageshow', reset);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname === location.pathname || !window.gsap || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    curtain.style.pointerEvents = 'auto';
    window.gsap.to(curtain, { scaleY: 1, duration: .42, ease: 'power3.inOut', onComplete: () => location.assign(url.href) });
  });
})();
