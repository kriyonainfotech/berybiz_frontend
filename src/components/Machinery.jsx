import { useCallback, useEffect, useState } from 'react';
import { Records, ServicePage, ServiceFields } from './ServicePage.jsx';
import PageHeader from './PageHeader.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';
import { apiUrl } from '../api.js';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';
import { readFile } from './readFile.js';

const tabLabels = {
  Machines: 'Machines',
  'Weekly Oiling': 'Weekly oiling',
  Service: 'Service',
};
const tabs = Object.keys(tabLabels);
const teamTabs = ['Weekly Oiling', 'Machines', 'Service'];
const oilingFilters = ['All machines', 'Due today', 'Missed', 'Scheduled'];
const oilingPageSize = 10;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const timestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const date = (value) => value ? formatMaterialDate(value) : '—';
const fields = [
  ['name', 'Machine name'], ['model', 'Model'], ['serial', 'Serial number'], ['supplier', 'Supplier'],
  ['purchaseDate', 'Purchase date', 'date'], ['warrantyEnd', 'Warranty end', 'date'],
  ['guaranteeEnd', 'Guarantee end', 'date'],
  ['oilingStart', 'Oiling start date', 'date'],
];
const todayInIndia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });

const photoTypes = 'image/jpeg,image/png,image/webp';
const empty = { machines: [], tasks: [], completed: [], services: [], serviceDue: [] };

export default function Machinery({ api, Dialog, admin, actions, onOpenTasks }) {
  const { tr, translateMessage } = useLanguage();
  const oilingFilterOptions = oilingFilters.map((label) => ({ label: tr(label), value: label }));
  const [data, setData] = useState(null);
  const visibleTabs = admin ? tabs : teamTabs;
  const tabKey = admin ? 'machinery-tab' : 'team-machinery-tab';
  const [savedTab, setTab] = useState(() => readView(tabKey, visibleTabs, visibleTabs[0]));
  const tab = visibleTabs.includes(savedTab) ? savedTab : visibleTabs[0];
  const [machineId, setMachineId] = useState('');
  const [serviceDateFilter, setServiceDateFilter] = useState('');
  const [expandedOilingId, setExpandedOilingId] = useState('');
  const [editor, setEditor] = useState(null);
  const [machineDates, setMachineDates] = useState({});
  const [serviceDates, setServiceDates] = useState({ serviceDate: '', nextServiceDate: '' });
  const [oilingQuery, setOilingQuery] = useState('');
  const [machineQuery, setMachineQuery] = useState('');
  const [expandedMachineDetailsId, setExpandedMachineDetailsId] = useState(null);
  const [oilingFilter, setOilingFilter] = useState('All machines');
  const [oilingDueDate, setOilingDueDate] = useState('');
  const [oilingPage, setOilingPage] = useState(1);
  const [scheduleDate, setScheduleDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    setData(await api('machinery'));
    setError('');
  }, [api]);

  useEffect(() => {
    load().catch((failure) => setError(failure.message));
    const timer = setInterval(() => load().catch((failure) => setError(failure.message)), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const { machines, tasks, completed, services = [], canOil } = data ?? empty;
  const activeMachines = machines.filter((machine) => !machine.archived);
  const machineSearch = machineQuery.trim().toLowerCase();
  const listedMachines = activeMachines.filter((machine) => [machine.name, machine.model, machine.serial, machine.supplier]
    .some((value) => value?.toLowerCase().includes(machineSearch)));
  const machineOptions = activeMachines.map((machine) => ({ value: machine._id, label: machine.name + ' · ' + machine.serial }));
  const historyOptions = [...machineOptions, ...machines.filter((machine) => machine.archived).map((machine) => ({
    value: machine._id, label: machine.name + ' · ' + machine.serial + ' ' + tr('(Deleted)'),
  }))];
  const machineName = (id) => machines.find((machine) => machine._id === id)?.name ?? tr('Machine');
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const canDelete = admin || actions.includes('delete');
  const tasksByMachine = new Map();
  for (const task of tasks) {
    if (!tasksByMachine.has(task.machineId)) tasksByMachine.set(task.machineId, []);
    tasksByMachine.get(task.machineId).push(task);
  }
  const oilingSearch = oilingQuery.trim().toLowerCase();
  const today = todayInIndia();
  const oilingRows = activeMachines.map((machine) => {
    const start = machine.oilingStart ?? machine.addedOn;
    const outstanding = tasksByMachine.get(machine._id) ?? [];
    const current = outstanding.find((task) => !task.missed);
    const missed = outstanding.filter((task) => task.missed);
    const status = current ? 'Due today' : machine.oilingManagedInTasks ? 'Managed in Tasks' : 'Scheduled';
    const nextDue = machine.oilingManagedInTasks && !current ? '' : machine.nextOilingDue ?? current?.dueDate ?? start;
    return { machine, current, missed, status, nextDue };
  }).filter(({ machine, missed, status, nextDue }) =>
    [machine.name, machine.model, machine.serial].some((value) => value?.toLowerCase().includes(oilingSearch)) &&
    (!oilingDueDate || oilingDueDate === nextDue) &&
    (oilingFilter === 'All machines' || oilingFilter === status || (oilingFilter === 'Missed' && missed.length > 0)))
    .sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.machine.name.localeCompare(b.machine.name));
  const oilingPageCount = Math.max(1, Math.ceil(oilingRows.length / oilingPageSize));
  const visibleOilingPage = Math.min(oilingPage, oilingPageCount);
  const shownOilingRows = oilingRows.slice((visibleOilingPage - 1) * oilingPageSize, visibleOilingPage * oilingPageSize);
  const attachment = (kind, id, label) => <a href={apiUrl('/api/machinery/attachments/' + kind + '/' + encodeURIComponent(id))}
    target="_blank" rel="noreferrer">{label}</a>;
  const expandedMachine = shownOilingRows.find(({ machine }) => machine._id === expandedOilingId)?.machine;
  const expandedHistory = expandedMachine ? [
    ...(tasksByMachine.get(expandedOilingId) ?? []),
    ...completed.filter((task) => task.machineId === expandedOilingId),
  ].sort((a, b) => b.dueDate.localeCompare(a.dueDate)) : [];
  const toggleOilingHistory = (id) => setExpandedOilingId((current) => current === id ? '' : id);
  const money = (value) => currency.format(value);
  const open = (type, record = {}) => {
    setNotice('');
    setFormError('');
    if (type === 'machine') setMachineDates(Object.fromEntries(
      fields.filter(([, , type]) => type === 'date').map(([key]) => [
        key, record[key] ?? (key === 'oilingStart' ? record.addedOn ?? '' : ''),
      ]),
    ));
    if (type === 'schedule') setScheduleDate(record.oilingStart ?? record.addedOn);
    if (type === 'completeService') {
      setServiceDates({ serviceDate: todayInIndia(), nextServiceDate: '' });
      setEditor({ type: 'service', record: { vendor: record.vendor ?? '' }, completes: record, selection: record.machineId });
      return;
    }
    if (type === 'service') setServiceDates({
      serviceDate: record.serviceDate ?? todayInIndia(),
      nextServiceDate: record.nextServiceDate ?? '',
    });
    const defaultServiceMachine = record.machineId ?? (machineId && machineId !== 'all' && activeMachines.some((m) => m._id === machineId) ? machineId : '');
    setEditor({
      type, record, completes: null,
      selection: type === 'schedule' ? record._id : type === 'service' ? defaultServiceMachine : '',
    });
  };
  const selectMachine = (id) => {
    setMachineId(id);
    saveView('machinery-service-machine', id);
  };
  const changeTab = (name) => {
    setTab(name);
    saveView(tabKey, name);
    setNotice('');
  };
  const openServiceForMachine = (id) => {
    selectMachine(id);
    setServiceDateFilter('');
    changeTab('Service');
  };

  async function toggleNextServiceDone(entry, done) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('machinery/services/' + encodeURIComponent(entry._id) + '/next-done', 'PATCH', { done });
      setNotice(done ? 'Next service marked done.' : 'Next service marked pending.');
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const { type, record, selection } = editor;
    setBusy(true);
    setFormError('');
    try {
      if (type === 'machine') {
        if (!machineDates.purchaseDate) throw new Error('Select a purchase date.');
        const { oilingStart, ...coverageDates } = machineDates;
        const payload = { ...Object.fromEntries(fields.filter(([, , type]) => type !== 'date')
          .map(([key]) => [key, values.get(key)])), ...coverageDates, ...(oilingStart && { oilingStart }) };
        payload.price = Number(values.get('price'));
        payload.invoice = await readFile(values.get('file'));
        await api('machinery/machines' + (record._id ? '/' + encodeURIComponent(record._id) : ''), record._id ? 'PUT' : 'POST', payload);
      } else if (type === 'service') {
        if (!selection) throw new Error('Select a machine.');
        if (!serviceDates.serviceDate) throw new Error('Select a valid service date.');
        const description = String(values.get('description') ?? '').trim();
        if (!description) throw new Error('Enter what service was done.');
        if (serviceDates.nextServiceDate && serviceDates.nextServiceDate < serviceDates.serviceDate) {
          throw new Error('Next service date must be on or after the service date.');
        }
        const costRaw = values.get('cost');
        await api('machinery/services' + (record._id ? '/' + encodeURIComponent(record._id) : ''), record._id ? 'PUT' : 'POST', {
          machineId: selection,
          serviceDate: serviceDates.serviceDate,
          nextServiceDate: serviceDates.nextServiceDate || '',
          description,
          vendor: values.get('vendor'),
          cost: costRaw === '' || costRaw == null ? 0 : Number(costRaw),
          ...(editor.completes?._id && { completesServiceId: editor.completes._id }),
        });
      } else if (type === 'deleteService') {
        await api('machinery/services/' + encodeURIComponent(record._id), 'DELETE');
      } else if (type === 'delete') {
        await api('machinery/machines/' + encodeURIComponent(record._id), 'DELETE');
      } else if (type === 'schedule') {
        await api('machinery/machines/' + encodeURIComponent(selection) + '/oiling-start', 'PUT', { oilingStart: scheduleDate });
      } else {
        await api('machinery/oiling', 'POST', { machineId: record.machineId, dueDate: record.dueDate, photo: await readFile(values.get('file')) });
      }
      setEditor(null);
      const notices = {
        delete: 'Machine deleted.', deleteService: 'Service record deleted.',
        service: editor.completes ? 'Service logged and due task marked done.' : (record._id ? 'Service record updated.' : 'Service record added.'),
        schedule: 'Oiling schedule updated.', oil: 'Oiling marked complete.',
      };
      setNotice(notices[type] ?? 'Saved.');
      try {
        await load();
      } catch (failure) {
        setError(failure.message);
      }
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const selected = machineId || readView('machinery-service-machine', ['all', ...historyOptions.map((option) => option.value)], 'all');
  const activeIds = new Set(activeMachines.map((machine) => machine._id));

  const openOilingTasks = onOpenTasks && <button className="primary" type="button" onClick={onOpenTasks}>{tr('Open oiling tasks')}</button>;
  const editOilingSchedule = canEdit && activeMachines.length > 0 &&
    <IconActionButton action="edit" label={tr('Edit oiling schedule')} onClick={() => open('schedule', activeMachines[0])} />;

  function machineTitle(machine) {
    const expanded = expandedMachineDetailsId === machine._id;
    return <>
      <strong>{machine.name}</strong>
      <small className="flavour-row-meta">{machine.model} · S/N {machine.serial}</small>
      {admin && <small className="flavour-row-meta machine-oiling-start">{tr('Oiling starts {date}', { date: date(machine.oilingStart ?? machine.addedOn) })}</small>}
      <button type="button" className="machine-details-toggle" aria-expanded={expanded}
        aria-label={tr(expanded ? 'Hide details for {name}' : 'View details for {name}', { name: machine.name })}
        onClick={() => setExpandedMachineDetailsId(expanded ? null : machine._id)}>
        {tr(expanded ? 'Hide details' : 'View details')}
      </button>
    </>;
  }

  const [deleteMachineBefore, deleteMachineAfter] = tr('Delete {name} from the machine list and stop its oiling schedule? Its service history will stay available.', { name: '\0' }).split('\0');
  const [deleteServiceBefore, deleteServiceAfter] = tr('Delete the service record for {name}?', { name: '\0' }).split('\0');
  const [firstOilingBefore, firstOilingAfter] = tr('First oiling due on {date}, then every 7 days.', { date: '\0' }).split('\0');

  return <div className="machinery-page">
    <PageHeader title={tr(admin ? 'Machinery Management' : 'Machinery')}>
      {data && canCreate && tab === 'Machines' && <button className="primary" onClick={() => open('machine')}><span aria-hidden="true">+ </span>{tr('Add machine')}</button>}
      {data && admin && tab === 'Service' && activeMachines.length > 0 &&
        <button className="primary" onClick={() => open('service')}><span aria-hidden="true">+ </span>{tr('Add service')}</button>}
    </PageHeader>
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {notice && <p role="status">{tr(notice)}</p>}
    {!data && !error && <p>{tr('Loading machinery…')}</p>}
    {data && <>
      {!admin && <div className="team-operation-grid" aria-label={tr('Machinery work')}>
        <button type="button" className="card team-operation-card" onClick={() => {
          setOilingQuery(''); setOilingDueDate(''); setOilingFilter('Due today'); setOilingPage(1);
          changeTab('Weekly Oiling');
        }}>
          <span>{tr('Oiling due today')}</span><strong>{tasks.filter((task) => !task.missed).length}</strong>
        </button>
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Service')}>
          <span>{tr('Next services due')}</span><strong>{services.filter((s) => !s.nextServiceDone && s.nextServiceDate && s.nextServiceDate <= today && activeIds.has(s.machineId)).length}</strong>
        </button>
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Machines')}>
          <span>{tr('Active machines')}</span><strong>{activeMachines.length}</strong>
        </button>
      </div>}
      <nav className="team-views machinery-views" aria-label={tr('Machinery views')}>
        {visibleTabs.map((name) => <button type="button" key={name} aria-pressed={name === tab}
          className={name === tab ? 'primary' : ''} onClick={() => changeTab(name)}>{tr(tabLabels[name])}</button>)}
      </nav>
      <section className={tab === 'Machines' ? 'card production-directory machine-directory' : tab === 'Service' ? 'machine-service-layout-wrap' : 'card'} aria-label={tr(tabLabels[tab])}>
        {tab === 'Machines' && <>
          <div className="production-directory-heading machine-directory-toolbar">
            <h2>{machineSearch ? tr('{shown} of {total} machines', { shown: listedMachines.length, total: activeMachines.length })
              : `${activeMachines.length} ${tr(activeMachines.length === 1 ? 'machine' : 'machines')}`}</h2>
            <input type="search" aria-label={tr('Search machines')} placeholder={tr('Search name, model, serial or supplier')}
              value={machineQuery} onChange={(event) => setMachineQuery(event.target.value)} />
          </div>
          {admin ? <Records tableClass="machine-directory-table" headings={[tr('Machine'), tr('Purchase'), tr('Coverage'), tr('Invoice'), tr('Actions')]}
          rows={listedMachines.map((machine) => [machine._id,
            machineTitle(machine),
            <>{machine.supplier}<small className="flavour-row-meta">{date(machine.purchaseDate)} · {money(machine.price)}</small></>,
            machine.warrantyEnd || machine.guaranteeEnd ? <>
              {machine.warrantyEnd && <div>{tr('Warranty {date}', { date: date(machine.warrantyEnd) })}</div>}
              {machine.guaranteeEnd && <div>{tr('Guarantee {date}', { date: date(machine.guaranteeEnd) })}</div>}
            </> : null,
            machine.hasInvoice ? attachment('invoice', machine._id, tr('View invoice')) : null,
            <MaterialActions label={machine.name} viewTitle={tr('Service')} onHistory={() => openServiceForMachine(machine._id)}
              onEdit={canEdit ? () => open('machine', machine) : undefined}
              onDelete={canDelete ? () => open('delete', machine) : undefined} />,
          ])} message={tr(activeMachines.length ? 'No machines match your search.' : 'No machines have been added.')} /> :
            <Records tableClass="machine-directory-table" headings={[tr('Machine'), tr('Oiling starts'), tr('Actions')]}
              rows={listedMachines.map((machine) => [machine._id,
                machineTitle(machine),
                date(machine.oilingStart ?? machine.addedOn),
                <MaterialActions label={machine.name} onHistory={() => openServiceForMachine(machine._id)}
                  onEdit={canEdit ? () => open('machine', machine) : undefined}
                  onDelete={canDelete ? () => open('delete', machine) : undefined} />,
              ])} message={tr(activeMachines.length ? 'No machines match your search.' : 'No machines have been added.')} />}
        </>}
        {tab === 'Weekly Oiling' && <>
          <div className={admin ? undefined : 'team-oiling-toolbar'}>
          <div className="production-actions weekly-oiling-actions">
            <input type="search" aria-label={tr('Search machines by name, model or serial number')} value={oilingQuery}
              placeholder={tr('Search machines')} onChange={(event) => { setOilingQuery(event.target.value); setOilingPage(1); }} />
            {admin && openOilingTasks}
            {admin && editOilingSchedule}
          </div>
          <div className="oiling-toolbar weekly-oiling-filters">
            <Dropdown label={tr('Status')} value={oilingFilter} options={oilingFilterOptions}
              onChange={(value) => { setOilingFilter(value); setOilingPage(1); }} />
            <ExpiryCalendar label={tr('Next oiling date')} value={oilingDueDate} todayValue={today}
              onChange={(value) => { setOilingDueDate(value); setOilingPage(1); }} />
            {oilingDueDate && <button type="button" className="oiling-clear-date" onClick={() => { setOilingDueDate(''); setOilingPage(1); }}>
              {tr('Clear date filter')}
            </button>}
          </div>
          {!admin && (openOilingTasks || editOilingSchedule) && <div className="actions team-oiling-tools">
            {editOilingSchedule}
            {openOilingTasks}
          </div>}
          </div>
          <Records tableClass="weekly-oiling-table" headings={[tr('Machine'), tr('Next oiling date'), tr('Status'), tr('Missed tasks'), tr('Actions')]}
            rows={shownOilingRows.map(({ machine, current, missed, status, nextDue }) => [machine._id,
              <button type="button" className="oiling-expand" aria-expanded={expandedOilingId === machine._id}
                aria-controls={expandedOilingId === machine._id ? 'oiling-history-' + machine._id : undefined}
                onClick={() => toggleOilingHistory(machine._id)}>
                <span className="oiling-expand-arrow" aria-hidden="true">›</span>
                <span><strong>{machine.name}</strong><small className="flavour-row-meta">{machine.model} / S/N {machine.serial}</small></span>
              </button>,
              nextDue ? <strong>{date(nextDue)}</strong> : null,
              current ? <span className="pill material-expiry-summary">{tr('Pending · Due today')}</span> : tr(status),
              missed.length ? <button type="button" className="oiling-missed-link" onClick={() => toggleOilingHistory(machine._id)}>
                {tr('{count} missed', { count: missed.length })}</button> : null,
              <MaterialActions label={machine.name} editTitle={tr('Edit schedule')} deleteTitle={tr('Delete machine')}
                onDone={canOil && current ? () => open('oil', current) : undefined}
                onEdit={canEdit ? () => open('schedule', machine) : undefined}
                onDelete={canDelete ? () => open('delete', machine) : undefined} />,
            ])}
            expandedRow={expandedMachine ? { id: expandedMachine._id, content: <section className="oiling-history-panel"
              id={'oiling-history-' + expandedMachine._id} aria-label={tr('{name} oiling history', { name: expandedMachine.name })}>
              <h3>{tr('Oiling history')}</h3>
              {expandedHistory.length ? <ul>{expandedHistory.map((task) => <li key={task._id ?? task.id}>
                <strong>{tr('Due {date}', { date: date(task.dueDate) })}</strong>
                <span>{tr(task.completedAt ? task.late ? 'Completed late' : 'Completed' : task.missed ? 'Missed' : 'Due today')}</span>
                {task.completedAt ? <>
                  <span>{timestamp.format(new Date(task.completedAt))} · {task.completedBy}</span>
                  {attachment('oiling', task._id, tr('Completion photo'))}
                </> : canOil && <MaterialActions label={expandedMachine.name + ' · ' + date(task.dueDate)}
                  onDone={() => open('oil', task)} />}
              </li>)}</ul> : <p className="muted">{tr('No oiling entries yet. Next due {date}.', { date: date(expandedMachine.nextOilingDue ?? expandedMachine.oilingStart ?? expandedMachine.addedOn) })}</p>}
            </section> } : undefined}
            message={tr(activeMachines.length ? 'No machines match your filters.' : 'Add a machine to set its oiling schedule.')} />
          {oilingPageCount > 1 && <nav className="oiling-pagination" aria-label={tr('Machine pages')}>
            <span>{tr('Page {page} of {total} / {count} machines', { page: visibleOilingPage, total: oilingPageCount, count: oilingRows.length })}</span>
            <div className="production-actions">
              <button type="button" disabled={visibleOilingPage === 1} onClick={() => setOilingPage(visibleOilingPage - 1)}>{tr('Previous')}</button>
              <button type="button" disabled={visibleOilingPage === oilingPageCount} onClick={() => setOilingPage(visibleOilingPage + 1)}>{tr('Next')}</button>
            </div>
          </nav>}
        </>}
        {tab === 'Service' && <ServicePage services={services} today={today} options={historyOptions}
          activeIds={activeIds} subjectName={machineName} selected={selected} onSelect={selectMachine}
          serviceDateFilter={serviceDateFilter} setServiceDateFilter={setServiceDateFilter}
          busy={busy} showActions={admin} onEdit={canEdit ? (entry) => open('service', entry) : undefined}
          onDelete={canDelete ? (entry) => open('deleteService', entry) : undefined}
          onComplete={canEdit ? (entry) => open('completeService', entry) : undefined}
          onReopen={(entry) => toggleNextServiceDone(entry, false)} />}
      </section>
    </>}
    {editor && <Dialog title={tr({
      machine: editor.record._id ? 'Edit machine' : 'Add machine',
      service: editor.completes ? 'Complete & log service' : (editor.record._id ? 'Edit service' : 'Add service'),
      oil: 'Complete weekly oiling',
      schedule: 'Edit oiling schedule',
      delete: 'Delete machine?',
      deleteService: 'Delete service record?',
    }[editor.type])}
      busy={busy} onDismiss={() => setEditor(null)} className="team-member-dialog production-dialog machinery-dialog">
      <form onSubmit={save}>
        <div className="dialog-body production-form">
          {editor.type === 'delete' && <p>
            {deleteMachineBefore}<strong>{editor.record.name}</strong>{deleteMachineAfter}
          </p>}
          {editor.type === 'deleteService' && <p>{deleteServiceBefore}<strong>{machineName(editor.record.machineId)}</strong>{deleteServiceAfter}</p>}
          {editor.type === 'service' && <ServiceFields record={editor.record} completes={editor.completes}
            selection={editor.selection} onSelect={(selection) => setEditor((current) => ({ ...current, selection }))}
            options={machineOptions} subjectName={machineName} today={todayInIndia()}
            serviceDates={serviceDates} setServiceDates={setServiceDates} busy={busy} />}
          {editor.type === 'machine' && <div className="machinery-fields">
            {fields.filter(([key]) => key !== 'oilingStart').map(([key, label, type]) => type === 'date'
              ? <ExpiryCalendar key={key} label={tr(label)}
                  value={machineDates[key]} todayValue={todayInIndia()} required={key === 'purchaseDate'} disabled={busy}
                  onChange={(value) => setMachineDates((current) => ({ ...current, [key]: value }))} />
              : <label key={key}>{tr(label)}<input name={key} defaultValue={editor.record[key] ?? ''} required maxLength={200} /></label>)}
            <label>{tr('Purchase price')}<input type="number" name="price" min="0" max="1000000000" step="0.01" required defaultValue={editor.record.price} /></label>
            <label className="machinery-invoice">{tr(editor.record.hasInvoice ? 'Replace invoice' : 'Invoice')}<input name="file" type="file" accept={photoTypes + ',application/pdf'} /></label>
          </div>}
          {editor.type === 'oil' && <>
            <p>{machineName(editor.record.machineId)} · {tr('Due {date}', { date: date(editor.record.dueDate) })}</p>
            <label>{tr('Completion photo')}<input type="file" name="file" accept={photoTypes} required /></label>
          </>}
          {editor.type === 'schedule' && <>
            <Dropdown label={tr('Machine')} value={editor.selection} options={machineOptions} disabled={busy}
              onChange={(id) => open('schedule', machines.find((machine) => machine._id === id))} />
            <ExpiryCalendar label={tr('Oiling start date')} value={scheduleDate} required disabled={busy} onChange={setScheduleDate} />
            {scheduleDate && <p aria-live="polite">{firstOilingBefore}<strong>{date(scheduleDate)}</strong>{firstOilingAfter}</p>}
          </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={['delete', 'deleteService'].includes(editor.type)} disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          {editor.type === 'service' && editor.completes && <button type="button" disabled={busy}
            onClick={async () => {
              const target = editor.completes;
              setEditor(null);
              await toggleNextServiceDone(target, true);
            }}>{tr('Mark done only')}</button>}
          {['delete', 'deleteService'].includes(editor.type)
            ? <IconActionButton action="delete" type="submit" label={tr(editor.type === 'deleteService' ? 'Delete service record' : 'Delete machine')} disabled={busy} aria-busy={busy} />
            : <button type="submit" className="primary" disabled={busy}>
                {busy ? tr('Saving…') : tr(editor.type === 'service' && editor.completes ? 'Save & mark done' : 'Save')}
              </button>}
        </footer>
      </form>
    </Dialog>}
  </div>;
}
