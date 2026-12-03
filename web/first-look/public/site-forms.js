const siteConfig = { loading: true, contactEmail: null };
fetch('/api/site-config')
  .then(response => response.ok ? response.json() : {})
  .then(config => { siteConfig.contactEmail = config.contactEmail || null; siteConfig.loading = false; })
  .catch(() => { siteConfig.loading = false; });
window.setupSiteForm = form => {
  if (!form) return;
  const button = form.querySelector('button[type="submit"]');
  const status = form.querySelector('[role="status"]');
  const label = button.querySelector('span:first-child');
  const initialLabel = label?.textContent || button.textContent;
  const counter = form.querySelector('[data-count]');
  const message = form.querySelector('textarea[name="message"]');
  if (counter && message) message.addEventListener('input', () => { counter.textContent = String(message.value.length); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (siteConfig.loading) {
      status.textContent = 'The contact address is still loading. Please try again in a moment.';
      return;
    }
    const contactEmail = siteConfig.contactEmail;
    if (!contactEmail) {
      status.textContent = 'Email submission is not configured yet. Please contact the team from the Contact page.';
      form.dataset.state = 'error';
      return;
    }
    const fields = new FormData(form);
    const isContact = form.id === 'contact-form';
    const topic = fields.get('topic');
    const subject = isContact ? `MenoCorp contact — ${topic}` : 'MenoSwap early access';
    const body = isContact
      ? [`Name: ${fields.get('name')}`, `Email: ${fields.get('email')}`, `Topic: ${topic}`, '', fields.get('message')].join('\n')
      : [`Email: ${fields.get('email')}`, `Interest: ${fields.get('interest') || 'Not specified'}`, '', fields.get('feedback') || ''].join('\n');
    const query = new URLSearchParams({ subject, body });
    if (label) label.textContent = 'Email draft ready'; else button.textContent = 'Email draft ready';
    status.textContent = 'Your email app should open with a draft. Review it and press Send to complete your request.';
    form.dataset.state = 'compose';
    window.location.href = `mailto:${contactEmail}?${query}`;
    window.setTimeout(() => {
      if (label) label.textContent = initialLabel; else button.textContent = initialLabel;
    }, 3000);
  });
};
