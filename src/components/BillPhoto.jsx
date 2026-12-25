import { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/index.jsx';

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const photoAccept = [...photoTypes, '.jpg', '.jpeg', '.png', '.webp'].join(',');
const maxBytes = 2 * 1024 * 1024;

export default function BillPhoto({ file, onChange, disabled, label = 'Bill photo', compact = false }) {
  const { tr } = useLanguage();
  const video = useRef(null);
  const upload = useRef(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    if (typeof file === 'string') {
      setPreview(file);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!cameraOpen || disabled) return;
    let active = true;
    let stream;
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Unavailable');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (active) video.current.srcObject = stream;
        else stream.getTracks().forEach((track) => track.stop());
      } catch {
        if (active) {
          setError('Camera could not open. Check browser camera permissions or upload a photo.');
          setCameraOpen(false);
        }
      }
    }
    start();
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraOpen, disabled]);

  function openCamera() {
    setError('');
    setReady(false);
    setCameraOpen(true);
  }

  function capture() {
    const frame = video.current;
    if (!frame.videoWidth || !frame.videoHeight) return;
    const ratio = Math.min(1, 1280 / Math.max(frame.videoWidth, frame.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(frame.videoWidth * ratio));
    canvas.height = Math.max(1, Math.round(frame.videoHeight * ratio));
    canvas.getContext('2d').drawImage(frame, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/jpeg', 0.85);
    const payload = encoded.split(',')[1];
    if (!payload || payload.length > Math.floor(maxBytes / 3) * 4) {
      setError('Photo could not be captured. Try again.');
      return;
    }
    const bytes = Uint8Array.from(atob(payload), (character) => character.charCodeAt(0));
    onChange(new File([bytes], 'bill-camera.jpg', { type: 'image/jpeg' }));
    upload.current.value = '';
    setCameraOpen(false);
    setError('');
  }

  return <section className="material-bill" aria-label={tr(label)}>
    <div className="material-bill-heading">
      <strong>{tr(label)}</strong>
      <small>{tr('Optional · JPEG, PNG or WebP · Up to 2 MB')}</small>
    </div>
    <div className="material-bill-tools">
      <input ref={upload} aria-label={tr(label === 'Bill photo' ? 'Upload bill photo' : label)} type="file" accept={photoAccept} disabled={disabled} onChange={(event) => {
        const selected = event.target.files[0];
        if (!selected) return;
        if (selected.size > maxBytes || !photoTypes.includes(selected.type)) {
          event.target.value = '';
          setError('Choose a JPEG, PNG or WebP photo up to 2 MB.');
          return;
        }
        setError('');
        setCameraOpen(false);
        onChange(selected);
      }} />
      {!cameraOpen && (compact
        ? <IconActionButton action="camera" label={tr(file ? 'Retake photo' : 'Take photo')} disabled={disabled} onClick={openCamera} />
        : <button type="button" disabled={disabled} onClick={openCamera}>{tr(file ? 'Retake photo' : 'Take photo')}</button>)}
    </div>
    {cameraOpen && <div className="material-camera">
      <video ref={video} autoPlay playsInline muted onPlaying={() => setReady(true)} aria-label={tr(label === 'Bill photo' ? 'Live bill camera preview' : label)} />
      <div className="actions">
        <button type="button" disabled={disabled} onClick={() => setCameraOpen(false)}>{tr('Close camera')}</button>
        <button type="button" className="primary" disabled={disabled || !ready} onClick={capture}>{tr('Capture photo')}</button>
      </div>
    </div>}
    {!cameraOpen && preview && <div className="material-camera">
      <img src={preview} alt={tr(label === 'Bill photo' ? 'Bill photo preview' : label)} />
      <IconActionButton action="delete" label={tr('Remove photo')} disabled={disabled} onClick={() => {
        upload.current.value = '';
        setError('');
        onChange(null);
      }} />
    </div>}
    {error && <p className="error" role="alert">{tr(error)}</p>}
  </section>;
}
