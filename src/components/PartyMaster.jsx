import PageHeader from './PageHeader.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useState } from 'react';
import TeamDialog from './TeamDialog.jsx';
import { formatMaterialDate } from './materialDate.js';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { readView, saveView } from '../viewStorage.js';
import Dropdown from './Dropdown.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import { useLanguage } from '../i18n/index.jsx';
import './PartyMaster.css';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const newRecord = { name: '', number: '', address: '', gst: '', type: 'Supplier', category: '', vehicle: '' };
const newEntry = { type: 'Bill', amount: '', note: '', paid: false, accountId: '' };
const options = (values) => values.map((value) => ({ value, label: value }));

function MasterDialog({ title, busy, onCancel, onSubmit, saveLabel, error, destructive = false, children }) {
  const { tr, translateMessage } = useLanguage();

  return <TeamDialog title={title} className="team-member-dialog" busy={busy} onDismiss={onCancel}>
    <form onSubmit={onSubmit}>
      <div className="dialog-body">
        {error && <p className="error" role="alert">{translateMessage(error)}</p>}
        <fieldset disabled={busy} className="master-fields">{children}</fieldset>
      </div>
      <footer className="dialog-footer">
        <button type="button" autoFocus={destructive} disabled={busy} onClick={onCancel}>{tr('Cancel')}</button>
        {destructive ? <IconActionButton action="delete" type="submit" label={saveLabel} disabled={busy} aria-busy={busy} /> :
          <button className="primary" type="submit" disabled={busy}>{busy ? tr('Saving...') : saveLabel}</button>}
      </footer>
    </form>
  </TeamDialog>;
}

function Ledger({ api, party, onClose }) {
  const { tr, translateMessage } = useLanguage();
  const [ledger, setLedger] = useState(null);
  const [entry, setEntry] = useState(null);
  const [deletingEntry, setDeletingEntry] = useState(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [entryError, setEntryError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = 'parties/ledger/' + encodeURIComponent(party.id);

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

  const [deleteBefore, deleteAfter] = deletingEntry
    ? tr('Delete this {type} of {amount} and recalculate the ledger?', {
      type: tr(deletingEntry.type).toLowerCase(),
      amount: '__AMT__',
    }).split('__AMT__')
    : ['', ''];

  return <>
    <TeamDialog title={tr('{name} ledger', { name: party.name })} className="team-member-dialog party-ledger-dialog" busy={busy} onDismiss={onClose}>
      <div className="dialog-body">
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {ledger && <>
      <div className="stats material-stats">
        <article><span>{tr('Supplier balance payable')}</span><strong>{money(ledger.balances.Purchase)}</strong></article>
        <article><span>{tr('Customer balance receivable')}</span><strong>{money(ledger.balances.Sale)}</strong></article>
      </div>
      <div className="material-table-wrap"><table className="material-table mobile-record-table">
        <thead><tr><th>{tr('Date')}</th><th>{tr('Side')}</th><th>{tr('Entry')}</th><th>{tr('Details')}</th><th>{tr('Amount')}</th><th>{tr('Running balance')}</th><th>{tr('Actions')}</th></tr></thead>
        <tbody>{ledger.rows.map((row) => <tr key={row.side + '-' + row.id}>
          <td className="mobile-record-title" data-label={tr('Date')}>{formatMaterialDate(row.date)}</td>
          <td data-label={tr('Side')}>{tr(row.side)}</td><td data-label={tr('Entry')}>{tr(row.type)}</td>
          <td data-label={tr('Details')}>{row.note || '-'}{row.type === 'Bill' && row.paid ? ' (' + tr('Paid') + ')' : ''}</td>
          <td data-label={tr('Amount')}>{money(row.amount)}</td><td data-label={tr('Running balance')}>{money(row.balance)}</td>
          <td data-label={tr('Actions')}>{row.editable && <MaterialActions label={tr(row.type + ' entry')} onEdit={() => {
            setEntryError('');
            setEntry({ ...newEntry, id: row.id, editing: true, side: row.side, type: row.type, amount: String(row.amount / 100),
              accountId: row.accountId ?? '', note: row.note ?? '', paid: row.paid === true });
          }} onDelete={() => { setEntryError(''); setDeletingEntry(row); }} />}</td>
        </tr>)}</tbody>
      </table></div>
      {!ledger.rows.length && <p className="muted">{tr('No transactions recorded for this party.')}</p>}
    </>}
    {!ledger && !error && <p role="status">{tr('Loading ledger...')}</p>}
      </div>
      <footer className="dialog-footer actions">
        <button type="button" disabled={busy} onClick={onClose}>{tr('Close')}</button>
        <button className="primary" type="button" disabled={busy || !ledger} onClick={() => {
      setEntryError('');
      setEntry({ ...newEntry, id: crypto.randomUUID(),
        side: party.type === 'Supplier' ? 'Purchase' : 'Sale', type: party.type === 'Supplier' ? 'Payment' : 'Bill' });
        }}>{tr('Record transaction')}</button>
      </footer>
    </TeamDialog>
    {deletingEntry && <MasterDialog title={tr('Delete transaction?')} busy={busy} error={entryError} destructive
      onCancel={() => setDeletingEntry(null)} onSubmit={removeEntry} saveLabel={tr('Delete transaction')}>
      <p>{deleteBefore}<strong>{money(deletingEntry.amount)}</strong>{deleteAfter}</p>
    </MasterDialog>}
    {entry && <MasterDialog title={entry.editing ? tr('Edit transaction') : tr('Record transaction')} busy={busy} error={entryError}
      onCancel={() => setEntry(null)} onSubmit={save} saveLabel={tr('Save transaction')}>
        <Dropdown label={tr('Side')} value={entry.side} disabled={busy} onChange={(side) => {
          setEntry((current) => ({ ...current, side, type: side === 'Purchase' && current.type === 'Bill' ? 'Payment' : current.type }));
        }} options={(party.type === 'Both' ? ['Purchase', 'Sale'] : [entry.side]).map((value) => ({ value, label: tr(value) }))} />
        <Dropdown label={tr('Entry type')} value={entry.type} disabled={busy} onChange={(value) => change('type', value)}
          options={(entry.side === 'Sale' ? ['Bill', 'Payment', 'Return'] : ['Payment', 'Return']).map((value) => ({ value, label: tr(value) }))} />
        <label>{tr('Amount (INR)')}<input type="number" required min="0.01" max="999999999.99" step="0.01" disabled={busy}
          value={entry.amount} onChange={(event) => change('amount', event.target.value)} /></label>
        <label>{tr('Bill number or note')}<input maxLength={350} value={entry.note} disabled={busy}
          onChange={(event) => change('note', event.target.value)} /></label>
        {entry.type === 'Bill' && <label className="panel-toggle"><input type="checkbox" checked={entry.paid} disabled={busy}
          onChange={(event) => change('paid', event.target.checked)} /> {tr('Paid in full')}</label>}
        {(entry.type === 'Payment' || (entry.type === 'Bill' && entry.paid)) &&
          <Dropdown label={tr('Payment account')} value={entry.accountId} disabled={busy || !ledger?.accounts?.length}
            placeholder={ledger?.accounts?.length ? tr('Select account') : tr('Add an account in Income, Expense & Accounts')}
            options={(ledger?.accounts ?? []).map(({ id, name }) => ({ value: id, label: name }))}
            onChange={(value) => change('accountId', value)} />}
      </MasterDialog>}
  </>;
}

function SalesReport({ api }) {
  const { tr, translateMessage } = useLanguage();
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
    ? [applied.from && tr('From') + ' ' + formatMaterialDate(applied.from), applied.to && tr('To') + ' ' + formatMaterialDate(applied.to)].filter(Boolean).join(' · ')
    : tr('All dates');

  return <section className="card material-stock master-sales">
    <div className="material-stock-heading"><h2>{tr('Sales by customer category')}</h2></div>
    <form className="master-report-filters" onSubmit={generate}>
      <fieldset className="master-fields" disabled={loading}>
        <ExpiryCalendar label={tr('From')} value={filters.from} max={filters.to || today} todayValue={today}
          disabled={loading} onChange={(from) => setFilters((current) => ({ ...current, from }))} />
        <ExpiryCalendar label={tr('To')} value={filters.to} min={filters.from} max={today} todayValue={today}
          disabled={loading} onChange={(to) => setFilters((current) => ({ ...current, to }))} />
      </fieldset>
      <button type="submit" className="primary" disabled={loading}>{loading ? tr('Generating...') : tr('Generate report')}</button>
    </form>
    {error ? <p className="error" role="alert">{translateMessage(error)}</p> : !rows ? <p role="status">{tr('Loading sales...')}</p>
      : <>
        <div className="master-sales-summary">
          <dl>
            <div><dt>{tr('Gross billed sales')}</dt><dd>{money(totals.amount)}</dd></div>
            <div><dt>{tr('Collections received')}</dt><dd>{money(totals.collected)}</dd></div>
            <div><dt>{tr('Sales returns')}</dt><dd>{money(totals.returned)}</dd></div>
            <div><dt>{tr('Total bills')}</dt><dd>{totals.bills}</dd></div>
          </dl>
          <p className="muted">{period}</p>
        </div>
        {totals.bills === 0 && <p className="muted">{tr('No sales bills for this period.')}</p>}
        <div className="material-table-wrap master-sales-table"><table className="material-table">
          <thead><tr><th scope="col">{tr('Category')}</th><th scope="col">{tr('Bills')}</th><th scope="col">{tr('Gross billed sales')}</th>
            <th scope="col">{tr('Collections received')}</th><th scope="col">{tr('Sales returns')}</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.category}><th scope="row">{row.category}</th><td>{row.bills}</td>
            <td>{money(row.amount)}</td><td>{money(row.collected ?? 0)}</td><td>{money(row.returned ?? 0)}</td></tr>)}</tbody>
        </table></div>
        <div className="master-sales-cards">
          {rows.map((row) => <article className="master-sales-category" key={row.category}>
            <h3>{row.category}</h3>
            <dl>
              <div><dt>{tr('Bills')}</dt><dd>{row.bills}</dd></div>
              <div><dt>{tr('Gross billed sales')}</dt><dd>{money(row.amount)}</dd></div>
              <div><dt>{tr('Collections received')}</dt><dd>{money(row.collected ?? 0)}</dd></div>
              <div><dt>{tr('Sales returns')}</dt><dd>{money(row.returned ?? 0)}</dd></div>
            </dl>
          </article>)}
        </div>
      </>}
  </section>;
}

export default function PartyMaster({ api, admin, actions }) {
  const { tr, translateMessage } = useLanguage();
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
      await api('parties/' + tab + (record.id ? '/' + encodeURIComponent(record.id) : ''), record.id ? 'PATCH' : 'POST', record);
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

  const [removeBefore, removeAfter] = deleting
    ? tr('Remove {name} from the directory? Existing transaction history will be kept.', { name: '__NAME__' }).split('__NAME__')
    : ['', ''];

  return <>
    <PageHeader title={tr('Party & Driver Master')} />
    <div className="heading master-toolbar">
      <nav className="team-views" aria-label={tr('Master views')}>
      {[['parties', tr('Parties')], ['drivers', tr('Drivers')], ...(admin ? [['sales', tr('Sales report')]] : [])].map(([id, label]) =>
        <button type="button" key={id} disabled={busy} aria-pressed={tab === id} onClick={() => {
          setTab(id); saveView('parties-tab', id); setRecord(null); setDeleting(null); setParty(null); setQuery('');
        }}>{label}</button>)}
      </nav>
      {data && tab !== 'sales' && canCreate && <button className="primary" type="button" onClick={() => openRecord(newRecord)}>
        <span aria-hidden="true">+ </span>{isParty ? tr('Add party') : tr('Add driver')}
      </button>}
    </div>
    {tab !== 'sales' && error && <p className="error" role="alert">{translateMessage(error)} <button type="button"
      onClick={() => setRevision((value) => value + 1)}>{tr('Retry')}</button></p>}
    {tab === 'sales' ? <SalesReport api={api} /> : !data ? (!error && <p role="status">{tr('Loading master records...')}</p>) : <>
      {record && <MasterDialog title={record.id ? (isParty ? tr('Edit party') : tr('Edit driver')) : (isParty ? tr('Add party') : tr('Add driver'))} busy={busy} error={recordError}
        onCancel={() => setRecord(null)} onSubmit={save} saveLabel={isParty ? tr('Save party') : tr('Save driver')}>
          <label>{tr('Name')}<input autoFocus required maxLength={120} value={record.name} onChange={(event) => change('name', event.target.value)} /></label>
          <MobileNumberField value={record.number} onChange={(value) => change('number', value)} />
          {isParty ? <>
            <label className="master-wide-field">{tr('Address')}<textarea required rows={3} maxLength={350} value={record.address} onChange={(event) => change('address', event.target.value)} /></label>
            <label>{tr('GSTIN (optional)')}<input placeholder={tr('e.g. 24ABCDE1234F1Z5')} maxLength={15}
              value={record.gst} aria-invalid={Boolean(record.gst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(record.gst)) || undefined}
              pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]"
              aria-describedby="master-gstin-hint"
              onChange={(event) => change('gst', event.target.value.toUpperCase().trim())} />
              <small id="master-gstin-hint" className="muted">{tr('Enter all 15 characters or leave blank.')}</small>
            </label>
            <Dropdown label={tr('Party type')} value={record.type} disabled={busy} options={data.types.map((value) => ({ value, label: tr(value) }))}
              onChange={(value) => change('type', value)} />
            {record.type !== 'Supplier' && <Dropdown label={tr('Customer category')} value={record.category}
              disabled={busy} options={options(data.categories)} placeholder={tr('Select category')}
              onChange={(value) => change('category', value)} />}
          </> : <label>{tr('Vehicle number')}<input required maxLength={35} value={record.vehicle}
            onChange={(event) => change('vehicle', event.target.value)} /></label>}
      </MasterDialog>}
      {deleting && <MasterDialog title={isParty ? tr('Delete party') : tr('Delete driver')} busy={busy} error={recordError} destructive
        onCancel={() => setDeleting(null)} onSubmit={remove} saveLabel={isParty ? tr('Delete party') : tr('Delete driver')}>
        <p className="master-wide-field">{removeBefore}<strong>{deleting.name}</strong>{removeAfter}</p>
      </MasterDialog>}
      <section className="card material-stock master-directory">
        <header className="material-stock-heading master-directory-heading">
          <h2>{isParty ? tr('Party directory') : tr('Driver directory')}</h2>
          <div className="material-product-filters master-search"><input type="search" aria-label={isParty ? tr('Search parties') : tr('Search drivers')}
            placeholder={isParty ? tr('Search parties') : tr('Search drivers')} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        </header>
      {!visible.length ? <p className="muted">{search ? (isParty ? tr('No matching parties.') : tr('No matching drivers.')) : (isParty ? tr('No parties added yet.') : tr('No drivers added yet.'))}</p>
        : <div className="material-table-wrap"><table className={'material-table mobile-record-table' + (isParty ? ' master-party-table' : '')} role="table">
          <thead><tr><th>{tr('Name')}</th><th>{tr('Mobile')}</th>{isParty
            ? <><th>{tr('Type')}</th><th>{tr('Category')}</th><th>{tr('Address')}</th><th>{tr('GSTIN')}</th></> : <th>{tr('Vehicle')}</th>}<th>{tr('Actions')}</th></tr></thead>
          <tbody role="rowgroup">{visible.map((item) => <tr role="row" key={item.id}>
            <td role="cell" className="mobile-record-title">
              <div className="master-record-name">
                <span className="master-record-avatar" aria-hidden="true">{Array.from(item.name.trim())[0]?.toUpperCase()}</span>
                <strong>{item.name}</strong>
              </div>
            </td>
            <td role="cell" data-label={tr('Mobile')}>{item.number}</td>{isParty
              ? <><td role="cell" data-label={tr('Type')}><span className="master-record-type">{tr(item.type)}</span></td><td role="cell" data-label={tr('Category')}>{item.category || '-'}</td><td role="cell" data-label={tr('Address')}>{item.address}</td><td role="cell" data-label={tr('GSTIN')}>{item.gst || '-'}</td></>
              : <td role="cell" data-label={tr('Vehicle')}>{item.vehicle}</td>}
            <td role="cell" data-label={tr('Actions')}><MaterialActions label={item.name} viewTitle="View ledger"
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
