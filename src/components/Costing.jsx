import { IconActionButton } from './MaterialActions.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import PageHeader from './PageHeader.jsx';
import './Costing.css';
import { useLanguage } from '../i18n/index.jsx';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const quantity = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });

export default function Costing({ api, Dialog, canEdit }) {
  const { tr, translateMessage } = useLanguage();
  const money = (value) => value == null ? tr('Unavailable') : inr.format(value / 100);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api('costing').then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api]);

  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setData(await api('costing'));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError('');
    const form = new FormData(event.currentTarget);
    try {
      await api('costing/' + encodeURIComponent(draft.id), 'PUT',
        Object.fromEntries(data.overheadFields.map(({ id }) => [id, Math.round(Number(form.get(id)) * 100)])));
      setDraft(null);
      await refresh();
    } catch (failure) {
      setFormError(failure.message);
      setBusy(false);
    }
  }

  const flavours = data?.flavours ?? [];
  const flavour = flavours.find(({ id }) => id === selected) ?? flavours[0];
  const marginColumns = flavour ? [
    { label: 'Bottle', value: flavour.bottleMargin },
    { label: 'Box', value: flavour.boxMargin },
  ] : [];

  const operatingTotal = draft ? Object.values(draft.values)
    .reduce((total, value) => total + Math.round(Number(value) * 100), 0) : 0;
  const projectedBottleCost = draft?.bottleCost != null
    ? draft.bottleCost - Object.values(draft.overheads).reduce((total, value) => total + value, 0) + operatingTotal
    : null;

  return <div className="outlet-module costing-page">
    <PageHeader title={tr('Costing Panel')}>
      <button type="button" disabled={busy} onClick={refresh}>{tr('Refresh rates')}</button>
    </PageHeader>
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {!data && !error && <p role="status">{tr('Loading costing sheets...')}</p>}
    {data && !flavour && <p>{tr('Create a flavour recipe to calculate its cost.')}</p>}
    {flavour && <>
      <div className="costing-selector">
        <Dropdown label={tr('Flavour')} options={flavours.map(({ id, name }) => ({ value: id, label: name }))}
          value={flavour.id} onChange={setSelected} />
        <p>{flavour.machine} / {flavour.packSize} {tr('bottles per box')}</p>
      </div>
      <dl className="costing-totals">
        <div><dt>{tr('Cost per bottle')}</dt><dd>{money(flavour.bottleCost)}</dd></div>
        <div><dt>{tr('Cost per box')}</dt><dd>{money(flavour.boxCost)}</dd></div>
        <div><dt>{tr('Sales guard per bottle')}</dt><dd>{money(flavour.usedCost)}</dd></div>
      </dl>
      {flavour.bottleCost === null && <p>{tr('Complete the recipe purchase rates to calculate live costs.')}
        {flavour.usedCost !== null && ' ' + tr('Sales currently uses the saved bottle cost.')}</p>}
      <section className="outlet-workspace costing-section">
        <h2>{tr('Material cost per bottle')}</h2>
        <div className="material-table-wrap"><table className="material-table costing-material-table" role="table">
          <thead role="rowgroup"><tr role="row">{['Material', 'Recipe quantity', 'Latest purchase rate', 'Cost per bottle']
            .map((label) => <th key={label} scope="col" role="columnheader">{tr(label)}</th>)}</tr></thead>
          <tbody role="rowgroup">{flavour.materials.map((material) => <tr key={material.productId} role="row">
            <td role="cell" data-label={tr('Material')}>{material.name}{material.category && <div><small>{material.category}</small></div>}</td>
            <td role="cell" data-label={tr('Recipe quantity')}>{quantity.format(material.recipeQuantity)} {material.unit}</td>
            <td role="cell" data-label={tr('Latest purchase rate')}>{material.rate === null ? tr('Purchase rate needed') : money(material.rate) + ' / ' + material.stockUnit}</td>
            <td role="cell" data-label={tr('Cost per bottle')}>{money(material.cost)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <div className="costing-details">
        <section className="outlet-workspace costing-section costing-overheads-section">
          <div className="costing-section-heading">
            <h2>{tr('Operating cost per bottle')}</h2>
            {canEdit && <IconActionButton action="edit" label={tr('Edit costs for {name}', { name: flavour.name })} onClick={() => { setFormError('');
              setDraft({ ...flavour, values: Object.fromEntries(data.overheadFields.map(({ id }) =>
                [id, (flavour.overheads[id] / 100).toFixed(2)])) }); }} />}
          </div>
          <dl className="costing-operating">
            {data.overheadFields.map(({ id, label }) => <div key={id}><dt>{tr(label)}</dt><dd>{money(flavour.overheads[id])}</dd></div>)}
          </dl>
        </section>
        <section className="outlet-workspace costing-section">
          <h2>{tr('Margins at current selling prices')}</h2>
          <div className="costing-margins">
            {marginColumns.map(({ label, value }) => <article key={label}>
              <h3>{tr(label)}</h3>
              {value ? <dl className="costing-operating">
                <div><dt>{tr('Selling price')}</dt><dd>{money(value.price)}</dd></div>
                <div><dt>{tr('Revenue before GST')}</dt><dd>{money(value.net)}</dd></div>
                <div className="costing-margin-result"><dt>{tr('Margin')}</dt><dd data-loss={value.profit < 0}>
                  {money(value.profit)}{value.percent !== null && <span> ({value.percent.toFixed(1)}%)</span>}
                </dd></div>
              </dl> : <p>{tr('Price or cost unavailable')}</p>}
            </article>)}
          </div>
        </section>
      </div>
    </>}
    {draft && <Dialog title={tr('Operating costs for {name}', { name: draft.name })} className="outlet-dialog costing-edit-dialog"
      busy={busy} onDismiss={() => setDraft(null)}>
      <form onSubmit={save}>
        <fieldset className="dialog-body outlet-fields costing-edit-body" disabled={busy}>
          <p className="costing-edit-instruction">{tr('Enter costs in rupees per bottle. For a batch expense, divide the rupee amount by the number of bottles produced.')}</p>
          <div className="costing-edit-grid">
            {data.overheadFields.map(({ id, label }) => <label key={id}>{tr(label)}
              <span className="costing-money-input">
                <span aria-hidden="true">{'\u20b9'}</span>
                <input name={id} type="number" min="0" max="1000000" step=".01" value={draft.values[id]} required
                  aria-label={tr('{label} in rupees per bottle', { label: tr(label) })}
                  onChange={(event) => setDraft({ ...draft, values: { ...draft.values, [id]: event.target.value } })} />
                <small aria-hidden="true">{tr('/ bottle')}</small>
              </span>
            </label>)}
          </div>
          <dl className="costing-edit-preview" aria-live="polite">
            <div><dt>{tr('Operating cost / bottle')}</dt><dd>{money(operatingTotal)}</dd></div>
            <div><dt>{tr('Total cost / bottle')}</dt><dd>{money(projectedBottleCost)}</dd></div>
            <div><dt>{tr('Total cost / box')}</dt><dd>{money(projectedBottleCost == null ? null : projectedBottleCost * draft.packSize)}</dd>
              <small>{draft.packSize} {tr('bottles per box')}</small></div>
          </dl>
          {projectedBottleCost === null && <p className="costing-edit-instruction">{tr('Add the missing purchase rates to preview total cost.')}</p>}
          {formError && <p className="error" role="alert">{translateMessage(formError)}</p>}
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={busy} onClick={() => setDraft(null)}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? tr('Saving...') : tr('Save costs')}</button>
        </footer>
      </form>
    </Dialog>}
  </div>;
}
