/**
 * hero-background.js
 * Animated canvas ribbon background for the Meno landing hero.
 * Vanilla-JS port of the BackgroundPaths React component logic.
 * Brand colours: Ice Blue #C2D9FD on Deep Navy #00091F.
 * Respects prefers-reduced-motion via manageMotion() from motion.js.
 */
import { manageMotion } from './motion.js';

const COUNT   = 36;   // number of flowing lines
const SPREAD  = 180;  // y-spread around centre (px)
const ANGLE   = -14;  // degrees, negative = lean to the right
const SPEED   = 0.55; // animation speed multiplier

// ── geometry helpers ──────────────────────────────────────────────────
function lineY(canvas, i) {
  const step = SPREAD / (COUNT - 1);
  const centre = canvas.height * 0.52;
  return centre - SPREAD / 2 + i * step;
}

function part(canvas, i, t) {
  const y    = lineY(canvas, i);
  const rad  = (ANGLE * Math.PI) / 180;
  const len  = Math.sqrt(canvas.width ** 2 + canvas.height ** 2) * 1.6;
  const cx   = canvas.width  * 0.5;
  const cy   = canvas.height * 0.5;

  // phase offset per line so they wave asynchronously
  const phase = (i / COUNT) * Math.PI * 2 + t * SPEED;
  const amp   = 60 + (i % 5) * 12;
  const waveY = Math.sin(phase) * amp;

  const dx = Math.cos(rad) * len;
  const dy = Math.sin(rad) * len;

  const startX = cx - dx / 2;
  const startY = y + cy - canvas.height / 2 + waveY - dy / 2;

  return {
    x1: startX,
    y1: startY,
    x2: startX + dx,
    y2: startY + dy,
  };
}

// ── draw ──────────────────────────────────────────────────────────────
function draw(canvas, ctx, t) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < COUNT; i++) {
    const { x1, y1, x2, y2 } = part(canvas, i, t);

    // opacity gradient: thinner / more transparent at the edges
    const normalised = i / (COUNT - 1);
    const opacity    = 0.08 + Math.sin(normalised * Math.PI) * 0.18;
    const width      = 0.5  + Math.sin(normalised * Math.PI) * 1.0;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = `rgba(194, 217, 253, ${opacity})`; // Ice Blue
    ctx.lineWidth   = width;
    ctx.stroke();
  }
}

// ── resize helper ─────────────────────────────────────────────────────
function resize(canvas, container) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = container.getBoundingClientRect();
  canvas.width  = width  * dpr;
  canvas.height = height * dpr;
  canvas.style.width  = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return ctx;
}

// ── mount ─────────────────────────────────────────────────────────────
export function mountHeroBackground() {
  const hero = document.querySelector('.hero__media');
  if (!hero) return;

  const canvas = document.createElement('canvas');
  canvas.id    = 'hero-bg-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // Position behind the portrait sprite
  canvas.style.cssText = [
    'position:absolute',
    'inset:0',
    'z-index:-1',
    'pointer-events:none',
    'display:block',
  ].join(';');

  // Insert before hero-portrait so it sits behind
  const portrait = hero.querySelector('#hero-portrait');
  hero.insertBefore(canvas, portrait || hero.firstChild);

  let ctx = resize(canvas, hero);
  const ro = new ResizeObserver(() => { ctx = resize(canvas, hero); });
  ro.observe(hero);

  let raf;
  let startTime;

  manageMotion(() => {
    // Start the animation loop
    function loop(ts) {
      if (!startTime) startTime = ts;
      const t = (ts - startTime) * 0.001; // seconds
      draw(canvas, ctx, t);
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    // Return cleanup (manageMotion calls this when motion is paused)
    return () => {
      cancelAnimationFrame(raf);
      // Draw static snapshot at t=0 so the canvas isn't blank
      draw(canvas, ctx, 0);
    };
  });
}
