// One local preference controls optional external fonts and automatic video playback.
// It is intentionally separate from form consent and essential host security cookies.
const PREF_KEY = 'meno-site-preferences-v1';
let storedChoice = null;
try { storedChoice = localStorage.getItem(PREF_KEY); } catch {}
window.menoPreferences = { enhanced: storedChoice === 'enhanced' };
function loadOptionalFonts() {
  if (!window.menoPreferences.enhanced || document.querySelector('[data-optional-fonts]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Instrument+Sans:wght@400;500;600;700&display=swap';
  link.dataset.optionalFonts = '';
  document.head.append(link);
}
loadOptionalFonts();
const banner = document.createElement('aside');
banner.className = 'cookie-banner';
banner.setAttribute('aria-labelledby', 'cookie-title');
banner.innerHTML = `<div class="cookie-copy"><span class="cookie-kicker">Your experience / Your choice</span><h2 id="cookie-title">Cookies &amp; media</h2><p>Essential security cookies keep this site available. Choose enhanced media to load Google Fonts and play illustrative videos automatically. We do not use analytics cookies.</p><a href="/privacy">Read the privacy details</a></div><div class="cookie-actions"><button type="button" data-choice="essential">Essential only</button><button type="button" data-choice="enhanced">Allow enhanced media</button></div>`;
document.body.append(banner);
function openBanner() { banner.hidden = false; banner.querySelector('[data-choice="essential"]').focus(); }
function choose(value) {
  const wasEnhanced = window.menoPreferences.enhanced;
  try { localStorage.setItem(PREF_KEY, value); } catch {}
  window.menoPreferences.enhanced = value === 'enhanced';
  banner.hidden = true;
  if (wasEnhanced && value === 'essential') { location.reload(); return; }
  loadOptionalFonts();
  window.dispatchEvent(new Event('meno-preferences-change'));
}
banner.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => choose(button.dataset.choice)));
document.querySelectorAll('[data-cookie-settings]').forEach(button => button.addEventListener('click', openBanner));
banner.hidden = storedChoice === 'essential' || storedChoice === 'enhanced';
