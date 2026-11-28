import { Toaster } from 'sonner';
import CommandButton from './components/kokonutui/command-button';
import type { Theme } from './StudioAppearance';
import DynamicText from './components/kokonutui/dynamic-text';
import { Spoiler } from './components/kokonutui/spoiler-text';
import StudioDialog from './StudioDialog';
import ReferencePanel from './ReferencePanel';
import { capabilities, type Capability } from './presets';
import Onboarding from './Onboarding';
import { api, useAccount } from './account';
import { CompanyMark, EffectImage, Mark } from './Brand';
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState, ViewTransition, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUpRight, AudioLines, Camera, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Copy, Download, Eye, History, ImagePlus, Layers3, Loader2, Monitor, Moon, MoreHorizontal, Play, RefreshCw, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Square, Sun, Video, WandSparkles, X, Zap } from 'lucide-react';
import { startVirtualOutput } from './virtual-output';
import { command, desktop } from './realtime';
import { useCameraSession } from './use-camera-session';
const StatusIsland = lazy(() => import('./components/kokonutui/status-island').then(module => ({ default: module.StatusIsland })));
const StudioCommands = lazy(() => import('./StudioCommands'));
const AILoading = lazy(() => import('./components/kokonutui/ai-loading'));
const ParticleButton = lazy(() => import('./components/kokonutui/particle-button'));
const AdminLink = lazy(() => import('./AdminLink'));
const CallLauncher = lazy(() => import('./CallLauncher'));
const StudioSettings = lazy(() => import('./StudioSettings'));
const StudioSetupGuide = lazy(() => import('./StudioSetupGuide'));
const AccountModal = lazy(() => import('./Commerce').then(module => ({ default: module.AccountModal })));
const CreditsModal = lazy(() => import('./Commerce').then(module => ({ default: module.CreditsModal })));

function LoadingPanel() {
  return <div className="panel-loading" role="status"><Loader2 className="spin" size={18} />Opening workspace…</div>;
}
const effects = [
  { id: 'studio', name: 'Studio glow', category: 'Look your best', tag: 'POPULAR', style: 'studio', prompt: 'A person in a professional photography studio, soft natural lighting, realistic face, clean blue background' },
  { id: 'anime', name: 'Anime world', category: 'A different dimension', tag: '', style: 'anime', prompt: 'Transform the person into a detailed anime character, hand drawn animation, soft pastel colors' },
  { id: 'hero', name: 'Superhero', category: 'Your main character era', tag: 'NEW', style: 'hero', prompt: 'A person wearing an elegant blue superhero costume, cinematic lighting, preserve facial identity' },
  { id: 'neon', name: 'Neon nights', category: 'After hours energy', tag: '', style: 'neon', prompt: 'A person in a cinematic cyberpunk city at night, neon blue and magenta lighting' },
  { id: 'clay', name: 'Claymation', category: 'A little more playful', tag: '', style: 'clay', prompt: 'Transform the person into a charming handmade claymation character, miniature studio set' },
  { id: 'custom', name: 'Your imagination', category: 'Make something new', tag: '', style: 'custom', prompt: '' },
];
function Logo({ size = 36 }: { size?: number }) { return <Mark size={size} /> }
function StudioDemoVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { const player = video.current; if (!player) return; if (paused || motion.matches || document.hidden) player.pause(); else player.play().catch(() => { }); };
    motion.addEventListener('change', sync); document.addEventListener('visibilitychange', sync); sync();
    return () => { motion.removeEventListener('change', sync); document.removeEventListener('visibilitychange', sync); video.current?.pause() };
  }, [paused]);
  return <><video ref={video} className="studio-demo-video" muted loop playsInline preload="metadata" poster="/media/creator-source-poster.jpg" aria-label="Unaltered source footage; your camera is off"><source src="/media/creator-source-loop.mp4" type="video/mp4" /></video><button type="button" className="studio-demo-control" aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? 'Play preview' : 'Pause preview'}</button></>;
}
function Portrait({ variant = 'studio' }: { variant?: string }) { return <EffectImage look={variant} className="portrait" /> }
function updateEffectSpotlight(event: ReactPointerEvent<HTMLDivElement>) { const grid = event.currentTarget; const active = grid.querySelector<HTMLButtonElement>('.effect-card.is-spotlit'); if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) { active?.classList.remove('is-spotlit'); return; } const card = (event.target as HTMLElement).closest<HTMLButtonElement>('.effect-card'); if (!card || !grid.contains(card)) { active?.classList.remove('is-spotlit'); return; } if (active !== card) active?.classList.remove('is-spotlit'); const bounds = card.getBoundingClientRect(); const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)); const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)); card.style.setProperty('--spot-x', `${(x * 100).toFixed(1)}%`); card.style.setProperty('--spot-y', `${(y * 100).toFixed(1)}%`); card.style.setProperty('--tilt-x', `${((.5 - y) * 5).toFixed(2)}deg`); card.style.setProperty('--tilt-y', `${((x - .5) * 5).toFixed(2)}deg`); card.classList.add('is-spotlit') }
function clearEffectSpotlight(event: ReactPointerEvent<HTMLDivElement>) { event.currentTarget.querySelector('.effect-card.is-spotlit')?.classList.remove('is-spotlit') }
function time(s: number) { return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}` }
function transitionState(update: () => void) { startTransition(update); }
function savedPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function savedBoolean(key: string, fallback: boolean) {
  const value = savedPreference(key);
  return value === null ? fallback : value === 'true';
}
export default function App() {
  const { profile } = useAccount(); const [onboard, setOnboard] = useState(() => new URLSearchParams(location.search).has('welcome') || (!new URLSearchParams(location.search).has('setup') && !new URLSearchParams(location.search).has('credits') && !localStorage.getItem('meno.onboarding.v1'))); const [credits, setCredits] = useState(() => new URLSearchParams(location.search).has('credits')); const [account, setAccount] = useState(false); const [adminView, setAdminView] = useState(() => new URLSearchParams(location.search).has('admin'));
  function finishOnboarding() { localStorage.setItem('meno.onboarding.v1', 'done'); transitionState(() => setOnboard(false)) }
  const [templates, setTemplates] = useState<Record<string, { prompt: string; enhance: boolean }>>({});
  const [capability, setCapability] = useState<Capability>('swap'); const [consent, setConsent] = useState(false); const [enhance, setEnhance] = useState(true); const [effect, setEffect] = useState(effects[0]); const [prompt, setPrompt] = useState(capabilities[0].prompt); const [mode, setMode] = useState<'demo' | 'lucy'>('demo');
  const [error, setError] = useState(''); const [settings, setSettings] = useState(false); const [guide, setGuide] = useState(false); const [history, setHistory] = useState(false); const [commands, setCommands] = useState(false);
  const [token, setToken] = useState(''); const [secret, setSecret] = useState(''); const [fast, setFast] = useState(() => savedBoolean('meno.fast-mode', false)); const [mirror, setMirror] = useState(() => savedBoolean('meno.mirror-preview', true)); const [compare, setCompare] = useState(false);
  const [camera, setCamera] = useState(() => savedPreference('meno.camera-input') ?? '');
  const [notice, setNotice] = useState(''); const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('meno.appearance');
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  }); const [driver, setDriver] = useState<{ available: boolean; platform: string; guidance: string } | null>(null); const [jobs, setJobs] = useState<{ id: number; started_at: string; effect: string; status: string }[]>([]);
  const [virtualActive, setVirtualActive] = useState(false); const [device, setDevice] = useState('/dev/video10'); const bridge = useRef<(() => void) | null>(null);
  const [image, setImage] = useState<File>();
  const virtualOpening = useRef(false);
  const virtualGeneration = useRef(0);
  const stopVirtual = useCallback(() => {
    virtualGeneration.current += 1;
    bridge.current?.();
    bridge.current = null;
    setVirtualActive(false);
  }, []);
  const capture = useCameraSession(stopVirtual, setError);
  const { local, output, cameras, seconds, quality, state, startupStep, active, running, bypass, stop, refreshCameras } = capture;

  useEffect(() => { api<{ id: string; prompt: string; enhance: boolean }[]>('/api/v1/capabilities').then(rows => { setTemplates(Object.fromEntries(rows.map(r => [r.id, r]))); const swap = rows.find(r => r.id === 'swap'); if (swap) setPrompt(current => current === capabilities[0].prompt ? swap.prompt : current) }).catch(() => { }) }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme === 'system' ? 'light dark' : theme;
    localStorage.setItem('meno.appearance', theme);
  }, [theme]);
  useEffect(() => { localStorage.setItem('meno.fast-mode', String(fast)); }, [fast]);
  useEffect(() => { localStorage.setItem('meno.mirror-preview', String(mirror)); }, [mirror]);
  useEffect(() => { localStorage.setItem('meno.camera-input', camera); }, [camera]);
  useEffect(() => {
    if (camera && cameras && !cameras.some(device => device.deviceId === camera)) setCamera('');
  }, [camera, cameras]);
  const dismissNotice = useCallback(() => setNotice(''), []);
  const noticeTasks = useMemo(() => notice ? [{
    id: notice, label: notice, status: 'done' as const,
    action: { label: 'Dismiss', onClick: dismissNotice },
  }] : [], [notice, dismissNotice]);
  function hasReferencePermission() {
    if (mode !== 'lucy' || capability !== 'swap' || (image && consent)) return true;
    setError('Add a reference portrait and confirm permission to use Character swap.');
    return false;
  }
  function start() {
    if (running || !hasReferencePermission()) return;
    if (mode === 'lucy' && !token && !profile) {
      transitionState(() => setAccount(true));
      return;
    }
    setError('');
    setNotice('');
    return capture.start({
      camera,
      cloud: mode === 'lucy' ? { prompt: prompt || 'Natural studio lighting', fast, token, image, enhance, admin: profile?.role === 'admin' } : undefined,
    });
  }
  const actions = useRef({ start, stop, toggleBypass, running }); actions.current = { start, stop, toggleBypass, running };
  useEffect(() => { let disposed = false; const removes: (() => void)[] = []; if (desktop) { import('@tauri-apps/api/event').then(async ({ listen }) => { for (const event of ['toggle-session', 'toggle-effect']) { const remove = await listen(event, () => { if (event === 'toggle-effect') void actions.current.toggleBypass(); else if (actions.current.running) actions.current.stop(); else void actions.current.start(); }); if (disposed) remove(); else removes.push(remove); } }); } return () => { disposed = true; removes.forEach(r => r()) }; }, []);
  async function enableVirtual() {
    if (virtualOpening.current) return;
    if (virtualActive) {
      stopVirtual();
      return;
    }
    if (!output.current || !active) {
      setError('Start a camera session first.');
      return;
    }
    if (driver?.platform !== 'Linux' && !(driver?.platform === 'Windows' && driver.available)) {
      setNotice('Meno native virtual camera is not installed on this OS yet. Use OBS Virtual Camera or DroidCam Video, then select it in WhatsApp/Telegram.');
      await openGuide();
      return;
    }
    virtualOpening.current = true;
    const generation = virtualGeneration.current;
    try {
      const dispose = await startVirtualOutput(output.current, device, message => {
        if (generation !== virtualGeneration.current) return;
        stopVirtual();
        setError(message);
      });
      if (generation !== virtualGeneration.current) {
        dispose();
        return;
      }
      bridge.current = dispose;
      setVirtualActive(true);
      setNotice('Virtual output enabled. Select Meno Virtual Camera in your call app.');
      setGuide(false);
    } catch (error) {
      if (generation === virtualGeneration.current) {
        setError(error instanceof Error ? error.message : 'Could not open virtual output.');
      }
    } finally {
      virtualOpening.current = false;
    }
  }
  async function apply() {
    if (!hasReferencePermission()) throw new Error('Reference permission required');
    const update = capture.update(prompt, image, enhance);
    if (update) {
      try { await update; }
      catch (error) {
        setError('Could not update the effect. Try again.');
        throw error;
      }
    } else {
      setNotice(mode === 'demo'
        ? 'Demo uses a local color filter. Switch to MenoSwap 1.0 for AI effects.'
        : 'Your prompt is ready for the next session.');
    }
  }
  function toggleBypass() {
    if (capture.toggleBypass() && mode === 'lucy') {
      setNotice('Preview toggled. Cloud processing continues until you stop the session.');
    }
  }
  async function openGuide() { transitionState(() => setGuide(true)); if (desktop) try { setDriver(await command('driver_status')) } catch { setDriver(null) } }
  async function openHistory() { transitionState(() => setHistory(true)); if (desktop) try { setJobs(await command('get_job_history')) } catch { setError('Encrypted history is unavailable. Check your OS keychain.') } }
  const dialogOpen = settings || guide || history || commands || account || credits || onboard;
  function runCommand(id: string) {
    if (id === 'settings') transitionState(() => setSettings(true));
    if (id === 'history') void openHistory();
    if (id === 'guide') void openGuide();
    if (id === 'credits') transitionState(() => setCredits(true));
  }
  if (adminView) return <ViewTransition enter="admin-route-enter" exit="admin-route-exit" default="none"><Suspense fallback={<LoadingPanel />}><AdminLink back={() => transitionState(() => setAdminView(false))} /></Suspense></ViewTransition>;
  return <ViewTransition enter="studio-route-enter" exit="studio-route-exit" default="none"><div className="app-shell">
    <aside className="sidebar"><a className="brand" href="#" aria-label="Meno home"><Logo /><span>Meno</span></a><div className="workspace-label">YOUR WORKSPACE</div><nav><button className="nav-item selected" onClick={() => transitionState(() => { setSettings(false); setHistory(false) })}><Video size={18} />Camera studio<span className="nav-indicator" /></button><button className="nav-item" onClick={openHistory}><History size={18} />Session history</button><button className="nav-item" onClick={() => transitionState(() => setCredits(true))}><Zap size={18} />Credits & licence</button>{profile?.role === 'admin' && <button className="nav-item" onClick={() => { stop(); transitionState(() => setAdminView(true)) }}><ShieldCheck size={18} />Meno Control</button>}<button className="nav-item" onClick={() => transitionState(() => setSettings(true))}><SlidersHorizontal size={18} />Settings</button></nav><div className="sidebar-bottom"><button type="button" className="pro-card" onClick={() => transitionState(() => setCredits(true))}><div className="pro-icon"><Zap size={18} /></div><strong>A little imagination.<br />A whole new you.</strong><p>Meet your camera’s<br />creative side.</p><span>Explore cloud credits <ArrowUpRight size={13} /></span></button><button className="nav-item" onClick={openGuide}><CircleHelp size={18} />Help & setup<ArrowUpRight size={13} /></button><div className="profile"><div className="avatar">M</div><div><strong>{profile?.email.split('@')[0] || 'Meno workspace'}</strong><small>{profile ? 'Studio account' : 'Free preview'}</small></div><button aria-label="Open account settings" onClick={() => transitionState(() => setAccount(true))}><MoreHorizontal size={18} /></button></div></div></aside>
    <div className="main-shell"><header className="topbar"><div><span className="mobile-brand"><Logo size={22} /><strong>Meno</strong></span><span className="crumb">Workspace</span><ChevronRight size={13} /><span>Camera studio</span></div><div className="top-right"><CommandButton className="studio-command-trigger" aria-label="Commands" shortcut="mod+k"
      global={!dialogOpen} onClick={() => transitionState(() => setCommands(true))}>Commands</CommandButton><button className="balance-chip" onClick={() => transitionState(() => setCredits(true))}><Zap size={13} />{profile ? (profile.role === 'admin' ? '∞ credits · Admin' : profile.balance.available.toLocaleString() + ' credits') : 'Get credits'}<span>+</span></button><button className="private-label" onClick={() => transitionState(() => setAccount(true))}><ShieldCheck size={14} />{profile ? 'My account' : 'Sign in'}</button><span className="version">BETA 0.1</span></div></header>
      <main><div className="page-heading"><div><div className="eyebrow">YOUR EVERYDAY, REIMAGINED</div><h1>Camera studio<span>.</span></h1><p>Show up as yourself. Or someone entirely new.</p></div><button className="button secondary setup" onClick={openGuide}><Monitor size={15} />Set up virtual camera<ArrowUpRight size={14} /></button></div>
        <div className="capability-strip"><span className={'capability-live ' + (active ? 'is-live' : 'is-ready')}><span />{active ? 'LIVE' : 'READY'}</span>{capabilities.map(c => <button key={c.id} aria-pressed={capability === c.id} className={capability === c.id ? 'active' : ''} onClick={() => transitionState(() => { setCapability(c.id); setPrompt(templates[c.id]?.prompt ?? c.prompt); setEnhance(templates[c.id]?.enhance ?? true) })}>{c.name}</button>)}</div><div className="studio-layout"><section className="preview-column"><div className="preview-card"><div className="preview-toolbar"><div className="source-tag"><span className={'status-dot ' + (active ? 'on' : '')} />{active ? (mode === 'demo' ? 'LOCAL DEMO' : 'MENO LIVE') : 'CAMERA PREVIEW'}</div><div className="preview-tools"><span>{mode === 'lucy' ? 'MenoSwap 1.0' : 'Local preview'}</span><button onClick={() => transitionState(() => setSettings(true))} aria-label="Preview settings"><Settings2 size={15} /></button></div></div>
          <div className={'preview-scene ' + effect.style + (active ? ' streaming' : '') + (compare ? ' compare' : '')}><div className="scene-grid" /><div className="scene-glow" />{!active && <><StudioDemoVideo /><div className="sample-badge"><Sparkles size={12} />Source footage · camera is off</div></>}
            <video ref={output} autoPlay playsInline muted className={'output-video ' + (mirror ? 'mirrored ' : '') + (mode === 'demo' && !bypass ? 'filter-' + effect.style : '')} style={{ display: active ? 'block' : 'none' }} />
            <video ref={local} autoPlay playsInline muted className={'input-video ' + (mirror ? 'mirrored' : '')} style={{ display: active && compare ? 'block' : 'none' }} />
            <div className="scene-top"><span className="scene-label"><WandSparkles size={13} /><DynamicText text={bypass ? 'Original camera' : effect.name} className="scene-look-text" /></span><span className="resolution">{active ? 'WEBCAM' : 'PREVIEW'}</span></div><div className="scene-bottom"><div className="scene-brand"><Logo size={25} /><span>Meno</span></div><button aria-pressed={compare} className={'compare-button ' + (compare ? 'toggled' : '')} onClick={() => setCompare(v => !v)}><Layers3 size={14} />{compare ? 'Hide original' : 'Compare'}</button></div>
            {state === 'connecting' && <div className="connecting-overlay"><span>Opening your studio…</span><Suspense fallback={<Loader2 className="spin" size={25} />}>
              <AILoading className="meno-startup" steps={(mode === 'lucy'
                ? ['Open camera', 'Check camera inputs', 'Connect to cloud studio']
                : ['Open camera', 'Check camera inputs']).map((label, index) => ({
                  id: label, label,
                  status: index < startupStep ? 'done' : index === startupStep ? 'running' : 'pending'
                }))} />
            </Suspense><button onClick={stop}>Cancel</button></div>}
          </div><div className="preview-footer"><div><Camera size={16} /><select aria-label="Camera input" value={camera} disabled={running} onChange={e => setCamera(e.target.value)}><option value="" disabled={cameras !== null && cameras.length === 0}>{cameras === null ? 'Detecting cameras…' : cameras.length === 0 ? 'No camera detected' : 'Default camera'}</option>{cameras?.map((c, i) => <option key={c.deviceId || i} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}</select><button className="camera-refresh" aria-label="Refresh camera list" title="Refresh camera list" onClick={() => void refreshCameras()}><RefreshCw size={13} /></button></div><button aria-pressed={mirror} onClick={() => setMirror(v => !v)} className={mirror ? 'active-control' : ''}><Eye size={15} />Mirror</button></div></div>
          <div className="transport"><div className="transport-info"><span className={'status-dot ' + (active ? 'on' : '')} /><div><strong>{active ? 'Your studio is live' : 'Ready when you are'}</strong><span>{active ? (mode === 'demo' ? 'Local preview · no API credits used' : 'WebRTC connection · MenoSwap 1.0') : 'Your camera stays off until you start'}</span></div></div><button className={'button start ' + (running ? 'stop' : '')} onClick={running ? stop : start}>{running ? <Square size={14} /> : <Play size={15} fill="currentColor" />}{running ? 'Stop session' : 'Start camera'}</button></div>
          <div className="metrics"><div><span><Zap size={13} />End-to-end latency</span><strong>{quality.latency === null ? '—' : Math.round(quality.latency) + ' ms'}<small>{quality.latency === null ? 'Awaiting live measurement' : 'SDK glass-to-glass'}</small></strong></div><div><span><AudioLines size={13} />Output frame rate</span><strong>{quality.fps === null ? '—' : Math.round(quality.fps) + ' fps'}<small>{mode === 'demo' ? 'Local camera preview' : quality.quality}</small></strong></div><div><span><Clock3 size={13} />Session time</span><strong>{time(seconds)}<small>{mode === 'demo' ? 'No credits used' : 'Cloud credits'}</small></strong></div></div>
          {error && <div role="alert" className="message error"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}{notice && <Suspense fallback={<div className="message" role="status">{notice}</div>}><StatusIsland className="studio-notice" tasks={noticeTasks} dismissAfter={12000} onDismiss={dismissNotice} /></Suspense>}
          <div className="compatibility"><span>MADE FOR YOUR EVERYDAY CALLS</span><div><span className="zoom">zoom</span><span><Video size={18} />Meet</span><span><Monitor size={18} />Teams</span><span className="discord">Discord</span><span className="obs"><CircleHelp size={18} />OBS</span></div><small>Use OBS Window Capture and OBS Virtual Camera to share Meno on Windows or macOS; direct Meno camera output is experimental on Linux.</small></div><Suspense fallback={null}><CallLauncher onNotice={setNotice} onError={setError} /></Suspense>
        </section><aside className="effects-panel"><ViewTransition update="studio-content-update" default="none"><div className="panel-heading"><div><Sparkles size={17} /><h2>{capabilities.find(c => c.id === capability)?.name}</h2></div><span>6 effects</span></div><p className="panel-subtitle">{capabilities.find(c => c.id === capability)?.short}</p></ViewTransition><div className="mode-toggle"><button aria-pressed={false} className="" disabled title="Local version coming soon">Local version · Coming soon</button><button aria-pressed={mode === 'lucy'} className={mode === 'lucy' ? 'chosen' : ''} disabled={running} onClick={() => transitionState(() => setMode('lucy'))}><Zap size={12} />MenoSwap 1.0</button></div>{capability === 'swap' && <ReferencePanel file={image} onFile={setImage} consent={consent} onConsent={setConsent} />}<div className="effect-grid" onPointerMove={updateEffectSpotlight} onPointerLeave={clearEffectSpotlight}>{effects.map(e => <ViewTransition key={e.id} update={effect.id === e.id ? 'effect-selected-update' : 'none'} default="none"><button aria-pressed={effect.id === e.id} className={'effect-card ' + (effect.id === e.id ? 'effect-selected' : '')} onClick={() => transitionState(() => { setEffect(e); setPrompt(e.prompt); if (e.id !== 'studio') setCapability('style') })}><div className={'effect-art ' + e.style}>{e.id === 'custom' ? <WandSparkles size={27} /> : <Portrait variant={e.style} />} {e.tag && <span className="effect-tag">{e.tag}</span>}{effect.id === e.id && <span className="effect-check"><Check size={11} /></span>}</div><strong>{e.name}</strong><small>{e.category}</small></button></ViewTransition>)}</div>
            <div className="prompt-heading"><label htmlFor="prompt">Give it a little direction</label><span>OPTIONAL</span></div><div className="prompt-box"><textarea id="prompt" maxLength={650} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="A person wearing a superhero costume…" /><div><label className="upload-label" title="Add reference image"><ImagePlus size={16} /><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) { setError('Reference image must be under 5 MB.'); return; } setConsent(false); setImage(f) }} />{image ? <span>{image.name.slice(0, 16)}</span> : <span>Reference image</span>}</label><button aria-label="Clear reference" onClick={() => setImage(undefined)}>{image ? <X size={13} /> : <Sparkles size={13} />}</button></div></div><Suspense fallback={<button className="button apply studio-apply" disabled><WandSparkles size={15} />Apply look</button>}><ParticleButton className="button apply studio-apply" onClick={apply} icon={<WandSparkles size={15} />}
              pendingLabel="Applying look…" successLabel="Look ready" errorLabel="Try again">Apply look</ParticleButton></Suspense><div className="prompt-refinement"><label><input type="checkbox" checked={enhance} onChange={e => setEnhance(e.target.checked)} />Refine my prompt for the scene</label><span>{prompt.length}/650</span></div><div className="swap-guidance"><ShieldCheck size={14} /><p>Keep your face visible, use soft front light and move naturally. Start with one edit for a more consistent result.</p></div><div className="panel-divider" /><div className="performance-row"><div><Zap size={16} /><div><strong>Fast mode</strong><small>Lower latency · 2× standard rate</small></div></div><button role="switch" aria-checked={fast} aria-label="Fast mode" disabled={running} className={'switch ' + (fast ? 'enabled' : '')} onClick={() => setFast(v => !v)}><span /></button></div><div className="credit-note"><ShieldCheck size={15} /><p>{mode === 'demo' ? <>Explore freely in local demo.<br /><strong>No cloud processing or credits.</strong></> : profile?.role === 'admin' ? <>Admin account active.<br /><strong>Unlimited cloud access · no credits deducted.</strong></> : <>Cloud processing is active while live.<br /><strong>120 credits/min standard.</strong></>}</p></div></aside></div>
        <div className="prompt-example"><span>Example prompt</span> <Spoiler label="Reveal a sample lighting prompt">Soft window light, a clean blue backdrop, and natural skin tones.</Spoiler></div>
        <div className="studio-credits-banner"><span><Zap size={17} /><div><strong>Your next look is waiting.</strong><small>Studio licence included with every credit pack. Local preview stays free.</small></div></span><button onClick={() => transitionState(() => setCredits(true))}>Explore credits<ArrowUpRight size={14} /></button></div><footer><span><CompanyMark size={26} />A little more possibility. <b>By Meno Corp.</b></span><CommandButton className="studio-effect-shortcut" shortcut="alt+m" global={!desktop && !dialogOpen}
          onClick={toggleBypass}>{bypass ? 'Enable effect' : 'Toggle effect'}</CommandButton></footer></main></div>
    {settings && <Suspense fallback={<LoadingPanel />}><StudioSettings close={() => transitionState(() => setSettings(false))} camera={camera} cameras={cameras} onCameraChange={setCamera} refreshCameras={refreshCameras} mirror={mirror} onMirrorChange={setMirror} fast={fast} onFastChange={setFast} theme={theme} onThemeChange={setTheme} token={token} onTokenChange={setToken} secret={secret} onSecretChange={setSecret} onNotice={setNotice} onError={setError} /></Suspense>}
    {guide && <Suspense fallback={<LoadingPanel />}><StudioSetupGuide close={() => transitionState(() => setGuide(false))} driver={driver} device={device} onDeviceChange={setDevice} virtualActive={virtualActive} onToggleVirtual={() => void enableVirtual()} /></Suspense>}
    {history && <StudioDialog close={() => transitionState(() => setHistory(false))} labelledBy="history-title"><button className="modal-close" aria-label="Close history" onClick={() => transitionState(() => setHistory(false))}><X size={19} /></button><div className="eyebrow">YOUR WORKSPACE</div><h2 id="history-title">Session history</h2>{jobs.length ? jobs.map(j => <div className="job" key={j.id}><strong>{j.effect}</strong><span>{j.started_at} · {j.status}</span></div>) : <div className="empty-state"><History size={32} /><h3>A fresh start.</h3><p>{desktop ? 'No saved sessions yet.' : 'Encrypted session history is available in the desktop shell. Browser previews are not saved.'}</p></div>}<button className="button apply" onClick={() => transitionState(() => setHistory(false))}>Back to studio</button></StudioDialog>}
    {commands && <ViewTransition enter="studio-dialog-enter" exit="studio-dialog-exit" default="none"><Suspense fallback={<LoadingPanel />}><StudioCommands close={() => transitionState(() => setCommands(false))} run={runCommand} /></Suspense></ViewTransition>}
    {onboard && <ViewTransition enter="studio-dialog-enter" exit="studio-dialog-exit" default="none"><Onboarding done={finishOnboarding} buy={() => transitionState(() => setCredits(true))} /></ViewTransition>}
    <Suspense fallback={<LoadingPanel />}>
      {credits && <CreditsModal close={() => transitionState(() => setCredits(false))} />}
      {account && <AccountModal close={() => transitionState(() => setAccount(false))} />}
    </Suspense>
    <Toaster richColors position="bottom-right" />
  </div></ViewTransition>
}
