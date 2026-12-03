import { lazy, Suspense, useState } from 'react';
import { Camera, Check, KeyRound, Monitor, RefreshCw, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import StudioDialog from './StudioDialog';
import StudioAppearance, { type Theme } from './StudioAppearance';
import { command, desktop } from './realtime';

const ThirdPartyNoticesDialog = lazy(() => import('./ThirdPartyNoticesDialog'));

type CameraDevice = { deviceId: string; label: string };
type ApiStatus = 'not-tested' | 'checking' | 'ready' | 'connecting' | 'connected' | 'error';
type Props = {
  close: () => void;
  running: boolean;
  camera: string;
  cameras: CameraDevice[] | null;
  microphones: CameraDevice[] | null;
  onCameraChange: (deviceId: string) => void;
  microphone: string;
  onMicrophoneChange: (deviceId: string) => void;
  refreshCameras: () => Promise<unknown>;
  mirror: boolean;
  onMirrorChange: (mirror: boolean) => void;
  fast: boolean;
  onFastChange: (fast: boolean) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  token: string;
  onTokenChange: (token: string) => void;
  secret: string;
  onSecretChange: (token: string) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
  apiKeySaved: boolean | null;
  onApiKeySaved: (saved: boolean) => void;
  apiStatus: ApiStatus;
  onApiStatusChange: (status: ApiStatus) => void;
};

function SettingSwitch({ label, description, checked, onChange }: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <button type="button" className="settings-switch" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
    <span><strong>{label}</strong><small>{description}</small></span>
    <span className={'settings-switch-track ' + (checked ? 'enabled' : '')} aria-hidden="true"><span /></span>
  </button>;
}

export default function StudioSettings(props: Props) {
  const [showNotices, setShowNotices] = useState(false);
  const [editingApiKey, setEditingApiKey] = useState(false);
  const [apiError, setApiError] = useState('');
  async function testProvider() {
    setApiError('');
    props.onApiStatusChange('checking');
    try {
      await command('create_realtime_token');
      props.onApiStatusChange('ready');
      props.onNotice('Decart API key verified. Meno is ready to start a session.');
      props.onError('');
    } catch (error) {
      props.onApiStatusChange('error');
      const message = error instanceof Error ? error.message : 'Could not connect to Decart. Check the API key and internet connection.';
      setApiError(message);
      props.onError(message);
    }
  }

  async function saveKey() {
    if (!props.secret.trim()) {
      const message = 'Enter your Decart API key before saving it.';
      setApiError(message);
      props.onError(message);
      return;
    }
    try {
      setApiError('');
      await command('save_api_token', { token: props.secret.trim() });
      props.onSecretChange('');
      props.onApiKeySaved(true);
      await testProvider();
      setEditingApiKey(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not access the OS keychain.';
      setApiError(message);
      props.onError(message);
    }
  }

  async function removeKey() {
    try {
      await command('delete_api_token');
      props.onApiKeySaved(false);
      props.onApiStatusChange('not-tested');
      props.onNotice('API key removed from the OS keychain.');
      props.onError('');
      setApiError('');
      setEditingApiKey(false);
    } catch {
      setApiError('Could not remove the saved key.');
      props.onError('Could not remove the saved key.');
    }
  }

  if (desktop && !__MENO_SAAS_ENABLED__) {
    return <StudioDialog close={props.close} labelledBy="settings-title" className="studio-settings-dialog desktop-settings-dialog">
      <button className="modal-close" aria-label="Close settings" onClick={props.close}><X size={19} /></button>
      <header className="settings-header">
        <span className="settings-brand"><img src="/brand/meno-product-mark-colour.svg" alt="Meno" width="34" height="30" /><span>Meno</span></span>
        <div className="eyebrow">DEVICE SETTINGS</div>
        <h2 id="settings-title">{props.apiKeySaved ? 'Decart is connected' : 'Connect your Decart API key'}</h2>
        <p>Meno connects directly to Decart. Your key stays in this device’s OS keychain.</p>
      </header>
      <div className="settings-scroll">
        <section className="settings-section" aria-labelledby="decart-key-title">
          <div className="settings-section-heading"><KeyRound size={17} /><div><h3 id="decart-key-title">Decart API</h3><p>{props.apiKeySaved ? 'Your private key is saved on this device.' : 'Add your key to start MenoSwap.'}</p></div></div>
          {props.apiKeySaved === null ? <p className="settings-api-status" role="status">Checking secure key storage…</p> : props.apiKeySaved && !editingApiKey ? <>
            <div className="settings-key-status" role="status"><span className={'status-dot ' + (props.apiStatus === 'error' ? 'is-error' : props.apiStatus === 'checking' ? 'is-pending' : 'on')} /><span><strong>{props.apiStatus === 'checking' ? 'Checking Decart…' : props.apiStatus === 'error' ? 'Connection needs attention' : props.apiStatus === 'connected' ? 'Decart connected' : props.apiStatus === 'ready' ? 'Decart API ready' : 'Key saved on this device'}</strong><small>Stored in your OS keychain · never shown here</small></span><button type="button" className="button secondary" disabled={props.apiStatus === 'checking'} onClick={() => void testProvider()}><RefreshCw size={14} />Test connection</button></div>
            <div className="settings-key-actions"><button type="button" className="text-button" onClick={() => { setApiError(''); setEditingApiKey(true); }}>Replace API key</button><button type="button" className="text-button danger-text" onClick={() => void removeKey()}>Remove key</button></div>
          </> : <>
            <label className="field" htmlFor="decart-api-key">Decart API key<input id="decart-api-key" type="password" value={props.secret} onChange={event => props.onSecretChange(event.target.value)} placeholder="Paste your Decart API key" autoComplete="off" /></label>
            <div className="settings-key-actions"><button type="button" className="button secondary" disabled={!props.secret.trim()} onClick={() => void saveKey()}>Save and verify</button>{props.apiKeySaved && <button type="button" className="text-button" onClick={() => { props.onSecretChange(''); setApiError(''); setEditingApiKey(false); }}>Cancel</button>}</div>
          </>}
          {apiError && <p className="settings-api-status has-error" role="alert">{apiError}</p>}
        </section>
        <section className="settings-section" aria-labelledby="devices-title">
          <div className="settings-section-heading"><Camera size={17} /><div><h3 id="devices-title">Camera and microphone</h3><p>Choose your devices before starting a session.</p></div></div>
          <div className="field"><label htmlFor="settings-camera">Camera</label><span className="settings-camera-control"><select id="settings-camera" value={props.camera} disabled={props.running} onChange={event => props.onCameraChange(event.target.value)}><option value="">{props.cameras === null ? 'Detecting cameras…' : props.cameras.length === 0 ? 'No camera detected' : 'Default camera'}</option>{props.cameras?.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}</select></span></div>
          <div className="field"><label htmlFor="settings-microphone">Microphone</label><span className="settings-camera-control"><select id="settings-microphone" value={props.microphone} disabled={props.running} onChange={event => props.onMicrophoneChange(event.target.value)}><option value="">{props.microphones === null ? 'Detecting microphones…' : props.microphones.length === 0 ? 'Default microphone' : 'Default microphone'}</option>{props.microphones?.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}</select><button type="button" className="camera-refresh" aria-label="Refresh devices" title="Refresh devices" onClick={() => void props.refreshCameras()}><RefreshCw size={14} /></button></span></div>
        </section>
        <p className="settings-privacy-note"><ShieldCheck size={16} /><span>Nothing starts until you choose Start camera. Live camera and microphone media go to Decart for the session; Meno does not record them.</span></p>
      </div>
      <footer className="settings-footer"><span><Check size={14} />Key storage is protected by your OS.</span><button type="button" className="settings-notices-link" onClick={() => setShowNotices(true)}>Licenses &amp; disclaimer <small>Meno {__MENO_VERSION__}</small></button><button type="button" className="button apply" onClick={props.close}>Done<Check size={15} /></button></footer>
      {showNotices && <Suspense fallback={null}><ThirdPartyNoticesDialog close={() => setShowNotices(false)} /></Suspense>}
    </StudioDialog>;
  }

  return <StudioDialog close={props.close} labelledBy="settings-title" className="studio-settings-dialog">
    <button className="modal-close" aria-label="Close settings" onClick={props.close}><X size={19} /></button>
    <header className="settings-header">
      <span className="settings-brand"><img src="/brand/meno-product-mark-colour.svg" alt="Meno" width="34" height="30" /><span>Meno</span></span>
      <div className="eyebrow">YOUR STUDIO, YOUR RULES</div>
      <h2 id="settings-title">Studio settings</h2>
      <p>Manage your camera, appearance, and connection preferences.</p>
    </header>

    <div className="settings-scroll">
      <section className="settings-section" aria-labelledby="settings-camera-title">
        <div className="settings-section-heading"><Camera size={17} /><div><h3 id="settings-camera-title">Camera & preview</h3><p>Camera access is requested when you start a session.</p></div></div>
          <div className="field"><label htmlFor="settings-camera">Camera input</label>
          <span className="settings-camera-control"><select id="settings-camera" value={props.camera} disabled={props.running} onChange={event => props.onCameraChange(event.target.value)}>
            <option value="">{props.cameras === null ? 'Detecting cameras…' : props.cameras.length === 0 ? 'No camera detected' : 'Default camera'}</option>
            {props.cameras?.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
          </select><button type="button" className="camera-refresh" aria-label="Refresh camera list" title="Refresh camera list" onClick={() => void props.refreshCameras()}><RefreshCw size={14} /></button></span>
        </div>
        <SettingSwitch label="Mirror preview" description="Flip your self-view; this does not change the camera source." checked={props.mirror} onChange={props.onMirrorChange} />
      </section>

      <section className="settings-section" aria-labelledby="settings-appearance-title">
        <div className="settings-section-heading"><Monitor size={17} /><div><h3 id="settings-appearance-title">Appearance</h3><p>Choose how the studio looks on this device.</p></div></div>
        <StudioAppearance value={props.theme} onChange={props.onThemeChange} />
      </section>

      <section className="settings-section" aria-labelledby="settings-performance-title">
        <div className="settings-section-heading"><SlidersHorizontal size={17} /><div><h3 id="settings-performance-title">Processing</h3><p>Fast mode requests the provider’s higher-compute tier.</p></div></div>
        <SettingSwitch label="Fast mode" description="Lower latency · billed at the provider’s 2× standard rate." checked={props.fast} onChange={props.onFastChange} />
      </section>

      <section className="settings-section" aria-labelledby="settings-connection-title">
        <div className="settings-section-heading"><KeyRound size={17} /><div><h3 id="settings-connection-title">Cloud connection</h3><p>Evaluation tokens stay in memory. Never enter a permanent service key here.</p></div></div>
        <label className="field" htmlFor="evaluation-session-token">Evaluation session token<input id="evaluation-session-token" type="password" value={props.token} onChange={event => props.onTokenChange(event.target.value)} placeholder="Short-lived evaluation token" autoComplete="off" /></label>
        {desktop && <><label className="field" htmlFor="development-api-key">Private development API key<input id="development-api-key" type="password" value={props.secret} onChange={event => props.onSecretChange(event.target.value)} placeholder="Saved only to your OS keychain" autoComplete="off" /></label>
          <div className="settings-key-actions"><button type="button" className="button secondary" onClick={() => void saveKey()}>Save in OS keychain</button><button type="button" className="text-button" onClick={() => void removeKey()}>Remove saved key</button></div>
        </>}
      </section>

      <section className="settings-section settings-privacy" aria-labelledby="settings-privacy-title">
        <div className="settings-section-heading"><ShieldCheck size={17} /><div><h3 id="settings-privacy-title">Privacy</h3><p>Video reaches the provider only after you start MenoSwap.</p></div></div>
        <p className="settings-note">Meno does not record video. The live stream is sent directly to the configured video provider for processing.</p>
      </section>
    </div>

    <footer className="settings-footer"><span><Check size={14} />Changes apply as you make them.</span><button type="button" className="settings-notices-link" onClick={() => setShowNotices(true)}>About &amp; licenses <small>Meno {__MENO_VERSION__}</small></button><button type="button" className="button apply" onClick={props.close}>Done<Check size={15} /></button></footer>
    {showNotices && <Suspense fallback={null}><ThirdPartyNoticesDialog close={() => setShowNotices(false)} /></Suspense>}
  </StudioDialog>;
}
