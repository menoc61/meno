import { Toaster } from 'sonner';
import CommandButton from './components/kokonutui/command-button';
import type { Theme } from './StudioAppearance';
import DynamicText from './components/kokonutui/dynamic-text';
import StudioDialog from './StudioDialog';
import ReferencePanel from './ReferencePanel';
import CallAppsStrip from './CallAppsStrip';
import Onboarding from './Onboarding';
import { api, useAccount } from './account';
import { CompanyMark, Mark } from './Brand';
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState, ViewTransition } from 'react';
import { ArrowUpRight, AudioLines, Camera, ChevronRight, CircleHelp, Clock3, Eye, EyeOff, History, ImagePlus, Loader2, Monitor, MoreHorizontal, Play, RefreshCw, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Square, Video, Volume2, VolumeX, WandSparkles, X, Zap } from 'lucide-react';
import { startVirtualOutput } from './virtual-output';
import { command, desktop } from './realtime';
import { useCameraSession } from './use-camera-session';
const StatusIsland = lazy(() => import('./components/kokonutui/status-island').then(module => ({ default: module.StatusIsland })));
const StudioCommands = lazy(() => import('./StudioCommands'));
const AILoading = lazy(() => import('./components/kokonutui/ai-loading'));
const ParticleButton = lazy(() => import('./components/kokonutui/particle-button'));
const AdminLink = lazy(() => import('./AdminLink'));
const StudioSettings = lazy(() => import('./StudioSettings'));
const StudioSetupGuide = lazy(() => import('./StudioSetupGuide'));
const AccountModal = lazy(() => import('./Commerce').then(module => ({ default: module.AccountModal })));
const CreditsModal = lazy(() => import('./Commerce').then(module => ({ default: module.CreditsModal })));
const saasEnabled = __MENO_SAAS_ENABLED__;
const simpleDesktop = desktop && !saasEnabled;
const defaultTemplates = {
  swap: {
    label: 'MenoSwap 1.0',
    prompt: 'Transform the live camera using the reference person. Preserve natural movement and a consistent appearance.',
    enhance: true,
  },
};
type ApiStatus = 'not-tested' | 'checking' | 'ready' | 'connecting' | 'connected' | 'error';

function LoadingPanel() {
  return <div className="panel-loading" role="status"><Loader2 className="spin" size={18} />Opening workspace…</div>;
}
function Logo({ size = 36 }: { size?: number }) { return <Mark size={size} /> }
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
  const { profile } = useAccount(); const [onboard, setOnboard] = useState(() => !simpleDesktop && (new URLSearchParams(location.search).has('welcome') || (!new URLSearchParams(location.search).has('setup') && !new URLSearchParams(location.search).has('credits') && !localStorage.getItem('meno.onboarding.v1')))); const [credits, setCredits] = useState(() => !simpleDesktop && new URLSearchParams(location.search).has('credits')); const [account, setAccount] = useState(false); const [adminView, setAdminView] = useState(() => !simpleDesktop && new URLSearchParams(location.search).has('admin'));
  function finishOnboarding() { localStorage.setItem('meno.onboarding.v1', 'done'); transitionState(() => setOnboard(false)) }
  const [templates, setTemplates] = useState<Record<string, { label: string; prompt: string; enhance: boolean }>>(simpleDesktop ? defaultTemplates : {});
  const [capability, setCapability] = useState('swap'); const [consent, setConsent] = useState(false); const [enhance, setEnhance] = useState(true); const [prompt, setPrompt] = useState('');
  const [error, setError] = useState(''); const [settings, setSettings] = useState(false); const [guide, setGuide] = useState(false); const [history, setHistory] = useState(false); const [commands, setCommands] = useState(false);
  const [token, setToken] = useState(''); const [secret, setSecret] = useState(''); const [fast, setFast] = useState(() => savedBoolean('meno.fast-mode', false)); const [mirror, setMirror] = useState(() => savedBoolean('meno.mirror-preview', true)); const [showInput, setShowInput] = useState(() => savedBoolean('meno.show-input', true)); const [audioMonitor, setAudioMonitor] = useState(false);
  const [camera, setCamera] = useState(() => savedPreference('meno.camera-input') ?? '');
  const [microphone, setMicrophone] = useState(() => savedPreference('meno.microphone-input') ?? '');
  const [apiKeySaved, setApiKeySaved] = useState<boolean | null>(simpleDesktop ? null : true);
  const [apiStatus, setApiStatus] = useState<ApiStatus>('not-tested');
  const [internetOnline, setInternetOnline] = useState(() => navigator.onLine);
  const [notice, setNotice] = useState(''); const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('meno.appearance');
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  }); const [driver, setDriver] = useState<{ available: boolean; platform: string; guidance: string } | null>(null); const [jobs, setJobs] = useState<{ id: number; started_at: string; effect: string; status: string }[]>([]);
  const [virtualActive, setVirtualActive] = useState(false); const [device, setDevice] = useState('/dev/video10'); const bridge = useRef<(() => void) | null>(null);
  const [image, setImage] = useState<File>();
  const sceneBackdrop = useRef<HTMLVideoElement>(null);
  const virtualOpening = useRef(false);
  const virtualGeneration = useRef(0);
  const stopVirtual = useCallback(() => {
    virtualGeneration.current += 1;
    bridge.current?.();
    bridge.current = null;
    setVirtualActive(false);
  }, []);
  const reportCaptureError = useCallback((message: string) => {
    setError(message);
    if (simpleDesktop && !/camera|microphone/i.test(message)) setApiStatus('error');
  }, []);
  const reportCaptureNotice = useCallback((message: string) => setNotice(message), []);
  const capture = useCameraSession(stopVirtual, reportCaptureError, reportCaptureNotice);
  const { local, output, audioOutput, cameras, microphones, microphoneActive, seconds, quality, state, startupStep, active, running, bypass, stop, refreshCameras } = capture;

  useEffect(() => {
    if (simpleDesktop) {
      setPrompt(defaultTemplates.swap.prompt);
      setEnhance(defaultTemplates.swap.enhance);
      return;
    }
    api<{ id: string; label: string; prompt: string; enhance: boolean }[]>('/api/v1/capabilities').then(rows => { setTemplates(Object.fromEntries(rows.map(r => [r.id, r]))); const initial = rows.find(r => r.id === capability); if (initial) { setPrompt(current => current || initial.prompt); setEnhance(initial.enhance); } }).catch(() => setError('Could not load edit options. Check that the Meno service is running.'))
  }, []);
  useEffect(() => {
    if (!simpleDesktop) return;
    let cancelled = false;
    command<boolean>('has_api_token').then(saved => {
      if (cancelled) return;
      setApiKeySaved(saved);
      if (!saved) setSettings(true);
    }).catch(() => {
      if (!cancelled) setError('Meno could not access the OS keychain. Check your device keychain and try again.');
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    command<{ available: boolean; platform: string; guidance: string }>('driver_status').then(status => { if (!cancelled) setDriver(status); }).catch(() => { if (!cancelled) setDriver(null); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!simpleDesktop) return;
    const update = () => setInternetOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    const video = sceneBackdrop.current;
    if (!video) return;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePlayback = () => {
      if (!document.hidden && !motionPreference.matches && !running) void video.play().catch(() => {});
      else video.pause();
    };
    updatePlayback();
    document.addEventListener('visibilitychange', updatePlayback);
    motionPreference.addEventListener('change', updatePlayback);
    return () => {
      document.removeEventListener('visibilitychange', updatePlayback);
      motionPreference.removeEventListener('change', updatePlayback);
      video.pause();
    };
  }, [running, simpleDesktop]);
  useEffect(() => {
    if (!simpleDesktop) return;
    if (state === 'connected' || state === 'generating') setApiStatus('connected');
    else if (state === 'connecting' && startupStep >= 2) setApiStatus('connecting');
    else if (state === 'idle') setApiStatus(current => current === 'connected' ? 'ready' : current);
  }, [state, startupStep]);
  useEffect(() => {
    if (simpleDesktop && !internetOnline && (state === 'connected' || state === 'generating')) setApiStatus('error');
  }, [internetOnline, state]);
  useEffect(() => {
    if (!audioOutput.current) return;
    audioOutput.current.muted = !audioMonitor;
    if (audioMonitor) void audioOutput.current.play().catch(() => setError('Allow Meno audio playback to hear the synchronized microphone.'));
  }, [audioMonitor, state]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme === 'system' ? 'light dark' : theme;
    localStorage.setItem('meno.appearance', theme);
  }, [theme]);
  useEffect(() => { localStorage.setItem('meno.fast-mode', String(fast)); }, [fast]);
  useEffect(() => { localStorage.setItem('meno.mirror-preview', String(mirror)); }, [mirror]);
  useEffect(() => { localStorage.setItem('meno.show-input', String(showInput)); }, [showInput]);
  useEffect(() => { localStorage.setItem('meno.camera-input', camera); }, [camera]);
  useEffect(() => { localStorage.setItem('meno.microphone-input', microphone); }, [microphone]);
  useEffect(() => {
    if (camera && cameras && !cameras.some(device => device.deviceId === camera)) setCamera('');
  }, [camera, cameras]);
  const dismissNotice = useCallback(() => setNotice(''), []);
  const noticeTasks = useMemo(() => notice ? [{
    id: notice, label: notice, status: 'done' as const,
    action: { label: 'Dismiss', onClick: dismissNotice },
  }] : [], [notice, dismissNotice]);
  function hasReferencePermission() {
    if (capability !== 'swap' || (image && consent)) return true;
    setError('Add a reference portrait and confirm permission to use Character swap.');
    return false;
  }
  function start() {
    if (running || !hasReferencePermission()) return;
    if (simpleDesktop && apiKeySaved !== true) {
      setSettings(true);
      setError(apiKeySaved === false ? 'Add your Decart API key to start.' : 'Checking your Decart API key…');
      return;
    }
    if (!templates[capability]) {
      setError('Edit options are unavailable. Check that the Meno service is running.');
      return;
    }
    setError('');
    setNotice('');
    return capture.start({
      camera,
      microphone,
      useMicrophone: simpleDesktop,
      cloud: { prompt, fast, token, image, enhance, admin: profile?.role === 'admin' },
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
        setError('Could not update the edit. Try again.');
        throw error;
      }
    } else {
      setNotice('Your edit is ready. Start a camera session to see it in the output.');
    }
  }
  function toggleBypass() {
    if (capture.toggleBypass()) {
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
  const providerLabel = apiStatus === 'connected' ? 'Decart connected'
    : apiStatus === 'connecting' || apiStatus === 'checking' ? 'Connecting to Decart…'
      : apiStatus === 'error' ? 'Decart unavailable'
        : apiKeySaved === false ? 'Decart key needed'
          : apiStatus === 'ready' ? 'Decart API ready' : 'Decart not checked';
  if (adminView) return <ViewTransition enter="admin-route-enter" exit="admin-route-exit" default="none"><Suspense fallback={<LoadingPanel />}><AdminLink back={() => transitionState(() => setAdminView(false))} /></Suspense></ViewTransition>;
  return <ViewTransition enter="studio-route-enter" exit="studio-route-exit" default="none"><div className={'app-shell' + (simpleDesktop ? ' desktop-simple' : '')}>
    {!simpleDesktop && <aside className="sidebar"><div className="brand"><Logo /><span>Meno</span></div><div className="workspace-label">YOUR WORKSPACE</div><nav><button className="nav-item selected" onClick={() => transitionState(() => { setSettings(false); setHistory(false) })}><Video size={18} />Camera studio<span className="nav-indicator" /></button><button className="nav-item" onClick={openHistory}><History size={18} />Session history</button>{profile?.role === 'admin' && <button className="nav-item" onClick={() => { stop(); transitionState(() => setAdminView(true)) }}><ShieldCheck size={18} />Meno Control</button>}<button className="nav-item" onClick={() => transitionState(() => setSettings(true))}><SlidersHorizontal size={18} />Settings</button></nav><div className="sidebar-bottom"><button className="nav-item" onClick={openGuide}><CircleHelp size={18} />Help & setup<ArrowUpRight size={13} /></button><div className="profile"><div className="avatar">M</div><div><strong>{profile?.email.split('@')[0] || 'Meno workspace'}</strong><small>{profile ? 'Studio account' : 'Guest session'}</small></div><button aria-label="Open account settings" onClick={() => transitionState(() => setAccount(true))}><MoreHorizontal size={18} /></button></div></div></aside>}
    <div className="main-shell"><header className="topbar">{simpleDesktop ? <><div className="desktop-simple-brand"><Logo size={24} /><strong>MenoSwap Studio</strong></div><div className="top-right"><span className={'connection-pill ' + (internetOnline ? 'is-online' : 'is-offline')}><span />{internetOnline ? 'Online' : 'Offline'}</span><span className={'connection-pill ' + (apiStatus === 'error' ? 'is-offline' : apiStatus === 'connected' || apiStatus === 'ready' ? 'is-online' : '')}><span />{providerLabel}</span><button className="desktop-settings-button" type="button" onClick={() => transitionState(() => setSettings(true))}><Settings2 size={15} />Settings</button></div></> : <><div><span className="mobile-brand"><Logo size={22} /><strong>Meno</strong></span><span className="crumb">Workspace</span><ChevronRight size={13} /><span>Camera studio</span></div><div className="top-right"><CommandButton className="studio-command-trigger" aria-label="Commands" shortcut="mod+k"
      global={!dialogOpen} onClick={() => transitionState(() => setCommands(true))}>Commands</CommandButton><button className="balance-chip" onClick={() => transitionState(() => setCredits(true))}><Zap size={13} />{profile ? (profile.role === 'admin' ? '∞ credits · Admin' : profile.balance.available.toLocaleString() + ' credits') : 'Get credits'}<span>+</span></button><button className="private-label" onClick={() => transitionState(() => setAccount(true))}><ShieldCheck size={14} />{profile ? 'My account' : 'Sign in'}</button><span className="version">BETA 0.1</span></div></>}</header>
      <main id="studio-main" tabIndex={-1}><a className="skip-link" href="#studio-main">Skip to studio</a><div className="page-heading"><div><div className="eyebrow">{simpleDesktop ? 'DECART REALTIME VIDEO' : 'YOUR CAMERA, REIMAGINED'}</div><h1>{simpleDesktop ? 'MenoSwap 1.0' : <>Camera studio<span>.</span></>}</h1><p>{simpleDesktop ? 'Choose a camera, add a reference, and start your session.' : 'Choose an edit, then start your camera.'}</p></div>{!simpleDesktop && <button className="button secondary setup" onClick={openGuide}><Monitor size={15} />Set up virtual camera<ArrowUpRight size={14} /></button>}</div>
        <div className="studio-choice-row"><span className={'capability-live ' + (active ? 'is-live' : 'is-ready')}><span />{active ? 'LIVE' : simpleDesktop ? apiKeySaved === false ? 'ADD DECART KEY' : 'READY' : 'READY'}</span>{simpleDesktop ? <span className="simple-model-label">MenoSwap 1.0 · Decart</span> : <label htmlFor="edit-type">Edit type<select id="edit-type" value={capability} disabled={!Object.keys(templates).length || running} onChange={event => { const next = templates[event.target.value]; setCapability(event.target.value); if (next) { setPrompt(next.prompt); setEnhance(next.enhance); } }}>{Object.entries(templates).map(([id, template]) => <option key={id} value={id}>{template.label}</option>)}</select></label>}</div><div className="studio-layout"><section className="preview-column"><div className="preview-card"><div className="preview-toolbar"><div className="source-tag"><span className={'status-dot ' + (active ? 'on' : '')} />{active ? 'MENO LIVE' : 'READY TO START'}</div><div className="preview-tools"><span>MenoSwap 1.0</span><button type="button" aria-pressed={showInput} aria-label={showInput ? 'Hide input video' : 'Show input video'} title={showInput ? 'Hide input video' : 'Show input video'} onClick={() => setShowInput(value => !value)}>{showInput ? <Eye size={15} /> : <EyeOff size={15} />}</button>{!simpleDesktop && <button type="button" onClick={() => transitionState(() => setSettings(true))} aria-label="Open studio settings"><Settings2 size={15} /></button>}</div></div>
          <div className={'preview-scene' + (active ? ' streaming' : '')}><div className="scene-grid" /><div className="scene-glow" />{simpleDesktop && !active && <video ref={sceneBackdrop} className="scene-ambient-video" muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1}><source src="/media/character-swap-concept.mp4" type="video/mp4" /></video>}
            <video ref={output} autoPlay playsInline muted aria-label="MenoSwap output video" className={'output-video ' + (mirror ? 'mirrored' : '')} style={{ display: active ? 'block' : 'none' }} />
            <audio ref={audioOutput} autoPlay muted={!audioMonitor} />
            {!active && <div className="output-empty-state"><span><WandSparkles size={22} /></span><strong>Your MenoSwap output appears here</strong><small>Start the camera when you’re ready.</small>{simpleDesktop && <small className="sample-disclaimer">Illustrative concept video · not your live camera</small>}</div>}
            <div className={'input-source-card' + (active ? ' is-live' : '') + (!showInput ? ' is-hidden' : '')} aria-hidden={!showInput}><div className="input-source-heading"><span>INPUT</span><small>{active ? 'Camera source' : 'Camera off'}</small></div><video ref={local} autoPlay playsInline muted aria-label="Camera input video" className={'input-video ' + (mirror ? 'mirrored' : '')} style={{ display: active ? 'block' : 'none' }} />{!active && <div className="input-source-empty"><Camera size={18} /><span>Source preview</span></div>}</div>
            <div className="scene-top"><span className="scene-label"><WandSparkles size={13} /><DynamicText text={bypass ? 'Original camera' : templates[capability]?.label ?? 'MenoSwap output'} className="scene-look-text" /></span><span className="resolution">OUTPUT</span></div><div className="scene-bottom"><div className="scene-brand"><Logo size={25} /><span>Meno</span></div></div>
            {state === 'connecting' && <div className="connecting-overlay"><span>Opening your studio…</span><Suspense fallback={<Loader2 className="spin" size={25} />}>
              <AILoading className="meno-startup" steps={['Open camera', 'Check camera input', 'Connect to MenoSwap'].map((label, index) => ({
                  id: label, label,
                  status: index < startupStep ? 'done' : index === startupStep ? 'running' : 'pending'
                }))} />
            </Suspense><button onClick={stop}>Cancel</button></div>}
          </div><div className="preview-footer"><div className="capture-devices"><label><Camera size={16} /><select aria-label="Camera input" value={camera} disabled={running} onChange={e => setCamera(e.target.value)}><option value="" disabled={cameras !== null && cameras.length === 0}>{cameras === null ? 'Detecting cameras…' : cameras.length === 0 ? 'No camera detected' : 'Default camera'}</option>{cameras?.map((c, i) => <option key={c.deviceId || i} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}</select></label><label className="microphone-select"><Volume2 size={16} /><select aria-label="Microphone input" value={microphone} disabled={running} onChange={e => setMicrophone(e.target.value)}><option value="">Default microphone</option>{microphones?.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select></label><button className="camera-refresh" aria-label="Refresh cameras and microphones" title="Refresh cameras and microphones" onClick={() => void refreshCameras()}><RefreshCw size={13} /></button></div><div className="preview-actions">{microphoneActive && <button type="button" aria-pressed={audioMonitor} onClick={() => setAudioMonitor(value => !value)} title={audioMonitor ? 'Mute synchronized microphone audio' : 'Play synchronized microphone audio'}>{audioMonitor ? <Volume2 size={15} /> : <VolumeX size={15} />}{audioMonitor ? 'Audio on' : 'Audio off'}</button>}<button aria-pressed={mirror} onClick={() => setMirror(v => !v)} className={mirror ? 'active-control' : ''}><Eye size={15} />Mirror</button></div></div></div>
          {simpleDesktop && <CallAppsStrip driver={driver} onOpenSetup={openGuide} />}
          <div className="transport"><div className="transport-info"><span className={'status-dot ' + (active ? 'on' : '')} /><div><strong>{active ? 'Your studio is live' : 'Ready when you are'}</strong><span>{active ? 'WebRTC connection · MenoSwap 1.0' : 'Your camera stays off until you start'}</span></div></div><button className={'button start ' + (running ? 'stop' : '')} onClick={running ? stop : start}>{running ? <Square size={14} /> : <Play size={15} fill="currentColor" />}{running ? 'Stop session' : 'Start camera'}</button></div>
          {active && <div className="metrics"><div><span><Zap size={13} />End-to-end latency</span><strong>{quality.latency === null ? '—' : Math.round(quality.latency) + ' ms'}<small>{quality.latency === null ? 'Awaiting live measurement' : 'SDK glass-to-glass'}</small></strong></div><div><span><AudioLines size={13} />Output frame rate</span><strong>{quality.fps === null ? '—' : Math.round(quality.fps) + ' fps'}<small>{quality.fps === null ? 'Awaiting live measurement' : quality.quality}</small></strong></div><div><span><Clock3 size={13} />Session time</span><strong>{time(seconds)}<small>Cloud session</small></strong></div></div>}
          {error && <div role="alert" className="message error"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}{notice && <Suspense fallback={<div className="message" role="status">{notice}</div>}><StatusIsland className="studio-notice" tasks={noticeTasks} dismissAfter={12000} onDismiss={dismissNotice} /></Suspense>}
          
        </section><aside className="effects-panel"><ViewTransition update="studio-content-update" default="none"><div className="panel-heading"><div><Sparkles size={17} /><h2>{templates[capability]?.label ?? 'MenoSwap edit'}</h2></div><span>MENOSWAP 1.0</span></div><p className="panel-subtitle">Shape the output with a prompt.</p></ViewTransition>{capability === 'swap' && <ReferencePanel file={image} onFile={setImage} consent={consent} onConsent={setConsent} simple={simpleDesktop} />}
            <div className="prompt-heading"><label htmlFor="prompt">Give it a little direction</label><span>OPTIONAL</span></div><div className="prompt-box"><textarea id="prompt" maxLength={650} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Add a little direction…" /><div><label className="upload-label" title="Add reference image"><ImagePlus size={16} /><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) { setError('Reference image must be under 5 MB.'); return; } setConsent(false); setImage(f) }} />{image ? <span>{image.name.slice(0, 16)}</span> : <span>Reference image</span>}</label>{image && <button type="button" aria-label="Remove reference image" onClick={() => setImage(undefined)}><X size={13} /></button>}</div></div><Suspense fallback={<button className="button apply studio-apply" disabled><WandSparkles size={15} />Apply look</button>}><ParticleButton className="button apply studio-apply" onClick={apply} icon={<WandSparkles size={15} />}
              pendingLabel="Applying look…" successLabel="Look ready" errorLabel="Try again">Apply look</ParticleButton></Suspense><div className="prompt-refinement"><label><input type="checkbox" checked={enhance} onChange={e => setEnhance(e.target.checked)} />Refine my prompt for the scene</label><span>{prompt.length}/650</span></div>{simpleDesktop && <div className="performance-row desktop-fast-mode"><div><Zap size={16} /><div><strong>Fast mode</strong><small>Lower latency · 2× Decart rate</small></div></div><button role="switch" aria-checked={fast} aria-label="Fast mode" disabled={running} className={'switch ' + (fast ? 'enabled' : '')} onClick={() => setFast(v => !v)}><span /></button></div>}{!simpleDesktop && <><div className="panel-divider" /><div className="performance-row"><div><Zap size={16} /><div><strong>Fast mode</strong><small>Lower latency · 2× standard rate</small></div></div><button role="switch" aria-checked={fast} aria-label="Fast mode" disabled={running} className={'switch ' + (fast ? 'enabled' : '')} onClick={() => setFast(v => !v)}><span /></button></div><div className="credit-note"><ShieldCheck size={15} /><p>{profile?.role === 'admin' ? <>Admin account active.<br /><strong>Unlimited cloud access · no credits deducted.</strong></> : <>Cloud processing is active while live.<br /><strong>120 credits/min standard.</strong></>}</p></div></>}</aside></div>
        {!simpleDesktop && <footer><span><CompanyMark size={26} />A little more possibility. <b>By Meno Corp.</b></span><CommandButton className="studio-effect-shortcut" shortcut="alt+m" global={!desktop && !dialogOpen}
          onClick={toggleBypass}>{bypass ? 'Enable effect' : 'Toggle effect'}</CommandButton></footer>}</main></div>
    {settings && <Suspense fallback={<LoadingPanel />}><StudioSettings close={() => transitionState(() => setSettings(false))} running={running} camera={camera} cameras={cameras} microphones={microphones} onCameraChange={setCamera} microphone={microphone} onMicrophoneChange={setMicrophone} refreshCameras={refreshCameras} mirror={mirror} onMirrorChange={setMirror} fast={fast} onFastChange={setFast} theme={theme} onThemeChange={setTheme} token={token} onTokenChange={setToken} secret={secret} onSecretChange={setSecret} onNotice={setNotice} onError={setError} apiKeySaved={apiKeySaved} onApiKeySaved={saved => { setApiKeySaved(saved); setApiStatus(saved ? 'checking' : 'not-tested'); }} apiStatus={apiStatus} onApiStatusChange={setApiStatus} /></Suspense>}
    {guide && <Suspense fallback={<LoadingPanel />}><StudioSetupGuide close={() => transitionState(() => setGuide(false))} driver={driver} device={device} onDeviceChange={setDevice} virtualActive={virtualActive} onToggleVirtual={() => void enableVirtual()} /></Suspense>}
    {history && <StudioDialog close={() => transitionState(() => setHistory(false))} labelledBy="history-title"><button className="modal-close" aria-label="Close history" onClick={() => transitionState(() => setHistory(false))}><X size={19} /></button><div className="eyebrow">YOUR WORKSPACE</div><h2 id="history-title">Session history</h2>{jobs.length ? jobs.map(j => <div className="job" key={j.id}><strong>{j.effect}</strong><span>{j.started_at} · {j.status}</span></div>) : <div className="empty-state"><History size={32} /><h3>A fresh start.</h3><p>{desktop ? 'No saved sessions yet.' : 'Encrypted session history is available in the desktop shell. Browser previews are not saved.'}</p></div>}<button className="button apply" onClick={() => transitionState(() => setHistory(false))}>Back to studio</button></StudioDialog>}
    {commands && <ViewTransition enter="studio-dialog-enter" exit="studio-dialog-exit" default="none"><Suspense fallback={<LoadingPanel />}><StudioCommands close={() => transitionState(() => setCommands(false))} run={runCommand} /></Suspense></ViewTransition>}
    {onboard && <ViewTransition enter="studio-dialog-enter" exit="studio-dialog-exit" default="none"><Onboarding done={finishOnboarding} /></ViewTransition>}
    <Suspense fallback={<LoadingPanel />}>
      {credits && <CreditsModal close={() => transitionState(() => setCredits(false))} />}
      {account && <AccountModal close={() => transitionState(() => setAccount(false))} />}
    </Suspense>
    <Toaster richColors position="bottom-right" />
  </div></ViewTransition>
}
