import { useId, useState } from 'react';
import './PasswordInput.css';

export function generatePassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
}

export default function PasswordInput({ id, label = 'Password', disabled, ...props }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  return <span className="password-input">
    <input {...props} id={inputId} aria-label={label} type={visible ? 'text' : 'password'} disabled={disabled} />
    <button type="button" aria-controls={inputId} disabled={disabled}
      aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
      title={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
      onClick={() => setVisible((current) => !current)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
        <circle cx="12" cy="12" r="2.5" />
        {visible && <path d="m3 3 18 18" />}
      </svg>
    </button>
  </span>;
}
