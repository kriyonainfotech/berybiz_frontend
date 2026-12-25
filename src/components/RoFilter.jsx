import { IconActionButton } from './MaterialActions.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ServicePage, ServiceFields } from './ServicePage.jsx';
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

const readingRanges = {
  tds: { min: 50, max: 60, digits: 0 },
  ph: { min: 6.3, max: 7.0, digits: 1 },
};

function readingState(value, { min, max }) {
  if (value === '') return 'empty';
  return Number(value) < min || Number(value) > max ? 'invalid' : 'valid';
}

export function ReportForm({ slot, date, busy, error, onSave, onClose, submitLabel = 'Submit report' }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [form, setForm] = useState({ pressure: '', tds: '', ph: '', mineralDosing: '', remarks: '' });
  const [photo, setPhoto] = useState('');
  const [localError, setLocalError] = useState('');
  const attempt = useRef(null);
  const change = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));
  const states = {
    tds: readingState(form.tds, readingRanges.tds),
    ph: readingState(form.ph, readingRanges.ph),
  };
  const outOfRange = states.tds === 'invalid' || states.ph === 'invalid';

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
    <div className="dialog-body ro-form ro-reading-form">
      {slot && <div className="ro-reading-slot">
        <strong>{tr(slot.label)}</strong>
        <span>{translateShiftLabel(lang, slotHours(slot))} IST</span>
        <time dateTime={date}>{formatMaterialDate(date)}</time>
      </div>}
      {(localError || error) && <p className="error" role="alert">{localError ? tr(localError) : translateMessage(error)}</p>}
      <fieldset className="ro-fields" disabled={busy}>
        {Object.entries(readingRanges).map(([field, { min, max, digits }]) => (
          <label key={field} className="ro-reading-limit" data-state={states[field]}>
            <span>{tr(field === 'ph' ? 'pH' : 'TDS')}</span>
            <input required type="number" inputMode="decimal" min={min} max={max} step="any"
              aria-invalid={states[field] === 'invalid'} value={form[field]} onChange={(e) => change(field, e.target.value)} />
            <small>
              <span>{tr('Required range')} {min.toFixed(digits)}–{max.toFixed(digits)}</span>
              {states[field] !== 'empty' && <strong>{tr(states[field] === 'valid' ? 'In range' : 'Out of range')}</strong>}
            </small>
          </label>
        ))}
        <label>{tr('Pressure (bar)')}<input required type="number" inputMode="decimal" min="0" max="1000000" step="any" value={form.pressure} onChange={(e) => change('pressure', e.target.value)} /></label>
        <label>{tr('Mineral dosing')}<input required type="number" inputMode="decimal" min="0" max="1000000" step="any" value={form.mineralDosing} onChange={(e) => change('mineralDosing', e.target.value)} /></label>
      </fieldset>
      {outOfRange && <p className="error" role="status">{tr('Reading is out of range. Notify the admin to record the failed reading.')}</p>}
      {!outOfRange && <CameraCapture photo={photo} onPhoto={setPhoto} disabled={busy} />}
      <label>{tr('Remarks (optional)')}<textarea rows={2} maxLength={500} disabled={busy} value={form.remarks} onChange={(e) => change('remarks', e.target.value)} /></label>
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      <button className="primary" type="submit" disabled={busy || outOfRange}>{busy ? tr('Saving...') : tr(submitLabel)}</button>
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

function ReportRemarks({ report, busy, error, onSave, onClose }) {
  const { tr, translateMessage } = useLanguage();
  const [remarks, setRemarks] = useState(report.remarks ?? '');
  return <form onSubmit={(event) => {
    event.preventDefault();
    onSave('reports/' + encodeURIComponent(report._id) + '/remarks', { remarks }, 'PATCH');
  }}>
    <div className="dialog-body ro-form">
      {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      <label>{tr('Remarks (optional)')}<textarea autoFocus maxLength={500} rows={3} disabled={busy}
        value={remarks} onChange={(event) => setRemarks(event.target.value)} /></label>
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      <button className="primary" type="submit" disabled={busy}>{busy ? tr('Saving...') : tr('Save changes')}</button>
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

const serviceLabels = { cartridge: 'Cartridge', membrane: 'Membrane', dosing: 'Dosing' };
const serviceComponents = new Set(Object.keys(serviceLabels));

function ServiceForm({ record, completes, today, busy, error, onSave, onClose, onMarkDone, options, subjectName }) {
  const { tr, translateMessage } = useLanguage();
  const [component, setComponent] = useState(completes?.component ?? record?.component ?? 'cartridge');
  const [serviceDates, setServiceDates] = useState({
    serviceDate: record?.serviceDate ?? today, nextServiceDate: record?.nextServiceDate ?? '',
  });
  const id = useRef(record?._id ?? crypto.randomUUID());
  const nextMinimum = new Date(Date.parse(serviceDates.serviceDate) + 86400000).toISOString().slice(0, 10);

  function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const body = {
      id: id.current, component, ...serviceDates, cost: Number(values.get('cost')),
      description: values.get('description'), vendor: values.get('vendor'), version: record?.version,
      ...(completes && { completesServiceId: completes._id, completesVersion: completes.version }),
    };
    onSave(record?._id ? 'services/' + record._id : 'services', body, record?._id ? 'PATCH' : 'POST');
  }

  return <form onSubmit={submit}>
    <div className="dialog-body production-form">
      <ServiceFields record={record ?? { vendor: completes?.vendor }} completes={completes} selection={component}
        onSelect={setComponent} options={options} subjectName={subjectName} subjectKey="component" subjectLabel="Component"
        placeholder="Component" example="" requireDescription={!record?._id || Boolean(record.description)}
        serviceDates={serviceDates} setServiceDates={setServiceDates} today={today} busy={busy}
        minDate="2020-01-01" maxDate={today} nextMinimum={nextMinimum} />
      {error && <p role="alert" className="error">{translateMessage(error)}</p>}
    </div>
    <div className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      {completes && <button type="button" disabled={busy} onClick={() => onMarkDone(completes, true)}>{tr('Mark done only')}</button>}
      <button className="primary" type="submit" disabled={busy}>
        {tr(busy ? 'Saving...' : completes ? 'Save & mark done' : 'Save')}
      </button>
    </div>
  </form>;
}

function ServiceSummary({ services, today, onAdd }) {
  const { tr } = useLanguage();
  return <section className="card production-machine ro-summary-card">
    <div className="heading production-machine-heading">
      <h2>{tr('RO service')}</h2>
      {onAdd && <button type="button" className="primary" onClick={onAdd}>{tr('Add service')}</button>}
    </div>
    <div className="ro-service-summary">
      <span>{tr('Component')}</span><span>{tr('Last service')}</span><span>{tr('Next service')}</span>
      {Object.entries(serviceLabels).map(([component, label]) => {
        const latest = services.find((entry) => entry.component === component);
        const due = latest?.nextServiceDone ? null : latest?.nextServiceDate;
        return <div key={component}>
          <strong>{tr(label)}</strong>
          <span>{formatMaterialDate(latest?.serviceDate)}</span>
          <span>{formatMaterialDate(due)}
            {due && due <= today && <small className="danger">{tr(due < today ? 'Overdue' : 'Due today')}</small>}
          </span>
        </div>;
      })}
    </div>
  </section>;
}

export function currentCartridgeCheck(tasks, filter, today, canEdit) {
  const checks = tasks.filter((task) => task.kind === 'RO cartridge check');
  const pending = checks.find((task) => task.status !== 'Done');
  if (pending) return pending;
  if (filter?.dueDate && !filter.managedInTasks) {
    const dueDate = filter.dueDate;
    return {
      id: filter.task?.id, dueDate, legacy: true, assignee: 'RO team',
      displayStatus: dueDate < today ? 'Overdue' : dueDate === today ? 'Due today' : 'Upcoming',
      canUpdate: canEdit && Boolean(filter.task) && dueDate <= today,
    };
  }
  return checks.at(-1);
}

function CartridgeTask({ task, today, busy, onConfirm }) {
  const { tr } = useLanguage();
  const status = task?.displayStatus;
  const badge = { Done: 'completed', Overdue: 'stopped', 'Due today': 'paused', Pending: 'paused' }[status] ?? '';
  return <div className="ro-cartridge-task">
    <div className="ro-summary-title">
      <strong>{tr('Cartridge check')}</strong>
      {task && <span className={'pill production-status ' + badge}>{tr(status)}</span>}
    </div>
    {task ? <div className="ro-cartridge-details">
      <span>{tr('Due date')} <strong>{formatMaterialDate(task.dueDate)}{task.dueTime && ' · ' + task.dueTime + ' IST'}</strong></span>
      <span>{tr('Assignee')} <strong>{task.legacy ? tr(task.assignee) : task.assignee}</strong></span>
    </div> : <p className="muted">{tr('No cartridge check assigned.')}</p>}
    {task?.canUpdate && task.dueDate <= today && status !== 'Done' &&
      <button type="button" className="primary" disabled={busy} onClick={onConfirm}>{tr('Confirm check')}</button>}
  </div>;
}

export default function RoFilter({ api, Dialog, admin, actions, onOpenTasks, embedded = false, useAssignedReports = false }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [date, setDate] = useState('');
  const [serviceComponent, setServiceComponent] = useState('all');
  const [serviceDateFilter, setServiceDateFilter] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [assignments, setAssignments] = useState(null);
  const [assignmentError, setAssignmentError] = useState('');
  const tabKey = admin ? 'ro-tab' : 'team-ro-tab';
  const tabs = [['reports', admin ? 'Daily RO reports' : 'Water readings'], ['services', 'Service history']];
  const [savedTab, setTab] = useState(() => readView(tabKey, tabs.map(([id]) => id), 'reports'));
  const tab = embedded ? 'reports' : savedTab;
  const sequence = useRef(0);
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const refresh = useCallback(async () => {
    const revision = ++sequence.current;
    try {
      const query = new URLSearchParams();
      if (date) query.set('date', date);
      if (!embedded) query.set('services', '1');
      const next = await api('ro-filter' + (query.size ? '?' + query : ''));
      if (revision === sequence.current) { setData(next); setError(''); }
    } catch (failure) {
      if (revision === sequence.current) setError(failure.message);
    }
  }, [api, date, embedded]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { clearInterval(timer); sequence.current += 1; };
  }, [refresh]);

  const assignmentDay = useAssignedReports && data?.date === data?.today ? data?.today : undefined;
  const taskMonth = onOpenTasks && data?.today?.slice(0, 7);
  const taskRevision = useRef(0);
  const loadAssignment = useCallback(async () => {
    if (!taskMonth) return;
    const revision = ++taskRevision.current;
    try {
      const result = await api('tasks?' + new URLSearchParams({ month: taskMonth }));
      if (revision !== taskRevision.current) return;
      setAssignments(result);
      setAssignmentError('');
    } catch (failure) {
      if (revision === taskRevision.current) setAssignmentError(failure.message);
    }
  }, [api, taskMonth]);
  useEffect(() => {
    if (!taskMonth) return;
    loadAssignment();
    const timer = setInterval(loadAssignment, 30000);
    return () => { taskRevision.current += 1; clearInterval(timer); };
  }, [loadAssignment, taskMonth]);

  const reportTask = assignmentDay && assignments?.dailyRoReports && assignments.tasks.find((task) =>
    task.kind === 'Daily RO reporting' && task.dueDate === assignmentDay && task.canUpdate && task.status !== 'Done' && task.version);
  const cartridge = assignments && currentCartridgeCheck(assignments.tasks, data?.filter, data?.today, canEdit);
  const reportTaskPath = reportTask && 'tasks/' + encodeURIComponent(reportTask.id);

  function open(type, item) { setFormError(''); setDialog({ type, item, date: data.date }); }
  const close = () => setDialog(null);
  function changeTab(id) {
    setTab(id);
    saveView(tabKey, id);
  }
  function toggleService(entry, done) {
    return save('services/' + entry._id + '/next-done', { done, version: entry.version }, 'PATCH');
  }

  async function save(path, body, method = 'POST') {
    setBusy(true);
    setFormError('');
    setNotice('');
    try {
      if (dialog?.type === 'cartridge' && !dialog.item.legacy) {
        const { id, version } = dialog.item;
        await api('tasks/' + encodeURIComponent(id) + '/progress', 'PATCH', { ...body, status: 'Done', version });
      } else if (path === 'reports' && reportTaskPath && dialog?.date === reportTask.dueDate) {
        await api(reportTaskPath + '/ro-reports', method, { ...body, version: reportTask.version });
      } else {
        await api('ro-filter/' + path, method, body);
      }
      close();
      if (dialog?.type === 'cartridge') {
        setNotice('Cartridge check recorded.');
        await loadAssignment();
      } else if (path.startsWith('services')) {
        changeTab('services');
        if (path.endsWith('/next-done')) setNotice(body.done ? 'Next service marked done.' : 'Next service marked pending.');
        else if (method === 'DELETE') setNotice('Service record deleted.');
        else if (body.completesServiceId) setNotice('Service logged and due task marked done.');
        else setNotice(method === 'PATCH' ? 'Service record updated.' : 'Service record added.');
      } else {
        setNotice(method === 'PATCH' ? 'Report remarks updated.' : path === 'reports' ? 'RO report submitted.' : 'RO plant log updated.');
      }
      await refresh();
    } catch (failure) {
      await refresh();
      if (dialog) setFormError(failure.message);
      else setError(failure.message);
    } finally { setBusy(false); }
  }

  async function completeReportTask() {
    setBusy(true);
    setAssignmentError('');
    try {
      await api(reportTaskPath + '/progress', 'PATCH', { status: 'Done', version: reportTask.version });
      await loadAssignment();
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
  const services = data?.services ?? [];
  const subjectName = (id) => tr(serviceLabels[id]);
  const serviceOptions = Object.keys(serviceLabels).map((value) => ({ value, label: subjectName(value) }));
  const titles = { report: 'Record RO reading', view: 'RO report',
    cartridge: 'Cartridge check',
    service: dialog?.item?._id ? 'Edit service' : 'Add service',
    completeService: 'Complete & log service', deleteService: 'Delete service record?',
    reportRemarks: 'Edit report remarks', plant: dialog?.item ? actionsLabel[dialog.item] + ' RO plant' : '' };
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
            <div className="actions">
              {onOpenTasks && <button type="button" onClick={onOpenTasks}>{tr('Open RO tasks')}</button>}
              {canEdit && <button type="button" className={mode === 'running' ? 'danger' : 'primary'}
                disabled={busy} onClick={() => open('plant', plantAction)}>{tr(actionsLabel[plantAction] + ' plant')}</button>}
            </div>
          </div>
          {data.plant.timeline.length > 0 ? <dl className="ro-summary-details">
            <div><dt>{tr('Last updated')}</dt><dd>{time(data.plant.timeline.at(-1).date)}</dd></div>
            <div><dt>{tr('Operator')}</dt><dd>{data.plant.timeline.at(-1).operator}</dd></div>
          </dl> : <p className="muted">{tr('No plant activity recorded yet.')}</p>}
          {onOpenTasks && (assignmentError ? <p className="error" role="alert">{translateMessage(assignmentError)}</p> :
            assignments ? <CartridgeTask task={cartridge} today={data.today} busy={busy} onConfirm={() => open('cartridge', cartridge)} /> :
            <p className="muted" role="status">{tr('Loading tasks...')}</p>)}
          {admin && dailyTimeline.length > 0 && <div className="ro-activity">
            <p>{tr('Plant activity')} <span>{formatMaterialDate(data.date)}</span></p>
            <dl className="ro-summary-details ro-activity-counts">
              <div><dt>{tr('Start')}</dt><dd>{plantCounts.start}</dd></div>
              <div><dt>{tr('Stop')}</dt><dd>{plantCounts.stop}</dd></div>
              <div><dt>{tr('Resume')}</dt><dd>{plantCounts.resume}</dd></div>
            </dl>
          </div>}
        </section>
        <ServiceSummary services={services} today={data.today}
          onAdd={canEdit ? () => open('service', serviceComponent === 'all' ? undefined : { component: serviceComponent }) : undefined} />
      </div>
      <nav className="team-views ro-views" aria-label={tr('RO reporting views')}>
        {tabs.map(([id, label]) =>
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => changeTab(id)}>
            {tr(label)}
          </button>)}
      </nav>
      </>}
      {tab === 'services' ? <ServicePage services={services} today={data.today} options={serviceOptions}
        activeIds={serviceComponents} subjectKey="component" subjectLabel="Component" allLabel="All components"
        subjectName={subjectName} selected={serviceComponent} onSelect={setServiceComponent}
        serviceDateFilter={serviceDateFilter} setServiceDateFilter={setServiceDateFilter} busy={busy}
        showActions={canEdit} onEdit={canEdit ? (entry) => open('service', entry) : undefined}
        onDelete={admin ? (entry) => open('deleteService', entry) : undefined}
        onComplete={canEdit ? (entry) => open('completeService', entry) : undefined}
        onReopen={(entry) => toggleService(entry, false)} /> :
      <section className="card production-directory ro-directory">
        <header className="material-stock-heading production-directory-heading">
          <h2>{tr('Daily RO water-quality readings')}</h2>
          <ExpiryCalendar label={tr('Reporting date')} value={date || data.today} max={data.today}
            todayValue={data.today} onChange={setDate} />
        </header>
        {tab === 'reports' && !admin && !embedded && <div className="ro-team-reporting">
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
      </section>}
    </>}
    {dialog && <Dialog title={tr(titles[dialog.type])} className="team-member-dialog production-dialog" busy={busy} onDismiss={close}>
      {dialog.type === 'report' ? <ReportForm slot={dialog.item} date={dialog.date} busy={busy} error={formError} onSave={save} onClose={close} /> :
        dialog.type === 'cartridge' ? <form onSubmit={(event) => {
          event.preventDefault();
          const remarks = new FormData(event.currentTarget).get('remarks');
          save('filter-check', { remarks, ...(dialog.item.legacy && { taskId: dialog.item.id }) });
        }}>
          <div className="dialog-body ro-form">
            <p>{tr('Confirm that you checked the white cartridge.')}</p>
            <label>{tr('Remarks (optional)')}<textarea name="remarks" rows={3} maxLength={500} disabled={busy} /></label>
            {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
          </div>
          <div className="dialog-footer actions">
            <button type="button" disabled={busy} onClick={close}>{tr('Cancel')}</button>
            <button className="primary" type="submit" disabled={busy}>{tr('Confirm check')}</button>
          </div>
        </form> :
        dialog.type === 'deleteService' ? <>
          <div className="dialog-body">
            <p>{tr('Delete the service record for {name}?', { name: subjectName(dialog.item.component) })} · {formatMaterialDate(dialog.item.serviceDate)}</p>
            {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
          </div>
          <div className="dialog-footer actions">
            <button type="button" disabled={busy} onClick={close}>{tr('Cancel')}</button>
            <IconActionButton action="delete" label={tr('Delete service record')} disabled={busy}
              onClick={() => save('services/' + dialog.item._id, { version: dialog.item.version }, 'DELETE')} />
          </div>
        </> :
        ['service', 'completeService'].includes(dialog.type) ? <ServiceForm
          record={dialog.type === 'service' ? dialog.item : undefined} completes={dialog.type === 'completeService' ? dialog.item : undefined}
          options={serviceOptions} subjectName={subjectName} today={data.today} busy={busy} error={formError}
          onSave={save} onClose={close} onMarkDone={toggleService} /> :
        dialog.type === 'plant' ? <PlantForm action={dialog.item} busy={busy} error={formError} onSave={save} onClose={close} /> :
        dialog.type === 'reportRemarks' ? <ReportRemarks report={dialog.item} busy={busy} error={formError} onSave={save} onClose={close} /> :
        <ReportDetails report={dialog.item} />}
    </Dialog>}
  </>;
}
