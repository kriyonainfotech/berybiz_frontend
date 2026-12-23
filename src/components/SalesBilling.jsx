import { useCallback, useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import MobileNumberField from './MobileNumberField.jsx';
import { salesInvoicePdf } from './attendancePdf.js';
import { trStatic, useLanguage } from '../i18n/index.jsx';
import './SalesBilling.css';

const choices = (values, tr) => values.map((value) => ({ value, label: tr ? tr(value) : value }));
const money = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const billDate = (value) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const paise = (value) => Math.round(Number(value) * 100);
const newLine = () => ({ key: crypto.randomUUID(), flavourId: '', unit: 'Bottle', quantity: '1', discount: '' });
const emptyCustomer = () => ({ id: crypto.randomUUID(), name: '', number: '', address: '', gst: '' });
const newBill = () => ({ id: crypto.randomUUID(), partyId: '', newCustomer: emptyCustomer(), category: '', fulfilment: 'Pickup', driverId: '',
  payment: 'Paid', accountId: '', newAccount: { name: '', type: 'Cash', partner: '' }, returnDays: '0', billDiscount: '', lines: [newLine()] });

function estimateBill(draft, flavours) {
  const billDiscount = paise(draft.billDiscount);
  const items = draft.lines.map((line) => {
    const price = flavours.find((flavour) => flavour.id === line.flavourId)?.pricing;
    const quantity = Number(line.quantity);
    const discount = paise(line.discount);
    if (!price || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000 || discount < 0) return null;
    const amount = quantity * (line.unit === 'Box' ? price.boxPrice : price.bottlePrice) - discount;
    return amount > 0 ? { amount, price } : null;
  });
  if (items.some((item) => !item) || !Number.isSafeInteger(billDiscount) || billDiscount < 0) return null;
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (billDiscount >= subtotal) return null;
  const roundRatio = (amount, numerator, denominator) =>
    Number((BigInt(amount) * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator));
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
  return { billDiscount, taxable, gst, total: taxable + gst };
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
    <div><dt>{tr('Before GST')}</dt><dd>{money(bill.taxable)}</dd></div>
    <div><dt>{tr('GST')}</dt><dd>{money(bill.gst)}</dd></div>
    {bill.returnedTotal > 0 && <>
      <div><dt>{tr('Original total')}</dt><dd>{money(bill.total)}</dd></div>
      <div><dt>{tr('Returns credited')}</dt><dd>{money(bill.returnedTotal)}</dd></div>
    </>}
    <div><dt>{tr(estimated ? 'Estimated total' : bill.returnedTotal > 0 ? 'Adjusted total' : 'Total')}</dt>
      <dd>{money(bill.netTotal ?? bill.total)}</dd></div>
  </dl>;
}

function Invoice({ bill, companyName, logoSource, company }) {
  const { tr } = useLanguage();
  return <article className="sales-invoice">
    <header>
      <div className="sales-invoice-brand"><img src={logoSource} alt="" /><strong>{companyName}</strong></div>
      <div><h2>{company?.invoiceTitle || tr('Sales invoice')} {bill.number}</h2><span>{billDate(bill.date)}</span></div>
    </header>
    {(company?.address || company?.gst) && <div className="sales-invoice-meta">
      <div>{company.address}</div>{company.gst && <div>{tr('Seller GSTIN')} {company.gst}</div>}
    </div>}
    <div className="sales-invoice-meta">
      <div><strong>{bill.party.name}</strong><div>{bill.party.address}</div><div>{bill.party.number}</div>
        {bill.party.gst && <div>GSTIN {bill.party.gst}</div>}</div>
      <div><strong>{bill.category} · {tr(bill.payment)}</strong>{bill.account && <div>{bill.account.name}</div>}
        <div>{tr('Return validity {days} days', { days: bill.returnDays })}</div>
        {bill.driver && <div>{tr('Dispatch with')} {bill.driver.name} · {bill.driver.vehicle}</div>}</div>
    </div>
    <Records headings={['Item', 'HSN', 'Quantity', 'Rate', 'Discount', 'GST', 'Total']}
      rows={bill.lines.map((line, index) => [index, line.name, line.hsn || '—', line.quantity + ' ' + tr(line.unit),
        money(line.rate), money(line.discount + line.allocatedDiscount),
        line.gstRate / 100 + '% · ' + money(line.gst), money(line.total)])} />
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
    invoiceFile(invoice, companyName, logoSource, data?.branding, tr).then((file) => { if (active) setShareFile(file); }).catch(() => {});
    return () => { active = false; };
  }, [invoice, companyName, logoSource, data?.branding, tr]);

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

  function payload() {
    const { newCustomer, newAccount, ...bill } = draft;
    return {
      ...bill,
      ...(draft.partyId === '__new__' && { newCustomer }),
      ...(draft.payment === 'Paid' && draft.accountId === '__new__' && { newAccount }),
      billDiscount: paise(draft.billDiscount),
      returnDays: Number(draft.returnDays),
      lines: draft.lines.map(({ key, ...line }) => ({ ...line, quantity: Number(line.quantity), discount: paise(line.discount) })),
    };
  }

  async function save(event) {
    event.preventDefault();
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
  async function savePdf() {
    try { download(shareFile ?? await invoiceFile(invoice, companyName, logoSource, data?.branding, tr)); } catch (failure) { setFormError(failure.message); }
  }
  async function downloadBillPdf(bill) {
    setError('');
    try { download(await invoiceFile(bill, companyName, logoSource, data?.branding, tr)); } catch (failure) { setError(failure.message); }
  }
  async function sharePdf() {
    try {
      await navigator.share({ files: [shareFile], title: tr('Invoice') + ' ' + invoice.number });
    } catch (failure) {
      if (failure.name !== 'AbortError') setFormError(failure.message);
    }
  }
  const whatsappText = invoice && [
    (data?.branding?.invoiceTitle || tr('Sales invoice')) + ' — ' + companyName,
    invoice.number + ' · ' + billDate(invoice.date),
    ...(data?.branding?.gst ? [tr('Seller GSTIN') + ': ' + data.branding.gst] : []),
    tr('Customer') + ': ' + invoice.party.name + (invoice.party.gst ? ' (GSTIN: ' + invoice.party.gst + ')' : ''),
    '---',
    ...invoice.lines.map((line) => {
      const hsn = line.hsn ? ' [HSN ' + line.hsn + ']' : '';
      const tax = ' | GST ' + Number(((line.gstRate ?? 0) / 100).toFixed(2)) + '%: ' + money(line.gst);
      return line.name + hsn + ' × ' + line.quantity + ' ' + tr(line.unit) + tax + ' = ' + money(line.total);
    }),
    '---',
    ...(invoice.billDiscount > 0 ? [tr('Bill discount') + ': ' + money(invoice.billDiscount)] : []),
    tr('Before GST') + ': ' + money(invoice.taxable),
    tr('GST') + ': ' + money(invoice.gst),
    tr('Total') + ': ' + money(invoice.total),
    ...(invoice.returnedTotal > 0 ? [
      tr('Returns credited') + ': ' + money(invoice.returnedTotal),
      tr('Adjusted total') + ': ' + money(invoice.netTotal ?? invoice.total),
    ] : []),
    tr('Payment') + ': ' + tr(invoice.payment),
    ...(data?.branding?.invoiceFooter ? [data.branding.invoiceFooter] : []),
  ].join('\n');

  const flavourOptions = data?.flavours.map((flavour) => ({
    value: flavour.id,
    label: flavour.name + (flavour.pricing ? ' · ' + tr('{count} bottles available', { count: flavour.bottles }) : ' · ' + tr('Pricing required')),
    disabled: !flavour.pricing,
  })) ?? [];
  const estimate = editor === 'bill' && !quote ? estimateBill(draft, data.flavours) : null;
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
            rows={matchingBills.map((bill) => [bill.id, <><strong>{bill.number}</strong><small className="flavour-row-meta">{billDate(bill.date)}</small></>,
              partyNames.get(bill.party.id) ?? bill.party.name, <ul className="sales-bill-items">{bill.lines.map((line, index) => <li key={index}>
                <strong>{line.name}</strong> · {line.quantity} {tr(line.unit === 'Box' ? (line.quantity === 1 ? 'box' : 'boxes') : (line.quantity === 1 ? 'bottle' : 'bottles'))}
              </li>)}</ul>, bill.category, bill.account?.name ?? tr(bill.payment),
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
          {editor === 'bill' && <>
            {!flavourOptions.length && <p className="muted">{tr('Add a flavour recipe in Flavour Making first.')}</p>}
            {flavourOptions.length > 0 && flavourOptions.every((option) => option.disabled) &&
              <p className="muted">{tr('Set sales pricing in Flavour Making to enable billing.')}</p>}
            <div className="sales-bill-workspace">
              <div className="sales-bill-main">
                <section className="sales-bill-section" aria-labelledby="sales-customer-heading">
                <h3 id="sales-customer-heading">{tr('Customer & payment')}</h3>
                  <div className="sales-fields">
                    {draft.partyId === '__new__' ? <div className="contact-name-entry">
                      <label>{tr('Customer name')}
                        <span className="dropdown-control">
                          <input required maxLength="120" autoComplete="off" placeholder={tr('Enter customer name')}
                            value={draft.newCustomer.name} onChange={(event) => change({
                              newCustomer: { ...draft.newCustomer, name: event.target.value },
                            })} />
                          <button type="button" className="dropdown-clear" aria-label={tr('Back to saved customers')}
                            title={tr('Back to saved customers')} onClick={() => change({ partyId: '', category: '' })}>&times;</button>
                        </span>
                      </label>
                    </div> : <Dropdown label={tr('Customer')} value={draft.partyId} disabled={busy}
                      placeholder={data.parties.length ? tr('Select customer') : tr('Select or add customer')}
                      options={[...data.parties.map((party) => ({ value: party.id, label: party.name })),
                        { value: '__new__', label: tr('+ New customer') }]}
                      onChange={(id) => change(id === '__new__'
                        ? { partyId: id, category: draft.category || data.categories[0] || '' }
                        : { partyId: id, category: data.parties.find((party) => party.id === id)?.category ?? '' })} />}
                    <Dropdown label={tr('Category')} value={draft.category} options={choices(data.categories, tr)} disabled={busy} onChange={(category) => change({ category })} />
                    {draft.partyId === '__new__' && <>
                      <MobileNumberField value={draft.newCustomer.number}
                        onChange={(number) => change({ newCustomer: { ...draft.newCustomer, number } })} />
                      <label>{tr('Customer address')}<input required maxLength="350" value={draft.newCustomer.address}
                        onChange={(event) => change({ newCustomer: { ...draft.newCustomer, address: event.target.value } })} /></label>
                      <label>{tr('GSTIN (optional)')}<input maxLength="15" value={draft.newCustomer.gst}
                        onChange={(event) => change({ newCustomer: { ...draft.newCustomer, gst: event.target.value.toUpperCase() } })} /></label>
                    </>}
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
                      disabled={busy} onChange={(fulfilment) => change({ fulfilment, driverId: '' })} />
                    {draft.fulfilment === 'Dispatch' && <Dropdown label={tr('Driver')} value={draft.driverId} disabled={busy}
                      placeholder={tr('Select a saved driver')} options={(data.drivers ?? []).map((driver) => ({
                        value: driver.id, label: driver.name + ' · ' + driver.vehicle,
                      }))} onChange={(driverId) => change({ driverId })} />}
                    <label>{tr('Return validity (days)')}<input type="number" required min="0" max="3650" value={draft.returnDays}
                      onChange={(event) => change({ returnDays: event.target.value })} /></label>
                  </div>
                </section>
                <section className="sales-bill-section sales-items-section" aria-labelledby="sales-items-heading">
                  <div className="sales-line-heading"><h3 id="sales-items-heading">{tr('Bill items')}</h3>
                    <button type="button" disabled={busy || draft.lines.length >= 50} onClick={() => change({ lines: [...draft.lines, newLine()] })}>{tr('+ Add item')}</button>
                  </div>
                  {draft.lines.map((line) => {
                    const flavour = data.flavours.find((item) => item.id === line.flavourId);
                    const price = flavour?.pricing;
                    const packSize = Number(flavour?.packSize) || 1;
                    const reserved = flavour ? draft.lines.reduce((sum, other) => {
                      if (other.key === line.key || other.flavourId !== line.flavourId) return sum;
                      return sum + Number(other.quantity) * (other.unit === 'Box' ? packSize : 1);
                    }, 0) : 0;
                    const availableBottles = flavour ? Math.max(0, flavour.bottles - reserved) : 0;
                    const boxesAvailable = flavour ? Math.floor(availableBottles / packSize) : 0;
                    const looseAvailable = flavour ? availableBottles % packSize : 0;
                    const availableQuantity = line.unit === 'Box' ? boxesAvailable : availableBottles;
                    const maxQuantity = flavour ? Math.min(100000, availableQuantity) : 100000;
                    return <div className="sales-line" key={line.key}>
                      <Dropdown label={tr('Flavour')} value={line.flavourId} disabled={busy || !flavourOptions.length} options={flavourOptions}
                        placeholder={flavourOptions.length ? tr('Select flavour') : tr('No flavours available')}
                        onChange={(flavourId) => changeLine(line.key, { flavourId })} />
                      <Dropdown label={tr('Unit')} value={line.unit} disabled={busy} options={choices(data.units, tr)}
                        onChange={(unit) => changeLine(line.key, { unit })} />
                      <label>{tr('Quantity')}<input type="number" required min="1" max={maxQuantity} value={line.quantity}
                        onChange={(event) => changeLine(line.key, { quantity: event.target.value })} /></label>
                      <Amount label={tr('Item discount (₹)')} value={line.discount} onChange={(discount) => changeLine(line.key, { discount })} />
                      <MaterialActions label={tr('bill item')} deleteTitle={tr('Remove')} disabled={busy || draft.lines.length === 1}
                        onDelete={() => change({ lines: draft.lines.filter((item) => item.key !== line.key) })} />
                      {price && <small className="muted sales-line-availability">
                        <strong>
                          {line.unit === 'Box'
                            ? `${boxesAvailable} ${tr(boxesAvailable === 1 ? 'full box' : 'full boxes')}`
                            : `${availableBottles} ${tr(availableBottles === 1 ? 'bottle' : 'bottles')}`}
                        </strong>
                        {line.unit === 'Box'
                          ? ` · ${looseAvailable} ${tr(looseAvailable === 1 ? 'loose bottle' : 'loose bottles')} ${tr('available')}`
                          : ` (${boxesAvailable} ${tr(boxesAvailable === 1 ? 'box' : 'boxes')}${looseAvailable ? ` · ${looseAvailable} ${tr('loose')}` : ''}) ${tr('available')}`}
                        {' · '}{money(line.unit === 'Box' ? price.boxPrice : price.bottlePrice)} {tr('per')} {tr(line.unit.toLowerCase())}
                        {' · '}{tr('{count} bottles per box', { count: flavour.packSize })} · {tr(price.taxMode)}
                      </small>}
                      {flavour && Number(line.quantity) > maxQuantity && <p className="error sales-line-stock" role="alert">
                        {maxQuantity === 0 ? tr('No stock available for this line.') :
                          tr('Maximum available for this line:') + ' ' + maxQuantity + ' ' + tr(line.unit === 'Box' ? 'box(es).' : 'bottle(s).')}
                      </p>}
                    </div>;
                  })}
                </section>
              </div>
              <aside className="sales-bill-section sales-bill-summary" aria-labelledby="sales-summary-heading">
                <h3 id="sales-summary-heading">{tr('Bill summary')}</h3>
                <Amount label={tr('Bill discount (₹)')} value={draft.billDiscount} onChange={(billDiscount) => change({ billDiscount })} />
                {(quote || estimate) && <InvoiceTotals bill={quote ?? estimate} estimated={!quote} />}
                {!quote && <p className="muted">{estimate
                  ? tr('Review totals to verify this amount before saving.')
                  : tr('Select a flavour and enter quantity to see the total.')}</p>}
              </aside>
            </div>
          </>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </div>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? tr('Working…') : quote ? tr('Save bill') : tr('Review totals')}</button>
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
      <div className="dialog-body"><Invoice bill={invoice} companyName={companyName} logoSource={logoSource} company={data?.branding} />
        {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}</div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => window.print()}>{tr('Print')}</button>
        <button type="button" onClick={savePdf}>{tr('Download PDF')}</button>
        {shareFile && navigator.canShare?.({ files: [shareFile] }) && <button type="button" onClick={sharePdf}>{tr('Share PDF')}</button>}
        {(() => {
          const digits = String(invoice.party?.number ?? '').replace(/\D/g, '').slice(-10);
          const waHref = (digits ? 'https://wa.me/91' + digits : 'https://wa.me/') + '?text=' + encodeURIComponent(whatsappText);
          return <a className="sales-share" href={waHref} target="_blank" rel="noreferrer">{tr('WhatsApp summary')}</a>;
        })()}
      </footer>
    </Dialog>}
  </>;
}
