async function enableTurnstile(form) {
  let config;
  try { config = await (await fetch('/api/site-config')).json(); } catch { return; }
  if (!config.turnstileSiteKey) return;
  const slot = form.querySelector('[data-turnstile-slot]');
  if (!slot) return;
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.onload = () => window.turnstile?.render(slot, { sitekey: config.turnstileSiteKey, theme: 'dark' });
  script.onerror = () => { slot.textContent = 'Verification could not load. Please refresh and try again.'; };
  document.head.append(script);
}
window.setupSiteForm = form => {
  if (!form) return;
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[role="status"]');
  const label = button.querySelector('span:first-child');
  const initialLabel = label?.textContent || button.textContent;
  const counter = form.querySelector('[data-count]');
  const message = form.querySelector('textarea[name="message"]');
  if (counter && message) message.addEventListener('input', () => { counter.textContent = String(message.value.length); });
  enableTurnstile(form);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    button.classList.remove('is-done');
    button.classList.add('is-busy');
    form.dataset.state = 'sending';
    if (label) label.textContent = 'Sending…'; else button.textContent = 'Sending…';
    status.textContent = 'Sending your request…';
    try {
      const res = await fetch(form.action, { method:'POST', body:new URLSearchParams(new FormData(form)), headers:{Accept:'application/json'} });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Your request could not be sent.');
      form.reset();
      if (counter) counter.textContent = '0';
      button.classList.add('is-done');
      if (label) label.textContent = 'Received'; else button.textContent = 'Received';
      status.textContent = form.id === 'contact-form' ? 'Your message has been saved. Thank you.' : 'You’re on the launch list. Thank you.';
      const success = form.querySelector('.form-success');
      if (success) {
        success.hidden = false;
        form.classList.add('is-complete');
        success.querySelector('strong')?.setAttribute('tabindex','-1');
        success.querySelector('strong')?.focus();
        if (window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches) window.gsap.fromTo(success,{opacity:0,y:20},{opacity:1,y:0,duration:.65,ease:'power3.out'});
      }
      form.dataset.state = 'success';
    } catch (error) {
      status.textContent = error.message || 'Please try again.';
      form.dataset.state = 'error';
      if (label) label.textContent = initialLabel; else button.textContent = initialLabel;
      if (window.turnstile) window.turnstile.reset();
    } finally {
      button.disabled = false;
      button.classList.remove('is-busy');
    }
  });
};
