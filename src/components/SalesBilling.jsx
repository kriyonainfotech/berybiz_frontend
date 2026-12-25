import { useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import { salesInvoicePdf } from './attendancePdf.js';
import { downloadEwayBillJson, extractPincode, extractPlace, normalizeVehicleNo } from './ewayBill.js';
import { trStatic, useLanguage } from '../i18n/index.jsx';
import './SalesBilling.css';

const choices = (values, tr) => values.map((value) => ({ value, label: tr ? tr(value) : value }));
const money = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const billDate = (value) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const paise = (value) => Math.round(Number(value) * 100);
const qtyInt = (value) => (value === '' || value === null || value === undefined ? 0 : Number(value));
const roundRatio = (amount, numerator, denominator) =>
  Number((BigInt(amount) * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
const newLine = () => ({
  key: crypto.randomUUID(),
  flavourId: '',
  boxes: '',
  boxRate: '',
  boxTotal: '',
  loose: '',
  bottleRate: '',
  bottleTotal: '',
  discount: '',
  lineTotal: '',
  gstRate: '',
  hsn: '',
  taxMode: 'GST extra',
});
const fmtNum = (paiseValue) => {
  if (!Number.isFinite(paiseValue) || paiseValue <= 0) return '';
  const rupees = paiseValue / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
};
function lineGrossPaise(line) {
  const boxes = qtyInt(line.boxes);
  const loose = qtyInt(line.loose);
  const boxRate = paise(line.boxRate);
  const bottleRate = paise(line.bottleRate);
  return (boxes > 0 && boxRate > 0 ? boxes * boxRate : 0) +
    (loose > 0 && bottleRate > 0 ? loose * bottleRate : 0);
}
function syncLineTotal(line) {
  const gross = lineGrossPaise(line);
  const disc = paise(line.discount) > 0 ? paise(line.discount) : 0;
  return { ...line, lineTotal: gross > 0 ? fmtNum(Math.max(0, gross - disc)) : '' };
}
function updateUnitFields(line, prefix, field, value) {
  const qtyKey = prefix === 'box' ? 'boxes' : 'loose';
  const rateKey = prefix === 'box' ? 'boxRate' : 'bottleRate';
  const totalKey = prefix === 'box' ? 'boxTotal' : 'bottleTotal';
  const next = { ...line, [field]: value };
  const qty = qtyInt(next[qtyKey]);
  const rate = paise(next[rateKey]);
  const total = paise(next[totalKey]);
  if (field === qtyKey) {
    if (qty > 0 && rate > 0) next[totalKey] = fmtNum(qty * rate);
    else if (qty > 0 && total > 0) next[rateKey] = fmtNum(Math.round(total / qty));
    else if (qty <= 0) next[totalKey] = '';
  } else if (field === rateKey) {
    next[totalKey] = qty > 0 && rate > 0 ? fmtNum(qty * rate) : '';
  } else if (field === totalKey) {
    if (value === '') next[rateKey] = '';
    else if (qty > 0 && total > 0) next[rateKey] = fmtNum(Math.round(total / qty));
  }
  return syncLineTotal(next);
}
function updateLineTotal(line, value) {
  const next = { ...line, lineTotal: value };
  if (value === '') return { ...next, discount: '' };
  const target = paise(value);
  const gross = lineGrossPaise(next);
  if (gross <= 0 || !Number.isFinite(target) || target <= 0) return next;
  if (target <= gross) {
    return { ...next, discount: target === gross ? '' : fmtNum(gross - target) };
  }
  const boxes = qtyInt(next.boxes);
  const loose = qtyInt(next.loose);
  const hasBox = boxes > 0 && paise(next.boxRate) > 0;
  const hasLoose = loose > 0 && paise(next.bottleRate) > 0;
  next.discount = '';
  if (hasBox && !hasLoose) {
    const newRate = Math.round(target / boxes);
    next.boxRate = fmtNum(newRate);
    next.boxTotal = fmtNum(boxes * newRate);
  } else if (hasLoose && !hasBox) {
    const newRate = Math.round(target / loose);
    next.bottleRate = fmtNum(newRate);
    next.bottleTotal = fmtNum(loose * newRate);
  } else if (hasBox && hasLoose) {
    const boxGross = boxes * paise(next.boxRate);
    const newBoxGross = roundRatio(target, boxGross, gross);
    const newBoxRate = Math.round(newBoxGross / boxes);
    const remaining = Math.max(loose, target - boxes * newBoxRate);
    const newBottleRate = Math.round(remaining / loose);
    next.boxRate = fmtNum(newBoxRate);
    next.boxTotal = fmtNum(boxes * newBoxRate);
    next.bottleRate = fmtNum(newBottleRate);
    next.bottleTotal = fmtNum(loose * newBottleRate);
  }
  return next;
}
const billTypes = { GST: 'GST Bill', 'No GST': 'Without GST Bill' };
const billLabel = (bill, tr) => billTypes[bill.billType] ? tr(billTypes[bill.billType]) : '';
function lineTypeInfo(line, flavourMap) {
  const flavour = flavourMap?.get(line.flavourId);
  return {
    machine: line.machine || flavour?.machine || '',
    bottleMl: line.bottleMl || flavour?.bottleMl || 0,
  };
}
function findLastCustomerBill(bills, partyId) {
  if (!partyId || partyId === '__new__') return null;
  return (bills ?? []).find((bill) => bill.party?.id === partyId) ?? null;
}
function findLastFlavourRates(bills, partyId, flavourId) {
  if (!partyId || partyId === '__new__' || !flavourId) return null;
  let boxRate = '';
  let bottleRate = '';
  let hsn = '';
  let gstRate = '';
  let taxMode = '';
  let number = '';
  for (const bill of bills ?? []) {
    if (bill.party?.id !== partyId) continue;
    for (const line of bill.lines ?? []) {
      if (line.flavourId !== flavourId) continue;
      if (!number) number = bill.number;
      if (!boxRate && line.unit === 'Box' && line.rate > 0) boxRate = fmtNum(line.rate);
      if (!bottleRate && line.unit === 'Bottle' && line.rate > 0) bottleRate = fmtNum(line.rate);
      if (!hsn && line.hsn) {
        hsn = line.hsn;
        gstRate = line.gstRate ? fmtNum(line.gstRate) : '';
        taxMode = line.taxMode === 'GST included' ? 'GST included' : 'GST extra';
      }
    }
    if (boxRate && bottleRate && hsn) break;
  }
  if (!boxRate && !bottleRate && !hsn) return null;
  return { boxRate, bottleRate, hsn, gstRate, taxMode, number };
}
function applyLastRatesToLine(line, history) {
  if (!history) return { ...line, rateHint: '' };
  let next = { ...line };
  if (history.boxRate) {
    next.boxRate = history.boxRate;
    const qty = qtyInt(next.boxes);
    next.boxTotal = qty > 0 ? fmtNum(qty * paise(history.boxRate)) : '';
  }
  if (history.bottleRate) {
    next.bottleRate = history.bottleRate;
    const qty = qtyInt(next.loose);
    next.bottleTotal = qty > 0 ? fmtNum(qty * paise(history.bottleRate)) : '';
  }
  if (history.hsn && !next.hsn) next.hsn = history.hsn;
  if (history.gstRate && next.gstRate === '') next.gstRate = history.gstRate;
  if (history.taxMode && next.gstRate === history.gstRate) next.taxMode = history.taxMode;
  next.rateHint = history.number;
  return syncLineTotal(next);
}
function buildLinesFromBill(bill, flavours) {
  if (!bill?.lines?.length) return [];
  const flavourMap = new Map((flavours ?? []).map((f) => [f.id, f]));
  const grouped = new Map();
  for (const row of bill.lines) {
    if (!flavourMap.has(row.flavourId)) continue;
    let entry = grouped.get(row.flavourId);
    if (!entry) {
      entry = {
        ...newLine(),
        flavourId: row.flavourId,
        hsn: row.hsn || '',
        gstRate: row.gstRate ? fmtNum(row.gstRate) : '',
        taxMode: row.taxMode === 'GST included' ? 'GST included' : 'GST extra',
        rateHint: bill.number,
      };
      grouped.set(row.flavourId, entry);
    }
    if (row.unit === 'Box') {
      entry.boxes = String(qtyInt(entry.boxes) + (row.quantity || 0));
      if (row.rate > 0) entry.boxRate = fmtNum(row.rate);
    } else if (row.unit === 'Bottle') {
      entry.loose = String(qtyInt(entry.loose) + (row.quantity || 0));
      if (row.rate > 0) entry.bottleRate = fmtNum(row.rate);
    }
  }
  const result = [];
  for (const entry of grouped.values()) {
    const flavour = flavourMap.get(entry.flavourId);
    const packSize = Number(flavour?.packSize) || 1;
    let remaining = Math.max(0, flavour?.bottles ?? 0);
    const fitBoxes = Math.min(qtyInt(entry.boxes), Math.floor(remaining / packSize));
    entry.boxes = fitBoxes > 0 ? String(fitBoxes) : '';
    remaining -= fitBoxes * packSize;
    const fitLoose = Math.min(qtyInt(entry.loose), remaining);
    entry.loose = fitLoose > 0 ? String(fitLoose) : '';
    if (entry.boxes && entry.boxRate) entry.boxTotal = fmtNum(qtyInt(entry.boxes) * paise(entry.boxRate));
    if (entry.loose && entry.bottleRate) entry.bottleTotal = fmtNum(qtyInt(entry.loose) * paise(entry.bottleRate));
    result.push(syncLineTotal(entry));
  }
  return result;
}

const emptyCustomer = () => ({ id: crypto.randomUUID(), name: '', number: '', address: '', gst: '' });
const emptyCustomerDetails = () => ({ name: '', number: '', address: '', gst: '' });
const newBill = () => ({ id: crypto.randomUUID(), partyId: '', newCustomer: emptyCustomer(), customerDetails: emptyCustomerDetails(), category: '', fulfilment: 'Pickup', driverId: '', vehicleNo: '',
  payment: 'Paid', accountId: '', newAccount: { name: '', type: 'Cash', partner: '' }, returnDays: '0', billDiscount: '', billType: '', lastBillNumber: '', lines: [newLine()] });

function expandLine(line, billType) {
  const boxes = qtyInt(line.boxes);
  const loose = qtyInt(line.loose);
  const boxRate = paise(line.boxRate);
  const bottleRate = paise(line.bottleRate);
  const discount = paise(line.discount);
  const hasBox = boxes > 0;
  const hasLoose = loose > 0;
  if (!Number.isInteger(boxes) || boxes < 0 || boxes > 100000 ||
      !Number.isInteger(loose) || loose < 0 || loose > 100000 ||
      (!hasBox && !hasLoose) ||
      !Number.isSafeInteger(discount) || discount < 0) return null;
  if (hasBox && (!Number.isSafeInteger(boxRate) || boxRate <= 0)) return null;
  if (hasLoose && (!Number.isSafeInteger(bottleRate) || bottleRate <= 0)) return null;
  const boxGross = hasBox ? boxes * boxRate : 0;
  const looseGross = hasLoose ? loose * bottleRate : 0;
  const totalGross = boxGross + looseGross;
  if (discount >= totalGross) return null;
  let boxDiscount = 0;
  let looseDiscount = 0;
  if (hasBox && hasLoose) {
    boxDiscount = roundRatio(discount, boxGross, totalGross);
    if (boxDiscount >= boxGross) boxDiscount = boxGross - 1;
    if (discount - boxDiscount >= looseGross) boxDiscount = discount - (looseGross - 1);
    looseDiscount = discount - boxDiscount;
  } else if (hasBox) {
    boxDiscount = discount;
  } else {
    looseDiscount = discount;
  }
  const tax = billType === 'No GST'
    ? { hsn: '', gstRate: 0, taxMode: 'No GST' }
    : { hsn: line.hsn, gstRate: paise(line.gstRate), taxMode: line.taxMode };
  const rows = [];
  if (hasBox) rows.push({ flavourId: line.flavourId, unit: 'Box', quantity: boxes, rate: boxRate, discount: boxDiscount, ...tax });
  if (hasLoose) rows.push({ flavourId: line.flavourId, unit: 'Bottle', quantity: loose, rate: bottleRate, discount: looseDiscount, ...tax });
  return rows;
}

function estimateBill(draft) {
  if (!draft.billType) return null;
  const billDiscount = paise(draft.billDiscount);
  const items = [];
  for (const line of draft.lines) {
    if (draft.billType === 'GST') {
      const gstRate = paise(line.gstRate);
      if (line.gstRate === '' || !Number.isInteger(gstRate) || gstRate < 0 || gstRate > 10000) return null;
    }
    const expanded = expandLine(line, draft.billType);
    if (!expanded) continue;
    for (const row of expanded) {
      const amount = row.quantity * row.rate - row.discount;
      if (amount <= 0) return null;
      items.push({ amount, price: { taxMode: row.taxMode, gstRate: row.gstRate } });
    }
  }
  if (!items.length || !Number.isSafeInteger(billDiscount) || billDiscount < 0) return null;
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (billDiscount >= subtotal) return null;
  let running = 0;
  let allocated = 0;
  let taxable = 0;
  let gst = 0;
  for (const { amount, price } of items) {
    running += amount;
    const cumulative = roundRatio(billDiscount, running, subtotal);
    const net = amount - (cumulative - allocated);
    allocated = cumulative;
    const base = price.taxMode === 'GST included' ? roundRatio(net, 10000, 10000 + price.gstRate) : net;
    taxable += base;
    gst += price.taxMode === 'GST included' ? net - base : roundRatio(base, price.gstRate, 10000);
  }
  return { billType: draft.billType, subtotal, billDiscount, taxable, gst, total: taxable + gst };
}

function Records({ headings, rows, empty, tableClass = '' }) {
  const { tr } = useLanguage();
  if (!rows.length) return <p className="muted sales-empty">{empty ? tr(empty) : empty}</p>;
  return <div className="material-table-wrap"><table className={`material-table mobile-record-table ${tableClass}`}>
    <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{tr(heading)}</th>)}</tr></thead>
    <tbody>{rows.map(([id, ...cells]) => <tr key={id}>{cells.map((cell, index) =>
      <td key={headings[index]} data-label={tr(headings[index])} className={index === 0 ? 'mobile-record-title' : undefined}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

function Amount({ label, value, onChange, required = false }) {
  return <label>{label}<input type="number" min={required ? '0.01' : '0'} max="1000000" step="0.01" required={required}
    value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function InvoiceTotals({ bill, estimated = false }) {
  const { tr } = useLanguage();
  return <dl className="sales-totals">
    <div><dt>{tr('Bill discount')}</dt><dd>{money(bill.billDiscount)}</dd></div>
    {bill.billType !== 'No GST' && <>
      <div><dt>{tr('Before GST')}</dt><dd>{money(bill.taxable)}</dd></div>
      <div><dt>{tr('GST')}</dt><dd>{money(bill.gst)}</dd></div>
    </>}
    {bill.returnedTotal > 0 && <>
      <div><dt>{tr('Original total')}</dt><dd>{money(bill.total)}</dd></div>
      <div><dt>{tr('Returns credited')}</dt><dd>{money(bill.returnedTotal)}</dd></div>
    </>}
    <div><dt>{tr(estimated ? 'Estimated total' : bill.returnedTotal > 0 ? 'Adjusted total' : 'Total')}</dt>
      <dd>{money(bill.netTotal ?? bill.total)}</dd></div>
  </dl>;
}

function Invoice({ bill, companyName, logoSource, company, flavourMap }) {
  const { tr } = useLanguage();
  const showGst = bill.billType !== 'No GST';
  return <article className="sales-invoice">
    <header>
      <div className="sales-invoice-brand"><img src={logoSource} alt="" /><strong>{companyName}</strong></div>
      <div><h2>{billLabel(bill, tr) || company?.invoiceTitle || tr('Sales invoice')} {bill.number || tr('Preview')}</h2><span>{billDate(bill.date)}</span></div>
    </header>
    {(company?.address || company?.gst) && <div className="sales-invoice-meta">
      <div>{company.address}</div>{company.gst && <div>{tr('Seller GSTIN')} {company.gst}</div>}
    </div>}
    <div className="sales-invoice-meta">
      <div><strong>{bill.party.name}</strong><div>{bill.party.address}</div><div>{bill.party.number}</div>
        {bill.party.gst && <div>GSTIN {bill.party.gst}</div>}</div>
      <div><strong>{bill.category} · {tr(bill.payment)}</strong>{bill.account && <div>{bill.account.name}</div>}
        <div>{tr('Return validity {days} days', { days: bill.returnDays })}</div>
        {bill.driver ? <div>{tr('Dispatch with')} {bill.driver.name} · {bill.vehicleNo || bill.driver.vehicle}</div>
          : bill.vehicleNo ? <div>{tr('Vehicle number')}: {bill.vehicleNo}</div> : null}
        {bill.ewayBillNumber && <div>{tr('E-Way Bill')}: <strong>{bill.ewayBillNumber}</strong>{bill.ewayValidTill ? ` · ${tr('Valid till')} ${bill.ewayValidTill}` : ''}</div>}</div>
    </div>
    <Records headings={['Item', ...(showGst ? ['HSN'] : []), 'Quantity', 'Rate', 'Discount', ...(showGst ? ['GST'] : []), 'Total']}
      rows={bill.lines.map((line, index) => {
        const { machine, bottleMl } = lineTypeInfo(line, flavourMap);
        const qtyText = line.unit === 'Box' && line.bottles
          ? <>{line.quantity} {tr(line.unit)}<small className="flavour-row-meta">{line.bottles} {tr('bottles')}</small></>
          : line.quantity + ' ' + tr(line.unit);
        const itemCell = <>{line.name}{(machine || bottleMl > 0) && <small className="flavour-row-meta">
          {[machine ? tr(machine) : '', bottleMl ? `${bottleMl} ml` : ''].filter(Boolean).join(' · ')}
        </small>}</>;
        return [index, itemCell, ...(showGst ? [line.hsn || '—'] : []), qtyText,
          money(line.rate), money(line.discount + line.allocatedDiscount),
          ...(showGst ? [line.gstRate / 100 + '% · ' + money(line.gst)] : []), money(line.total)];
      })} />
    <InvoiceTotals bill={bill} />
    {company?.invoiceFooter && <p className="muted sales-invoice-footer">{company.invoiceFooter}</p>}
  </article>;
}

async function invoiceFile(bill, companyName, logoSource, company, tr = trStatic) {
  const image = new Image();
  image.src = logoSource;
  await image.decode().catch(() => {});
  const pdf = salesInvoicePdf({
    bill,
    companyName,
    company,
    dateLabel: billDate(bill.date),
    logo: image.naturalWidth ? image : undefined,
    formatMoney: money,
    tr,
  });
  return new File([pdf], bill.number + '.pdf', { type: 'application/pdf' });
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SalesBilling({ api, Dialog, admin, actions, navigation }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState(null);
  const [quote, setQuote] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [shareFile, setShareFile] = useState(null);
  const [correction, setCorrection] = useState(null);
  const [eway, setEway] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const canDelete = admin || actions.includes('delete');
  const companyName = data?.branding?.name || 'Bery Biz';
  const logoSource = data?.branding?.logo || '/favicon.ico';
  const load = useCallback(async () => setData(await api('sales')), [api]);

  useEffect(() => { load().catch((failure) => setError(failure.message)); }, [load]);

  useEffect(() => {
    if (!invoice) return;
    let active = true;
    setShareFile(null);
    const lookup = new Map((data?.flavours ?? []).map((flavour) => [flavour.id, flavour]));
    const enriched = {
      ...invoice,
      lines: (invoice.lines ?? []).map((line) => {
        const info = lineTypeInfo(line, lookup);
        return { ...line, ...(info.machine && { machine: info.machine }), ...(info.bottleMl && { bottleMl: info.bottleMl }) };
      }),
    };
    invoiceFile(enriched, companyName, logoSource, data?.branding, tr).then((file) => { if (active) setShareFile(file); }).catch(() => {});
    return () => { active = false; };
  }, [invoice, data?.flavours, companyName, logoSource, data?.branding, tr]);

  function openEway(bill) {
    setFormError('');
    setEway({
      bill,
      id: crypto.randomUUID(),
      fromPincode: bill.ewayFromPincode ?? extractPincode(data?.branding?.address),
      toPincode: bill.ewayToPincode ?? extractPincode(bill.party?.address),
      fromPlace: bill.ewayFromPlace ?? extractPlace(data?.branding?.address),
      toPlace: bill.ewayToPlace ?? extractPlace(bill.party?.address),
      vehicleNo: normalizeVehicleNo(bill.ewayVehicleNo ?? bill.vehicleNo ?? bill.driver?.vehicle ?? ''),
      distanceKm: bill.ewayDistanceKm ?? '',
      ewayBillNumber: bill.ewayBillNumber ?? '',
      ewayValidTill: bill.ewayValidTill ?? '',
    });
  }

  function downloadEway() {
    if (!eway) return;
    setFormError('');
    const errors = downloadEwayBillJson(enrichBill(eway.bill), data?.branding, {
      fromPincode: eway.fromPincode,
      toPincode: eway.toPincode,
      fromPlace: eway.fromPlace,
      toPlace: eway.toPlace,
      vehicleNo: eway.vehicleNo,
      distanceKm: eway.distanceKm,
    });
    if (errors.length) setFormError(errors.join(' '));
  }

  async function saveEway(event) {
    event.preventDefault();
    if (!eway) return;
    setBusy(true);
    setFormError('');
    try {
      const updated = await api('sales/bills/' + encodeURIComponent(eway.bill.id) + '/eway', 'PUT', {
        id: eway.id,
        version: eway.bill.version ?? eway.bill.id,
        ewayBillNumber: eway.ewayBillNumber,
        ewayValidTill: eway.ewayValidTill,
        ewayDistanceKm: eway.distanceKm,
        ewayVehicleNo: normalizeVehicleNo(eway.vehicleNo),
        ewayFromPincode: eway.fromPincode,
        ewayToPincode: eway.toPincode,
        ewayFromPlace: eway.fromPlace,
        ewayToPlace: eway.toPlace,
      });
      setInvoice((current) => current?.id === updated.id ? { ...current, ...updated } : current);
      setEway(null);
      await load().catch((failure) => setError(failure.message));
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function openCorrection(mode, bill) {
    setFormError('');
    setCorrection({ mode, bill, id: crypto.randomUUID(), category: bill.category,
      returnDays: bill.returnDays, accountId: bill.account?.id ?? '' });
  }

  async function saveCorrection(event) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const { mode, id, bill, category, returnDays, accountId } = correction;
      await api('sales/bills/' + encodeURIComponent(bill.id), mode === 'delete' ? 'DELETE' : 'PUT',
        { id, category, returnDays: Number(returnDays), accountId });
      setCorrection(null);
      await load().catch((failure) => setError(failure.message));
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function openBill() {
    setFormError('');
    setQuote(null);
    setEditor('bill');
    setDraft(newBill());

  }

  function change(patch) {
    setDraft((value) => ({ ...value, ...patch }));
    setQuote(null);
  }

  function changeLine(key, patch) {
    change({ lines: draft.lines.map((line) => line.key === key ? { ...line, ...patch } : line) });
  }

  function changeUnit(key, prefix, field, value) {
    change({ lines: draft.lines.map((line) => line.key === key ? updateUnitFields(line, prefix, field, value) : line) });
  }

  function changeLineTotal(key, value) {
    change({ lines: draft.lines.map((line) => line.key === key ? updateLineTotal(line, value) : line) });
  }

  function selectFlavour(line, flavourId) {
    const history = findLastFlavourRates(data?.bills, draft.partyId, flavourId);
    const updated = applyLastRatesToLine({ ...line, flavourId, boxRate: '', boxTotal: '', bottleRate: '', bottleTotal: '', discount: '', lineTotal: '' }, history);
    change({ lines: draft.lines.map((item) => item.key === line.key ? updated : item) });
  }

  function selectCustomer(id) {
    if (!id) {
      change({
        partyId: '',
        newCustomer: emptyCustomer(),
        customerDetails: emptyCustomerDetails(),
        category: '',
        lastBillNumber: '',
        lines: draft.lines.map((line) => ({ ...line, rateHint: '' })),
      });
      return;
    }
    if (id === '__new__') {
      change({
        partyId: id,
        newCustomer: emptyCustomer(),
        customerDetails: emptyCustomerDetails(),
        category: draft.category || data.categories[0] || '',
        lastBillNumber: '',
        lines: draft.lines.map((line) => ({ ...line, rateHint: '' })),
      });
      return;
    }
    const party = data.parties.find((item) => item.id === id);
    const lastBill = findLastCustomerBill(data?.bills, id);
    const activeAccount = lastBill?.account && data.accounts.some((acc) => acc.id === lastBill.account.id) ? lastBill.account.id : '';
    const activeDriver = lastBill?.driver && (data.drivers ?? []).some((drv) => drv.id === lastBill.driver.id) ? lastBill.driver.id : '';
    const isBlankDraft = draft.lines.every((line) => !line.flavourId && !line.boxes && !line.loose);
    const loadedLines = lastBill && isBlankDraft ? buildLinesFromBill(lastBill, data?.flavours) : [];
    change({
      partyId: id,
      category: party?.category ?? lastBill?.category ?? '',
      customerDetails: {
        name: party?.name ?? lastBill?.party?.name ?? '',
        number: party?.number ?? lastBill?.party?.number ?? '',
        address: party?.address ?? lastBill?.party?.address ?? '',
        gst: party?.gst ?? lastBill?.party?.gst ?? '',
      },
      ...(lastBill && {
        payment: lastBill.payment || draft.payment,
        accountId: lastBill.payment === 'Paid' ? (activeAccount || draft.accountId) : '',
        fulfilment: lastBill.fulfilment || draft.fulfilment,
        driverId: lastBill.fulfilment === 'Dispatch' ? activeDriver : '',
        vehicleNo: lastBill.vehicleNo || lastBill.ewayVehicleNo || lastBill.driver?.vehicle || draft.vehicleNo || '',
        returnDays: lastBill.returnDays !== undefined ? String(lastBill.returnDays) : draft.returnDays,
        ...(lastBill.billType && { billType: lastBill.billType }),
      }),
      lastBillNumber: lastBill?.number ?? '',
      lines: loadedLines.length ? loadedLines : draft.lines.map((line) => line.flavourId
        ? applyLastRatesToLine(line, findLastFlavourRates(data?.bills, id, line.flavourId))
        : line),
    });
  }

  function changeCustomerField(field, value) {
    if (draft.partyId && draft.partyId !== '__new__') {
      change({ customerDetails: { ...draft.customerDetails, [field]: value } });
      return;
    }
    change({
      partyId: '__new__',
      category: draft.category || data.categories[0] || '',
      newCustomer: { ...draft.newCustomer, [field]: value },
    });
  }

  function payload() {
    const { newCustomer, customerDetails, newAccount, ...bill } = draft;
    const lines = [];
    for (const line of draft.lines) {
      const expanded = expandLine(line, draft.billType);
      if (expanded) lines.push(...expanded);
    }
    return {
      ...bill,
      ...(draft.partyId === '__new__' && { newCustomer }),
      ...(draft.partyId && draft.partyId !== '__new__' && { customerDetails }),
      ...(draft.payment === 'Paid' && draft.accountId === '__new__' && { newAccount }),
      billDiscount: paise(draft.billDiscount),
      returnDays: Number(draft.returnDays),
      lines,
    };
  }

  async function save(event) {
    event.preventDefault();
    if (!draft.billType) {
      setFormError(tr('Choose a bill type.'));
      return;
    }
    if (!data.manualBillPricing) {
      setFormError(tr('Restart the backend to use manual billing prices.'));
      return;
    }
    const expandedLines = [];
    for (const line of draft.lines) {
      if (!line.flavourId) {
        setFormError(tr('Select a flavour for each item.'));
        return;
      }
      const boxes = qtyInt(line.boxes);
      const loose = qtyInt(line.loose);
      if (boxes <= 0 && loose <= 0) {
        setFormError(tr('Enter boxes or loose bottles for each item.'));
        return;
      }
      if (boxes > 0 && !(paise(line.boxRate) > 0)) {
        setFormError(tr('Enter price per box for each item with boxes.'));
        return;
      }
      if (loose > 0 && !(paise(line.bottleRate) > 0)) {
        setFormError(tr('Enter price per bottle for each item with loose bottles.'));
        return;
      }
      const expanded = expandLine(line, draft.billType);
      if (!expanded) {
        setFormError(tr('Enter valid quantity, rate and discount for each item.'));
        return;
      }
      expandedLines.push(...expanded);
    }
    if (expandedLines.length > 50) {
      setFormError(tr('A bill can have up to 50 box/bottle lines.'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      if (!quote) {
        setQuote(await api('sales/quote', 'POST', payload()));
        return;
      }
      setInvoice(await api('sales/bills', 'POST', { ...payload(), quotedTotal: quote.total }));
      setEditor(null);
      setError('');
      await load().catch((failure) => setError(failure.message));
    } catch (failure) {
      setFormError(failure.message);
      setQuote(null);
    } finally {
      setBusy(false);
    }
  }

  const showInvoice = (bill) => { setFormError(''); setShareFile(null); setInvoice(bill); };
  function enrichBill(bill) {
    if (!bill) return bill;
    return {
      ...bill,
      lines: (bill.lines ?? []).map((line) => {
        const info = lineTypeInfo(line, flavourMap);
        return { ...line, ...(info.machine && { machine: info.machine }), ...(info.bottleMl && { bottleMl: info.bottleMl }) };
      }),
    };
  }

  async function savePdf() {
    try { download(shareFile ?? await invoiceFile(enrichBill(invoice), companyName, logoSource, data?.branding, tr)); } catch (failure) { setFormError(failure.message); }
  }
  async function downloadBillPdf(bill) {
    setError('');
    try { download(await invoiceFile(enrichBill(bill), companyName, logoSource, data?.branding, tr)); } catch (failure) { setError(failure.message); }
  }
  async function sharePdf() {
    try {
      await navigator.share({ files: [shareFile], title: tr('Invoice') + ' ' + invoice.number });
    } catch (failure) {
      if (failure.name !== 'AbortError') setFormError(failure.message);
    }
  }
  const flavourMap = new Map((data?.flavours ?? []).map((flavour) => [flavour.id, flavour]));
  const whatsappText = invoice && [
    (billLabel(invoice, tr) || data?.branding?.invoiceTitle || tr('Sales invoice')) + ' — ' + companyName,
    invoice.number + ' · ' + billDate(invoice.date),
    ...(data?.branding?.gst ? [tr('Seller GSTIN') + ': ' + data.branding.gst] : []),
    tr('Customer') + ': ' + invoice.party.name + (invoice.party.gst ? ' (GSTIN: ' + invoice.party.gst + ')' : ''),
    '---',
    ...invoice.lines.map((line) => {
      const { machine, bottleMl } = lineTypeInfo(line, flavourMap);
      const kind = [machine ? tr(machine) : '', bottleMl ? `${bottleMl} ml` : ''].filter(Boolean).join(' · ');
      const hsn = line.hsn ? ' [HSN ' + line.hsn + ']' : '';
      const tax = invoice.billType === 'No GST' ? '' : ' | GST ' + Number(((line.gstRate ?? 0) / 100).toFixed(2)) + '%: ' + money(line.gst);
      return line.name + (kind ? ' (' + kind + ')' : '') + hsn + ' × ' + line.quantity + ' ' + tr(line.unit) + ' × ' + money(line.rate) + tax + ' = ' + money(line.total);
    }),
    '---',
    ...(invoice.billDiscount > 0 ? [tr('Bill discount') + ': ' + money(invoice.billDiscount)] : []),
    ...(invoice.billType === 'No GST' ? [] : [tr('Before GST') + ': ' + money(invoice.taxable), tr('GST') + ': ' + money(invoice.gst)]),
    tr('Total') + ': ' + money(invoice.total),
    ...(invoice.returnedTotal > 0 ? [
      tr('Returns credited') + ': ' + money(invoice.returnedTotal),
      tr('Adjusted total') + ': ' + money(invoice.netTotal ?? invoice.total),
    ] : []),
    tr('Payment') + ': ' + tr(invoice.payment),
    ...(invoice.ewayBillNumber ? [tr('E-Way Bill') + ': ' + invoice.ewayBillNumber + (invoice.ewayValidTill ? ' (' + tr('Valid till') + ' ' + invoice.ewayValidTill + ')' : '')] : []),
    ...(data?.branding?.invoiceFooter ? [data.branding.invoiceFooter] : []),
  ].join('\n');

  const flavourOptions = data?.flavours.map((flavour) => {
    const packSize = Number(flavour.packSize) || 1;
    const boxes = Math.floor(flavour.bottles / packSize);
    const loose = flavour.bottles % packSize;
    const typeLabel = [flavour.machine ? tr(flavour.machine) : '', flavour.bottleMl ? `${flavour.bottleMl} ml` : ''].filter(Boolean).join(' · ');
    const stockLabel = flavour.bottles > 0
      ? `${boxes} ${tr(boxes === 1 ? 'box' : 'boxes')}${loose ? ` + ${loose} ${tr('loose')}` : ''} (${flavour.bottles} ${tr('bottles')})`
      : tr('{count} bottles available', { count: 0 });
    return {
      value: flavour.id,
      label: [flavour.name, typeLabel, stockLabel].filter(Boolean).join(' · '),
      disabled: flavour.bottles <= 0,
    };
  }) ?? [];
  const estimate = editor === 'bill' && !quote ? estimateBill(draft) : null;
  const liveTotals = editor === 'bill' && !quote && draft ? draft.lines.reduce((acc, line) => {
    const flavour = data?.flavours.find((item) => item.id === line.flavourId);
    const boxes = qtyInt(line.boxes);
    const loose = qtyInt(line.loose);
    if (flavour) {
      const packSize = Number(flavour.packSize) || 1;
      acc.bottles += (boxes > 0 ? boxes * packSize : 0) + (loose > 0 ? loose : 0);
    }
    acc.boxes += boxes > 0 ? boxes : 0;
    acc.loose += loose > 0 ? loose : 0;
    const boxGross = boxes > 0 && paise(line.boxRate) > 0 ? boxes * paise(line.boxRate) : 0;
    const looseGross = loose > 0 && paise(line.bottleRate) > 0 ? loose * paise(line.bottleRate) : 0;
    const disc = paise(line.discount) > 0 ? paise(line.discount) : 0;
    acc.subtotal += Math.max(0, boxGross + looseGross - disc);
    return acc;
  }, { bottles: 0, boxes: 0, loose: 0, subtotal: 0 }) : { bottles: 0, boxes: 0, loose: 0, subtotal: 0 };
  const search = query.trim().toLowerCase();
  const partyNames = new Map((data?.parties ?? []).map(({ id, name }) => [id, name]));
  const matchingBills = data?.bills.filter((bill) =>
    [bill.number, bill.party.name, partyNames.get(bill.party.id), bill.category, bill.payment, ...bill.lines.map((line) => line.name)]
      .some((value) => value?.toLowerCase().includes(search))) ?? [];

  return <>
    <PageHeader title={tr('Sales & Billing')}>
      {data && canCreate && <button type="button" className="primary" onClick={openBill}>{tr('New bill')}</button>}
    </PageHeader>
    {navigation}
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {!data && !error && <p>{tr('Loading sales…')}</p>}
    {data && <section className="card production-directory sales-bills-directory" aria-label={tr('Bills')}>
          <div className="production-directory-heading machine-directory-toolbar">
            <h2>{matchingBills.length} {tr(matchingBills.length === 1 ? 'bill' : 'bills')}</h2>
            <input type="search" placeholder={tr('Search invoice, customer, flavour or category')} aria-label={tr('Search bills')} value={query}
              onChange={(event) => setQuery(event.target.value)} />
          </div>
          <Records tableClass="sales-transaction-table" headings={['Invoice', 'Customer', 'Items sold', 'Category', 'Payment', 'Total', 'Actions']}
            rows={matchingBills.map((bill) => [bill.id, <><strong>{bill.number}</strong><small className="flavour-row-meta">{billDate(bill.date)}</small>
              {bill.billType && <small className="flavour-row-meta">{billLabel(bill, tr)}</small>}</>,
              partyNames.get(bill.party.id) ?? bill.party.name, <ul className="sales-bill-items">{bill.lines.map((line, index) => {
                const { machine, bottleMl } = lineTypeInfo(line, flavourMap);
                const detail = [machine ? tr(machine) : '', bottleMl ? `${bottleMl} ml` : ''].filter(Boolean).join(' · ');
                return <li key={index}>
                  <strong>{line.name}</strong>{detail ? ` (${detail})` : ''} · {line.quantity} {tr(line.unit === 'Box' ? (line.quantity === 1 ? 'box' : 'boxes') : (line.quantity === 1 ? 'bottle' : 'bottles'))}
                </li>;
              })}</ul>, bill.category, bill.account?.name ?? tr(bill.payment),
              <><strong>{money(bill.netTotal ?? bill.total)}</strong>{bill.returnedTotal > 0 && <small className="flavour-row-meta">
                {tr('{amount} returned', { amount: money(bill.returnedTotal) })}</small>}</>,
              <MaterialActions label={bill.number} viewTitle={tr('View invoice')} onView={() => showInvoice(bill)}
                downloadTitle={tr('Download PDF')} onDownload={() => downloadBillPdf(bill)}
                onEdit={canEdit ? () => openCorrection('edit', bill) : undefined}
                deleteTitle={tr('Void bill')} onDelete={canDelete ? () => openCorrection('delete', bill) : undefined} />])}
            empty={query ? 'No bills match your search.' : 'No sales bills yet.'} />
    </section>}
    {editor && <Dialog title={tr('New sales bill')} className="sales-dialog sales-bill-dialog" busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={save}>
        <div className="dialog-body sales-bill-body">
          {editor === 'bill' && (quote ? <section className="sales-bill-section sales-bill-preview" aria-label={tr('Invoice preview')}>
            <Invoice bill={quote} companyName={companyName} logoSource={logoSource} company={data?.branding} flavourMap={flavourMap} />
          </section> : <>
            {!flavourOptions.length && <p className="muted">{tr('Add a flavour recipe in Flavour Making first.')}</p>}
            {flavourOptions.length > 0 && flavourOptions.every((option) => option.disabled) &&
              <p className="muted">{tr('No finished stock available.')}</p>}
            <div className="sales-bill-workspace">
              <div className="sales-bill-main">
                <section className="sales-bill-section sales-card-section" aria-labelledby="sales-customer-heading">
                  <div className="sales-section-head">
                    <span className="sales-step-badge" aria-hidden="true">1</span>
                    <h3 id="sales-customer-heading">{tr('Customer details')}</h3>
                    {draft.lastBillNumber && <span className="sales-history-hint">{tr('Loaded from previous bill {number}', { number: draft.lastBillNumber })}</span>}
                  </div>
                  <div className="sales-fields sales-customer-grid">
                    {(() => {
                      const isNewCustomer = !draft.partyId || draft.partyId === '__new__';
                      const customerFields = isNewCustomer ? draft.newCustomer : draft.customerDetails;
                      return <>
                        {draft.partyId === '__new__' ? <div className="contact-name-entry">
                          <label>{tr('Customer name')}
                            <span className="dropdown-control">
                              <input required maxLength="120" autoComplete="off" placeholder={tr('Enter customer name')}
                                value={draft.newCustomer.name} onChange={(event) => changeCustomerField('name', event.target.value)} />
                              <button type="button" className="dropdown-clear" aria-label={tr('Back to saved customers')}
                                title={tr('Back to saved customers')} onClick={() => selectCustomer('')}>&times;</button>
                            </span>
                          </label>
                        </div> : <Dropdown label={tr('Customer name')} value={draft.partyId} disabled={busy}
                          placeholder={data.parties.length ? tr('Select customer') : tr('Select or add customer')}
                          options={[...data.parties.map((party) => ({ value: party.id, label: party.name })),
                            { value: '__new__', label: tr('+ New customer') }]}
                          onClear={draft.partyId ? () => selectCustomer('') : undefined}
                          onChange={selectCustomer} />}
                        <MobileNumberField value={customerFields.number}
                          required={isNewCustomer || Boolean(customerFields.number)}
                          onChange={(number) => changeCustomerField('number', number)} />
                        <label className="sales-field-address">{tr('Customer address')}
                          <input required={isNewCustomer} maxLength="350" autoComplete="off" placeholder={tr('Enter customer address')}
                            value={customerFields.address} onChange={(event) => changeCustomerField('address', event.target.value)} />
                        </label>
                        {draft.billType !== 'No GST' && <label>{tr('GSTIN (optional)')}
                          <input maxLength="15" placeholder="24ABCDE1234F1Z5" value={customerFields.gst}
                            onChange={(event) => changeCustomerField('gst', event.target.value.toUpperCase())} />
                        </label>}
                      </>;
                    })()}
                  </div>
                </section>
                <section className="sales-bill-section sales-card-section" aria-labelledby="sales-payment-heading">
                  <div className="sales-section-head">
                    <span className="sales-step-badge" aria-hidden="true">2</span>
                    <h3 id="sales-payment-heading">{tr('Payment & delivery')}</h3>
                  </div>
                  <div className="sales-fields">
                    <Dropdown label={tr('Category')} value={draft.category} options={choices(data.categories, tr)} disabled={busy} onChange={(category) => change({ category })} />
                    <Dropdown label={tr('Payment')} value={draft.payment} options={[{ value: 'Paid', label: tr('Pay now') }, { value: 'Credit', label: tr('On credit') }]}
                      disabled={busy} onChange={(payment) => change({ payment })} />
                    {draft.payment === 'Paid' && (draft.accountId === '__new__' ? <>
                      <div className="contact-name-entry">
                        <label>{tr('Collection account')}
                          <span className="dropdown-control">
                            <input required maxLength="100" autoComplete="off" placeholder={tr('e.g. Cash')}
                              value={draft.newAccount.name} onChange={(event) => change({
                                newAccount: { ...draft.newAccount, name: event.target.value },
                              })} />
                            <button type="button" className="dropdown-clear" aria-label={tr('Back to saved accounts')}
                              title={tr('Back to saved accounts')} onClick={() => change({ accountId: '' })}>&times;</button>
                          </span>
                        </label>
                      </div>
                      <Dropdown label={tr('Account type')} value={draft.newAccount.type} disabled={busy}
                        options={choices(['Cash', 'Company Bank', 'Personal Bank'], tr)}
                        onChange={(type) => change({ newAccount: { ...draft.newAccount, type } })} />
                      {draft.newAccount.type === 'Personal Bank' && <label>{tr('Partner name')}
                        <input required maxLength="100" value={draft.newAccount.partner ?? ''}
                          onChange={(event) => change({ newAccount: { ...draft.newAccount, partner: event.target.value } })} />
                      </label>}
                    </> : <Dropdown label={tr('Collection account')} value={draft.accountId} disabled={busy}
                      options={[...data.accounts.map((account) => ({ value: account.id, label: account.name })),
                        { value: '__new__', label: tr('+ New account') }]}
                      placeholder={data.accounts.length ? tr('Select account') : tr('Optional (or + New account)')}
                      onChange={(accountId) => change({ accountId })} />)}
                    <Dropdown label={tr('Fulfilment')} value={draft.fulfilment} options={choices(['Pickup', 'Dispatch'], tr)}
                      disabled={busy} onChange={(fulfilment) => change({ fulfilment, driverId: '', ...(fulfilment === 'Pickup' && { vehicleNo: '' }) })} />
                    {draft.fulfilment === 'Dispatch' && <Dropdown label={tr('Driver')} value={draft.driverId} disabled={busy}
                      placeholder={tr('Select a saved driver')} options={(data.drivers ?? []).map((driver) => ({
                        value: driver.id, label: driver.name + ' · ' + driver.vehicle,
                      }))} onChange={(driverId) => {
                        const drv = (data.drivers ?? []).find((item) => item.id === driverId);
                        change({ driverId, vehicleNo: drv?.vehicle ?? draft.vehicleNo });
                      }} />}
                    <label>{tr('Vehicle number (optional)')}<input maxLength={20} placeholder="GJ05AB1234"
                      value={draft.vehicleNo} onChange={(event) => change({ vehicleNo: event.target.value.toUpperCase() })} /></label>
                    <label>{tr('Return validity (days)')}<input type="number" required min="0" max="3650" value={draft.returnDays}
                      onChange={(event) => change({ returnDays: event.target.value })} /></label>
                  </div>
                </section>
                <section className="sales-bill-section sales-items-section" aria-labelledby="sales-items-heading">
                  <div className="sales-line-heading">
                    <div className="sales-section-head">
                      <span className="sales-step-badge" aria-hidden="true">3</span>
                      <h3 id="sales-items-heading">{tr('Bill items')}</h3>
                      <span className="sales-count-pill">{draft.lines.length} {tr(draft.lines.length === 1 ? 'item' : 'items')}</span>
                    </div>
                    <button type="button" className="sales-add-btn" disabled={busy || draft.lines.length >= 50}
                      onClick={() => change({ lines: [...draft.lines, newLine()] })}>{tr('+ Add item')}</button>
                  </div>
                  <div className="sales-items-list">
                    {draft.lines.map((line, index) => {
                      const flavour = data.flavours.find((item) => item.id === line.flavourId);
                      const packSize = Number(flavour?.packSize) || 1;
                      const reserved = flavour ? draft.lines.reduce((sum, other) => {
                        if (other.key === line.key || other.flavourId !== line.flavourId) return sum;
                        return sum + qtyInt(other.boxes) * packSize + qtyInt(other.loose);
                      }, 0) : 0;
                      const availableBottles = flavour ? Math.max(0, flavour.bottles - reserved) : 0;
                      const boxesAvailable = flavour ? Math.floor(availableBottles / packSize) : 0;
                      const looseAvailable = flavour ? availableBottles % packSize : 0;
                      const boxes = qtyInt(line.boxes);
                      const loose = qtyInt(line.loose);
                      const usedBottles = boxes * packSize + loose;
                      const maxBoxes = flavour ? Math.min(100000, boxesAvailable) : 100000;
                      const maxLoose = flavour ? Math.min(100000, Math.max(0, availableBottles - boxes * packSize)) : 100000;
                      const boxRate = paise(line.boxRate);
                      const bottleRate = paise(line.bottleRate);
                      const boxGross = boxes > 0 && boxRate > 0 ? boxes * boxRate : 0;
                      const looseGross = loose > 0 && bottleRate > 0 ? loose * bottleRate : 0;
                      const lineDiscount = paise(line.discount) > 0 ? paise(line.discount) : 0;
                      const hasOverStock = Boolean(flavour && usedBottles > availableBottles);
                      const hasBadDiscount = Boolean(flavour && (boxGross + looseGross > 0) && lineDiscount >= boxGross + looseGross);
                      return <article className={`sales-item-card${hasOverStock || hasBadDiscount ? ' has-error' : ''}`} key={line.key}>
                        <div className="sales-item-head">
                          <span className="sales-item-index">#{index + 1}</span>
                          <Dropdown label={tr('Flavour')} value={line.flavourId} disabled={busy || !flavourOptions.length} options={flavourOptions}
                            placeholder={flavourOptions.length ? tr('Select flavour') : tr('No flavours available')}
                            onChange={(flavourId) => selectFlavour(line, flavourId)} />
                          <MaterialActions label={tr('bill item')} deleteTitle={tr('Remove')} disabled={busy || draft.lines.length === 1}
                            onDelete={() => change({ lines: draft.lines.filter((item) => item.key !== line.key) })} />
                        </div>
                        {flavour && <div className="sales-stock-strip">
                          {flavour.machine && <span className={`sales-type-badge is-${flavour.machine.toLowerCase()}`}>{tr(flavour.machine)}</span>}
                          <span className="sales-stock-pill">
                            {availableBottles} {tr(availableBottles === 1 ? 'bottle' : 'bottles')} {tr('available')}
                          </span>
                          <span className="sales-stock-meta">
                            {boxesAvailable} {tr(boxesAvailable === 1 ? 'box' : 'boxes')}
                            {looseAvailable ? ` + ${looseAvailable} ${tr('loose')}` : ''}
                            {' · '}
                            {tr('{count} bottles per box', { count: flavour.packSize })}
                            {flavour.bottleMl ? ` · ${flavour.bottleMl} ml` : ''}
                          </span>
                          {line.rateHint && <span className="sales-history-hint">{tr('Last rate from {number}', { number: line.rateHint })}</span>}
                        </div>}
                        <div className="sales-unit-grid">
                          <div className={`sales-unit-panel sales-unit-box${boxes > 0 ? ' is-active' : ''}`}>
                            <div className="sales-unit-panel-head">
                              <span>{tr('Boxes')}</span>
                              <small>{flavour && boxes > 0 ? `${boxes * packSize} ${tr('bottles')}` : tr('Per box')}</small>
                            </div>
                            <div className="sales-unit-fields">
                              <label>{tr('Qty')}<input type="number" min="0" max={maxBoxes} step="1" placeholder="0"
                                value={line.boxes} onChange={(event) => changeUnit(line.key, 'box', 'boxes', event.target.value)} /></label>
                              <Amount label={tr('Per box (₹)')} required={boxes > 0}
                                value={line.boxRate} onChange={(value) => changeUnit(line.key, 'box', 'boxRate', value)} />
                              <Amount label={tr('Total (₹)')}
                                value={line.boxTotal} onChange={(value) => changeUnit(line.key, 'box', 'boxTotal', value)} />
                            </div>
                          </div>
                          <div className={`sales-unit-panel sales-unit-loose${loose > 0 ? ' is-active' : ''}`}>
                            <div className="sales-unit-panel-head">
                              <span>{tr('Loose bottles')}</span>
                              <small>{loose > 0 ? `${loose} ${tr(loose === 1 ? 'bottle' : 'bottles')}` : tr('Per bottle')}</small>
                            </div>
                            <div className="sales-unit-fields">
                              <label>{tr('Qty')}<input type="number" min="0" max={maxLoose} step="1" placeholder="0"
                                value={line.loose} onChange={(event) => changeUnit(line.key, 'loose', 'loose', event.target.value)} /></label>
                              <Amount label={tr('Per bottle (₹)')} required={loose > 0}
                                value={line.bottleRate} onChange={(value) => changeUnit(line.key, 'loose', 'bottleRate', value)} />
                              <Amount label={tr('Total (₹)')}
                                value={line.bottleTotal} onChange={(value) => changeUnit(line.key, 'loose', 'bottleTotal', value)} />
                            </div>
                          </div>
                        </div>
                        {draft.billType === 'GST' && <div className="sales-item-tax">
                          <label>{tr('HSN code')}<input required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="2202"
                            value={line.hsn} onChange={(event) => changeLine(line.key, { hsn: event.target.value })} /></label>
                          <label>{tr('GST %')}<input type="number" required min="0" max="100" step="0.01" placeholder="12" value={line.gstRate}
                            onChange={(event) => changeLine(line.key, { gstRate: event.target.value })} /></label>
                          <Dropdown label={tr('GST treatment')} value={line.taxMode} disabled={busy}
                            options={choices(['GST extra', 'GST included'], tr)} onChange={(taxMode) => changeLine(line.key, { taxMode })} />
                        </div>}
                        <div className="sales-item-foot">
                          {lineDiscount > 0 && <small className="sales-item-discount-tag">−{money(lineDiscount)}</small>}
                          <div className="sales-item-total-edit">
                            <Amount label={tr('Total (₹)')} value={line.lineTotal} onChange={(value) => changeLineTotal(line.key, value)} />
                          </div>
                        </div>
                        {hasOverStock && <p className="error sales-line-stock" role="alert">
                          {availableBottles === 0 ? tr('No stock available for this line.') :
                            tr('Maximum available for this line:') + ' ' + availableBottles + ' ' + tr('bottle(s).')}
                        </p>}
                        {hasBadDiscount && <p className="error sales-line-stock" role="alert">
                          {tr('Item discount must be less than the line amount.')}
                        </p>}
                      </article>;
                    })}
                  </div>
                </section>
              </div>
              <aside className="sales-summary-card" aria-labelledby="sales-summary-heading">
                <div className="sales-summary-head">
                  <h3 id="sales-summary-heading">{tr('Bill summary')}</h3>
                  <span className="sales-summary-badge">{tr(estimate ? 'Estimate' : 'Draft')}</span>
                </div>
                <div className="sales-summary-body">
                  <div className="sales-billtype-field">
                    <span className="dropdown-label">{tr('Bill type')}</span>
                    <div className="sales-billtype-toggle" role="radiogroup" aria-label={tr('Bill type')}>
                      {Object.entries(billTypes).map(([value, label]) => (
                        <button key={value} type="button" role="radio" aria-checked={draft.billType === value}
                          className={draft.billType === value ? 'is-selected' : undefined}
                          disabled={busy} onClick={() => change({ billType: value })}>
                          {tr(label)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Amount label={tr('Bill discount (₹)')} value={draft.billDiscount} onChange={(billDiscount) => change({ billDiscount })} />
                  <dl className="sales-summary-rows">
                    <div><dt>{tr('Items subtotal')}</dt><dd>{money(estimate?.subtotal ?? liveTotals.subtotal)}</dd></div>
                    <div><dt>{tr('Bill discount')}</dt><dd>{paise(draft.billDiscount) > 0 ? '−' + money(paise(draft.billDiscount)) : money(0)}</dd></div>
                    {draft.billType === 'GST' && <>
                      <div><dt>{tr('Before GST')}</dt><dd>{estimate ? money(estimate.taxable) : '—'}</dd></div>
                      <div><dt>{tr('GST')}</dt><dd>{estimate ? money(estimate.gst) : '—'}</dd></div>
                    </>}
                  </dl>
                  <div className="sales-summary-total">
                    <div>
                      <span>{tr(estimate ? 'Estimated total' : 'Subtotal')}</span>
                      <small>{liveTotals.bottles} {tr(liveTotals.bottles === 1 ? 'bottle' : 'bottles')}</small>
                    </div>
                    <strong>{money(estimate ? estimate.total : Math.max(0, liveTotals.subtotal - Math.max(0, paise(draft.billDiscount))))}</strong>
                  </div>
                  <p className="sales-summary-hint">{estimate
                    ? (draft.lines.some((line) => !line.flavourId)
                      ? tr('Select a flavour for each item before reviewing.')
                      : tr('Review totals to verify this amount before saving.'))
                    : draft.billType === 'GST' && draft.lines.some((line) => line.gstRate === '')
                      ? tr('Enter GST % to calculate tax.')
                      : tr('Select the bill type and enter the quantity and price.')}</p>
                </div>
              </aside>
            </div>
          </>)}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer sales-bill-footer">
          <div className="sales-footer-meta">
            {editor === 'bill' && !quote && <span>{draft.lines.length} {tr(draft.lines.length === 1 ? 'item' : 'items')} · {liveTotals.bottles} {tr(liveTotals.bottles === 1 ? 'bottle' : 'bottles')}</span>}
            {editor === 'bill' && quote && <span>{billLabel(quote, tr)} · {quote.lines.length} {tr(quote.lines.length === 1 ? 'line' : 'lines')}</span>}
          </div>
          <div className="actions">
            {quote && <button type="button" disabled={busy} onClick={() => { setQuote(null); setFormError(''); }}>{tr('Back to edit')}</button>}
            <button type="button" disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
            <button type="submit" className="primary" disabled={busy}>{busy ? tr('Working…') : quote ? tr('Save bill') : tr('Review totals')}</button>
          </div>
        </footer>
      </form>
    </Dialog>}
    {correction && <Dialog title={correction.mode === 'delete' ? tr('Void sales bill?') : tr('Edit sales bill')}
      className="sales-dialog team-member-dialog" busy={busy} onDismiss={() => setCorrection(null)}>
      <form onSubmit={saveCorrection}>
        <div className="dialog-body">
          <strong>{correction.bill.number}</strong>
          {correction.mode === 'delete' ? <p>{tr('Void this bill and reverse its stock, ledger and account entries? Use this for an incorrect bill.')}</p>
            : <>
              <Dropdown label={tr('Category')} value={correction.category} options={choices(data.categories, tr)} disabled={busy}
                onChange={(category) => setCorrection((current) => ({ ...current, category }))} />
              <label>{tr('Return validity (days)')}<input type="number" required min="0" max="3650" value={correction.returnDays}
                onChange={(event) => setCorrection((current) => ({ ...current, returnDays: event.target.value }))} /></label>
              {correction.bill.payment === 'Paid' && <Dropdown label={tr('Collection account')} value={correction.accountId} disabled={busy}
                options={[...data.accounts.map(({ id, name }) => ({ value: id, label: name })),
                  ...(correction.bill.account && !data.accounts.some(({ id }) => id === correction.bill.account.id)
                    ? [{ value: correction.bill.account.id, label: correction.bill.account.name }] : [])]}
                onChange={(accountId) => setCorrection((current) => ({ ...current, accountId }))} />}
            </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={correction.mode === 'delete'} disabled={busy} onClick={() => setCorrection(null)}>{tr('Cancel')}</button>
          {correction.mode === 'delete' ?
            <IconActionButton action="delete" type="submit" label={tr('Void bill')} disabled={busy} aria-busy={busy} /> :
            <button type="submit" className="primary" disabled={busy}>{tr('Save changes')}</button>}
        </footer>
      </form>
    </Dialog>}
    {invoice && <Dialog title={invoice.number} className="sales-dialog sales-invoice-dialog"
      onDismiss={() => { setInvoice(null); setShareFile(null); }}>
      <div className="dialog-body"><Invoice bill={invoice} companyName={companyName} logoSource={logoSource} company={data?.branding} flavourMap={flavourMap} />
        {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}</div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => window.print()}>{tr('Print')}</button>
        <button type="button" onClick={savePdf}>{tr('Download PDF')}</button>
        {invoice.billType !== 'No GST' && <button type="button" onClick={() => openEway(invoice)}>{tr('E-Way Bill')}</button>}
        {shareFile && navigator.canShare?.({ files: [shareFile] }) && <button type="button" onClick={sharePdf}>{tr('Share PDF')}</button>}
        {(() => {
          const digits = String(invoice.party?.number ?? '').replace(/\D/g, '').slice(-10);
          const waHref = (digits ? 'https://wa.me/91' + digits : 'https://wa.me/') + '?text=' + encodeURIComponent(whatsappText);
          return <a className="sales-share" href={waHref} target="_blank" rel="noreferrer">{tr('WhatsApp summary')}</a>;
        })()}
      </footer>
    </Dialog>}
    {eway && <Dialog title={`${tr('E-Way Bill')} — ${eway.bill.number}`} className="sales-dialog team-member-dialog" busy={busy} onDismiss={() => setEway(null)}>
      <form onSubmit={saveEway}>
        <div className="dialog-body sales-eway-body">
          <p className="muted sales-eway-note">{tr('Download the JSON and upload it on ewaybillgst.gov.in (Bulk Upload), then save the generated 12-digit E-Way Bill number here.')}</p>
          <div className="sales-eway-grid">
            <label>{tr('From place')}<input maxLength={50} placeholder="Surat"
              value={eway.fromPlace} onChange={(event) => setEway((c) => ({ ...c, fromPlace: event.target.value }))} /></label>
            <label>{tr('To place')}<input maxLength={50} placeholder="Ahmedabad"
              value={eway.toPlace} onChange={(event) => setEway((c) => ({ ...c, toPlace: event.target.value }))} /></label>
            <label>{tr('From pincode')}<input required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} placeholder="395001"
              value={eway.fromPincode} onChange={(event) => setEway((c) => ({ ...c, fromPincode: event.target.value.replace(/\D/g, '') }))} /></label>
            <label>{tr('To pincode')}<input required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} placeholder="380001"
              value={eway.toPincode} onChange={(event) => setEway((c) => ({ ...c, toPincode: event.target.value.replace(/\D/g, '') }))} /></label>
            <label>{tr('Vehicle number')}<input required maxLength={15} placeholder="GJ05AB1234"
              value={eway.vehicleNo} onChange={(event) => setEway((c) => ({ ...c, vehicleNo: normalizeVehicleNo(event.target.value) }))} /></label>
            <label>{tr('Distance (km)')}<input type="number" min="0" max="4000" step="1" placeholder="0"
              value={eway.distanceKm} onChange={(event) => setEway((c) => ({ ...c, distanceKm: event.target.value }))} /></label>
          </div>
          <div className="sales-eway-export">
            <button type="button" onClick={downloadEway}>{tr('Download E-Way JSON')}</button>
          </div>
          <hr className="sales-eway-divider" />
          <div className="sales-eway-grid">
            <label>{tr('E-Way Bill No. (12 digits)')}<input inputMode="numeric" pattern="[0-9]{12}" maxLength={12} placeholder="123456789012"
              value={eway.ewayBillNumber} onChange={(event) => setEway((c) => ({ ...c, ewayBillNumber: event.target.value.replace(/\D/g, '') }))} /></label>
            <label>{tr('Valid till')}<input type="date"
              value={eway.ewayValidTill} onChange={(event) => setEway((c) => ({ ...c, ewayValidTill: event.target.value }))} /></label>
          </div>
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEway(null)}>{tr('Cancel')}</button>
          {canEdit && <button type="submit" className="primary" disabled={busy}>{busy ? tr('Working…') : tr('Save E-Way details')}</button>}
        </footer>
      </form>
    </Dialog>}
  </>;
}
