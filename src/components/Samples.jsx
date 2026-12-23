import { useEffect, useState } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import './Samples.css';
import PageHeader from './PageHeader.jsx';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const amount = (paise) => money.format(paise / 100);
const sampleQuantity = ({ quantity, unit }, tr) => quantity + ' ' +
  tr(unit === 'Carton' ? (quantity === 1 ? 'carton' : 'cartons') : (quantity === 1 ? 'bottle' : 'bottles'));

function stockLabel({ bottles, packSize }, tr) {
  if (!packSize) return bottles + ' ' + tr('bottles');
  const boxes = Math.floor(bottles / packSize);
  const loose = bottles % packSize;
  return bottles + ' ' + tr('bottles') + ' / ' + boxes + ' ' + tr(boxes === 1 ? 'full carton' : 'full cartons') +
    (loose ? ' + ' + loose + ' ' + tr('loose') : '');
}

export default function Samples({ api, Dialog, canCreate, navigation }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [recipient, setRecipient] = useState('');
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    api('samples').then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setFormError('');
    try {
      setError('');
      await api('samples', 'POST', { ...fields, id: editor.id, day: editor.day, quantity: Number(fields.quantity) });
      setEditor(null);
      try {
        setData(await api('samples'));
      } catch (failure) {
        setError(tr('Sample recorded. Could not refresh history.') + ' ' + translateMessage(failure.message));
      }
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const recipientKey = (sample) => sample.partyId ? 'party:' + sample.partyId : 'person:' + (sample.recipient ?? '').toLowerCase();
  const recipients = new Map(data?.samples.map((sample) => [recipientKey(sample), sample.recipient]));
  const history = data?.samples.filter((sample) => !recipient || recipientKey(sample) === recipient) ?? [];
  const products = data?.products ?? [];
  const product = products.find((item) => item.id === editor?.flavourId);
  const bottles = Number(editor?.quantity || 0) * (editor?.unit === 'Carton' ? product?.packSize ?? 0 : 1);
  const multiplier = editor?.unit === 'Carton' ? product?.packSize : 1;

  return <section className="outlet-module">
    <PageHeader title={tr('Samples')}>
      {canCreate && data && <button type="button" className="primary" onClick={() => {
        setFormError('');
        setEditor({ id: crypto.randomUUID(), partyId: '', recipientType: 'party', day: data.today, flavourId: '', unit: 'Bottle', quantity: '' });
      }}>{tr('Record sample')}</button>}
    </PageHeader>
    {navigation}
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {!data && !error && <p role="status">{tr('Loading samples…')}</p>}
    {data && <div className="outlet-workspace">
      <div className="outlet-toolbar">
        <h2>{tr('Sample history')}</h2>
        <Dropdown ariaLabel={tr('Recipient')} value={recipient} onChange={setRecipient}
          options={[{ value: '', label: tr('All recipients') },
            ...[...recipients].map(([value, label]) => ({ value, label }))]} />
      </div>
      {history.length > 0 && <dl className="sample-summary sample-history-summary">
        <div><dt>{tr('Samples recorded')}</dt><dd>{history.length}</dd></div>
        <div><dt>{tr('Bottles issued')}</dt><dd>{history.reduce((total, sample) => total + sample.bottles, 0)}</dd></div>
        <div><dt>{tr('Total sample expense')}</dt><dd>{amount(history.reduce((total, sample) => total + sample.cost, 0))}</dd></div>
      </dl>}
      {history.length ? <>
        <ul className="sample-history-list">
          {history.map((sample) => <li key={sample.id} className="sample-history-card">
            <div className="sample-card-heading">
              <div>
                <h3>{sample.name}</h3>
                <p>{sampleQuantity(sample, tr)}{sample.unit === 'Carton' && ' · ' + sample.bottles + ' ' + tr('bottles')}</p>
              </div>
              <strong className="sample-card-cost">{amount(sample.cost)}</strong>
            </div>
            <dl className="sample-card-details">
              <div><dt>{tr('Recipient')}</dt><dd>{sample.recipient}</dd></div>
              <div><dt>{tr('Given by')}</dt><dd>{sample.givenBy}</dd></div>
              {sample.purpose && <div className="sample-card-purpose"><dt>{tr('Purpose')}</dt><dd>{sample.purpose}</dd></div>}
            </dl>
            <footer><span>{sample.number}</span><time dateTime={sample.day}>{formatMaterialDate(sample.day)}</time></footer>
          </li>)}
        </ul>
        <div className="material-table-wrap sample-history-table-wrap">
        <table className="material-table" role="table">
          <thead role="rowgroup"><tr role="row">{['Date', 'Reference', 'Recipient', 'Product', 'Quantity', 'Purpose', 'Given by', 'Cost']
            .map((label) => <th key={label} scope="col" role="columnheader">{tr(label)}</th>)}</tr></thead>
          <tbody role="rowgroup">{history.map((sample) => <tr key={sample.id} role="row">
            <td role="cell" data-label={tr('Date')}>{sample.day}</td>
            <td role="cell" data-label={tr('Reference')}>{sample.number}</td>
            <td role="cell" data-label={tr('Recipient')}>{sample.recipient}</td>
            <td role="cell" data-label={tr('Product')}>{sample.name}</td>
            <td role="cell" data-label={tr('Quantity')}>{sampleQuantity(sample, tr)}
              {sample.unit === 'Carton' && <div>{sample.bottles} {tr('bottles')}</div>}</td>
            <td role="cell" data-label={tr('Purpose')}>{sample.purpose}</td>
            <td role="cell" data-label={tr('Given by')}>{sample.givenBy}</td>
            <td role="cell" data-label={tr('Cost')}>{amount(sample.cost)}</td>
          </tr>)}</tbody>
        </table>
        </div>
      </> : <p className="dialog-body">{tr('No samples recorded.')}</p>}
    </div>}
    {editor && <Dialog title={tr('Record sample')} className="outlet-dialog sample-dialog" busy={busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={submit}>
        <fieldset className="dialog-body outlet-fields sample-fields" disabled={busy}>
          <section className="sample-section">
            <h3>{tr('Recipient')}</h3>
            <div className="sample-recipient-toggle" role="group" aria-label={tr('Recipient type')}>
              {['party', 'person'].map((type) => <button type="button" key={type}
                aria-pressed={editor.recipientType === type}
                onClick={() => setEditor({ ...editor, recipientType: type, partyId: '' })}>
                {type === 'party' ? tr('Saved party') : tr('Person')}
              </button>)}
            </div>
            <input type="hidden" name="partyId" value={editor.partyId} />
            {editor.recipientType === 'party' ? <Dropdown label={tr('Party')} placeholder={tr('Select a party')}
              options={data.parties.map(({ id, name }) => ({ value: id, label: name }))}
              value={editor.partyId} disabled={busy}
              onChange={(partyId) => setEditor({ ...editor, partyId })} /> :
              <label>{tr('Person')}<input name="person" placeholder={tr('Full name')} maxLength={120} required /></label>}
          </section>

          <section className="sample-section">
            <h3>{tr('Sample details')}</h3>
            <input type="hidden" name="flavourId" value={editor.flavourId} />
            <Dropdown label={tr('Flavour')} placeholder={tr('Select a flavour')} value={editor.flavourId} disabled={busy}
              options={products.map((item) => ({ value: item.id, disabled: !item.bottleCost,
                label: item.name + ' (' + stockLabel(item, tr) + ')' + (item.bottleCost ? '' : ' - ' + tr('cost required')) }))}
              onChange={(flavourId) => setEditor({ ...editor, flavourId, unit: 'Bottle', quantity: '' })} />
            <div className="sample-field-row">
              <input type="hidden" name="unit" value={editor.unit} />
              <Dropdown label={tr('Unit')} value={editor.unit} disabled={busy} options={[
                { value: 'Bottle', label: tr('Bottle') },
                ...(product?.packSize ? [{
                  value: 'Carton', label: tr('Carton ({count} bottles)', { count: product.packSize }), disabled: product.packSize > product.bottles,
                }] : []),
              ]} onChange={(unit) => setEditor({ ...editor, unit, quantity: '' })} />
              <label>{tr('Quantity')}<input name="quantity" type="number" min="1" step="1" required value={editor.quantity}
                max={product && multiplier ? Math.floor(product.bottles / multiplier) : undefined}
                onChange={(event) => setEditor({ ...editor, quantity: event.target.value })} /></label>
            </div>
            <label>{tr('Purpose')}<input name="purpose" placeholder={tr('e.g. Product tasting')} maxLength={300} required /></label>
            <div className="sample-field-row">
              <label>{tr('Given by')}<input name="givenBy" maxLength={120} required /></label>
              <ExpiryCalendar label={tr('Date')} value={editor.day} max={data.today} todayValue={data.today} required disabled={busy}
                onChange={(day) => setEditor((current) => ({ ...current, day }))} />
            </div>
          </section>

          {product && <dl className="sample-summary" aria-live="polite">
            <div><dt>{tr('Available stock')}</dt><dd>{product.bottles} {tr('bottles')}</dd>
              {product.packSize > 0 && <small>
                {tr('{boxes} full cartons + {loose} loose', { boxes: Math.floor(product.bottles / product.packSize), loose: product.bottles % product.packSize })}
              </small>}
            </div>
            <div><dt>{tr('Stock deduction')}</dt><dd>{bottles} {tr('bottles')}</dd></div>
            <div><dt>{tr('Sample expense')}</dt><dd>{amount(product.bottleCost * bottles)}</dd></div>
          </dl>}
          {!products.some((item) => item.bottleCost > 0) && <p>{tr('Add finished stock and configure its cost per bottle to issue a sample.')}</p>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={busy || !product || (editor.recipientType === 'party' && !editor.partyId)}>{busy ? tr('Saving…') : tr('Record sample')}</button>
        </footer>
      </form>
    </Dialog>}
  </section>;
}
