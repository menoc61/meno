import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ImagePlus, Info, RotateCw, Upload } from 'lucide-react';
import FuseButton from './components/reactbits/FuseButton';

const ReferenceEdit = lazy(() => import('./ReferenceEdit'));

type Props = {
  file: File | undefined;
  onFile: (file: File | undefined) => void;
  consent: boolean;
  onConsent: (value: boolean) => void;
  simple?: boolean;
};

export default function ReferencePanel({ file, onFile, consent, onConsent, simple = false }: Props) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [resolution, setResolution] = useState('');
  const [ratio, setRatio] = useState(1);
  const [editing, setEditing] = useState(false);
  const [undoPhoto, setUndoPhoto] = useState<{ file: File; consent: boolean } | null>(null);
  const [drag, setDrag] = useState(false);
  const selection = useRef(0);

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function select(candidate?: File, edited = false) {
    if (!candidate) return;
    const revision = ++selection.current;
    setError('');
    setStatus('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(candidate.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      return;
    }
    if (candidate.size > 5 * 1024 * 1024) {
      setError('Use a photo under 5 MB for a faster start.');
      return;
    }

    try {
      const bitmap = await createImageBitmap(candidate);
      const { width, height } = bitmap;
      bitmap.close();
      if (revision !== selection.current) return;
      if (width > 8192 || height > 8192 || width < 128 || height < 128) {
        setError('Choose a portrait between 128 and 8192 pixels on each side.');
        return;
      }
      setResolution(`${width} × ${height}`);
      setRatio(width / height);
      if (width < 512 || height < 512) {
        setError('A portrait of at least 512 × 512 pixels will usually keep more facial detail.');
      }
      setUndoPhoto(null);
      onConsent(false);
      onFile(candidate);
      if (edited) setStatus('Straightened photo saved in this tab.');
    } catch {
      if (revision === selection.current) setError('This photo could not be read. Try another JPG, PNG or WebP.');
    }
  }

  function clearPhoto() {
    selection.current++;
    setEditing(false);
    onFile(undefined);
    onConsent(false);
    setError('');
  }

  function remove() {
    setUndoPhoto(null);
    clearPhoto();
    setStatus('');
  }

  function commitRemoval() {
    if (!file) return;
    setUndoPhoto({ file, consent });
    clearPhoto();
    setStatus('');
  }

  function undoRemoval() {
    if (!undoPhoto) return;
    const previous = undoPhoto;
    selection.current++;
    onFile(previous.file);
    onConsent(previous.consent);
    setUndoPhoto(null);
    setStatus('Reference photo restored.');
  }

  return (
    <section className="reference-panel">
      <div className="reference-heading"><span><ImagePlus size={15}/>Your reference person</span>{!simple && <b>STEP 01</b>}</div>
      <div className={`reference-drop${drag ? ' dragging' : ''}${file || undoPhoto ? ' has-reference' : ''}`}
        onDragOver={event => { event.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={event => {
          event.preventDefault();
          setDrag(false);
          void select(event.dataTransfer.files[0]);
        }}>
        {preview ? <>
          <img src={preview} alt="Your reference portrait"/>
          <div>
            <strong>{file?.name}</strong>
            <small>{resolution} · kept in memory</small>
            <label htmlFor="reference-photo">Choose a different photo</label>
          </div>
        </> : undoPhoto ? <div className="reference-removed">
          <strong>Photo removed</strong>
          <small>Your photo remains available until the fuse ends.</small>
          <label htmlFor="reference-photo">Choose another photo</label>
        </div> : <label htmlFor="reference-photo">
          <span><Upload size={19}/></span>
          <strong>Add a reference portrait</strong>
          <small>Drop a photo or browse · JPG, PNG, WebP · max 5 MB</small>
        </label>}
        {!simple && (file || undoPhoto) && <>
          <FuseButton className="reference-remove-fuse" label="Remove photo" undoLabel="Undo removal"
            doneLabel="Photo removed" color="#dce7f7" background="#172942" fuseColor="#75adff"
            size="sm" radius={7} undoWindow={4000} fuse="bottom" commitOn="press" settle="reset"
            disabled={!file} onCommit={commitRemoval} onUndo={undoRemoval}
            onFuseEnd={() => { setUndoPhoto(null); setStatus('Photo removal complete.'); }} />
        </>}
        <input id="reference-photo" aria-label="Upload reference person photo" type="file"
          accept="image/jpeg,image/png,image/webp" onChange={event => {
            const candidate = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            void select(candidate);
          }}/>
      </div>
      {!simple && file && preview && <button className="reference-edit-trigger" type="button" onClick={() => setEditing(true)}>
        <RotateCw size={13}/>Straighten photo
      </button>}
      {editing && file && preview && <Suspense fallback={<p role="status">Opening photo editor…</p>}>
        <ReferenceEdit file={file} src={preview} ratio={ratio} close={() => setEditing(false)}
          save={edited => { setEditing(false); void select(edited, true); }} remove={remove}/>
      </Suspense>}
      <label className="reference-consent">
        <input type="checkbox" checked={consent} disabled={!file}
          onChange={event => onConsent(event.target.checked)}/>
        <span>This is my photo, or I have this person’s permission to use their likeness.</span>
      </label>
      <div className="reference-quality">
        <Info size={12}/><p>One adult face, front-facing, sharp and evenly lit. A natural expression and a 512 px+ portrait give the model a clearer reference.</p>
      </div>
      {status && <p className="reference-status" role="status">{status}</p>}
      {error && <p className="reference-error" role="status">{error}</p>}
    </section>
  );
}
