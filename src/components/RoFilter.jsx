import { IconActionButton } from './MaterialActions.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { readView, saveView } from '../viewStorage.js';
import { apiUrl } from '../api.js';
import { formatMaterialDate } from './materialDate.js';
import { translateShiftLabel, useLanguage } from '../i18n/index.jsx';

export const slotsLabel = { reported: 'Reported', upcoming: 'Upcoming', open: 'Open', missed: 'Missed' };
const plantLabel = { idle: 'Available', running: 'Running', stopped: 'Stopped' };
const actionsLabel = { start: 'Start', stop: 'Stop', resume: 'Resume' };
const india = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const time = (value) => india.format(new Date(value));
const localDay = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
const clock = (hour) => {
  const hourOfDay = hour % 24;
  return `${hourOfDay % 12 || 12}:00 ${hourOfDay < 12 ? 'AM' : 'PM'}`;
};
export const slotHours = (slot) => `${clock(slot.start)} – ${clock(slot.end)}`;

export function CameraCapture({ photo, onPhoto, disabled, label = 'Live photo', previewAlt = 'Captured RO reading', openLabel = 'Open camera' }) {
  const { tr } = useLanguage();
  const video = useRef(null);
  const stream = useRef(null);
  const mounted = useRef(false);
  const [opening, setOpening] = useState(false);
  const [camera, setCamera] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function turnOn() {
    setError('');
    setOpening(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera unavailable');
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!mounted.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      setCamera(true);
    } catch {
      if (mounted.current) setError('Camera could not open. Allow camera access in your browser and try again.');
    } finally {
      if (mounted.current) setOpening(false);
    }
  }

  function capture() {
    const source = video.current;
    if (!source.videoWidth) { setError('Wait for the camera preview before capturing.'); return; }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(source.videoWidth, source.videoHeight));
    canvas.width = Math.round(source.videoWidth * scale);
    canvas.height = Math.round(source.videoHeight * scale);
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    onPhoto(canvas.toDataURL('image/jpeg', .78));
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setCamera(false);
    setError('');
  }

  return <section className="ro-camera">
    <h3>{tr(label)}</h3>
    <video ref={video} autoPlay muted playsInline hidden={!camera} aria-label={tr('Live camera preview')} />
    {photo && !camera && <img src={photo} alt={tr(previewAlt)} />}
    {error && <p className="error" role="alert">{tr(error)}</p>}
    <div className="actions">
      {camera ? <button type="button" disabled={disabled} onClick={capture}>{tr('Capture photo')}</button> :
        <button type="button" disabled={disabled || opening} onClick={turnOn}>{opening ? tr('Opening camera...') : photo ? tr('Retake photo') : tr(openLabel)}</button>}
    </div>
  </section>;
}

export function ReportForm({ slot, date, busy, error, onSave, onClose, submitLabel = 'Submit report' }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [form, setForm] = useState({ pressure: '', tds: '', ph: '', mineralDosing: '', remarks: '' });
  const [photo, setPhoto] = useState('');
  const [localError, setLocalError] = useState('');
  const attempt = useRef(null);
  const change = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));
  const outOfRange = (form.tds !== '' && (Number(form.tds) < 50 || Number(form.tds) > 60)) ||
    (form.ph !== '' && (Number(form.ph) < 6.5 || Number(form.ph) > 7.5));

  function submit(event) {
    event.preventDefault();
    if (outOfRange) return;
    if (!photo) { setLocalError('Capture a live camera photo before submitting.'); return; }
    setLocalError('');
    const payload = { date, slot: slot?.id, pressure: Number(form.pressure), tds: Number(form.tds),
      ph: Number(form.ph), mineralDosing: Number(form.mineralDosing), remarks: form.remarks, photo };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, id: crypto.randomUUID() };
    onSave('reports', { ...payload, id: attempt.current.id });
  }

  return <form onSubmit={submit}>
    <div className="dialog-body ro-form">
      {slot && <p className="muted">{tr(slot.label)} · {translateShiftLabel(lang, slotHours(slot))} IST</p>}
      {(localError || error) && <p className="error" role="alert">{localError ? tr(localError) : translateMessage(error)}</p>}
      <fieldset className="ro-fields" disabled={busy}>
        <label>{tr('Pressure (bar)')}<input autoFocus required={!outOfRange} type="number" min="0" max="1000000" step="any" value={form.pressure} onChange={(e) => change('pressure', e.target.value)} /></label>
        <label>{tr('TDS')}<input required type="number" min="0" max="1000000" step="any" value={form.tds} onChange={(e) => change('tds', e.target.value)} />
          <small className="muted">{tr('Required range 50–60')}</small></label>
        <label>{tr('pH')}<input required type="number" min="0" max="1000000" step="any" value={form.ph} onChange={(e) => change('ph', e.target.value)} />
          <small className="muted">{tr('Required range 6.5–7.5 · Ideal 7.0')}</small></label>
        <label>{tr('Mineral dosing')}<input required={!outOfRange} type="number" min="0" max="1000000" step="any" value={form.mineralDosing} onChange={(e) => change('mineralDosing', e.target.value)} /></label>
      </fieldset>
      {outOfRange && <p className="error" role="status">{tr('Reading is out of range. Notify the admin to record the failed reading.')}</p>}
      {!outOfRange && <CameraCapture photo={photo} onPhoto={setPhoto} disabled={busy} />}
      <label>{tr('Remarks (optional)')}<textarea rows={2} maxLength={500} disabled={busy} value={form.remarks} onChange={(e) => change('remarks', e.target.value)} /></label>
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      {!outOfRange && <button className="primary" type="submit" disabled={busy}>{busy ? tr('Saving...') : tr(submitLabel)}</button>}
    </div>
  </form>;
}

function PlantForm({ action, busy, error, onSave, onClose }) {
  const { tr, translateMessage } = useLanguage();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const id = useRef(crypto.randomUUID());
  const reasons = ['Power cut', 'Maintenance', 'Water quality', 'Other'];
  return <form onSubmit={(event) => {
    event.preventDefault();
    onSave('plant', { id: id.current, action, reason: [reason, note.trim()].filter(Boolean).join(' · ') });
  }}>
    <div className="dialog-body ro-form">
      {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      {action === 'stop' ? <>
        <Dropdown label={tr('Stop reason')} options={reasons.map((value) => ({ value, label: tr(value) }))}
          value={reason} onChange={setReason} placeholder={tr('Select a reason')} disabled={busy} />
        {reason === 'Other' && <label>{tr('Describe the reason')}<textarea required maxLength={220} rows={2} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
      </> : <p>{tr(action === 'resume' ? 'Resume the RO plant?' : 'Start the RO plant?')}</p>}
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      <button type="submit" className="primary" disabled={busy || (action === 'stop' && !reason)}>{busy ? tr('Saving...') : tr(actionsLabel[action] + ' plant')}</button>
    </div>
  </form>;
}

export function FilterForm({ task, editing, report, today, busy, error, onSave, onClose, onConfirm }) {
  const { tr, translateMessage } = useLanguage();
  const [remarks, setRemarks] = useState(task.remarks ?? '');
  const [nextDueDate, setNextDueDate] = useState(task.nextDueDate);
  const minDate = editing && task.date >= today
    ? new Date(Date.parse(task.date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) : today;
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (onConfirm) onConfirm(remarks);
    else if (report) onSave('reports/' + encodeURIComponent(task._id) + '/remarks', { remarks }, 'PATCH');
    else if (editing) onSave('filter-check/' + encodeURIComponent(task.id) + '/remarks',
      { remarks, ...(nextDueDate !== task.nextDueDate && { nextDueDate }) }, 'PATCH');
    else onSave('filter-check', { taskId: task.id, remarks });
  }}>
    <div className="dialog-body ro-form">
      {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      {!editing && !report && <p>{tr('Confirm that you checked the white cartridge.')}</p>}
      {editing && task.nextDueDate && <ExpiryCalendar label={tr('Next check date')} value={nextDueDate} min={minDate}
        todayValue={today} required disabled={busy} onChange={setNextDueDate} />}
      <label>{tr('Remarks (optional)')}<textarea autoFocus maxLength={500} rows={3} disabled={busy}
        value={remarks} onChange={(event) => setRemarks(event.target.value)} /></label>
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      <button className="primary" type="submit" disabled={busy}>{busy ? tr('Saving...') : tr(editing || report ? 'Save changes' : 'Confirm check')}</button>
    </div>
  </form>;
}

function ReportDetails({ report }) {
  const { tr } = useLanguage();
  return <div className="dialog-body ro-form">
    <p className="muted">{time(report.recordedAt)} · {report.operator}</p>
    <div className="ro-fields">
      {[['Pressure', report.pressure + ' bar'], ['TDS', report.tds], ['pH', report.ph], ['Mineral dosing', report.mineralDosing]]
        .map(([label, value]) => <div className="production-context" key={label}><span>{tr(label)}</span><strong>{value}</strong></div>)}
    </div>
    {report.remarks && <p>{report.remarks}</p>}
    <img className="ro-report-photo" src={apiUrl('/api/ro-filter/reports/' + encodeURIComponent(report._id) + '/photo')} alt={tr('RO readings captured for this report')} />
  </div>;
}

export default function RoFilter({ api, Dialog, admin, actions, onOpenTasks, embedded = false, useAssignedReports = false }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [date, setDate] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [assignedReport, setAssignedReport] = useState(null);
  const [assignmentError, setAssignmentError] = useState('');
  const tabKey = admin ? 'ro-tab' : 'team-ro-tab';
  const [savedTab, setTab] = useState(() => readView(tabKey, admin ? ['reports', 'timeline', 'checks', 'alerts'] : ['reports', 'timeline', 'checks'], 'reports'));
  const tab = embedded ? 'reports' : savedTab;
  const sequence = useRef(0);
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const refresh = useCallback(async () => {
    const revision = ++sequence.current;
    try {
      const next = await api('ro-filter' + (date ? '?' + new URLSearchParams({ date }) : ''));
      if (revision === sequence.current) { setData(next); setError(''); }
    } catch (failure) {
      if (revision === sequence.current) setError(failure.message);
    }
  }, [api, date]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); sequence.current += 1; };
  }, [refresh]);

  const reportingDay = data?.date;
  const assignmentDay = useAssignedReports && reportingDay === data?.today ? reportingDay : undefined;
  useEffect(() => {
    if (!assignmentDay) return;
    let active = true;
    async function loadAssignment() {
      try {
        const result = await api('tasks?' + new URLSearchParams({ month: assignmentDay.slice(0, 7) }));
        if (!active) return;
        setAssignedReport(result.dailyRoReports ? result.tasks.find((task) => task.kind === 'Daily RO reporting' &&
          task.dueDate === assignmentDay && task.canUpdate && task.status !== 'Done' && task.version) ?? null : null);
        setAssignmentError('');
      } catch (failure) {
        if (active) setAssignmentError(failure.message);
      }
    }
    loadAssignment();
    const timer = setInterval(loadAssignment, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [api, assignmentDay]);

  const reportTask = assignmentDay && assignedReport?.dueDate === assignmentDay ? assignedReport : null;
  const reportTaskPath = reportTask && 'tasks/' + encodeURIComponent(reportTask.id);

  function open(type, item) { setFormError(''); setDialog({ type, item, date: data.date }); }
  const close = () => setDialog(null);
  async function save(path, body, method = 'POST') {
    setBusy(true);
    setFormError('');
    setNotice('');
    try {
      if (path === 'reports' && reportTaskPath && dialog.date === reportTask.dueDate) {
        await api(reportTaskPath + '/ro-reports', method, { ...body, version: reportTask.version });
      } else {
        await api('ro-filter/' + path, method, body);
      }
      close();
      setNotice(method === 'PATCH' ? (path.startsWith('reports/') ? 'Report remarks updated.' : 'Cartridge check updated.') :
        path === 'reports' ? 'RO report submitted.' : path === 'plant' ? 'RO plant log updated.' : 'Cartridge check recorded.');
      await refresh();
    } catch (failure) {
      setFormError(failure.message);
      await refresh();
    } finally { setBusy(false); }
  }

  async function completeReportTask() {
    setBusy(true);
    setAssignmentError('');
    try {
      await api(reportTaskPath + '/progress', 'PATCH', { status: 'Done', version: reportTask.version });
      setAssignedReport(null);
      setNotice('Daily RO task completed.');
    } catch (failure) {
      setAssignmentError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const mode = data?.plant.status;
  const plantAction = { idle: 'start', running: 'stop', stopped: 'resume' }[mode];
  const dailyTimeline = data?.plant.timeline.filter((item) => localDay(item.date) === data.date) ?? [];
  const plantCounts = { start: 0, stop: 0, resume: 0 };
  for (const { action } of dailyTimeline) plantCounts[action] += 1;
  const titles = { report: 'Record RO reading', view: 'RO report', filter: 'Complete cartridge check',
    filterRemarks: 'Edit cartridge check', reportRemarks: 'Edit report remarks', plant: dialog?.item ? actionsLabel[dialog.item] + ' RO plant' : '' };
  return <>
    {!embedded && <PageHeader title={tr(admin ? 'RO Filter Reporting' : 'RO Water Checks')} />}
    {error && <p className="error" role="alert">{translateMessage(error)} <button type="button" onClick={refresh}>{tr('Retry')}</button></p>}
    {notice && <p className="material-notice" role="status">{tr(notice)}</p>}
    {!data && !error && <p role="status">{tr('Loading RO reports...')}</p>}
    {data && <>
      {!embedded && <>
      <div className="production-machines ro-overview">
        <section className="card production-machine ro-summary-card" data-status={mode}>
          <div className="heading production-machine-heading">
            <div className="ro-summary-title"><h2>{tr('RO plant')}</h2>
              <span className={'pill production-status ' + mode}>{tr(plantLabel[mode])}</span></div>
            {canEdit && <button type="button" className={mode === 'running' ? 'danger' : 'primary'}
              disabled={busy} onClick={() => open('plant', plantAction)}>{tr(actionsLabel[plantAction] + ' plant')}</button>}
          </div>
          {data.plant.timeline.length > 0 ? <dl className="ro-summary-details">
            <div><dt>{tr('Last updated')}</dt><dd>{time(data.plant.timeline.at(-1).date)}</dd></div>
            <div><dt>{tr('Operator')}</dt><dd>{data.plant.timeline.at(-1).operator}</dd></div>
          </dl> : <p className="muted">{tr('No plant activity recorded yet.')}</p>}
          {admin && <div className="ro-activity">
            <p>{tr('Plant activity')} <span>{formatMaterialDate(data.date)}</span></p>
            <dl className="ro-summary-details ro-activity-counts">
              <div><dt>{tr('Start')}</dt><dd>{plantCounts.start}</dd></div>
              <div><dt>{tr('Stop')}</dt><dd>{plantCounts.stop}</dd></div>
              <div><dt>{tr('Resume')}</dt><dd>{plantCounts.resume}</dd></div>
            </dl>
          </div>}
        </section>
        <section className="card production-machine ro-summary-card">
          <div className="heading production-machine-heading">
            <div className="ro-summary-title"><h2>{tr('Cartridge check')}</h2>
              {data.filter.task && <span className={'pill production-status ' + (data.filter.task.dueDate < data.today ? 'stopped' : 'paused')}>
                {tr(data.filter.task.dueDate < data.today ? 'Overdue' : 'Due today')}</span>}
            </div>
            {canEdit && (onOpenTasks || data.filter.task || data.filter.lastCheck?.id) && <div className="actions">
              {onOpenTasks && <button type="button" onClick={onOpenTasks}>{tr('Open RO tasks')}</button>}
              {data.filter.task && <button type="button" className="primary" disabled={busy} onClick={() => open('filter', data.filter.task)}>{tr('Record check')}</button>}
              {data.filter.lastCheck?.id && <IconActionButton action="edit" label={tr('Edit cartridge check')} disabled={busy}
                onClick={() => open('filterRemarks', { ...data.filter.lastCheck, nextDueDate: data.filter.managedInTasks ? undefined : data.filter.dueDate })} />}
            </div>}
          </div>
          <p className="muted">{tr('Physical inspection every 7 days.')}</p>
          <dl className="ro-summary-details">
            <div><dt>{tr('Last check')}</dt><dd>{data.filter.lastCheck ? formatMaterialDate(data.filter.lastCheck.date) : tr('Not recorded')}</dd>
              {data.filter.lastCheck && <small className="muted">{data.filter.lastCheck.by}</small>}</div>
            <div><dt>{tr('Next check')}</dt><dd>{data.filter.managedInTasks ? tr('See Tasks') : formatMaterialDate(data.filter.dueDate)}</dd></div>
          </dl>
          {data.filter.lastCheck?.remarks && <p className="ro-filter-remarks"><strong>{tr('Remarks')}</strong> {data.filter.lastCheck.remarks}</p>}
        </section>
      </div>
      <nav className="team-views ro-views" aria-label={tr('RO reporting views')}>
        {[['reports', admin ? 'Daily RO reports' : 'Water readings'], ['timeline', 'Plant timeline'], ['checks', 'Cartridge checks'], ...(admin ? [['alerts', 'Quality alerts']] : [])].map(([id, label]) =>
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); saveView(tabKey, id); }}>
            {tr(label)}{id === 'alerts' && data.alerts.length > 0 ? ' (' + data.alerts.length + ')' : ''}
          </button>)}
      </nav>
      </>}
      <section className="card production-directory ro-directory">
        <header className="material-stock-heading production-directory-heading">
          <h2>{tr({ reports: 'Daily RO water-quality readings', timeline: 'RO plant timeline', checks: 'Cartridge check history', alerts: 'Rejected readings' }[tab])}</h2>
          <ExpiryCalendar label={tr('Reporting date')} value={date || data.today} max={data.today}
            todayValue={data.today} onChange={setDate} />
        </header>
        {tab === 'reports' && !admin && !embedded && <div className="ro-team-reporting">
          {assignmentDay && assignmentError && <p className="error" role="alert">{translateMessage(assignmentError)}</p>}
          <div className="team-operation-grid ro-team-readings">
          {data.slots.map((slot) => <section className="team-operation-card" key={slot.id}>
            <div className="ro-team-slot-heading">
              <div><h3>{tr(slot.label)}</h3><small className="muted">{translateShiftLabel(lang, slotHours(slot))}</small></div>
              <span className={'pill production-status ' + ({ reported: 'completed', missed: 'stopped', open: 'running' }[slot.status] ?? '')}>
                {tr(slotsLabel[slot.status])}
              </span>
            </div>
            {slot.report && <dl className="ro-summary-details">
              <div><dt>{tr('Pressure (bar)')}</dt><dd>{slot.report.pressure}</dd></div>
              <div><dt>{tr('TDS')}</dt><dd>{slot.report.tds}</dd></div>
              <div><dt>{tr('pH')}</dt><dd>{slot.report.ph}</dd></div>
              <div><dt>{tr('Mineral dosing')}</dt><dd>{slot.report.mineralDosing ?? '—'}</dd></div>
            </dl>}
            {slot.report ? <div className="actions">
              <button type="button" onClick={() => open('view', slot.report)}>{tr('View report')}</button>
              {canEdit && <IconActionButton action="edit" label={tr('Edit {slot} report remarks', { slot: tr(slot.label).toLowerCase() })}
                onClick={() => open('reportRemarks', slot.report)} />}
            </div> : (canCreate || reportTask) && slot.status === 'open' && data.date === data.today &&
              <button className="primary" type="button" onClick={() => open('report', slot)}>{tr('Fill {slot} reading', { slot: tr(slot.label).toLowerCase() })}</button>}
          </section>)}
          </div>
          {reportTask && data.slots.every((slot) => slot.status === 'reported') && <div className="actions">
            <button type="button" className="primary" disabled={busy} onClick={completeReportTask}>{tr('Complete daily RO task')}</button>
          </div>}
        </div>}
        {tab === 'reports' && (admin || embedded) && <div className="material-table-wrap"><table className="material-table mobile-record-table ro-readings-table" role="table">
          <thead><tr><th>{tr('Slot (IST)')}</th><th>{tr('Status')}</th><th>{tr('Pressure (bar)')}</th><th>{tr('TDS')}</th><th>{tr('pH')}</th><th>{tr('Mineral dosing')}</th><th>{tr('Operator')}</th><th>{tr('Action')}</th></tr></thead>
          <tbody role="rowgroup">{data.slots.map((slot) => <tr role="row" key={slot.id}><td role="cell" className="mobile-record-title"><strong>{tr(slot.label)}</strong><small className="flavour-row-meta">{translateShiftLabel(lang, slotHours(slot))}</small></td>
            <td role="cell" data-label={tr('Status')}><span className={'pill production-status ' + ({ reported: 'completed', missed: 'stopped', open: 'running' }[slot.status] ?? '')}>{tr(slotsLabel[slot.status])}</span></td>
            <td role="cell" data-label={tr('Pressure (bar)')}>{slot.report?.pressure ?? '—'}</td><td role="cell" data-label={tr('TDS')}>{slot.report?.tds ?? '—'}</td>
            <td role="cell" data-label={tr('pH')}>{slot.report?.ph ?? '—'}</td><td role="cell" data-label={tr('Mineral dosing')}>{slot.report?.mineralDosing ?? '—'}</td><td role="cell" data-label={tr('Operator')}>{slot.report?.operator ?? '—'}</td>
            <td role="cell" data-label={tr('Actions')}>{slot.report ? <div className="production-actions">
              <button type="button" onClick={() => open('view', slot.report)}>{tr('View report')}</button>
              {canEdit && <IconActionButton action="edit" label={tr('Edit {slot} report remarks', { slot: tr(slot.label).toLowerCase() })} onClick={() => open('reportRemarks', slot.report)} />}
            </div> :
              canCreate && slot.status === 'open' && (date || data.today) === data.date &&
              <button className="primary" type="button" onClick={() => open('report', slot)}>{tr('Record reading')}</button>}</td>
          </tr>)}</tbody>
        </table></div>}
        {tab === 'timeline' && (dailyTimeline.length ? <ol className="production-timeline ro-timeline">
          {[...dailyTimeline].reverse().map((item) => <li key={item.id}><strong>{tr(actionsLabel[item.action])}</strong>
            <span>{time(item.date)} · {item.operator}</span>{item.reason && <p>{item.reason}</p>}</li>)}
        </ol> : <p className="muted production-directory-empty">{tr('No plant actions recorded on this date.')}</p>)}
        {tab === 'checks' && (data.checks?.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table" role="table">
          <thead><tr><th>{tr('Checked at')}</th><th>{tr('Operator')}</th><th>{tr('Remarks')}</th>{canEdit && <th>{tr('Action')}</th>}</tr></thead>
          <tbody role="rowgroup">{data.checks.map((item) => <tr role="row" key={item.id}><td role="cell" className="mobile-record-title">{time(item.checkedAt)}</td><td role="cell" data-label={tr('Operator')}>{item.by}</td>
            <td className="ro-filter-remarks" role="cell" data-label={tr('Remarks')}>{item.remarks || '—'}</td>
            {canEdit && <td role="cell" data-label={tr('Actions')}>{item.managedInTasks ? tr('Recorded in Tasks') :
              <IconActionButton action="edit" label={tr('Edit cartridge check remarks')} onClick={() => open('filterRemarks', item)} />}</td>}
          </tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">{tr('No cartridge checks recorded on this date.')}</p>)}
        {tab === 'alerts' && (data.alerts.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table" role="table">
          <thead><tr><th>{tr('Time')}</th><th>{tr('Slot')}</th><th>{tr('Operator')}</th><th>{tr('TDS')}</th><th>{tr('pH')}</th></tr></thead>
          <tbody role="rowgroup">{data.alerts.map((item) => <tr role="row" key={item._id}><td role="cell" className="mobile-record-title">{time(item.recordedAt)}</td><td role="cell" data-label={tr('Slot')}>{tr(item.slot)}</td><td role="cell" data-label={tr('Operator')}>{item.operator}</td>
            <td role="cell" data-label={tr('TDS')}>{item.tds}</td><td role="cell" data-label={tr('pH')}>{item.ph}</td></tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">{tr('No rejected readings for this date.')}</p>)}
      </section>
    </>}
    {dialog && <Dialog title={tr(titles[dialog.type])} className="team-member-dialog production-dialog" busy={busy} onDismiss={close}>
      {dialog.type === 'report' ? <ReportForm slot={dialog.item} date={dialog.date} busy={busy} error={formError} onSave={save} onClose={close} /> :
        dialog.type === 'plant' ? <PlantForm action={dialog.item} busy={busy} error={formError} onSave={save} onClose={close} /> :
        ['filter', 'filterRemarks', 'reportRemarks'].includes(dialog.type) ? <FilterForm task={dialog.item} editing={dialog.type === 'filterRemarks'} report={dialog.type === 'reportRemarks'}
          today={data.today} busy={busy} error={formError} onSave={save} onClose={close} /> :
        <ReportDetails report={dialog.item} />}
    </Dialog>}
  </>;
}
