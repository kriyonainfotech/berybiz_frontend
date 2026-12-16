import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import PasswordInput, { generatePassword } from './PasswordInput.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import PageHeader from './PageHeader.jsx';
import './SalesBilling.css';
import './Outlets.css';

const businessTimeZone = 'Asia/Kolkata';
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: businessTimeZone });
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: businessTimeZone });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const date = (value) => dateFormat.format(new Date(value));
const newLine = () => ({ key: crypto.randomUUID(), flavourId: '', unit: 'Bottle', quantity: '' });
const bottleMultiplier = (unit, product) => unit === 'Box' ? product?.packSize : 1;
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
  if (!rows.length) return empty;
  return <div className="material-table-wrap">
    <table className={`material-table ${className}`} role="table">
      <thead role="rowgroup"><tr role="row">{headers.map((label) =>
        <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
      <tbody role="rowgroup">{rows.map(({ id, cells }) => <tr key={id} role="row">{cells.map((cell, index) =>
        <td key={headers[index]} role="cell" data-label={headers[index]}>{cell}</td>)}</tr>)}</tbody>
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
      date(transfer.date), 'Dispatch', 'Factory to ' + transfer.outletName, line.bottles, transfer.number,
    ] });
    const received = transfer.receipt?.lines.find((item) => item.flavourId === productId);
    if (received) {
      rows.push({ id: transfer.id + ':receipt', time: transfer.receipt.date, cells: [
        date(transfer.receipt.date), 'Receipt', transfer.outletName, received.received,
        <>{transfer.number}{received.shortage > 0 && <div className="outlet-shortage">
          {received.shortage} short ({received.reason}){received.note && ' ? ' + received.note}
        </div>}</>,
      ] });
    }
  }

  for (const bill of bills) {
    const line = bill.lines.find((item) => item.flavourId === productId);
    if (!line) continue;
    rows.push({ id: bill.id, time: bill.date, cells: [
      date(bill.date), 'Sale', bill.outletName + ' to ' + bill.customer, line.bottles,
      <button type="button" onClick={() => onViewBill(bill)}>{bill.number}</button>,
    ] });
    for (const ret of bill.returns ?? []) {
      const retLine = ret.lines.find((item) => item.flavourId === productId);
      if (!retLine) continue;
      rows.push({ id: ret.id, time: ret.date, cells: [
        date(ret.date), 'Outlet return', bill.customer + ' to ' + retLine.destination, retLine.bottles,
        ret.number + ' (' + bill.number + ')',
      ] });
    }
  }

  const outletStock = stock.flatMap((record) => record.items.filter((item) => item.flavourId === productId)
    .map((item) => ({ ...item, id: record.outletId, location: outletNames.get(record.outletId) ?? record.outletId })));
  const orderedRows = rows.sort((first, second) => Date.parse(first.time) - Date.parse(second.time));

  return <div className="product-tracking">
    <div className="product-tracking-controls">
      <Dropdown label="Product" placeholder="No products available" value={productId} options={options}
        disabled={!options.length} onChange={setSelectedProductId} />
    </div>
    {productId && <div className="product-tracking-layout">
      <aside className="product-tracking-stock">
        <h3>Current stock</h3>
        <dl>
          <div><dt>Factory</dt><dd>{count.format(factory?.bottles ?? 0)} <small>bottles</small></dd></div>
          {outletStock.map((item) => <div key={item.id}>
            <dt>{item.location}</dt><dd>{count.format(item.bottles)} <small>bottles</small></dd>
          </div>)}
        </dl>
      </aside>
      <section className="product-tracking-history">
        <h3>Movement history</h3>
        {orderedRows.length ? <ol className="product-tracking-timeline">
          {orderedRows.map(({ id, time, cells: [when, movement, location, bottles, reference] }) => (
            <li key={id} data-movement={movement}>
              <div className="product-tracking-event">
                <div><strong>{movement}</strong><p>{location}</p></div>
                <strong>{count.format(bottles)} <small>bottles</small></strong>
              </div>
              <div className="product-tracking-reference"><time dateTime={time}>{when}</time><div>{reference}</div></div>
            </li>
          ))}
        </ol> : <p>No movements for this product.</p>}
      </section>
    </div>}
  </div>;
}

function ProductLines({ lines, setLines, products, prices, busy, dispatch, createBill }) {
  function update(key, changes) {
    setLines(lines.map((line) => line.key === key ? { ...line, ...changes } : line));
  }
  const addProduct = <button type="button" disabled={busy || lines.length >= Math.min(50, products.length)}
    onClick={() => setLines([...lines, newLine()])}>{createBill ? '+ Add item' : 'Add product'}</button>;
  const rows = lines.map((line, index) => {
    const product = products.find((item) => item.flavourId === line.flavourId);
    const isBox = line.unit === 'Box';
    const packSize = product?.packSize;
    const price = product?.pricing?.[isBox ? 'boxPrice' : 'bottlePrice'];
    const multiplier = bottleMultiplier(line.unit, product);
    const maxQuantity = multiplier ? Math.floor(Math.min(100000, product?.bottles ?? 100000) / multiplier) : 0;
    const rowClass = createBill ? 'sales-line outlet-bill-line' : dispatch ? 'outlet-line outlet-dispatch-line' : 'outlet-line';
    return <div className={rowClass} key={line.key}>
      <Dropdown label={createBill ? 'Product' : 'Product ' + (index + 1)} placeholder="Select a product" value={line.flavourId}
        disabled={busy} onChange={(flavourId) => update(line.key, { flavourId, unit: 'Bottle' })}
        options={products.filter((item) => item.flavourId === line.flavourId ||
          !lines.some((row) => row.flavourId === item.flavourId)).map((item) => ({
          value: item.flavourId,
          label: createBill ? item.name : `${item.name} · ${item.bottles} bottles available${prices ? ' · ' + money(prices[item.flavourId]) + ' per bottle' : ''}`,
        }))} />
      {dispatch && <Dropdown label="Unit" value={line.unit} disabled={busy}
        options={[{ value: 'Bottle', label: 'Bottle' }, {
          value: 'Box', label: 'Box', disabled: !product?.packSize || product.bottles < product.packSize,
        }]}
        onChange={(unit) => update(line.key, { unit, quantity: '' })} />}
      <label>{dispatch ? 'Quantity' : 'Bottles'}
        <input type="number" min="1" max={maxQuantity} step="1" required
          value={line.quantity} onChange={(event) => update(line.key, { quantity: event.target.value })} />
      </label>
      {lines.length > 1 && <IconActionButton action="delete" label={'Remove product ' + (index + 1)} disabled={busy} onClick={() => setLines(lines.filter((row) => row.key !== line.key))} />}
      {createBill && product && <small className="muted">
        <strong>{count.format(product.bottles)}</strong> {product.bottles === 1 ? 'bottle' : 'bottles'} available
        {' · '}{money(prices[product.flavourId])} per bottle
      </small>}
      {createBill && product && Number(line.quantity) > maxQuantity && <p className="error sales-line-stock" role="alert">
        Maximum quantity is {count.format(maxQuantity)} {maxQuantity === 1 ? 'bottle' : 'bottles'}.
      </p>}
      {dispatch && product && <small className="outlet-box-details">
        <strong>{isBox && packSize ? Math.floor(product.bottles / packSize) + ' full boxes' : product.bottles + ' bottles'} available</strong>
        {isBox && packSize && ' · ' + (product.bottles % packSize) + ' loose bottles'}
        {Number.isFinite(price) && ' · ' + money(price) + ' per ' + line.unit.toLowerCase()}
        {isBox && packSize && ' · ' + packSize + ' bottles per box'}
        {product.pricing?.taxMode && ' · ' + product.pricing.taxMode}
        {!packSize && ' · Box pack size unavailable'}
      </small>}
    </div>;
  });
  return createBill
    ? <section className="sales-bill-section" aria-labelledby="outlet-bill-items-heading">
      <div className="sales-line-heading"><h3 id="outlet-bill-items-heading">Bill items</h3>{addProduct}</div>
      {rows}
    </section>
    : <fieldset className="outlet-lines"><legend>Products</legend>{rows}{addProduct}</fieldset>;
}

function OutletBillSummary({ lines, products, prices, taxes }) {
  const items = lines.map(({ flavourId, quantity }) => ({
    flavourId,
    product: products.find((item) => item.flavourId === flavourId),
    quantity: Number(quantity),
  }));
  const ready = items.length > 0 && items.every(({ product, quantity }) =>
    product && Number.isInteger(quantity) && quantity >= 1 && quantity <= Math.min(product.bottles, 100000));
  const hasTaxDetails = ready && items.every(({ flavourId }) => taxes?.[flavourId]);
  let bottles = 0;
  let taxable = 0;
  let gst = 0;
  for (const { flavourId, quantity } of items) {
    bottles += quantity;
    if (!hasTaxDetails) continue;
    const { gstRate, taxMode } = taxes[flavourId];
    const gross = prices[flavourId] * quantity;
    const includesGst = taxMode === 'GST included';
    const base = includesGst ? Math.round(gross * 10000 / (10000 + gstRate)) : gross;
    taxable += base;
    gst += includesGst ? gross - base : Math.round(base * gstRate / 10000);
  }
  return <aside className="sales-bill-section sales-bill-summary" aria-labelledby="outlet-bill-summary-heading">
    <h3 id="outlet-bill-summary-heading">Bill summary</h3>
    {ready ? <dl className="sales-totals" aria-live="polite">
      <div><dt>Bottles</dt><dd>{count.format(bottles)}</dd></div>
      {hasTaxDetails && <>
        <div><dt>Before GST</dt><dd>{money(taxable)}</dd></div>
        <div><dt>GST</dt><dd>{money(gst)}</dd></div>
        <div><dt>Estimated total</dt><dd>{money(taxable + gst)}</dd></div>
      </>}
    </dl> : <p className="muted">Select products and enter their quantities to see the total.</p>}
  </aside>;
}

function PaymentFields({ accounts, paymentModes, editor, setEditor, busy }) {
  return <>
    {!accounts.length && <p className="error" role="alert">Ask your admin to set up a collection account in Accounts.</p>}
    <Dropdown label="Collection account" placeholder="Select an account" value={editor.accountId}
      disabled={busy || !accounts.length} onChange={(accountId) => setEditor((current) => ({ ...current, accountId }))}
      options={accounts.map(({ id, name }) => ({ value: id, label: name }))} />
    <Dropdown label="Payment mode" placeholder="Select a mode" value={editor.mode}
      disabled={busy} onChange={(mode) => setEditor((current) => ({ ...current, mode }))}
      options={paymentModes.map((value) => ({ value, label: value }))} />
    <label>Payment reference (optional)<input name="reference" maxLength={100} value={editor.reference}
      onChange={(event) => {
        const reference = event.target.value;
        setEditor((current) => ({ ...current, reference }));
      }} /></label>
  </>;
}

function returnPaymentAccounts(bill) {
  const paymentByAccount = new Map();
  for (const { accountId, accountName, amount } of bill?.collections ?? []) {
    const name = accountName || 'Account unavailable';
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
  return <section className="sales-bill-section outlet-return-payment" aria-labelledby="outlet-return-payment-heading">
    <h3 id="outlet-return-payment-heading">Original bill payment</h3>
    {bill.collected > 0 ? <dl className="sales-totals">
      {returnPaymentAccounts(bill).map(([key, { name, amount }]) =>
        <div key={key}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}
      <div><dt>Total received</dt><dd>{money(bill.collected)}</dd></div>
    </dl> : <p className="muted">No payment received for this bill.</p>}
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
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const endpoint = outlet ? 'outlets/panel' : 'outlets';
  const viewedOutletId = editor?.type === 'view' && canViewPassword ? editor.record.id : null;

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
      setError('Could not refresh outlet records. ' + failure.message);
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
    }
    if (type === 'bill-edit') {
      const existing = record?.customer ?? '';
      setCustomerName(existing);
      setCustomerChoice(savedCustomers.includes(existing) ? existing : '__new__');
    }
    setLines(type === 'bill-edit' ? record.lines.map(({ flavourId, bottles }) =>
      ({ ...newLine(), flavourId, quantity: String(bottles) })) :
      type === 'dispatch' || type === 'bill' ? [newLine()] : []);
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
        setFormError('The passwords do not match.');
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
        setFormError('Select an outlet.');
        return;
      }
      if (!driver) {
        setFormError('Select or add a driver.');
        return;
      }
      body.outletId = dispatchOutletId;
      body.driverId = driver;
      if (driver === '__new__') {
        const number = newDriver.number.replace(/[\s().-]/g, '');
        if (!newDriver.name.trim() || !/^(?:0|\+91)?[6-9]\d{9}$/.test(number)) {
          setFormError('Enter a driver name and valid 10-digit Indian mobile number.');
          return;
        }
        body.newDriver = { id: newDriver.id, name: newDriver.name.trim(), number };
      }
    }
    if (type === 'bill' || type === 'bill-edit') {
      const name = customerName.trim();
      if (!name) {
        setFormError('Select or enter a customer name.');
        return;
      }
      body.customer = name;
    }
    if (type === 'dispatch' || type === 'bill' || type === 'bill-edit') {
      if (lines.some((line) => !editorProducts.some((item) => item.flavourId === line.flavourId))) {
        setFormError('Select a product for each line.');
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
        setFormError('Select a reason for every shortage.');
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
        setFormError('Select a collection account and payment mode.');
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
        setFormError('Select a bill to return.');
        return;
      }
      const chosen = returnItems.filter((item) => item.bottles !== '' && Number(item.bottles) > 0).map((item) => ({
        lineIndex: item.lineIndex, bottles: Number(item.bottles), destination: item.destination,
      }));
      if (!chosen.length) {
        setFormError('Enter return quantity for at least one item.');
        return;
      }
      body.billId = returnBillId;
      body.reason = returnReason;
      body.lines = chosen;
      if (editor.refund) {
        const { accountId, mode, amount, reference } = editor.refund;
        const value = amount == null ? maxRefund : Math.round(Number(amount) * 100);
        if (!data.returnRefundsSupported || !accountId || !mode || value <= 0 || value > maxRefund) {
          setFormError('Enter a valid refund amount, account and payment mode.');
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
      } else setNotice({ edit: 'Outlet updated.', delete: 'Outlet deleted.', dispatch: 'Stock dispatched.', receipt: 'Stock receipt saved.',
        bill: 'Bill created.', collection: 'Collection recorded.', 'collection-edit': 'Collection updated.',
        'collection-delete': 'Collection deleted.', return: result?.refund ? 'Sales return and refund recorded.' : 'Sales return recorded.',
        'return-edit': result?.refund ? 'Sales return updated and refund recorded.' : 'Sales return updated.', 'return-delete': 'Sales return deleted.',
        'bill-edit': 'Bill updated.', 'bill-delete': 'Bill deleted. Bottles returned to outlet stock.' }[type]);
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
  const products = stockItems.filter((item) => item.bottles > 0 && (!outlet || data.bottlePrices[item.flavourId] > 0));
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
    const key = entry.accountName || 'Unassigned';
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
  const transferEmptyTitle = selected ? 'No transfers for this outlet' : 'No transfers yet';
  const transferEmptyDescription = outlet ? 'Stock sent by the factory will appear here.' :
    needsOutlet ? 'Create an outlet to start sending stock from the factory.' :
      canDispatch ? 'Dispatch finished stock to create a transfer.' :
        canCreate ? 'Finished stock must be available at the factory before dispatch.' : 'Factory dispatches will appear here.';
  const editorTitles = { create: 'Create outlet', edit: 'Edit outlet', 'change-password': 'Change password', delete: 'Delete outlet',
    'bill-edit': 'Edit bill', 'bill-delete': 'Delete bill',
    dispatch: 'Dispatch stock', receipt: 'Receive ' + editor?.record?.number,
    bill: 'Create outlet bill', return: 'Record sales return', collection: 'Collect payment for ' + editor?.record?.number,
    'return-edit': 'Edit sales return', 'return-delete': 'Delete sales return',
    'collection-edit': 'Edit collection ' + editor?.record?.number, 'collection-delete': 'Delete collection?' };
  const creatingBill = editor?.type === 'bill';
  const billCustomerFields = (creatingBill || editor?.type === 'bill-edit') && <>
    {customerChoice === '__new__' ? <div className="contact-name-entry">
      <label>Customer name
        <span className="dropdown-control">
          <input required maxLength={120} autoComplete="off" placeholder="Enter customer name"
            value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
          <button type="button" className="dropdown-clear" aria-label="Back to saved customers"
            title="Back to saved customers" onClick={() => { setCustomerChoice(''); setCustomerName(''); }}>&times;</button>
        </span>
      </label>
    </div> : <Dropdown label="Customer name" value={customerChoice} disabled={busy}
      placeholder={savedCustomers.length ? 'Select customer' : 'Select or add customer'}
      onClear={customerChoice ? () => { setCustomerChoice(''); setCustomerName(''); } : undefined}
      options={[
        ...savedCustomers.map((name) => ({
          value: name, label: name, onRemove: () => hideCustomer(name),
        })),
        { value: '__new__', label: '+ New customer' },
      ]}
      onChange={(value) => {
        setCustomerChoice(value);
        setCustomerName(value === '__new__' ? '' : value);
      }} />}
    {hiddenCustomers.length > 0 && <button type="button" className="contact-picker-hide" disabled={busy}
      onClick={() => updateHiddenCustomers([])}>Restore removed customers</button>}
  </>;

  return <div className="outlet-module outlet-operations">
    <PageHeader title={outlet ? outlet.name : 'Outlet Management'}>
      {(canCreate || outlet) && <div className="actions">
        {canCreate && <button type="button" className={needsOutlet ? 'primary' : undefined} onClick={() => open('create')}>Create outlet</button>}
        {canCreate && <button type="button" className={needsOutlet ? undefined : 'primary'} disabled={!canDispatch}
          onClick={() => open('dispatch')}>Dispatch stock</button>}
        {outlet && <button type="button" className="primary outlet-action outlet-bill-action" disabled={!products.length} onClick={() => open('bill')}>Create bill</button>}
        {outlet && tab === 'Returns' && <button type="button" className="outlet-action" disabled={!returnableBills.length} onClick={() => open('return')}>Record return</button>}
      </div>}
    </PageHeader>
    {error && <div className="outlet-feedback"><p className="error" role="alert">{error}</p>
      {!data && <button type="button" onClick={refresh} disabled={refreshing}>Retry</button>}</div>}
    {notice && <p className="outlet-feedback outlet-success" role="status">{notice}</p>}
    {!data && !error && <p className="outlet-feedback" role="status">Loading outlet records…</p>}
    {data && <dl className="outlet-overview">
      {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    {data && !outlet && <nav className="team-views" aria-label="Outlet views">
      {['Transfers', 'Outlets', 'Product tracking'].map((item) => <button key={item} type="button" aria-pressed={tab === item}
        onClick={() => setTab(item)}>{item}</button>)}
    </nav>}
    {data && <section className="outlet-workspace" aria-labelledby="outlet-view-title">
      <div className="outlet-toolbar">
        <h2 id="outlet-view-title">{tab === 'Stock' && stockView === 'history' ? 'Stock history' : viewTitles[tab]}</h2>
        <div className="outlet-filters">
          {!outlet && tab !== 'Outlets' && data.outlets.length > 0 &&
            <Dropdown ariaLabel="Filter by outlet" value={selected} onChange={setSelected}
              options={[{ value: '', label: 'All outlets' }, ...data.outlets.map((item) => ({
                value: item.id, label: item.name + (item.deletedAt ? ' (deleted)' : ''),
              }))]} />}
          <button type="button" className="outlet-action outlet-refresh-action" onClick={refresh} disabled={refreshing || busy}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
        </div>
      </div>
      {tab === 'Stock' && <nav className="team-views outlet-stock-views" aria-label="Stock views">
        <button type="button" aria-pressed={stockView === 'inventory'} onClick={() => setStockView('inventory')}>Inventory</button>
        <button type="button" aria-pressed={stockView === 'history'} onClick={() => setStockView('history')}>Stock history</button>
      </nav>}
      {tab === 'Dashboard' && <div className="outlet-dashboard">
        <dl className="outlet-totals">
          <div><dt>Today&apos;s net sales</dt><dd>{money(todaySales)}</dd></div>
          <div><dt>Today&apos;s collections</dt><dd>{money(todayCollected)}</dd></div>
          <div><dt>Overall net sales</dt><dd>{money(totals.netSales)}</dd></div>
          <div><dt>Total returns</dt><dd>{money(totals.returned)}</dd></div>
        </dl>
        <div className="outlet-quick-actions">
          <button type="button" disabled={!returnableBills.length} onClick={() => open('return')}>Record return</button>
          <button type="button" onClick={() => onNavigate('outlet.panel')}>Transfers ({inTransit} in transit)</button>
          <button type="button" onClick={() => onNavigate('outlet.stock')}>Stock ({count.format(bottleCount)} bottles)</button>
          <button type="button" onClick={() => onNavigate('outlet.collections')}>Collections ({money(totals.collected)})</button>
        </div>
        <div className="outlet-dashboard-grid">
          <section className="outlet-dashboard-card">
            <h3>Incoming transfers</h3>
            {pendingTransfers.length ? <ul>
              {pendingTransfers.slice(0, 5).map((transfer) => <li key={transfer.id}>
                <div><strong>{transfer.number}</strong><small>{transfer.lines.map((l) => `${l.name} (${l.bottles})`).join(', ')}</small></div>
                <button type="button" className="primary" onClick={() => open('receipt', transfer)}>Receive</button>
              </li>)}
            </ul> : <p className="muted">No incoming transfers waiting for receipt.</p>}
          </section>
          <section className="outlet-dashboard-card">
            <h3>Pending collections</h3>
            {pendingBills.length ? <ul>
              {pendingBills.slice(0, 5).map((bill) => <li key={bill.id}>
                <div><strong>{bill.number} · {bill.customer}</strong><small>Due {money(bill.balance)}</small></div>
                <button type="button" className="primary" onClick={() => open('collection', bill)}>Collect</button>
              </li>)}
            </ul> : <p className="muted">All customer bills are collected.</p>}
          </section>
          <section className="outlet-dashboard-card">
            <h3>Available stock</h3>
            {availableStock.length ? <ul>
              {availableStock.map((item) => <li key={item.flavourId}>
                <strong>{item.name}</strong><span>{count.format(item.bottles)} bottles</span>
              </li>)}
            </ul> : <p className="muted">No stock in this outlet yet.</p>}
          </section>
        </div>
      </div>}
      {tab === 'Outlets' && (activeOutlets.length ? <ul className="outlet-directory" aria-label="Active outlets">
        {activeOutlets.map((item) => <li key={item.id} className="outlet-directory-card">
          <div className="outlet-directory-identity">
            <span className="outlet-initial" aria-hidden="true">{Array.from(item.name)[0]?.toUpperCase()}</span>
            <h3>{item.name}</h3>
          </div>
          <dl className="outlet-directory-email"><dt>Login email</dt><dd>{item.email}</dd></dl>
          <div className="outlet-directory-actions">
            <MaterialActions label={item.name} viewTitle="View login details" resetTitle="Change password"
              onView={() => open('view', item)}
              onReset={canEdit ? () => open('change-password', item) : undefined}
              onEdit={canEdit ? () => open('edit', item) : undefined}
              onDelete={canDelete ? () => open('delete', item) : undefined} />
          </div>
        </li>)}
      </ul> : <EmptyState title="No outlets yet" description="Create an outlet to set up its login and start sending stock."
        action={canCreate ? 'Create outlet' : undefined} onAction={() => open('create')} />)}
      {tab === 'Product tracking' && <ProductTracking data={data} stock={stock}
        transfers={transfers} bills={bills} selectedOutlet={selected} onViewBill={setInvoice} />}
      {tab === 'Transfers' && <Table className="outlet-transfers-table" headers={['Transfer', 'Driver & vehicle', 'Products', 'Status']}
        empty={<EmptyState title={transferEmptyTitle} description={transferEmptyDescription}
          action={needsOutlet ? 'Create outlet' : canCreate && canDispatch ? 'Dispatch stock' : undefined}
          onAction={() => open(needsOutlet ? 'create' : 'dispatch')} />}
        rows={transfers.map((transfer) => ({ id: transfer.id, cells: [
          <><strong>{transfer.number}</strong>{!outlet && <div>{transfer.outletName}</div>}<small>{date(transfer.date)}</small></>,
          <div className="outlet-transfer-driver">
            <span>{transfer.driver}</span>{transfer.driverPhone && <span>{transfer.driverPhone}</span>}<span>{transfer.vehicle}</span>
          </div>,
          <ul className="outlet-transfer-lines">{transfer.lines.map((line, index) => {
            const receipt = transfer.receipt?.lines[index];
            return <li key={line.flavourId}><strong>{line.name}</strong> · {line.bottles} sent
              {receipt && <div>{receipt.received} received{receipt.shortage > 0 &&
                <strong className="outlet-shortage"> · {receipt.shortage} short ({receipt.reason}{receipt.note && ' — ' + receipt.note})</strong>}</div>}
            </li>;
          })}</ul>,
          <><span className="outlet-status" data-status={transfer.status}>{transfer.status}</span>
            {transfer.receipt && <div><small>{date(transfer.receipt.date)}</small></div>}
            {outlet && !transfer.receipt && <div><button type="button" className="primary outlet-action outlet-receive-action" onClick={() => open('receipt', transfer)}>Receive stock</button></div>}
          </>,
        ] }))} />}
      {tab === 'Stock' && stockView === 'inventory' && <Table headers={outlet ? ['Product', 'Bottles'] : ['Outlet', 'Product', 'Bottles']}
        empty={<EmptyState title="No stock received yet" description="Inventory updates when an outlet confirms a stock receipt." />}
        rows={stock.flatMap(({ outletId, items }) => items.map((item) => ({
          id: outletId + item.flavourId,
          cells: [...(outlet ? [] : [data.outlets.find((row) => row.id === outletId)?.name]), item.name, item.bottles],
        })))} />}
      {tab === 'Stock' && stockView === 'history' && <Table headers={['Received at', 'Transfer', 'Product', 'Bottles received']}
        empty={<EmptyState title="No stock received yet" />}
        rows={stockHistory.map((entry) => ({ id: entry.id, cells: [
          date(entry.date), entry.reference, entry.product, entry.bottles,
        ] }))} />}
      {tab === 'Bills' && <>
        <dl className="outlet-totals">
          <div><dt>Net sales</dt><dd>{money(totals.netSales)}</dd></div>
          <div><dt>Returned</dt><dd>{money(totals.returned)}</dd></div>
          <div><dt>Collected</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>Outstanding</dt><dd>{money(totals.due)}</dd></div>
        </dl>
        <Table className="outlet-bills-table" headers={['Bill', 'Customer', 'Total', 'Collected', 'Outstanding', 'Actions']}
          empty={<EmptyState title="No bills yet" description={outlet && !products.length ?
            'Receive stock and make sure its prices are configured before creating a bill.' : 'Outlet bills and payments will appear here.'}
            action={outlet && products.length ? 'Create bill' : undefined} onAction={() => open('bill')} />}
          rows={bills.map((bill) => {
            const hasReturns = (bill.returns?.length ?? 0) > 0;
            const canReturnBill = billReturnable(bill).some((line) => line.remaining > 0);
            const locked = bill.collections.length > 0 || hasReturns;
            return { id: bill.id, cells: [
              <><strong>{bill.number}</strong>{!outlet && <div>{bill.outletName}</div>}<small>{date(bill.date)}</small></>,
              bill.customer,
              <><strong>{money(bill.netTotal ?? bill.total)}</strong>{bill.returnedTotal > 0 && <div><small className="muted">{money(bill.returnedTotal)} returned</small></div>}</>,
              money(bill.collected),
              <><strong>{money(bill.balance)}</strong>{bill.creditBalance > 0 && <div><small className="muted">Overpaid {money(bill.creditBalance)}</small></div>}</>,
              <div className="outlet-bill-actions">
                <div className="material-icon-actions">
                  <IconActionButton action="view" label={'View bill ' + bill.number} aria-haspopup="dialog" onClick={() => setInvoice(bill)} />
                  {outlet && <>
                    <IconActionButton action="edit" label={'Edit bill ' + bill.number} aria-haspopup="dialog"
                      disabled={locked} onClick={() => open('bill-edit', bill)} />
                    <IconActionButton action="delete" label={'Delete bill ' + bill.number} aria-haspopup="dialog"
                      disabled={locked} onClick={() => open('bill-delete', bill)} />
                  </>}
                </div>
                {outlet && bill.balance > 0 && <button type="button" className="primary" onClick={() => open('collection', bill)}>Collect payment</button>}
                {outlet && canReturnBill && <button type="button" onClick={() => open('return', bill)}>Return</button>}
                {outlet && locked && <small className="muted">{hasReturns ? 'Return recorded. Bill locked.' : 'Payment recorded. Bill locked for edits and deletion.'}</small>}
              </div>,
            ] };
          })} />
      </>}
      {tab === 'Returns' && <>
        <dl className="outlet-totals">
          <div><dt>Returns recorded</dt><dd>{count.format(returns.length)}</dd></div>
          <div><dt>Total returned</dt><dd>{money(totals.returned)}</dd></div>
          <div><dt>Returned to stock</dt><dd>{count.format(returnedToStock)} bottles</dd></div>
          <div><dt>Wastage</dt><dd>{count.format(returnedWastage)} bottles</dd></div>
        </dl>
        <Table className="outlet-returns-table" headers={['Return', 'Bill & customer', 'Returned items', 'Reason', 'Return value', 'Paid portion of return', 'Bill payment received', 'Customer refund', ...(outlet ? ['Actions'] : [])]}
          empty={<EmptyState title="No sales returns yet" description={returnableBills.length ? 'Record a return against an outlet bill.' : 'Create an outlet bill before recording a return.'}
            action={outlet && returnableBills.length ? 'Record return' : undefined} onAction={() => open('return')} />}
          rows={returns.map((ret) => {
            const bill = billsById.get(ret.billId);
            const paidAmount = paidReturnAmounts.get(ret.id);
            return { id: ret.id, cells: [
              <><strong>{ret.number}</strong><small>{date(ret.date)}</small></>,
              <><strong>{ret.billNumber}</strong><div><small>{ret.customer}</small></div></>,
              <ul className="outlet-transfer-lines">{ret.lines.map((line) => <li key={line.lineIndex}>
                <strong>{line.name}</strong> · {line.bottles} {line.bottles === 1 ? 'bottle' : 'bottles'} → {line.destination}
              </li>)}</ul>,
              ret.reason || '—',
              money(ret.total),
              paidAmount == null ? 'Unavailable' : paidAmount > 0 ? <>
                <strong>{money(paidAmount)}</strong>
                <small>{paidAmount === ret.total ? 'Fully paid' : 'Partially paid'}</small>
              </> : <><strong>{money(0)}</strong><small>Applied to unpaid balance</small></>,
              !bill ? 'Unavailable' : bill.collected > 0 ? <>
                <strong>{money(bill.collected)}</strong>
                {returnPaymentAccounts(bill).map(([key, { name, amount }]) =>
                  <small key={key}>{name} · {money(amount)}</small>)}
              </> : 'No payment received',
              ret.refund ? <>
                <strong>Refunded {money(ret.refund.amount)}</strong>
                <small>{[ret.refund.accountName, ret.refund.mode, ret.refund.reference].filter(Boolean).join(' · ')}</small>
                <small>{date(ret.refund.date)}</small>
              </> : 'No refund recorded',
              ...(outlet ? [ret.refund ? <small>Refund recorded</small> :
                <MaterialActions label={'return ' + ret.number} disabled={busy}
                  onEdit={() => open('return-edit', ret)} onDelete={() => open('return-delete', ret)} />] : []),
            ] };
          })} />
      </>}
      {tab === 'Collections' && <>
        <dl className="outlet-totals">
          <div><dt>Total collected</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>Payments</dt><dd>{count.format(collections.length)}</dd></div>
          {collectionsByAccount.map(([name, amount]) => <div key={name}><dt>{name}</dt><dd>{money(amount)}</dd></div>)}
        </dl>
        <Table className="outlet-collections-table" headers={['Receipt', 'Date', 'Bill', 'Customer', 'Account', 'Mode', 'Reference', 'Amount', ...(outlet ? ['Actions'] : [])]}
          empty={<EmptyState title="No collections recorded yet" description="Collections appear here when payments are collected against outlet bills." />}
          rows={collections.map((entry) => ({ id: entry.id, cells: [
            <strong>{entry.number}</strong>, date(entry.date), entry.billNumber, entry.customer,
            entry.accountName || '—', entry.mode, entry.reference || '—', <strong>{money(entry.amount)}</strong>,
            ...(outlet ? [<div className="outlet-collection-actions">
              <MaterialActions label={'collection ' + entry.number} disabled={busy}
                onEdit={entry.maxAmount > 0 ? () => open('collection-edit', entry) : undefined}
                onDelete={entry.canDelete ? () => open('collection-delete', entry) : undefined} />
              {entry.maxAmount === 0 && <small>The bill has no amount available for this payment.</small>}
              {!entry.canDelete && <small>This payment supports a recorded refund.</small>}
            </div>] : []),
          ] }))} />
      </>}
    </section>}
    {editor?.type === 'view' && <Dialog title={editor.record.name + ' login details'}
      className="outlet-dialog" onDismiss={() => setEditor(null)}>
      <div className="dialog-body outlet-fields">
        <label>Login email<input readOnly value={editor.record.email} /></label>
        <label>Sign-in URL<input readOnly value={new URL('/outlet/login', window.location.origin).href} /></label>
        <a href="/outlet/login" target="_blank" rel="noopener noreferrer">Open outlet sign-in</a>
        {(canViewPassword || editor.newPassword) && <div>
          <label>Password
            {(editor.savedPassword || editor.newPassword) &&
              <PasswordInput readOnly value={editor.savedPassword ?? editor.newPassword} />}
          </label>
          {editor.passwordError && <p role="alert">{editor.passwordError}</p>}
          {editor.savedPassword === null && !editor.newPassword && <p>Set a password once to view it here on future visits.</p>}
          {editor.savedPassword === undefined && !editor.passwordError && !editor.newPassword &&
            <p role="status">Loading password…</p>}
        </div>}
      </div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => setEditor(null)}>Close</button>
        {canEdit && <button type="button" className="primary"
          onClick={() => open('change-password', editor.record)}>Change password</button>}
      </footer>
    </Dialog>}
    {editor && editor.type !== 'view' && <Dialog title={editorTitles[editor.type]}
      className={`outlet-dialog${creatingBill ? ' sales-bill-dialog' :
        ['create', 'edit'].includes(editor.type) ? ' outlet-profile-dialog' : ''}`}
      busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={submit}>
        <fieldset className={`dialog-body outlet-fields${creatingBill ? ' sales-bill-body' : ''}`}
          data-editor={editor.type} disabled={busy}>
          {['create', 'edit'].includes(editor.type) && <>
            <div className="outlet-profile-fields">
              <label>Outlet name<input name="name" required maxLength={100} autoComplete="off"
                defaultValue={editor.record?.name} /></label>
              <label>Login email<input name="email" type="email" required maxLength={254} autoComplete="off"
                defaultValue={editor.record?.email} /></label>
              {editor.type === 'create' && <label>Password
                <PasswordInput name="password" defaultValue={editor.generatedPassword}
                  autoComplete="new-password" minLength={8} maxLength={256} required />
              </label>}
            </div>
            <aside className="outlet-sign-in-info" aria-label="Outlet sign-in details">
              <h3>Outlet sign-in</h3>
              {editor.type === 'edit' && <p>Use the updated email at the next sign-in.</p>}
              <div><span>Sign-in URL</span><code>/outlet/login</code></div>
            </aside>
          </>}
          {editor.type === 'change-password' && <>
            <p>Set a new password for <strong>{editor.record.name}</strong>. Active outlet sessions will end.</p>
            <label>New password
              <PasswordInput name="password" label="New password" autoComplete="new-password" minLength={8} maxLength={256} required />
            </label>
            <label>Confirm password
              <PasswordInput name="confirmPassword" label="Confirm password" autoComplete="new-password" minLength={8} maxLength={256} required />
            </label>
          </>}
          {editor.type === 'delete' && <p>Delete <strong>{editor.record.name}</strong>? This ends active sessions and removes the outlet from new dispatches. Stock, transfer and billing history stays available in reports.</p>}
          {editor.type === 'dispatch' && <>
            <Dropdown label="Outlet" placeholder="Select an outlet" value={dispatchOutletId} disabled={busy}
              options={activeOutlets.map((item) => ({ value: item.id, label: item.name }))}
              onChange={setDispatchOutletId} />
            {driver === '__new__' ? <>
              <div className="contact-name-entry">
                <label>Driver name
                  <span className="dropdown-control">
                    <input required maxLength={120} autoComplete="off" placeholder="Enter driver name"
                      value={newDriver.name} onChange={(event) => setNewDriver((current) => ({ ...current, name: event.target.value }))} />
                    <button type="button" className="dropdown-clear" aria-label="Back to saved drivers"
                      title="Back to saved drivers" onClick={() => setDriver('')}>&times;</button>
                  </span>
                </label>
              </div>
              <MobileNumberField value={newDriver.number}
                onChange={(number) => setNewDriver((current) => ({ ...current, number }))} />
            </> : <Dropdown label="Driver" value={driver} disabled={busy} onChange={setDriver}
              placeholder={data.drivers.length ? 'Select a saved driver' : 'Select or add a driver'}
              options={[...data.drivers.map((item) => ({
                value: item.id, label: item.name + ' · ' + item.vehicle,
              })), { value: '__new__', label: '+ New driver' }]} />}
            <label>Vehicle number<input key={driver} name="vehicle" required maxLength={40}
              defaultValue={data.drivers.find((item) => item.id === driver)?.vehicle ?? ''} /></label>
          </>}
          {editor.type === 'bill-edit' && billCustomerFields}
          {editor.type === 'bill-delete' && <p>Delete bill <strong>{editor.record.number}</strong>? Its bottles will return to outlet stock.</p>}
          {['dispatch', 'bill-edit'].includes(editor.type) && <ProductLines lines={lines} setLines={setLines}
            products={editorProducts} prices={outlet ? data.bottlePrices : null} busy={busy} dispatch={editor.type === 'dispatch'} />}
          {creatingBill && <div className="sales-bill-workspace">
            <div className="sales-bill-main">
              <section className="sales-bill-section" aria-labelledby="outlet-bill-customer-heading">
                <h3 id="outlet-bill-customer-heading">Customer &amp; payment</h3>
                <div className="sales-fields outlet-bill-fields">
                  {billCustomerFields}
                  <Dropdown label="Payment" value={editor.payment} disabled={busy}
                    options={[{ value: 'Paid', label: 'Pay now' }, { value: 'Credit', label: 'On credit' }]}
                    onChange={(payment) => setEditor((current) => ({ ...current, payment }))} />
                  {editor.payment === 'Paid' && <PaymentFields accounts={data.accounts} paymentModes={data.paymentModes}
                    editor={editor} setEditor={setEditor} busy={busy} />}
                </div>
              </section>
              <ProductLines lines={lines} setLines={setLines} products={editorProducts}
                prices={data.bottlePrices} busy={busy} createBill />
            </div>
            <OutletBillSummary lines={lines} products={editorProducts} prices={data.bottlePrices} taxes={data.bottleTaxes} />
          </div>}
          {editor.type === 'receipt' && editor.record.lines.map((line) => {
            const entry = received[line.flavourId];
            const shortage = entry.received !== '' && Number(entry.received) < line.bottles;
            const update = (field, value) => setReceived({ ...received, [line.flavourId]: { ...entry, [field]: value } });
            return <fieldset key={line.flavourId} className="outlet-lines">
              <legend>{line.name} · {line.bottles} sent</legend>
              <label>Bottles received<input type="number" min="0" max={line.bottles} step="1" required
                value={entry.received} onChange={(event) => update('received', event.target.value)} /></label>
              {shortage && <>
                <Dropdown label="Shortage reason" placeholder="Select a reason" value={entry.reason}
                  disabled={busy} onChange={(reason) => update('reason', reason)}
                  options={data.shortageReasons.map((value) => ({ value, label: value }))} />
                <label>Shortage details<input required={entry.reason === 'Other'} maxLength={300}
                  value={entry.note ?? ''} onChange={(event) => update('note', event.target.value)} /></label>
              </>}
            </fieldset>;
          })}
          {['collection', 'collection-edit'].includes(editor.type) && <>
            <p>{editor.type === 'collection'
              ? `Outstanding ${money(editor.record.balance)}`
              : `Bill ${editor.record.billNumber} · Max ${money(editor.record.maxAmount)}`}</p>
            <label>Amount in ₹<input name="amount" type="number" min="0.01" step="0.01" required
              max={(editor.type === 'collection' ? editor.record.balance : editor.record.maxAmount) / 100}
              defaultValue={((editor.type === 'collection' ? editor.record.balance : editor.record.amount) / 100).toFixed(2)} /></label>
            <PaymentFields accounts={data.accounts} paymentModes={data.paymentModes}
              editor={editor} setEditor={setEditor} busy={busy} />
          </>}
          {editor.type === 'collection-delete' && <p>
            Delete collection receipt <strong>{editor.record.number}</strong> ({money(editor.record.amount)})?
            This will update the outstanding balance on bill <strong>{editor.record.billNumber}</strong>.
          </p>}
          {editor.type === 'return-delete' && <p>
            Delete sales return <strong>{editor.record.number}</strong> for bill <strong>{editor.record.billNumber}</strong>?
            This will reverse the return’s stock and bill adjustments.
          </p>}
          {['return', 'return-edit'].includes(editor.type) && <>
            {editor.type === 'return-edit' ? <p>Bill <strong>{editor.record.billNumber}</strong> · {editor.record.customer}</p> :
              <Dropdown label="Bill" placeholder="Select a bill" value={returnBillId} disabled={busy}
              options={returnableBills.map((bill) => ({ value: bill.id, label: `${bill.number} · ${bill.customer}` }))}
              onChange={(id) => selectReturnBill(billsById.get(id))} />}
            {returnBill && <ReturnPaymentSummary bill={returnBill} />}
            {returnItems.map((item) => <div key={item.lineIndex} className="outlet-return-line">
              <div>
                <strong>{item.name}</strong>
                <small className="muted">{item.remaining} of {item.billed} bottles returnable</small>
              </div>
              <label>Return bottles
                <input type="number" min="0" max={item.remaining} step="1" disabled={busy || item.remaining === 0}
                  value={item.bottles} onChange={(event) => setReturnItems((current) => current.map((row) =>
                    row.lineIndex === item.lineIndex ? { ...row, bottles: event.target.value } : row))} />
              </label>
              <Dropdown label="Destination" value={item.destination} disabled={busy || item.remaining === 0}
                options={(data.returnDestinations ?? ['Stock', 'Wastage']).map((value) => ({ value, label: value }))}
                onChange={(destination) => setReturnItems((current) => current.map((row) =>
                  row.lineIndex === item.lineIndex ? { ...row, destination } : row))} />
            </div>)}
            {returnBill && <section className="sales-bill-section outlet-return-payment" aria-labelledby="outlet-refund-heading">
              <h3 id="outlet-refund-heading">Customer refund</h3>
              <Dropdown label="Refund given?" value={editor.refund ? 'Yes' : 'No'} disabled={busy}
                options={[{ value: 'No', label: 'No refund given' }, {
                  value: 'Yes', label: 'Yes, refund given', disabled: !data.returnRefundsSupported || !data.accounts.length || maxRefund === 0,
                }]}
                onChange={(value) => setEditor((current) => ({ ...current, refund: value === 'Yes'
                  ? { accountId: data.accounts.length === 1 ? data.accounts[0].id : '', mode: '', amount: null, reference: '' }
                  : null }))} />
              {!data.returnRefundsSupported ? <p className="muted">Reload after updating the backend to record refunds.</p>
                : !data.accounts.length ? <p className="muted">Set up an active Cash or Bank account to record refunds.</p>
                  : <p className="muted">Available to refund for these items {money(maxRefund)}</p>}
              {editor.refund && <>
                <div className="sales-fields outlet-refund-fields">
                  <label>Refund amount (₹)<input type="number" min="0.01" max={maxRefund / 100} step="0.01" required
                    value={editor.refund.amount ?? (maxRefund / 100).toFixed(2)}
                    onChange={(event) => {
                      const amount = event.target.value;
                      setEditor((current) => ({ ...current, refund: { ...current.refund, amount } }));
                    }} /></label>
                  <Dropdown label="Refund from account" value={editor.refund.accountId} disabled={busy}
                    options={data.accounts.map(({ id, name }) => ({ value: id, label: name }))}
                    onChange={(accountId) => setEditor((current) => ({ ...current, refund: { ...current.refund, accountId } }))} />
                  <Dropdown label="Refund payment mode" value={editor.refund.mode} disabled={busy}
                    options={data.paymentModes.map((value) => ({ value, label: value }))}
                    onChange={(mode) => setEditor((current) => ({ ...current, refund: { ...current.refund, mode } }))} />
                </div>
                <label>Refund reference (optional)<input maxLength={100} value={editor.refund.reference}
                  onChange={(event) => {
                    const reference = event.target.value;
                    setEditor((current) => ({ ...current, refund: { ...current.refund, reference } }));
                  }} /></label>
                <p className="muted">Select Yes after giving the refund to the customer.</p>
              </>}
            </section>}
            <label>Return reason (optional)
              <input maxLength={200} value={returnReason} placeholder="e.g. Seal damage, customer return"
                onChange={(event) => setReturnReason(event.target.value)} />
            </label>
          </>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>Cancel</button>
          {['delete', 'bill-delete', 'collection-delete', 'return-delete'].includes(editor.type) ? <IconActionButton action="delete" type="submit" label={editorTitles[editor.type]} disabled={busy} aria-busy={busy} /> : <button type="submit" className="primary"
            disabled={busy || ((['collection', 'collection-edit'].includes(editor.type) || (editor.type === 'bill' && editor.payment === 'Paid')) && !data.accounts.length)}>
            {busy ? 'Saving…' : ['edit', 'bill-edit', 'collection-edit', 'return-edit'].includes(editor.type) ? 'Save changes' : editorTitles[editor.type]}
          </button>}
        </footer>
      </form>
    </Dialog>}
    {credentials && <Dialog title="Outlet login created"
      className="outlet-dialog" onDismiss={() => setCredentials(null)}>
      <div className="dialog-body outlet-fields">
        <p>Open <code>/outlet/login</code> to sign in.</p>
        <label>Email<input readOnly value={credentials.email} /></label>
        <label>Password<PasswordInput readOnly value={credentials.password} /></label>
      </div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => setCredentials(null)}>Done</button></footer>
    </Dialog>}
    {invoice && <Dialog title={invoice.number} className="outlet-dialog sales-invoice-dialog" onDismiss={() => setInvoice(null)}>
      <div className="dialog-body"><article className="sales-invoice outlet-invoice">
        <h2>{invoice.outletName}</h2>
        <p>{invoice.number} · {date(invoice.date)}</p>
        <p>Customer · {invoice.customer}</p>
        <Table headers={['Product', 'HSN', 'Bottles', 'Taxable', 'GST', 'Total']}
          rows={invoice.lines.map((line) => ({ id: line.flavourId, cells: [
            line.name, line.hsn, line.bottles, money(line.taxable), money(line.gst), money(line.total),
          ] }))} />
        <dl className="outlet-totals">
          <div><dt>Original total</dt><dd>{money(invoice.total)}</dd></div>
          {invoice.returnedTotal > 0 && <div><dt>Returned</dt><dd>{money(invoice.returnedTotal)}</dd></div>}
          {invoice.returnedTotal > 0 && <div><dt>Net total</dt><dd>{money(invoice.netTotal ?? invoice.total)}</dd></div>}
          <div><dt>Collected</dt><dd>{money(invoice.collected)}</dd></div>
          {invoice.refundedTotal > 0 && <div><dt>Refunded</dt><dd>{money(invoice.refundedTotal)}</dd></div>}
          <div><dt>Outstanding</dt><dd>{money(invoice.balance)}</dd></div>
        </dl>
        {invoice.collections.length > 0 && <Table headers={['Collection', 'Date', 'Account', 'Mode', 'Reference', 'Amount']}
          rows={invoice.collections.map((item) => ({ id: item.id, cells: [
            item.number, date(item.date), item.accountName || '—', item.mode, item.reference || '—', money(item.amount),
          ] }))} />}
        {(invoice.returns?.length ?? 0) > 0 && <Table headers={['Return', 'Date', 'Items', 'Reason', 'Amount', 'Refund']}
          rows={invoice.returns.map((item) => ({ id: item.id, cells: [
            item.number, date(item.date), item.lines.map((l) => `${l.name} (${l.bottles} → ${l.destination})`).join(', '),
            item.reason || '—', money(item.total),
            item.refund ? `${money(item.refund.amount)} · ${item.refund.accountName}` : '—',
          ] }))} />}
      </article></div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => window.print()}>Print bill</button></footer>
    </Dialog>}
  </div>;
}
