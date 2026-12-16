import { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useState } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import { downloadPdf, tableReportPdf } from './attendancePdf.js';
import './Payroll.css';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const money = (paise) => paise == null ? 'Unset' : currency.format(paise / 100);
const paise = (value) => Math.round(Number(value) * 100);

function payrollDetails(row) {
  return [
    ['Salary basis', row.basis], ['Salary rate', money(row.rate)],
    ['Present days', row.present], ['Half days', row.halfDays], ['Paid holidays', row.paidHolidays],
    ['Absent days', row.absent], ['Leave days', row.leave], ['Unmarked days', row.unmarked],
    ['Payable days', row.payableDays], ['Late minutes', row.lateMinutes],
    ['Overtime minutes', row.overtimeMinutes], ['Overtime hourly rate', money(row.overtimeRate)],
    ['Base salary', money(row.base)], ['Overtime pay', money(row.overtime)],
    ['Advances already received', money(row.advances)], ['Other deductions', money(row.deductions)],
    ['Net salary', money(row.net)],
  ];
}

function payslip(row) {
  const rows = [...payrollDetails(row), ['Payment date', row.day], ['Payment account', row.accountName ?? 'No payment due']];
  const pdf = tableReportPdf('Bery Biz Payslip', row.name + ' / ' + row.month, ['Description', 'Value'], rows, [550, 520]);
  downloadPdf(pdf, 'payslip-' + row.month + '-' + row.memberId + '.pdf');
}

const attendanceLabels = {
  present: 'Present', absent: 'Absent', 'half-day': 'Half day', leave: 'Leave', holiday: 'Holiday',
};

function PayrollHistory({ api, Dialog, month: initialMonth, row, initialTab, onClose }) {
  const [month, setMonth] = useState(initialMonth);
  const [tab, setTab] = useState(initialTab);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const days = history?.days;
  const advances = history?.advances ?? [];

  useEffect(() => {
    let active = true;
    api('team/payroll/' + encodeURIComponent(row.memberId) + '/history?month=' + encodeURIComponent(month))
      .then((result) => { if (active) setHistory(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, month, row.memberId]);

  const headers = tab === 'attendance' ? ['Date', 'Attendance', 'Clock in', 'Clock out', 'Late', 'Overtime'] :
    ['Date', 'Payment account', 'Amount'];
  const inRange = (day) => (!from || day >= from) && (!to || day <= to);
  const visibleAdvances = advances.filter((entry) => inRange(entry.day));
  const entries = tab === 'attendance' ? (days ?? []).filter((row) =>
    inRange(row.day) && (!status || (row.status ?? 'unmarked') === status)).map(({ day, status, timing }) => ({
    id: day, cells: [day, attendanceLabels[status] ?? 'Unmarked', timing?.clockIn?.replace('T', ' ') ?? '-',
      timing?.clockOut?.replace('T', ' ') ?? '-', timing ? timing.lateMinutes + ' min' : '-',
      timing ? timing.overtimeMinutes + ' min' : '-'],
  })) : visibleAdvances.sort((a, b) => b.day.localeCompare(a.day)).map((entry) => ({
    id: entry.id, cells: [entry.day, entry.accountName, money(entry.amount)],
  }));

  return <Dialog title={'Payroll history / ' + row.name} className="outlet-dialog payroll-history-dialog" onDismiss={onClose}>
    <div className="dialog-body">
      <nav className="team-views" aria-label="Payroll history views">
        <button type="button" aria-pressed={tab === 'attendance'} onClick={() => setTab('attendance')}>Attendance</button>
        <button type="button" aria-pressed={tab === 'advances'} onClick={() => setTab('advances')}>Advances ({advances.length})</button>
      </nav>
      <div className="payroll-history-filters">
        <ExpiryCalendar label="Month" monthOnly min="1000-01" max={date.format(new Date()).slice(0, 7)}
          todayValue={date.format(new Date())} value={month} required onChange={(value) => {
            if (value === month) return;
            setHistory(null); setError(''); setFrom(''); setTo('');
            setMonth(value);
          }} />
        <ExpiryCalendar label="From" min={tab === 'attendance' ? month + '-01' : undefined}
          max={to || undefined} value={from} onChange={setFrom} />
        <ExpiryCalendar label="To" min={from || (tab === 'attendance' ? month + '-01' : undefined)}
          value={to} onChange={setTo} />
        {tab === 'attendance' && <Dropdown label="Attendance status" value={status} onChange={setStatus}
          options={[{ value: '', label: 'All statuses' }, ...Object.entries(attendanceLabels).map(([value, label]) => ({ value, label })),
            { value: 'unmarked', label: 'Unmarked' }]} />}
        {(from || to || (tab === 'attendance' && status)) && <button type="button" onClick={() => {
          setFrom(''); setTo('');
          if (tab === 'attendance') setStatus('');
        }}>Clear filters</button>}
      </div>
      {tab === 'advances' && history && <p>{from || to ? 'Filtered total' : 'Total advances'}{' '}
        <strong>{money(visibleAdvances.reduce((sum, entry) => sum + entry.amount, 0))}</strong></p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!history && !error && <p role="status">Loading history...</p>}
      {entries.length > 0 && <div className="material-table-wrap">
        <table className="material-table" role="table">
          <thead role="rowgroup"><tr role="row">{headers.map((label) =>
            <th key={label} role="columnheader" scope="col">{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{entries.map(({ id, cells }) => <tr role="row" key={id}>
            {cells.map((cell, index) => <td key={headers[index]} role="cell" data-label={headers[index]}>{cell}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
      {!entries.length && history && <p>
        {tab === 'advances' && !advances.length ? 'No advances recorded for this month.' : 'No entries match these filters.'}
      </p>}
    </div>
    <footer className="dialog-footer actions"><button type="button" onClick={onClose}>Close</button></footer>
  </Dialog>;
}

export default function Payroll({ api, Dialog, onSetupSaved }) {
  const [month, setMonth] = useState(() => date.format(new Date()).slice(0, 7));
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(null);
  const [history, setHistory] = useState(null);
  const [account, setAccount] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
    .toISOString().slice(0, 10);
  const endpoint = 'team/payroll?month=' + encodeURIComponent(month);

  useEffect(() => {
    let active = true;
    api(endpoint).then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, endpoint]);

  function open(kind, row) {
    setFormError('');
    setPreview(null);
    setAccount('');
    setDay(kind === 'advance' && monthEnd < data.today ? monthEnd : data.today);
    setEditor({ kind, row, id: crypto.randomUUID(), basis: row.setup?.basis ?? row.basis });
  }

  async function refresh() {
    setError('');
    try {
      setData(await api(endpoint));
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const path = 'team/payroll/' + encodeURIComponent(editor.row.memberId);
    setFormError('');
    setBusy(true);
    try {
      if (editor.kind === 'setup') {
        await api(path + '/setup', 'PUT', { basis: editor.basis, rate: paise(fields.get('rate')), overtimeRate: paise(fields.get('overtimeRate')) });
        setEditor(null);
        await Promise.all([refresh(), onSetupSaved()]);
      } else if (editor.kind === 'advance') {
        await api(path + '/advances', 'POST', { id: editor.id, month, day, accountId: account, amount: paise(fields.get('amount')) });
        setEditor(null);
        await refresh();
      } else if (preview) {
        await api(path + '/payment', 'POST', {
          month, day, accountId: preview.net ? account : '', revision: preview.revision,
          advances: preview.manualAdvance, deductions: preview.deductions,
        });
        setEditor(null);
        await refresh();
      } else {
        setPreview(await api(path + '/preview', 'POST', {
          month, advances: paise(fields.get('advances')), deductions: paise(fields.get('deductions')),
        }));
      }
    } catch (failure) {
      setFormError(failure.message);
      if (failure.status === 409) setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  return <section className="payroll-panel" aria-label="Payroll">
    <div className="payroll-header">
      <ExpiryCalendar label="Payroll month" monthOnly min="1000-01" max={date.format(new Date()).slice(0, 7)}
        todayValue={date.format(new Date())} value={month} required disabled={busy} onChange={(value) => {
          if (value === month) return;
          setData(null);
          setError('');
          setMonth(value);
        }} />
      <button type="button" disabled={busy} onClick={refresh}>Refresh</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading payroll...</p>}
    {data && <div className="material-table-wrap">
      <table className="material-table payroll-table" role="table">
        <thead role="rowgroup"><tr role="row">{['Member', 'Salary rate', 'Payable days', 'Overtime', 'Advances', 'Net salary', 'Actions'].map(
          (label) => <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
        <tbody role="rowgroup">{data.rows.map((row) => <tr key={row.memberId} role="row">
          <td role="cell" data-label="Member">{row.name}{row.paidAt && <small className="flavour-row-meta">Finalized</small>}</td>
          <td role="cell" data-label="Salary rate">{money(row.rate)}{row.rate != null && ' / ' + row.basis.toLowerCase()}</td>
          <td role="cell" data-label="Payable days">{row.payableDays ?? '-'}</td>
          <td role="cell" data-label="Overtime">{row.overtimeMinutes == null ? '-' : row.overtimeMinutes + ' min'}</td>
          <td role="cell" data-label="Advances">{row.advanceEntries?.length ?
            <button type="button" aria-label={'View advances for ' + row.name} onClick={() => setHistory({ row, tab: 'advances' })}>
              {money(row.recordedAdvance)} ({row.advanceEntries.length})
            </button> : money(0)}</td>
          <td role="cell" data-label="Net salary">{money(row.net)}
            {!row.paidAt && row.net != null && <small className="flavour-row-meta">Before other adjustments</small>}</td>
          <td role="cell" data-label="Actions"><div className="actions payroll-actions">
            <IconActionButton action="history" title="History" label={'History for ' + row.name}
              onClick={() => setHistory({ row, tab: 'attendance' })} />
            {row.setup && <IconActionButton action="edit" title="Salary setup" label={'Salary setup for ' + row.name}
              onClick={() => open('setup', row)} />}
            {!row.paidAt && row.setup && <IconActionButton action="advance" title="Record advance" label={'Record advance for ' + row.name}
              onClick={() => open('advance', row)} />}
            {row.paidAt ? <IconActionButton action="download" title="Download payslip" label={'Download payslip for ' + row.name}
              onClick={() => payslip(row)} /> :
              row.setup && <IconActionButton action="report" title="Review payroll" label={'Review payroll for ' + row.name}
                disabled={row.rate == null} onClick={() => open('review', row)} />}
          </div></td>
        </tr>)}</tbody>
      </table>
      {!data.rows.length && <p>No team members or payroll payments for this month.</p>}
    </div>}
    {history && <PayrollHistory api={api} Dialog={Dialog} month={month} row={history.row}
      initialTab={history.tab} onClose={() => setHistory(null)} />}
    {editor && <Dialog title={({
      setup: 'Salary setup', advance: 'Record salary advance', review: 'Review payroll',
    }[editor.kind]) + ' / ' + editor.row.name}
      className="outlet-dialog payroll-dialog" busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={submit}>
        <fieldset className="dialog-body outlet-fields" disabled={busy}>
          {editor.kind === 'setup' ? <>
            <Dropdown label="Salary basis" value={editor.basis} disabled={busy}
              options={['Monthly', 'Daily'].map((value) => ({ value, label: value }))}
              onChange={(basis) => setEditor({ ...editor, basis })} />
            <label>{editor.basis} salary in rupees
              <input key={editor.basis} name="rate" type="number" min="0" max="99999999.99" step=".01" required
                defaultValue={editor.basis === editor.row.setup.basis && editor.row.setup.rate != null ? editor.row.setup.rate / 100 : ''} />
            </label>
            <label>Overtime pay in rupees per hour<input name="overtimeRate" type="number" min="0" max="99999999.99" step=".01"
              defaultValue={editor.row.setup.overtimeRate / 100} required /></label>
          </> : editor.kind === 'advance' ? <>
            <p>This advance will be deducted from {month} payroll.</p>
            <label>Advance amount (INR)<input name="amount" type="number" min=".01" max="99999999.99" step=".01" required /></label>
            <ExpiryCalendar label="Advance date" max={monthEnd < data.today ? monthEnd : data.today}
              value={day} todayValue={data.today} required disabled={busy}
              onChange={(value) => { setDay(value); setAccount(''); }} />
            <Dropdown label="Payment account" value={account} onChange={setAccount} disabled={busy}
              options={data.accounts.filter((item) => !item.openingDate || item.openingDate <= day)
                .map(({ id, name }) => ({ value: id, label: name }))} />
            {(editor.row.advanceEntries ?? []).length > 0 && <dl className="payroll-breakdown">
              {editor.row.advanceEntries.map((entry) => <div key={entry.id}>
                <dt>{entry.day} / {entry.accountName}</dt><dd>{money(entry.amount)}</dd>
              </div>)}
            </dl>}
          </> : <>
            <p>{month}. Monthly pay is prorated by calendar days. Present counts as one day and Half day as half. Factory holidays count as paid for monthly staff.</p>
            <p>Absent, leave and unmarked days are unpaid. Late minutes are shown without an automatic deduction.</p>
            <div className="payroll-fields">
              <label>Other advance already received (INR)<input name="advances" type="number" min="0" max="99999999.99"
                step=".01" defaultValue="0" required readOnly={Boolean(preview)} /></label>
              <label>Other deductions (INR)<input name="deductions" type="number" min="0" max="99999999.99"
                step=".01" defaultValue="0" required readOnly={Boolean(preview)} /></label>
            </div>
            <p>Recorded advances included automatically: <strong>{money(preview?.recordedAdvance ?? editor.row.recordedAdvance ?? 0)}</strong>.</p>
            <dl className="payroll-breakdown">
              {payrollDetails(preview ?? editor.row).slice(2).map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {preview && <>
              <ExpiryCalendar label="Payment date" min={month + '-01'} max={data.today} value={day}
                todayValue={data.today} required disabled={busy}
                onChange={(value) => { setDay(value); setAccount(''); }} />
              {preview.net > 0 && <Dropdown label="Payment account" value={account} onChange={setAccount} disabled={busy}
                options={data.accounts.filter((item) => !item.openingDate || item.openingDate <= day)
                  .map(({ id, name }) => ({ value: id, label: name }))} />}
              <p>Finalize after reviewing attendance. This saves the payslip and records the net salary in Accounts.</p>
            </>}
          </>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>Cancel</button>
          {preview && <IconActionButton action="edit" label="Edit payroll adjustments" disabled={busy} onClick={() => setPreview(null)} />}
          <button type="submit" className="primary" disabled={busy || ((editor.kind === 'advance' || preview?.net > 0) && !account)}>
            {busy ? 'Working...' : editor.kind === 'setup' ? 'Save setup' : editor.kind === 'advance' ? 'Save advance' : preview ? 'Finalize payroll' : 'Calculate salary'}
          </button>
        </footer>
      </form>
    </Dialog>}
  </section>;
}
