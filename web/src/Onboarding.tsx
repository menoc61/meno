import { ArrowRight, Camera, Eye, ShieldCheck, X } from 'lucide-react';
import { Wordmark } from './Brand';
import StudioDialog from './StudioDialog';

export default function Onboarding({ done }: { done: () => void }) {
  return <StudioDialog close={done} labelledBy="welcome-title" className="onboarding-welcome">
    <header className="onboarding-welcome-header">
      <Wordmark />
      <button className="modal-close" type="button" aria-label="Close welcome" onClick={done}><X size={19} /></button>
    </header>
    <div className="eyebrow">MENOSWAP 1.0 · YOUR CAMERA STUDIO</div>
    <h1 id="welcome-title">Output first.<br />Input when you need it.</h1>
    <p className="onboarding-welcome-intro">MenoSwap is ready by default. The large canvas is your transformed output; show or hide the small input preview from the canvas toolbar.</p>
    <ul className="onboarding-welcome-points">
      <li><Camera size={17} /><span><strong>Your camera stays off until you start.</strong><small>Starting opens the configured MenoSwap session.</small></span></li>
      <li><Eye size={17} /><span><strong>Keep the output in view.</strong><small>Hide the input preview whenever it distracts.</small></span></li>
      <li><ShieldCheck size={17} /><span><strong>Stop whenever you are done.</strong><small>Stopping ends the camera and cloud session.</small></span></li>
    </ul>
    <button className="button start onboarding-welcome-action" type="button" autoFocus onClick={done}>Continue to studio<ArrowRight size={15} /></button>
    <p className="onboarding-welcome-note">A live session needs camera permission and configured provider access.</p>
  </StudioDialog>;
}
