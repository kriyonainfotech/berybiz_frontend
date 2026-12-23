import { useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const billDate = (value) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const choices = (items) => items.map(({ id, name }) => ({ value: id, label: name }));
const quantityLabel = (quantity, unit, tr) => {
  const word = unit === 'Box'
    ? (quantity === 1 ? 'box' : 'boxes')
    : unit === 'Bottle'
      ? (quantity === 1 ? 'bottle' : 'bottles')
      : unit.toLowerCase() + (quantity === 1 ? '' : 's');
  return quantity + ' ' + tr(word);
};

export default function SalesReturns({ api, Dialog, admin, actions, navigation }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [detail, setDetail] = useState(null);
  const [correction, setCorrection] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const canDelete = admin || actions.includes('delete');
  const load = useCallback(async () => {
    const result = await api('sales-returns');
    if (result.partyNamesResolved) {
      setData(result);
      return;
    }
    const master = await api('parties').catch(() => null);
    const namesById = new Map((master?.parties ?? []).map(({ id, name }) => [id, name]));
    const currentName = (party) => ({ ...party, name: namesById.get(party.id) ?? party.name });
    setData({
      ...result,
      parties: result.parties.map(currentName).sort((a, b) => a.name.localeCompare(b.name)),
      returns: result.returns.map((item) => ({ ...item, party: currentName(item.party) })),
    });
  }, [api]);
  useEffect(() => { load().catch((failure) => setError(failure.message)); }, [load]);
  const bills = data?.bills.filter((bill) => bill.partyId === draft?.partyId) ?? [];
  const billById = new Map((data?.bills ?? []).map((item) => [item.id, item]));
  const bill = bills.find((item) => item.id === draft?.billId);
  const available = bill?.lines.some((line) => line.billed > line.returned);
  const refundAccounts = choices(data?.accounts ?? []);
  const refundSupported = Array.isArray(data?.accounts);
  const search = query.trim().toLowerCase();
  const visible = data?.returns.filter((item) => [item.number, item.billNumber, item.party.name, item.recordedBy,
    ...item.lines.map((line) => line.name)].some((value) => (value ?? '').toLowerCase().includes(search))) ?? [];

  function open() {
    setFormError('');
    setNotice('');
    setDraft({ id: crypto.randomUUID(), partyId: '', billId: '', lines: {}, settlement: 'Credit', refundAccountId: '' });
  }

  function change(patch) {
    setFormError('');
    setDraft((current) => ({ ...current, ...patch }));
  }

  function changeLine(index, patch) {
    change({ lines: { ...draft.lines, [index]: { ...draft.lines[index], ...patch } } });
  }

  async function save(event) {
    event.preventDefault();
    if (!bill || bill.expired || !available) return;
    const lines = Object.entries(draft.lines).flatMap(([index, line]) => Number(line.quantity) > 0 ? [{
      lineIndex: Number(index), bottles: Number(line.quantity), destination: line.destination,
    }] : []);
    if (!lines.length || lines.some((line) => !line.destination)) {
      setFormError(tr('Enter a quantity and select a destination for each item being returned.'));
      return;
    }
    setBusy(true);
    setFormError('');
    setError('');
    try {
      const result = await api('sales-returns', 'POST', {
        id: draft.id, partyId: draft.partyId, billId: draft.billId, lines, settlement: draft.settlement,
        ...(draft.settlement === 'Refund' && { refundAccountId: draft.refundAccountId }),
      });
      setDraft(null);
      setNotice(result.number + ' ' + (result.refund
        ? tr('saved. Refund recorded from {account}.', { account: result.refund.accountName })
        : tr('saved. Customer ledger updated.')));
      try { await load(); } catch (failure) { setError(failure.message); }
    } catch (failure) {
      setFormError(failure.message);
      if (failure.status === 409 || failure.status === 422) await load().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  function openCorrection(mode, item) {
    setFormError('');
    setCorrection({ mode, item, id: crypto.randomUUID(), refundAccountId: item.refund?.accountId ?? '',
      lines: item.lines.map(({ lineIndex, destination }) => ({ lineIndex, destination })) });
  }

  async function saveCorrection(event) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const { mode, item, id, lines, refundAccountId } = correction;
      await api('sales-returns/' + encodeURIComponent(item.id), mode === 'delete' ? 'DELETE' : 'PUT', { id, lines, refundAccountId });
      setCorrection(null);
      setNotice(mode === 'delete' ? tr('Return voided.') : tr('Return updated.'));
      await load().catch((failure) => setError(failure.message));
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeader title={tr('Sales Returns')}>
      {data && canCreate && <button className="primary" type="button" disabled={!data.bills.length} onClick={open}>{tr('New return')}</button>}
    </PageHeader>
    {navigation}
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {notice && <p role="status">{translateMessage(notice)}</p>}
    {!error && !data && <p>{tr('Loading sales returns…')}</p>}
    {data && <section className="card production-directory sales-returns-directory" aria-label={tr('Return history')}>
      <div className="production-directory-heading machine-directory-toolbar">
        <h2>{tr('Return history')}</h2>
        <input type="search" aria-label={tr('Search returns')} placeholder={tr('Search return, bill, party or flavour')}
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {visible.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table sales-transaction-table">
        <thead><tr>{['Return', 'Original bill', 'Party', 'Originally sold', 'Items returned', 'Settlement', 'Recorded by', 'Actions'].map((label) =>
          <th scope="col" key={label}>{tr(label)}</th>)}</tr></thead>
        <tbody>{visible.map((item) => <tr key={item.id}>
          <td className="mobile-record-title" data-label={tr('Return')}><strong>{item.number}</strong><small className="flavour-row-meta">{billDate(item.date)}</small></td>
          <td data-label={tr('Original bill')}>{item.billNumber}</td>
          <td data-label={tr('Party')}>{item.party.name}</td>
          <td data-label={tr('Originally sold')}><ul className="sales-bill-items">{item.lines.map((line) => {
            const billed = billById.get(item.billId)?.lines[line.lineIndex];
            return <li key={line.lineIndex}>{line.name} · {billed ? quantityLabel(billed.quantity, billed.unit, tr) : '—'}</li>;
          })}</ul></td>
          <td data-label={tr('Items returned')}><ul className="sales-bill-items">{item.lines.map((line) =>
            <li key={line.lineIndex}>{line.name} · {line.bottles} {tr(line.bottles === 1 ? 'bottle' : 'bottles')}</li>)}</ul></td>
          <td data-label={tr('Settlement')}><strong>{money(item.total)}</strong><small className="flavour-row-meta">
            {item.refund ? tr('Refund') + ' · ' + item.refund.accountName : tr('Customer credit')}</small></td>
          <td data-label={tr('Recorded by')}>{item.recordedBy}</td>
          <td data-label={tr('Actions')}><MaterialActions label={item.number} viewTitle={tr('View return')} onView={() => setDetail(item)}
            onEdit={canEdit ? () => openCorrection('edit', item) : undefined}
            deleteTitle={tr('Void return')} onDelete={canDelete && !item.refund ? () => openCorrection('delete', item) : undefined} /></td>
        </tr>)}</tbody>
      </table></div> : <p className="muted sales-empty">{search ? tr('No returns match your search.') :
        data.bills.length ? tr('No sales returns recorded.') : tr('Create a sales bill before recording a return.')}</p>}
    </section>}
    {draft && <Dialog title={tr('New sales return')} className="team-member-dialog sales-bill-dialog" busy={busy} onDismiss={() => setDraft(null)}>
      <form onSubmit={save}>
        <div className="dialog-body">
          <div className="return-selectors">
            <Dropdown label={tr('Party')} placeholder={tr('Select party')} value={draft.partyId} options={choices(data.parties)}
              disabled={busy} onChange={(partyId) => change({ partyId, billId: '', lines: {}, settlement: 'Credit', refundAccountId: '' })} />
            <Dropdown label={tr('Original bill')} placeholder={draft.partyId ? tr('Select bill') : tr('Select party first')}
              value={draft.billId} disabled={busy || !bills.length} options={bills.map((item) => ({
                value: item.id, label: [item.number, billDate(item.date), item.expired ? tr('Expired') : money(item.netTotal)].join(' · '),
              }))} onChange={(billId) => change({ billId, lines: {}, settlement: 'Credit', refundAccountId: '' })} />
          </div>
          {bill && <>
            <div className="production-context">
              <strong>{tr('{number} · {amount} current bill value', { number: bill.number, amount: money(bill.netTotal) })}</strong>
              <span>{tr('Return deadline {date} · {days} days allowed', { date: formatMaterialDate(bill.deadline), days: bill.returnDays })}</span>
            </div>
            {bill.expired ? <p className="error" role="alert">{tr('Return period expired on {date}.', { date: formatMaterialDate(bill.deadline) })}</p> :
              !available ? <p className="muted">{tr('All items on this bill have already been returned.')}</p> :
                <div className="return-lines">
                  {bill.lines.map((line) => {
                    const remaining = line.billed - line.returned;
                    const selection = draft.lines[line.index] ?? {};
                    return <div className="return-line" key={line.index}>
                      <div><strong>{line.name}</strong><small className="flavour-row-meta">
                        {tr('Billed {quantity} · {remaining} bottles returnable', { quantity: quantityLabel(line.quantity, line.unit, tr), remaining })}
                      </small></div>
                      <label>{tr('Bottles to return')}<input type="number" min="0" max={remaining} step="1"
                        value={selection.quantity ?? ''} disabled={busy || remaining === 0}
                        onChange={(event) => changeLine(line.index, { quantity: event.target.value })} /></label>
                      <Dropdown label={tr('Destination')} value={selection.destination ?? ''} disabled={busy || !remaining}
                        placeholder={tr('Select destination')} options={[{ value: 'Stock', label: tr('Back to stock') }, { value: 'Wastage', label: tr('Wastage') }]
                          .filter((option) => data.destinations.includes(option.value))}
                        onChange={(destination) => changeLine(line.index, { destination })} />
                    </div>;
                  })}
                </div>}
          </>}
          {bill && !bill.expired && available && <div className="return-selectors">
            <Dropdown label={tr('Return settlement')} value={draft.settlement} disabled={busy}
              options={[{ value: 'Credit', label: tr('Apply to customer ledger') },
                { value: 'Refund', label: tr('Refund to customer'), disabled: !bill.canRefund || !refundAccounts.length }]}
              onChange={(settlement) => change({ settlement, refundAccountId: '' })} />
            {draft.settlement === 'Refund' && <Dropdown label={tr('Refund from account')} value={draft.refundAccountId}
              options={refundAccounts} disabled={busy} placeholder={tr('Select Cash or Bank')}
              onChange={(refundAccountId) => change({ refundAccountId })} />}
            {!refundSupported && <p className="error">{tr('Refunds require the updated backend. Restart the backend and refresh this page.')}</p>}
            {refundSupported && bill.canRefund === false && <p className="muted">{tr('For a bill issued on credit, the return reduces the customer’s ledger balance.')}</p>}
            {refundSupported && bill.canRefund && !refundAccounts.length && <p className="muted">{tr('Add an active Cash or Bank account to record a refund.')}</p>}
          </div>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setDraft(null)}>{tr('Cancel')}</button>
          <button type="submit" className="primary"
            disabled={busy || !bill || bill.expired || !available || (draft.settlement === 'Refund' && !draft.refundAccountId)}>
            {busy ? tr('Saving…') : tr('Save return')}</button>
        </footer>
      </form>
    </Dialog>}
    {correction && <Dialog title={correction.mode === 'delete' ? tr('Void sales return?') : tr('Edit sales return')}
      className="team-member-dialog production-dialog" busy={busy} onDismiss={() => setCorrection(null)}>
      <form onSubmit={saveCorrection}>
        <div className="dialog-body">
          <strong>{correction.item.number}</strong>
          {correction.mode === 'delete' ? <p>{tr('Void this return and reverse its stock and customer ledger adjustment?')}</p> : <>
            {correction.item.lines.map((line, index) => <Dropdown key={line.lineIndex}
              label={line.name + ' · ' + quantityLabel(line.bottles, 'Bottle', tr)} value={correction.lines[index].destination}
              options={[{ value: 'Stock', label: tr('Back to stock') }, { value: 'Wastage', label: tr('Wastage') }]}
              disabled={busy} onChange={(destination) => setCorrection((current) => ({ ...current,
                lines: current.lines.map((item, itemIndex) => itemIndex === index ? { ...item, destination } : item),
              }))} />)}
            {correction.item.refund && <Dropdown label={tr('Refund account')} value={correction.refundAccountId} disabled={busy}
              options={[...refundAccounts, ...(!refundAccounts.some(({ value }) => value === correction.item.refund.accountId) ?
                [{ value: correction.item.refund.accountId, label: correction.item.refund.accountName }] : [])]}
              onChange={(refundAccountId) => setCorrection((current) => ({ ...current, refundAccountId }))} />}
          </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={correction.mode === 'delete'} disabled={busy} onClick={() => setCorrection(null)}>{tr('Cancel')}</button>
          {correction.mode === 'delete' ?
            <IconActionButton action="delete" type="submit" label={tr('Void return')} disabled={busy} aria-busy={busy} /> :
            <button type="submit" className="primary" disabled={busy}>{tr('Save changes')}</button>}
        </footer>
      </form>
    </Dialog>}
    {detail && <Dialog title={detail.number} className="team-member-dialog production-dialog" onDismiss={() => setDetail(null)}>
      <div className="dialog-body">
        <div className="production-context">
          <strong>{detail.party.name} · {detail.billNumber}</strong>
          <span>{billDate(detail.date)} · {detail.recordedBy}</span>
        </div>
        <ul className="sales-bill-items">{detail.lines.map((line) => <li key={line.lineIndex}>
          <strong>{line.name}</strong> · {line.bottles} {tr(line.bottles === 1 ? 'bottle' : 'bottles')} · {line.destination === 'Stock' ? tr('Back to stock') : tr('Wastage')}
          <small className="flavour-row-meta">{tr('{credit} credit · {gst} GST included', { credit: money(line.total), gst: money(line.gst) })}</small>
        </li>)}</ul>
        {detail.refund ? <strong>{tr('Refunded {amount} from {account}', { amount: money(detail.refund.amount), account: detail.refund.accountName })}</strong>
          : <strong>{tr('Total credit {amount}', { amount: money(detail.total) })}</strong>}
      </div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => setDetail(null)}>{tr('Close')}</button></footer>
    </Dialog>}
  </>;
}
