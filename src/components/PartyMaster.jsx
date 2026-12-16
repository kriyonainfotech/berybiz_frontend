import PageHeader from './PageHeader.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useState } from 'react';
import TeamDialog from './TeamDialog.jsx';
import { formatMaterialDate } from './materialDate.js';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { readView, saveView } from '../viewStorage.js';
import Dropdown from './Dropdown.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import './PartyMaster.css';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const newRecord = { name: '', number: '', address: '', gst: '', type: 'Supplier', category: '', vehicle: '' };
const newEntry = { type: 'Bill', amount: '', note: '', paid: false, accountId: '' };
const options = (values) => values.map((value) => ({ value, label: value }));

function MasterDialog({ title, busy, onCancel, onSubmit, saveLabel, error, destructive = false, children }) {

  return <TeamDialog title={title} className="team-member-dialog" busy={busy} onDismiss={onCancel}>
    <form onSubmit={onSubmit}>
      <div className="dialog-body">
        {error && <p className="error" role="alert">{error}</p>}
        <fieldset disabled={busy} className="master-fields">{children}</fieldset>
      </div>
      <footer className="dialog-footer">
        <button type="button" autoFocus={destructive} disabled={busy} onClick={onCancel}>Cancel</button>
        {destructive ? <IconActionButton action="delete" type="submit" label={saveLabel} disabled={busy} aria-busy={busy} /> :
          <button className="primary" type="submit" disabled={busy}>{busy ? 'Saving...' : saveLabel}</button>}
      </footer>
    </form>
  </TeamDialog>;
}

function Ledger({ api, party, onClose }) {
  const [ledger, setLedger] = useState(null);
  const [entry, setEntry] = useState(null);
  const [deletingEntry, setDeletingEntry] = useState(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [entryError, setEntryError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = 'parties/ledger/' + party.id;

  useEffect(() => {
    let active = true;
    api(path).then((result) => { if (active) setLedger(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, path, revision]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setEntryError('');
    try {
      await api(entry.editing ? path + '/' + encodeURIComponent(entry.id) : path, entry.editing ? 'PUT' : 'POST', entry);
      setEntry(null);
      setRevision((value) => value + 1);
    } catch (failure) { setEntryError(failure.message); }
    finally { setBusy(false); }
  }

  function change(field, value) {
    setEntry((current) => ({ ...current, [field]: value }));
  }

  async function removeEntry(event) {
    event.preventDefault();
    setBusy(true);
    setEntryError('');
    try {
      await api(path + '/' + encodeURIComponent(deletingEntry.id), 'DELETE');
      setDeletingEntry(null);
      setRevision((value) => value + 1);
    } catch (failure) { setEntryError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    <TeamDialog title={party.name + ' ledger'} className="team-member-dialog party-ledger-dialog" busy={busy} onDismiss={onClose}>
      <div className="dialog-body">
    {error && <p className="error" role="alert">{error}</p>}
    {ledger && <>
      <div className="stats material-stats">
        <article><span>Supplier balance payable</span><strong>{money(ledger.balances.Purchase)}</strong></article>
        <article><span>Customer balance receivable</span><strong>{money(ledger.balances.Sale)}</strong></article>
      </div>
      <div className="material-table-wrap"><table className="material-table mobile-record-table">
        <thead><tr><th>Date</th><th>Side</th><th>Entry</th><th>Details</th><th>Amount</th><th>Running balance</th><th>Actions</th></tr></thead>
        <tbody>{ledger.rows.map((row) => <tr key={row.side + '-' + row.id}>
          <td className="mobile-record-title" data-label="Date">{formatMaterialDate(row.date)}</td>
          <td data-label="Side">{row.side}</td><td data-label="Entry">{row.type}</td>
          <td data-label="Details">{row.note || '-'}{row.type === 'Bill' && row.paid ? ' (Paid)' : ''}</td>
          <td data-label="Amount">{money(row.amount)}</td><td data-label="Running balance">{money(row.balance)}</td>
          <td data-label="Actions">{row.editable && <MaterialActions label={row.type + ' entry'} onEdit={() => {
            setEntryError('');
            setEntry({ ...newEntry, id: row.id, editing: true, side: row.side, type: row.type, amount: String(row.amount / 100),
              accountId: row.accountId ?? '', note: row.note ?? '', paid: row.paid === true });
          }} onDelete={() => { setEntryError(''); setDeletingEntry(row); }} />}</td>
        </tr>)}</tbody>
      </table></div>
      {!ledger.rows.length && <p className="muted">No transactions recorded for this party.</p>}
    </>}
    {!ledger && !error && <p role="status">Loading ledger...</p>}
      </div>
      <footer className="dialog-footer actions">
        <button type="button" disabled={busy} onClick={onClose}>Close</button>
        <button className="primary" type="button" disabled={busy || !ledger} onClick={() => {
      setEntryError('');
      setEntry({ ...newEntry, id: crypto.randomUUID(),
        side: party.type === 'Supplier' ? 'Purchase' : 'Sale', type: party.type === 'Supplier' ? 'Payment' : 'Bill' });
        }}>Record transaction</button>
      </footer>
    </TeamDialog>
    {deletingEntry && <MasterDialog title="Delete transaction?" busy={busy} error={entryError} destructive
      onCancel={() => setDeletingEntry(null)} onSubmit={removeEntry} saveLabel="Delete transaction">
      <p>Delete this {deletingEntry.type.toLowerCase()} of <strong>{money(deletingEntry.amount)}</strong> and recalculate the ledger?</p>
    </MasterDialog>}
    {entry && <MasterDialog title={entry.editing ? 'Edit transaction' : 'Record transaction'} busy={busy} error={entryError}
      onCancel={() => setEntry(null)} onSubmit={save} saveLabel="Save transaction">
        <Dropdown label="Side" value={entry.side} disabled={busy} onChange={(side) => {
          setEntry((current) => ({ ...current, side, type: side === 'Purchase' && current.type === 'Bill' ? 'Payment' : current.type }));
        }} options={options(party.type === 'Both' ? ['Purchase', 'Sale'] : [entry.side])} />
        <Dropdown label="Entry type" value={entry.type} disabled={busy} onChange={(value) => change('type', value)}
          options={options(entry.side === 'Sale' ? ['Bill', 'Payment', 'Return'] : ['Payment', 'Return'])} />
        <label>Amount (INR)<input type="number" required min="0.01" max="999999999.99" step="0.01" disabled={busy}
          value={entry.amount} onChange={(event) => change('amount', event.target.value)} /></label>
        <label>Bill number or note<input maxLength={350} value={entry.note} disabled={busy}
          onChange={(event) => change('note', event.target.value)} /></label>
        {entry.type === 'Bill' && <label className="panel-toggle"><input type="checkbox" checked={entry.paid} disabled={busy}
          onChange={(event) => change('paid', event.target.checked)} /> Paid in full</label>}
        {(entry.type === 'Payment' || (entry.type === 'Bill' && entry.paid)) &&
          <Dropdown label="Payment account" value={entry.accountId} disabled={busy || !ledger?.accounts?.length}
            placeholder={ledger?.accounts?.length ? 'Select account' : 'Add an account in Income, Expense & Accounts'}
            options={(ledger?.accounts ?? []).map(({ id, name }) => ({ value: id, label: name }))}
            onChange={(value) => change('accountId', value)} />}
      </MasterDialog>}
  </>;
}

function SalesReport({ api }) {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const [filters, setFilters] = useState({ from: '', to: '' });
  const [applied, setApplied] = useState(filters);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams(Object.entries(applied).filter(([, value]) => value));
    api('parties/sales-by-category' + (query.size ? '?' + query : ''))
      .then((result) => { if (active) setRows(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, applied]);

  function generate(event) {
    event.preventDefault();
    setRows(null);
    setError('');
    setApplied({ ...filters });
  }

  const loading = !rows && !error;
  const totals = rows?.reduce((total, row) => ({
    bills: total.bills + row.bills,
    amount: total.amount + row.amount,
    collected: total.collected + (row.collected ?? 0),
    returned: total.returned + (row.returned ?? 0),
  }), { bills: 0, amount: 0, collected: 0, returned: 0 });
  const period = applied.from || applied.to
    ? [applied.from && 'From ' + formatMaterialDate(applied.from), applied.to && 'To ' + formatMaterialDate(applied.to)].filter(Boolean).join(' · ')
    : 'All dates';

  return <section className="card material-stock master-sales">
    <div className="material-stock-heading"><h2>Sales by customer category</h2></div>
    <form className="master-report-filters" onSubmit={generate}>
      <fieldset className="master-fields" disabled={loading}>
        <ExpiryCalendar label="From" value={filters.from} max={filters.to || today} todayValue={today}
          disabled={loading} onChange={(from) => setFilters((current) => ({ ...current, from }))} />
        <ExpiryCalendar label="To" value={filters.to} min={filters.from} max={today} todayValue={today}
          disabled={loading} onChange={(to) => setFilters((current) => ({ ...current, to }))} />
      </fieldset>
      <button type="submit" className="primary" disabled={loading}>{loading ? 'Generating...' : 'Generate report'}</button>
    </form>
    {error ? <p className="error" role="alert">{error}</p> : !rows ? <p role="status">Loading sales...</p>
      : <>
        <div className="master-sales-summary">
          <dl>
            <div><dt>Gross billed sales</dt><dd>{money(totals.amount)}</dd></div>
            <div><dt>Collections received</dt><dd>{money(totals.collected)}</dd></div>
            <div><dt>Sales returns</dt><dd>{money(totals.returned)}</dd></div>
            <div><dt>Total bills</dt><dd>{totals.bills}</dd></div>
          </dl>
          <p className="muted">{period}</p>
        </div>
        {totals.bills === 0 && <p className="muted">No sales bills for this period.</p>}
        <div className="material-table-wrap master-sales-table"><table className="material-table">
          <thead><tr><th scope="col">Category</th><th scope="col">Bills</th><th scope="col">Gross billed sales</th>
            <th scope="col">Collections received</th><th scope="col">Sales returns</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.category}><th scope="row">{row.category}</th><td>{row.bills}</td>
            <td>{money(row.amount)}</td><td>{money(row.collected ?? 0)}</td><td>{money(row.returned ?? 0)}</td></tr>)}</tbody>
        </table></div>
        <div className="master-sales-cards">
          {rows.map((row) => <article className="master-sales-category" key={row.category}>
            <h3>{row.category}</h3>
            <dl>
              <div><dt>Bills</dt><dd>{row.bills}</dd></div>
              <div><dt>Gross billed sales</dt><dd>{money(row.amount)}</dd></div>
              <div><dt>Collections received</dt><dd>{money(row.collected ?? 0)}</dd></div>
              <div><dt>Sales returns</dt><dd>{money(row.returned ?? 0)}</dd></div>
            </dl>
          </article>)}
        </div>
      </>}
  </section>;
}

export default function PartyMaster({ api, admin, actions }) {
  const [tab, setTab] = useState(() => readView('parties-tab', admin ? ['parties', 'drivers', 'sales'] : ['parties', 'drivers'], 'parties'));
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [record, setRecord] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [party, setParty] = useState(null);
  const [error, setError] = useState('');
  const [recordError, setRecordError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const isParty = tab === 'parties';
  const singular = isParty ? 'party' : 'driver';
  const canCreate = admin || actions.includes('create');
  const canDelete = admin || actions.includes('delete');
  const records = data?.[tab] ?? [];
  const search = query.trim().toLowerCase();
  const visible = records.filter((item) =>
    [item.name, item.number, item.type, item.category, item.vehicle].some((value) => value?.toLowerCase().includes(search)));

  useEffect(() => {
    let active = true;
    setError('');
    api('parties').then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, revision]);

  async function save(event) {
    event.preventDefault();
    if (isParty && record.type !== 'Supplier' && !data.categories.includes(record.category)) {
      setRecordError('Select a customer category.');
      return;
    }
    setBusy(true);
    setRecordError('');
    try {
      await api('parties/' + tab + (record.id ? '/' + record.id : ''), record.id ? 'PATCH' : 'POST', record);
      setRecord(null);
      setRevision((value) => value + 1);
    } catch (failure) { setRecordError(failure.message); }
    finally { setBusy(false); }
  }

  function change(field, value) {
    setRecord((current) => ({ ...current, [field]: value }));
  }

  function openRecord(item) {
    setRecordError('');
    setRecord(item);
  }

  async function remove(event) {
    event.preventDefault();
    setBusy(true);
    setRecordError('');
    try {
      await api('parties/' + tab + '/' + encodeURIComponent(deleting.id), 'DELETE');
      setData((current) => ({ ...current, [tab]: current[tab].filter((item) => item.id !== deleting.id) }));
      if (party?.id === deleting.id) setParty(null);
      setDeleting(null);
      setRevision((value) => value + 1);
    } catch (failure) {
      setRecordError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeader title="Party & Driver Master" />
    <div className="heading master-toolbar">
      <nav className="team-views" aria-label="Master views">
      {[['parties', 'Parties'], ['drivers', 'Drivers'], ...(admin ? [['sales', 'Sales report']] : [])].map(([id, label]) =>
        <button type="button" key={id} disabled={busy} aria-pressed={tab === id} onClick={() => {
          setTab(id); saveView('parties-tab', id); setRecord(null); setDeleting(null); setParty(null); setQuery('');
        }}>{label}</button>)}
      </nav>
      {data && tab !== 'sales' && canCreate && <button className="primary" type="button" onClick={() => openRecord(newRecord)}>
        <span aria-hidden="true">+ </span>Add {singular}
      </button>}
    </div>
    {tab !== 'sales' && error && <p className="error" role="alert">{error} <button type="button"
      onClick={() => setRevision((value) => value + 1)}>Retry</button></p>}
    {tab === 'sales' ? <SalesReport api={api} /> : !data ? (!error && <p role="status">Loading master records...</p>) : <>
      {record && <MasterDialog title={(record.id ? 'Edit ' : 'Add ') + singular} busy={busy} error={recordError}
        onCancel={() => setRecord(null)} onSubmit={save} saveLabel={'Save ' + singular}>
          <label>Name<input autoFocus required maxLength={120} value={record.name} onChange={(event) => change('name', event.target.value)} /></label>
          <MobileNumberField value={record.number} onChange={(value) => change('number', value)} />
          {isParty ? <>
            <label className="master-wide-field">Address<textarea required rows={3} maxLength={350} value={record.address} onChange={(event) => change('address', event.target.value)} /></label>
            <label>GSTIN (optional)<input placeholder="e.g. 24ABCDE1234F1Z5" maxLength={15}
              value={record.gst} aria-invalid={Boolean(record.gst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(record.gst)) || undefined}
              pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"
              aria-describedby="master-gstin-hint"
              onChange={(event) => change('gst', event.target.value.toUpperCase().trim())} />
              <small id="master-gstin-hint" className="muted">Enter all 15 characters or leave blank.</small>
            </label>
            <Dropdown label="Party type" value={record.type} disabled={busy} options={options(data.types)}
              onChange={(value) => change('type', value)} />
            {record.type !== 'Supplier' && <Dropdown label="Customer category" value={record.category}
              disabled={busy} options={options(data.categories)} placeholder="Select category"
              onChange={(value) => change('category', value)} />}
          </> : <label>Vehicle number<input required maxLength={35} value={record.vehicle}
            onChange={(event) => change('vehicle', event.target.value)} /></label>}
      </MasterDialog>}
      {deleting && <MasterDialog title={'Delete ' + singular} busy={busy} error={recordError} destructive
        onCancel={() => setDeleting(null)} onSubmit={remove} saveLabel={'Delete ' + singular}>
        <p className="master-wide-field">Remove <strong>{deleting.name}</strong> from the directory? Existing transaction history will be kept.</p>
      </MasterDialog>}
      <section className="card material-stock master-directory">
        <header className="material-stock-heading master-directory-heading">
          <h2>{isParty ? 'Party directory' : 'Driver directory'}</h2>
          <div className="material-product-filters master-search"><input type="search" aria-label={'Search ' + tab}
            placeholder={'Search ' + tab} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        </header>
      {!visible.length ? <p className="muted">{search ? 'No matching ' + tab + '.' : 'No ' + tab + ' added yet.'}</p>
        : <div className="material-table-wrap"><table className={'material-table mobile-record-table' + (isParty ? ' master-party-table' : '')} role="table">
          <thead><tr><th>Name</th><th>Mobile</th>{isParty
            ? <><th>Type</th><th>Category</th><th>Address</th><th>GSTIN</th></> : <th>Vehicle</th>}<th>Actions</th></tr></thead>
          <tbody role="rowgroup">{visible.map((item) => <tr role="row" key={item.id}>
            <td role="cell" className="mobile-record-title">
              <div className="master-record-name">
                <span className="master-record-avatar" aria-hidden="true">{Array.from(item.name.trim())[0]?.toUpperCase()}</span>
                <strong>{item.name}</strong>
              </div>
            </td>
            <td role="cell" data-label="Mobile">{item.number}</td>{isParty
              ? <><td role="cell" data-label="Type"><span className="master-record-type">{item.type}</span></td><td role="cell" data-label="Category">{item.category || '-'}</td><td role="cell" data-label="Address">{item.address}</td><td role="cell" data-label="GSTIN">{item.gst || '-'}</td></>
              : <td role="cell" data-label="Vehicle">{item.vehicle}</td>}
            <td role="cell" data-label="Actions"><MaterialActions label={item.name} viewTitle="View ledger"
              onView={isParty && admin ? () => setParty(item) : undefined}
              onEdit={admin || actions.includes('edit') ? () => openRecord(item) : undefined}
              onDelete={canDelete ? () => {
                setRecordError('');
                setDeleting(item);
              } : undefined} /></td>
          </tr>)}</tbody>
        </table></div>}
      </section>
      {party && <Ledger key={party.id} api={api} party={data.parties.find((item) => item.id === party.id) || party}
        onClose={() => setParty(null)} />}
    </>}
  </>;
}
