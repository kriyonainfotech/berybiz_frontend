import { useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import PageHeader from './PageHeader.jsx';
import { reportWorkbook } from './reportWorkbook.js';
import { tableReportPdf } from './attendancePdf.js';
import { apiUrl } from '../api.js';
import { useLanguage } from '../i18n/index.jsx';
import './FactoryOperations.css';

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const day = (value) => value ? (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dateFormat.format(new Date(value))) : '';
const money = (value) => value == null ? '' : (value / 100).toFixed(2);
const sum = (items, key) => items.reduce((total, item) => total + (item[key] ?? 0), 0);
const query = (filters) => '?' + new URLSearchParams(filters);
const table = (headers, rows, note) => ({ headers, rows, note });
const selectedDates = ({ from, to }) => (value) => {
  const date = day(value);
  return Boolean(date && date >= from && date <= to);
};

function downtimeMinutes(timeline, range) {
  const rangeStart = Date.parse(range.from + 'T00:00:00+05:30');
  const rangeEnd = Math.min(Date.now(), Date.parse(range.to + 'T23:59:59.999+05:30') + 1);
  let pausedAt;
  let elapsed = 0;
  for (const item of timeline) {
    const at = Date.parse(item.date);
    if (!Number.isFinite(at)) continue;
    if (['pause', 'stop'].includes(item.action)) pausedAt ??= at;
    if (['resume', 'complete'].includes(item.action) && pausedAt != null) {
      elapsed += Math.max(0, Math.min(at, rangeEnd) - Math.max(pausedAt, rangeStart));
      pausedAt = undefined;
    }
  }
  if (pausedAt != null) elapsed += Math.max(0, rangeEnd - Math.max(pausedAt, rangeStart));
  return Math.round(elapsed / 60000);
}

const definitions = {
  stock: ['Raw Stock Report', async (api, range) => {
    const rows = await api('materials/report' + query(range));
    return table(['Product', 'Category', 'Unit', 'Opening', 'Received', 'Used', 'Closing', 'Expiry', 'Value ₹'],
      rows.map((row) => [row.name, row.category, row.unit, row.opening, row.received, row.used, row.balance,
        row.expiry, row.value == null ? '' : row.value.toFixed(2)]));
  }],
  production: ['Production Report', async (api, range, _outletOnly, tr) => {
    const inside = selectedDates(range);
    const { batches } = await api('production');
    return table(['Date', 'Machine', 'Flavour', 'Operator', 'Litres', 'Boxes', 'Loose', 'Status', 'Downtime (min)', 'Stop / pause history'],
      batches.filter((row) => inside(row.startedAt) || inside(row.completedAt) || row.timeline.some((item) => inside(item.date)) || downtimeMinutes(row.timeline, range) > 0)
        .map((row) => [day(row.startedAt), row.machine, row.flavourName, row.startedBy, row.litres, row.boxes, row.loose,
          tr(row.status), downtimeMinutes(row.timeline, range), row.timeline.filter((item) => ['pause', 'stop'].includes(item.action)).map((item) =>
            [tr(item.action), item.reason, item.date && new Date(item.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })]
              .filter(Boolean).join(' / ')).join('; ')]));
  }],
  partySales: ['Party-wise Sales Report', async (api, range, _outletOnly, tr) => {
    const rows = await api('reports/party-sales' + query(range));
    return table(['Party', 'Category', 'Net sales (INR)', 'Collections (INR)', 'Outstanding (INR)'],
      rows.map((row) => [row.party, row.category, row.sales / 100, row.collections / 100, row.outstanding / 100]),
      tr('Outstanding includes activity before the selected period. Outlet sales are shown in the Outlet Report.'));
  }],
  dailySales: ['Day-wise Sales Report', async (api, range, _outletOnly, tr) => {
    const rows = await api('reports/daily-sales' + query(range));
    return table(['Date', 'Category', 'Net sales (INR)', 'Collections (INR)', 'Outstanding (INR)'],
      rows.map(({ day, category, sales, collections, outstanding }) => [day, category, sales / 100, collections / 100, outstanding / 100]),
      tr('Outstanding is the closing customer ledger balance for the category, including earlier activity.'));
  }],
  productSales: ['Product / Category-wise Sales', async (api, range) => {
    const inside = selectedDates(range);
    const [{ bills }, { returns }] = await Promise.all([api('sales'), api('sales-returns')]);
    const billCategories = new Map(bills.map((bill) => [bill.id, bill.category]));
    const totals = new Map();
    function add(record, category, direction) {
      for (const line of record.lines) {
        const key = line.flavourId + ':' + category;
        const row = totals.get(key) ?? { name: line.name, category, bottles: 0, total: 0 };
        row.bottles += direction * line.bottles;
        row.total += direction * (line.total ?? 0);
        totals.set(key, row);
      }
    }
    bills.filter((bill) => inside(bill.date)).forEach((bill) => add(bill, bill.category, 1));
    returns.filter((item) => inside(item.day ?? item.date)).forEach((item) => add(item, billCategories.get(item.billId) ?? 'Other', -1));
    return table(['Product', 'Category', 'Net bottles', 'Net sales ₹'], [...totals.values()]
      .sort((a, b) => b.bottles - a.bottles).map((row) => [row.name, row.category, row.bottles, money(row.total)]));
  }],
  wastage: ['Wastage Report', async (api, range, _outletOnly, tr) => {
    const inside = selectedDates(range);
    const [{ batches }, { returns }, material, { transfers }] = await Promise.all([
      api('production'), api('sales-returns'), api('materials/wastage-report' + query(range)), api('outlets'),
    ]);
    return table(['Date', 'Source', 'Item / flavour', 'Machine', 'Operator', 'Quantity', 'Unit', 'Reason'], [
      ...batches.filter((row) => row.wastage > 0 && inside(row.completedAt))
        .map((row) => [day(row.completedAt), tr('Production'), row.flavourName, row.machine, row.startedBy, row.wastage, tr('Bottles'),
          row.wastageReason ?? row.stopReason ?? tr('Batch yield difference')]),
      ...returns.filter((row) => inside(row.day ?? row.date)).flatMap((row) => row.lines
        .filter((line) => /wast|damage/i.test(line.destination)).map((line) =>
          [day(row.day ?? row.date), tr('Sales return'), line.name, '', row.recordedBy, line.bottles, tr('Bottles'), line.reason ?? tr(line.destination)])),
      ...transfers.filter((row) => inside(row.receipt?.date)).flatMap((row) => row.receipt.lines
        .filter((line) => line.shortage > 0).map((line) => [day(row.receipt.date), tr('Outlet transit'), line.name,
          '', row.receipt.recordedBy ?? row.outletName, line.shortage, tr('Bottles'), [line.reason ? tr(line.reason) : '', line.note].filter(Boolean).join(' / ')])),
      ...material.map((row) => [day(row.date), tr('Raw stock'), row.name, '', row.actor, row.quantity, row.unit, row.note]),
    ]);
  }],
  quality: ['RO Filter Report', async (api, range, _outletOnly, tr) => {
    const { readings, alerts, checks, assignedChecks } = await api('reports/quality' + query(range));
    const rows = [
      ...readings.map((row) => [row.date, tr(row.slot), tr('Reported'), row.operator, row.pressure, row.tds, row.ph, row.mineralDosing,
        row.remarks, apiUrl('/api/ro-filter/reports/' + encodeURIComponent(row._id) + '/photo')]),
      ...alerts.map((row) => [row.date, tr(row.slot), tr('Rejected'), row.operator, '', row.tds, row.ph]),
      ...checks.map((row) => [row.checkedOn, tr('Cartridge check'), tr('Completed'), row.checkedBy, '', '', '', '', row.remarks]),
      ...assignedChecks.map((row) => [day(row.completedAt), tr('Cartridge check'), tr('Completed'), row.completedBy,
        row.readings?.pressure, row.readings?.tds, row.readings?.ph, row.readings?.mineralDosing, row.remarks,
        row.hasPhoto ? apiUrl('/api/tasks/' + encodeURIComponent(row._id) + '/photo') : '']),
    ];
    const reported = new Set(readings.map((row) => row.date + ':' + row.slot));
    const now = new Date();
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(now));
    for (let date = new Date(range.from + 'T00:00:00Z'); date.toISOString().slice(0, 10) <= range.to; date.setUTCDate(date.getUTCDate() + 1)) {
      const key = date.toISOString().slice(0, 10);
      for (const [slot, end] of [['morning', 12], ['afternoon', 18], ['evening', 24]]) {
        if ((key < day(now) || (key === day(now) && hour >= end)) && !reported.has(key + ':' + slot)) rows.push([key, tr(slot), tr('Missed')]);
      }
    }
    return table(['Date', 'Check', 'Status', 'Operator', 'Pressure', 'TDS', 'pH', 'Dosing', 'Remarks', 'Photo'],
      rows.sort((a, b) => String(a[0] ?? '').localeCompare(String(b[0] ?? ''))));
  }],
  outlet: ['Outlet Report', async (api, range, outletOnly, tr) => {
    const inside = selectedDates(range);
    const { transfers, stock, bills, returns = [], outlets = [] } = await api(outletOnly ? 'outlets/panel' : 'outlets');
    const names = new Map(outlets.map((outlet) => [outlet.id, outlet.name]));
    return table(['Date', 'Outlet', 'Activity', 'Product', 'Reference', 'Bottles', 'Shortage', 'Sales (INR)', 'Collections (INR)', 'Notes'], [
      ...transfers.flatMap((transfer) => [
        ...(!inside(transfer.date) ? [] : transfer.lines.map((line) => [day(transfer.date), transfer.outletName,
          tr(transfer.status === 'In Transit' ? 'In transit' : 'Dispatch'), line.name, transfer.number, line.bottles,
          '', '', '', [transfer.driver, transfer.vehicle].filter(Boolean).join(' / ')])),
        ...(!inside(transfer.receipt?.date) ? [] : transfer.receipt.lines.map((line) => [day(transfer.receipt.date), transfer.outletName,
          tr('Receipt'), line.name, transfer.number, line.received, line.shortage, '', '', [line.reason ? tr(line.reason) : '', line.note].filter(Boolean).join(' / ')])),
      ]),
      ...bills.filter((bill) => inside(bill.date)).flatMap((bill) => bill.lines.map((line) =>
        [day(bill.date), bill.outletName, tr('Sale'), line.name, bill.number, line.bottles, '', line.total / 100])),
      ...returns.filter((ret) => inside(ret.date)).flatMap((ret) => ret.lines.map((line) =>
        [day(ret.date), ret.outletName, tr('Return'), line.name, ret.number, line.bottles, '', -line.total / 100, '', [line.destination ? tr(line.destination) : '', ret.reason].filter(Boolean).join(' · ')])),
      ...bills.flatMap((bill) => (bill.collections ?? []).filter((entry) => inside(entry.date)).map((entry) =>
        [day(entry.date), bill.outletName, tr('Collection'), '', bill.number, '', '', '', entry.amount / 100, tr(entry.mode)])),
      ...stock.flatMap((record) => record.items.map((item) => ['', names.get(record.outletId) ?? (outletOnly ? tr('Your outlet') : ''),
        tr('Current stock'), item.name, '', item.bottles])),
    ]);
  }],
  returns: ['Returns Report', async (api, range, _outletOnly, tr) => {
    const inside = selectedDates(range);
    const { returns } = await api('sales-returns');
    return table(['Date', 'Bill', 'Customer', 'Item', 'Bottles', 'Reason', 'Destination', 'Recorded by', 'Credit ₹'],
      returns.filter((row) => inside(row.day ?? row.date)).flatMap((row) => row.lines.map((line) =>
        [day(row.day ?? row.date), row.billNumber, row.party?.name, line.name, line.bottles, line.reason ?? row.reason, tr(line.destination), row.recordedBy, money(line.total)])));
  }],
  samples: ['Sample Report', async (api, range) => {
    const inside = selectedDates(range);
    const { samples } = await api('samples');
    return table(['Date', 'Reference', 'Recipient', 'Product', 'Bottles', 'Purpose', 'Given by', 'Expense ₹'],
      samples.filter((row) => inside(row.day)).map((row) =>
        [row.day, row.number, row.recipient, row.name, row.bottles, row.purpose, row.givenBy, money(row.cost)]));
  }],
  finance: ['Finance Report', async (api, range, _outletOnly, tr) => {
    const inside = selectedDates(range);
    const [{ entries, accounts }, { bills }, { returns }, { flavours }] = await Promise.all([
      api('finance'), api('sales'), api('sales-returns'), api('costing'),
    ]);
    const names = new Map(accounts.map((account) => [account.id, account.name]));
    const filtered = entries.filter((entry) => inside(entry.day));
    const received = sum(filtered.filter((entry) => entry.effect > 0 && entry.type !== 'Balance adjustment'), 'effect');
    const expenses = sum(filtered.filter((entry) => entry.type === 'Expense'), 'amount');
    const costs = new Map(flavours.map((flavour) => [flavour.id, flavour.usedCost]));
    const marginLines = [
      ...bills.filter((bill) => inside(bill.date)).flatMap((bill) => bill.lines),
      ...returns.filter((item) => inside(item.day ?? item.date)).flatMap((item) => item.lines.map((line) => ({
        ...line, taxable: -line.taxable, bottles: line.destination === 'Stock' ? -line.bottles : 0,
      }))),
    ];
    const canEstimate = marginLines.length > 0 && marginLines.every((line) =>
      Number.isFinite(line.taxable) && (line.bottles === 0 || Number.isFinite(costs.get(line.flavourId))));
    const margin = canEstimate ? marginLines.reduce((total, line) =>
      total + line.taxable - line.bottles * (costs.get(line.flavourId) ?? 0), 0) : null;
    return table(['Date', 'Type', 'Category', 'Account', 'Party / detail', 'Amount ₹', 'Balance effect ₹'], [
      ...filtered.map((row) => [row.day, tr(row.type), row.category ? tr(row.category) : row.category, names.get(row.accountId), row.party || row.note, money(row.amount), money(row.effect)]),
      ...accounts.map((row) => ['', tr('Current balance'), '', row.name, '', money(row.balance)]),
    ], tr('Period receipts ₹{received} · Expenses ₹{expenses} · Net posted cash movement ₹{net}. Account balances are current.', {
      received: money(received), expenses: money(expenses), net: money(sum(filtered, 'effect')),
    }) + (margin === null ? '' : ' ' + tr('Estimated factory sales gross margin ₹{margin} uses current product costs.', { margin: money(margin) })));
  }],
  team: ['Team / Payroll Report', async (api, range, _outletOnly, tr) => {
    const { attendance, team, payroll, tasks } = await api('reports/attendance' + query(range));
    const names = new Map(team.map((member) => [member._id, member.name]));
    return table(['Date', 'Member', 'Activity', 'Status / detail', 'Late minutes', 'Overtime minutes', 'Paid ₹'], [
      ...attendance.map((row) => [row.date, names.get(row.memberId), tr('Attendance'), tr(row.status), row.timing?.lateMinutes, row.timing?.overtimeMinutes]),
      ...payroll.map((row) => [row.day, row.name, tr('Payroll'), row.month, '', '', money(row.net)]),
      ...tasks.map((row) => [day(row.completedAt), row.completedBy, tr('Task completed'), row.title]),
    ].sort((a, b) => a[0].localeCompare(b[0])));
  }],
  machinery: ['Machinery Report', async (api, range, _outletOnly, tr) => {
    const inside = selectedDates(range);
    const { machines, faults, completed, tasks, assignedOverdue = [] } = await api('machinery');
    const names = new Map(machines.map((machine) => [machine._id, machine.name]));
    return table(['Date', 'Machine', 'Activity', 'Status / detail', 'Operator', 'Repair cost ₹'], [
      ...faults.flatMap((row) => row.history.filter((entry) => inside(entry.at)).map((entry) =>
        [day(entry.at), names.get(row.machineId), tr('Fault'), tr(entry.status) + ' / ' + (entry.problem ?? row.problem),
          entry.by, entry.repairCost?.toFixed(2)])),
      ...completed.filter((row) => inside(row.completedAt)).map((row) =>
        [day(row.completedAt), names.get(row.machineId), tr('Oiling'), tr(row.late ? 'Completed late' : 'Completed'), row.completedBy]),
      ...tasks.filter((row) => row.missed && inside(row.dueDate)).map((row) =>
        [row.dueDate, names.get(row.machineId), tr('Oiling'), tr('Overdue')]),
      ...assignedOverdue.filter((row) => inside(row.dueDate)).flatMap((row) =>
        (row.machinesCovered ?? [{ id: row.machineId }]).map(({ id, name }) =>
          [row.dueDate, names.get(id) ?? name ?? row.title, tr('Oiling'), tr('Overdue')])),
      ...machines.flatMap((machine) => [['Warranty', machine.warrantyEnd], ['Guarantee', machine.guaranteeEnd]]
        .filter(([, date]) => inside(date)).map(([kind, date]) => [date, machine.name, tr(kind), tr('Expiry')])),
    ].sort((a, b) => a[0].localeCompare(b[0])));
  }],
};

const reportSources = {
  stock: 'Purchases & Stock',
  production: 'Production Batches',
  partySales: 'Sales & Billing and customer collections',
  dailySales: 'Sales & Billing and customer collections',
  productSales: 'Sales & Billing and Sales Returns',
  wastage: 'Production Batches, Purchases & Stock, Sales Returns and Outlets',
  quality: 'RO Filter Reporting and Tasks',
  outlet: 'Outlet Management',
  returns: 'Sales Returns',
  samples: 'Samples',
  finance: 'Accounts, Sales & Billing, Sales Returns and Costing',
  team: 'Team Management, Payroll and Tasks',
  machinery: 'Machinery Management and oiling tasks',
};

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^\s*[=+@-]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export default function FactoryReports({ api, outletOnly = false }) {
  const { tr, translateMessage } = useLanguage();
  const today = day(new Date());
  const [type, setType] = useState(outletOnly ? 'outlet' : 'stock');
  const [from, setFrom] = useState(today.slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [category, setCategory] = useState('');
  const [product, setProduct] = useState('');
  const [outlet, setOutlet] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const categoryIndex = result?.headers.indexOf('Category') ?? -1;
  const productIndex = result?.headers.findIndex((header) =>
    ['Product', 'Flavour', 'Item', 'Item / flavour', 'Item / reference'].includes(header)) ?? -1;
  const outletIndex = result?.headers.indexOf('Outlet') ?? -1;
  const values = (index) => index < 0 ? [] : [...new Set(result.rows.map((row) => row[index]).filter(Boolean))].sort();
  const visible = result?.rows.filter((row) => (!category || row[categoryIndex] === category) && (!product || row[productIndex] === product) && (!outlet || row[outletIndex] === outlet)) ?? [];

  function reset(set, value) {
    set(value);
    setResult(null);
    setError('');
    setCategory('');
    setProduct('');
    setOutlet('');
  }

  async function generate(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    setCategory('');
    setProduct('');
    setOutlet('');
    try {
      const [title, load] = definitions[type];
      setResult({ ...await load(api, { from, to }, outletOnly, tr), title });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function exportReport(format) {
    const filename = type + '-' + from + '-to-' + to;
    const translatedHeaders = result.headers.map((header) => tr(header));
    if (format === 'csv') {
      const text = [translatedHeaders, ...visible].map((row) => result.headers.map((_, index) => csvCell(row[index])).join(',')).join('\r\n');
      download(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }), filename + '.csv');
    } else if (format === 'xlsx') {
      download(reportWorkbook(translatedHeaders, visible), filename + '.xlsx');
    } else {
      const widths = result.headers.map(() => Math.floor(1070 / result.headers.length));
      download(tableReportPdf(tr(result.title), from + ' ' + tr('to') + ' ' + to, translatedHeaders, visible, widths), filename + '.pdf');
    }
  }

  return <div className="outlet-module factory-operations">
    <PageHeader title={outletOnly ? tr('Outlet Report') : tr('Reports')} />
    <form className="card factory-report-toolbar" data-outlet-only={outletOnly} onSubmit={generate}>
      {!outletOnly && <Dropdown label={tr('Report')} value={type} disabled={busy}
        options={Object.entries(definitions).map(([value, [label]]) => ({ value, label: tr(label) }))}
        onChange={(value) => reset(setType, value)} />}
      <ExpiryCalendar label={tr('From')} value={from} max={to} todayValue={today} required disabled={busy}
        onChange={(value) => reset(setFrom, value)} />
      <ExpiryCalendar label={tr('To')} value={to} min={from} max={today} todayValue={today} required disabled={busy}
        onChange={(value) => reset(setTo, value)} />
      <button type="submit" className="primary" disabled={busy}>{busy ? tr('Generating…') : tr('Generate report')}</button>
      <p className="factory-report-source"><strong>{tr('Data source')}</strong> {tr(reportSources[type])}</p>
    </form>
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {result && <section className="outlet-workspace factory-report-table">
      <div className="outlet-toolbar factory-report-results-toolbar">
        <div className="factory-report-title"><h2>{tr(result.title)}</h2>
          <span className="muted">{visible.length} {tr(visible.length === 1 ? 'row' : 'rows')}</span></div>
        <div className="factory-report-controls">
          {categoryIndex >= 0 && <Dropdown ariaLabel={tr('Filter report by category')} value={category} onChange={setCategory}
            options={[{ value: '', label: tr('All categories') }, ...values(categoryIndex).map((value) => ({ value, label: value }))]} />}
          {productIndex >= 0 && <Dropdown ariaLabel={tr('Filter report by product')} value={product} onChange={setProduct}
            options={[{ value: '', label: tr('All products') }, ...values(productIndex).map((value) => ({ value, label: value }))]} />}
          {outletIndex >= 0 && !outletOnly && <Dropdown ariaLabel={tr('Filter report by outlet')} value={outlet} onChange={setOutlet}
            options={[{ value: '', label: tr('All outlets') }, ...values(outletIndex).map((value) => ({ value, label: value }))]} />}
          <div className="factory-report-exports" role="group" aria-label={tr('Download report')}>
            <button type="button" aria-label={tr('Download CSV')} disabled={!visible.length} onClick={() => exportReport('csv')}>{tr('CSV')}</button>
            <button type="button" aria-label={tr('Download Excel')} disabled={!visible.length} onClick={() => exportReport('xlsx')}>{tr('Excel')}</button>
            <button type="button" aria-label={tr('Download PDF')} disabled={!visible.length} onClick={() => exportReport('pdf')}>{tr('PDF')}</button>
          </div>
        </div>
      </div>
      {result.note && <p className="dialog-body muted">{result.note}</p>}
      {visible.length ? <div className="material-table-wrap"><table className="material-table">
        <thead><tr>{result.headers.map((header) => <th scope="col" key={header}>{tr(header)}</th>)}</tr></thead>
        <tbody>{visible.map((row, index) => <tr key={index}>{result.headers.map((header, column) => <td key={header} data-label={tr(header)}>
          {header === 'Photo' && row[column] ? <a href={row[column]} target="_blank" rel="noreferrer">{tr('View photo')}</a> :
            row[column] == null || row[column] === '' ? '—' : row[column]}
        </td>)}</tr>)}</tbody>
      </table></div> : <p className="dialog-body">{tr('No records match these filters.')}</p>}
    </section>}
  </div>;
}
