import PageHeader from './PageHeader.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import { useEffect, useRef, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import RawStockReport from './RawStockReport.jsx';
import SupplierLedger from './SupplierLedger.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import BillPhoto from './BillPhoto.jsx';
import { apiUrl } from '../api.js';
import { formatMaterialDate } from './materialDate.js';
import { readView, saveView } from '../viewStorage.js';

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 8 });
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const timeLabel = new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' });
const blankLine = { productId: '', unit: '', quantity: '', rate: '', expiry: '', batchNumber: '' };
const unitGroups = [['Nos'], ['KG', 'Gram'], ['Litre', 'ML']];
const unitScale = { KG: 1000, Litre: 1000 };

function SelectField({ choices, ...props }) {
  return <Dropdown {...props} options={choices.map((item) => typeof item === 'string'
    ? { value: item, label: item } : { value: item.id, label: item.name, onRemove: item.onRemove })} />;
}

function ProductForm({ data, product, saving, onSave, onClose }) {
  const [selectionError, setSelectionError] = useState('');
  const [draft, setDraft] = useState({
    name: product?.name ?? '', category: product?.category ?? '', unit: product?.unit ?? '', minimum: product?.minimum ?? '0',
    packMl: product?.packMl ?? '', packGrams: product?.packGrams ?? '',
  });
  const [custom, setCustom] = useState(Boolean(product && !data.categories.includes(product.category)));
  function change(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  return <form onSubmit={(event) => {
    event.preventDefault();
    if (!draft.category.trim() || !draft.unit) {
      setSelectionError('Select a category and stock unit.');
      return;
    }
    onSave(draft);
  }}>
    <div className="dialog-body">
      <div className="fields">
      <label>Product name<input required maxLength="120" value={draft.name} onChange={(event) => change('name', event.target.value)} /></label>
      <SelectField label="Category" placeholder="Select a category" value={custom ? '__custom' : draft.category} onChange={(value) => {
        setCustom(value === '__custom');
        change('category', value === '__custom' ? '' : value);
      }} choices={[...data.categories, { id: '__custom', name: 'Custom category' }]} />
      {custom && <label>Custom category<input required maxLength="60" value={draft.category} onChange={(event) => change('category', event.target.value)} /></label>}
      </div>
      <fieldset className="material-product-settings">
        <legend>Stock settings</legend>
        <div className="fields">
          {product ? <label>Stock unit
            <span className="material-locked-unit">
              <input value={draft.unit} disabled />
              <span aria-hidden="true" />
            </span>
          </label> : <SelectField label="Stock unit" placeholder="Select a unit" choices={data.units.map((id) => ({ id, name: data.unitLabels?.[id] ?? id }))}
            value={draft.unit} onChange={(value) => change('unit', value)} />}
          <label>Low-stock threshold<input type="number" required min="0" step=".001" value={draft.minimum}
            onChange={(event) => change('minimum', event.target.value)} /></label>
          {draft.unit === 'Nos' && <>
            <label>Volume per piece (ml, optional)<input type="number" min=".001" max="1000000" step=".001"
              placeholder="e.g. 5000 for a 5 L can" value={draft.packMl}
              onChange={(event) => change('packMl', event.target.value)} /></label>
            <label>Weight per piece (g, optional)<input type="number" min=".001" max="1000000" step=".001"
              placeholder="e.g. 5000 for a 5 kg pack" value={draft.packGrams}
              onChange={(event) => change('packGrams', event.target.value)} /></label>
          </>}
        </div>
      </fieldset>
    </div>
    {selectionError && <p className="error dialog-error" role="alert">{selectionError}</p>}
    <div className="actions dialog-footer">
      <button type="button" onClick={onClose} disabled={saving}>Cancel</button>
      <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving...' : 'Save product'}</button>
    </div>
  </form>;
}

function ContactFields({ title, details, onChange, driver = false, namePicker, onCancelName }) {
  return <fieldset className="material-contact"><legend>{title}</legend>
    <div className="fields">
      {details.selection === 'external' ? <div className="contact-name-entry">
        <label>{driver ? 'Driver name' : 'Supplier name'}
          <span className="dropdown-control">
            <input required maxLength="120" autoComplete="off" placeholder="Enter name" value={details.name}
              onChange={(event) => onChange('name', event.target.value)} />
            <button type="button" className="dropdown-clear" aria-label="Back to saved contacts"
              title="Back to saved contacts" onClick={onCancelName}>&times;</button>
          </span>
        </label>
      </div> : namePicker}
      <MobileNumberField key={details.selection} value={details.number} onChange={(value) => onChange('number', value)} />
      {driver
        ? <label>Vehicle number<input required maxLength="35" value={details.vehicle} onChange={(event) => onChange('vehicle', event.target.value)} /></label>
        : <label>Address<input required maxLength="350" value={details.address} onChange={(event) => onChange('address', event.target.value)} /></label>}
    </div>
  </fieldset>;
}

async function loadPurchaseContacts(api, drivers) {
  const byId = new Map(drivers.map((driver) => [driver.id, driver]));
  const byName = new Map();
  for (const driver of drivers) {
    const name = driver.name.trim().toLowerCase();
    byName.set(name, byName.has(name) ? null : driver);
  }
  const saved = new Map();
  const suppliers = new Map();
  const external = new Map();
  let before;
  do {
    const page = await api('materials/purchases' + (before ? '?before=' + before : ''));
    for (const purchase of page.entries) {
      const party = purchase.party;
      const partyKey = party?.name?.trim().toLowerCase();
      if (partyKey && !party.masterId && !suppliers.has(partyKey)) suppliers.set(partyKey, { ...party, id: 'supplier:' + partyKey });
      const details = purchase.driver;
      const driverName = details?.name?.trim().toLowerCase();
      const driver = details?.memberId ? byId.get(details.memberId) : byName.get(driverName);
      if (driver && !saved.has(driver.id)) saved.set(driver.id, details);
      const externalId = 'saved-driver:' + (details?.memberId || driverName);
      if (!driver && driverName && !details.masterId && !byName.has(driverName) && !external.has(externalId)) {
        external.set(externalId, { id: externalId, name: details.name, purchasePhone: details.number, vehicle: details.vehicle });
      }
    }
    before = page.nextBefore;
  } while (before);
  return {
    suppliers: [...suppliers.values()],
    drivers: [...drivers.map((driver) => ({
      ...driver, memberId: driver.id, purchasePhone: saved.get(driver.id)?.number, vehicle: saved.get(driver.id)?.vehicle,
    })), ...external.values()],
  };
}

function MovementForm({ api, admin, data, purchase, entry, saving, onClose, onSave, draftRef }) {
  const [hiddenContacts, setHiddenContacts] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('bery-biz:hidden-purchase-contacts'));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const draft = draftRef?.current;
  const [id] = useState(() => draft?.id ?? crypto.randomUUID());
  const [lines, setLines] = useState(() => draft?.lines ?? (entry?.lines ?? [blankLine]).map((line) => ({
    productId: line.productId, quantity: line.quantity, unit: line.unit, rate: line.rate,
    expiry: line.expiry ?? '', batchNumber: line.batchNumber ?? '', key: crypto.randomUUID(),
  })));
  const [party, setParty] = useState(draft?.party ?? (entry?.party
    ? { ...entry.party, selection: entry.party.masterId || 'external' }
    : { selection: '', name: '', number: '', address: '' }));
  const [suppliers, setSuppliers] = useState([]);
  const [driver, setDriver] = useState(draft?.driver ?? (entry?.driver
    ? { ...entry.driver, selection: entry.driver.masterId || entry.driver.memberId || 'external' }
    : { selection: '', name: '', number: '', vehicle: '' }));
  const [drivers, setDrivers] = useState([]);
  const [driversLoading, setDriversLoading] = useState(purchase);
  const [driversError, setDriversError] = useState('');
  const [address, setAddress] = useState(draft?.address ?? entry?.address ?? '');
  const [paymentMode, setPaymentMode] = useState(draft?.paymentMode ?? entry?.paymentMode ?? '');
  const [accountId, setAccountId] = useState(draft?.accountId ?? entry?.accountId ?? '');
  const [newAccount, setNewAccount] = useState(draft?.newAccount ?? { name: '', type: 'Cash', partner: '' });
  const [paymentAccounts, setPaymentAccounts] = useState([]);
  const [accountError, setAccountError] = useState('');
  const [reason, setReason] = useState(entry?.reason ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [file, setFile] = useState(draft?.file ?? null);
  const [keepPhoto, setKeepPhoto] = useState(Boolean(entry?.hasPhoto));
  const [photoError, setPhotoError] = useState('');
  const [selectionError, setSelectionError] = useState('');
  const [reading, setReading] = useState(false);
  const pending = saving || reading;
  const total = lines.reduce((sum, line) => sum + Math.round(Number(line.quantity) * Number(line.rate) * 100), 0) / 100;

  useEffect(() => {
    if (draftRef) draftRef.current = { id, lines, party, driver, address, paymentMode, accountId, newAccount, file };
  }, [draftRef, id, lines, party, driver, address, paymentMode, accountId, newAccount, file]);

  useEffect(() => {
    if (!purchase) return;
    let active = true;
    api('materials/purchase-accounts').then((items) => { if (active) setPaymentAccounts(items); })
      .catch((failure) => { if (active) setAccountError(failure.message); });
    api('materials/drivers')
      .catch(async (failure) => {
        if (!admin || failure.status !== 404) throw failure;
        const team = await api('team');
        return team.filter((member) => member.role === 'driver');
      })
      .catch((failure) => {
        if (active) setDriversError('Could not load team drivers. ' + failure.message);
        return [];
      })
      .then(async (items) => {
        let contacts = { suppliers: [], drivers: items.map((item) => ({ ...item, memberId: item.id })) };
        try {
          contacts = await loadPurchaseContacts(api, items);
        } catch {
          if (active) setDriversError('Saved purchase details could not be loaded. Driver fields can be entered manually.');
        }
        try {
          const master = await api('parties/purchase-contacts');
          const suppliers = master.suppliers.map((item) => ({ ...item, masterId: item.id }));
          const drivers = master.drivers.map((item) => ({ ...item, masterId: item.id, mobileNumber: item.number }));
          const sameContact = (first, second) => first.name.toLowerCase() === second.name.toLowerCase() &&
            (first.number ?? first.purchasePhone ?? first.mobileNumber)?.slice(-10) ===
            (second.number ?? second.purchasePhone ?? second.mobileNumber)?.slice(-10);
          contacts.suppliers = [...suppliers, ...contacts.suppliers.filter((item) => !suppliers.some((saved) => sameContact(saved, item)))];
          contacts.drivers = [...drivers, ...contacts.drivers];
        } catch (failure) {
          if (active) setDriversError('Could not load master contacts. ' + failure.message);
        }
        if (active) {
          setDrivers(contacts.drivers);
          setParty((current) => current.masterId && !contacts.suppliers.some((item) => item.id === current.selection)
            ? { ...current, selection: 'external' } : current);
          setSuppliers(contacts.suppliers);
          setDriver((current) => current.selection && current.selection !== 'external' &&
            !contacts.drivers.some((item) => item.id === current.selection) ? { ...current, selection: 'external' } : current);
        }
      })
      .finally(() => {
        if (active) setDriversLoading(false);
      });
    return () => { active = false; };
  }, [api, admin, purchase]);

  function chooseDriver(selection) {
    const member = drivers.find((item) => item.id === selection);
    setDriver({ selection, masterId: member?.masterId, name: member?.name ?? '', number: member?.purchasePhone || member?.mobileNumber || '', vehicle: member?.vehicle ?? '' });
  }

  function chooseSupplier(selection) {
    const supplier = suppliers.find((item) => item.id === selection);
    setParty({ selection, masterId: supplier?.masterId, name: supplier?.name ?? '', number: supplier?.number ?? '', address: supplier?.address ?? '' });
  }

  function updateHiddenContacts(next) {
    setHiddenContacts(next);
    try {
      window.localStorage.setItem('bery-biz:hidden-purchase-contacts', JSON.stringify(next));
    } catch {
      // Contact visibility remains available while this form is open.
    }
  }

  function hideContact(selection, clear) {
    updateHiddenContacts([...hiddenContacts, selection]);
    clear?.('');
  }

  function changeLine(key, field, value) {
    setSelectionError('');
    const defaults = field === 'productId' ? { unit: data.products.find((product) => product.id === value)?.unit ?? '' } : {};
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...defaults, [field]: value } : line));
  }

  async function submit(event) {
    event.preventDefault();
    if (purchase && (!party.selection || !driver.selection)) {
      setSelectionError('Select or add a supplier and a driver.');
      return;
    }
    if (purchase && !paymentMode) {
      setSelectionError('Select a payment mode.');
      return;
    }
    if (purchase && paymentMode !== 'Credit') {
      if (accountId === '__new__') {
        if (!newAccount.name.trim() || (newAccount.type === 'Personal Bank' && !newAccount.partner?.trim())) {
          setSelectionError('Enter an account name (and partner name for Personal Bank).');
          return;
        }
      } else if (paymentAccounts.length > 0 && !accountId) {
        setSelectionError('Select or add an account for the supplier payment.');
        return;
      }
    }
    if (!purchase && !reason) {
      setSelectionError('Select a stock-out reason.');
      return;
    }
    if (lines.some((line) => !line.productId)) {
      setSelectionError('Select a product for each line.');
      return;
    }
    setPhotoError('');
    let photo;
    if (file) {
      setReading(true);
      try {
        photo = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } catch {
        setPhotoError('The bill photo could not be read. Choose the file again.');
        return;
      } finally {
        setReading(false);
      }
    }
    await onSave({ id, lines: lines.map(({ key, ...line }) => line), ...(purchase
      ? { party, driver: { name: driver.name, number: driver.number, vehicle: driver.vehicle,
        masterId: driver.masterId, memberId: drivers.find((item) => item.id === driver.selection)?.memberId }, address, paymentMode,
      ...(accountId === '__new__'
        ? { newAccount: { name: newAccount.name.trim(), type: newAccount.type, partner: (newAccount.partner ?? '').trim() } }
        : { accountId }),
      photo, keepPhoto }
      : { reason, note }) });
  }

  return <form onSubmit={submit}>
    <div className="dialog-body material-form">
      {purchase ? <>
        <div className="fields">
          <ContactFields title="Party / supplier" details={party}
            onCancelName={() => chooseSupplier('')}
            onChange={(field, value) => setParty((current) => ({ ...current, [field]: value }))}
            namePicker={<><SelectField label="Supplier name" value={party.selection} onChange={chooseSupplier} disabled={driversLoading || pending}
              onClear={() => chooseSupplier('')}
              placeholder={driversLoading ? 'Loading suppliers...' : 'Select a supplier'}
              choices={[...suppliers.filter((item) => !hiddenContacts.includes(item.id)).map((item) => ({
                ...item, onRemove: item.masterId ? undefined : () => hideContact(item.id, item.id === party.selection ? chooseSupplier : undefined),
              })), { id: 'external', name: '+ New supplier' }]} />
            </>} />
          <ContactFields title="Driver" details={driver} driver
            onCancelName={() => chooseDriver('')}
            onChange={(field, value) => setDriver((current) => ({ ...current, [field]: value }))}
            namePicker={<>
              <SelectField label="Driver name" value={driver.selection} onChange={chooseDriver} disabled={driversLoading || pending}
                onClear={() => chooseDriver('')}
                placeholder={driversLoading ? 'Loading drivers...' : 'Select a driver'}
                choices={[...drivers.filter((item) => !hiddenContacts.includes(item.id) || item.id === driver.selection).map((item) => ({
                  ...item, onRemove: item.masterId ? undefined : () => hideContact(item.id, item.id === driver.selection ? chooseDriver : undefined),
                })), { id: 'external', name: '+ New driver' }]} />
              {driversError && <p className="error" role="alert">{driversError}</p>}
            </>} />
          <label>Delivery address<input required maxLength="350" value={address} onChange={(event) => setAddress(event.target.value)} /></label>
          <Dropdown label="Payment mode" placeholder="Select a payment mode" value={paymentMode} disabled={pending}
            options={data.paymentModes.map((mode) => ({ value: mode, label: mode }))}
            onChange={(mode) => { setPaymentMode(mode); setSelectionError(''); }} />
          {paymentMode && paymentMode !== 'Credit' && <>
            {accountId === '__new__' ? <div className="contact-name-entry">
              <label>Payment account
                <span className="dropdown-control">
                  <input required maxLength="100" autoComplete="off" placeholder={paymentMode === 'Cash' ? 'e.g. Cash' : 'e.g. Company Bank'}
                    value={newAccount.name} onChange={(event) => {
                      setSelectionError('');
                      setNewAccount((current) => ({ ...current, name: event.target.value }));
                    }} />
                  <button type="button" className="dropdown-clear" aria-label="Back to saved accounts"
                    title="Back to saved accounts" onClick={() => { setAccountId(''); setSelectionError(''); }}>&times;</button>
                </span>
              </label>
              <Dropdown label="Account type" value={newAccount.type} disabled={pending}
                options={['Cash', 'Company Bank', 'Personal Bank'].map((type) => ({ value: type, label: type }))}
                onChange={(type) => setNewAccount((current) => ({ ...current, type }))} />
              {newAccount.type === 'Personal Bank' && <label>Partner name
                <input required maxLength="100" value={newAccount.partner ?? ''}
                  onChange={(event) => setNewAccount((current) => ({ ...current, partner: event.target.value }))} />
              </label>}
            </div> : <Dropdown label="Payment account" value={accountId} disabled={pending}
              placeholder={paymentAccounts.length ? 'Select account' : 'Select or add an account'}
              options={[...paymentAccounts.map(({ id, name }) => ({ value: id, label: name })), { value: '__new__', label: '+ New account' }]}
              onChange={(value) => {
                setAccountId(value);
                setSelectionError('');
                if (value === '__new__' && !newAccount.name) {
                  setNewAccount((current) => ({ ...current, type: paymentMode === 'Cash' ? 'Cash' : 'Company Bank' }));
                }
              }} />}
            {accountError && <p role="alert" className="error">{accountError}</p>}
          </>}
        </div>
        {hiddenContacts.length > 0 && <button type="button" className="contact-picker-hide" disabled={pending}
          onClick={() => updateHiddenContacts([])}>Restore hidden contacts</button>}
      </> : <div className="fields">
        <SelectField label="Reason" placeholder="Select a reason" choices={data.usageReasons} value={reason} onChange={setReason} />
        <label>Reference / note<input maxLength="350" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      </div>}
      <fieldset className="material-lines"><legend>{purchase ? 'Purchase items' : 'Products'}</legend>
        {lines.map((line, index) => {
          const product = data.products.find((item) => item.id === line.productId);
          const choices = unitGroups.find((group) => group.includes(product?.unit)) ?? [];
          const step = line.unit === 'Nos' || (line.unit !== product?.unit && ['Gram', 'ML'].includes(line.unit)) ? '1' : '.001';
          const stockQuantity = product && product.quantity * (unitScale[product.unit] ?? 1) / (unitScale[line.unit] ?? 1);
          const stockHintId = 'stock-available-' + line.key;
          return <div className="material-line" key={line.key}>
            <Dropdown label="Product" placeholder="Select a product" value={line.productId} disabled={pending}
              options={data.products.map((item) => ({ value: item.id, label: item.name }))}
              onChange={(value) => changeLine(line.key, 'productId', value)} />
            <Dropdown label="Unit" placeholder="Select a unit" value={line.unit} disabled={!product || pending || choices.length === 1 || !data.unitConversion}
              options={choices.map((unit) => ({ value: unit, label: unit }))}
              onChange={(value) => changeLine(line.key, 'unit', value)} />
            <label>Quantity
              <input required type="number" min={step} step={step} value={line.quantity}
                aria-describedby={!purchase && product ? stockHintId : undefined}
                onChange={(event) => changeLine(line.key, 'quantity', event.target.value)} />
            </label>
            {!purchase && product && <small className="material-stock-hint" id={stockHintId}>
              In stock: <strong>{number.format(stockQuantity)} {line.unit || product.unit}</strong>
            </small>}
            {purchase && <>
              <label>Rate per {line.unit || 'unit'} (₹)<input required type="number" min="0" step=".01" value={line.rate} onChange={(event) => changeLine(line.key, 'rate', event.target.value)} /></label>
              <ExpiryCalendar value={line.expiry} disabled={pending} onChange={(value) => changeLine(line.key, 'expiry', value)} />
            </>}
            {lines.length > 1 && <IconActionButton action="delete" label={'Remove product line ' + (index + 1)} disabled={pending} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} />}
          </div>;
        })}
        <button type="button" disabled={pending || lines.length >= 50} onClick={() => setLines((current) => [...current, { ...blankLine, key: crypto.randomUUID() }])}>+ Add product line</button>
        {selectionError && <p className="error" role="alert">{selectionError}</p>}
      </fieldset>
      {purchase && <BillPhoto file={file} onChange={setFile} disabled={pending} />}
      {entry?.hasPhoto && !file && <div className="actions">
        <a href={apiUrl('/api/materials/purchases/' + entry.id + '/photo')} target="_blank" rel="noreferrer">View existing bill</a>
        <label className="check"><input type="checkbox" checked={keepPhoto} onChange={(event) => setKeepPhoto(event.target.checked)} /> Keep existing bill</label>
      </div>}
      {photoError && <p className="error" role="alert">{photoError}</p>}
    </div>
    <div className="actions dialog-footer">
      {purchase && <div className="material-total"><span>Purchase total</span><strong>{money.format(total)}</strong></div>}
      <button type="button" disabled={pending} onClick={onClose}>Cancel</button>
      <button type="submit" className="primary" disabled={pending}>{pending ? 'Saving...' : entry ? 'Save changes' : purchase ? 'Record purchase' : 'Record stock out'}</button>
    </div>
  </form>;
}

const ledgerKindLabel = { purchase: 'Purchase', production: 'Production batch', usage: 'Manual stock out' };

function Ledger({ api, product, onEdit, onDelete }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api('materials/products/' + product.id + '/ledger')
      .then((rows) => { if (active) setResult(rows); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, product.id]);
  const received = result ? result.reduce((sum, row) => sum + Math.max(0, row.quantity), 0) : 0;
  const stockOut = result ? result.reduce((sum, row) => sum + Math.max(0, -row.quantity), 0) : 0;
  const currentBalance = result?.[0]?.balance ?? product.quantity ?? 0;
  const showActions = Boolean(onEdit || onDelete);

  return <div className="dialog-body material-ledger-body">
    {error ? <p className="error" role="alert">{error}</p> : !result ? <p role="status">Loading ledger…</p> :
      !result.length ? <p className="muted">No stock movements yet.</p> : <>
        <div className="material-ledger-summary">
          <div><span>Total received</span><strong className="is-in">+{number.format(received)} {product.unit}</strong></div>
          <div><span>Total stock out</span><strong className="is-out">-{number.format(stockOut)} {product.unit}</strong></div>
          <div><span>Current in stock</span><strong>{number.format(currentBalance)} {product.unit}</strong></div>
        </div>
        <div className="material-table-wrap">
          <table className="material-table material-ledger-table">
            <thead><tr><th>Date</th><th>Movement &amp; destination</th><th>Recorded by</th><th>Change</th><th>Balance</th>
              {showActions && <th>Actions</th>}</tr></thead>
            <tbody>{result.map((row) => {
              const kind = row.kind ?? (row.usageId ? 'usage' : row.quantity > 0 ? 'purchase' : 'production');
              const destination = row.destination || (kind === 'usage' ? `Reason: ${row.reason}` : row.reason);
              return <tr key={row.id}>
                <td className="material-ledger-date">
                  <strong>{formatMaterialDate(row.date)}</strong>
                  <small>{timeLabel.format(new Date(row.date))}</small>
                </td>
                <td className="material-ledger-detail">
                  <span className="material-ledger-badge" data-kind={kind}>{ledgerKindLabel[kind] ?? row.reason}</span>
                  <strong>{destination}</strong>
                  {row.note && <small>Note: {row.note}</small>}
                </td>
                <td className="material-ledger-actor">{row.actor}</td>
                <td><span className={row.quantity > 0 ? 'material-ledger-change is-in' : 'material-ledger-change is-out'}>
                  {row.quantity > 0 ? '+' : ''}{number.format(row.quantity)} {product.unit}
                </span></td>
                <td className="material-ledger-balance"><strong>{number.format(row.balance)} {product.unit}</strong></td>
                {showActions && <td className="material-ledger-actions">{row.usageId && <MaterialActions label="stock-out entry"
                  onEdit={onEdit ? () => onEdit(row.usageId) : undefined}
                  onDelete={onDelete ? () => onDelete(row.usageId) : undefined} />}</td>}
              </tr>;
            })}</tbody>
          </table>
        </div>
      </>}
  </div>;
}

export function purchaseTotal(entry) {
  return entry.lines.reduce((sum, line) => sum + Math.round(line.quantity * line.rate * 100), 0) / 100;
}

function displayBatchNumber(index, suppliedNumber) {
  return suppliedNumber || (index >= 0 ? 'Batch ' + String(index + 1).padStart(3, '0') : '—');
}

async function readStockWithExpiry(api) {
  const stock = await api('materials');
  const missing = stock.products.filter((product) => (product.hasStockHistory ?? product.quantity > 0) && !Array.isArray(product.batches));
  if (!missing.length) return stock;

  // Older stock APIs omit expiry dates outside the alert window. Rebuild the remaining FIFO lots from receipts.
  const remaining = new Map(missing.map((product) => [product.id, Math.round(product.quantity * 1000)]));
  const receipts = [];
  let before;
  do {
    const page = await api('materials/purchases' + (before ? '?before=' + before : ''));
    receipts.push(...page.entries);
    before = page.nextBefore;
  } while (before);

  receipts.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || b.revision - a.revision);
  const expiryByProduct = new Map();
  const batches = new Map(missing.map((product) => [product.id, []]));
  for (const receipt of receipts) {
    for (const [index, line] of [...receipt.lines.entries()].reverse()) {
      if (!batches.has(line.productId) || !line.delta) continue;
      const available = remaining.get(line.productId);
      const left = Math.min(available, line.delta);
      remaining.set(line.productId, available - left);
      batches.get(line.productId).push({
        id: receipt.id + '-' + index, date: receipt.date, expiry: line.expiry, batchNumber: line.batchNumber,
        received: line.delta / 1000, remaining: left / 1000,
      });
      const previous = expiryByProduct.get(line.productId);
      if (left && line.expiry && (!previous || line.expiry < previous)) expiryByProduct.set(line.productId, line.expiry);
    }
  }

  const urgent = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'Asia/Kolkata' })
    .format(Date.now() + 7 * 86400000);
  return { ...stock, products: stock.products.map((product) => {
    if (!remaining.has(product.id)) return product;
    const earliestExpiry = expiryByProduct.get(product.id) ?? null;
    const productBatches = batches.get(product.id);
    return {
      ...product, batches: [...productBatches].reverse(),
      received: product.received ?? productBatches.reduce((sum, batch) => sum + batch.received, 0),
      used: product.used ?? productBatches.reduce((sum, batch) => sum + batch.received - batch.remaining, 0),
      earliestExpiry, expiryUrgent: Boolean(earliestExpiry && earliestExpiry <= urgent),
    };
  }) };
}

function PurchaseDetails({ entry, products }) {
  return <div className="dialog-body material-purchase-details">
    <dl>
      <div><dt>Date</dt><dd>{formatMaterialDate(entry.date)} &middot; {timeLabel.format(new Date(entry.date))}</dd></div>
      {entry.actor && <div><dt>Recorded by</dt><dd>{entry.actor}</dd></div>}
      <div><dt>Supplier</dt><dd>{entry.party.name}<small>{entry.party.number}</small><small>{entry.party.address}</small></dd></div>
      <div><dt>Driver</dt><dd>{entry.driver.name}<small>{entry.driver.number}</small><small>Vehicle {entry.driver.vehicle}</small></dd></div>
      <div><dt>Delivery address</dt><dd>{entry.address}</dd></div>
      <div><dt>Payment mode</dt><dd>{entry.paymentMode}</dd></div>
    </dl>
    <div className="material-table-wrap">
      <table className="material-table">
        <thead><tr><th>Product</th><th>Quantity</th><th>Rate</th><th>Expiry</th></tr></thead>
        <tbody>{entry.lines.map((line, index) => <tr key={index}>
          <td>{line.name}<small>{displayBatchNumber(
            products.find((product) => product.id === line.productId)?.batches?.findIndex((batch) => batch.id === entry.id + '-' + index) ?? -1,
            line.batchNumber,
          )}</small></td><td>{number.format(line.quantity)} {line.unit}</td>
          <td>{money.format(line.rate)} per {line.unit}</td>
          <td>{line.expiry ? formatMaterialDate(line.expiry) : '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="heading">
      <strong>Total {money.format(purchaseTotal(entry))}</strong>
      {entry.hasPhoto && <a href={apiUrl('/api/materials/purchases/' + entry.id + '/photo')} target="_blank" rel="noreferrer">View bill photo</a>}
    </div>
  </div>;
}

function Purchases({ api, canEdit, canDelete, onOpen, onRemove }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [expandedPurchase, setExpandedPurchase] = useState(null);
  useEffect(() => {
    let active = true;
    api('materials/purchases').then((rows) => { if (active) setResult(rows); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api]);
  async function loadOlder() {
    setError('');
    setLoadingOlder(true);
    try {
      const next = await api('materials/purchases?before=' + result.nextBefore);
      setResult((current) => ({ entries: [...current.entries, ...next.entries], nextBefore: next.nextBefore }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoadingOlder(false);
    }
  }
  if (!result && error) return <p className="error" role="alert">{error}</p>;
  if (!result) return <p role="status">Loading purchases…</p>;
  if (!result.entries.length) return <p className="card muted">No purchases recorded yet.</p>;
  return <section className="card material-receipts" aria-label="Purchase history">
    <div className="material-table-wrap">
      <table className="material-table material-purchases-table" role="table">
        <thead><tr>
          <th>Purchase date</th><th>Supplier</th><th>Item</th><th>Quantity</th><th>Rate</th><th>Item total</th><th>Bill total</th><th>Bill actions</th>
        </tr></thead>
        {result.entries.map((item) => {
          const hasMultipleLines = item.lines.length > 1;
          const expanded = expandedPurchase === item.id;
          const rowSpan = hasMultipleLines && expanded ? item.lines.length + 1 : 1;
          const rows = hasMultipleLines ? [null, ...(expanded ? item.lines : [])] : item.lines;
          return <tbody key={item.id} role="rowgroup">
          {rows.map((line, index) => <tr key={index} role="row">
            {index === 0 && <>
              <td role="cell" rowSpan={rowSpan} data-label="Date">{formatMaterialDate(item.date)}</td>
              <td role="cell" rowSpan={rowSpan} data-label="Supplier"><strong>{item.party.name}</strong></td>
            </>}
            {line ? <>
            <td role="cell" data-label="Item">{line.name}</td>
            <td role="cell" data-label="Quantity">{number.format(line.quantity)} {line.unit}</td>
            <td role="cell" data-label="Rate">{money.format(line.rate)} per {line.unit}</td>
            <td role="cell" data-label="Item total"><strong>{money.format(purchaseTotal({ lines: [line] }))}</strong></td>
            </> : <td role="cell" colSpan={4} className="material-purchase-toggle-cell">
              <button type="button" className="material-purchase-toggle" aria-expanded={expanded}
                onClick={() => setExpandedPurchase(expanded ? null : item.id)}>
                {expanded ? 'Hide' : 'Show'} {item.lines.length} items
                <span className="dropdown-chevron" aria-hidden="true" />
              </button>
            </td>}
            {index === 0 && <>
            <td role="cell" rowSpan={rowSpan} data-label="Bill total" className="material-purchase-total"><strong>{money.format(purchaseTotal(item))}</strong></td>
            <td role="cell" rowSpan={rowSpan} className="material-purchase-actions"><MaterialActions label={'purchase from ' + item.party.name}
              onView={() => onOpen('receipt', item)}
              onEdit={canEdit ? () => onOpen('purchase', item) : undefined}
              onDelete={canDelete ? () => onRemove('purchase', item) : undefined} /></td>
            </>}
          </tr>)}
          </tbody>;
        })}
      </table>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {result.nextBefore && <div className="material-receipt-body">
      <button disabled={loadingOlder} onClick={loadOlder}>Load earlier purchases</button>
    </div>}
  </section>;
}

function ProductGrid({ products, canEdit, canDelete, onOpen, onRemove }) {
  return <ul className="material-product-grid" aria-label="Products">
    {products.map((product) => <li className="material-product-card" key={product.id}>
      <div className="material-product-heading">
        <span className="material-product-category">{product.category}</span>
        <h3>{product.name}</h3>
      </div>
      <div className="material-product-footer">
        <dl className="material-product-stock">
          <div><dt>Unit</dt><dd>{product.unit}</dd></div>
          <div><dt>Minimum</dt><dd>{number.format(product.minimum)} {product.unit}</dd></div>
        </dl>
        {(canEdit || canDelete) && <MaterialActions label={product.name}
          onEdit={canEdit ? () => onOpen('product', product) : undefined}
          onDelete={canDelete ? () => onRemove('product', product) : undefined} />}
      </div>
    </li>)}
  </ul>;
}

export default function Materials({ api, Dialog, actions, admin }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState(() => readView('materials-tab', ['products', 'purchases', 'stock'], 'products'));
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [expandedStock, setExpandedStock] = useState(() => new Set());
  const [dialog, setDialog] = useState(null);
  const purchaseDraft = useRef(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const canDelete = admin || actions.includes('delete');

  useEffect(() => {
    let active = true;
    readStockWithExpiry(api)
      .then((result) => { if (active) { setData(result); setLoadError(''); } })
      .catch((failure) => { if (active) setLoadError(failure.message); });
    return () => { active = false; };
  }, [api, revision]);

  function open(type, product) {
    setFormError('');
    setDialog({ type, product });
  }

  async function stockPurchase(batch, action) {
    if (saving) return;
    const separator = batch.id.lastIndexOf('-');
    const id = batch.id.slice(0, separator);
    const index = Number(batch.id.slice(separator + 1));
    setSaving(true);
    try {
      let before;
      do {
        const page = await api('materials/purchases' + (before ? '?before=' + before : ''));
        const entry = page.entries.find((item) => item.id === id);
        if (entry?.lines[index]) {
          if (action === 'edit') open('purchase', entry);
          else await remove('purchase', entry);
          return;
        }
        before = page.nextBefore;
      } while (before);
      setNotice('This purchase item has changed. Reloading stock.');
      setRevision((value) => value + 1);
    } catch (failure) {
      setNotice(failure.message);
    } finally {
      setSaving(false);
    }
  }

  function chooseStockPurchase(product, action) {
    const byPurchase = new Map();
    for (const batch of product.batches) {
      const id = batch.id.slice(0, batch.id.lastIndexOf('-'));
      const current = byPurchase.get(id);
      byPurchase.set(id, current ? { ...current, received: current.received + batch.received } : batch);
    }
    const batches = [...byPurchase.values()];
    if (batches.length === 1) return stockPurchase(batches[0], action);
    setFormError('');
    setDialog({ type: 'stock-purchase', product, action, batches });
  }

  async function save(path, method, payload) {
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      const result = await api('materials/' + path, method, payload);
      if (path === 'purchases' && method === 'POST') purchaseDraft.current = null;
      setDialog(null);
      setNotice(result?.warning ?? (dialog.type === 'product' ? 'Product saved.' : 'Stock updated.'));
      setRevision((value) => value + 1);
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  function remove(type, item) {
    if (saving) return;
    setFormError('');
    setDialog({ type: 'delete-record', recordType: type, item });
  }

  async function editUsage(id) {
    setFormError('');
    try {
      const entry = await api('materials/usage/' + encodeURIComponent(id));
      setDialog({ type: 'usage', product: entry });
    } catch (failure) {
      setFormError(failure.message);
    }
  }

  const allProducts = data?.products ?? [];
  const products = allProducts.filter((product) => !product.archived);
  const categories = [...new Set(products.map((product) => product.category))].sort((a, b) => a.localeCompare(b));
  const stock = allProducts.filter((product) => product.hasStockHistory ?? (product.quantity > 0));
  const available = stock.filter((product) => product.quantity > 0);
  const low = stock.filter((product) => product.lowStock && !product.outOfStock).length;
  const outOfStock = stock.filter((product) => product.outOfStock).length;
  const expiry = stock.reduce((count, product) => count + product.expiryLots.length, 0);
  const visible = (tab === 'stock' ? stock : products).filter((product) =>
    (tab !== 'products' || !category || product.category === category) &&
    (product.name + ' ' + product.category).toLowerCase().includes(query.trim().toLowerCase()));
  if (tab === 'products') visible.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const close = () => setDialog(null);

  return <>
    <PageHeader title="Raw Material Purchase & Stock" />
    {notice && <p className="material-notice" role="status">{notice}</p>}
    {loadError && <p className="error" role="alert">{loadError} <button onClick={() => setRevision((value) => value + 1)}>Retry</button></p>}
    {!data && !loadError && <p role="status">Loading raw materials…</p>}
    {data && <>
      <div className="heading">
        <nav className="team-views" aria-label="Raw material views">
          {['Products', 'Purchases', 'Stock'].map((label) => {
            const view = label.toLowerCase();
            return <button key={view} type="button" aria-pressed={tab === view}
              onClick={() => { setTab(view); saveView('materials-tab', view); setQuery(''); setNotice(''); }}>{label}</button>;
          })}
        </nav>
        {(canCreate || tab === 'stock' || (tab === 'purchases' && admin)) && <div className="actions">
          {tab === 'stock' && <button type="button" onClick={() => open('report')}>Raw stock report</button>}
          {tab === 'purchases' && admin && <button type="button" onClick={() => open('supplier-ledger')}>Supplier ledger</button>}
          {canCreate && tab === 'products' && <button className="primary" onClick={() => open('product')}>+ Product</button>}
          {canCreate && tab === 'purchases' && <button className="primary" disabled={!products.length} onClick={() => open('purchase')}>+ Purchase</button>}
          {canCreate && tab === 'stock' && <button className="primary" disabled={!available.length} onClick={() => open('usage')}>Stock out</button>}
        </div>}
      </div>
      {tab === 'stock' && <>
      <section className="stats material-stats" aria-label="Stock overview">
        <article><span>Products tracked</span><strong>{stock.length}</strong></article>
        <article className={outOfStock ? 'material-low-summary' : ''}><span>Out of stock</span><strong>{outOfStock}</strong></article>
        <article className={low ? 'material-low-summary' : ''}><span>Below minimum stock</span><strong>{low}</strong></article>
        <article className={expiry ? 'material-expiry-summary' : ''}><span>Expired or due within {data.expiryDays} days</span><strong>{expiry} {expiry === 1 ? 'batch' : 'batches'}</strong></article>
      </section>
      {!data.telegramConfigured && stock.some((product) => product.lowStock) && <p className="muted material-telegram">Telegram low-stock alerts are awaiting bot configuration.</p>}
      </>}
      {tab === 'purchases' ? <Purchases key={revision} api={api} canEdit={canEdit} canDelete={canDelete}
        onOpen={open} onRemove={remove} /> :
        <section className="card material-stock" aria-labelledby="material-stock-title">
          <div className="material-stock-heading">
            <h2 id="material-stock-title">{tab === 'products' ? 'Product master' : 'Live stock'}</h2>
            <div className="material-product-filters">
              {tab === 'products' && <SelectField ariaLabel="Filter by category" value={category} onChange={setCategory}
                choices={[{ id: '', name: 'All categories' }, ...categories]} />}
              <input type="search" aria-label="Search products or categories" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
          </div>
          {!visible.length ? <p className="muted">{query.trim() || (tab === 'products' && category) ? 'No matching products.'
            : tab === 'products' ? 'No products added yet.' : 'Stock appears here after the first purchase.'}</p>
            : tab === 'products' ? <ProductGrid products={visible} canEdit={canEdit} canDelete={canDelete} onOpen={open} onRemove={remove} />
            : <div className="material-table-wrap"><table className="material-table material-live-stock" role="table">
              <thead><tr><th>Product</th><th>Received</th><th>Stock out</th><th>In stock</th><th>Minimum</th><th>Expiry date</th><th>Alerts</th><th>Actions</th></tr></thead>
              {visible.map((product) => <tbody key={product.id} role="rowgroup">
              <tr className="material-stock-summary" role="row" data-expanded={expandedStock.has(product.id)}>
                <td role="cell" className="material-stock-product"><button type="button" className="material-batch-toggle" aria-expanded={expandedStock.has(product.id)}
                  aria-controls={'stock-batches-' + product.id}
                  onClick={() => setExpandedStock((current) => {
                    const next = new Set(current);
                    if (next.has(product.id)) next.delete(product.id);
                    else next.add(product.id);
                    return next;
                  })}>
                  <span className="material-batch-chevron" aria-hidden="true" />
                  <span><strong>{product.name}</strong><small>{product.category} &middot; {product.batches.length} {product.batches.length === 1 ? 'batch' : 'batches'}
                    {product.lastMovement && <> &middot; {product.lastMovement.reason} {formatMaterialDate(product.lastMovement.date)}</>}
                  </small></span>
                </button>
                </td>
                <td role="cell" data-label="Received">{product.received == null ? '—' : number.format(product.received) + ' ' + product.unit}</td>
                <td role="cell" data-label="Stock out">{product.used == null ? '—' : number.format(product.used) + ' ' + product.unit}</td>
                <td role="cell" data-label="In stock"><strong className="material-stock-balance">{number.format(product.quantity)} {product.unit}</strong></td>
                <td role="cell" data-label="Minimum">{number.format(product.minimum)} {product.unit}</td>
                <td role="cell" data-label="Expiry date">{product.earliestExpiry
                  ? <span className={product.expiryUrgent ? 'pill material-low-summary' : undefined}>{formatMaterialDate(product.earliestExpiry)}</span>
                  : '—'}</td>
                <td role="cell" data-label="Alerts"><div className="material-alerts">
                  {(product.outOfStock || product.lowStock) && <span className="pill material-low-summary">{product.outOfStock ? 'Out of stock' : 'Low stock'}</span>}
                  {!product.outOfStock && !product.lowStock && !product.expiryLots.length && <span className="pill enabled">No alerts</span>}
                  {product.expiryLots.map((lot, index) => <span className="pill material-expiry-summary" key={lot.id + '-' + index}>
                    {lot.expiresToday ? 'Expires today' : (lot.expired ? 'Expired ' : 'Expires ') + formatMaterialDate(lot.expiry)}
                    {' '}&middot; {number.format(lot.remaining)} {product.unit}
                  </span>)}
                </div></td>
                <td role="cell"><div className="material-stock-actions">
                  <button type="button" className="material-ledger-button" onClick={() => open('ledger', product)}>View ledger</button>
                  {product.batches.length > 0 && (canEdit || canDelete) && <MaterialActions label={'purchase for ' + product.name} disabled={saving}
                    onEdit={canEdit ? () => chooseStockPurchase(product, 'edit') : undefined}
                    onDelete={canDelete ? () => chooseStockPurchase(product, 'delete') : undefined} />}
                </div></td>
              </tr>
              <tr id={'stock-batches-' + product.id} hidden={!expandedStock.has(product.id)} className="material-batch-row">
                <td colSpan={8}>
                  <div className="material-batch-panel">
                    {product.batches.length ? <table className="material-table material-batches" aria-label={product.name + ' purchase batches'}>
                      <thead><tr><th>Batch number</th><th>Received on</th><th>Received</th><th>Stock out</th><th>Remaining</th><th>Expiry date</th>
                        {(canEdit || canDelete) && <th>Actions</th>}</tr></thead>
                      <tbody>{product.batches.map((batch, index) => <tr key={batch.id}>
                        <td><strong>{displayBatchNumber(index, batch.batchNumber)}</strong></td>
                        <td>{formatMaterialDate(batch.date)}</td>
                        <td>{number.format(batch.received)} {product.unit}</td>
                        <td>{number.format(batch.received - batch.remaining)} {product.unit}</td>
                        <td><strong>{number.format(batch.remaining)} {product.unit}</strong></td>
                        <td>{batch.expiry ? <span className={batch.remaining > 0 && product.expiryUrgent && batch.expiry === product.earliestExpiry
                          ? 'pill material-low-summary' : undefined}>{formatMaterialDate(batch.expiry)}</span> : '—'}</td>
                        {(canEdit || canDelete) && <td><MaterialActions label={'whole purchase for ' + product.name}
                          onEdit={canEdit ? () => stockPurchase(batch, 'edit') : undefined}
                          onDelete={canDelete ? () => stockPurchase(batch, 'delete') : undefined} /></td>}
                      </tr>)}</tbody>
                    </table> : <p className="muted">No purchase batches recorded.</p>}
                  </div>
                </td>
              </tr>
              </tbody>)}
            </table></div>}
        </section>}
      {dialog && <Dialog className={dialog.type === 'purchase' ? 'material-purchase-dialog' : dialog.type === 'usage' ? 'material-usage-dialog'
        : dialog.type === 'ledger' ? 'material-ledger-dialog'
        : ['product', 'stock-purchase'].includes(dialog.type) ? 'material-product-dialog' : dialog.type === 'report' ? 'raw-stock-report' : undefined}
        title={dialog.type === 'supplier-ledger' ? 'Supplier Ledger' : dialog.type === 'report' ? 'Raw Stock Report' : dialog.type === 'receipt' ? 'Purchase details' : dialog.type === 'ledger' ? dialog.product.name + ' ledger'
        : dialog.type === 'product' ? dialog.product ? 'Edit product' : 'Add product'
        : dialog.type === 'stock-purchase' ? 'Choose a purchase to ' + dialog.action
        : dialog.type === 'delete-record' ? 'Delete ' + (dialog.recordType === 'usage' ? 'stock-out entry' : dialog.recordType) + '?'
        : dialog.type === 'purchase' ? dialog.product ? 'Edit purchase' : 'New raw material purchase'
          : dialog.product ? 'Edit stock out' : 'Record stock out'} busy={saving} onDismiss={close}>
        {formError && <p className="error dialog-error" role="alert">{formError}</p>}
        {dialog.type === 'report' ? <RawStockReport api={api} products={allProducts} />
          : dialog.type === 'supplier-ledger' ? <SupplierLedger api={api} />
          : dialog.type === 'receipt' ? <PurchaseDetails entry={dialog.product} products={allProducts} />
          : dialog.type === 'ledger' ? <Ledger api={api} product={dialog.product}
            onEdit={canEdit ? editUsage : undefined} onDelete={canDelete ? (id) => remove('usage', { id }) : undefined} />
          : dialog.type === 'delete-record' ? <form onSubmit={(event) => {
            event.preventDefault();
            const { recordType, item } = dialog;
            const path = { product: 'products', purchase: 'purchases', usage: 'usage' }[recordType];
            save(path + '/' + encodeURIComponent(item.id), 'DELETE', recordType === 'product' ? undefined : { id: crypto.randomUUID() });
          }}>
            <div className="dialog-body"><p>{dialog.recordType === 'product'
              ? 'Remove ' + dialog.item.name + ' from Product Master? Existing stock and purchase history stay available.'
              : 'Delete this entire stock entry? Stock balances will be recalculated.'}</p></div>
            <footer className="dialog-footer actions">
              <button type="button" autoFocus disabled={saving} onClick={close}>Cancel</button>
              <IconActionButton type="submit" action="delete" label="Delete record" disabled={saving} aria-busy={saving} />
            </footer>
          </form>
          : dialog.type === 'stock-purchase' ? <div className="dialog-body">
            <p className="muted">{dialog.product.name}. The action applies to the entire purchase bill.</p>
            {dialog.batches.map((batch, index) => <button key={batch.id} type="button" onClick={() => {
              close();
              stockPurchase(batch, dialog.action);
            }}>{formatMaterialDate(batch.date)} · {displayBatchNumber(index, batch.batchNumber)} · {number.format(batch.received)} {dialog.product.unit}</button>)}
          </div>
          : dialog.type === 'product' ? <ProductForm data={data} product={dialog.product} saving={saving} onClose={close}
            onSave={(payload) => save(dialog.product ? 'products/' + dialog.product.id : 'products', dialog.product ? 'PATCH' : 'POST', payload)} />
          : <MovementForm api={api} admin={admin} data={{ ...data, products: dialog.type === 'usage' && !dialog.product ? available
              : allProducts.filter((product) => !product.archived || dialog.product?.lines.some((line) => line.productId === product.id)) }}
            purchase={dialog.type === 'purchase'} entry={dialog.product} saving={saving} onClose={close}
            draftRef={dialog.type === 'purchase' && !dialog.product ? purchaseDraft : undefined}
            onSave={(payload) => save(dialog.type === 'usage' ? dialog.product ? 'usage/' + encodeURIComponent(dialog.product.id) : 'usage'
              : dialog.product ? 'purchases/' + dialog.product.id : 'purchases',
              dialog.product ? 'PATCH' : 'POST', payload)} />}
      </Dialog>}
    </>}
  </>;
}
