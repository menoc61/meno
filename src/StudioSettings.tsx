import { useState } from 'react';
import { Camera, Check, KeyRound, Mic, Monitor, RefreshCw, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import StudioDialog from './StudioDialog';
import StudioAppearance, { type Theme } from './StudioAppearance';
import { command, desktop } from './realtime';

type CameraDevice = { deviceId: string; label: string };
type Props = {
  close: () => void;
  camera: string;
  cameras: CameraDevice[] | null;
  onCameraChange: (deviceId: string) => void;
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
  const [microphoneStatus, setMicrophoneStatus] = useState('');
  const [checkingMicrophone, setCheckingMicrophone] = useState(false);

  async function checkMicrophone() {
    setCheckingMicrophone(true);
    setMicrophoneStatus('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access is unavailable in this app context.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach(track => track.stop());
      setMicrophoneStatus('Permission granted. The test stream was stopped; Meno does not record or send audio.');
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setMicrophoneStatus(name === 'NotAllowedError' || name === 'PermissionDeniedError'
        ? 'Microphone permission was denied. Allow it in your operating system or browser settings, then try again.'
        : error instanceof Error ? error.message : 'Could not access a microphone.');
    } finally {
      setCheckingMicrophone(false);
    }
  }

  async function saveKey() {
    if (!props.secret.trim()) {
      props.onError('Enter a development API key before saving it.');
      return;
    }
    try {
      await command('save_api_token', { token: props.secret });
      props.onSecretChange('');
      props.onNotice('API key saved to your OS keychain.');
      props.onError('');
    } catch {
      props.onError('Could not access the OS keychain.');
    }
  }

  async function removeKey() {
    try {
      await command('delete_api_token');
      props.onNotice('API key removed from the OS keychain.');
      props.onError('');
    } catch {
      props.onError('Could not remove the saved key.');
    }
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
          <span className="settings-camera-control"><select id="settings-camera" value={props.camera} onChange={event => props.onCameraChange(event.target.value)}>
            <option value="">{props.cameras === null ? 'Detecting cameras…' : props.cameras.length === 0 ? 'No camera detected' : 'Default camera'}</option>
            {props.cameras?.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
          </select><button type="button" className="camera-refresh" aria-label="Refresh camera list" title="Refresh camera list" onClick={() => void props.refreshCameras()}><RefreshCw size={14} /></button></span>
        </div>
        <SettingSwitch label="Mirror preview" description="Flip your self-view; this does not change the camera source." checked={props.mirror} onChange={props.onMirrorChange} />
      </section>

      <section className="settings-section" aria-labelledby="settings-mic-title">
        <div className="settings-section-heading"><Mic size={17} /><div><h3 id="settings-mic-title">Microphone</h3><p>Meno video sessions do not capture or send audio.</p></div></div>
        <div className="settings-mic-row"><span><strong>Audio status</strong><small>Off in Meno · choose your microphone inside OBS or your call app.</small></span><button type="button" className="button secondary" disabled={checkingMicrophone} onClick={() => void checkMicrophone()}>{checkingMicrophone ? 'Checking…' : 'Check microphone permission'}</button></div>
        {microphoneStatus && <p className="settings-inline-status" role="status">{microphoneStatus}</p>}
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
        <div className="settings-section-heading"><ShieldCheck size={17} /><div><h3 id="settings-privacy-title">Privacy & service status</h3><p>SDK telemetry is disabled. No video recordings are stored.</p></div></div>
        <div className="settings-status-grid"><span><small>Telemetry</small><strong>Disabled</strong></span><span><small>Video recording</small><strong>Off</strong></span><span><small>Live balance</small><strong>Unavailable without billing</strong></span></div>
      </section>
    </div>

    <footer className="settings-footer"><span><Check size={14} />Changes apply as you make them.</span><button type="button" className="button apply" onClick={props.close}>Done<Check size={15} /></button></footer>
  </StudioDialog>;
}
