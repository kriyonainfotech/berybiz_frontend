import { useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { formatMaterialDate } from './materialDate.js';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => currency.format(paise / 100);
const billDate = (value) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const choices = (items) => items.map(({ id, name }) => ({ value: id, label: name }));
const quantityLabel = (quantity, unit) =>
  quantity + ' ' + unit.toLowerCase() + (quantity === 1 ? '' : unit === 'Box' ? 'es' : 's');

export default function SalesReturns({ api, Dialog, admin, actions, navigation }) {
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
      setFormError('Enter a quantity and select a destination for each item being returned.');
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
      setNotice(result.number + (result.refund ? ' saved. Refund recorded from ' + result.refund.accountName + '.' :
        ' saved. Customer ledger updated.'));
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
      setNotice(mode === 'delete' ? 'Return voided.' : 'Return updated.');
      await load().catch((failure) => setError(failure.message));
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeader title="Sales Returns">
      {data && canCreate && <button className="primary" type="button" disabled={!data.bills.length} onClick={open}>New return</button>}
    </PageHeader>
    {navigation}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!error && !data && <p>Loading sales returns…</p>}
    {data && <section className="card production-directory sales-returns-directory" aria-label="Return history">
      <div className="production-directory-heading machine-directory-toolbar">
        <h2>Return history</h2>
        <input type="search" aria-label="Search returns" placeholder="Search return, bill, party or flavour"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {visible.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table sales-transaction-table">
        <thead><tr>{['Return', 'Original bill', 'Party', 'Originally sold', 'Items returned', 'Settlement', 'Recorded by', 'Actions'].map((label) =>
          <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{visible.map((item) => <tr key={item.id}>
          <td className="mobile-record-title" data-label="Return"><strong>{item.number}</strong><small className="flavour-row-meta">{billDate(item.date)}</small></td>
          <td data-label="Original bill">{item.billNumber}</td>
          <td data-label="Party">{item.party.name}</td>
          <td data-label="Originally sold"><ul className="sales-bill-items">{item.lines.map((line) => {
            const billed = billById.get(item.billId)?.lines[line.lineIndex];
            return <li key={line.lineIndex}>{line.name} · {billed ? quantityLabel(billed.quantity, billed.unit) : '—'}</li>;
          })}</ul></td>
          <td data-label="Items returned"><ul className="sales-bill-items">{item.lines.map((line) =>
            <li key={line.lineIndex}>{line.name} · {line.bottles} {line.bottles === 1 ? 'bottle' : 'bottles'}</li>)}</ul></td>
          <td data-label="Settlement"><strong>{money(item.total)}</strong><small className="flavour-row-meta">
            {item.refund ? 'Refund · ' + item.refund.accountName : 'Customer credit'}</small></td>
          <td data-label="Recorded by">{item.recordedBy}</td>
          <td data-label="Actions"><MaterialActions label={item.number} viewTitle="View return" onView={() => setDetail(item)}
            onEdit={canEdit ? () => openCorrection('edit', item) : undefined}
            deleteTitle="Void return" onDelete={canDelete && !item.refund ? () => openCorrection('delete', item) : undefined} /></td>
        </tr>)}</tbody>
      </table></div> : <p className="muted sales-empty">{search ? 'No returns match your search.' :
        data.bills.length ? 'No sales returns recorded.' : 'Create a sales bill before recording a return.'}</p>}
    </section>}
    {draft && <Dialog title="New sales return" className="team-member-dialog sales-bill-dialog" busy={busy} onDismiss={() => setDraft(null)}>
      <form onSubmit={save}>
        <div className="dialog-body">
          <div className="return-selectors">
            <Dropdown label="Party" placeholder="Select party" value={draft.partyId} options={choices(data.parties)}
              disabled={busy} onChange={(partyId) => change({ partyId, billId: '', lines: {}, settlement: 'Credit', refundAccountId: '' })} />
            <Dropdown label="Original bill" placeholder={draft.partyId ? 'Select bill' : 'Select party first'}
              value={draft.billId} disabled={busy || !bills.length} options={bills.map((item) => ({
                value: item.id, label: [item.number, billDate(item.date), item.expired ? 'Expired' : money(item.netTotal)].join(' · '),
              }))} onChange={(billId) => change({ billId, lines: {}, settlement: 'Credit', refundAccountId: '' })} />
          </div>
          {bill && <>
            <div className="production-context">
              <strong>{bill.number} · {money(bill.netTotal)} current bill value</strong>
              <span>Return deadline {formatMaterialDate(bill.deadline)} · {bill.returnDays} days allowed</span>
            </div>
            {bill.expired ? <p className="error" role="alert">Return period expired on {formatMaterialDate(bill.deadline)}.</p> :
              !available ? <p className="muted">All items on this bill have already been returned.</p> :
                <div className="return-lines">
                  {bill.lines.map((line) => {
                    const remaining = line.billed - line.returned;
                    const selection = draft.lines[line.index] ?? {};
                    return <div className="return-line" key={line.index}>
                      <div><strong>{line.name}</strong><small className="flavour-row-meta">
                        Billed {line.quantity} {line.unit.toLowerCase()}{line.quantity === 1 ? '' : line.unit === 'Box' ? 'es' : 's'} · {remaining} bottles returnable
                      </small></div>
                      <label>Bottles to return<input type="number" min="0" max={remaining} step="1"
                        value={selection.quantity ?? ''} disabled={busy || remaining === 0}
                        onChange={(event) => changeLine(line.index, { quantity: event.target.value })} /></label>
                      <Dropdown label="Destination" value={selection.destination ?? ''} disabled={busy || !remaining}
                        placeholder="Select destination" options={[{ value: 'Stock', label: 'Back to stock' }, { value: 'Wastage', label: 'Wastage' }]
                          .filter((option) => data.destinations.includes(option.value))}
                        onChange={(destination) => changeLine(line.index, { destination })} />
                    </div>;
                  })}
                </div>}
          </>}
          {bill && !bill.expired && available && <div className="return-selectors">
            <Dropdown label="Return settlement" value={draft.settlement} disabled={busy}
              options={[{ value: 'Credit', label: 'Apply to customer ledger' },
                { value: 'Refund', label: 'Refund to customer', disabled: !bill.canRefund || !refundAccounts.length }]}
              onChange={(settlement) => change({ settlement, refundAccountId: '' })} />
            {draft.settlement === 'Refund' && <Dropdown label="Refund from account" value={draft.refundAccountId}
              options={refundAccounts} disabled={busy} placeholder="Select Cash or Bank"
              onChange={(refundAccountId) => change({ refundAccountId })} />}
            {!refundSupported && <p className="error">Refunds require the updated backend. Restart the backend and refresh this page.</p>}
            {refundSupported && bill.canRefund === false && <p className="muted">For a bill issued on credit, the return reduces the customer’s ledger balance.</p>}
            {refundSupported && bill.canRefund && !refundAccounts.length && <p className="muted">Add an active Cash or Bank account to record a refund.</p>}
          </div>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
          <button type="submit" className="primary"
            disabled={busy || !bill || bill.expired || !available || (draft.settlement === 'Refund' && !draft.refundAccountId)}>
            {busy ? 'Saving…' : 'Save return'}</button>
        </footer>
      </form>
    </Dialog>}
    {correction && <Dialog title={correction.mode === 'delete' ? 'Void sales return?' : 'Edit sales return'}
      className="team-member-dialog production-dialog" busy={busy} onDismiss={() => setCorrection(null)}>
      <form onSubmit={saveCorrection}>
        <div className="dialog-body">
          <strong>{correction.item.number}</strong>
          {correction.mode === 'delete' ? <p>Void this return and reverse its stock and customer ledger adjustment?</p> : <>
            {correction.item.lines.map((line, index) => <Dropdown key={line.lineIndex}
              label={line.name + ' · ' + quantityLabel(line.bottles, 'Bottle')} value={correction.lines[index].destination}
              options={[{ value: 'Stock', label: 'Back to stock' }, { value: 'Wastage', label: 'Wastage' }]}
              disabled={busy} onChange={(destination) => setCorrection((current) => ({ ...current,
                lines: current.lines.map((item, itemIndex) => itemIndex === index ? { ...item, destination } : item),
              }))} />)}
            {correction.item.refund && <Dropdown label="Refund account" value={correction.refundAccountId} disabled={busy}
              options={[...refundAccounts, ...(!refundAccounts.some(({ value }) => value === correction.item.refund.accountId) ?
                [{ value: correction.item.refund.accountId, label: correction.item.refund.accountName }] : [])]}
              onChange={(refundAccountId) => setCorrection((current) => ({ ...current, refundAccountId }))} />}
          </>}
          {formError && <p className="error" role="alert">{formError}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" autoFocus={correction.mode === 'delete'} disabled={busy} onClick={() => setCorrection(null)}>Cancel</button>
          {correction.mode === 'delete' ?
            <IconActionButton action="delete" type="submit" label="Void return" disabled={busy} aria-busy={busy} /> :
            <button type="submit" className="primary" disabled={busy}>Save changes</button>}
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
          <strong>{line.name}</strong> · {line.bottles} {line.bottles === 1 ? 'bottle' : 'bottles'} · {line.destination === 'Stock' ? 'Back to stock' : 'Wastage'}
          <small className="flavour-row-meta">{money(line.total)} credit · {money(line.gst)} GST included</small>
        </li>)}</ul>
        {detail.refund ? <strong>Refunded {money(detail.refund.amount)} from {detail.refund.accountName}</strong>
          : <strong>Total credit {money(detail.total)}</strong>}
      </div>
      <footer className="dialog-footer actions"><button type="button" onClick={() => setDetail(null)}>Close</button></footer>
    </Dialog>}
  </>;
}
