import { useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { formatMaterialDate } from './materialDate.js';
import { readView, saveView } from '../viewStorage.js';
import { useLanguage } from '../i18n/index.jsx';
import './Finance.css';
import ProfitLoss from './ProfitLoss.jsx';

const tabs = ['Income', 'Expense', 'Accounts', 'Profit & Loss'];
const activityTypes = { Income: ['Income', 'Collection'], Expense: ['Expense', 'Supplier payment', 'Sales refund'] };
const emptyFilters = { accountId: '', from: '', to: '', category: '', activity: '' };
const savedFinanceView = () => readView('finance-tab', [...tabs, 'Day Book', 'Account Statement', 'Expenses', 'Collections'], 'Accounts');
const formatMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (value) => formatMoney.format(value / 100);
const choices = (items, tr) => items.map((value) => ({ value, label: tr ? tr(value) : value }));
const debit = (type) => type === 'Expense' || type === 'Supplier payment';
const partyEntry = (type) => type === 'Collection' || type === 'Supplier payment';

function BankFields({ bank, change }) {
  const { tr } = useLanguage();
  const update = (values) => change({ bank: { ...bank, ...values } });
  return <>
    <label>{tr('Bank name')}
      <input required autoComplete="off" maxLength={100} value={bank.bankName}
        onChange={(event) => update({ bankName: event.target.value })} />
    </label>
    <label>{tr('IFSC code')}
      <input autoComplete="off" spellCheck={false} value={bank.ifsc}
        onChange={(event) => update({ ifsc: event.target.value })} />
    </label>
    <label className="finance-wide">{tr('Account number')}
      <input type="text" inputMode="numeric" autoComplete="off" required={!bank.lastFour}
        maxLength={34} pattern="[0-9]{1,34}" value={bank.accountNumber}
        placeholder={bank.lastFour ? '•••• ' + bank.lastFour : ''}
        onChange={(event) => update({ accountNumber: event.target.value.replace(/\s/g, '') })} />
      {bank.lastFour && <small className="muted">{tr('Leave blank to keep the saved account number.')}</small>}
    </label>
  </>;
}

function Records({ headings, rows, empty }) {
  const { tr } = useLanguage();
  if (!rows.length) return <p className="muted sales-empty">{tr(empty)}</p>;
  return <div className="material-table-wrap">
    <table className="material-table mobile-record-table finance-record-table">
      <thead><tr>{headings.map((heading) => <th key={heading} scope="col">{tr(heading)}</th>)}</tr></thead>
      <tbody>{rows.map(([id, ...values]) => <tr key={id}>{values.map((value, index) =>
        <td key={headings[index]} data-label={tr(headings[index])} data-empty={value == null || undefined}
          className={index === 0 ? 'mobile-record-title' : undefined}>{value ?? '—'}</td>
      )}</tr>)}</tbody>
    </table>
  </div>;
}

export default function Finance({ api, Dialog, admin, actions }) {
  const { tr, translateMessage } = useLanguage();
  const all = { value: '', label: tr('All accounts') };
  const [tab, setTab] = useState(() => {
    const saved = savedFinanceView();
    return saved === 'Expenses' ? 'Expense' : saved === 'Collections' ? 'Income' : tabs.includes(saved) ? saved : 'Accounts';
  });
  const [accountView, setAccountView] = useState(() => ['Day Book', 'Account Statement'].includes(savedFinanceView())
    ? 'Day Book' : readView('finance-account-view', ['Balances', 'Day Book'], 'Balances'));
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(null);
  const [filters, setFilters] = useState(() => savedFinanceView() === 'Collections'
    ? { ...emptyFilters, activity: 'Collection' } : emptyFilters);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [busy, setBusy] = useState(false);
  const canEdit = admin || actions.includes('edit');
  const canCreate = admin || actions.includes('create');
  const canDelete = admin || actions.includes('delete');

  useEffect(() => {
    let active = true;
    api('finance').then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api]);

  const linkedSaleId = editor?.kind === 'view' && editor.entry.source === 'Sales bill' && !editor.entry.invoice ? editor.id : null;
  useEffect(() => {
    if (!linkedSaleId) return;
    let active = true;
    setInvoiceLoading(true);
    setInvoiceError('');
    api('sales').then(({ bills }) => {
      if (!active) return;
      const bill = bills.find(({ id }) => id === linkedSaleId);
      if (!bill) throw new Error(tr('The original sales bill could not be found.'));
      setEditor((current) => current?.kind === 'view' && current.id === linkedSaleId ? {
        ...current, entry: { ...current.entry, invoice: { ...bill, lines: bill.lines.map((line) => ({
          ...line, discount: (line.discount ?? 0) + (line.allocatedDiscount ?? 0),
        })) } },
      } : current);
    }).catch((failure) => {
      if (active) setInvoiceError(failure.status === 403 ? tr('Bill item details are unavailable in this session.') : failure.message);
    }).finally(() => { if (active) setInvoiceLoading(false); });
    return () => { active = false; };
  }, [api, linkedSaleId, tr]);

  const accounts = data?.accounts ?? [];
  const activeAccounts = accounts.filter((account) => !account.archived);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const accountOptions = accounts.map(({ id, name, archived }) => ({ value: id, label: archived ? name + ' ' + tr('(Deleted)') : name }));
  const paymentOptions = activeAccounts.map(({ id, name }) => ({ value: id, label: name }));
  const activity = activityTypes[tab];
  const showingExpenses = tab === 'Expense';
  const balances = tab === 'Accounts' && accountView === 'Balances';
  const account = accountById.get(filters.accountId);
  const statement = tab === 'Accounts' && accountView === 'Day Book' && Boolean(account);
  const accountId = account?.id ?? '';
  const totalBalance = activeAccounts.reduce((sum, item) => sum + item.balance, 0);
  const periodEntries = (data?.entries ?? []).filter((entry) =>
    (!accountId || entry.accountId === accountId) && (!filters.to || entry.day <= filters.to) &&
    (!statement || !account?.openingDate || entry.day >= account.openingDate));
  let running = account?.openingBalance ?? 0;
  const statementStartsAfterOpening = !account?.openingDate || !filters.to || filters.to >= account.openingDate;
  if (!statementStartsAfterOpening) running = 0;
  let opening = running;
  const inRange = [];
  for (const entry of periodEntries) {
    running += entry.effect;
    if (filters.from && entry.day < filters.from) {
      opening = running;
      continue;
    }
    inRange.push({ ...entry, balance: running });
  }
  const visible = inRange.filter((entry) => (!activity || activity.includes(entry.type)) &&
    (!filters.activity || filters.activity === entry.type) &&
    (!showingExpenses || !filters.category || filters.category === entry.category));
  const balanceEntries = statement ? inRange : visible;
  const incoming = balanceEntries.reduce((sum, entry) => sum + Math.max(0, entry.effect), 0);
  const outgoing = balanceEntries.reduce((sum, entry) => sum + Math.max(0, -entry.effect), 0);
  const expenseTotal = visible.reduce((sum, entry) => sum + (entry.source === 'Sample Expense' ? entry.amount : 0), outgoing);
  const supplierPayments = visible.filter((entry) => entry.type === 'Supplier payment').reduce((sum, entry) => sum + entry.amount, 0);
  const collections = visible.filter((entry) => entry.type === 'Collection').reduce((sum, entry) => sum + entry.amount, 0);

  function openAccount() {
    setFormError('');
    setEditor({ kind: 'account', name: '', type: 'Company Bank', partner: '', openingBalance: '0', openingDate: data.today,
      bank: { bankName: '', ifsc: '', accountNumber: '' } });
  }

  function openingBalanceFields(account) {
    return { id: account.id, name: account.name, type: account.type || 'Company Bank', partner: account.partner,
      openingBalance: String(account.openingBalance / 100), openingDate: account.openingDate || data.today };
  }

  function openOpeningBalance(account) {
    setFormError('');
    setEditor(account ? { kind: 'opening', fixedAccount: true, ...openingBalanceFields(account),
      bank: { bankName: '', ifsc: '', ...account.bankDetails, accountNumber: '' } } :
      { kind: 'opening', id: '', name: '', type: '', partner: '', openingBalance: '', openingDate: data.today });
  }

  function openEntry() {
    setFormError('');
    setEditor({ kind: 'entry', id: crypto.randomUUID(), accountId: account?.archived ? '' : accountId, day: data.today,
      type: showingExpenses ? 'Expense' : data.entryTypes.includes(filters.activity) ? filters.activity : activity?.[0] || 'Income',
      amount: '', category: filters.category, note: '', partyId: '' });
  }

  function openEntryAction(kind, entry) {
    setFormError('');
    setInvoiceLoading(false);
    setInvoiceError('');
    if (kind === 'edit') {
      const { id, accountId, day, type, amount, category, note, partyId, revision } = entry;
      setEditor({ kind: 'entry', editing: true, id, accountId, day, type, amount: String(amount / 100),
        category: category ?? '', note: note ?? '', partyId: partyId ?? '', revision: revision ?? 0 });
    } else {
      setEditor({ kind, id: entry.id, entry });
    }
  }

  function showAccountView(view, id = '') {
    setFilters({ ...emptyFilters, accountId: id });
    setAccountView(view);
    saveView('finance-account-view', view);
  }

  const change = (patch) => {
    setFormError('');
    setEditor((current) => ({ ...current, ...patch }));
  };
  const changeFilter = (patch) => setFilters((current) => ({ ...current, ...patch }));
  const showBank = editor?.bank && editor.type !== 'Cash';
  const partyLabel = editor?.type === 'Collection' ? 'Customer' : 'Supplier';
  const partyOptions = (data?.parties ?? []).filter((party) => party.type === 'Both' || party.type === partyLabel)
    .map((party) => ({ value: party.id, label: party.name }));

  async function save(event) {
    event.preventDefault();
    if (editor.kind === 'view') return;
    if (showBank) {
      if (!data.bankDetailsSupported) {
        setFormError(tr('Restart the backend before saving bank details.'));
        return;
      }
      if (!editor.bank.bankName.trim()) {
        setFormError(tr('Enter a bank name.'));
        return;
      }
    }
    if (editor.kind === 'opening' && !editor.id) {
      setFormError(tr('Select the account for this opening balance.'));
      return;
    }
    if (editor.kind === 'entry' && partyEntry(editor.type) && !partyOptions.some((option) => option.value === editor.partyId)) {
      setFormError(tr(partyLabel === 'Customer' ? 'Select a customer.' : 'Select a supplier.'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const { kind, id, editing, fixedAccount, bank, ...values } = editor;
      if (kind === 'account' || kind === 'opening') {
        await api('finance/accounts' + (id ? '/' + encodeURIComponent(id) : ''), id ? 'PUT' : 'POST',
          { ...values, openingBalance: Math.round(Number(values.openingBalance) * 100),
            ...(showBank && { bankDetails: { bankName: bank.bankName, ifsc: bank.ifsc, accountNumber: bank.accountNumber } }) });
      } else if (kind === 'delete') {
        await api('finance/accounts/' + encodeURIComponent(id), 'DELETE');
      } else if (kind === 'deleteEntry') {
        await api('finance/entries/' + encodeURIComponent(id), 'DELETE', { revision: editor.entry.revision ?? 0 });
      } else {
        await api('finance/entries' + (editing ? '/' + encodeURIComponent(id) : ''), editing ? 'PUT' : 'POST',
          { ...values, id, amount: Math.round(Number(values.amount) * 100) });
      }
      setEditor(null);
      setNotice(tr(({ account: 'Account saved.', opening: fixedAccount ? 'Account saved.' : 'Opening balance saved.', delete: 'Account deleted.', deleteEntry: 'Entry deleted.' })[kind] ??
        (editing ? 'Entry updated.' : 'Entry posted.')));
      try { setData(await api('finance')); setError(''); }
      catch (failure) { setError(failure.message); }
    } catch (failure) { setFormError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeader title={tr('Finance')}>
      {data && tab !== 'Profit & Loss' && <div className="actions finance-header-actions">
        {canEdit && balances && <button type="button" className="primary" onClick={() => openAccount()}>{tr('Add account')}</button>}
        {canEdit && <button type="button" className="primary" disabled={!activeAccounts.length} onClick={() => openOpeningBalance()}>{tr('Set opening balance')}</button>}
        {canCreate && <button type="button" className="primary" disabled={!activeAccounts.length} onClick={openEntry}>
          {tr(tab === 'Income' ? 'Record income' : showingExpenses ? 'Record expense' : 'Record entry')}
        </button>}
      </div>}
    </PageHeader>
    {error && <p role="alert" className="error">{translateMessage(error)}</p>}
    {notice && <p role="status">{translateMessage(notice)}</p>}
    {!data && !error && <p>{tr('Loading accounts…')}</p>}
    {data && <>
      <nav className="team-views finance-views" aria-label={tr('Account views')}>{tabs.map((name) =>
        <button key={name} type="button" aria-pressed={name === tab}
          onClick={() => {
            if (name === tab) {
              if (name === 'Accounts' && !balances) showAccountView('Balances');
              return;
            }
            setTab(name);
            setFilters(emptyFilters);
            saveView('finance-tab', name);
            setNotice('');
          }}>{tr(name === 'Accounts' ? 'Account' : name)}</button>)}</nav>
      {tab === 'Profit & Loss' ? <ProfitLoss api={api} entries={data.entries} today={data.today} /> :
      <section className="card production-directory finance-directory" aria-label={tr(tab === 'Accounts' ? 'Account' : tab)}>
        {tab === 'Accounts' && <>
          <div className="finance-toolbar finance-balance-heading">
            <h2>{tr('Bank & cash balances')}</h2><strong>{tr('Total')} {money(totalBalance)}</strong>
            {balances && <button type="button" onClick={() => showAccountView('Day Book')}>{tr('View Day Book')}</button>}
          </div>
          {activeAccounts.length ? <div className="finance-balance-grid">
            {activeAccounts.map((item) => <article className="finance-balance-card" key={item.id} data-selected={statement && accountId === item.id}>
              <div className="finance-balance-card-heading">
                <h3>{item.name}</h3>
              <MaterialActions label={item.name} viewTitle={tr('View statement')} onView={() => showAccountView('Day Book', item.id)}
                onEdit={canEdit ? () => openOpeningBalance(item) : undefined}
                deleteTitle={tr('Delete account')} onDelete={canDelete ? () => {
                  setFormError('');
                  setEditor({ kind: 'delete', id: item.id, name: item.name });
                } : undefined} />
              </div>
              {item.bankDetails && <p className="finance-bank-summary">
                {item.bankDetails.bankName} · {item.bankDetails.ifsc && item.bankDetails.ifsc + ' · '}•••• {item.bankDetails.lastFour}
              </p>}
              <dl>
                <div><dt>{tr('Current balance')}</dt><dd className={item.balance < 0 ? 'finance-negative' : undefined}>{money(item.balance)}</dd></div>
              </dl>
            </article>)}
          </div> : <p className="muted sales-empty">{tr('Add an account to record payments and collections.')}</p>}
        </>}
        {!balances && <>
          <div className="finance-toolbar finance-filters">
            <Dropdown label={tr('Account')} value={accountId} options={[all, ...accountOptions]}
              disabled={!accounts.length} onChange={(value) => changeFilter({ accountId: value })} />
            <Dropdown label={tr('Entry type')} value={filters.activity}
              options={[{ value: '', label: tr('All entries') }, ...choices(activity ?? [...data.entryTypes, 'Sales refund', 'Balance adjustment'], tr)]}
              onChange={(value) => changeFilter({ activity: value, category: '' })} />
            <ExpiryCalendar label={tr('From')} value={filters.from} max={filters.to || data.today} todayValue={data.today}
              onChange={(from) => changeFilter({ from })} />
            <ExpiryCalendar label={tr('To')} value={filters.to} min={filters.from} max={data.today} todayValue={data.today}
              onChange={(to) => changeFilter({ to })} />
            {showingExpenses && <Dropdown label={tr('Expense category')} value={filters.category}
              options={[{ value: '', label: tr('All categories') }, ...choices([...data.expenseCategories, 'Sales returns'], tr)]}
              onChange={(category) => changeFilter({ category })} />}
            {(filters.from || filters.to || filters.accountId || filters.activity || filters.category) && <button type="button"
              onClick={() => setFilters(emptyFilters)}>{tr('Clear filters')}</button>}
          </div>
          <dl className="finance-totals">
            {statement && <div><dt>{tr('Balance at start of period')}</dt><dd>{money(opening)}</dd></div>}
            {(statement || !showingExpenses) && <div><dt>{tr(statement || !activity ? 'Money in' : 'Total received')}</dt><dd>{money(incoming)}</dd></div>}
            {tab === 'Income' && <div><dt>{tr('Sales collections included')}</dt><dd>{money(collections)}</dd></div>}
            {(statement || !activity || showingExpenses) && <div><dt>{tr(!statement && showingExpenses ? 'Total expenses' : 'Money out')}</dt><dd>{money(showingExpenses && !statement ? expenseTotal : outgoing)}</dd></div>}
            {showingExpenses && <div><dt>{tr('Supplier payments included')}</dt><dd>{money(supplierPayments)}</dd></div>}
            {statement && <div><dt>{tr('Closing balance')}</dt><dd>{money(running)}</dd></div>}
          </dl>
          <Records headings={['Date', 'Account', 'Entry', 'Party / reference', ...(activity ? ['Amount'] : ['In', 'Out']),
            ...(statement ? ['Balance'] : []), 'Actions']}
            rows={visible.map((entry) => [entry.id, formatMaterialDate(entry.day), accountById.get(entry.accountId)?.name ?? '—',
              <>{tr(entry.type)}<small className="flavour-row-meta">{entry.category ? tr(entry.category) : entry.source ? tr(entry.source) : ''}</small></>,
              <>{entry.party || '—'}{entry.note && <small className="flavour-row-meta">{entry.note}</small>}</>,
              ...(activity ? [money(entry.amount)] : [entry.effect > 0 ? money(entry.amount) : null, entry.effect < 0 ? money(entry.amount) : null]),
              ...(statement ? [money(entry.balance)] : []),
              <MaterialActions label={entry.note || tr(entry.type)} viewTitle={tr('View entry')} onView={() => openEntryAction('view', entry)}
                onEdit={entry.editable && canEdit ? () => openEntryAction('edit', entry) : undefined}
                onDelete={entry.editable && canDelete ? () => openEntryAction('deleteEntry', entry) : undefined} />,
            ])} empty="No entries in this period." />
        </>}
      </section>}
    </>}
    {editor && <Dialog title={tr(editor.kind === 'delete' ? 'Delete account?' : editor.kind === 'deleteEntry' ? 'Delete entry?' :
      editor.kind === 'view' ? 'Entry details' : editor.kind === 'opening' ? (editor.fixedAccount ? 'Edit account' : 'Set opening balance') : editor.kind === 'account' ? 'Add account' :
        editor.editing ? 'Edit account entry' : 'Record account entry')}
      className="team-member-dialog finance-dialog" busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={save}>
        <div className="dialog-body">
          <fieldset className="finance-fields" disabled={busy}>
            {editor.kind === 'view' ? <div className="finance-detail-content finance-wide"><dl className="finance-entry-details">
              {[
                ['Type', tr(editor.entry.type)], ['Amount', money(editor.entry.amount)],
                ['Date', formatMaterialDate(editor.entry.day)], ['Account', accountById.get(editor.entry.accountId)?.name],
                ['Source', editor.entry.source ? tr(editor.entry.source) : tr('Manual entry')], ['Category', editor.entry.category ? tr(editor.entry.category) : ''],
                ['Party', editor.entry.party], ['Recorded by', editor.entry.createdBy],
                ['Reference or note', editor.entry.note],
                ['Sales category', editor.entry.invoice?.category], ['Payment', editor.entry.invoice ? tr(editor.entry.invoice.payment) : ''],
                ['Return validity', editor.entry.invoice ? editor.entry.invoice.returnDays + ' ' + tr('days') : ''],
              ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{tr(label)}</dt><dd>{value}</dd></div>)}
            </dl>
              {linkedSaleId && invoiceLoading && <p role="status">{tr('Loading sold items…')}</p>}
              {linkedSaleId && invoiceError && <p className="error" role="alert">{translateMessage(invoiceError)}</p>}
              {editor.entry.invoice && <section aria-label={tr('Invoice details')} className="finance-detail-content">
                <h3>{tr('Items sold')}</h3>
                <Records headings={['Flavour', 'Quantity sold', 'Rate', 'Discount', 'GST', 'Total']}
                  rows={editor.entry.invoice.lines.map((line, index) => [index,
                    <>{line.name}{line.hsn && <small className="flavour-row-meta">HSN {line.hsn}</small>}</>,
                    line.quantity + ' ' + tr(line.unit), money(line.rate), money(line.discount), money(line.gst), money(line.total)])}
                  empty="No bill items recorded." />
                <dl className="finance-entry-details">
                  <div><dt>{tr('Before GST')}</dt><dd>{money(editor.entry.invoice.taxable)}</dd></div>
                  <div><dt>{tr('GST')}</dt><dd>{money(editor.entry.invoice.gst)}</dd></div>
                  <div><dt>{tr('Bill discount')}</dt><dd>{money(editor.entry.invoice.billDiscount)}</dd></div>
                  <div><dt>{tr('Total received')}</dt><dd><strong>{money(editor.entry.amount)}</strong></dd></div>
                </dl>
              </section>}
            </div> : editor.kind === 'deleteEntry' ? <p className="finance-wide">
              {tr('Delete this {type} of', { type: tr(editor.entry.type.toLowerCase()) })} <strong>{money(editor.entry.amount)}</strong>? {tr('The account balance will be recalculated.')}
            </p> : editor.kind === 'delete' ? <p className="finance-wide">
              {tr('Delete')} <strong>{editor.name}</strong> {tr('from active accounts? Its past entries will remain in Day Book.')}
            </p> : editor.kind === 'account' ? <>
              <label>{tr('Account name')}<input required maxLength={100} value={editor.name}
                onChange={(event) => change({ name: event.target.value })} /></label>
              <Dropdown label={tr('Account type')} value={editor.type} options={choices(data.accountTypes, tr)} disabled={busy} onChange={(type) => change({ type })} />
              {editor.type === 'Personal Bank' && <label>{tr('Partner')}<input required maxLength={100} value={editor.partner}
                onChange={(event) => change({ partner: event.target.value })} /></label>}
              {showBank && <BankFields bank={editor.bank} change={change} />}
            </> : editor.kind === 'opening' ? <>
              {editor.fixedAccount ? <dl className="finance-entry-details finance-wide">
                <div><dt>{tr('Account')}</dt><dd>{editor.name}</dd></div>
              </dl> : <div className="finance-wide">
                <Dropdown label={tr('Account')} value={editor.id} options={paymentOptions} disabled={busy}
                  placeholder={tr('Select bank or cash account')} onChange={(id) => change(openingBalanceFields(accountById.get(id)))} />
              </div>}
              {editor.id && <>
                {showBank && <BankFields bank={editor.bank} change={change} />}
                <label>{tr('Opening balance (₹)')}<input required type="number" step="0.01" min="-999999999.99" max="999999999.99"
                  value={editor.openingBalance} onChange={(event) => change({ openingBalance: event.target.value })} /></label>
                <ExpiryCalendar label={tr('Opening date')} required max={data.today} todayValue={data.today} disabled={busy}
                  value={editor.openingDate} onChange={(openingDate) => change({ openingDate })} />
                {!accountById.get(editor.id)?.type && <Dropdown label={tr('Account type')} value={editor.type}
                  options={choices(data.accountTypes, tr)} disabled={busy} onChange={(type) => change({ type })} />}
                {editor.type === 'Personal Bank' && !accountById.get(editor.id)?.partner && <label>{tr('Partner')}
                  <input required maxLength={100} value={editor.partner} onChange={(event) => change({ partner: event.target.value })} /></label>}
                <p className="muted finance-wide">{tr('Enter the balance at the start of the selected date.')}</p>
              </>}
            </> : <>
              {!showingExpenses && <Dropdown label={tr('Entry type')} value={editor.type} options={choices(activity ?? data.entryTypes, tr)} disabled={busy}
                onChange={(type) => change({ type, partyId: '', category: type === 'Supplier payment' ? 'Other' : '' })} />}
              <Dropdown label={tr('Account')} value={editor.accountId} options={paymentOptions} disabled={busy}
                onChange={(id) => change({ accountId: id })} />
              <ExpiryCalendar label={tr('Date')} required min={accountById.get(editor.accountId)?.openingDate} max={data.today}
                todayValue={data.today} disabled={busy} value={editor.day} onChange={(day) => change({ day })} />
              <label>{tr('Amount (₹)')}<input required type="number" min="0.01" max="999999999.99" step="0.01" value={editor.amount}
                onChange={(event) => change({ amount: event.target.value })} /></label>
              {debit(editor.type) && <Dropdown label={tr('Expense category')} value={editor.category} options={choices(data.expenseCategories, tr)}
                disabled={busy} onChange={(category) => change({ category })} />}
              {(showingExpenses || partyEntry(editor.type)) && <div className="finance-party-field">
                <Dropdown label={showingExpenses ? tr('Supplier (optional)') : tr(partyLabel)} value={editor.partyId}
                  disabled={busy || !partyOptions.length} options={partyOptions}
                  placeholder={partyOptions.length
                    ? tr(partyLabel === 'Customer' ? 'Select customer' : 'Select supplier')
                    : tr(partyLabel === 'Customer' ? 'No active customers' : 'No active suppliers')}
                  onChange={(partyId) => change(showingExpenses
                    ? { partyId, type: 'Supplier payment', category: editor.category || 'Other' }
                    : { partyId })}
                  onClear={showingExpenses ? () => change({ partyId: '', type: 'Expense' }) : undefined} />
                {!partyOptions.length && (!showingExpenses || editor.type === 'Supplier payment') &&
                  <p className="muted">{tr('Add a party with type {type} or Both in Party & Driver Master.', { type: tr(partyLabel) })}</p>}
              </div>}
              <label className="finance-wide">{tr('Reference or note')}<input maxLength={300} value={editor.note} onChange={(event) => change({ note: event.target.value })} /></label>
            </>}
          </fieldset>
          {formError && <p role="alert" className="error">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={['delete', 'deleteEntry', 'view'].includes(editor.kind)} disabled={busy}
            onClick={() => setEditor(null)}>{tr(editor.kind === 'view' ? 'Close' : 'Cancel')}</button>
          {editor.kind !== 'view' && (['delete', 'deleteEntry'].includes(editor.kind) ?
            <IconActionButton action="delete" type="submit" label={tr(editor.kind === 'delete' ? 'Delete account' : 'Delete entry')}
              disabled={busy} aria-busy={busy} /> :
            <button type="submit" className="primary"
              disabled={busy || (editor.kind === 'opening' && !editor.id) || (editor.kind === 'entry' && partyEntry(editor.type) && !partyOptions.length)}>
              {tr(busy ? 'Working...' : editor.kind === 'account' || editor.fixedAccount ? 'Save account' : editor.kind === 'opening' ? 'Save opening balance' :
                editor.editing ? 'Save changes' : 'Post entry')}
            </button>)}
        </footer>
      </form>
    </Dialog>}
  </>;
}
