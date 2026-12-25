import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import PasswordInput, { generatePassword } from './PasswordInput.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import PageHeader from './PageHeader.jsx';
import { salesInvoicePdf } from './attendancePdf.js';
import { useLanguage } from '../i18n/index.jsx';
import './SalesBilling.css';
import './Outlets.css';

const businessTimeZone = 'Asia/Kolkata';
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: businessTimeZone });
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: businessTimeZone });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const date = (value) => dateFormat.format(new Date(value));
const newLine = () => ({ key: crypto.randomUUID(), flavourId: '', unit: 'Bottle', quantity: '' });
const newBillLine = () => ({
  key: crypto.randomUUID(), flavourId: '', boxes: '', boxRate: '', boxTotal: '',
  loose: '', bottleRate: '', bottleTotal: '', discount: '', lineTotal: '',
  hsn: '', gstRate: '', taxMode: 'GST extra', rateHint: '',
});
const outletBillTypes = { GST: 'GST Bill', 'No GST': 'Without GST Bill' };
const outletPaise = (value) => Math.round(Number(value) * 100);
const outletQty = (value) => (value === '' || value === null || value === undefined ? 0 : Number(value));
const outletRatio = (amount, num, den) =>
  Number((BigInt(amount) * BigInt(num) + BigInt(Math.floor(den / 2))) / BigInt(den));
const outletFmtNum = (paiseVal) => {
  if (!Number.isFinite(paiseVal) || paiseVal <= 0) return '';
  const r = paiseVal / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
};
const outletLineGross = (line) => {
  const b = outletQty(line.boxes), br = outletPaise(line.boxRate);
  const l = outletQty(line.loose), lr = outletPaise(line.bottleRate);
  return (b > 0 && br > 0 ? b * br : 0) + (l > 0 && lr > 0 ? l * lr : 0);
};
const outletSyncTotal = (line) => {
  const gross = outletLineGross(line);
  const disc = outletPaise(line.discount) > 0 ? outletPaise(line.discount) : 0;
  return { ...line, lineTotal: gross > 0 ? outletFmtNum(Math.max(0, gross - disc)) : '' };
};
function outletUpdateUnit(line, prefix, field, value) {
  const qk = prefix === 'box' ? 'boxes' : 'loose';
  const rk = prefix === 'box' ? 'boxRate' : 'bottleRate';
  const tk = prefix === 'box' ? 'boxTotal' : 'bottleTotal';
  const next = { ...line, [field]: value };
  const q = outletQty(next[qk]), r = outletPaise(next[rk]), t = outletPaise(next[tk]);
  if (field === qk) {
    if (q > 0 && r > 0) next[tk] = outletFmtNum(q * r);
    else if (q > 0 && t > 0) next[rk] = outletFmtNum(Math.round(t / q));
    else if (q <= 0) next[tk] = '';
  } else if (field === rk) {
    next[tk] = q > 0 && r > 0 ? outletFmtNum(q * r) : '';
  } else if (field === tk) {
    if (value === '') next[rk] = '';
    else if (q > 0 && t > 0) next[rk] = outletFmtNum(Math.round(t / q));
  }
  return outletSyncTotal(next);
}
function outletUpdateLineTotal(line, value) {
  const next = { ...line, lineTotal: value };
  if (value === '') return { ...next, discount: '' };
  const target = outletPaise(value);
  const gross = outletLineGross(next);
  if (gross <= 0 || !Number.isFinite(target) || target <= 0) return next;
  if (target <= gross) return { ...next, discount: target === gross ? '' : outletFmtNum(gross - target) };
  const boxes = outletQty(next.boxes), loose = outletQty(next.loose);
  const hasBox = boxes > 0 && outletPaise(next.boxRate) > 0;
  const hasLoose = loose > 0 && outletPaise(next.bottleRate) > 0;
  next.discount = '';
  if (hasBox && !hasLoose) {
    const r = Math.round(target / boxes);
    next.boxRate = outletFmtNum(r);
    next.boxTotal = outletFmtNum(boxes * r);
  } else if (hasLoose && !hasBox) {
    const r = Math.round(target / loose);
    next.bottleRate = outletFmtNum(r);
    next.bottleTotal = outletFmtNum(loose * r);
  } else if (hasBox && hasLoose) {
    const bg = boxes * outletPaise(next.boxRate);
    const nbg = outletRatio(target, bg, gross);
    const nbr = Math.round(nbg / boxes);
    const rem = Math.max(loose, target - boxes * nbr);
    const nlr = Math.round(rem / loose);
    next.boxRate = outletFmtNum(nbr); next.boxTotal = outletFmtNum(boxes * nbr);
    next.bottleRate = outletFmtNum(nlr); next.bottleTotal = outletFmtNum(loose * nlr);
  }
  return next;
}
function outletExpandLine(line, billType) {
  const boxes = outletQty(line.boxes), loose = outletQty(line.loose);
  const boxRate = outletPaise(line.boxRate), bottleRate = outletPaise(line.bottleRate);
  const discount = outletPaise(line.discount);
  const hasBox = boxes > 0, hasLoose = loose > 0;
  if (!Number.isInteger(boxes) || boxes < 0 || boxes > 100000 ||
      !Number.isInteger(loose) || loose < 0 || loose > 100000 ||
      (!hasBox && !hasLoose) || !Number.isSafeInteger(discount) || discount < 0) return null;
  if (hasBox && (!Number.isSafeInteger(boxRate) || boxRate <= 0)) return null;
  if (hasLoose && (!Number.isSafeInteger(bottleRate) || bottleRate <= 0)) return null;
  const bg = hasBox ? boxes * boxRate : 0, lg = hasLoose ? loose * bottleRate : 0, tg = bg + lg;
  if (discount >= tg) return null;
  let bd = 0, ld = 0;
  if (hasBox && hasLoose) {
    bd = outletRatio(discount, bg, tg);
    if (bd >= bg) bd = bg - 1;
    if (discount - bd >= lg) bd = discount - (lg - 1);
    ld = discount - bd;
  } else if (hasBox) bd = discount; else ld = discount;
  const tax = billType === 'No GST'
    ? { hsn: '', gstRate: 0, taxMode: 'No GST' }
    : { hsn: line.hsn, gstRate: outletPaise(line.gstRate), taxMode: line.taxMode };
  const rows = [];
  if (hasBox) rows.push({ flavourId: line.flavourId, unit: 'Box', quantity: boxes, rate: boxRate, discount: bd, ...tax });
  if (hasLoose) rows.push({ flavourId: line.flavourId, unit: 'Bottle', quantity: loose, rate: bottleRate, discount: ld, ...tax });
  return rows;
}
function outletEstimateBill(lines, billType, billDiscountRaw) {
  if (!billType) return null;
  const billDiscount = outletPaise(billDiscountRaw);
  const items = [];
  for (const line of lines) {
    if (billType === 'GST') {
      const gstRate = outletPaise(line.gstRate);
      if (line.gstRate === '' || !Number.isInteger(gstRate) || gstRate < 0 || gstRate > 10000) return null;
    }
    const expanded = outletExpandLine(line, billType);
    if (!expanded) continue;
    for (const row of expanded) {
      const amount = row.quantity * row.rate - row.discount;
      if (amount <= 0) return null;
      items.push({ amount, taxMode: row.taxMode, gstRate: row.gstRate });
    }
  }
  if (!items.length || !Number.isSafeInteger(billDiscount) || billDiscount < 0) return null;
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (billDiscount >= subtotal) return null;
  let running = 0, allocated = 0, taxable = 0, gst = 0;
  for (const { amount, taxMode, gstRate } of items) {
    running += amount;
    const cum = outletRatio(billDiscount, running, subtotal);
    const net = amount - (cum - allocated);
    allocated = cum;
    const base = taxMode === 'GST included' ? outletRatio(net, 10000, 10000 + gstRate) : net;
    taxable += base;
    gst += taxMode === 'GST included' ? net - base : outletRatio(base, gstRate, 10000);
  }
  return { billType, subtotal, billDiscount, taxable, gst, total: taxable + gst };
}
const bottleMultiplier = (unit, product) => unit === 'Box' ? product?.packSize : 1;
function formatPackBreakdown(bottles, packSize, tr) {
  const count = Number(bottles) || 0;
  const pack = Number(packSize) || 0;
  if (!pack || count <= 0) return `${count} ${tr(count === 1 ? 'bottle' : 'bottles')}`;
  const boxes = Math.floor(count / pack);
  const loose = count % pack;
  if (boxes > 0 && loose > 0) {
    return `${boxes} ${tr(boxes === 1 ? 'box' : 'boxes')} + ${loose} ${tr('loose')} (${count} ${tr('bottles')})`;
  }
  if (boxes > 0) return `${boxes} ${tr(boxes === 1 ? 'box' : 'boxes')} (${count} ${tr('bottles')})`;
  return `${loose} ${tr(loose === 1 ? 'bottle' : 'bottles')}`;
}
const count = new Intl.NumberFormat('en-IN');
const viewTitles = {
  Dashboard: 'Outlet overview',
  Transfers: 'Stock transfers',
  Stock: 'Outlet inventory',
  Bills: 'Bills & collections',
  Returns: 'Sales returns',
  Collections: 'Payment collections',
  Outlets: 'Outlet directory',
  'Product tracking': 'Product tracking',
};
const billReturnable = (bill, excludedReturnId) => {
  const returned = new Map();
  for (const item of bill.returns ?? []) {
    if (item.id === excludedReturnId) continue;
    for (const line of item.lines) {
      const previous = returned.get(line.lineIndex) ?? { bottles: 0, taxable: 0, gst: 0 };
      returned.set(line.lineIndex, {
        bottles: previous.bottles + line.bottles,
        taxable: previous.taxable + line.taxable,
        gst: previous.gst + line.gst,
      });
    }
  }
  return bill.lines.map((line, index) => {
    const used = returned.get(index) ?? { bottles: 0, taxable: 0, gst: 0 };
    return { lineIndex: index, name: line.name, billed: line.bottles, remaining: Math.max(0, line.bottles - used.bottles), used };
  });
};

function Table({ headers, rows, empty, className = '' }) {
  const { tr } = useLanguage();
  if (!rows.length) return empty;
  return <div className="material-table-wrap">
    <table className={`material-table ${className}`} role="table">
      <thead role="rowgroup"><tr role="row">{headers.map((label) =>
        <th key={label} scope="col" role="columnheader">{tr(label)}</th>)}</tr></thead>
      <tbody role="rowgroup">{rows.map(({ id, cells }) => <tr key={id} role="row">{cells.map((cell, index) =>
        <td key={headers[index]} role="cell" data-label={tr(headers[index])}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function EmptyState({ title, description, action, onAction }) {
  return <div className="outlet-empty">
    <span className="outlet-empty-icon" aria-hidden="true"><i /></span>
    <h3>{title}</h3>
    {description && <p>{description}</p>}
    {action && <button type="button" className="primary" onClick={onAction}>{action}</button>}
  </div>;
}

function ProductTracking({ data, stock, transfers, bills, selectedOutlet, onViewBill }) {
  const { tr } = useLanguage();
  const [selectedProductId, setSelectedProductId] = useState('');
  const products = new Map();
  const factoryMovements = data.factoryMovements ?? [];
  for (const item of factoryMovements) products.set(item.flavourId, item.name);
  for (const item of data.factoryStock) products.set(item.id, item.name);
  for (const record of [...data.transfers, ...data.bills]) {
    for (const line of record.lines) products.set(line.flavourId, line.name);
  }
  const options = [...products].sort(([, first], [, second]) => first.localeCompare(second))
    .map(([value, label]) => ({ value, label }));
  const productId = products.has(selectedProductId) ? selectedProductId : options[0]?.value ?? '';
  const factory = data.factoryStock.find((item) => item.id === productId);
  const outletNames = new Map(data.outlets.map((item) => [item.id, item.name]));
  const rows = selectedOutlet ? [] : factoryMovements.filter((record) => record.flavourId === productId)
    .map((record) => ({ id: record.id, time: record.date, cells: [
      date(record.date), record.type, record.location, record.bottles, record.reference,
    ] }));

  for (const transfer of transfers) {
    const line = transfer.lines.find((item) => item.flavourId === productId);
    if (!line) continue;
    rows.push({ id: transfer.id, time: transfer.date, cells: [
      date(transfer.date), 'Dispatch', tr('Factory to {name}', { name: transfer.outletName }), line.bottles, transfer.number,
    ] });
    const received = transfer.receipt?.lines.find((item) => item.flavourId === productId);
    if (received) {
      rows.push({ id: transfer.id + ':receipt', time: transfer.receipt.date, cells: [
        date(transfer.receipt.date), 'Receipt', transfer.outletName, received.received,
        <>{transfer.number}{received.shortage > 0 && <div className="outlet-shortage">
          {received.shortage} {tr('short')} ({tr(received.reason)}){received.note && ' · ' + received.note}
        </div>}</>,
      ] });
    }
  }

  for (const bill of bills) {
    const line = bill.lines.find((item) => item.flavourId === productId);
    if (!line) continue;
    rows.push({ id: bill.id, time: bill.date, cells: [
      date(bill.date), 'Sale', bill.outletName + ' ' + tr('to') + ' ' + bill.customer, line.bottles,
      <button type="button" onClick={() => onViewBill(bill)}>{bill.number}</button>,
    ] });
    for (const ret of bill.returns ?? []) {
      const retLine = ret.lines.find((item) => item.flavourId === productId);
      if (!retLine) continue;
      rows.push({ id: ret.id, time: ret.date, cells: [
        date(ret.date), 'Outlet return', bill.customer + ' ' + tr('to') + ' ' + tr(retLine.destination), retLine.bottles,
        ret.number + ' (' + bill.number + ')',
      ] });
    }
  }

  const outletStock = stock.flatMap((record) => record.items.filter((item) => item.flavourId === productId)
    .map((item) => ({ ...item, id: record.outletId, location: outletNames.get(record.outletId) ?? record.outletId })));
  const orderedRows = rows.sort((first, second) => Date.parse(first.time) - Date.parse(second.time));

  return <div className="product-tracking">
    <div className="product-tracking-controls">
      <Dropdown label={tr('Product')} placeholder={tr('No products available')} value={productId} options={options}
        disabled={!options.length} onChange={setSelectedProductId} />
    </div>
    {productId && <div className="product-tracking-layout">
      <aside className="product-tracking-stock">
        <h3>{tr('Current stock')}</h3>
        <dl>
          <div><dt>{tr('Factory')}</dt><dd>{count.format(factory?.bottles ?? 0)} <small>{tr('bottles')}</small></dd></div>
          {outletStock.map((item) => <div key={item.id}>
            <dt>{item.location}</dt><dd>{count.format(item.bottles)} <small>{tr('bottles')}</small></dd>
          </div>)}
        </dl>
      </aside>
      <section className="product-tracking-history">
        <h3>{tr('Movement history')}</h3>
        {orderedRows.length ? <ol className="product-tracking-timeline">
          {orderedRows.map(({ id, time, cells: [when, movement, location, bottles, reference] }) => (
            <li key={id} data-movement={movement}>
              <div className="product-tracking-event">
                <div><strong>{tr(movement)}</strong><p>{location}</p></div>
                <strong>{count.format(bottles)} <small>{tr('bottles')}</small></strong>
              </div>
              <div className="product-tracking-reference"><time dateTime={time}>{when}</time><div>{reference}</div></div>
            </li>
          ))}
        </ol> : <p>{tr('No movements for this product.')}</p>}
      </section>
    </div>}
  </div>;
}

function ProductLines({ lines, setLines, products, prices, busy, dispatch, createBill, billType = '', onSelectFlavour }) {
  const { tr } = useLanguage();
  function update(key, changes) {
    setLines(lines.map((line) => line.key === key ? { ...line, ...changes } : line));
  }
  const addProduct = <button type="button" className={dispatch ? 'dispatch-add-btn' : undefined}
    disabled={busy || lines.length >= Math.min(50, products.length)}
    onClick={() => setLines([...lines, newLine()])}>{createBill ? tr('+ Add item') : dispatch ? tr('+ Add product') : tr('Add product')}</button>;
  const rows = lines.map((line, index) => {
    const product = products.find((item) => item.flavourId === line.flavourId);
    const isBox = line.unit === 'Box';
    const packSize = product?.packSize;
    const price = product?.pricing?.[isBox ? 'boxPrice' : 'bottlePrice'];
    const multiplier = bottleMultiplier(line.unit, product);
    const maxQuantity = multiplier ? Math.floor(Math.min(100000, product?.bottles ?? 100000) / multiplier) : 0;
    const qtyNum = Number(line.quantity) || 0;
    const totalBottles = product && qtyNum > 0 && multiplier ? qtyNum * multiplier : 0;
    const productDropdown = <Dropdown label={createBill ? tr('Flavour') : dispatch ? tr('Flavour / product') : tr('Product {index}', { index: index + 1 })}
      placeholder={createBill ? tr('Select flavour') : tr('Select a product')} value={line.flavourId}
      disabled={busy} onChange={(flavourId) => {
        if (createBill && onSelectFlavour) onSelectFlavour(line, flavourId);
        else update(line.key, createBill ? { flavourId, boxes: '', boxRate: '', boxTotal: '', loose: '', bottleRate: '', bottleTotal: '', discount: '', lineTotal: '', rateHint: '' } : { flavourId, unit: 'Bottle' });
      }}
      options={products.filter((item) => item.flavourId === line.flavourId ||
        !lines.some((row) => row.flavourId === item.flavourId)).map((item) => {
        const itemType = [item.machine ? tr(item.machine) : '', item.bottleMl ? `${item.bottleMl} ml` : ''].filter(Boolean).join(' · ');
        const itemPack = Number(item.packSize) || 0;
        const itemStock = itemPack && item.bottles > 0
          ? `${Math.floor(item.bottles / itemPack)} ${tr(Math.floor(item.bottles / itemPack) === 1 ? 'box' : 'boxes')}${item.bottles % itemPack ? ` + ${item.bottles % itemPack} ${tr('loose')}` : ''} (${item.bottles} ${tr('bottles')})`
          : tr('{count} bottles available', { count: item.bottles });
        return {
          value: item.flavourId,
          label: `${[item.name, itemType, itemStock].filter(Boolean).join(' · ')}`,
        };
      })} />;

    if (dispatch) {
      const overStock = Boolean(product && qtyNum > maxQuantity);
      return <article className={`dispatch-item-card${overStock ? ' has-error' : ''}`} key={line.key}>
        <div className="dispatch-item-head">
          <span className="dispatch-item-index">#{index + 1}</span>
          {productDropdown}
          {lines.length > 1 && <IconActionButton action="delete" label={tr('Remove product {index}', { index: index + 1 })}
            disabled={busy} onClick={() => setLines(lines.filter((row) => row.key !== line.key))} />}
        </div>
        {product && <div className="dispatch-stock-strip">
          {product.machine && <span className={`sales-type-badge is-${product.machine.toLowerCase()}`}>{tr(product.machine)}</span>}
          <span className="dispatch-stock-pill">
            {packSize
              ? `${Math.floor(product.bottles / packSize)} ${tr(Math.floor(product.bottles / packSize) === 1 ? 'box' : 'boxes')}${product.bottles % packSize ? ` + ${product.bottles % packSize} ${tr('loose')}` : ''}`
              : `${product.bottles} ${tr(product.bottles === 1 ? 'bottle' : 'bottles')}`} {tr('available')}
          </span>
          <span className="dispatch-stock-meta">
            {product.bottles} {tr(product.bottles === 1 ? 'bottle' : 'bottles')}
            {packSize ? ` · ${tr('{count} bottles per box', { count: packSize })}` : ` · ${tr('Box pack size unavailable')}`}
            {product.bottleMl ? ` · ${product.bottleMl} ml` : ''}
            {Number.isFinite(price) ? ` · ${money(price)} / ${tr(line.unit.toLowerCase())}` : ''}
          </span>
        </div>}
        <div className="dispatch-item-controls">
          <Dropdown label={tr('Unit')} value={line.unit} disabled={busy}
            options={[{ value: 'Bottle', label: tr('Bottle') }, {
              value: 'Box', label: tr('Box'), disabled: !product?.packSize || product.bottles < product.packSize,
            }]}
            onChange={(unit) => update(line.key, { unit, quantity: '' })} />
          <label>{tr('Quantity')}
            <input type="number" min="1" max={maxQuantity || undefined} step="1" required placeholder="0"
              value={line.quantity} onChange={(event) => update(line.key, { quantity: event.target.value })} />
          </label>
          <div className="dispatch-item-total">
            <span>{tr('Total bottles')}</span>
            <strong>{totalBottles}</strong>
          </div>
        </div>
        {overStock && <p className="error sales-line-stock" role="alert">
          {tr('Maximum quantity is {max} {unit}.', { max: count.format(maxQuantity), unit: tr(line.unit.toLowerCase()) })}
        </p>}
      </article>;
    }

    if (createBill) {
      const boxes = outletQty(line.boxes);
      const loose = outletQty(line.loose);
      const usedBottles = (product && packSize && boxes > 0 ? boxes * packSize : 0) + (loose > 0 ? loose : 0);
      const maxBoxes = packSize && product ? Math.min(100000, Math.floor(product.bottles / packSize)) : 0;
      const maxLoose = product ? Math.min(100000, Math.max(0, product.bottles - (packSize && boxes > 0 ? boxes * packSize : 0))) : 100000;
      const gross = outletLineGross(line);
      const lineDiscount = outletPaise(line.discount) > 0 ? outletPaise(line.discount) : 0;
      const overStock = Boolean(product && usedBottles > product.bottles);
      const badDiscount = Boolean(product && gross > 0 && lineDiscount >= gross);
      const changeUnit = (prefix, field, value) => setLines(lines.map((row) => row.key === line.key ? outletUpdateUnit(row, prefix, field, value) : row));
      const changeTotal = (value) => setLines(lines.map((row) => row.key === line.key ? outletUpdateLineTotal(row, value) : row));
      return <article className={`sales-item-card${overStock || badDiscount ? ' has-error' : ''}`} key={line.key}>
        <div className="sales-item-head">
          <span className="sales-item-index">#{index + 1}</span>
          {productDropdown}
          <IconActionButton action="delete" label={tr('Remove product {index}', { index: index + 1 })}
            disabled={busy || lines.length === 1} onClick={() => setLines(lines.filter((row) => row.key !== line.key))} />
        </div>
        {product && <div className="sales-stock-strip">
          {product.machine && <span className={`sales-type-badge is-${product.machine.toLowerCase()}`}>{tr(product.machine)}</span>}
          <span className="sales-stock-pill">
            {formatPackBreakdown(product.bottles, packSize, tr)} {tr('available')}
          </span>
          <span className="sales-stock-meta">
            {packSize ? tr('{count} bottles per box', { count: packSize }) : ''}
            {product.bottleMl ? `${packSize ? ' · ' : ''}${product.bottleMl} ml` : ''}
          </span>
          {line.rateHint && <span className="sales-history-hint">{tr('Last rate from {number}', { number: line.rateHint })}</span>}
        </div>}
        <div className="sales-unit-grid">
          <div className={`sales-unit-panel sales-unit-box${boxes > 0 ? ' is-active' : ''}`}>
            <div className="sales-unit-panel-head">
              <span>{tr('Boxes')}</span>
              <small>{product && packSize && boxes > 0 ? `${boxes * packSize} ${tr('bottles')}` : tr('Per box')}</small>
            </div>
            <div className="sales-unit-fields">
              <label>{tr('Qty')}<input type="number" min="0" max={packSize ? maxBoxes : 0} step="1" placeholder="0"
                disabled={busy || (product && !packSize)}
                value={line.boxes} onChange={(event) => changeUnit('box', 'boxes', event.target.value)} /></label>
              <label>{tr('Per box (₹)')}<input type="number" min="0.01" max="1000000" step="0.01" required={boxes > 0}
                value={line.boxRate} onChange={(event) => changeUnit('box', 'boxRate', event.target.value)} /></label>
              <label>{tr('Total (₹)')}<input type="number" min="0" max="1000000" step="0.01"
                value={line.boxTotal} onChange={(event) => changeUnit('box', 'boxTotal', event.target.value)} /></label>
            </div>
          </div>
          <div className={`sales-unit-panel sales-unit-loose${loose > 0 ? ' is-active' : ''}`}>
            <div className="sales-unit-panel-head">
              <span>{tr('Loose bottles')}</span>
              <small>{loose > 0 ? `${loose} ${tr(loose === 1 ? 'bottle' : 'bottles')}` : tr('Per bottle')}</small>
            </div>
            <div className="sales-unit-fields">
              <label>{tr('Qty')}<input type="number" min="0" max={maxLoose} step="1" placeholder="0"
                value={line.loose} onChange={(event) => changeUnit('loose', 'loose', event.target.value)} /></label>
              <label>{tr('Per bottle (₹)')}<input type="number" min="0.01" max="1000000" step="0.01" required={loose > 0}
                value={line.bottleRate} onChange={(event) => changeUnit('loose', 'bottleRate', event.target.value)} /></label>
              <label>{tr('Total (₹)')}<input type="number" min="0" max="1000000" step="0.01"
                value={line.bottleTotal} onChange={(event) => changeUnit('loose', 'bottleTotal', event.target.value)} /></label>
            </div>
          </div>
        </div>
        {billType === 'GST' && <div className="sales-item-tax">
          <label>{tr('HSN code')}<input required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="2202"
            value={line.hsn} onChange={(event) => update(line.key, { hsn: event.target.value })} /></label>
          <label>{tr('GST %')}<input type="number" required min="0" max="100" step="0.01" placeholder="12"
            value={line.gstRate} onChange={(event) => update(line.key, { gstRate: event.target.value })} /></label>
          <Dropdown label={tr('GST treatment')} value={line.taxMode} disabled={busy}
            options={[{ value: 'GST extra', label: tr('GST extra') }, { value: 'GST included', label: tr('GST included') }]}
            onChange={(taxMode) => update(line.key, { taxMode })} />
        </div>}
        <div className="sales-item-foot">
          {lineDiscount > 0 && <small className="sales-item-discount-tag">−{money(lineDiscount)}</small>}
          <div className="sales-item-total-edit">
            <label>{tr('Total (₹)')}<input type="number" min="0" max="1000000" step="0.01"
              value={line.lineTotal} onChange={(event) => changeTotal(event.target.value)} /></label>
          </div>
        </div>
        {overStock && <p className="error sales-line-stock" role="alert">
          {tr('Maximum quantity is {max} {unit}.', { max: count.format(product.bottles), unit: tr(product.bottles === 1 ? 'bottle' : 'bottles') })}
        </p>}
        {badDiscount && <p className="error sales-line-stock" role="alert">
          {tr('Item discount must be less than the line amount.')}
        </p>}
      </article>;
    }

    const rowClass = 'outlet-line';
    return <div className={rowClass} key={line.key}>
      {productDropdown}
      <label>{tr('Bottles')}
        <input type="number" min="1" max={maxQuantity} step="1" required
          value={line.quantity} onChange={(event) => update(line.key, { quantity: event.target.value })} />
      </label>
      {lines.length > 1 && <IconActionButton action="delete" label={tr('Remove product {index}', { index: index + 1 })} disabled={busy} onClick={() => setLines(lines.filter((row) => row.key !== line.key))} />}
    </div>;
  });
  if (dispatch) {
    return <section className="dispatch-card" aria-labelledby="dispatch-products-heading">
      <div className="dispatch-card-head">
        <div className="dispatch-section-title">
          <span className="dispatch-step-badge" aria-hidden="true">2</span>
          <h3 id="dispatch-products-heading">{tr('Products')}</h3>
          <span className="dispatch-count-pill">{lines.length} {tr(lines.length === 1 ? 'product' : 'products')}</span>
        </div>
        {addProduct}
      </div>
      <div className="dispatch-items-list">{rows}</div>
    </section>;
  }
  return createBill
    ? <section className="sales-bill-section" aria-labelledby="outlet-bill-items-heading">
      <div className="sales-line-heading">
        <div className="sales-section-head">
          <span className="sales-step-badge" aria-hidden="true">3</span>
          <h3 id="outlet-bill-items-heading">{tr('Bill items')}</h3>
          <span className="sales-count-pill">{lines.length} {tr(lines.length === 1 ? 'item' : 'items')}</span>
        </div>
        <button type="button" className="sales-add-btn" disabled={busy || lines.length >= Math.min(50, products.length)}
          onClick={() => setLines([...lines, newBillLine()])}>{tr('+ Add item')}</button>
      </div>
      <div className="sales-items-list">{rows}</div>
    </section>
    : <fieldset className="outlet-lines"><legend>{tr('Products')}</legend>{rows}{addProduct}</fieldset>;
}

function OutletBillSummary({ lines, products, billType, setBillType, billDiscount, setBillDiscount, busy }) {
  const { tr } = useLanguage();
  const estimate = outletEstimateBill(lines, billType, billDiscount);
  const live = lines.reduce((acc, line) => {
    const product = products.find((item) => item.flavourId === line.flavourId);
    const boxes = outletQty(line.boxes);
    const loose = outletQty(line.loose);
    if (product) {
      const pack = Number(product.packSize) || 1;
      acc.bottles += (boxes > 0 ? boxes * pack : 0) + (loose > 0 ? loose : 0);
    }
    const gross = outletLineGross(line);
    const disc = outletPaise(line.discount) > 0 ? outletPaise(line.discount) : 0;
    acc.subtotal += Math.max(0, gross - disc);
    return acc;
  }, { bottles: 0, subtotal: 0 });
  const discPaise = outletPaise(billDiscount) > 0 ? outletPaise(billDiscount) : 0;
  return <aside className="sales-summary-card" aria-labelledby="outlet-bill-summary-heading">
    <div className="sales-summary-head">
      <h3 id="outlet-bill-summary-heading">{tr('Bill summary')}</h3>
      <span className="sales-summary-badge">{tr(estimate ? 'Estimate' : 'Draft')}</span>
    </div>
    <div className="sales-summary-body">
      <div className="sales-billtype-field">
        <span className="dropdown-label">{tr('Bill type')}</span>
        <div className="sales-billtype-toggle" role="radiogroup" aria-label={tr('Bill type')}>
          {Object.entries(outletBillTypes).map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={billType === value}
              className={billType === value ? 'is-selected' : undefined}
              disabled={busy} onClick={() => setBillType(value)}>
              {tr(label)}
            </button>
          ))}
        </div>
      </div>
      <label>{tr('Bill discount (₹)')}<input type="number" min="0" max="1000000" step="0.01"
        value={billDiscount} onChange={(event) => setBillDiscount(event.target.value)} /></label>
      <dl className="sales-summary-rows" aria-live="polite">
        <div><dt>{tr('Items subtotal')}</dt><dd>{money(estimate?.subtotal ?? live.subtotal)}</dd></div>
        <div><dt>{tr('Bill discount')}</dt><dd>{discPaise > 0 ? '−' + money(discPaise) : money(0)}</dd></div>
        {billType === 'GST' && <>
          <div><dt>{tr('Before GST')}</dt><dd>{estimate ? money(estimate.taxable) : '—'}</dd></div>
          <div><dt>{tr('GST')}</dt><dd>{estimate ? money(estimate.gst) : '—'}</dd></div>
        </>}
      </dl>
      <div className="sales-summary-total">
        <div>
          <span>{tr(estimate ? 'Estimated total' : 'Subtotal')}</span>
          <small>{count.format(live.bottles)} {tr(live.bottles === 1 ? 'bottle' : 'bottles')}</small>
        </div>
        <strong>{money(estimate ? estimate.total : Math.max(0, live.subtotal - discPaise))}</strong>
      </div>
      <p className="sales-summary-hint">{estimate
        ? (lines.some((line) => !line.flavourId)
          ? tr('Select a flavour for each item before reviewing.')
          : tr('Review totals to verify this amount before saving.'))
        : billType === 'GST' && lines.some((line) => line.gstRate === '')
          ? tr('Enter GST % to calculate tax.')
          : tr('Select the bill type and enter the quantity and price.')}</p>
    </div>
  </aside>;
}

function PaymentFields({ accounts, paymentModes, editor, setEditor, busy }) {
  const { tr } = useLanguage();
  return <>
    {!accounts.length && <p className="error" role="alert">{tr('Ask your admin to set up a collection account in Finance.')}</p>}
    <Dropdown label={tr('Collection account')} placeholder={tr('Select an account')} value={editor.accountId}
      disabled={busy || !accounts.length} onChange={(accountId) => setEditor((current) => ({ ...current, accountId }))}
      options={accounts.map(({ id, name, type, partner }) => ({
        value: id,
        label: [name, type ? tr(type) : '', partner || ''].filter(Boolean).join(' · '),
      }))} />
    <Dropdown label={tr('Payment mode')} placeholder={tr('Select a mode')} value={editor.mode}
      disabled={busy} onChange={(mode) => setEditor((current) => ({ ...current, mode }))}
      options={paymentModes.map((value) => ({ value, label: tr(value) }))} />
    <label>{tr('Payment reference (optional)')}<input name="reference" maxLength={100} value={editor.reference}
      onChange={(event) => {
        const reference = event.target.value;
        setEditor((current) => ({ ...current, reference }));
      }} /></label>
  </>;
}

function returnPaymentAccounts(bill, tr) {
  const paymentByAccount = new Map();
  for (const { accountId, accountName, amount } of bill?.collections ?? []) {
    const name = accountName || (tr ? tr('Account unavailable') : 'Account unavailable');
    const key = accountId || name;
    const previous = paymentByAccount.get(key)?.amount ?? 0;
    paymentByAccount.set(key, { name, amount: previous + amount });
  }
  return [...paymentByAccount];
}

function paidAmountsByReturn(bill) {
  const amounts = new Map();
  let billValue = bill.total;
  for (const item of bill.returns ?? []) {
    const unpaid = Math.max(0, billValue - bill.collected);
    amounts.set(item.id, Math.max(0, item.total - unpaid));
    billValue -= item.total;
  }
  return amounts;
}

function ReturnPaymentSummary({ bill }) {
  const { tr } = useLanguage();
  return <section className="sales-bill-section outlet-return-payment" aria-labelledby="outlet-return-payment-heading">
    <h3 id="outlet-return-payment-heading">{tr('Original bill payment')}</h3>
    {bill.collected > 0 ? <dl className="sales-totals">
      {returnPaymentAccounts(bill, tr).map(([key, { name, amount }]) =>
        <div key={key}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}
      <div><dt>{tr('Total received')}</dt><dd>{money(bill.collected)}</dd></div>
    </dl> : <p className="muted">{tr('No payment received for this bill.')}</p>}
  </section>;
}

function refundLimit(bill, items, original) {
  let returnValue = 0;
  for (const item of items) {
    const quantity = Number(item.bottles);
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > item.remaining) return 0;
    if (quantity === 0) continue;
    const line = bill.lines[item.lineIndex];
    const previous = original?.lines.find(({ lineIndex }) => lineIndex === item.lineIndex);
    if (previous?.bottles === quantity) {
      returnValue += previous.total;
      continue;
    }
    for (const key of ['taxable', 'gst']) {
      if (!Number.isSafeInteger(line[key]) || !Number.isSafeInteger(item.used[key])) return 0;
      const remaining = line[key] - item.used[key];
      const cumulative = (bottles) => (BigInt(line[key]) * BigInt(bottles) + BigInt(Math.floor(line.bottles / 2))) / BigInt(line.bottles);
      returnValue += quantity === item.remaining ? remaining
        : Math.min(remaining, Number(cumulative(item.used.bottles + quantity) - cumulative(item.used.bottles)));
    }
  }
  const netAfterReturn = (bill.netTotal ?? bill.total) + (original?.total ?? 0) - returnValue;
  return Math.max(0, Math.min(returnValue, bill.collected - (bill.refundedTotal ?? 0) - netAfterReturn));
}

export default function Outlets({ api, Dialog, outlet, outletTab, onBillCreated, onNavigate = () => {}, canCreate = false, canEdit = false, canDelete = false, canViewPassword = false }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [managementTab, setTab] = useState('Transfers');
  const [stockView, setStockView] = useState('inventory');
  const tab = outlet ? outletTab : managementTab;
  const [selected, setSelected] = useState('');
  const [editor, setEditor] = useState(null);
  const [lines, setLines] = useState([]);
  const [received, setReceived] = useState({});
  const [dispatchOutletId, setDispatchOutletId] = useState('');
  const [driver, setDriver] = useState('');
  const [newDriver, setNewDriver] = useState({ id: '', name: '', number: '' });
  const [returnBillId, setReturnBillId] = useState('');
  const [returnItems, setReturnItems] = useState([]);
  const [returnReason, setReturnReason] = useState('');
  const [customerChoice, setCustomerChoice] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerNumber, setCustomerNumber] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGst, setCustomerGst] = useState('');
  const [billType, setBillType] = useState('');
  const [billDiscount, setBillDiscount] = useState('');
  const hiddenCustomersKey = 'bery-biz:hidden-outlet-customers:' + (outlet?.id ?? 'all');
  const [hiddenCustomers, setHiddenCustomers] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(hiddenCustomersKey));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [credentials, setCredentials] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [invoiceShareFile, setInvoiceShareFile] = useState(null);
  const [invoiceError, setInvoiceError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = outlet ? 'outlets/panel' : 'outlets';
  const viewedOutletId = editor?.type === 'view' && canViewPassword ? editor.record.id : null;

  const branding = data?.branding;
  const companyName = branding?.name || 'Bery Biz';
  const logoSource = branding?.logo || '/favicon.ico';
  const invoiceTaxable = invoice ? (invoice.lines ?? []).reduce((sum, line) => sum + (line.taxable ?? 0), 0) : 0;
  const invoiceGst = invoice ? (invoice.lines ?? []).reduce((sum, line) => sum + (line.gst ?? 0), 0) : 0;

  async function buildOutletInvoicePdf(bill) {
    const image = new Image();
    image.src = logoSource;
    await image.decode().catch(() => {});
    const pdf = salesInvoicePdf({
      bill: {
        number: bill.number,
        date: bill.date,
        ...(bill.billType && { billType: bill.billType }),
        party: {
          name: bill.customer,
          ...(bill.customerNumber && { number: bill.customerNumber }),
          ...(bill.customerAddress && { address: bill.customerAddress }),
          ...(bill.customerGst && { gst: bill.customerGst }),
        },
        outletName: bill.outletName,
        payment: bill.balance === 0 ? 'Paid' : 'Credit',
        billDiscount: bill.billDiscount ?? 0,
        taxable: (bill.lines ?? []).reduce((sum, line) => sum + (line.taxable ?? 0), 0),
        gst: (bill.lines ?? []).reduce((sum, line) => sum + (line.gst ?? 0), 0),
        total: bill.total,
        returnedTotal: bill.returnedTotal ?? 0,
        netTotal: bill.netTotal ?? bill.total,
        lines: (bill.lines ?? []).map((line) => ({
          name: line.name,
          ...(line.machine && { machine: line.machine }),
          ...(line.bottleMl && { bottleMl: line.bottleMl }),
          hsn: line.hsn || '',
          quantity: line.quantity ?? line.bottles,
          unit: line.unit ?? 'Bottle',
          bottles: line.bottles,
          rate: line.rate ?? line.price ?? Math.round((line.total ?? 0) / Math.max(1, line.bottles)),
          discount: line.discount ?? 0,
          allocatedDiscount: line.allocatedDiscount ?? 0,
          gstRate: line.gstRate ?? 0,
          gst: line.gst ?? 0,
          total: line.total ?? 0,
        })),
      },
      companyName,
      company: branding,
      dateLabel: date(bill.date),
      logo: image.naturalWidth ? image : undefined,
      formatMoney: money,
      tr,
    });
    return new File([pdf], bill.number + '.pdf', { type: 'application/pdf' });
  }

  useEffect(() => {
    if (!invoice) return;
    let active = true;
    setInvoiceError('');
    setInvoiceShareFile(null);
    buildOutletInvoicePdf(invoice).then((file) => { if (active) setInvoiceShareFile(file); }).catch(() => {});
    return () => { active = false; };
  }, [invoice, companyName, logoSource, branding, tr]);

  async function downloadOutletPdf() {
    if (!invoice) return;
    setInvoiceError('');
    try {
      const file = invoiceShareFile ?? await buildOutletInvoicePdf(invoice);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setInvoiceError(failure.message);
    }
  }

  async function shareOutletPdf() {
    if (!invoiceShareFile) return;
    setInvoiceError('');
    try {
      await navigator.share({ files: [invoiceShareFile], title: tr('Invoice') + ' ' + invoice.number });
    } catch (failure) {
      if (failure.name !== 'AbortError') setInvoiceError(failure.message);
    }
  }

  const outletWhatsappText = invoice && [
    ((invoice.billType ? tr(outletBillTypes[invoice.billType]) : '') || branding?.invoiceTitle || tr('Sales invoice')) + ' — ' + companyName + ' (' + invoice.outletName + ')',
    invoice.number + ' · ' + date(invoice.date),
    ...(branding?.gst ? [tr('Seller GSTIN') + ': ' + branding.gst] : []),
    tr('Customer') + ': ' + invoice.customer + (invoice.customerGst ? ' (GSTIN: ' + invoice.customerGst + ')' : ''),
    '---',
    ...(invoice.lines ?? []).map((line) => {
      const kind = [line.machine ? tr(line.machine) : '', line.bottleMl ? `${line.bottleMl} ml` : ''].filter(Boolean).join(' · ');
      const hsn = line.hsn ? ' [HSN ' + line.hsn + ']' : '';
      const pct = Number(((line.gstRate ?? 0) / 100).toFixed(2));
      const qtyLabel = (line.quantity ?? line.bottles) + ' ' + tr(line.unit ?? 'Bottle');
      const tax = invoice.billType === 'No GST' ? '' : ' | GST ' + pct + '%: ' + money(line.gst);
      return line.name + (kind ? ' (' + kind + ')' : '') + hsn + ' × ' + qtyLabel + tax + ' = ' + money(line.total);
    }),
    '---',
    ...(invoice.billDiscount > 0 ? [tr('Bill discount') + ': ' + money(invoice.billDiscount)] : []),
    ...(invoice.billType === 'No GST' ? [] : [tr('Before GST') + ': ' + money(invoiceTaxable), tr('GST') + ': ' + money(invoiceGst)]),
    tr('Original total') + ': ' + money(invoice.total),
    ...(invoice.returnedTotal > 0 ? [
      tr('Returned') + ': ' + money(invoice.returnedTotal),
      tr('Net total') + ': ' + money(invoice.netTotal ?? invoice.total),
    ] : []),
    tr('Collected') + ': ' + money(invoice.collected),
    ...(invoice.balance > 0 ? [tr('Outstanding') + ': ' + money(invoice.balance)] : []),
    ...(branding?.invoiceFooter ? [branding.invoiceFooter] : []),
  ].join('\n');

  useEffect(() => {
    let active = true;
    api(endpoint).then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, endpoint]);

  useEffect(() => {
    if (!viewedOutletId) return;
    let active = true;
    api('outlets/' + encodeURIComponent(viewedOutletId) + '/password')
      .then(({ password }) => {
        if (active) setEditor((current) => current?.type === 'view' && current.record.id === viewedOutletId
          ? { ...current, savedPassword: password } : current);
      })
      .catch((failure) => {
        if (active) setEditor((current) => current?.type === 'view' && current.record.id === viewedOutletId
          ? { ...current, passwordError: failure.message } : current);
      });
    return () => { active = false; };
  }, [api, viewedOutletId]);

  async function refresh() {
    setError('');
    setRefreshing(true);
    try {
      setData(await api(endpoint));
    } catch (failure) {
      setError(tr('Could not refresh outlet records.') + ' ' + translateMessage(failure.message));
    } finally {
      setRefreshing(false);
    }
  }

  function selectReturnBill(bill, original) {
    setReturnBillId(bill?.id ?? '');
    const originalLines = new Map(original?.lines.map((line) => [line.lineIndex, line]));
    setReturnItems(bill ? billReturnable(bill, original?.id).map((item) => {
      const line = originalLines.get(item.lineIndex);
      return { ...item, bottles: line ? String(line.bottles) : '', destination: line?.destination ?? 'Stock' };
    }) : []);
    setReturnReason(original?.reason ?? '');
    setEditor((current) => current?.type === 'return' ? { ...current, refund: null } : current);
  }

  function open(type, record) {
    setFormError('');
    setNotice('');
    setDriver('');
    setNewDriver({ id: crypto.randomUUID(), name: '', number: '' });
    if (type === 'dispatch') setDispatchOutletId(activeOutlets.some((item) => item.id === selected) ? selected : '');
    if (type === 'return') {
      const targetBill = record ?? returnableBills[0] ?? null;
      selectReturnBill(targetBill);
    }
    if (type === 'return-edit') selectReturnBill(billsById.get(record.billId), record);
    if (type === 'bill') {
      setCustomerChoice('');
      setCustomerName('');
      setCustomerNumber('');
      setCustomerAddress('');
      setCustomerGst('');
      setBillType('');
      setBillDiscount('');
    }
    if (type === 'bill-edit') {
      const existing = record?.customer ?? '';
      setCustomerName(existing);
      setCustomerChoice(savedCustomers.includes(existing) ? existing : '__new__');
    }
    setLines(type === 'bill-edit' ? record.lines.map(({ flavourId, bottles }) =>
      ({ ...newLine(), flavourId, quantity: String(bottles) })) :
      type === 'dispatch' ? [newLine()] : type === 'bill' ? [newBillLine()] : []);
    setReceived(type === 'receipt' ? Object.fromEntries(record.lines.map((line) =>
      [line.flavourId, { received: '', reason: '' }])) : {});
    setEditor({
      type, record, id: crypto.randomUUID(), collectionId: crypto.randomUUID(),
      payment: type === 'bill' ? (data?.accounts?.length ? 'Paid' : 'Credit') : 'Paid',
      accountId: type === 'collection-edit'
        ? (data.accounts.some(({ id }) => id === record.accountId) ? record.accountId : '')
        : (data?.accounts?.length === 1 ? data.accounts[0].id : ''),
      mode: type === 'collection-edit' ? (record?.mode ?? '') : '',
      reference: type === 'collection-edit' ? (record?.reference ?? '') : '',
      ...(type === 'create' && { generatedPassword: generatePassword() }),
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { type, id, record } = editor;
    const recordPath = record ? '/' + encodeURIComponent(record.id) : '';
    const paths = { create: '', edit: recordPath, 'change-password': recordPath + '/change-password', delete: recordPath,
      dispatch: '/dispatches', receipt: '/receipts', bill: '/bills', collection: '/collections',
      'collection-edit': '/collections/change', 'collection-delete': '/collections/change', return: '/returns',
      'return-edit': '/returns/change', 'return-delete': '/returns/change',
      'bill-edit': '/bills/change', 'bill-delete': '/bills/change' };
    const method = { edit: 'PATCH', delete: 'DELETE' }[type] ?? 'POST';
    const body = { ...fields, id };
    if (type === 'change-password') {
      if (fields.password !== fields.confirmPassword) {
        setFormError(tr('The passwords do not match.'));
        return;
      }
      delete body.confirmPassword;
    }
    if (type === 'bill-edit' || type === 'bill-delete') {
      Object.assign(body, { billId: record.id, version: record.version ?? record.id, action: type.slice(5) });
    }
    if (type === 'collection-edit' || type === 'collection-delete') {
      Object.assign(body, { collectionId: record.id, version: record.version ?? record.id, action: type.slice(11) });
    }
    if (type === 'dispatch') {
      if (!activeOutlets.some((item) => item.id === dispatchOutletId)) {
        setFormError(tr('Select an outlet.'));
        return;
      }
      if (!driver) {
        setFormError(tr('Select or add a driver.'));
        return;
      }
      body.outletId = dispatchOutletId;
      body.driverId = driver;
      if (driver === '__new__') {
        const number = newDriver.number.replace(/[\s().-]/g, '');
        if (!newDriver.name.trim() || !/^(?:0|\+91)?[6-9]\d{9}$/.test(number)) {
          setFormError(tr('Enter a driver name and valid 10-digit Indian mobile number.'));
          return;
        }
        body.newDriver = { id: newDriver.id, name: newDriver.name.trim(), number };
      }
    }
    if (type === 'bill' || type === 'bill-edit') {
      const name = customerName.trim();
      if (!name) {
        setFormError(tr('Select or enter a customer name.'));
        return;
      }
      body.customer = name;
    }
    if (type === 'bill') {
      if (!billType) {
        setFormError(tr('Choose a bill type.'));
        return;
      }
      if (!data.manualBillPricing) {
        setFormError(tr('Restart the backend to use manual billing prices.'));
        return;
      }
      const expandedLines = [];
      for (const line of lines) {
        if (!line.flavourId) {
          setFormError(tr('Select a flavour for each item.'));
          return;
        }
        const boxes = outletQty(line.boxes);
        const loose = outletQty(line.loose);
        if (boxes <= 0 && loose <= 0) {
          setFormError(tr('Enter boxes or loose bottles for each item.'));
          return;
        }
        if (boxes > 0 && !(outletPaise(line.boxRate) > 0)) {
          setFormError(tr('Enter price per box for each item with boxes.'));
          return;
        }
        if (loose > 0 && !(outletPaise(line.bottleRate) > 0)) {
          setFormError(tr('Enter price per bottle for each item with loose bottles.'));
          return;
        }
        const expanded = outletExpandLine(line, billType);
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
      body.billType = billType;
      body.billDiscount = outletPaise(billDiscount);
      body.customerNumber = customerNumber.trim();
      body.customerAddress = customerAddress.trim();
      body.customerGst = customerGst.trim().toUpperCase();
      body.lines = expandedLines;
    } else if (type === 'dispatch' || type === 'bill-edit') {
      if (lines.some((line) => !editorProducts.some((item) => item.flavourId === line.flavourId))) {
        setFormError(tr('Select a product for each line.'));
        return;
      }
      body.lines = lines.map(({ flavourId, unit, quantity }) => ({
        flavourId, bottles: Number(quantity) * bottleMultiplier(unit, editorProducts.find((item) => item.flavourId === flavourId)),
        ...(type !== 'dispatch' && { price: data.bottlePrices[flavourId] }),
      }));
    }
    if (type === 'receipt') {
      if (record.lines.some((line) => Number(received[line.flavourId].received) < line.bottles &&
        !received[line.flavourId].reason)) {
        setFormError(tr('Select a reason for every shortage.'));
        return;
      }
      body.transferId = record.id;
      body.lines = Object.entries(received).map(([flavourId, entry]) =>
        ({ ...entry, flavourId, received: Number(entry.received) }));
    }
    if (type === 'bill') body.payment = editor.payment;
    const recordingPayment = type === 'collection' || type === 'collection-edit';
    if (recordingPayment || (type === 'bill' && editor.payment === 'Paid')) {
      if (!data.accounts.some(({ id }) => id === editor.accountId) || !data.paymentModes.includes(editor.mode)) {
        setFormError(tr('Select a collection account and payment mode.'));
        return;
      }
      body.accountId = editor.accountId;
      body.mode = editor.mode;
      if (recordingPayment) {
        if (type === 'collection') body.billId = record.id;
        body.amount = Math.round(Number(fields.amount) * 100);
      } else body.collectionId = editor.collectionId;
    }
    if (type === 'return-edit' || type === 'return-delete') {
      Object.assign(body, { returnId: record.id, version: record.version ?? record.id, action: type.slice(7) });
    }
    if (type === 'return' || type === 'return-edit') {
      if (!returnBillId) {
        setFormError(tr('Select a bill to return.'));
        return;
      }
      const chosen = returnItems.filter((item) => item.bottles !== '' && Number(item.bottles) > 0).map((item) => ({
        lineIndex: item.lineIndex, bottles: Number(item.bottles), destination: item.destination,
      }));
      if (!chosen.length) {
        setFormError(tr('Enter return quantity for at least one item.'));
        return;
      }
      body.billId = returnBillId;
      body.reason = returnReason;
      body.lines = chosen;
      if (editor.refund) {
        const { accountId, mode, amount, reference } = editor.refund;
        const value = amount == null ? maxRefund : Math.round(Number(amount) * 100);
        if (!data.returnRefundsSupported || !accountId || !mode || value <= 0 || value > maxRefund) {
          setFormError(tr('Enter a valid refund amount, account and payment mode.'));
          return;
        }
        body.refund = { accountId, mode, amount: value, reference };
      }
    }
    setBusy(true);
    setFormError('');
    try {
      const result = await api('outlets' + paths[type], method, type === 'delete' ? undefined : body);
      setEditor(null);
      if (type === 'create') {
        setCredentials(result);
        setTab('Outlets');
      } else if (type === 'change-password') {
        setEditor({ type: 'view', record, newPassword: fields.password });
      } else setNotice(tr({ edit: 'Outlet updated.', delete: 'Outlet deleted.', dispatch: 'Stock dispatched.', receipt: 'Stock receipt saved.',
        bill: 'Bill created.', collection: 'Collection recorded.', 'collection-edit': 'Collection updated.',
        'collection-delete': 'Collection deleted.', return: result?.refund ? 'Sales return and refund recorded.' : 'Sales return recorded.',
        'return-edit': result?.refund ? 'Sales return updated and refund recorded.' : 'Sales return updated.', 'return-delete': 'Sales return deleted.',
        'bill-edit': 'Bill updated.', 'bill-delete': 'Bill deleted. Bottles returned to outlet stock.' }[type]));
      if (type === 'dispatch') {
        setSelected(result.outletId);
        setTab('Transfers');
      }
      if (type === 'bill') onBillCreated();
      await refresh();
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const activeOutlets = data?.outlets?.filter((item) => !item.deletedAt) ?? [];
  const visible = (record) => tab === 'Outlets' || !selected || record.outletId === selected;
  const transfers = data?.transfers.filter(visible) ?? [];
  const bills = data?.bills.filter(visible) ?? [];
  const billsById = new Map(bills.map((bill) => [bill.id, bill]));
  const savedCustomers = [...bills.reduce((map, bill) => {
    const name = bill.customer?.trim();
    const key = name?.toLowerCase();
    if (name && !hiddenCustomers.includes(key) && !map.has(key)) map.set(key, name);
    return map;
  }, new Map()).values()].sort((first, second) => first.localeCompare(second));
  function updateHiddenCustomers(next) {
    setHiddenCustomers(next);
    try {
      window.localStorage.setItem(hiddenCustomersKey, JSON.stringify(next));
    } catch {
      // Visibility remains updated for the open session.
    }
  }
  function hideCustomer(name) {
    const key = name.trim().toLowerCase();
    updateHiddenCustomers([...hiddenCustomers, key]);
    if (customerChoice.trim().toLowerCase() === key) {
      setCustomerChoice('');
      setCustomerName('');
    }
  }
  const returns = data?.returns?.filter(visible) ?? [];
  const paidReturnAmounts = tab === 'Returns' ? new Map(bills.flatMap((bill) => [...paidAmountsByReturn(bill)])) : new Map();
  const returnableBills = bills.filter((bill) => billReturnable(bill).some((line) => line.remaining > 0));
  const returnBill = billsById.get(returnBillId);
  const maxRefund = returnBill && ['return', 'return-edit'].includes(editor?.type)
    ? refundLimit(returnBill, returnItems, editor.type === 'return-edit' ? editor.record : undefined) : 0;
  const collections = bills.flatMap((bill) => (bill.collections ?? []).map((entry) => ({
    ...entry, billNumber: bill.number, customer: bill.customer, outletName: bill.outletName,
    maxAmount: Math.max(0, (bill.netTotal ?? bill.total) + (bill.refundedTotal ?? 0) - (bill.collected - entry.amount)),
    canDelete: bill.collected - entry.amount >= (bill.refundedTotal ?? 0),
  }))).sort((first, second) => Date.parse(second.date) - Date.parse(first.date));
  const stockHistory = tab === 'Stock' && stockView === 'history' ?
    transfers.flatMap(({ id, number, receipt }) => (receipt?.lines ?? [])
      .filter((line) => line.received > 0)
      .map((line) => ({
        id: id + ':' + line.flavourId, date: receipt.date, reference: number,
        product: line.name, bottles: line.received,
      }))).sort((first, second) => Date.parse(second.date) - Date.parse(first.date)) : [];
  const stock = data?.stock.filter(visible) ?? [];
  const stockItems = outlet ? stock[0]?.items ?? [] : (data?.factoryStock ?? [])
    .map(({ id, ...item }) => ({ ...item, flavourId: id }));
  const products = stockItems.filter((item) => item.bottles > 0 && (!outlet || data.manualBillPricing || data.bottlePrices[item.flavourId] > 0));
  const availableStock = tab === 'Dashboard' ? stockItems.filter((item) => item.bottles > 0).slice(0, 6) : [];
  const editorProducts = editor?.type === 'bill-edit' ? stockItems.map((item) => ({
    ...item, bottles: item.bottles + (editor.record.lines.find((line) => line.flavourId === item.flavourId)?.bottles ?? 0),
  })).filter((item) => item.bottles > 0 && data.bottlePrices[item.flavourId] > 0) : products;
  const totals = bills.reduce((sum, bill) => ({
    sales: sum.sales + bill.total,
    returned: sum.returned + (bill.returnedTotal ?? 0),
    netSales: sum.netSales + (bill.netTotal ?? bill.total),
    collected: sum.collected + bill.collected,
    due: sum.due + bill.balance,
  }), { sales: 0, returned: 0, netSales: 0, collected: 0, due: 0 });
  const todayKey = dayFormat.format(new Date());
  const isToday = ({ date }) => dayFormat.format(new Date(date)) === todayKey;
  const todaySales = bills.filter(isToday).reduce((sum, bill) => sum + bill.total, 0) -
    returns.filter(isToday).reduce((sum, entry) => sum + entry.total, 0);
  const todayCollected = collections.filter(isToday).reduce((sum, entry) => sum + entry.amount, 0);
  const returnedToStock = returns.reduce((sum, ret) => sum + ret.lines.filter((l) => l.destination === 'Stock').reduce((s, l) => s + l.bottles, 0), 0);
  const returnedWastage = returns.reduce((sum, ret) => sum + ret.lines.filter((l) => l.destination === 'Wastage').reduce((s, l) => s + l.bottles, 0), 0);
  const collectionsByAccount = [...collections.reduce((map, entry) => {
    const key = entry.accountName || tr('Unassigned');
    map.set(key, (map.get(key) ?? 0) + entry.amount);
    return map;
  }, new Map()).entries()];
  const pendingTransfers = transfers.filter((transfer) => !transfer.receipt);
  const pendingBills = bills.filter((bill) => bill.balance > 0);
  const inTransit = pendingTransfers.length;
  const shortages = transfers.filter((transfer) => transfer.status === 'Received with shortage').length;
  const bottleCount = stock.reduce((sum, record) => sum + record.items.reduce((total, item) => total + item.bottles, 0), 0);
  const metrics = [
    ['Transfers in transit', count.format(inTransit)],
    outlet || (selected && tab !== 'Outlets') ? ['Transfers with shortages', count.format(shortages)] :
      ['Outlets', count.format(activeOutlets.length)],
    ['Bottles in outlet stock', count.format(bottleCount)],
    ['Outstanding collections', money(totals.due)],
  ];
  const canDispatch = Boolean(activeOutlets.length && products.length);
  const needsOutlet = canCreate && !activeOutlets.length;
  const transferEmptyTitle = selected ? tr('No transfers for this outlet') : tr('No transfers yet');
  const transferEmptyDescription = outlet ? tr('Stock sent by the factory will appear here.') :
    needsOutlet ? tr('Create an outlet to start sending stock from the factory.') :
      canDispatch ? tr('Dispatch finished stock to create a transfer.') :
        canCreate ? tr('Finished stock must be available at the factory before dispatch.') : tr('Factory dispatches will appear here.');
  const editorTitles = { create: tr('Create outlet'), edit: tr('Edit outlet'), 'change-password': tr('Change password'), delete: tr('Delete outlet'),
    'bill-edit': tr('Edit bill'), 'bill-delete': tr('Delete bill'),
    dispatch: tr('Dispatch stock'), receipt: tr('Receive {number}', { number: editor?.record?.number }),
    bill: tr('Create outlet bill'), return: tr('Record sales return'), collection: tr('Collect payment for {number}', { number: editor?.record?.number }),
    'return-edit': tr('Edit sales return'), 'return-delete': tr('Delete sales return'),
    'collection-edit': tr('Edit collection {number}', { number: editor?.record?.number }), 'collection-delete': tr('Delete collection?') };
  const creatingBill = editor?.type === 'bill';
  const handleOutletSelectCustomer = (value) => {
    setCustomerChoice(value);
    if (!value || value === '__new__') {
      setCustomerName('');
      setCustomerNumber('');
      setCustomerAddress('');
      setCustomerGst('');
      return;
    }
    setCustomerName(value);
    const lastBill = (data?.bills ?? []).find((bill) => bill.customer === value);
    if (lastBill) {
      setCustomerNumber(lastBill.customerNumber ?? '');
      setCustomerAddress(lastBill.customerAddress ?? '');
      setCustomerGst(lastBill.customerGst ?? '');
      if (lastBill.billType) setBillType(lastBill.billType);
      const grouped = new Map();
      const availMap = new Map(editorProducts.map((item) => [item.flavourId, item]));
      for (const row of lastBill.lines ?? []) {
        if (!availMap.has(row.flavourId)) continue;
        let entry = grouped.get(row.flavourId);
        if (!entry) {
          entry = {
            ...newBillLine(),
            flavourId: row.flavourId,
            hsn: row.hsn || '',
            gstRate: row.gstRate ? outletFmtNum(row.gstRate) : '',
            taxMode: row.taxMode === 'GST included' ? 'GST included' : 'GST extra',
            rateHint: lastBill.number,
          };
          grouped.set(row.flavourId, entry);
        }
        const rate = row.rate ?? row.price ?? 0;
        if (row.unit === 'Box') {
          entry.boxes = String(outletQty(entry.boxes) + (row.quantity || 0));
          if (rate > 0) entry.boxRate = outletFmtNum(rate);
        } else {
          entry.loose = String(outletQty(entry.loose) + (row.quantity || row.bottles || 0));
          if (rate > 0) entry.bottleRate = outletFmtNum(rate);
        }
      }
      const isBlank = lines.every((line) => !line.flavourId && !line.boxes && !line.loose);
      if (isBlank && grouped.size > 0) {
        const nextLines = [];
        for (const entry of grouped.values()) {
          const prod = availMap.get(entry.flavourId);
          const pack = Number(prod?.packSize) || 1;
          let rem = Math.max(0, prod?.bottles ?? 0);
          const fitBoxes = Math.min(outletQty(entry.boxes), Math.floor(rem / pack));
          entry.boxes = fitBoxes > 0 ? String(fitBoxes) : '';
          rem -= fitBoxes * pack;
          const fitLoose = Math.min(outletQty(entry.loose), rem);
          entry.loose = fitLoose > 0 ? String(fitLoose) : '';
          if (entry.boxes && entry.boxRate) entry.boxTotal = outletFmtNum(outletQty(entry.boxes) * outletPaise(entry.boxRate));
          if (entry.loose && entry.bottleRate) entry.bottleTotal = outletFmtNum(outletQty(entry.loose) * outletPaise(entry.bottleRate));
          nextLines.push(outletSyncTotal(entry));
        }
        if (nextLines.length) setLines(nextLines);
      }
    }
  };
  const handleOutletSelectFlavour = (line, flavourId) => {
    let next = { ...line, flavourId, boxRate: '', boxTotal: '', bottleRate: '', bottleTotal: '', discount: '', lineTotal: '', rateHint: '' };
    if (customerChoice && customerChoice !== '__new__' && flavourId) {
      let boxRate = '', bottleRate = '', hsn = '', gstRate = '', taxMode = '', num = '';
      for (const bill of data?.bills ?? []) {
        if (bill.customer !== customerChoice) continue;
        for (const row of bill.lines ?? []) {
          if (row.flavourId !== flavourId) continue;
          if (!num) num = bill.number;
          const r = row.rate ?? row.price ?? 0;
          if (!boxRate && row.unit === 'Box' && r > 0) boxRate = outletFmtNum(r);
          if (!bottleRate && (!row.unit || row.unit === 'Bottle') && r > 0) bottleRate = outletFmtNum(r);
          if (!hsn && row.hsn) {
            hsn = row.hsn;
            gstRate = row.gstRate ? outletFmtNum(row.gstRate) : '';
            taxMode = row.taxMode === 'GST included' ? 'GST included' : 'GST extra';
          }
        }
        if (boxRate && bottleRate && hsn) break;
      }
      if (boxRate) next.boxRate = boxRate;
      if (bottleRate) next.bottleRate = bottleRate;
      if (hsn && !next.hsn) next.hsn = hsn;
      if (gstRate && next.gstRate === '') next.gstRate = gstRate;
      if (taxMode && next.gstRate === gstRate) next.taxMode = taxMode;
      if (boxRate || bottleRate || hsn) next.rateHint = num;
    }
    setLines(lines.map((row) => row.key === line.key ? outletSyncTotal(next) : row));
  };
  const billCustomerFields = (creatingBill || editor?.type === 'bill-edit') && <>
    {customerChoice === '__new__' ? <div className="contact-name-entry">
      <label>{tr('Customer name')}
        <span className="dropdown-control">
          <input required maxLength={120} autoComplete="off" placeholder={tr('Enter customer name')}
            value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
          <button type="button" className="dropdown-clear" aria-label={tr('Back to saved customers')}
            title={tr('Back to saved customers')} onClick={() => handleOutletSelectCustomer('')}>&times;</button>
        </span>
      </label>
    </div> : <Dropdown label={tr('Customer name')} value={customerChoice} disabled={busy}
      placeholder={savedCustomers.length ? tr('Select customer') : tr('Select or add customer')}
      onClear={customerChoice ? () => handleOutletSelectCustomer('') : undefined}
      options={[
        ...savedCustomers.map((name) => ({
          value: name, label: name, onRemove: () => hideCustomer(name),
        })),
        { value: '__new__', label: tr('+ New customer') },
      ]}
      onChange={handleOutletSelectCustomer} />}
    {creatingBill && <>
      <MobileNumberField value={customerNumber} required={false} onChange={setCustomerNumber} />
      <label>{tr('Customer address')}
        <input maxLength={350} autoComplete="off" placeholder={tr('Enter customer address')}
          value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} />
      </label>
      {billType !== 'No GST' && <label>{tr('GSTIN (optional)')}
        <input maxLength={15} placeholder="24ABCDE1234F1Z5"
          value={customerGst} onChange={(event) => setCustomerGst(event.target.value.toUpperCase())} />
      </label>}
    </>}
    {hiddenCustomers.length > 0 && <button type="button" className="contact-picker-hide" disabled={busy}
      onClick={() => updateHiddenCustomers([])}>{tr('Restore removed customers')}</button>}
  </>;

  return <div className="outlet-module outlet-operations">
    <PageHeader title={outlet ? outlet.name : tr('Outlet Management')}>
      {(canCreate || outlet) && <div className="actions">
        {canCreate && <button type="button" className={needsOutlet ? 'primary' : undefined} onClick={() => open('create')}>{tr('Create outlet')}</button>}
        {canCreate && <button type="button" className={needsOutlet ? undefined : 'primary'} disabled={!canDispatch}
          onClick={() => open('dispatch')}>{tr('Dispatch stock')}</button>}
        {outlet && <button type="button" className="primary outlet-action outlet-bill-action" disabled={!products.length} onClick={() => open('bill')}>{tr('Create bill')}</button>}
        {outlet && tab === 'Returns' && <button type="button" className="outlet-action" disabled={!returnableBills.length} onClick={() => open('return')}>{tr('Record return')}</button>}
      </div>}
    </PageHeader>
    {error && <div className="outlet-feedback"><p className="error" role="alert">{translateMessage(error)}</p>
      {!data && <button type="button" onClick={refresh} disabled={refreshing}>{tr('Retry')}</button>}</div>}
    {notice && <p className="outlet-feedback outlet-success" role="status">{translateMessage(notice)}</p>}
    {!data && !error && <p className="outlet-feedback" role="status">{tr('Loading outlet records…')}</p>}
    {data && <dl className="outlet-overview">
      {metrics.map(([label, value]) => <div key={label}><dt>{tr(label)}</dt><dd>{value}</dd></div>)}
    </dl>}
    {data && !outlet && <nav className="team-views" aria-label={tr('Outlet views')}>
      {['Transfers', 'Outlets', 'Product tracking'].map((item) => <button key={item} type="button" aria-pressed={tab === item}
        onClick={() => setTab(item)}>{tr(item)}</button>)}
    </nav>}
    {data && <section className="outlet-workspace" aria-labelledby="outlet-view-title">
      <div className="outlet-toolbar">
        <h2 id="outlet-view-title">{tab === 'Stock' && stockView === 'history' ? tr('Stock history') : tr(viewTitles[tab])}</h2>
        <div className="outlet-filters">
          {!outlet && tab !== 'Outlets' && data.outlets.length > 0 &&
            <Dropdown ariaLabel={tr('Filter by outlet')} value={selected} onChange={setSelected}
              options={[{ value: '', label: tr('All outlets') }, ...data.outlets.map((item) => ({
                value: item.id, label: item.name + (item.deletedAt ? ' ' + tr('(deleted)') : ''),
              }))]} />}
          <button type="button" className="outlet-action outlet-refresh-action" onClick={refresh} disabled={refreshing || busy}>{refreshing ? tr('Refreshing…') : tr('Refresh')}</button>
        </div>
      </div>
      {tab === 'Stock' && <nav className="team-views outlet-stock-views" aria-label={tr('Stock views')}>
        <button type="button" aria-pressed={stockView === 'inventory'} onClick={() => setStockView('inventory')}>{tr('Inventory')}</button>
        <button type="button" aria-pressed={stockView === 'history'} onClick={() => setStockView('history')}>{tr('Stock history')}</button>
      </nav>}
      {tab === 'Dashboard' && <div className="outlet-dashboard">
        <dl className="outlet-totals">
          <div><dt>{tr("Today's net sales")}</dt><dd>{money(todaySales)}</dd></div>
          <div><dt>{tr("Today's collections")}</dt><dd>{money(todayCollected)}</dd></div>
          <div><dt>{tr('Overall net sales')}</dt><dd>{money(totals.netSales)}</dd></div>
          <div><dt>{tr('Total returns')}</dt><dd>{money(totals.returned)}</dd></div>
        </dl>
        <div className="outlet-quick-actions">
          <button type="button" disabled={!returnableBills.length} onClick={() => open('return')}>{tr('Record return')}</button>
          <button type="button" onClick={() => onNavigate('outlet.panel')}>{tr('Transfers ({count} in transit)', { count: inTransit })}</button>
          <button type="button" onClick={() => onNavigate('outlet.stock')}>{tr('Stock ({count} bottles)', { count: count.format(bottleCount) })}</button>
          <button type="button" onClick={() => onNavigate('outlet.collections')}>{tr('Collections ({amount})', { amount: money(totals.collected) })}</button>
        </div>
        <div className="outlet-dashboard-grid">
          <section className="outlet-dashboard-card">
            <h3>{tr('Incoming transfers')}</h3>
            {pendingTransfers.length ? <ul>
              {pendingTransfers.slice(0, 5).map((transfer) => <li key={transfer.id}>
                <div><strong>{transfer.number}</strong><small>{transfer.lines.map((l) => `${l.name} (${l.bottles})`).join(', ')}</small></div>
                <button type="button" className="primary" onClick={() => open('receipt', transfer)}>{tr('Receive')}</button>
              </li>)}
            </ul> : <p className="muted">{tr('No incoming transfers waiting for receipt.')}</p>}
          </section>
          <section className="outlet-dashboard-card">
            <h3>{tr('Pending collections')}</h3>
            {pendingBills.length ? <ul>
              {pendingBills.slice(0, 5).map((bill) => <li key={bill.id}>
                <div><strong>{bill.number} · {bill.customer}</strong><small>{tr('Due')} {money(bill.balance)}</small></div>
                <button type="button" className="primary" onClick={() => open('collection', bill)}>{tr('Collect')}</button>
              </li>)}
            </ul> : <p className="muted">{tr('All customer bills are collected.')}</p>}
          </section>
          <section className="outlet-dashboard-card">
            <h3>{tr('Available stock')}</h3>
            {availableStock.length ? <ul>
              {availableStock.map((item) => <li key={item.flavourId}>
                <strong>{item.name}</strong><span>{count.format(item.bottles)} {tr('bottles')}</span>
              </li>)}
            </ul> : <p className="muted">{tr('No stock in this outlet yet.')}</p>}
          </section>
        </div>
      </div>}
      {tab === 'Outlets' && (activeOutlets.length ? <ul className="outlet-directory" aria-label={tr('Active outlets')}>
        {activeOutlets.map((item) => <li key={item.id} className="outlet-directory-card">
          <div className="outlet-directory-identity">
            <span className="outlet-initial" aria-hidden="true">{Array.from(item.name)[0]?.toUpperCase()}</span>
            <h3>{item.name}</h3>
          </div>
          <dl className="outlet-directory-email"><dt>{tr('Login email')}</dt><dd>{item.email}</dd></dl>
          <div className="outlet-directory-actions">
            <MaterialActions label={item.name} viewTitle={tr('View login details')} resetTitle={tr('Change password')}
              onView={() => open('view', item)}
              onReset={canEdit ? () => open('change-password', item) : undefined}
              onEdit={canEdit ? () => open('edit', item) : undefined}
              onDelete={canDelete ? () => open('delete', item) : undefined} />
          </div>
        </li>)}
      </ul> : <EmptyState title={tr('No outlets yet')} description={tr('Create an outlet to set up its login and start sending stock.')}
        action={canCreate ? tr('Create outlet') : undefined} onAction={() => open('create')} />)}
      {tab === 'Product tracking' && <ProductTracking data={data} stock={stock}
        transfers={transfers} bills={bills} selectedOutlet={selected} onViewBill={setInvoice} />}
      {tab === 'Transfers' && <Table className="outlet-transfers-table" headers={['Transfer', 'Driver & vehicle', 'Products', 'Status']}
        empty={<EmptyState title={transferEmptyTitle} description={transferEmptyDescription}
          action={needsOutlet ? tr('Create outlet') : canCreate && canDispatch ? tr('Dispatch stock') : undefined}
          onAction={() => open(needsOutlet ? 'create' : 'dispatch')} />}
        rows={transfers.map((transfer) => ({ id: transfer.id, cells: [
          <><strong>{transfer.number}</strong>{!outlet && <div>{transfer.outletName}</div>}<small>{date(transfer.date)}</small></>,
          <div className="outlet-transfer-driver">
            <span>{transfer.driver}</span>{transfer.driverPhone && <span>{transfer.driverPhone}</span>}<span>{transfer.vehicle}</span>
          </div>,
          <ul className="outlet-transfer-lines">{transfer.lines.map((line, index) => {
            const receipt = transfer.receipt?.lines[index];
            const sentText = formatPackBreakdown(line.bottles, line.packSize, tr);
            const receivedText = receipt ? formatPackBreakdown(receipt.received, line.packSize, tr) : '';
            return <li key={line.flavourId} className="outlet-transfer-item">
              <div className="outlet-transfer-item-head">
                <strong>{line.name}</strong>
                {line.machine && <span className={`sales-type-badge is-${line.machine.toLowerCase()}`}>{tr(line.machine)}</span>}
                {line.bottleMl > 0 && <small className="outlet-transfer-ml">{line.bottleMl} ml</small>}
                {line.packSize > 0 && <small className="outlet-transfer-ml">· {tr('{count} bottles per box', { count: line.packSize })}</small>}
              </div>
              <div className="outlet-transfer-item-qty">
                <span>{sentText} {tr('sent')}</span>
                {receipt && <span> · {receivedText} {tr('received')}</span>}
                {receipt?.shortage > 0 && <strong className="outlet-shortage"> · {receipt.shortage} {tr('short')} ({tr(receipt.reason)}{receipt.note && ' — ' + receipt.note})</strong>}
              </div>
            </li>;
          })}</ul>,
          <><span className="outlet-status" data-status={transfer.status}>{tr(transfer.status)}</span>
            {transfer.receipt && <div><small>{date(transfer.receipt.date)}</small></div>}
            {outlet && !transfer.receipt && <div><button type="button" className="primary outlet-action outlet-receive-action" onClick={() => open('receipt', transfer)}>{tr('Receive stock')}</button></div>}
          </>,
        ] }))} />}
      {tab === 'Stock' && stockView === 'inventory' && <Table headers={outlet ? ['Product', 'Stock'] : ['Outlet', 'Product', 'Stock']}
        empty={<EmptyState title={tr('No stock received yet')} description={tr('Inventory updates when an outlet confirms a stock receipt.')} />}
        rows={stock.flatMap(({ outletId, items }) => items.map((item) => ({
          id: outletId + item.flavourId,
          cells: [...(outlet ? [] : [data.outlets.find((row) => row.id === outletId)?.name]),
            <span className="outlet-transfer-item-head">
              <strong>{item.name}</strong>
              {item.machine && <span className={`sales-type-badge is-${item.machine.toLowerCase()}`}>{tr(item.machine)}</span>}
              {item.bottleMl > 0 && <small className="outlet-transfer-ml">{item.bottleMl} ml</small>}
            </span>,
            formatPackBreakdown(item.bottles, item.packSize, tr)],
        })))} />}
      {tab === 'Stock' && stockView === 'history' && <Table headers={['Received at', 'Transfer', 'Product', 'Bottles received']}
        empty={<EmptyState title={tr('No stock received yet')} />}
        rows={stockHistory.map((entry) => ({ id: entry.id, cells: [
          date(entry.date), entry.reference, entry.product, entry.bottles,
        ] }))} />}
      {tab === 'Bills' && <>
        <dl className="outlet-totals">
          <div><dt>{tr('Net sales')}</dt><dd>{money(totals.netSales)}</dd></div>
          <div><dt>{tr('Returned')}</dt><dd>{money(totals.returned)}</dd></div>
          <div><dt>{tr('Collected')}</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>{tr('Outstanding')}</dt><dd>{money(totals.due)}</dd></div>
        </dl>
        <Table className="outlet-bills-table" headers={['Bill', 'Customer', 'Total', 'Collected', 'Outstanding', 'Actions']}
          empty={<EmptyState title={tr('No bills yet')} description={outlet && !products.length ?
            tr('Receive stock and make sure its prices are configured before creating a bill.') : tr('Outlet bills and payments will appear here.')}
            action={outlet && products.length ? tr('Create bill') : undefined} onAction={() => open('bill')} />}
          rows={bills.map((bill) => {
            const hasReturns = (bill.returns?.length ?? 0) > 0;
            const canReturnBill = billReturnable(bill).some((line) => line.remaining > 0);
            const locked = bill.collections.length > 0 || hasReturns;
            return { id: bill.id, cells: [
              <><strong>{bill.number}</strong>{!outlet && <div>{bill.outletName}</div>}<small>{date(bill.date)}</small></>,
              bill.customer,
              <><strong>{money(bill.netTotal ?? bill.total)}</strong>{bill.returnedTotal > 0 && <div><small className="muted">{tr('{amount} returned', { amount: money(bill.returnedTotal) })}</small></div>}</>,
              money(bill.collected),
              <><strong>{money(bill.balance)}</strong>{bill.creditBalance > 0 && <div><small className="muted">{tr('Overpaid')} {money(bill.creditBalance)}</small></div>}</>,
              <div className="outlet-bill-actions">
                <div className="material-icon-actions">
                  <IconActionButton action="view" label={tr('View bill {number}', { number: bill.number })} aria-haspopup="dialog" onClick={() => setInvoice(bill)} />
                  {outlet && <>
                    <IconActionButton action="edit" label={tr('Edit bill {number}', { number: bill.number })} aria-haspopup="dialog"
                      disabled={locked} onClick={() => open('bill-edit', bill)} />
                    <IconActionButton action="delete" label={tr('Delete bill {number}', { number: bill.number })} aria-haspopup="dialog"
                      disabled={locked} onClick={() => open('bill-delete', bill)} />
                  </>}
                </div>
                {outlet && bill.balance > 0 && <button type="button" className="primary" onClick={() => open('collection', bill)}>{tr('Collect payment')}</button>}
                {outlet && canReturnBill && <button type="button" onClick={() => open('return', bill)}>{tr('Return')}</button>}
                {outlet && locked && <small className="muted">{hasReturns ? tr('Return recorded. Bill locked.') : tr('Payment recorded. Bill locked for edits and deletion.')}</small>}
              </div>,
            ] };
          })} />
      </>}
      {tab === 'Returns' && <>
        <dl className="outlet-totals">
          <div><dt>{tr('Returns recorded')}</dt><dd>{count.format(returns.length)}</dd></div>
          <div><dt>{tr('Total returned')}</dt><dd>{money(totals.returned)}</dd></div>
          <div><dt>{tr('Returned to stock')}</dt><dd>{count.format(returnedToStock)} {tr('bottles')}</dd></div>
          <div><dt>{tr('Wastage')}</dt><dd>{count.format(returnedWastage)} {tr('bottles')}</dd></div>
        </dl>
        <Table className="outlet-returns-table" headers={['Return', 'Bill & customer', 'Returned items', 'Reason', 'Return value', 'Paid portion of return', 'Bill payment received', 'Customer refund', ...(outlet ? ['Actions'] : [])]}
          empty={<EmptyState title={tr('No sales returns yet')} description={returnableBills.length ? tr('Record a return against an outlet bill.') : tr('Create an outlet bill before recording a return.')}
            action={outlet && returnableBills.length ? tr('Record return') : undefined} onAction={() => open('return')} />}
          rows={returns.map((ret) => {
            const bill = billsById.get(ret.billId);
            const paidAmount = paidReturnAmounts.get(ret.id);
            return { id: ret.id, cells: [
              <><strong>{ret.number}</strong><small>{date(ret.date)}</small></>,
              <><strong>{ret.billNumber}</strong><div><small>{ret.customer}</small></div></>,
              <ul className="outlet-transfer-lines">{ret.lines.map((line) => <li key={line.lineIndex}>
                <strong>{line.name}</strong> · {line.bottles} {tr(line.bottles === 1 ? 'bottle' : 'bottles')} → {tr(line.destination)}
              </li>)}</ul>,
              ret.reason || '—',
              money(ret.total),
              paidAmount == null ? tr('Unavailable') : paidAmount > 0 ? <>
                <strong>{money(paidAmount)}</strong>
                <small>{paidAmount === ret.total ? tr('Fully paid') : tr('Partially paid')}</small>
              </> : <><strong>{money(0)}</strong><small>{tr('Applied to unpaid balance')}</small></>,
              !bill ? tr('Unavailable') : bill.collected > 0 ? <>
                <strong>{money(bill.collected)}</strong>
                {returnPaymentAccounts(bill, tr).map(([key, { name, amount }]) =>
                  <small key={key}>{name} · {money(amount)}</small>)}
              </> : tr('No payment received'),
              ret.refund ? <>
                <strong>{tr('Refunded')} {money(ret.refund.amount)}</strong>
                <small>{[ret.refund.accountName, ret.refund.mode ? tr(ret.refund.mode) : '', ret.refund.reference].filter(Boolean).join(' · ')}</small>
                <small>{date(ret.refund.date)}</small>
              </> : tr('No refund recorded'),
              ...(outlet ? [ret.refund ? <small>{tr('Refund recorded')}</small> :
                <MaterialActions label={tr('return {number}', { number: ret.number })} disabled={busy}
                  onEdit={() => open('return-edit', ret)} onDelete={() => open('return-delete', ret)} />] : []),
            ] };
          })} />
      </>}
      {tab === 'Collections' && <>
        <dl className="outlet-totals">
          <div><dt>{tr('Total collected')}</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>{tr('Payments')}</dt><dd>{count.format(collections.length)}</dd></div>
          {collectionsByAccount.map(([name, amount]) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}
        </dl>
        <Table className="outlet-collections-table" headers={['Receipt', 'Date', 'Bill', 'Customer', 'Account', 'Mode', 'Reference', 'Amount', ...(outlet ? ['Actions'] : [])]}
          empty={<EmptyState title={tr('No collections recorded yet')} description={tr('Collections appear here when payments are collected against outlet bills.')} />}
          rows={collections.map((entry) => ({ id: entry.id, cells: [
            <strong>{entry.number}</strong>, date(entry.date), entry.billNumber, entry.customer,
            entry.accountName || '—', tr(entry.mode), entry.reference || '—', <strong>{money(entry.amount)}</strong>,
            ...(outlet ? [<div className="outlet-collection-actions">
              <MaterialActions label={tr('collection {number}', { number: entry.number })} disabled={busy}
                onEdit={entry.maxAmount > 0 ? () => open('collection-edit', entry) : undefined}
                onDelete={entry.canDelete ? () => open('collection-delete', entry) : undefined} />
              {entry.maxAmount === 0 && <small>{tr('The bill has no amount available for this payment.')}</small>}
              {!entry.canDelete && <small>{tr('This payment supports a recorded refund.')}</small>}
            </div>] : []),
          ] }))} />
      </>}
    </section>}
    {editor?.type === 'view' && <Dialog title={tr('{name} login details', { name: editor.record.name })}
      className="outlet-dialog" onDismiss={() => setEditor(null)}>
      <div className="dialog-body outlet-fields">
        <label>{tr('Login email')}<input readOnly value={editor.record.email} /></label>
        <label>{tr('Sign-in URL')}<input readOnly value={new URL('/outlet/login', window.location.origin).href} /></label>
        <a href="/outlet/login" target="_blank" rel="noopener noreferrer">{tr('Open outlet sign-in')}</a>
        {(canViewPassword || editor.newPassword) && <div>
          <label>{tr('Password')}
            {(editor.savedPassword || editor.newPassword) &&
              <PasswordInput readOnly value={editor.savedPassword ?? editor.newPassword} />}
          </label>
          {editor.passwordError && <p role="alert">{translateMessage(editor.passwordError)}</p>}
          {editor.savedPassword === null && !editor.newPassword && <p>{tr('Set a password once to view it here on future visits.')}</p>}
          {editor.savedPassword === undefined && !editor.passwordError && !editor.newPassword &&
            <p role="status">{tr('Loading password…')}</p>}
        </div>}
      </div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => setEditor(null)}>{tr('Close')}</button>
        {canEdit && <button type="button" className="primary"
          onClick={() => open('change-password', editor.record)}>{tr('Change password')}</button>}
      </footer>
    </Dialog>}
    {editor && editor.type !== 'view' && <Dialog title={editorTitles[editor.type]}
      className={`outlet-dialog${creatingBill ? ' sales-bill-dialog' :
        editor.type === 'dispatch' ? ' outlet-dispatch-dialog' :
          ['create', 'edit'].includes(editor.type) ? ' outlet-profile-dialog' : ''}`}
      busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={submit}>
        <fieldset className={`dialog-body outlet-fields${creatingBill ? ' sales-bill-body' : editor.type === 'dispatch' ? ' dispatch-dialog-body' : ''}`}
          data-editor={editor.type} disabled={busy}>
          {['create', 'edit'].includes(editor.type) && <>
            <div className="outlet-profile-fields">
              <label>{tr('Outlet name')}<input name="name" required maxLength={100} autoComplete="off"
                defaultValue={editor.record?.name} /></label>
              <label>{tr('Login email')}<input name="email" type="email" required maxLength={254} autoComplete="off"
                defaultValue={editor.record?.email} /></label>
              {editor.type === 'create' && <label>{tr('Password')}
                <PasswordInput name="password" defaultValue={editor.generatedPassword}
                  autoComplete="new-password" minLength={8} maxLength={256} required />
              </label>}
            </div>
            <aside className="outlet-sign-in-info" aria-label={tr('Outlet sign-in details')}>
              <h3>{tr('Outlet sign-in')}</h3>
              {editor.type === 'edit' && <p>{tr('Use the updated email at the next sign-in.')}</p>}
              <div><span>{tr('Sign-in URL')}</span><code>/outlet/login</code></div>
            </aside>
          </>}
          {editor.type === 'change-password' && <>
            <p>{tr('Set a new password for')} <strong>{editor.record.name}</strong>. {tr('Active outlet sessions will end.')}</p>
            <label>{tr('New password')}
              <PasswordInput name="password" label={tr('New password')} autoComplete="new-password" minLength={8} maxLength={256} required />
            </label>
            <label>{tr('Confirm password')}
              <PasswordInput name="confirmPassword" label={tr('Confirm password')} autoComplete="new-password" minLength={8} maxLength={256} required />
            </label>
          </>}
          {editor.type === 'delete' && <p>{tr('Delete')} <strong>{editor.record.name}</strong>? {tr('This ends active sessions and removes the outlet from new dispatches. Stock, transfer and billing history stays available in reports.')}</p>}
          {editor.type === 'dispatch' && <section className="dispatch-card" aria-labelledby="dispatch-details-heading">
            <div className="dispatch-card-head">
              <div className="dispatch-section-title">
                <span className="dispatch-step-badge" aria-hidden="true">1</span>
                <h3 id="dispatch-details-heading">{tr('Destination & driver')}</h3>
              </div>
            </div>
            <div className="dispatch-meta-grid">
              <Dropdown label={tr('Outlet')} placeholder={tr('Select an outlet')} value={dispatchOutletId} disabled={busy}
                options={activeOutlets.map((item) => ({ value: item.id, label: item.name }))}
                onChange={setDispatchOutletId} />
              {driver === '__new__' ? <>
                <div className="contact-name-entry">
                  <label>{tr('Driver name')}
                    <span className="dropdown-control">
                      <input required maxLength={120} autoComplete="off" placeholder={tr('Enter driver name')}
                        value={newDriver.name} onChange={(event) => setNewDriver((current) => ({ ...current, name: event.target.value }))} />
                      <button type="button" className="dropdown-clear" aria-label={tr('Back to saved drivers')}
                        title={tr('Back to saved drivers')} onClick={() => setDriver('')}>&times;</button>
                    </span>
                  </label>
                </div>
                <MobileNumberField value={newDriver.number}
                  onChange={(number) => setNewDriver((current) => ({ ...current, number }))} />
              </> : <Dropdown label={tr('Driver')} value={driver} disabled={busy} onChange={setDriver}
                placeholder={data.drivers.length ? tr('Select a saved driver') : tr('Select or add a driver')}
                options={[...data.drivers.map((item) => ({
                  value: item.id, label: item.name + ' · ' + item.vehicle,
                })), { value: '__new__', label: tr('+ New driver') }]} />}
              <label>{tr('Vehicle number')}<input key={driver} name="vehicle" required maxLength={40} placeholder="GJ-05-XX-0000"
                defaultValue={data.drivers.find((item) => item.id === driver)?.vehicle ?? ''} /></label>
            </div>
          </section>}
          {editor.type === 'bill-edit' && billCustomerFields}
          {editor.type === 'bill-delete' && <p>{tr('Delete bill')} <strong>{editor.record.number}</strong>? {tr('Its bottles will return to outlet stock.')}</p>}
          {['dispatch', 'bill-edit'].includes(editor.type) && <ProductLines lines={lines} setLines={setLines}
            products={editorProducts} prices={outlet ? data.bottlePrices : null} busy={busy} dispatch={editor.type === 'dispatch'} />}
          {creatingBill && <div className="sales-bill-workspace">
            <div className="sales-bill-main">
              <section className="sales-bill-section sales-card-section" aria-labelledby="outlet-bill-customer-heading">
                <div className="sales-section-head">
                  <span className="sales-step-badge" aria-hidden="true">1</span>
                  <h3 id="outlet-bill-customer-heading">{tr('Customer details')}</h3>
                </div>
                <div className="sales-fields outlet-bill-fields">
                  {billCustomerFields}
                </div>
              </section>
              <section className="sales-bill-section sales-card-section" aria-labelledby="outlet-bill-payment-heading">
                <div className="sales-section-head">
                  <span className="sales-step-badge" aria-hidden="true">2</span>
                  <h3 id="outlet-bill-payment-heading">{tr('Payment')}</h3>
                </div>
                <div className="sales-fields outlet-bill-fields">
                  <Dropdown label={tr('Payment')} value={editor.payment} disabled={busy}
                    options={[{ value: 'Paid', label: tr('Pay now') }, { value: 'Credit', label: tr('On credit') }]}
                    onChange={(payment) => setEditor((current) => ({ ...current, payment }))} />
                  {editor.payment === 'Paid' && <PaymentFields accounts={data.accounts} paymentModes={data.paymentModes}
                    editor={editor} setEditor={setEditor} busy={busy} />}
                </div>
              </section>
              <ProductLines lines={lines} setLines={setLines} products={editorProducts}
                prices={data.bottlePrices} busy={busy} createBill billType={billType} onSelectFlavour={handleOutletSelectFlavour} />
            </div>
            <OutletBillSummary lines={lines} products={editorProducts} billType={billType}
              setBillType={setBillType} billDiscount={billDiscount} setBillDiscount={setBillDiscount} busy={busy} />
          </div>}
          {editor.type === 'receipt' && editor.record.lines.map((line) => {
            const entry = received[line.flavourId];
            const shortage = entry.received !== '' && Number(entry.received) < line.bottles;
            const update = (field, value) => setReceived({ ...received, [line.flavourId]: { ...entry, [field]: value } });
            return <fieldset key={line.flavourId} className="outlet-lines">
              <legend>
                {line.name}
                {line.machine ? ` · ${tr(line.machine)}` : ''}
                {line.bottleMl ? ` · ${line.bottleMl} ml` : ''}
                {' · '}
                {formatPackBreakdown(line.bottles, line.packSize, tr)} {tr('sent')}
              </legend>
              <label>{tr('Bottles received')}<input type="number" min="0" max={line.bottles} step="1" required
                value={entry.received} onChange={(event) => update('received', event.target.value)} /></label>
              {shortage && <>
                <Dropdown label={tr('Shortage reason')} placeholder={tr('Select a reason')} value={entry.reason}
                  disabled={busy} onChange={(reason) => update('reason', reason)}
                  options={data.shortageReasons.map((value) => ({ value, label: tr(value) }))} />
                <label>{tr('Shortage details')}<input required={entry.reason === 'Other'} maxLength={300}
                  value={entry.note ?? ''} onChange={(event) => update('note', event.target.value)} /></label>
              </>}
            </fieldset>;
          })}
          {['collection', 'collection-edit'].includes(editor.type) && <>
            <p>{editor.type === 'collection'
              ? tr('Outstanding {amount}', { amount: money(editor.record.balance) })
              : tr('Bill {number} · Max {amount}', { number: editor.record.billNumber, amount: money(editor.record.maxAmount) })}</p>
            <label>{tr('Amount in ₹')}<input name="amount" type="number" min="0.01" step="0.01" required
              max={(editor.type === 'collection' ? editor.record.balance : editor.record.maxAmount) / 100}
              defaultValue={((editor.type === 'collection' ? editor.record.balance : editor.record.amount) / 100).toFixed(2)} /></label>
            <PaymentFields accounts={data.accounts} paymentModes={data.paymentModes}
              editor={editor} setEditor={setEditor} busy={busy} />
          </>}
          {editor.type === 'collection-delete' && <p>
            {tr('Delete collection receipt')} <strong>{editor.record.number}</strong> ({money(editor.record.amount)})?{' '}
            {tr('This will update the outstanding balance on bill')} <strong>{editor.record.billNumber}</strong>.
          </p>}
          {editor.type === 'return-delete' && <p>
            {tr('Delete sales return')} <strong>{editor.record.number}</strong> {tr('for bill')} <strong>{editor.record.billNumber}</strong>?{' '}
            {tr('This will reverse the return’s stock and bill adjustments.')}
          </p>}
          {['return', 'return-edit'].includes(editor.type) && <>
            {editor.type === 'return-edit' ? <p>{tr('Bill')} <strong>{editor.record.billNumber}</strong> · {editor.record.customer}</p> :
              <Dropdown label={tr('Bill')} placeholder={tr('Select a bill')} value={returnBillId} disabled={busy}
              options={returnableBills.map((bill) => ({ value: bill.id, label: `${bill.number} · ${bill.customer}` }))}
              onChange={(id) => selectReturnBill(billsById.get(id))} />}
            {returnBill && <ReturnPaymentSummary bill={returnBill} />}
            {returnItems.map((item) => <div key={item.lineIndex} className="outlet-return-line">
              <div>
                <strong>{item.name}</strong>
                <small className="muted">{tr('{remaining} of {billed} bottles returnable', { remaining: item.remaining, billed: item.billed })}</small>
              </div>
              <label>{tr('Return bottles')}
                <input type="number" min="0" max={item.remaining} step="1" disabled={busy || item.remaining === 0}
                  value={item.bottles} onChange={(event) => setReturnItems((current) => current.map((row) =>
                    row.lineIndex === item.lineIndex ? { ...row, bottles: event.target.value } : row))} />
              </label>
              <Dropdown label={tr('Destination')} value={item.destination} disabled={busy || item.remaining === 0}
                options={(data.returnDestinations ?? ['Stock', 'Wastage']).map((value) => ({ value, label: tr(value) }))}
                onChange={(destination) => setReturnItems((current) => current.map((row) =>
                  row.lineIndex === item.lineIndex ? { ...row, destination } : row))} />
            </div>)}
            {returnBill && <section className="sales-bill-section outlet-return-payment" aria-labelledby="outlet-refund-heading">
              <h3 id="outlet-refund-heading">{tr('Customer refund')}</h3>
              <Dropdown label={tr('Refund given?')} value={editor.refund ? 'Yes' : 'No'} disabled={busy}
                options={[{ value: 'No', label: tr('No refund given') }, {
                  value: 'Yes', label: tr('Yes, refund given'), disabled: !data.returnRefundsSupported || !data.accounts.length || maxRefund === 0,
                }]}
                onChange={(value) => setEditor((current) => ({ ...current, refund: value === 'Yes'
                  ? { accountId: data.accounts.length === 1 ? data.accounts[0].id : '', mode: '', amount: null, reference: '' }
                  : null }))} />
              {!data.returnRefundsSupported ? <p className="muted">{tr('Reload after updating the backend to record refunds.')}</p>
                : !data.accounts.length ? <p className="muted">{tr('Set up an active Cash or Bank account to record refunds.')}</p>
                  : <p className="muted">{tr('Available to refund for these items {amount}', { amount: money(maxRefund) })}</p>}
              {editor.refund && <>
                <div className="sales-fields outlet-refund-fields">
                  <label>{tr('Refund amount (₹)')}<input type="number" min="0.01" max={maxRefund / 100} step="0.01" required
                    value={editor.refund.amount ?? (maxRefund / 100).toFixed(2)}
                    onChange={(event) => {
                      const amount = event.target.value;
                      setEditor((current) => ({ ...current, refund: { ...current.refund, amount } }));
                    }} /></label>
                  <Dropdown label={tr('Refund from account')} value={editor.refund.accountId} disabled={busy}
                    options={data.accounts.map(({ id, name }) => ({ value: id, label: name }))}
                    onChange={(accountId) => setEditor((current) => ({ ...current, refund: { ...current.refund, accountId } }))} />
                  <Dropdown label={tr('Refund payment mode')} value={editor.refund.mode} disabled={busy}
                    options={data.paymentModes.map((value) => ({ value, label: tr(value) }))}
                    onChange={(mode) => setEditor((current) => ({ ...current, refund: { ...current.refund, mode } }))} />
                </div>
                <label>{tr('Refund reference (optional)')}<input maxLength={100} value={editor.refund.reference}
                  onChange={(event) => {
                    const reference = event.target.value;
                    setEditor((current) => ({ ...current, refund: { ...current.refund, reference } }));
                  }} /></label>
                <p className="muted">{tr('Select Yes after giving the refund to the customer.')}</p>
              </>}
            </section>}
            <label>{tr('Return reason (optional)')}
              <input maxLength={200} value={returnReason} placeholder={tr('e.g. Seal damage, customer return')}
                onChange={(event) => setReturnReason(event.target.value)} />
            </label>
          </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          {creatingBill && (() => {
            const totalBottles = lines.reduce((sum, line) => {
              const prod = editorProducts.find((item) => item.flavourId === line.flavourId);
              if (!prod) return sum;
              const pack = Number(prod.packSize) || 1;
              const b = outletQty(line.boxes), l = outletQty(line.loose);
              return sum + (b > 0 ? b * pack : 0) + (l > 0 ? l : 0);
            }, 0);
            return <span className="dispatch-footer-meta">
              {lines.length} {tr(lines.length === 1 ? 'item' : 'items')} · {count.format(totalBottles)} {tr(totalBottles === 1 ? 'bottle' : 'bottles')}
            </span>;
          })()}
          {editor.type === 'dispatch' && (() => {
            const totalBottles = lines.reduce((sum, line) => {
              const prod = editorProducts.find((item) => item.flavourId === line.flavourId);
              const mult = bottleMultiplier(line.unit, prod);
              const qty = Number(line.quantity) || 0;
              return sum + (prod && mult && qty > 0 ? qty * mult : 0);
            }, 0);
            return <span className="dispatch-footer-meta">
              {lines.length} {tr(lines.length === 1 ? 'product' : 'products')} · {count.format(totalBottles)} {tr(totalBottles === 1 ? 'bottle' : 'bottles')}
            </span>;
          })()}
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          {['delete', 'bill-delete', 'collection-delete', 'return-delete'].includes(editor.type) ? <IconActionButton action="delete" type="submit" label={editorTitles[editor.type]} disabled={busy} aria-busy={busy} /> : <button type="submit" className="primary"
            disabled={busy || ((['collection', 'collection-edit'].includes(editor.type) || (editor.type === 'bill' && editor.payment === 'Paid')) && !data.accounts.length)}>
            {busy ? tr('Saving…') : ['edit', 'bill-edit', 'collection-edit', 'return-edit'].includes(editor.type) ? tr('Save changes') : editorTitles[editor.type]}
          </button>}
        </footer>
      </form>
    </Dialog>}
    {credentials && <Dialog title={tr('Outlet login created')}
      className="outlet-dialog" onDismiss={() => setCredentials(null)}>
      <div className="dialog-body outlet-fields">
        <p>{tr('Open')} <code>/outlet/login</code> {tr('to sign in.')}</p>
        <label>{tr('Email')}<input readOnly value={credentials.email} /></label>
        <label>{tr('Password')}<PasswordInput readOnly value={credentials.password} /></label>
      </div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => setCredentials(null)}>{tr('Done')}</button></footer>
    </Dialog>}
    {invoice && <Dialog title={invoice.number} className="outlet-dialog sales-invoice-dialog"
      onDismiss={() => { setInvoice(null); setInvoiceShareFile(null); setInvoiceError(''); }}>
      <div className="dialog-body"><article className="sales-invoice outlet-invoice">
        <header>
          <div className="sales-invoice-brand"><img src={logoSource} alt="" /><strong>{companyName}</strong></div>
          <div><h2>{(invoice.billType ? tr(outletBillTypes[invoice.billType]) : '') || branding?.invoiceTitle || tr('Sales invoice')} {invoice.number}</h2><span>{date(invoice.date)}</span></div>
        </header>
        {(branding?.address || branding?.gst) && <div className="sales-invoice-meta">
          <div>{branding.address}</div>{branding.gst && <div>{tr('Seller GSTIN')} {branding.gst}</div>}
        </div>}
        <div className="sales-invoice-meta">
          <div><strong>{invoice.customer}</strong>
            {invoice.customerAddress && <div>{invoice.customerAddress}</div>}
            {invoice.customerNumber && <div>{invoice.customerNumber}</div>}
            {invoice.customerGst && <div>GSTIN {invoice.customerGst}</div>}</div>
          <div><strong>{invoice.outletName}</strong></div>
        </div>
        <Table headers={['Product', ...(invoice.billType !== 'No GST' ? ['HSN'] : []), 'Quantity', 'Rate', ...(invoice.billType !== 'No GST' ? ['GST'] : []), 'Total']}
          rows={invoice.lines.map((line, index) => ({ id: `${line.flavourId}-${index}`, cells: [
            <>{line.name}{(line.machine || line.bottleMl > 0) && <small className="flavour-row-meta">
              {[line.machine ? tr(line.machine) : '', line.bottleMl ? `${line.bottleMl} ml` : ''].filter(Boolean).join(' · ')}
            </small>}</>,
            ...(invoice.billType !== 'No GST' ? [line.hsn || '—'] : []),
            line.unit === 'Box' && line.quantity
              ? <>{line.quantity} {tr('Box')}<small className="flavour-row-meta">{line.bottles} {tr('bottles')}</small></>
              : `${line.quantity ?? line.bottles} ${tr(line.unit ?? 'Bottle')}`,
            money(line.rate ?? line.price ?? Math.round((line.total ?? 0) / Math.max(1, line.bottles))),
            ...(invoice.billType !== 'No GST' ? [`${Number(((line.gstRate ?? 0) / 100).toFixed(2))}% · ${money(line.gst)}`] : []),
            money(line.total),
          ] }))} />
        <dl className="outlet-totals">
          {invoice.billDiscount > 0 && <div><dt>{tr('Bill discount')}</dt><dd>{money(invoice.billDiscount)}</dd></div>}
          {invoice.billType !== 'No GST' && <>
            <div><dt>{tr('Before GST')}</dt><dd>{money(invoiceTaxable)}</dd></div>
            <div><dt>{tr('GST')}</dt><dd>{money(invoiceGst)}</dd></div>
          </>}
          <div><dt>{tr('Original total')}</dt><dd>{money(invoice.total)}</dd></div>
          {invoice.returnedTotal > 0 && <div><dt>{tr('Returned')}</dt><dd>{money(invoice.returnedTotal)}</dd></div>}
          {invoice.returnedTotal > 0 && <div><dt>{tr('Net total')}</dt><dd>{money(invoice.netTotal ?? invoice.total)}</dd></div>}
          <div><dt>{tr('Collected')}</dt><dd>{money(invoice.collected)}</dd></div>
          {invoice.refundedTotal > 0 && <div><dt>{tr('Refunded')}</dt><dd>{money(invoice.refundedTotal)}</dd></div>}
          <div><dt>{tr('Outstanding')}</dt><dd>{money(invoice.balance)}</dd></div>
        </dl>
        {branding?.invoiceFooter && <p className="muted sales-invoice-footer">{branding.invoiceFooter}</p>}
        {invoice.collections.length > 0 && <Table headers={['Collection', 'Date', 'Account', 'Mode', 'Reference', 'Amount']}
          rows={invoice.collections.map((item) => ({ id: item.id, cells: [
            item.number, date(item.date), item.accountName || '—', tr(item.mode), item.reference || '—', money(item.amount),
          ] }))} />}
        {(invoice.returns?.length ?? 0) > 0 && <Table headers={['Return', 'Date', 'Items', 'Reason', 'Amount', 'Refund']}
          rows={invoice.returns.map((item) => ({ id: item.id, cells: [
            item.number, date(item.date), item.lines.map((l) => `${l.name} (${l.bottles} → ${tr(l.destination)})`).join(', '),
            item.reason || '—', money(item.total),
            item.refund ? `${money(item.refund.amount)} · ${item.refund.accountName}` : '—',
          ] }))} />}
        {invoiceError && <p className="error" role="alert">{invoiceError}</p>}
      </article></div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => window.print()}>{tr('Print bill')}</button>
        <button type="button" onClick={downloadOutletPdf}>{tr('Download PDF')}</button>
        {invoiceShareFile && navigator.canShare?.({ files: [invoiceShareFile] }) && <button type="button" onClick={shareOutletPdf}>{tr('Share PDF')}</button>}
        <a className="sales-share" href={'https://wa.me/?text=' + encodeURIComponent(outletWhatsappText)}
          target="_blank" rel="noreferrer">{tr('WhatsApp summary')}</a>
      </footer>
    </Dialog>}
  </div>;
}
