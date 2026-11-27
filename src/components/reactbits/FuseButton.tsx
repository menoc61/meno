import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Archive02Icon, Tick02Icon, Undo02Icon } from '@hugeicons/core-free-icons';
import './FuseButton.css';

type FuseStyle = 'outline' | 'bottom' | 'top';
type Phase = 'idle' | 'armed' | 'settled';
type CommitReason = 'press' | 'fuseEnd';
type Size = 'sm' | 'md' | 'lg';
type Props = {
  label?: string;
  undoLabel?: string;
  doneLabel?: string;
  icon?: ReactNode;
  color?: string;
  background?: string;
  fuseColor?: string;
  size?: Size;
  radius?: number;
  undoWindow?: number;
  fuse?: FuseStyle;
  fuseThickness?: number;
  crossfadeMs?: number;
  commitOn?: CommitReason;
  pauseOnHover?: boolean;
  settle?: 'reset' | 'stay';
  disabled?: boolean;
  onCommit?: (reason: CommitReason) => void;
  onUndo?: () => void;
  onFuseEnd?: () => void;
  onPhaseChange?: (phase: Phase) => void;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
};

const LINE: Keyframe[] = [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }];
const OUTLINE: Keyframe[] = [{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }];
const SIZES: Record<Size, { height: number; font: number; icon: number; px: number }> = {
  sm: { height: 36, font: 13, icon: 14, px: 16 },
  md: { height: 44, font: 14, icon: 15, px: 20 },
  lg: { height: 52, font: 15, icon: 17, px: 24 },
};

type Latest = Pick<Props, 'onCommit' | 'onUndo' | 'onFuseEnd' | 'onPhaseChange' | 'commitOn' | 'settle'>;

export default function FuseButton({
  label = 'Archive', undoLabel = 'Undo', doneLabel = 'Archived', icon,
  color = '#f5f5f5', background = '#27272a', fuseColor = '#f5a524', size = 'md',
  radius = 22, undoWindow = 4000, fuse = 'outline', fuseThickness = 1.5,
  crossfadeMs = 200, commitOn = 'press', pauseOnHover = true, settle = 'reset',
  disabled = false, onCommit, onUndo, onFuseEnd, onPhaseChange, className = '', type = 'button',
}: Props) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [instant, setInstant] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const idleRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const lineRef = useRef<HTMLElement>(null);
  const rimRef = useRef<SVGRectElement>(null);
  const anim = useRef<Animation | null>(null);
  const pause = useRef({ hover: false, hidden: false, canHoverPause: false });
  const lastInput = useRef<'pointer' | 'keyboard'>('pointer');
  const windowRef = useRef(undoWindow);
  const latest = useRef<Latest>({ onCommit, onUndo, onFuseEnd, onPhaseChange, commitOn, settle });
  latest.current = { onCommit, onUndo, onFuseEnd, onPhaseChange, commitOn, settle };
  const statusId = useId();
  const preset = SIZES[size] ?? SIZES.md;

  function go(next: Phase) {
    setInstant(lastInput.current === 'keyboard');
    setPhase(next);
    latest.current.onPhaseChange?.(next);
  }

  function syncPlayState() {
    const animation = anim.current;
    if (!animation) return;
    const { hover, hidden } = pause.current;
    if (hover || hidden) {
      if (animation.playState === 'running') animation.pause();
    } else if (animation.playState === 'paused') animation.play();
  }

  function light(from = 0) {
    const element = fuse === 'outline' ? rimRef.current : lineRef.current;
    if (!element) return;
    anim.current?.cancel();
    const animation = element.animate(fuse === 'outline' ? OUTLINE : LINE, {
      duration: windowRef.current, easing: 'linear', fill: 'forwards',
    });
    if (from) animation.currentTime = from;
    animation.onfinish = () => {
      const current = latest.current;
      current.onFuseEnd?.();
      if (current.commitOn === 'fuseEnd') current.onCommit?.('fuseEnd');
      lastInput.current = 'pointer';
      go(current.settle === 'stay' ? 'settled' : 'idle');
    };
    anim.current = animation;
    syncPlayState();
  }

  function arm() {
    if (disabled || phase !== 'idle') return;
    windowRef.current = undoWindow;
    pause.current.canHoverPause = false;
    pause.current.hover = false;
    light();
    if (commitOn === 'press') onCommit?.('press');
    go('armed');
  }

  function undo() {
    if (phase !== 'armed') return;
    if (anim.current) {
      anim.current.onfinish = null;
      anim.current.pause();
    }
    onUndo?.();
    go('idle');
  }

  useEffect(() => {
    const inside = rootRef.current?.contains(document.activeElement);
    if (phase === 'armed') undoRef.current?.focus({ preventScroll: true });
    else if (inside) (phase === 'idle' ? idleRef.current : rootRef.current)?.focus({ preventScroll: true });
  }, [phase]);

  useEffect(() => {
    const onVisibility = () => {
      pause.current.hidden = document.hidden;
      syncPlayState();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      anim.current?.cancel();
    };
  }, []);

  useEffect(() => {
    const animation = anim.current;
    if (!animation || phase !== 'armed') return;
    light(Number(animation.currentTime) || 0);
    // light resumes from the current animation time when its fuse style changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fuse]);

  useEffect(() => {
    if (pauseOnHover) return;
    pause.current.hover = false;
    syncPlayState();
  }, [pauseOnHover]);

  function handlePointerDown(event: React.PointerEvent<HTMLSpanElement>) {
    lastInput.current = 'pointer';
    const pressable = phase === 'armed' || (phase === 'idle' && !disabled);
    if (event.button === 0 && pressable && rootRef.current) rootRef.current.dataset.pressed = '';
  }
  function release() { if (rootRef.current) delete rootRef.current.dataset.pressed; }
  function handlePointerEnter(event: React.PointerEvent<HTMLSpanElement>) {
    if (pauseOnHover && event.pointerType === 'mouse' && pause.current.canHoverPause) {
      pause.current.hover = true;
      syncPlayState();
    }
  }
  function handlePointerLeave(event: React.PointerEvent<HTMLSpanElement>) {
    release();
    if (event.pointerType !== 'mouse') return;
    pause.current.canHoverPause = true;
    pause.current.hover = false;
    syncPlayState();
  }
  function handleKeyDown(event: React.KeyboardEvent<HTMLSpanElement>) {
    if (event.key === 'Enter' || event.key === ' ') lastInput.current = 'keyboard';
    if (event.key === 'Escape' && phase === 'armed') {
      event.preventDefault();
      lastInput.current = 'keyboard';
      undo();
    }
  }

  const actionIcon = icon ?? <HugeiconsIcon icon={Archive02Icon} size={preset.icon} strokeWidth={1.8} />;
  const line = <i ref={lineRef} className="fuse-button__fuse" aria-hidden="true" />;
  const cssVars = {
    '--fb-ink': color, '--fb-bg': background, '--fb-fuse': fuseColor,
    '--fb-fuse-h': `${fuseThickness}px`, '--fb-radius': `${radius}px`, '--fb-fade': `${crossfadeMs}ms`,
    '--fb-h': `${preset.height}px`, '--fb-fs': `${preset.font}px`, '--fb-icon': `${preset.icon}px`, '--fb-px': `${preset.px}px`,
  } as CSSProperties;

  return <span ref={rootRef} tabIndex={-1} className={`fuse-button${className ? ` ${className}` : ''}`}
    data-phase={phase} data-fuse={fuse} data-instant={instant ? '' : undefined}
    aria-disabled={phase === 'settled' || undefined} style={cssVars}
    onPointerDown={handlePointerDown} onPointerUp={release} onPointerCancel={release}
    onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave} onKeyDown={handleKeyDown}>
    <button ref={idleRef} type={type} className="fuse-button__face fuse-button__idle" disabled={disabled}
      inert={phase !== 'idle'} onClick={arm}>
      <span className="fuse-button__icon" aria-hidden="true">{actionIcon}</span>{label}
    </button>
    <button ref={undoRef} type="button" className="fuse-button__face fuse-button__undo"
      aria-describedby={statusId} aria-keyshortcuts="Escape" inert={phase !== 'armed'} onClick={undo}>
      <span className="fuse-button__icon fuse-button__icon--undo" aria-hidden="true">
        <HugeiconsIcon icon={Undo02Icon} size={preset.icon} strokeWidth={2}/>
      </span>{undoLabel}{fuse !== 'outline' ? line : null}
    </button>
    <span className="fuse-button__face fuse-button__settled" inert={phase !== 'settled'}>
      <span className="fuse-button__icon" aria-hidden="true">
        <HugeiconsIcon icon={Tick02Icon} size={preset.icon} strokeWidth={2.2}/>
      </span>{doneLabel}
    </span>
    {fuse === 'outline' ? <svg className="fuse-button__rim" aria-hidden="true"><rect ref={rimRef} pathLength="1"/></svg> : null}
    <span className="fuse-button__status" id={statusId} role="status" aria-live="polite">
      {phase === 'idle' ? '' : doneLabel}
    </span>
  </span>;
}
