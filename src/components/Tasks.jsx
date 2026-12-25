import { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import RoFilter, { CameraCapture, ReportForm, slotsLabel, slotHours } from './RoFilter.jsx';
import PageHeader from './PageHeader.jsx';
import './Tasks.css';
import { apiUrl } from '../api.js';
import { readView, saveView } from '../viewStorage.js';
import { trStatic, useLanguage } from '../i18n/index.jsx';

const states = ['Pending', 'In progress', 'Overdue', 'Done'];
const choices = (values, tr = trStatic) => values.map((value) => ({ value, label: tr(value) }));
const generalStatusChoices = [{ value: 'Pending', label: 'Pending' }, { value: 'Done', label: 'Complete' }];

const monthFormat = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });
const cardDateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayMs = 86_400_000;
const categories = ['General', 'Daily RO reporting', 'RO cartridge check', 'Machine oiling', 'Sugar filter clean'];
const recurrence = [{ value: 0, label: 'One time' }, { value: 1, label: 'Every day' }, { value: 7, label: 'Every 7 days' }];
const maintenanceRepeat = {
  'RO cartridge check': 'Cartridge check every 7 days',
  'Machine oiling': 'Weekly oiling (every 7 days)',
};
const categoryLabel = (kind) => ({
  'Daily RO reporting': 'Daily RO report',
  'RO cartridge check': 'Cartridge check',
}[kind] ?? kind);
const categoryChoices = (values) => values.map((value) => ({ value, label: categoryLabel(value) }));
const category = (task) => task?.source === 'Weekly oiling' ? 'Machine oiling' : task?.kind ?? (task?.source === 'Assigned' ? 'General' : task?.source);
const taskTitle = (task) => ['Daily RO reporting', 'RO cartridge check'].includes(category(task))
  ? categoryLabel(category(task)) : task.title;
const managed = (task) => Boolean(task.version);
const hasInlineStatus = (task) => managed(task) && task.canUpdate && category(task) === 'General' && !task.scheduleId;
const repeatLabel = (task) => recurrence.find(({ value }) => value === (task.repeatEvery ?? (managed(task) ? 0 : 7)))?.label;
const taskDescription = (task) => ({
  'Daily RO reporting': 'Water quality · 3 slots per day',
  'RO cartridge check': 'Maintenance · ' + repeatLabel(task),
}[category(task)] ?? category(task) + ' / ' + repeatLabel(task));
const roStatusLabel = { reported: 'Reported', missed: 'Missed', open: 'Open', upcoming: 'Upcoming' };

function RoSlotStatus({ task, detailed = false }) {
  const { tr } = useLanguage();
  if (category(task) !== 'Daily RO reporting' || !Array.isArray(task.roSlots)) return null;
  const reported = task.roSlots.filter((slot) => slot.status === 'reported').length;
  return <div className={detailed ? 'task-ro-status detailed' : 'task-ro-status'}>
    <span className="task-ro-count">{reported}/{task.roSlots.length} {tr('Reported')}</span>
    <div className="task-ro-slots">
      {task.roSlots.map((slot) => <span key={slot.id} className="task-ro-pill" data-state={slot.status}
        title={slot.operator ? `${tr(slot.label)}: ${tr('Reported')} (${slot.operator})` : `${tr(slot.label)}: ${tr(roStatusLabel[slot.status])}`}>
        {tr(slot.label)}: {tr(roStatusLabel[slot.status])}{detailed && slot.operator ? ` (${slot.operator})` : ''}
      </span>)}
    </div>
  </div>;
}
function OilingChecklistStatus({ task }) {
  const { tr } = useLanguage();
  if (category(task) !== 'Machine oiling' || !Array.isArray(task.machinesCovered) || !task.machinesCovered.length) return null;
  const coveredIds = new Set(task.machinesCovered.map(({ id }) => id));
  const doneCount = task.status === 'Done'
    ? coveredIds.size
    : (task.checkedMachineIds ?? []).filter((id) => coveredIds.has(id)).length;
  const state = doneCount === coveredIds.size ? 'reported' : doneCount > 0 ? 'open' : 'upcoming';
  return <div className="task-oiling-progress">
    <span className="task-ro-pill" data-state={state}>
      {doneCount}/{coveredIds.size} {tr('machines oiled')}
    </span>
  </div>;
}

const updateLabel = (task) => ({
  'RO cartridge check': 'Confirm cartridge check',
  General: 'Update status',
}[category(task)] ?? 'Complete');
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const allMachines = 'all-machines';

function TaskCalendar({ month, today, rows, selected, dateKey, onSelect, onMonth }) {
  const { tr } = useLanguage();
  const first = new Date(month + '-01T00:00:00Z');
  const offset = first.getUTCDay();
  const year = first.getUTCFullYear();
  const monthIndex = first.getUTCMonth();
  const length = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const previousOrNext = (delta) => new Date(Date.UTC(year, monthIndex + delta, 1)).toISOString().slice(0, 7);
  const counts = new Map();
  for (const row of rows) {
    const date = dateKey(row);
    const count = counts.get(date) ?? { total: 0, open: 0, overdue: false };
    count.total++;
    if (row.status !== 'Done') count.open++;
    if (row.displayStatus === 'Overdue') count.overdue = true;
    counts.set(date, count);
  }

  return <section className="tasks-calendar" aria-label={tr('Task calendar')}>
    <div className="tasks-calendar-heading">
      <h2>{monthFormat.format(first)}</h2>
      <div className="actions">
        <button type="button" onClick={() => onMonth(today.slice(0, 7), today)}>{tr('Today')}</button>
        <button type="button" aria-label={tr('Previous month')} onClick={() => onMonth(previousOrNext(-1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <button type="button" aria-label={tr('Next month')} onClick={() => onMonth(previousOrNext(1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>
    </div>
    <div className="tasks-calendar-grid">
      {weekdays.map((day) => <span className="tasks-weekday" key={day}>{tr(day.slice(0, 2))}</span>)}
      {Array.from({ length: Math.ceil((length + offset) / 7) * 7 }, (_, index) => {
        const date = new Date(first.getTime() + (index - offset) * dayMs);
        const dateKey = date.toISOString().slice(0, 10);
        const count = counts.get(dateKey);
        return <button type="button" key={dateKey} className="tasks-day"
          data-outside={!dateKey.startsWith(month)} data-today={dateKey === today}
          aria-current={dateKey === today ? 'date' : undefined} aria-pressed={dateKey === selected}
          aria-label={dayFormat.format(date) + (count ? ', ' + count.total + ' tasks' : ', no tasks')}
          onClick={() => onSelect(dateKey)}>
          <span>{date.getUTCDate()}</span>
          {count && <small data-state={count.overdue ? 'overdue' : count.open ? 'open' : 'done'}>{count.total}</small>}
        </button>;
      })}
    </div>
  </section>;
}

function readPhoto(file) {
  if (!file?.size) return undefined;
  if (file.size > 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Attach a JPEG, PNG or WebP image up to 1 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The photo could not be read.'));
    reader.readAsDataURL(file);
  });
}

function TaskRowActions({ row, canManage, open, manage }) {
  const { tr } = useLanguage();
  const done = row.status === 'Done';
  const canUpdate = row.canUpdate && !done && !hasInlineStatus(row);
  const title = tr(taskTitle(row));
  const dailyRo = category(row) === 'Daily RO reporting';
  return <div className="task-row-actions">
    <IconActionButton action="view" label={(done ? tr('Review') : tr('View')) + ' · ' + title} onClick={() => open('view', row)} />
    {canManage && !done && <IconActionButton action="edit" label={tr('Edit') + ' · ' + title} onClick={() => manage('assignment', row)} />}
    {canManage && <IconActionButton action="delete" label={tr('Delete') + ' · ' + title} onClick={() => manage('delete', row)} />}
    {canUpdate && (dailyRo
      ? <button type="button" className="primary" onClick={() => open('update', row)}>{tr('Fill RO report')}</button>
      : <IconActionButton action="done" label={tr(updateLabel(row)) + ' · ' + title}
        primary onClick={() => open('update', row)} />)}
  </div>;
}

function DailyRoCompletion({ task, api, Dialog, supported, onClose, onComplete }) {
  const { tr, translateMessage } = useLanguage();
  const [slots, setSlots] = useState(null);
  const [slot, setSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = 'tasks/' + encodeURIComponent(task.id);
  const reportsPath = path + '/ro-reports';

  useEffect(() => {
    if (!supported || busy || slot) return;
    let active = true;
    async function load() {
      try {
        const result = await api(reportsPath + '?' + new URLSearchParams({ version: task.version }));
        if (active) setSlots(result.slots);
      } catch (failure) {
        if (active) setError(failure.message);
      }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [api, reportsPath, task.version, supported, busy, slot]);

  async function save(path, method, body) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api(path, method, { ...body, version: task.version });
      if (method === 'POST') {
        setSlots(result.slots);
        setSlot(null);
      } else {
        await onComplete();
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={tr(taskTitle(task))} className="team-member-dialog production-dialog" busy={busy} onDismiss={onClose}>
    {slot ? <ReportForm slot={slot} date={task.dueDate} busy={busy} error={translateMessage(error)} submitLabel={tr('Fill RO report')}
      onSave={(_path, report) => save(reportsPath, 'POST', report)}
      onClose={() => { setSlot(null); setError(''); }} /> : <>
      <div className="dialog-body ro-form">
        <p>{dayFormat.format(new Date(task.dueDate + 'T00:00:00Z'))}</p>
        {error && <p className="error" role="alert">{translateMessage(error)}</p>}
        {!supported ? <p>{tr('Reload after the backend updates to complete this task with RO readings.')}</p> :
          slots ? <ul className="tasks-ro-slots">{slots.map((item) => <li key={item.id}>
            <div><strong>{tr(item.label)}</strong><small className="muted">{slotHours(item)} IST</small></div>
            <span className={'pill production-status ' + ({ reported: 'completed', missed: 'stopped', open: 'running' }[item.status] ?? '')}>
              {tr(slotsLabel[item.status])}
            </span>
            {item.status === 'open' && <button type="button" className="primary"
              onClick={() => { setError(''); setSlot(item); }}>{tr('Fill RO report')}</button>}
          </li>)}</ul> : !error && <p role="status">{tr('Loading reporting slots...')}</p>}
      </div>
      <div className="dialog-footer actions">
        <button type="button" disabled={busy} onClick={onClose}>{tr('Close')}</button>
        <button type="button" className="primary" disabled={busy || !slots?.every((item) => item.status === 'reported')}
          onClick={() => save(path + '/progress', 'PATCH', { status: 'Done' })}>{tr(busy ? 'Saving...' : 'Done')}</button>
      </div>
    </>}
  </Dialog>;
}

export default function Tasks({ api, Dialog, admin, roActions, onOpenRoReports, initialDay }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  const [person, setPerson] = useState('');
  const [calendarMonth, setCalendarMonth] = useState(initialDay?.slice(0, 7) ?? '');
  const [chosenDay, setChosenDay] = useState(initialDay);
  const [source, setSource] = useState(() => {
    if (initialDay) return '';
    const saved = readView('tasks-source', ['', 'Assigned', 'Weekly oiling', ...categories], '');
    return { Assigned: 'General', 'Weekly oiling': 'Machine oiling' }[saved] ?? saved;
  });
  const [view, setView] = useState('schedule');
  const [showReadings, setShowReadings] = useState(false);
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const taskPath = 'tasks' + (calendarMonth ? '?' + new URLSearchParams({ month: calendarMonth }) : '');

  useEffect(() => {
    let active = true;
    api(taskPath).then((result) => { if (active) { setData(result); setError(''); } })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, taskPath]);

  async function refresh() {
    setError('');
    try {
      const result = await api(taskPath);
      setData(result);
      return result;
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function updateInlineStatus(task, nextStatus) {
    if (busy || task.status === nextStatus) return;
    setBusy(true);
    setError('');
    try {
      await api('tasks/' + encodeURIComponent(task.id) + '/progress', 'PATCH', {
        status: nextStatus, version: task.version,
      });
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function renderTaskStatus(task) {
    if (!hasInlineStatus(task)) {
      return <span className="task-tag" data-tag={task.displayStatus}>{tr(task.displayStatus)}</span>;
    }
    const overdue = task.displayStatus === 'Overdue';
    const displayedStatus = overdue ? 'Overdue' : task.status === 'Done' ? 'Done' : 'Pending';
    return <div className="task-inline-status" data-tag={displayedStatus}>
      <Dropdown ariaLabel={tr('Status') + ' · ' + tr(taskTitle(task))} options={generalStatusChoices.map((c) => ({ ...c, label: tr(c.label) }))}
        value={overdue ? '' : displayedStatus} placeholder={tr('Overdue')} disabled={busy}
        onChange={(nextStatus) => updateInlineStatus(task, nextStatus)} />
    </div>;
  }

  function open(mode, task = null, scope = '') {
    if (mode === 'update' && task && category(task) === 'Daily RO reporting' && onOpenRoReports && task.dueDate === data?.today) {
      onOpenRoReports();
      return;
    }
    setFormError('');
    const details = scope === 'series' ? task.series : task;
    const covered = task?.machinesCovered ?? [];
    const hasCovered = Boolean(task && category(task) === 'Machine oiling' && covered.length > 0);
    const initialChecked = hasCovered
      ? (task.status === 'Done'
        ? covered.map(({ id }) => id)
        : (task.checkedMachineIds ?? []).filter((mid) => covered.some(({ id }) => id === mid)))
      : [];
    const initialStatus = task
      ? (hasCovered && task.status !== 'Done'
        ? (initialChecked.length === covered.length ? 'Done' : initialChecked.length > 0 ? 'In progress' : 'Pending')
        : (category(task) !== 'General' || task.status === 'Done' ? 'Done' : 'Pending'))
      : 'Pending';
    const initialSelectedMachines = details?.machinesCovered?.length
      ? details.machinesCovered.map(({ id }) => id)
      : (details?.kind === 'Machine oiling' && details?.machineId === allMachines
        ? (data?.machines ?? []).map(({ id }) => id)
        : []);
    setEditor({ mode, task, details, scope, id: task?.id ?? crypto.randomUUID(), assigneeId: details?.assigneeId ?? '',
      priority: details?.priority ?? 'Normal', status: initialStatus,
      kind: details?.kind ?? 'General', repeatEvery: details?.repeatEvery ?? 0, machineId: details?.machineId ?? '',
      selectedMachineIds: initialSelectedMachines, checkedMachineIds: initialChecked,
      includeSundays: details?.includeSundays !== false,
      dueDate: details?.dueDate ?? (selectedDay || data?.today), dueTime: details?.dueTime ?? (task ? '' : '18:00'),
      completionPhoto: '' });
  }

  function manage(mode, task) {
    open(task.series ? mode + '-scope' : mode, task);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const { mode, task, details, scope, id } = editor;
    const series = scope === 'series';
    if (mode === 'assignment' && editor.kind === 'Machine oiling' && editor.machineId === allMachines &&
      !series && !editor.selectedMachineIds?.length) {
      setFormError('Select at least one machine for the oiling checklist.');
      return;
    }
    if (mode === 'assignment' && editor.dueTime && !data.dueTimeSupported) {
      setFormError('Restart the backend and refresh Tasks before saving a due time.');
      return;
    }
    if (isOilingUpdate && hasOilingChecklist && editor.status === 'Done' &&
      editor.checkedMachineIds.length < task.machinesCovered.length) {
      setFormError('Check all listed machines before completing this task.');
      return;
    }
    if (requiresLivePhoto && !editor.completionPhoto) {
      setFormError('Capture a live completion photo before saving.');
      return;
    }
    const path = 'tasks/' + (series ? 'schedules/' + encodeURIComponent(task.scheduleId) : encodeURIComponent(id));
    setFormError('');
    setBusy(true);
    try {
      if (mode === 'delete') {
        await api(path, 'DELETE', { version: details.version });
      } else if (mode === 'stop') {
        await api('tasks/schedules/' + encodeURIComponent(task.scheduleId) + '/stop', 'PATCH');
      } else if (mode === 'assignment') {
        const assignmentBody = {
          id, version: details?.version, title: form.get('title'), description: form.get('description'),
          dueDate: editor.dueDate, dueTime: editor.dueTime || undefined, priority: editor.priority, assigneeId: editor.assigneeId,
          kind: editor.kind, repeatEvery: !task || series ? editor.repeatEvery : 0, machineId: editor.machineId,
          ...(editor.kind === 'Machine oiling' && editor.machineId === allMachines && !series && { machineIds: editor.selectedMachineIds }),
          ...(data.sundayScheduling && (!task || series) && editor.repeatEvery > 0 && { includeSundays: editor.includeSundays }),
        };
        await api(task ? path + '/assignment' : 'tasks', task ? 'PATCH' : 'POST', assignmentBody);
      } else if (task.source === 'Weekly oiling') {
        await api('machinery/oiling', 'POST', { machineId: task.machineId, dueDate: task.dueDate,
          photo: editor.completionPhoto });
      } else {
        await api(path + '/progress', 'PATCH', { status: editor.status, version: task.version,
          ...(isOilingUpdate && hasOilingChecklist && { checkedMachineIds: editor.checkedMachineIds }),
          photo: isOilingUpdate ? (editor.status === 'Done' ? editor.completionPhoto || undefined : undefined) :
            await readPhoto(form.get('photo')), remarks: form.get('remarks') ?? undefined });
      }
      const result = await refresh();
      if (mode === 'assignment') {
        if (editor.dueTime) {
          const scheduleId = series ? task.scheduleId : !task && editor.repeatEvery ? id : null;
          const saved = result?.tasks.find((row) => scheduleId ? row.scheduleId === scheduleId : row.id === id);
          const savedDetails = scheduleId ? saved?.series : saved;
          if (!result?.dueTimeSupported || (!scheduleId && !saved) || (savedDetails && savedDetails.dueTime !== editor.dueTime)) {
            setFormError('Could not verify the saved due time. Refresh Tasks and check the task.');
            return;
          }
        }
        setView('schedule');
        setStatus('');
        setPerson('');
        setSource('');
        saveView('tasks-source', '');
      }
      setEditor(null);
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = (data?.tasks ?? []).filter((row) => row.source === 'Assigned' || managed(row));
  const month = calendarMonth || data?.today.slice(0, 7);
  const selectedDay = chosenDay === undefined ? data?.today : chosenDay;
  function switchView(next) {
    setStatus('');
    setView(next);
  }

  const scopedRows = rows.filter((row) => (!person || row.assigneeId === person) && (!source || category(row) === source));
  const reviewing = view === 'review';
  const dateKey = (row) => reviewing ? row.completedOn : row.dueDate;
  const calendarRows = reviewing ? scopedRows.filter((row) => row.status === 'Done' && row.completedOn)
    .sort((a, b) => (b.completedAt ?? b.completedOn).localeCompare(a.completedAt ?? a.completedOn)) : scopedRows;
  const datedRows = selectedDay ? calendarRows.filter((row) => dateKey(row) === selectedDay) : [];
  const shown = datedRows.filter((row) => !status || row.displayStatus === status);
  const listTitle = selectedDay ? dayFormat.format(new Date(selectedDay + 'T00:00:00Z')) :
    'Select a date';
  const assignment = editor?.mode === 'assignment';
  const task = editor?.task;
  const isOilingUpdate = editor?.mode === 'update' && category(task) === 'Machine oiling';
  const cartridgeCompletion = editor?.mode === 'update' && category(task) === 'RO cartridge check';
  const hasOilingChecklist = Boolean(task?.machinesCovered?.length > 0);
  const showOilingCamera = isOilingUpdate && editor.status === 'Done';
  const requiresLivePhoto = showOilingCamera && !(task.status === 'Done' && task.hasPhoto);
  const seriesEdit = editor?.scope === 'series';
  const choosingScope = editor?.mode.endsWith('-scope');
  const canManage = (row) => admin && managed(row) && (!row.scheduleId || (data.recurringEdits && row.status !== 'Done'));
  const dailyRoCompletion = editor?.mode === 'update' && category(task) === 'Daily RO reporting';
  const supportsScheduling = Array.isArray(data?.taskTypes) && Array.isArray(data?.machines);
  const sugarCleaning = editor?.kind === 'Sugar filter clean';
  const assignmentTypes = !supportsScheduling ? ['General'] : data.taskTypes.filter((kind) =>
    categories.includes(kind) && (!task || sugarCleaning || kind !== 'Sugar filter clean'));
  const machineOptions = (data?.machines ?? []).map(({ id, name }) => ({ value: id, label: name }));
  const isLegacySingleMachine = Boolean(task && editor?.kind === 'Machine oiling' && editor?.machineId && editor.machineId !== allMachines);
  const legacyMachineName = isLegacySingleMachine
    ? machineOptions.find(({ value }) => value === editor.machineId)?.label ?? task?.title
    : '';
  const checklistMachines = (() => {
    if (seriesEdit && editor?.details?.machinesCovered?.length) return editor.details.machinesCovered;
    const map = new Map();
    for (const item of [...(data?.machines ?? []), ...(editor?.details?.machinesCovered ?? [])]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  })();
  const photoUrl = task?.photoUrl ? apiUrl(task.photoUrl) : (task?.hasPhoto ? apiUrl('/api/tasks/' + encodeURIComponent(task.id) + '/photo') : null);

  return <div className="outlet-module tasks-page">
    <PageHeader title={tr(admin ? 'Tasks' : 'My Tasks')}>
      <div className="actions">
        <button type="button" disabled={busy} onClick={async () => {
          setBusy(true); await refresh(); setBusy(false);
        }}>{tr('Refresh')}</button>
        {admin && data && <button type="button" className="primary" disabled={!data.assignees.length}
          onClick={() => open('assignment')}><span aria-hidden="true">+ </span>{tr('Add task')}</button>}
      </div>
    </PageHeader>
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {!data && !error && <p role="status">{tr('Loading tasks...')}</p>}
    {data && <>
      <div className="tasks-controls">
        <nav className="team-views" aria-label={tr('Task views')}>
          {[['schedule', lang === 'gu' ? 'શેડ્યૂલ' : 'Schedule'], ['review', tr('Review')]].map(([id, label]) =>
            <button key={id} type="button" aria-pressed={view === id} onClick={() => switchView(id)}>{label}</button>)}
        </nav>
        <Dropdown label={tr('Task type')} value={source}
          options={[{ value: '', label: lang === 'gu' ? 'બધા પ્રકાર' : 'All task types' }, ...categoryChoices(categories).map((c) => ({ ...c, label: tr(c.label) }))]}
          onChange={(value) => { setSource(value); saveView('tasks-source', value); }} />
        {admin && <Dropdown label={tr('Assignee')} value={person} onChange={setPerson}
          options={[{ value: '', label: lang === 'gu' ? 'બધા સભ્યો' : 'All assignees' },
            ...data.assignees.map(({ id, name }) => ({ value: id, label: name }))]} />}
      </div>
      <TaskCalendar month={month} today={data.today} selected={selectedDay} dateKey={dateKey}
        rows={calendarRows} onMonth={(next, day = null) => { setCalendarMonth(next); setChosenDay(day); }}
        onSelect={(day) => {
          setCalendarMonth(day.slice(0, 7));
          setChosenDay(day);
        }} />
      {selectedDay && !reviewing && <div className="team-views tasks-summary" role="group" aria-label={tr('Filter tasks by status')}>
        <button type="button" aria-pressed={!status} onClick={() => setStatus('')}>
          <span>{tr('Total tasks')}</span><strong>{datedRows.length}</strong>
        </button>
        {states.map((state) => <button type="button" key={state} data-status={state} aria-pressed={status === state}
          onClick={() => setStatus(status === state ? '' : state)}>
          <span>{tr(state)}</span><strong>{datedRows.filter((row) => row.displayStatus === state).length}</strong>
        </button>)}
      </div>}
      <section className="outlet-workspace tasks-list" aria-labelledby="task-list-title">
        <div className="outlet-toolbar">
          <div className="tasks-list-heading">
            <h2 id="task-list-title">{tr(listTitle)}</h2>
            <span role="status">{shown.length} {lang === 'gu' ? 'કાર્ય' : (shown.length === 1 ? 'task' : 'tasks')}</span>
          </div>
        </div>
        {shown.length ? <>
        <ul className="tasks-mobile-list">
          {shown.map((row) => {
            const title = tr(taskTitle(row));
            const date = reviewing ? row.completedOn : row.dueDate;
            return <li className="task-card" key={row.id}>
              <div className="task-card-heading">
                <div>
                  <h3>{title}</h3>
                  <p>{taskDescription(row)}</p>
                  <RoSlotStatus task={row} />
                  <OilingChecklistStatus task={row} />
                </div>
                {renderTaskStatus(row)}
              </div>
              <dl className="task-card-metadata">
                <div><dt>{tr('Assignee')}</dt><dd>{row.assignee}</dd></div>
                <div><dt>{tr(reviewing ? 'Completed' : 'Due date')}</dt>
                  <dd><time dateTime={date}>{cardDateFormat.format(new Date(date + 'T00:00:00Z'))}</time>
                    {!reviewing && row.dueTime && <small>{row.dueTime} IST</small>}</dd>
                </div>
                <div><dt>{tr('Priority')}</dt><dd><span className="task-tag" data-tag={row.priority}>{tr(row.priority)}</span></dd></div>
              </dl>
              <TaskRowActions row={row} canManage={canManage(row)} open={open} manage={manage} />
            </li>;
          })}
        </ul>
        <div className="material-table-wrap tasks-desktop-list"><table className="material-table" role="table">
          <thead role="rowgroup"><tr role="row">{['Task', 'Assignee', view === 'review' ? 'Completed' : 'Due date', 'Priority', 'Status', 'Actions'].map(
            (label) => <th key={label} scope="col" role="columnheader">{tr(label)}</th>)}</tr></thead>
          <tbody role="rowgroup">{shown.map((row) => {
            const date = reviewing ? row.completedOn : row.dueDate;
            return <tr key={row.id} role="row">
            <td role="cell" data-label={tr('Task')}><strong>{tr(taskTitle(row))}</strong>
              <small className="flavour-row-meta">{taskDescription(row)}</small>
              <RoSlotStatus task={row} />
              <OilingChecklistStatus task={row} /></td>
            <td role="cell" data-label={tr('Assignee')}>{row.assignee}</td>
            <td role="cell" data-label={tr(view === 'review' ? 'Completed' : 'Due date')}>
              <time dateTime={date}>{cardDateFormat.format(new Date(date + 'T00:00:00Z'))}</time>
              {!reviewing && row.dueTime && <small className="flavour-row-meta">{row.dueTime} IST</small>}
            </td>
            <td role="cell" data-label={tr('Priority')}><span className="task-tag" data-tag={row.priority}>{tr(row.priority)}</span></td>
            <td role="cell" data-label={tr('Status')}>{renderTaskStatus(row)}</td>
            <td role="cell" data-label={tr('Actions')}><TaskRowActions row={row} canManage={canManage(row)} open={open} manage={manage} /></td>
          </tr>;
          })}</tbody>
        </table></div></> : <div className="tasks-empty actions">
          <p>{lang === 'gu'
            ? (!selectedDay ? 'કાર્યો જોવા માટે કેલેન્ડર પર તારીખ પસંદ કરો.' : reviewing ? 'આ તારીખે કોઈ પૂર્ણ થયેલા કાર્યો નથી.' : 'આ તારીખ અને ફિલ્ટર માટે કોઈ કાર્યો નથી.')
            : (!selectedDay ? 'Choose a date on the calendar to see its tasks.' : reviewing ? 'No completed tasks on this date.' : 'No tasks match this date and filters.')}</p>
        </div>}
      </section>
    </>}
    {admin && <section className="outlet-workspace tasks-readings">
      <div className="outlet-toolbar">
        <div className="tasks-list-heading"><h2>{tr('Daily RO readings')}</h2></div>
        <button type="button" aria-expanded={showReadings} onClick={() => setShowReadings(!showReadings)}>
          {lang === 'gu'
            ? (showReadings ? 'રીડિંગ્સ છુપાવો' : 'રીડિંગ્સ જુઓ / નોંધો')
            : (showReadings ? 'Hide readings' : admin || roActions.includes('create') ? 'Record or view readings' : 'View readings')}
        </button>
      </div>
      {showReadings && <RoFilter api={api} Dialog={Dialog} admin={admin} actions={roActions} embedded />}
    </section>}
    {editor?.mode === 'view' && <Dialog title={tr(taskTitle(task))} className="outlet-dialog" onDismiss={() => setEditor(null)}>
      <div className="dialog-body outlet-fields">
        <dl className="outlet-totals">
          <div><dt>{tr('Assignee')}</dt><dd>{task.assignee}</dd></div>
          <div><dt>{tr('Due date')}</dt><dd>{task.dueDate}{task.dueTime && ' · ' + task.dueTime + ' IST'}</dd></div>
          <div><dt>{tr('Status')}</dt><dd>{tr(task.displayStatus)}</dd></div>
        </dl>
        <p>{tr(categoryLabel(category(task)))} / {repeatLabel(task)}</p>
        <RoSlotStatus task={task} detailed />
        {task.description && <p>{task.description}</p>}
        {task.machinesCovered?.length > 0 && (() => {
          const checkedSet = task.status === 'Done'
            ? new Set(task.machinesCovered.map(({ id }) => id))
            : new Set(task.checkedMachineIds ?? []);
          const doneCount = task.machinesCovered.filter(({ id }) => checkedSet.has(id)).length;
          return <div className="task-machine-checklist view-mode">
            <div className="task-machine-checklist-header">
              <strong>{tr('Machines to oil')}</strong>
              <span className="task-ro-pill" data-state={doneCount === task.machinesCovered.length ? 'reported' : doneCount > 0 ? 'open' : 'upcoming'}>
                {doneCount}/{task.machinesCovered.length} {tr('oiled')}
              </span>
            </div>
            <ul className="task-machine-check-list">{task.machinesCovered.map(({ id, name }) => {
              const checked = checkedSet.has(id);
              return <li key={id} data-checked={checked}>
                <span className="task-machine-check-icon" aria-hidden="true">{checked ? '✓' : ''}</span>
                <span>{name}</span>
              </li>;
            })}</ul>
          </div>;
        })()}
        {task.readings && <dl className="outlet-totals">
          <div><dt>{tr('Pressure (bar)')}</dt><dd>{task.readings.pressure}</dd></div>
          <div><dt>{tr('TDS')}</dt><dd>{task.readings.tds}</dd></div>
          <div><dt>{tr('pH')}</dt><dd>{task.readings.ph}</dd></div>
          <div><dt>{tr('Mineral dosing')}</dt><dd>{task.readings.mineralDosing}</dd></div>
        </dl>}
        {task.remarks && <p>{task.remarks}</p>}
        {task.completedOn && <p>{lang === 'gu' ? `પૂર્ણ તારીખ: ${task.completedOn}` : `Completed on ${task.completedOn}`}</p>}
        {task.completedBy && <p>{lang === 'gu' ? `પૂર્ણ કરનાર: ${task.completedBy}` : `Completed by ${task.completedBy}`}</p>}
        {photoUrl && <img className="task-proof" src={photoUrl} alt={'Photo proof for ' + task.title} />}
      </div>
      <footer className="dialog-footer actions">
        {admin && task.scheduleActive && <button type="button" onClick={() => open('stop', task)}>{tr('Stop repeat')}</button>}
        {canManage(task) && <>
          {task.status !== 'Done' && <IconActionButton action="edit" label={tr('Edit') + ' · ' + tr(taskTitle(task))} onClick={() => manage('assignment', task)} />}
          <IconActionButton action="delete" label={tr('Delete') + ' · ' + tr(taskTitle(task))} onClick={() => manage('delete', task)} />
        </>}
        {managed(task) && !hasInlineStatus(task) && task.kind !== 'RO cartridge check' && category(task) !== 'Daily RO reporting' && task.status === 'Done' && task.canUpdate &&
          <button type="button" onClick={() => open('update', task)}>{tr('Update status')}</button>}
        <button type="button" onClick={() => setEditor(null)}>{tr('Close')}</button>
      </footer>
    </Dialog>}
    {dailyRoCompletion && <DailyRoCompletion task={task} api={api} Dialog={Dialog} supported={data.dailyRoReports}
      onClose={() => setEditor(null)} onComplete={async () => { setEditor(null); await refresh(); }} />}
    {choosingScope && <Dialog title={lang === 'gu' ? (editor.mode === 'assignment-scope' ? 'કયા કાર્યોમાં ફેરફાર કરવો છે?' : 'કયા કાર્યો કાઢી નાખવા છે?') : (editor.mode === 'assignment-scope' ? 'Which tasks do you want to edit?' : 'Which tasks do you want to delete?')}
      className="outlet-dialog" onDismiss={() => setEditor(null)}>
      <div className="dialog-body outlet-fields">
        <p><strong>{task.title}</strong> / {dayFormat.format(new Date(task.dueDate + 'T00:00:00Z'))}</p>
        <div className="actions">
          <button type="button" onClick={() => open(editor.mode.replace('-scope', ''), task, 'single')}>{tr('Only this date')}</button>
          <button type="button" onClick={() => open(editor.mode.replace('-scope', ''), task, 'series')}>{tr('Entire repeating series')}</button>
        </div>
      </div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => setEditor(null)}>{tr('Cancel')}</button></footer>
    </Dialog>}
    {editor && editor.mode !== 'view' && !dailyRoCompletion && !choosingScope && <Dialog
      title={editor.mode === 'delete' ? (lang === 'gu' ? (seriesEdit ? 'રિપીટ સીરિઝ કાઢી નાખવી?' : 'કાર્ય કાઢી નાખવું?') : (seriesEdit ? 'Delete repeating series?' : 'Delete task?')) :
        editor.mode === 'stop' ? (lang === 'gu' ? 'રિપીટ બંધ કરવું?' : 'Stop repeat?') : assignment ? (lang === 'gu' ? (seriesEdit ? 'રિપીટ સીરિઝ બદલો' : task ? 'કાર્ય બદલો' : 'કાર્ય ઉમેરો') : (seriesEdit ? 'Edit repeating series' : task ? 'Edit task' : 'Add task')) : task.title}
      className={assignment ? 'outlet-dialog task-assignment-dialog' : 'outlet-dialog'} busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={save}>
        <fieldset className="dialog-body outlet-fields" disabled={busy}>
          {editor.mode === 'delete' ? (seriesEdit ?
            <p>{tr('Remove all unfinished tasks in this series? Completed tasks will stay in Review.')}</p> :
            <p>{lang === 'gu' ? <><strong>{task.title}</strong> ને કેલેન્ડર અને {task.assignee} ની સૂચિમાંથી દૂર કરવું?</> : <>Remove <strong>{task.title}</strong> from the calendar and from {task.assignee}'s task list?</>}</p>)
            : editor.mode === 'stop' ? <p>{lang === 'gu' ? <><strong>{task.title}</strong> માટે આજના અને ભવિષ્યના રિપીટ બંધ કરવા?</> : <>Stop today's and future repeats for <strong>{task.title}</strong>? Saved updates and earlier tasks will remain available.</>}</p>
            : assignment ? <>
            {!supportsScheduling && <p role="status">{tr('General tasks are available. Reload after the backend updates to add maintenance tasks or repeats.')}</p>}
            {seriesEdit && <p>{tr('Changes apply to regular repeats. Completed tasks and individually saved occurrences keep their details.')}</p>}
            <div className={editor.kind === 'General' || isLegacySingleMachine ? 'task-assignment-grid task-assignment-details' : 'task-assignment-grid task-assignment-details single-column'}>
            <Dropdown label={tr('Task type')} value={editor.kind} options={categoryChoices(assignmentTypes).map((c) => ({ ...c, label: tr(c.label) }))} disabled={!supportsScheduling || seriesEdit || sugarCleaning && Boolean(task)}
              onChange={(kind) => setEditor((current) => kind === current.kind ? current : {
                ...current, kind,
                machineId: kind === 'Machine oiling' && machineOptions.length ? allMachines : '',
                selectedMachineIds: kind === 'Machine oiling' ? (data?.machines ?? []).map(({ id }) => id) : [],
                repeatEvery: task ? 0 : ['Daily RO reporting', 'Sugar filter clean'].includes(kind) ? 1 : maintenanceRepeat[kind] ? 7 : 0,
                includeSundays: kind === 'Sugar filter clean' || current.includeSundays,
              })} />
            {editor.kind === 'General' && <label>{tr('Task title')}<input name="title" defaultValue={editor.details?.title} required maxLength={120} /></label>}
            {isLegacySingleMachine && <label>{tr('Machine')}<input type="text" value={legacyMachineName} readOnly disabled /></label>}
            {editor.kind === 'Machine oiling' && editor.machineId === allMachines && <div className="task-machine-checklist">
              <div className="task-machine-checklist-header">
                <strong>{tr('Machines checklist')}</strong>
                <span className="task-machine-checklist-count">
                  {(seriesEdit ? checklistMachines.length : editor.selectedMachineIds.length)}/{checklistMachines.length} {tr('selected')}
                </span>
                {!seriesEdit && checklistMachines.length > 1 && <button type="button" className="task-checklist-toggle"
                  onClick={() => setEditor((current) => ({
                    ...current,
                    selectedMachineIds: current.selectedMachineIds.length === checklistMachines.length
                      ? [] : checklistMachines.map(({ id }) => id),
                  }))}>
                  {tr(editor.selectedMachineIds.length === checklistMachines.length ? 'Clear all' : 'Select all')}
                </button>}
              </div>
              {checklistMachines.length ? <div className="task-machine-checklist-grid">
                {checklistMachines.map(({ id, name }) => {
                  const checked = seriesEdit || editor.selectedMachineIds.includes(id);
                  return <label key={id} className="task-machine-check-item" data-checked={checked}>
                    <input type="checkbox" checked={checked} disabled={seriesEdit}
                      onChange={(event) => {
                        const isChecked = event.target.checked;
                        setEditor((current) => ({
                          ...current,
                          selectedMachineIds: isChecked
                            ? [...new Set([...current.selectedMachineIds, id])]
                            : current.selectedMachineIds.filter((itemId) => itemId !== id),
                        }));
                        setFormError('');
                      }} />
                    <span title={name}>{name}</span>
                  </label>;
                })}
              </div> : <p className="muted">{tr('No active machines found. Add machines in Machinery first.')}</p>}
              <p className="muted task-machine-checklist-note">{tr('One oiling task for all selected machines, assigned to the chosen team member.')}</p>
            </div>}
            {editor.kind === 'Machine oiling' && !machineOptions.length && !editor.machineId &&
              <p className="muted task-assignment-description">{tr('No active machines found. Add machines in Machinery first.')}</p>}
            <label className="task-assignment-description">{tr('Description')} <small>{tr('(optional)')}</small>
              <textarea name="description" defaultValue={editor.details?.description} maxLength={1000} rows={3} />
            </label>
            </div>
            <fieldset className="task-assignment-schedule">
            <legend>{tr('Assignment & schedule')}</legend>
            <div className="task-assignment-grid">
            <Dropdown label={tr('Assignee')} placeholder={tr('Select a team member')} value={editor.assigneeId} disabled={busy}
              options={data.assignees.map(({ id, name, panelEnabled }) =>
                ({ value: id, label: name + (panelEnabled ? '' : (lang === 'gu' ? ' (પેનલ બંધ)' : ' (panel disabled)')) }))}
              onChange={(assigneeId) => setEditor({ ...editor, assigneeId })} />
            <Dropdown label={tr('Priority')} value={editor.priority} options={choices(data.priorities, tr)}
              disabled={busy} onChange={(priority) => setEditor({ ...editor, priority })} />
            <ExpiryCalendar label={tr('Due date')} value={editor.dueDate} todayValue={data.today} required disabled={busy}
              onChange={(dueDate) => setEditor((current) => ({ ...current, dueDate }))} />
            <label>{tr('Due time (IST)')}
              <input type="time" name="dueTime" required={!task || Boolean(editor.details?.dueTime)} value={editor.dueTime}
                onChange={(event) => {
                  setEditor({ ...editor, dueTime: event.target.value });
                  setFormError('');
                }} />
              {!data.dueTimeSupported && <small className="error">{tr('Restart the backend and refresh Tasks before saving a due time.')}</small>}
            </label>
            {(!task || seriesEdit) && supportsScheduling && <Dropdown label={tr('Repeat')} value={String(editor.repeatEvery)} disabled={sugarCleaning}
              options={recurrence.filter(({ value }) => !seriesEdit || value !== 0).map(({ value, label }) => ({
                value: String(value), label: tr(value === 7 ? (maintenanceRepeat[editor.kind] ?? label) : label),
              }))}
              onChange={(value) => setEditor({ ...editor, repeatEvery: Number(value) })} />}
            {(!task || seriesEdit) && supportsScheduling && editor.repeatEvery > 0 &&
              (data.sundayScheduling ? <label className="task-sunday-option">
                <input type="checkbox" checked={editor.includeSundays} disabled={sugarCleaning}
                  onChange={(event) => setEditor({ ...editor, includeSundays: event.target.checked })} />
                {tr('Include Sundays')}
              </label> : <p className="muted">{tr('Restart the backend and refresh to change Sunday scheduling.')}</p>)}
            </div>
            </fieldset>
          </> : <>
            {hasOilingChecklist && <div className="task-machine-checklist">
              <div className="task-machine-checklist-header">
                <strong>{tr('Oil all listed machines before completing this task')}</strong>
                <span className="task-machine-checklist-count">
                  {editor.checkedMachineIds.length}/{task.machinesCovered.length} {tr('oiled')}
                </span>
                <button type="button" className="task-checklist-toggle"
                  onClick={() => {
                    const allChecked = editor.checkedMachineIds.length === task.machinesCovered.length;
                    const nextChecked = allChecked ? [] : task.machinesCovered.map(({ id }) => id);
                    setEditor((current) => ({
                      ...current,
                      checkedMachineIds: nextChecked,
                      status: nextChecked.length === task.machinesCovered.length ? 'Done' : nextChecked.length > 0 ? 'In progress' : 'Pending',
                    }));
                    setFormError('');
                  }}>
                  {tr(editor.checkedMachineIds.length === task.machinesCovered.length ? 'Uncheck all' : 'Check all')}
                </button>
              </div>
              <div className="task-machine-checklist-grid">
                {task.machinesCovered.map(({ id, name }) => {
                  const checked = editor.checkedMachineIds.includes(id);
                  return <label key={id} className="task-machine-check-item" data-checked={checked}>
                    <input type="checkbox" checked={checked}
                      onChange={(event) => {
                        const isChecked = event.target.checked;
                        const nextChecked = isChecked
                          ? [...new Set([...editor.checkedMachineIds, id])]
                          : editor.checkedMachineIds.filter((itemId) => itemId !== id);
                        setEditor((current) => ({
                          ...current,
                          checkedMachineIds: nextChecked,
                          status: nextChecked.length === task.machinesCovered.length ? 'Done' : nextChecked.length > 0 ? 'In progress' : 'Pending',
                        }));
                        setFormError('');
                      }} />
                    <span title={name}>{name}</span>
                  </label>;
                })}
              </div>
              {editor.status === 'Done' && editor.checkedMachineIds.length < task.machinesCovered.length &&
                <p className="muted task-machine-checklist-note">{tr('Check all listed machines before completing this task.')}</p>}
            </div>}
            {cartridgeCompletion && <p>{tr('Confirm that you checked the white cartridge.')}</p>}
            {managed(task) && !cartridgeCompletion && <Dropdown label={tr('Status')} value={editor.status}
              options={category(task) === 'General' ? generalStatusChoices.map((c) => ({ ...c, label: tr(c.label) })) : choices(data.statuses, tr)}
              disabled={busy} onChange={(status) => setEditor({ ...editor, status })} />}
            {category(task) !== 'General' && task.source !== 'Weekly oiling' &&
              <label>{tr('Remarks (optional)')}<textarea name="remarks" defaultValue={task.remarks} rows={3} maxLength={500} /></label>}
            {showOilingCamera && <CameraCapture label={tr('Live completion photo')} previewAlt="Captured machine oiling proof"
              photo={editor.completionPhoto} disabled={busy}
              onPhoto={(completionPhoto) => {
                setEditor((current) => ({ ...current, completionPhoto }));
                setFormError('');
              }} />}
            {!isOilingUpdate && !cartridgeCompletion && <label>{lang === 'gu' ? 'ફોટો પુરાવો (વૈકલ્પિક)' : 'Photo proof (optional)'}
              <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
            </label>}
          </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          {editor.mode === 'delete' ?
            <IconActionButton action="delete" type="submit" label={tr(seriesEdit ? 'Entire repeating series' : 'Delete')} disabled={busy} aria-busy={busy} /> :
            <button type="submit" className="primary" disabled={busy || (assignment && (!editor.assigneeId || !editor.dueDate || (editor.kind === 'Machine oiling' && (!editor.machineId || (editor.machineId === allMachines && !seriesEdit && !editor.selectedMachineIds?.length)))))}>
              {tr(busy ? 'Saving...' : editor.mode === 'stop' ? 'Stop repeat' : assignment ? (task ? 'Save changes' : 'Add task') : cartridgeCompletion ? 'Confirm check' : 'Save')}
            </button>}
        </footer>
      </form>
    </Dialog>}
  </div>;
}
