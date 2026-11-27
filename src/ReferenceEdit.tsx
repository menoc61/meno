import { useRef, useState } from 'react';
import StudioDialog from './StudioDialog';
import PhotoStraighten from './components/kokonutui/photo-straighten';
import SlideToConfirm from './components/kokonutui/slide-to-confirm';
import HoldButton from './components/kokonutui/hold-button';

export async function straightenReference(file: File, degrees: number) {
  const bitmap = await createImageBitmap(file);
  try {
    const limit = Math.min(1, Math.max(1600 / Math.max(bitmap.width, bitmap.height),
      128 / Math.min(bitmap.width, bitmap.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * limit);
    canvas.height = Math.round(bitmap.height * limit);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The photo editor is unavailable on this device.');
    const radians = degrees * Math.PI / 180;
    const ratio = Math.max(canvas.width / canvas.height, canvas.height / canvas.width);
    const scale = Math.cos(radians) + ratio * Math.abs(Math.sin(radians));
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(radians);
    ctx.scale(scale, scale);
    ctx.drawImage(bitmap, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not save the adjusted photo.')), 'image/jpeg', 0.92);
    });
    const name = file.name.replace(/(?:-straightened)?\.[^.]+$/, '');
    return new File([blob], `${name}-straightened.jpg`, { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

type Props = {
  file: File;
  src: string;
  ratio: number;
  close: () => void;
  save: (file: File) => void;
  remove: () => void;
};

export default function ReferenceEdit({ file, src, ratio, close, save, remove }: Props) {
  const [angle, setAngle] = useState(0);
  const [saving, setSaving] = useState(false);
  const applying = useRef(false);
  const [error, setError] = useState('');
  async function apply() {
    if (applying.current || Math.abs(angle) < 0.05) return;
    applying.current = true;
    setSaving(true);
    setError('');
    try {
      save(await straightenReference(file, angle));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the photo.');
      throw cause;
    } finally {
      applying.current = false;
      setSaving(false);
    }
  }

  return <StudioDialog close={close} busy={saving} labelledBy="straighten-title" className="reference-editor">
    <h2 id="straighten-title">Straighten reference photo</h2>
    <p>Drag the ruler or use its arrow keys. Applying the crop keeps the adjusted photo in this tab.</p>
    <PhotoStraighten src={src} alt="Reference photo crop preview" aspectRatio={ratio}
      showAuto={false} onAngleChange={setAngle} className="meno-straighten"/>
    <div className="reference-editor-confirm">
      <SlideToConfirm label="Slide to apply crop" confirmingLabel="Applying crop"
        doneLabel="Crop applied" disabled={saving || Math.abs(angle) < 0.05} onConfirm={apply}/>
      <button type="button" className="button secondary" disabled={saving || Math.abs(angle) < 0.05}
        onClick={() => void apply().catch(() => {})}>Apply crop</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="reference-editor-actions">
      <button type="button" className="button secondary" onClick={close} disabled={saving}>Cancel</button>
      <HoldButton type="button" variant="red" disabled={saving} holdDuration={750} onHoldComplete={remove}>Hold to remove photo</HoldButton>
    </div>
  </StudioDialog>;
}
