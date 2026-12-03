const looks = [
  ['Studio glow', 'Soft light and a clean backdrop.', '0% 0%'],
  ['Neon nights', 'Colour and contrast for an after-hours look.', '0% 100%'],
  ['Anime world', 'A hand-drawn direction with softer colour.', '50% 0%'],
];

export const lookDeck = `<section class="look-deck wrap" data-look-deck aria-labelledby="look-deck-title">
  <div class="look-deck-copy">
    <span class="label">EXPLORE THE LOOKS</span>
    <h2 id="look-deck-title">One portrait.<br><em>Three directions.</em></h2>
    <p>Switch between illustrative looks before you open the camera.</p>
    <div class="look-deck-controls" role="group" aria-label="Portrait looks">
      ${looks.map(([name, detail], index) => `<button type="button" aria-pressed="${index === 0}" data-look-choose="${index}" data-look-detail="${detail}">${name}</button>`).join('')}
    </div>
    <p class="look-deck-detail" aria-live="polite">${looks[0][1]}</p>
  </div>
  <div class="look-deck-stage">
    <div class="look-deck-floor" aria-hidden="true"></div>
    <div class="look-deck-rig" aria-hidden="true">
      ${looks.map(([name, , position], index) => `<div class="look-deck-plane" data-look-plane="${index}" data-slot="${index}" style="--portrait-position:${position}"><div class="look-deck-portrait"></div><span>${name}</span></div>`).join('')}
    </div>
  </div>
</section>`;
