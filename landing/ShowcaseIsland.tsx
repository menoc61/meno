import { createRoot } from 'react-dom/client';
import { useRef, useState, type PointerEvent } from 'react';
import DynamicText from '../src/components/kokonutui/dynamic-text';
import PhotoStraighten from '../src/components/kokonutui/photo-straighten';
import { Spoiler } from '../src/components/kokonutui/spoiler-text';
import { AnimatedMark } from '../src/components/MenoMascot';

const VIDEO_LOOPS = [
  {
    id: 'concept',
    label: 'Character Swap',
    tag: 'CONCEPT FILM · 08S',
    src: '/media/character-swap-concept.mp4',
    poster: '/media/character-swap-poster.jpg',
    prompt: 'Superhero suit in cobalt blue, soft studio rim light, preserve facial expression and natural head motion.',
  },
  {
    id: 'creator',
    label: 'Creator Motion',
    tag: 'SOURCE LOOP · 60FPS',
    src: '/media/creator-source-loop.mp4',
    poster: '/media/creator-source-poster.jpg',
    prompt: 'Warm editorial studio lighting, crisp depth of field, subtle film grain, keep natural hand gestures.',
  },
  {
    id: 'fashion',
    label: 'Editorial Portrait',
    tag: 'PORTRAIT LOOP · 4K',
    src: '/media/portrait-fashion-source-loop.mp4',
    poster: '/media/portrait-fashion-source-poster.jpg',
    prompt: 'Sculpted neon key light, deep navy backdrop, clean skin tone preservation.',
  },
];

function ShowcaseStage() {
  const [activeVideo, setActiveVideo] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, lx: 50, ly: 50 });
  const stageRef = useRef<HTMLDivElement>(null);

  const current = VIDEO_LOOPS[activeVideo];

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 10,
      ry: (px - 0.5) * 12,
      lx: Math.round(px * 100),
      ly: Math.round(py * 100),
    });
  }

  function handlePointerLeave() {
    setTilt({ rx: 0, ry: 0, lx: 50, ly: 50 });
  }

  return (
    <div className="showcase-3d-grid">
      {/* Left: 3D Interactive Perspective Video Stage */}
      <div
        ref={stageRef}
        className="showcase-3d-card"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{
          transform: `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          ['--lx' as string]: `${tilt.lx}%`,
          ['--ly' as string]: `${tilt.ly}%`,
        }}
      >
        <div className="showcase-3d-sheen" aria-hidden="true" />
        <div className="showcase-3d-header">
          <span className="showcase-3d-badge">
            <AnimatedMark size={22} />
            <span>MENO 3D STAGE</span>
          </span>
          <span className="showcase-3d-tag">{current.tag}</span>
        </div>

        <div className="showcase-3d-media">
          <video
            key={current.src}
            src={current.src}
            poster={current.poster}
            controls
            playsInline
            loop
            muted
            preload="metadata"
            aria-label={`${current.label} illustrative video preview`}
          />
        </div>

        <div className="showcase-3d-controls">
          <div className="showcase-3d-tabs" role="tablist" aria-label="3D stage video loops">
            {VIDEO_LOOPS.map((v, i) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={i === activeVideo}
                className={i === activeVideo ? 'active' : ''}
                onClick={() => setActiveVideo(i)}
              >
                {v.label}
              </button>
            ))}
          </div>
          <div className="showcase-3d-prompt">
            <span className="label">DIRECTION PROMPT (CLICK TO REVEAL)</span>
            <Spoiler label="Reveal example direction prompt">
              <span className="showcase-spoiler-copy">{current.prompt}</span>
            </Spoiler>
          </div>
        </div>
      </div>

      {/* Right: Interactive Kokonut UI Lab (DynamicText + PhotoStraighten) */}
      <div className="showcase-lab-panel">
        <div className="showcase-lab-head">
          <span className="label">INTERACTIVE STUDIO LAB</span>
          <h3>
            Direction in motion:{' '}
            <DynamicText
              mode="morph"
              words={['Studio Glow', 'Anime World', 'Neon Nights', 'Claymation', 'Still You.']}
              interval={2200}
              className="showcase-dynamic-word"
            />
          </h3>
          <p>
            Align your reference portrait before going live. Drag the precision ruler below or tap{' '}
            <strong>Auto</strong> to level the frame.
          </p>
        </div>

        <div className="showcase-straighten-wrap">
          <PhotoStraighten
            src="/media/portrait-source-poster.jpg"
            alt="Reference portrait alignment preview"
            aspectRatio={4 / 3}
            tilt={4.2}
          />
        </div>

        <div className="showcase-lab-footer">
          <a className="underlined-link" href="/landing/start/">
            Launch full camera studio <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export function mountShowcaseIsland(target: HTMLElement) {
  const root = createRoot(target);
  root.render(<ShowcaseStage />);
  return () => root.unmount();
}
