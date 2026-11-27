/**
 * MenoMascot.tsx
 * Animated SVG identity components for the Meno / MenoCorp brand.
 *
 * Exports:
 *  - AnimatedMark       — the folded-M ribbon mark only
 *  - AnimatedWordmark   — the mark + "meno" logotype text
 *  - MenoBeams          — full-panel animated beam background
 *
 * Animation: stroke draw-on via stroke-dashoffset with CSS keyframes.
 * prefers-reduced-motion: respected via matchMedia check; reduced = static final state.
 *
 * Brand palette
 *  Signal Blue  #005EFF
 *  Sky Blue     #0D8CFD
 *  Ice Blue     #C2D9FD
 *  Deep Navy    #00091F
 */

import { useEffect, useRef, CSSProperties } from 'react';

// ── Reduced motion hook ────────────────────────────────────────────────
function useReducedMotion(): boolean {
  const mq = typeof window !== 'undefined'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  return mq ? mq.matches : false;
}

// ── Shared CSS injector (once per document) ───────────────────────────
let cssInjected = false;
function injectCSS() {
  if (cssInjected || typeof document === 'undefined') return;
  cssInjected = true;
  const style = document.createElement('style');
  style.textContent = `
@keyframes meno-draw {
  from { stroke-dashoffset: 1 }
  to   { stroke-dashoffset: 0 }
}
@keyframes meno-fade-in {
  from { opacity: 0 }
  to   { opacity: 1 }
}
@keyframes meno-beam-drift {
  0%   { transform: translateY(0); opacity: 0.5; }
  50%  { opacity: 1; }
  100% { transform: translateY(-18px); opacity: 0.5; }
}
/* beam lines inside MenoBeams */
.meno-beam { animation: meno-beam-drift var(--bd, 4s) ease-in-out infinite alternate; }
`;
  document.head.appendChild(style);
}

// ── AnimatedMark ──────────────────────────────────────────────────────
/**
 * The folded-M ribbon mark. Pure SVG paths animated with stroke draw-on.
 * The M is composed of five strokes forming the characteristic ribbon fold:
 *   left upstroke → valley fold → peak fold → valley fold → right upstroke
 */
export function AnimatedMark({
  size = 48,
  className = '',
  style,
  delay = 0,
}: {
  size?: number;
  className?: string;
  style?: CSSProperties;
  delay?: number;
}) {
  useEffect(injectCSS, []);
  const reduced = useReducedMotion();

  // Viewbox: 0 0 56 36 — matches the aspect ratio of the MenoCorp mark
  // The folded-M is drawn as a single continuous path with the ribbon fold
  const pathD =
    // Left upstroke
    'M 4 32 ' +
    // Rise to peak-left
    'C 4 32 10 8 18 14 ' +
    // Dip to valley
    'C 24 19 24 24 28 20 ' +
    // Rise to peak-right
    'C 32 16 32 19 38 14 ' +
    // Right downstroke
    'C 46 8 52 32 52 32';

  // The underline ribbon (fold shadow)
  const foldD =
    'M 14 20 C 18 24 22 26 28 22 C 34 18 38 24 42 20';

  const dur = reduced ? '0s' : '1.4s';
  const fillDur = reduced ? '0s' : '0.8s';
  const delayStr = reduced ? '0s' : `${delay}s`;
  const fillDelayStr = reduced ? '0s' : `${delay + 1.1}s`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 56 36"
      width={size}
      height={Math.round(size * 36 / 56)}
      className={className}
      style={{ display: 'block', overflow: 'visible', ...style }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="meno-grad-main" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%"   stopColor="#005EFF" />
          <stop offset="60%"  stopColor="#0D8CFD" />
          <stop offset="100%" stopColor="#C2D9FD" />
        </linearGradient>
        <linearGradient id="meno-grad-fold" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%"   stopColor="#0D8CFD" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#C2D9FD" stopOpacity="0.3" />
        </linearGradient>
      </defs>

      {/* Main M ribbon – stroke draw-on */}
      <path
        d={pathD}
        fill="none"
        stroke="url(#meno-grad-main)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength="1"
        style={{
          strokeDasharray: 1,
          strokeDashoffset: reduced ? 0 : 1,
          animation: `meno-draw ${dur} cubic-bezier(.4,0,.2,1) ${delayStr} forwards`,
        }}
      />

      {/* Fold accent */}
      <path
        d={foldD}
        fill="none"
        stroke="url(#meno-grad-fold)"
        strokeWidth="2"
        strokeLinecap="round"
        pathLength="1"
        style={{
          strokeDasharray: 1,
          strokeDashoffset: reduced ? 0 : 1,
          animation: `meno-draw ${fillDur} cubic-bezier(.4,0,.2,1) ${fillDelayStr} forwards`,
        }}
      />

      {/* Dot accent at peak */}
      <circle
        cx="28"
        cy="20"
        r="2.2"
        fill="#0D8CFD"
        style={{
          opacity: reduced ? 1 : 0,
          animation: reduced
            ? 'none'
            : `meno-fade-in 0.4s ease ${delay + 1.3}s forwards`,
        }}
      />
    </svg>
  );
}

// ── AnimatedWordmark ──────────────────────────────────────────────────
/**
 * Mark + "meno" logotype text, animated in sequence.
 */
export function AnimatedWordmark({
  size = 48,
  textSize,
  className = '',
  style,
  dark = false,
}: {
  size?: number;
  textSize?: number;
  className?: string;
  style?: CSSProperties;
  dark?: boolean;
}) {
  useEffect(injectCSS, []);
  const reduced = useReducedMotion();
  const resolvedTextSize = textSize ?? Math.round(size * 0.8);

  return (
    <span
      className={`meno-wordmark ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: `${Math.round(size * 0.22)}px`,
        ...style,
      }}
    >
      <AnimatedMark size={size} delay={0} />
      <span
        style={{
          fontFamily: 'Meno, ui-serif, serif',
          fontWeight: 500,
          fontSize: `${resolvedTextSize}px`,
          letterSpacing: '-0.065em',
          lineHeight: 1,
          color: dark ? '#00091F' : '#C2D9FD',
          opacity: reduced ? 1 : 0,
          animation: reduced
            ? 'none'
            : 'meno-fade-in 0.6s ease 1.3s forwards',
        }}
      >
        meno
        <span style={{ color: '#0D8CFD' }}>.</span>
      </span>
    </span>
  );
}

// ── MenoBeams ─────────────────────────────────────────────────────────
/**
 * Full-panel animated beam background — replaces the failed
 * @kokonutui/beams-background registry install.
 * Drop it behind any section with position:relative.
 *
 * Usage:
 *   <div style={{ position: 'relative' }}>
 *     <MenoBeams />
 *     {children}
 *   </div>
 */
export function MenoBeams({
  count = 20,
  className = '',
  style,
}: {
  count?: number;
  className?: string;
  style?: CSSProperties;
}) {
  useEffect(injectCSS, []);
  const reduced = useReducedMotion();

  // Generate deterministic beam config from index
  const beams = Array.from({ length: count }, (_, i) => {
    const x       = (i / (count - 1)) * 100;
    const height  = 30 + ((i * 37) % 55);
    const opacity = 0.06 + ((i * 13) % 20) / 100;
    const dur     = 3.2 + ((i * 7)  % 4);
    const dly     = ((i * 11) % 30) / 10;
    const width   = 0.5 + ((i * 3) % 3);
    return { x, height, opacity, dur, dly, width };
  });

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={`meno-beams-bg ${className}`}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
        overflow: 'hidden',
        ...style,
      }}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 100 100"
    >
      <defs>
        <linearGradient id="meno-beam-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#005EFF" stopOpacity="0" />
          <stop offset="40%"  stopColor="#0D8CFD" stopOpacity="1" />
          <stop offset="100%" stopColor="#C2D9FD" stopOpacity="0" />
        </linearGradient>
      </defs>
      {beams.map(({ x, height, opacity, dur, dly, width }, i) => (
        <rect
          key={i}
          x={x - width / 2}
          y={`${50 - height / 2}%`}
          width={width}
          height={`${height}%`}
          fill="url(#meno-beam-grad)"
          opacity={opacity}
          className="meno-beam"
          style={
            reduced
              ? undefined
              : ({
                  '--bd': `${dur}s`,
                  animationDelay: `${dly}s`,
                } as CSSProperties)
          }
        />
      ))}
    </svg>
  );
}

// Default export for lazy import convenience
export default AnimatedMark;
