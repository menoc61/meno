import { siDiscord, siGooglemeet, siTelegram, siWhatsapp, siZoom, type SimpleIcon } from 'simple-icons';

type DriverStatus = { available: boolean; platform: string; guidance: string } | null;
type Props = { driver: DriverStatus; onOpenSetup: () => void };

const callApps: { name: string; icon: SimpleIcon }[] = [
  { name: 'WhatsApp', icon: siWhatsapp },
  { name: 'Telegram', icon: siTelegram },
  { name: 'Zoom', icon: siZoom },
  { name: 'Google Meet', icon: siGooglemeet },
  { name: 'Discord', icon: siDiscord },
];

export default function CallAppsStrip({ driver, onOpenSetup }: Props) {
  const directCameraReady = driver?.available === true;
  const message = directCameraReady
    ? 'Meno Camera is available. Choose it in your call app’s camera settings.'
    : driver?.platform === 'Windows'
      ? 'Meno Camera is not installed in this build. Use OBS Virtual Camera to bring this preview into calls.'
      : 'Use OBS Virtual Camera as a bridge, then choose it in your call app’s camera settings.';

  return <section className="call-apps-strip" aria-labelledby="call-apps-title">
    <div className="call-apps-heading">
      <div><span className="eyebrow">VIDEO CALL APPS</span><h2 id="call-apps-title">Take Meno into a call</h2></div>
      <button type="button" className="text-button" onClick={onOpenSetup}>Camera setup</button>
    </div>
    <ul className="call-apps-list" aria-label="Example video call apps">
      {callApps.map(({ name, icon }) => <li key={name}>
        <span className="call-app-icon" aria-hidden="true" style={{ color: `#${icon.hex}` }}><svg viewBox="0 0 24 24" focusable="false"><path fill="currentColor" d={icon.path} /></svg></span>
        <span>{name}</span>
      </li>)}
    </ul>
    <p className="call-apps-status" role="status"><span className={directCameraReady ? 'status-dot on' : 'status-dot'} />{message}</p>
    <p className="call-apps-disclaimer">App names are examples. Each service is independent; its trademarks belong to its owner.</p>
  </section>;
}
