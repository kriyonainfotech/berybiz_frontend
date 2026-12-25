import { useLanguage } from '../i18n/index.jsx';

function EditIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm9-9 4 4" /></svg>;
}

function DeleteIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" /></svg>;
}

function HistoryIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v5h5M3.8 9a9 9 0 1 1 .1 6M12 7v5l3 2" /></svg>;
}

function ViewIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></svg>;
}

function DoneIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>;
}

function ReportIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm7 0v5h4M9 12h6m-6 4h6" /></svg>;
}

function CameraIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 6h3l2-3h6l2 3h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" />
    <circle cx="12" cy="13" r="4" />
  </svg>;
}

function ResetIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5a5 5 0 0 0-4.6 7L4 17.4V21h3.6l1.6-1.6V17h2.4l1.9-1.9A5 5 0 1 0 14 5Z" /><circle cx="15.5" cy="9" r="1" /></svg>;
}

export function DownloadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" /></svg>;
}

export function IconActionButton({ action, label, type = 'button', primary = false, ...props }) {
  const Icon = { edit: EditIcon, delete: DeleteIcon, history: HistoryIcon, view: ViewIcon, done: DoneIcon,
    report: ReportIcon, reset: ResetIcon, download: DownloadIcon, camera: CameraIcon }[action];
  const className = ['icon-action-button', action === 'delete' && 'danger', action === 'done' && 'done',
    primary && 'primary'].filter(Boolean).join(' ');
  return <button type={type} className={className}
    title={label} aria-label={label} {...props}><Icon /></button>;
}

export default function MaterialActions({ label, viewTitle = 'View', downloadTitle = 'Download', editTitle = 'Edit', deleteTitle = 'Delete', resetTitle = 'Reset password',
  disabled, onView, onDownload, onHistory, onReset, onDone, onEdit, onDelete }) {
  const { tr } = useLanguage();
  const vt = tr(viewTitle);
  const dlt = tr(downloadTitle);
  const et = tr(editTitle);
  const dt = tr(deleteTitle);
  const rt = tr(resetTitle);
  return <div className="material-icon-actions">
    {onView && <IconActionButton action="view" title={vt} label={vt + ' · ' + label} disabled={disabled} onClick={onView} />}
    {onDownload && <IconActionButton action="download" title={dlt} label={dlt + ' · ' + label} disabled={disabled} onClick={onDownload} />}
    {onHistory && <IconActionButton action="history" label={tr('History') + ' · ' + label} disabled={disabled} onClick={onHistory} />}
    {onReset && <IconActionButton action="reset" title={rt} label={rt + ' · ' + label} disabled={disabled} onClick={onReset} />}
    {onDone && <IconActionButton action="done" title={tr('Mark done')} label={tr('Mark done') + ' · ' + label} disabled={disabled} onClick={onDone} />}
    {onEdit && <IconActionButton action="edit" label={et + ' · ' + label} disabled={disabled} onClick={onEdit} />}
    {onDelete && <IconActionButton action="delete" label={dt + ' · ' + label} disabled={disabled} onClick={onDelete} />}
  </div>;
}
