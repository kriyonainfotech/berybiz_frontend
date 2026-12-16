import { Fragment, useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import { CameraCapture } from './RoFilter.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';
import { apiUrl } from '../api.js';
import { formatMaterialDate } from './materialDate.js';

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
const oilingFilters = ['All machines', 'Due today', 'Missed', 'Scheduled'].map((label) => ({ label, value: label }));
const oilingPageSize = 10;
const statusOptions = statuses.map((status) => ({ value: status, label: status }));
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
  if (file.size > 2 * 1024 * 1024) return Promise.reject(new Error('Choose a file up to 2 MB.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The file could not be read.'));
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
    .some((value) => value.toLowerCase().includes(machineSearch)));
  const machineOptions = activeMachines.map((machine) => ({ value: machine._id, label: machine.name + ' · ' + machine.serial }));
  const historyOptions = [...machineOptions, ...machines.filter((machine) => machine.archived).map((machine) => ({
    value: machine._id, label: machine.name + ' · ' + machine.serial + ' (Deleted)',
  }))];
  const repairTotals = new Map();
  for (const expense of expenses) {
    repairTotals.set(expense.machineId, (repairTotals.get(expense.machineId) ?? 0) + Math.round(expense.repairCost * 100));
  }
  const repairOptions = historyOptions.filter((option) => repairTotals.has(option.value));
  const repairSelection = repairOptions.some((option) => option.value === repairMachineId) ? repairMachineId : '';
  const visibleExpenses = repairSelection ? expenses.filter((expense) => expense.machineId === repairSelection) : expenses;
  const machineName = (id) => machines.find((machine) => machine._id === id)?.name ?? 'Machine';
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
    [machine.name, machine.model, machine.serial].some((value) => value.toLowerCase().includes(oilingSearch)) &&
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
        await api('machinery/machines' + (record._id ? '/' + record._id : ''), record._id ? 'PUT' : 'POST', payload);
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
        await api('machinery/faults/' + record._id, 'PUT', {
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
      id: fault._id + ':' + index, at: entry.at, type: index ? 'Fault update' : 'Fault reported', by: entry.by,
      machineId: fault.machineId,
      details: (entry.problem ?? fault.originalProblem ?? fault.problem) + ' · ' + entry.status + (entry.repairCost ? ' · ' + money(entry.repairCost) : ''),
      file: fault.hasPhoto && attachment('fault', fault._id, 'Fault photo'),
    }))),
    ...completed.map((task) => ({
      id: task._id, at: task.completedAt, type: 'Weekly oiling', by: task.completedBy,
      machineId: task.machineId,
      details: 'Due ' + date(task.dueDate) + (task.late ? ' · Completed late' : ''),
      file: attachment('oiling', task._id, 'Completion photo'),
    })),
  ].map((entry) => ({ ...entry, day: indiaDay.format(new Date(entry.at)) }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const historyMonths = [...new Set([today.slice(0, 7), ...service.map((entry) => entry.day.slice(0, 7))])].sort().reverse();
  const filteredHistory = service.filter((entry) =>
    (selected === 'all' || entry.machineId === selected) &&
    (!historyDate || entry.day === historyDate) &&
    (!historyMonth || entry.day.startsWith(historyMonth + '-')));

  const openOilingTasks = onOpenTasks && <button className="primary" type="button" onClick={onOpenTasks}>Open oiling tasks</button>;
  const editOilingSchedule = canEdit && activeMachines.length > 0 &&
    <IconActionButton action="edit" label="Edit oiling schedule" onClick={() => open('schedule', activeMachines[0])} />;

  function machineTitle(machine) {
    const expanded = expandedMachineDetailsId === machine._id;
    return <>
      <strong>{machine.name}</strong>
      <small className="flavour-row-meta">{machine.model} · S/N {machine.serial}</small>
      {admin && <small className="flavour-row-meta machine-oiling-start">Oiling starts {date(machine.oilingStart ?? machine.addedOn)}</small>}
      <button type="button" className="machine-details-toggle" aria-expanded={expanded}
        aria-label={`${expanded ? 'Hide' : 'View'} details for ${machine.name}`}
        onClick={() => setExpandedMachineDetailsId(expanded ? null : machine._id)}>
        {expanded ? 'Hide details' : 'View details'}
      </button>
    </>;
  }

  return <div className="machinery-page">
    <PageHeader title={admin ? 'Machinery Management' : 'Machinery'}>
      {data && canCreate && tab === 'Machines' && <button className="primary" onClick={() => open('machine')}><span aria-hidden="true">+ </span>Add machine</button>}
      {data && canReportFault && (tab === 'Fault Reports' || !admin) && <button className="primary" disabled={!activeMachines.length} onClick={() => open('fault')}>Report fault</button>}
    </PageHeader>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!data && !error && <p>Loading machinery…</p>}
    {data && <>
      {!admin && <div className="team-operation-grid" aria-label="Machinery work">
        <button type="button" className="card team-operation-card" onClick={() => {
          setOilingQuery(''); setOilingDueDate(''); setOilingFilter('Due today'); setOilingPage(1);
          changeTab('Weekly Oiling');
        }}>
          <span>Oiling due today</span><strong>{tasks.filter((task) => !task.missed).length}</strong>
        </button>
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Fault Reports')}>
          <span>Unresolved faults</span><strong>{faults.filter((fault) => fault.status !== 'Fixed').length}</strong>
        </button>
        <button type="button" className="card team-operation-card" onClick={() => changeTab('Machines')}>
          <span>Active machines</span><strong>{activeMachines.length}</strong>
        </button>
      </div>}
      <nav className="team-views machinery-views" aria-label="Machinery views">
        {visibleTabs.map((name) => <button type="button" key={name} aria-pressed={name === tab}
          className={name === tab ? 'primary' : ''} onClick={() => changeTab(name)}>{tabLabels[name]}</button>)}
      </nav>
      <section className={tab === 'Machines' ? 'card production-directory machine-directory' : 'card'} aria-label={tabLabels[tab]}>
        {tab === 'Machines' && <>
          <div className="production-directory-heading machine-directory-toolbar">
            <h2>{machineSearch ? listedMachines.length + ' of ' : ''}{activeMachines.length} {activeMachines.length === 1 ? 'machine' : 'machines'}</h2>
            <input type="search" aria-label="Search machines" placeholder="Search name, model, serial or supplier"
              value={machineQuery} onChange={(event) => setMachineQuery(event.target.value)} />
          </div>
          {admin ? <Records tableClass="machine-directory-table" headings={['Machine', 'Purchase', 'Coverage', 'Invoice', 'Actions']}
          rows={listedMachines.map((machine) => [machine._id,
            machineTitle(machine),
            <>{machine.supplier}<small className="flavour-row-meta">{date(machine.purchaseDate)} · {money(machine.price)}</small></>,
            machine.warrantyEnd || machine.guaranteeEnd ? <>
              {machine.warrantyEnd && <div>Warranty {date(machine.warrantyEnd)}</div>}
              {machine.guaranteeEnd && <div>Guarantee {date(machine.guaranteeEnd)}</div>}
            </> : null,
            machine.hasInvoice ? attachment('invoice', machine._id, 'View invoice') : null,
            <MaterialActions label={machine.name} onHistory={() => history(machine._id)}
              onEdit={canEdit ? () => open('machine', machine) : undefined}
              onDelete={canDelete ? () => open('delete', machine) : undefined} />,
          ])} message={activeMachines.length ? 'No machines match your search.' : 'No machines have been added.'} /> :
            <Records tableClass="machine-directory-table" headings={['Machine', 'Oiling starts', 'Actions']}
              rows={listedMachines.map((machine) => [machine._id,
                machineTitle(machine),
                date(machine.oilingStart ?? machine.addedOn),
                <MaterialActions label={machine.name} onHistory={() => history(machine._id)}
                  onEdit={canEdit ? () => open('machine', machine) : undefined}
                  onDelete={canDelete ? () => open('delete', machine) : undefined} />,
              ])} message={activeMachines.length ? 'No machines match your search.' : 'No machines have been added.'} />}
        </>}
        {tab === 'Fault Reports' && <Records headings={['Machine and problem', 'Reported by', 'Status', ...(admin ? ['Repair cost'] : []), 'Photo', 'Actions']}
          rows={faults.map((fault) => [fault._id,
            <><strong>{machineName(fault.machineId)}</strong><div style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{fault.problem}</div></>,
            <>{fault.reportedBy}<small className="flavour-row-meta">{timestamp.format(new Date(fault.reportedAt))}</small></>,
            fault.status, ...(admin ? [money(fault.repairCost)] : []), fault.hasPhoto ? attachment('fault', fault._id, 'View photo') : '—',
            <MaterialActions label={machineName(fault.machineId) + ' fault'}
              onEdit={canEdit ? () => open('repair', fault) : undefined}
              onDelete={canDelete && !fault.repairPayment ? () => open('deleteFault', fault) : undefined} />,
          ])} message="No faults have been reported." />}
        {tab === 'Weekly Oiling' && <>
          <div className={admin ? undefined : 'team-oiling-toolbar'}>
          <div className="production-actions weekly-oiling-actions">
            <input type="search" aria-label="Search machines by name, model or serial number" value={oilingQuery}
              placeholder="Search machines" onChange={(event) => { setOilingQuery(event.target.value); setOilingPage(1); }} />
            {admin && openOilingTasks}
            {admin && editOilingSchedule}
          </div>
          <div className="oiling-toolbar weekly-oiling-filters">
            <Dropdown label="Status" value={oilingFilter} options={oilingFilters}
              onChange={(value) => { setOilingFilter(value); setOilingPage(1); }} />
            <ExpiryCalendar label="Next oiling date" value={oilingDueDate} todayValue={today}
              onChange={(value) => { setOilingDueDate(value); setOilingPage(1); }} />
            {oilingDueDate && <button type="button" className="oiling-clear-date" onClick={() => { setOilingDueDate(''); setOilingPage(1); }}>
              Clear date filter
            </button>}
          </div>
          {!admin && (openOilingTasks || editOilingSchedule) && <div className="actions team-oiling-tools">
            {editOilingSchedule}
            {openOilingTasks}
          </div>}
          </div>
          <Records tableClass="weekly-oiling-table" headings={['Machine', 'Next oiling date', 'Status', 'Missed tasks', 'Actions']}
            rows={shownOilingRows.map(({ machine, current, missed, status, nextDue }) => [machine._id,
              <button type="button" className="oiling-expand" aria-expanded={expandedOilingId === machine._id}
                aria-controls={expandedOilingId === machine._id ? 'oiling-history-' + machine._id : undefined}
                onClick={() => toggleOilingHistory(machine._id)}>
                <span className="oiling-expand-arrow" aria-hidden="true">›</span>
                <span><strong>{machine.name}</strong><small className="flavour-row-meta">{machine.model} / S/N {machine.serial}</small></span>
              </button>,
              nextDue ? <strong>{date(nextDue)}</strong> : null,
              current ? <span className="pill material-expiry-summary">Pending · Due today</span> : status,
              missed.length ? <button type="button" className="oiling-missed-link" onClick={() => toggleOilingHistory(machine._id)}>
                {missed.length} missed</button> : null,
              <MaterialActions label={machine.name} editTitle="Edit schedule" deleteTitle="Delete machine"
                onDone={canOil && current ? () => open('oil', current) : undefined}
                onEdit={canEdit ? () => open('schedule', machine) : undefined}
                onDelete={canDelete ? () => open('delete', machine) : undefined} />,
            ])}
            expandedRow={expandedMachine ? { id: expandedMachine._id, content: <section className="oiling-history-panel"
              id={'oiling-history-' + expandedMachine._id} aria-label={expandedMachine.name + ' oiling history'}>
              <h3>Oiling history</h3>
              {expandedHistory.length ? <ul>{expandedHistory.map((task) => <li key={task._id ?? task.id}>
                <strong>Due {date(task.dueDate)}</strong>
                <span>{task.completedAt ? task.late ? 'Completed late' : 'Completed' : task.missed ? 'Missed' : 'Due today'}</span>
                {task.completedAt ? <>
                  <span>{timestamp.format(new Date(task.completedAt))} · {task.completedBy}</span>
                  {attachment('oiling', task._id, 'Completion photo')}
                </> : canOil && <MaterialActions label={expandedMachine.name + ' on ' + date(task.dueDate)}
                  onDone={() => open('oil', task)} />}
              </li>)}</ul> : <p className="muted">No oiling entries yet. Next due {date(expandedMachine.nextOilingDue ?? expandedMachine.oilingStart ?? expandedMachine.addedOn)}.</p>}
            </section> } : undefined}
            message={activeMachines.length ? 'No machines match your filters.' : 'Add a machine to set its oiling schedule.'} />
          {oilingPageCount > 1 && <nav className="oiling-pagination" aria-label="Machine pages">
            <span>Page {visibleOilingPage} of {oilingPageCount} / {oilingRows.length} machines</span>
            <div className="production-actions">
              <button type="button" disabled={visibleOilingPage === 1} onClick={() => setOilingPage(visibleOilingPage - 1)}>Previous</button>
              <button type="button" disabled={visibleOilingPage === oilingPageCount} onClick={() => setOilingPage(visibleOilingPage + 1)}>Next</button>
            </div>
          </nav>}
        </>}
        {tab === 'Reminders' && <>
          <section className="machine-reminder-group">
          <h2>Warranty and guarantee</h2>
          <Records tableClass="machine-detail-table" headings={['Machine', 'Coverage', 'End date', 'Status']}
            rows={expiries.map((item) => [item.machineId + item.type, machineName(item.machineId), item.type,
              date(item.date), item.expired ? 'Expired' : 'Expires within 30 days',
            ])} message="No coverage has expired or is due to expire within 30 days." />
          </section>
          {admin && <section className="machine-reminder-group"><h2>Missed oiling</h2>
            <Records tableClass="machine-detail-table missed-oiling-table" headings={['Machine', 'Due date']}
            rows={[
              ...tasks.filter((task) => task.missed).map((task) => [task.id, machineName(task.machineId), date(task.dueDate)]),
              ...(data.assignedOverdue ?? []).map((task) => [task._id, task.machinesCovered?.length
                ? task.title : machineName(task.machineId), date(task.dueDate)]),
            ]}
            message="No outstanding missed oiling tasks." /></section>}
        </>}
        {tab === 'Service History' && <>
          <div className="oiling-toolbar service-history-toolbar">
            <Dropdown label="Machine" value={selected} options={[{ value: 'all', label: 'All machines' }, ...historyOptions]} onChange={selectMachine} />
            <ExpiryCalendar label="Activity date" value={historyDate} todayValue={today} max={today}
              onChange={(value) => { setHistoryDate(value); if (value) setHistoryMonth(''); }} />
            <Dropdown ariaLabel="Month" value={historyMonth} onChange={(value) => { setHistoryMonth(value); if (value) setHistoryDate(''); }}
              options={[{ value: '', label: 'All months' }, ...historyMonths.map((month) => ({
                value: month, label: monthLabel.format(new Date(month + '-01T00:00:00Z')),
              }))]} />
            {(selected !== 'all' || historyDate || historyMonth) && <button type="button" className="oiling-clear-date"
              onClick={() => { selectMachine('all'); setHistoryDate(''); setHistoryMonth(''); }}>Clear filters</button>}
          </div>
          <Records tableClass={'machine-detail-table service-history-table' + (admin ? '' : ' team-service-history-table')}
            headings={['Date', 'Machine', 'Activity', 'By', 'Details', 'Attachment']}
            rows={filteredHistory.map((entry) => [entry.id, timestamp.format(new Date(entry.at)), machineName(entry.machineId),
              entry.type, entry.by, entry.details, entry.file || null])}
            message={service.length ? 'No service activity matches your filters.' : 'No service activity recorded.'} />
        </>}
        {tab === 'Repair Expenses' && <>
          <div className="machine-directory-toolbar repair-expenses-summary">
            <h2>Repair costs by machine</h2>
            <strong>Total {money([...repairTotals.values()].reduce((total, cost) => total + cost, 0) / 100)}</strong>
          </div>
          <Records tableClass="machine-detail-table repair-totals-table" headings={['Machine', 'Repair cost', 'Actions']}
            rows={repairOptions.map((option) => [option.value, option.label, money((repairTotals.get(option.value) ?? 0) / 100),
              <MaterialActions label={option.label} viewTitle="View repair records" onView={() => setRepairMachineId(option.value)} />,
            ])} message="No repair expenses have been recorded." />
          {repairOptions.length > 0 && <>
            <div className="oiling-toolbar">
              <Dropdown label="Repair records" value={repairSelection}
                options={[{ value: '', label: 'All machines' }, ...repairOptions]} onChange={setRepairMachineId} />
            </div>
            <Records tableClass="machine-detail-table repair-records-table" headings={['Machine', 'Fault', 'Expense date', 'Cost', 'Payment account']}
            rows={visibleExpenses.map((fault) => [fault._id, machineName(fault.machineId), fault.problem, date(fault.expenseDate), money(fault.repairCost),
              fault.repairPayment ? fault.repairPayment.accountName + ' · ' + date(fault.repairPayment.day) : 'Unpaid'])}
            message={repairSelection ? 'No repair expenses recorded for this machine.' : 'No repair expenses have been recorded.'} />
          </>}
        </>}
      </section>
    </>}
    {editor && <Dialog title={{ machine: editor.record._id ? 'Edit machine' : 'Add machine', fault: 'Report fault',
      repair: 'Edit fault report', oil: 'Complete weekly oiling', schedule: 'Edit oiling schedule',
      delete: 'Delete machine?', deleteFault: 'Delete fault report?' }[editor.type]}
      busy={busy} onDismiss={() => setEditor(null)} className="team-member-dialog production-dialog machinery-dialog">
      <form onSubmit={save}>
        <div className="dialog-body production-form">
          {editor.type === 'delete' && <p>
            Delete <strong>{editor.record.name}</strong> from the machine list and stop its oiling schedule? Its service history will stay available.
          </p>}
          {editor.type === 'deleteFault' && <p>Delete the fault report for <strong>{machineName(editor.record.machineId)}</strong>?</p>}
          {editor.type === 'machine' && <div className="machinery-fields">
            {fields.map(([key, label, type]) => type === 'date'
              ? <ExpiryCalendar key={key} label={key === 'oilingStart' && !editor.record._id ? 'Oiling start date (defaults to today)' : label}
                  value={machineDates[key]} todayValue={todayInIndia()} required={key === 'purchaseDate' || (key === 'oilingStart' && Boolean(editor.record._id))} disabled={busy}
                  onChange={(value) => setMachineDates((current) => ({ ...current, [key]: value }))} />
              : <label key={key}>{label}<input name={key} defaultValue={editor.record[key] ?? ''} required maxLength={200} /></label>)}
            <label>Purchase price<input type="number" name="price" min="0" max="1000000000" step="0.01" required defaultValue={editor.record.price} /></label>
            <label className="machinery-invoice">{editor.record.hasInvoice ? 'Replace invoice' : 'Invoice'}<input name="file" type="file" accept={photoTypes + ',application/pdf'} /></label>
          </div>}
          {editor.type === 'fault' && <>
            <Dropdown label="Machine" placeholder="Select a machine" value={editor.selection} options={machineOptions}
              disabled={busy} onChange={(selection) => setEditor((current) => ({ ...current, selection }))} />
            <label>Problem<textarea name="problem" rows={4} required maxLength={2000} /></label>
            {admin ? <label>Photo<input type="file" name="file" accept={photoTypes} /></label> :
              <CameraCapture photo={editor.photo} disabled={busy} label="Live photo (optional)"
                openLabel="Take photo" previewAlt="Captured machine fault"
                onPhoto={(photo) => setEditor((current) => ({ ...current, photo }))} />}
          </>}
          {editor.type === 'repair' && <>
            <label>Problem<textarea name="problem" rows={3} maxLength={2000} required defaultValue={editor.record.problem} /></label>
            <Dropdown label="Status" value={editor.selection} options={statusOptions}
              disabled={busy} onChange={(selection) => setEditor((current) => ({ ...current, selection }))} />
            <label>Repair cost<input type="number" name="repairCost" min="0" max="1000000000" step="0.01" required defaultValue={editor.record.repairCost} /></label>
            <Dropdown label="Repair payment account" value={editor.paymentAccountId} disabled={busy}
              options={[
                ...(editor.record.repairPayment ? [] : [{ value: '', label: 'Unpaid' }]),
                ...paymentAccounts.map(({ id, name }) => ({ value: id, label: name })),
                ...(editor.record.repairPayment && !paymentAccounts.some(({ id }) => id === editor.record.repairPayment.accountId)
                  ? [{ value: editor.record.repairPayment.accountId, label: editor.record.repairPayment.accountName + ' (Deleted)' }] : []),
              ]} onChange={(paymentAccountId) => setEditor((current) => ({ ...current, paymentAccountId }))} />
            <p className="muted">{paymentAccounts.length || editor.record.repairPayment
              ? 'Select the account used to pay the repair. The cost will appear under Accounts → Expense → Repairs.'
              : 'Add an account in Accounts before posting a repair payment.'}</p>
          </>}
          {editor.type === 'oil' && <>
            <p>{machineName(editor.record.machineId)} · Due {date(editor.record.dueDate)}</p>
            <label>Completion photo<input type="file" name="file" accept={photoTypes} required /></label>
          </>}
          {editor.type === 'schedule' && <>
            <Dropdown label="Machine" value={editor.selection} options={machineOptions} disabled={busy}
              onChange={(id) => open('schedule', machines.find((machine) => machine._id === id))} />
            <ExpiryCalendar label="Oiling start date" value={scheduleDate} required disabled={busy} onChange={setScheduleDate} />
            {scheduleDate && <p aria-live="polite">First oiling due on <strong>{date(scheduleDate)}</strong>, then every 7 days.</p>}
          </>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={['delete', 'deleteFault'].includes(editor.type)} disabled={busy} onClick={() => setEditor(null)}>Cancel</button>
          {['delete', 'deleteFault'].includes(editor.type)
            ? <IconActionButton action="delete" type="submit" label={editor.type === 'deleteFault' ? 'Delete fault report' : 'Delete machine'} disabled={busy} aria-busy={busy} />
            : <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
        </footer>
      </form>
    </Dialog>}
  </div>;
}
