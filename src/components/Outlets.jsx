import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import PasswordInput, { generatePassword } from './PasswordInput.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import PageHeader from './PageHeader.jsx';
import './Outlets.css';

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const date = (value) => dateFormat.format(new Date(value));
const newLine = () => ({ key: crypto.randomUUID(), flavourId: '', unit: 'Bottle', quantity: '' });
const bottleMultiplier = (unit, product) => unit === 'Box' ? product?.packSize : 1;
const count = new Intl.NumberFormat('en-IN');
const viewTitles = { Transfers: 'Stock transfers', Stock: 'Outlet inventory', Bills: 'Bills & collections', Outlets: 'Outlet directory', 'Product tracking': 'Product tracking' };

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

function ProductLines({ lines, setLines, products, prices, busy, dispatch }) {
  function update(key, changes) {
    setLines(lines.map((line) => line.key === key ? { ...line, ...changes } : line));
  }
  return <fieldset className="outlet-lines">
    <legend>Products</legend>
    {lines.map((line, index) => {
      const product = products.find((item) => item.flavourId === line.flavourId);
      const isBox = line.unit === 'Box';
      const packSize = product?.packSize;
      const price = product?.pricing?.[isBox ? 'boxPrice' : 'bottlePrice'];
      const multiplier = bottleMultiplier(line.unit, product);
      const maxQuantity = multiplier ? Math.floor(Math.min(100000, product?.bottles ?? 100000) / multiplier) : 0;
      return <div className={dispatch ? 'outlet-line outlet-dispatch-line' : 'outlet-line'} key={line.key}>
        <Dropdown label={'Product ' + (index + 1)} placeholder="Select a product" value={line.flavourId}
          disabled={busy} onChange={(flavourId) => update(line.key, { flavourId, unit: 'Bottle' })}
          options={products.filter((item) => item.flavourId === line.flavourId ||
            !lines.some((row) => row.flavourId === item.flavourId)).map((item) => ({
            value: item.flavourId,
            label: `${item.name} · ${item.bottles} bottles available${prices ? ' · ' + money(prices[item.flavourId]) + ' per bottle' : ''}`,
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
        {dispatch && product && <small className="outlet-box-details">
          <strong>{isBox && packSize ? Math.floor(product.bottles / packSize) + ' full boxes' : product.bottles + ' bottles'} available</strong>
          {isBox && packSize && ' · ' + (product.bottles % packSize) + ' loose bottles'}
          {Number.isFinite(price) && ' · ' + money(price) + ' per ' + line.unit.toLowerCase()}
          {isBox && packSize && ' · ' + packSize + ' bottles per box'}
          {product.pricing?.taxMode && ' · ' + product.pricing.taxMode}
          {!packSize && ' · Box pack size unavailable'}
        </small>}
      </div>;
    })}
    <button type="button" disabled={busy || lines.length >= Math.min(50, products.length)}
      onClick={() => setLines([...lines, newLine()])}>Add product</button>
  </fieldset>;
}

export default function Outlets({ api, Dialog, outlet, outletTab, onBillCreated, canCreate = false, canEdit = false, canDelete = false, canViewPassword = false }) {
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

  function open(type, record) {
    setFormError('');
    setNotice('');
    setDriver('');
    if (type === 'dispatch') setDispatchOutletId(activeOutlets.some((item) => item.id === selected) ? selected : '');
    setLines(type === 'bill-edit' ? record.lines.map(({ flavourId, bottles }) =>
      ({ ...newLine(), flavourId, quantity: String(bottles) })) :
      type === 'dispatch' || type === 'bill' ? [newLine()] : []);
    setReceived(type === 'receipt' ? Object.fromEntries(record.lines.map((line) =>
      [line.flavourId, { received: '', reason: '' }])) : {});
    setEditor({ type, record, id: crypto.randomUUID(), accountId: '', mode: '',
      ...(type === 'create' && { generatedPassword: generatePassword() }) });
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const { type, id, record } = editor;
    const recordPath = record ? '/' + encodeURIComponent(record.id) : '';
    const paths = { create: '', edit: recordPath, 'change-password': recordPath + '/change-password', delete: recordPath,
      dispatch: '/dispatches', receipt: '/receipts', bill: '/bills', collection: '/collections',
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
    if (type === 'dispatch') {
      if (!activeOutlets.some((item) => item.id === dispatchOutletId)) {
        setFormError('Select an outlet.');
        return;
      }
      if (!driver) {
        setFormError('Select a saved driver from Driver Master.');
        return;
      }
      body.outletId = dispatchOutletId;
      body.driverId = driver;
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
    if (type === 'collection') {
      if (!editor.accountId || !editor.mode) {
        setFormError('Select a collection account and payment mode.');
        return;
      }
      body.accountId = editor.accountId;
      body.mode = editor.mode;
      body.billId = record.id;
      body.amount = Math.round(Number(fields.amount) * 100);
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
        bill: 'Bill created.', collection: 'Collection recorded.',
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
  const editorProducts = editor?.type === 'bill-edit' ? stockItems.map((item) => ({
    ...item, bottles: item.bottles + (editor.record.lines.find((line) => line.flavourId === item.flavourId)?.bottles ?? 0),
  })).filter((item) => item.bottles > 0 && data.bottlePrices[item.flavourId] > 0) : products;
  const totals = bills.reduce((sum, bill) => ({
    sales: sum.sales + bill.total, collected: sum.collected + bill.collected, due: sum.due + bill.balance,
  }), { sales: 0, collected: 0, due: 0 });
  const inTransit = transfers.filter((transfer) => !transfer.receipt).length;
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
    bill: 'Create outlet bill', collection: 'Collect payment for ' + editor?.record?.number };

  return <div className="outlet-module">
    <PageHeader title={outlet ? outlet.name : 'Outlet Management'}>
      {(canCreate || outlet) && <div className="actions">
        {canCreate && <button type="button" className={needsOutlet ? 'primary' : undefined} onClick={() => open('create')}>Create outlet</button>}
        {canCreate && <button type="button" className={needsOutlet ? undefined : 'primary'} disabled={!canDispatch}
          onClick={() => open('dispatch')}>Dispatch stock</button>}
        {outlet && <button type="button" className="primary outlet-action outlet-bill-action" disabled={!products.length} onClick={() => open('bill')}>Create bill</button>}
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
    {data && tab === 'Stock' && <nav className="team-views" aria-label="Stock views">
      <button type="button" aria-pressed={stockView === 'inventory'} onClick={() => setStockView('inventory')}>Inventory</button>
      <button type="button" aria-pressed={stockView === 'history'} onClick={() => setStockView('history')}>Stock history</button>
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
          <div><dt>Sales</dt><dd>{money(totals.sales)}</dd></div>
          <div><dt>Collected</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>Outstanding</dt><dd>{money(totals.due)}</dd></div>
        </dl>
        <Table className="outlet-bills-table" headers={['Bill', 'Customer', 'Total', 'Collected', 'Outstanding', 'Actions']}
          empty={<EmptyState title="No bills yet" description={outlet && !products.length ?
            'Receive stock and make sure its prices are configured before creating a bill.' : 'Outlet bills and payments will appear here.'}
            action={outlet && products.length ? 'Create bill' : undefined} onAction={() => open('bill')} />}
          rows={bills.map((bill) => ({ id: bill.id, cells: [
            <><strong>{bill.number}</strong>{!outlet && <div>{bill.outletName}</div>}<small>{date(bill.date)}</small></>,
            bill.customer, money(bill.total), money(bill.collected), money(bill.balance),
            <div className="outlet-bill-actions">
              <div className="material-icon-actions">
                <IconActionButton action="view" label={'View bill ' + bill.number} aria-haspopup="dialog" onClick={() => setInvoice(bill)} />
                {outlet && <>
                  <IconActionButton action="edit" label={'Edit bill ' + bill.number} aria-haspopup="dialog"
                    disabled={bill.collections.length > 0} onClick={() => open('bill-edit', bill)} />
                  <IconActionButton action="delete" label={'Delete bill ' + bill.number} aria-haspopup="dialog"
                    disabled={bill.collections.length > 0} onClick={() => open('bill-delete', bill)} />
                </>}
              </div>
              {outlet && bill.balance > 0 && <button type="button" className="primary" onClick={() => open('collection', bill)}>Collect payment</button>}
              {outlet && bill.collections.length > 0 && <small className="muted">Payment recorded. Bill locked for edits and deletion.</small>}
            </div>,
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
      className={['create', 'edit'].includes(editor.type) ? 'outlet-dialog outlet-profile-dialog' : 'outlet-dialog'}
      busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={submit}>
        <fieldset className="dialog-body outlet-fields" data-editor={editor.type} disabled={busy}>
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
            <Dropdown label="Driver" value={driver} disabled={busy} onChange={setDriver}
              placeholder="Select a saved driver" options={data.drivers.map((item) => ({
                value: item.id, label: item.name + ' · ' + item.vehicle,
              }))} />
            <label>Vehicle number<input key={driver} name="vehicle" required maxLength={40}
              defaultValue={data.drivers.find((item) => item.id === driver)?.vehicle ?? ''} /></label>
          </>}
          {['bill', 'bill-edit'].includes(editor.type) && <label>Customer name
            <input name="customer" required maxLength={120} defaultValue={editor.record?.customer} />
          </label>}
          {editor.type === 'bill-delete' && <p>Delete bill <strong>{editor.record.number}</strong>? Its bottles will return to outlet stock.</p>}
          {['dispatch', 'bill', 'bill-edit'].includes(editor.type) && <ProductLines lines={lines} setLines={setLines}
            products={editorProducts} prices={outlet ? data.bottlePrices : null} busy={busy} dispatch={editor.type === 'dispatch'} />}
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
          {editor.type === 'collection' && <>
            <p>Outstanding {money(editor.record.balance)}</p>
            {!data.accounts.length && <p className="error" role="alert">Ask your admin to set up a collection account in Accounts.</p>}
            <label>Amount in ₹<input name="amount" type="number" min="0.01" step="0.01" required
              max={editor.record.balance / 100} defaultValue={(editor.record.balance / 100).toFixed(2)} /></label>
            <Dropdown label="Collection account" placeholder="Select an account" value={editor.accountId}
              disabled={busy} onChange={(accountId) => setEditor((current) => ({ ...current, accountId }))}
              options={data.accounts.map(({ id, name }) => ({ value: id, label: name }))} />
            <Dropdown label="Payment mode" placeholder="Select a mode" value={editor.mode}
              disabled={busy} onChange={(mode) => setEditor((current) => ({ ...current, mode }))}
              options={data.paymentModes.map((value) => ({ value, label: value }))} />
            <label>Payment reference<input name="reference" maxLength={100} /></label>
          </>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>Cancel</button>
          {['delete', 'bill-delete'].includes(editor.type) ? <IconActionButton action="delete" type="submit" label={editorTitles[editor.type]} disabled={busy} aria-busy={busy} /> : <button type="submit" className="primary"
            disabled={busy || (editor.type === 'collection' && !data.accounts.length)}>
            {busy ? 'Saving…' : ['edit', 'bill-edit'].includes(editor.type) ? 'Save changes' : editorTitles[editor.type]}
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
      <div className="dialog-body"><article className="sales-invoice">
        <h2>{invoice.outletName}</h2>
        <p>{invoice.number} · {date(invoice.date)}</p>
        <p>Customer · {invoice.customer}</p>
        <Table headers={['Product', 'HSN', 'Bottles', 'Taxable', 'GST', 'Total']}
          rows={invoice.lines.map((line) => ({ id: line.flavourId, cells: [
            line.name, line.hsn, line.bottles, money(line.taxable), money(line.gst), money(line.total),
          ] }))} />
        <dl className="outlet-totals">
          <div><dt>Total</dt><dd>{money(invoice.total)}</dd></div>
          <div><dt>Collected</dt><dd>{money(invoice.collected)}</dd></div>
          <div><dt>Outstanding</dt><dd>{money(invoice.balance)}</dd></div>
        </dl>
        {invoice.collections.length > 0 && <Table headers={['Collection', 'Date', 'Account', 'Mode', 'Reference', 'Amount']}
          rows={invoice.collections.map((item) => ({ id: item.id, cells: [
            item.number, date(item.date), item.accountName || '—', item.mode, item.reference || '—', money(item.amount),
          ] }))} />}
      </article></div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => window.print()}>Print bill</button></footer>
    </Dialog>}
  </div>;
}
