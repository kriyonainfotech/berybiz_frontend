import { useId, useLayoutEffect, useRef } from 'react';
import { useLanguage } from '../i18n/index.jsx';

export default function TeamDialog({ title, subtitle, busy, onDismiss, children, className = '' }) {
  const { tr } = useLanguage();
  const ref = useRef(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={['team-dialog', className].filter(Boolean).join(' ')}
    aria-labelledby={titleId} aria-describedby={subtitle ? titleId + '-subtitle' : undefined}
    onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      if (!busy) onDismiss();
    }}>
    <header className="dialog-heading">
      <div>
        <h2 id={titleId}>{title}</h2>
        {subtitle && <p id={titleId + '-subtitle'} className="muted">{subtitle}</p>}
      </div>
      <button type="button" aria-label={tr('Close dialog')} disabled={busy} onClick={onDismiss}>&times;</button>
    </header>
    {children}
  </dialog>;
}
