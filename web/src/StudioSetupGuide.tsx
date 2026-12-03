import { useState } from 'react';
import { ArrowUpRight, Check, Download, Monitor, Video, X } from 'lucide-react';
import StudioDialog from './StudioDialog';
import { desktop } from './realtime';
import { openExternalUrl } from './open-external';

type DriverStatus = { available: boolean; platform: string; guidance: string } | null;
type Props = {
  close: () => void;
  driver: DriverStatus;
  device: string;
  onDeviceChange: (device: string) => void;
  virtualActive: boolean;
  onToggleVirtual: () => void;
};

export default function StudioSetupGuide(props: Props) {
  const [linkError, setLinkError] = useState('');

  async function openGuideLink(url: string) {
    try {
      await openExternalUrl(url);
      setLinkError('');
    } catch {
      setLinkError('Could not open the download page. Copy the link into your browser.');
    }
  }

  const isWindows = props.driver?.platform === 'Windows';
  const isMac = props.driver?.platform === 'macOS';
  const isLinux = props.driver?.platform === 'Linux';

  const guidance = isWindows
    ? 'Meno does not register its own Windows camera device yet. For WhatsApp/Telegram calls, use OBS Virtual Camera or DroidCam Video as the bridge: capture Meno in OBS, start the virtual camera, then select that camera in your call app.'
    : isMac
      ? 'Meno does not register its own macOS camera device yet. Use OBS Virtual Camera as the bridge and select it in your call app.'
      : props.driver?.guidance || (desktop ? 'Virtual camera support could not be checked. Restart the app and try again.' : 'The browser preview uses your selected webcam directly. Virtual camera output requires a desktop app.');

  return <StudioDialog close={props.close} labelledBy="guide-title" className="studio-setup-dialog">
    <button className="modal-close" aria-label="Close setup" onClick={props.close}><X size={19} /></button>
    <div className="eyebrow">TAKE MENO TO YOUR NEXT CALL</div>
    <h2 id="guide-title">Use Meno in WhatsApp &amp; Telegram calls</h2>
    <div className="setup-warning"><Monitor size={22} /><div><strong>{props.driver ? `${props.driver.platform} camera status` : desktop ? 'Checking virtual camera support…' : 'Virtual camera setup'}</strong><p>{guidance}</p></div></div>

    {isLinux && <ol className="steps"><li><strong>Start a Meno session</strong><p>Allow camera access when the operating system asks. The webcam preview works separately from virtual camera output.</p></li><li><strong>Enable the experimental Linux output</strong><p>With v4l2loopback configured, enable Meno Virtual Camera below, then choose it in Zoom, Meet, Teams, Discord, OBS, or a supported call app.</p></li></ol>}

    <div className="obs-guide">
      <div className="obs-guide-intro"><h3>Use OBS as the virtual camera bridge</h3><p>{isLinux ? 'If the experimental Linux output is unavailable, OBS can publish a captured Meno window as a camera source.' : 'Meno’s native Windows and macOS camera drivers are not included yet. OBS Virtual Camera publishes the Meno preview as a camera source for your call app.'}</p></div>
      <ol className="obs-steps">
        <li><strong>Install OBS Studio</strong><p>Use the official installer. OBS includes its own Virtual Camera feature.</p><button type="button" className="button secondary" onClick={() => void openGuideLink('https://obsproject.com/download')}><Download size={14} />Download OBS Studio<ArrowUpRight size={13} /></button></li>
        <li><strong>Capture the Meno window</strong><p>{isMac ? <>In OBS, add a <b>macOS Screen Capture</b> source and choose the Meno window. Allow Screen Recording for OBS in macOS if asked, then restart OBS. Start Meno’s camera first.</> : <>In OBS, add a <b>Window Capture</b> source, select Meno, and fit or crop the preview to your scene. Start Meno’s camera first.</>}</p>{isMac && <button type="button" className="text-button" onClick={() => void openGuideLink('https://obsproject.com/kb/macos-permissions-guide')}>OBS macOS permissions guide<ArrowUpRight size={13} /></button>}</li>
        <li><strong>Start the OBS Virtual Camera</strong><p>Click <b>Start Virtual Camera</b> in OBS. In WhatsApp Desktop or Telegram Desktop, open video settings and select <b>OBS Virtual Camera</b>, then start or join the call in that app. On macOS, approve the OBS camera extension if prompted.</p><button type="button" className="text-button" onClick={() => void openGuideLink('https://obsproject.com/kb/virtual-camera-troubleshooting')}>OBS Virtual Camera setup and troubleshooting<ArrowUpRight size={13} /></button></li>
      </ol>
      <div className="droidcam-note"><strong>Using your phone as the camera source?</strong><p>The DroidCam OBS plugin adds phone video as an OBS source. OBS Virtual Camera then publishes the finished scene to your call app.</p><button type="button" className="text-button" onClick={() => void openGuideLink('https://droidcam.app/obs/')}>Get the official DroidCam OBS plugin<ArrowUpRight size={13} /></button></div>
      {isWindows && <div className="droidcam-note"><strong>WhatsApp Desktop cannot see OBS Virtual Camera?</strong><p>DroidCam Virtual Output is a separate Windows option designed for wider app compatibility, including WhatsApp Desktop. It is different from the DroidCam OBS phone-source plugin above: install both Windows components from the developer's latest release.</p><ol className="steps droidcam-install-steps"><li><strong>Install DroidCam Virtual Camera Drivers</strong><p>This registers the <b>DroidCam Video</b> camera that WhatsApp can select.</p></li><li><strong>Install DroidCam OBS Virtual Output</strong><p>Then reopen OBS Studio (version 29 or later) and enable <b>Tools → DroidCam Virtual Output</b>.</p></li><li><strong>Select the camera in WhatsApp</strong><p>Open WhatsApp video settings, choose <b>DroidCam Video</b>, and check the preview. If the device is missing, restart OBS and WhatsApp; Windows may need a restart after driver installation.</p></li></ol><p>Both installers are digitally signed, but installing the camera driver requires administrator approval. The vendor notes that driver faults can affect Windows stability.</p><button type="button" className="text-button" onClick={() => void openGuideLink('https://github.com/dev47apps/droidcam-obs-virtual-output/releases/latest')}>Download Windows camera driver and OBS output plugin<ArrowUpRight size={13} /></button><button type="button" className="text-button" onClick={() => void openGuideLink('https://obsproject.com/forum/resources/droidcam-virtual-output.1580/')}>Review developer notes and compatibility<ArrowUpRight size={13} /></button></div>}
      <p className="obs-audio-note"><b>Microphone:</b> choose and allow it in WhatsApp or Telegram. OBS Virtual Camera sends video; Meno does not capture or send session audio.</p>
    </div>

    {isLinux && desktop && <><label className="field" htmlFor="linux-output-device">Linux output device<input id="linux-output-device" value={props.device} onChange={event => props.onDeviceChange(event.target.value)} placeholder="/dev/video10" /></label><button className="button apply" disabled={!props.driver?.available} onClick={props.onToggleVirtual}>{props.virtualActive ? 'Stop virtual output' : props.driver?.available ? 'Enable Linux virtual output' : 'Linux camera module unavailable'}<Video size={15} /></button></>}
    {isWindows && desktop && props.driver?.available && <button className="button apply" onClick={props.onToggleVirtual}>{props.virtualActive ? 'Stop Meno Camera' : 'Enable Meno Camera'}<Video size={15} /></button>}
    {linkError && <p className="settings-inline-status" role="status">{linkError}</p>}
    <button className="button apply" onClick={props.close}>Got it<Check size={15} /></button>
  </StudioDialog>;
}
