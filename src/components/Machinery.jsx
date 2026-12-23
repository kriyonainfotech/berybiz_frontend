import { Fragment, useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import { CameraCapture } from './RoFilter.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';
import { apiUrl } from '../api.js';
import { formatMaterialDate } from './materialDate.js';
import { trStatic, useLanguage } from '../i18n/index.jsx';

const tabLabels = {
  Machines: 'Machines',
  'Fault Reports': 'Fault reports',
  'Weekly Oiling': 'Weekly oiling',
  Reminders: 'Reminders',
  'Service History': 'Service history',
  'Repair Expenses': 'Repair expenses',
};
const tabs = Object.keys(tabLabels);
const teamTabs = ['Weekly Oiling', 'Fault Reports', 'Machines', 'Service History'];
const statuses = ['Open', 'In repair', 'Fixed'];
const oilingFilters = ['All machines', 'Due today', 'Missed', 'Scheduled'];
const oilingPageSize = 10;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const timestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const indiaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const date = (value) => value ? formatMaterialDate(value) : '—';
const fields = [
  ['name', 'Machine name'], ['model', 'Model'], ['serial', 'Serial number'], ['supplier', 'Supplier'],
  ['purchaseDate', 'Purchase date', 'date'], ['warrantyEnd', 'Warranty end', 'date'],
  ['guaranteeEnd', 'Guarantee end', 'date'],
  ['oilingStart', 'Oiling start date', 'date'],
];
const todayInIndia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });

const photoTypes = 'image/jpeg,image/png,image/webp';
const empty = { machines: [], faults: [], tasks: [], completed: [], expiries: [], expenses: [] };

function readFile(file) {
  if (!file?.size) return Promise.resolve(undefined);
  if (file.size > 2 * 1024 * 1024) return Promise.reject(new Error(trStatic('Choose a file up to 2 MB.')));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(trStatic('The file could not be read.')));
    reader.readAsDataURL(file);
  });
}

function Records({ headings, rows, message, expandedRow, tableClass = '' }) {
  if (!rows.length) return <p className="muted">{message}</p>;
  return <div className="material-table-wrap"><table className={`material-table mobile-record-table ${tableClass}`}>
    <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
    <tbody>{rows.map(([id, ...cells]) => <Fragment key={id}>
      <tr>{cells.map((cell, index) =>
        <td key={headings[index]} data-label={headings[index]} data-empty={cell == null ? true : undefined}
          className={index === 0 ? 'mobile-record-title' : undefined}>{cell ?? '—'}</td>
      )}</tr>
      {expandedRow?.id === id && <tr className="oiling-history-row">
        <td colSpan={headings.length}>{expandedRow.content}</td>
      </tr>}
    </Fragment>)}</tbody>
  </table></div>;
}

export default function Machinery({ api, Dialog, admin, actions, onOpenTasks, readOnly = false }) {
  const { tr, translateMessage } = useLanguage();
  const statusOptions = statuses.map((status) => ({ value: status, label: tr(status) }));
  const oilingFilterOptions = oilingFilters.map((label) => ({ label: tr(label), value: label }));
  const [data, setData] = useState(null);
  const visibleTabs = admin ? tabs : teamTabs;
  const tabKey = admin ? 'machinery-tab' : 'team-machinery-tab';
  const [savedTab, setTab] = useState(() => readView(tabKey, visibleTabs, visibleTabs[0]));
  const tab = visibleTabs.includes(savedTab) ? savedTab : visibleTabs[0];
  const [machineId, setMachineId] = useState('');
  const [repairMachineId, setRepairMachineId] = useState('');
  const [expandedOilingId, setExpandedOilingId] = useState('');
  const [historyDate, setHistoryDate] = useState('');
  const [historyMonth, setHistoryMonth] = useState('');
  const [editor, setEditor] = useState(null);
  const [machineDates, setMachineDates] = useState({});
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

  const { machines, faults, tasks, completed, expiries, expenses, canOil, paymentAccounts = [] } = data ?? empty;
  const activeMachines = machines.filter((machine) => !machine.archived);
  const machineSearch = machineQuery.trim().toLowerCase();
  const listedMachines = activeMachines.filter((machine) => [machine.name, machine.model, machine.serial, machine.supplier]
    .some((value) => value?.toLowerCase().includes(machineSearch)));
  const machineOptions = activeMachines.map((machine) => ({ value: machine._id, label: machine.name + ' · ' + machine.serial }));
  const historyOptions = [...machineOptions, ...machines.filter((machine) => machine.archived).map((machine) => ({
    value: machine._id, label: machine.name + ' · ' + machine.serial + ' ' + tr('(Deleted)'),
  }))];
  const repairTotals = new Map();
  for (const expense of expenses) {
    repairTotals.set(expense.machineId, (repairTotals.get(expense.machineId) ?? 0) + Math.round(expense.repairCost * 100));
  }
  const repairOptions = historyOptions.filter((option) => repairTotals.has(option.value));
  const repairSelection = repairOptions.some((option) => option.value === repairMachineId) ? repairMachineId : '';
  const visibleExpenses = repairSelection ? expenses.filter((expense) => expense.machineId === repairSelection) : expenses;
  const machineName = (id) => machines.find((machine) => machine._id === id)?.name ?? tr('Machine');
  const canCreate = admin || actions.includes('create');
  const canReportFault = !readOnly && (admin || actions.includes('view'));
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
    setEditor({ type, record, selection: type === 'repair' ? record.status : type === 'schedule' ? record._id : '',
      paymentAccountId: record.repairPayment?.accountId ?? '' });
  };
  const selectMachine = (id) => {
    setMachineId(id);
    saveView('machinery-history-machine', id);
  };
  const changeTab = (name) => {
    setTab(name);
    saveView(tabKey, name);
    setNotice('');
  };
  const history = (id) => {
    selectMachine(id);
    setHistoryDate('');
    setHistoryMonth('');
    changeTab('Service History');
  };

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
      } else if (type === 'delete') {
        await api('machinery/machines/' + encodeURIComponent(record._id), 'DELETE');
      } else if (type === 'deleteFault') {
        await api('machinery/faults/' + encodeURIComponent(record._id), 'DELETE', { revision: record.revision ?? 0 });
      } else if (type === 'fault') {
        if (!selection) throw new Error('Select a machine.');
        await api('machinery/faults', 'POST', {
          machineId: selection, problem: values.get('problem'), photo: admin ? await readFile(values.get('file')) : editor.photo,
        });
      } else if (type === 'repair') {
        await api('machinery/faults/' + encodeURIComponent(record._id), 'PUT', {
          status: selection, repairCost: Number(values.get('repairCost')), revision: record.revision ?? 0,
          paymentAccountId: editor.paymentAccountId, problem: values.get('problem'),
        });
      } else if (type === 'schedule') {
        await api('machinery/machines/' + encodeURIComponent(selection) + '/oiling-start', 'PUT', { oilingStart: scheduleDate });
      } else {
        await api('machinery/oiling', 'POST', { machineId: record.machineId, dueDate: record.dueDate, photo: await readFile(values.get('file')) });
      }
      setEditor(null);
      const notices = { delete: 'Machine deleted.', deleteFault: 'Fault report deleted.', schedule: 'Oiling schedule updated.', oil: 'Oiling marked complete.' };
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

  const selected = machineId || readView('machinery-history-machine', ['all', ...historyOptions.map((option) => option.value)], 'all');
  const service = [
    ...faults.flatMap((fault) => fault.history.map((entry, index) => ({
      id: fault._id + ':' + index, at: entry.at, type: tr(index ? 'Fault update' : 'Fault reported'), by: entry.by,
      machineId: fault.machineId,
      details: (entry.problem ?? fault.originalProblem ?? fault.problem) + ' · ' + tr(entry.status) + (entry.repairCost ? ' · ' + money(entry.repairCost) : ''),
      file: fault.hasPhoto && attachment('fault', fault._id, tr('Fault photo')),
    }))),
    ...completed.map((task) => ({
      id: task._id + ':' + task.machineId, at: task.completedAt, type: tr('Weekly oiling'), by: task.completedBy,
      machineId: task.machineId,
      details: tr('Due {date}', { date: date(task.dueDate) }) + (task.late ? ' · ' + tr('Completed late') : ''),
      file: attachment('oiling', task._id, tr('Completion photo')),
    })),
  ].map((entry) => ({ ...entry, day: indiaDay.format(new Date(entry.at)) }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const historyMonths = [...new Set([today.slice(0, 7), ...service.map((entry) => entry.day.slice(0, 7))])].sort().reverse();
  const filteredHistory = service.filter((entry) =>
    (selected === 'all' || entry.machineId === selected) &&
    (!historyDate || entry.day === historyDate) &&
    (!historyMonth || entry.day.startsWith(historyMonth + '-')));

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
  const [deleteFaultBefore, deleteFaultAfter] = tr('Delete the fault report for {name}?', { name: '\0' }).split('\0');
  const [firstOilingBefore, firstOilingAfter] = tr('First oiling due on {date}, then every 7 days.', { date: '\0' }).split('\0');

  return <div className="machinery-page">
    <PageHeader title={tr(admin ? 'Machinery Management' : 'Machinery')}>
      {data && canCreate && tab === 'Machines' && <button className="primary" onClick={() => open('machine')}><span aria-hidden="true">+ </span>{tr('Add machine')}</button>}
      {data && canReportFault && (tab === 'Fault Reports' || !admin) && <button className="primary" disabled={!activeMachines.length} onClick={() => open('fault')}>{tr('Report fault')}</button>}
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
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Fault Reports')}>
          <span>{tr('Unresolved faults')}</span><strong>{faults.filter((fault) => fault.status !== 'Fixed').length}</strong>
        </button>
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Machines')}>
          <span>{tr('Active machines')}</span><strong>{activeMachines.length}</strong>
        </button>
      </div>}
      <nav className="team-views machinery-views" aria-label={tr('Machinery views')}>
        {visibleTabs.map((name) => <button type="button" key={name} aria-pressed={name === tab}
          className={name === tab ? 'primary' : ''} onClick={() => changeTab(name)}>{tr(tabLabels[name])}</button>)}
      </nav>
      <section className={tab === 'Machines' ? 'card production-directory machine-directory' : 'card'} aria-label={tr(tabLabels[tab])}>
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
            <MaterialActions label={machine.name} onHistory={() => history(machine._id)}
              onEdit={canEdit ? () => open('machine', machine) : undefined}
              onDelete={canDelete ? () => open('delete', machine) : undefined} />,
          ])} message={tr(activeMachines.length ? 'No machines match your search.' : 'No machines have been added.')} /> :
            <Records tableClass="machine-directory-table" headings={[tr('Machine'), tr('Oiling starts'), tr('Actions')]}
              rows={listedMachines.map((machine) => [machine._id,
                machineTitle(machine),
                date(machine.oilingStart ?? machine.addedOn),
                <MaterialActions label={machine.name} onHistory={() => history(machine._id)}
                  onEdit={canEdit ? () => open('machine', machine) : undefined}
                  onDelete={canDelete ? () => open('delete', machine) : undefined} />,
              ])} message={tr(activeMachines.length ? 'No machines match your search.' : 'No machines have been added.')} />}
        </>}
        {tab === 'Fault Reports' && <Records headings={[tr('Machine and problem'), tr('Reported by'), tr('Status'), ...(admin ? [tr('Repair cost')] : []), tr('Photo'), tr('Actions')]}
          rows={faults.map((fault) => [fault._id,
            <><strong>{machineName(fault.machineId)}</strong><div style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{fault.problem}</div></>,
            <>{fault.reportedBy}<small className="flavour-row-meta">{timestamp.format(new Date(fault.reportedAt))}</small></>,
            tr(fault.status), ...(admin ? [money(fault.repairCost)] : []), fault.hasPhoto ? attachment('fault', fault._id, tr('View photo')) : '—',
            <MaterialActions label={machineName(fault.machineId) + ' ' + tr('fault')}
              onEdit={canEdit ? () => open('repair', fault) : undefined}
              onDelete={canDelete && !fault.repairPayment ? () => open('deleteFault', fault) : undefined} />,
          ])} message={tr('No faults have been reported.')} />}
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
        {tab === 'Reminders' && <>
          <section className="machine-reminder-group">
          <h2>{tr('Warranty and guarantee')}</h2>
          <Records tableClass="machine-detail-table" headings={[tr('Machine'), tr('Coverage'), tr('End date'), tr('Status')]}
            rows={expiries.map((item) => [item.machineId + item.type, machineName(item.machineId), tr(item.type),
              date(item.date), tr(item.expired ? 'Expired' : 'Expires within 30 days'),
            ])} message={tr('No coverage has expired or is due to expire within 30 days.')} />
          </section>
          {admin && <section className="machine-reminder-group"><h2>{tr('Missed oiling')}</h2>
            <Records tableClass="machine-detail-table missed-oiling-table" headings={[tr('Machine'), tr('Due date')]}
            rows={[
              ...tasks.filter((task) => task.missed).map((task) => [task.id, machineName(task.machineId), date(task.dueDate)]),
              ...(data.assignedOverdue ?? []).map((task) => [task._id, task.machinesCovered?.length
                ? task.title : machineName(task.machineId), date(task.dueDate)]),
            ]}
            message={tr('No outstanding missed oiling tasks.')} /></section>}
        </>}
        {tab === 'Service History' && <>
          <div className="oiling-toolbar service-history-toolbar">
            <Dropdown label={tr('Machine')} value={selected} options={[{ value: 'all', label: tr('All machines') }, ...historyOptions]} onChange={selectMachine} />
            <ExpiryCalendar label={tr('Activity date')} value={historyDate} todayValue={today} max={today}
              onChange={(value) => { setHistoryDate(value); if (value) setHistoryMonth(''); }} />
            <Dropdown ariaLabel={tr('Month')} value={historyMonth} onChange={(value) => { setHistoryMonth(value); if (value) setHistoryDate(''); }}
              options={[{ value: '', label: tr('All months') }, ...historyMonths.map((month) => ({
                value: month, label: monthLabel.format(new Date(month + '-01T00:00:00Z')),
              }))]} />
            {(selected !== 'all' || historyDate || historyMonth) && <button type="button" className="oiling-clear-date"
              onClick={() => { selectMachine('all'); setHistoryDate(''); setHistoryMonth(''); }}>{tr('Clear filters')}</button>}
          </div>
          <Records tableClass={'machine-detail-table service-history-table' + (admin ? '' : ' team-service-history-table')}
            headings={[tr('Date'), tr('Machine'), tr('Activity'), tr('By'), tr('Details'), tr('Attachment')]}
            rows={filteredHistory.map((entry) => [entry.id, timestamp.format(new Date(entry.at)), machineName(entry.machineId),
              entry.type, entry.by, entry.details, entry.file || null])}
            message={tr(service.length ? 'No service activity matches your filters.' : 'No service activity recorded.')} />
        </>}
        {tab === 'Repair Expenses' && <>
          <div className="machine-directory-toolbar repair-expenses-summary">
            <h2>{tr('Repair costs by machine')}</h2>
            <strong>{tr('Total')} {money([...repairTotals.values()].reduce((total, cost) => total + cost, 0) / 100)}</strong>
          </div>
          <Records tableClass="machine-detail-table repair-totals-table" headings={[tr('Machine'), tr('Repair cost'), tr('Actions')]}
            rows={repairOptions.map((option) => [option.value, option.label, money((repairTotals.get(option.value) ?? 0) / 100),
              <MaterialActions label={option.label} viewTitle={tr('View repair records')} onView={() => setRepairMachineId(option.value)} />,
            ])} message={tr('No repair expenses have been recorded.')} />
          {repairOptions.length > 0 && <>
            <div className="oiling-toolbar">
              <Dropdown label={tr('Repair records')} value={repairSelection}
                options={[{ value: '', label: tr('All machines') }, ...repairOptions]} onChange={setRepairMachineId} />
            </div>
            <Records tableClass="machine-detail-table repair-records-table" headings={[tr('Machine'), tr('Fault'), tr('Expense date'), tr('Cost'), tr('Payment account')]}
            rows={visibleExpenses.map((fault) => [fault._id, machineName(fault.machineId), fault.problem, date(fault.expenseDate), money(fault.repairCost),
              fault.repairPayment ? fault.repairPayment.accountName + ' · ' + date(fault.repairPayment.day) : tr('Unpaid')])}
            message={tr(repairSelection ? 'No repair expenses recorded for this machine.' : 'No repair expenses have been recorded.')} />
          </>}
        </>}
      </section>
    </>}
    {editor && <Dialog title={tr({ machine: editor.record._id ? 'Edit machine' : 'Add machine', fault: 'Report fault',
      repair: 'Edit fault report', oil: 'Complete weekly oiling', schedule: 'Edit oiling schedule',
      delete: 'Delete machine?', deleteFault: 'Delete fault report?' }[editor.type])}
      busy={busy} onDismiss={() => setEditor(null)} className="team-member-dialog production-dialog machinery-dialog">
      <form onSubmit={save}>
        <div className="dialog-body production-form">
          {editor.type === 'delete' && <p>
            {deleteMachineBefore}<strong>{editor.record.name}</strong>{deleteMachineAfter}
          </p>}
          {editor.type === 'deleteFault' && <p>{deleteFaultBefore}<strong>{machineName(editor.record.machineId)}</strong>{deleteFaultAfter}</p>}
          {editor.type === 'machine' && <div className="machinery-fields">
            {fields.filter(([key]) => key !== 'oilingStart').map(([key, label, type]) => type === 'date'
              ? <ExpiryCalendar key={key} label={tr(label)}
                  value={machineDates[key]} todayValue={todayInIndia()} required={key === 'purchaseDate'} disabled={busy}
                  onChange={(value) => setMachineDates((current) => ({ ...current, [key]: value }))} />
              : <label key={key}>{tr(label)}<input name={key} defaultValue={editor.record[key] ?? ''} required maxLength={200} /></label>)}
            <label>{tr('Purchase price')}<input type="number" name="price" min="0" max="1000000000" step="0.01" required defaultValue={editor.record.price} /></label>
            <label className="machinery-invoice">{tr(editor.record.hasInvoice ? 'Replace invoice' : 'Invoice')}<input name="file" type="file" accept={photoTypes + ',application/pdf'} /></label>
          </div>}
          {editor.type === 'fault' && <>
            <Dropdown label={tr('Machine')} placeholder={tr('Select a machine')} value={editor.selection} options={machineOptions}
              disabled={busy} onChange={(selection) => setEditor((current) => ({ ...current, selection }))} />
            <label>{tr('Problem')}<textarea name="problem" rows={4} required maxLength={2000} /></label>
            {admin ? <label>{tr('Photo')}<input type="file" name="file" accept={photoTypes} /></label> :
              <CameraCapture photo={editor.photo} disabled={busy} label={tr('Live photo (optional)')}
                openLabel={tr('Take photo')} previewAlt={tr('Captured machine fault')}
                onPhoto={(photo) => setEditor((current) => ({ ...current, photo }))} />}
          </>}
          {editor.type === 'repair' && <>
            <label>{tr('Problem')}<textarea name="problem" rows={3} maxLength={2000} required defaultValue={editor.record.problem} /></label>
            <Dropdown label={tr('Status')} value={editor.selection} options={statusOptions}
              disabled={busy} onChange={(selection) => setEditor((current) => ({ ...current, selection }))} />
            <label>{tr('Repair cost')}<input type="number" name="repairCost" min="0" max="1000000000" step="0.01" required defaultValue={editor.record.repairCost} /></label>
            <Dropdown label={tr('Repair payment account')} value={editor.paymentAccountId} disabled={busy}
              options={[
                ...(editor.record.repairPayment ? [] : [{ value: '', label: tr('Unpaid') }]),
                ...paymentAccounts.map(({ id, name }) => ({ value: id, label: name })),
                ...(editor.record.repairPayment && !paymentAccounts.some(({ id }) => id === editor.record.repairPayment.accountId)
                  ? [{ value: editor.record.repairPayment.accountId, label: editor.record.repairPayment.accountName + ' ' + tr('(Deleted)') }] : []),
              ]} onChange={(paymentAccountId) => setEditor((current) => ({ ...current, paymentAccountId }))} />
            <p className="muted">{tr(paymentAccounts.length || editor.record.repairPayment
              ? 'Select the account used to pay the repair. The cost will appear under Accounts → Expense → Repairs.'
              : 'Add an account in Accounts before posting a repair payment.')}</p>
          </>}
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
          <button type="button" autoFocus={['delete', 'deleteFault'].includes(editor.type)} disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          {['delete', 'deleteFault'].includes(editor.type)
            ? <IconActionButton action="delete" type="submit" label={tr(editor.type === 'deleteFault' ? 'Delete fault report' : 'Delete machine')} disabled={busy} aria-busy={busy} />
            : <button type="submit" className="primary" disabled={busy}>{busy ? tr('Saving…') : tr('Save')}</button>}
        </footer>
      </form>
    </Dialog>}
  </div>;
}
