import PageHeader from './PageHeader.jsx';
import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const options = (values, tr) => values.map((value) => ({ value, label: tr ? tr(value) : value }));
const quantity = new Intl.NumberFormat('en-IN', { maximumSignificantDigits: 8 });
const amountPerBottle = (line, bottleMl) => Number(line.quantity) * (line.basis === 'Litre' ? bottleMl / 1000 : 1);
const amountPerLitre = (line, bottleMl) => line.basis === 'Litre' ? Number(line.quantity) : amountPerBottle(line, bottleMl) * 1000 / bottleMl;
const basisOptions = (values, tr) => values.map((value) => ({ value, label: tr('Per ' + value.toLowerCase()) }));
const unitLabel = (unit, tr) => ({ Nos: tr ? tr('pieces') : 'pieces', KG: 'kg', Gram: 'g', Litre: 'L', ML: 'ml' })[unit] ?? unit;
const unitGroups = [['Nos'], ['KG', 'Gram'], ['Litre', 'ML']];
const unitFactor = { Nos: 1, KG: 1000, Gram: 1, Litre: 1000, ML: 1 };
const compatibleWith = (unit, groups) => (groups ?? unitGroups).find((group) => group.includes(unit)) ?? [];
const displayAmount = (amount, unit) => unit && Number.isFinite(amount) && amount > 0 ? quantity.format(amount) + ' ' + unit : '—';
const recipeAmount = (amount, unit, tr) =>
  quantity.format(amount) + ' ' + (unit === 'Nos' && amount === 1 ? (tr ? tr('piece') : 'piece') : unitLabel(unit, tr));
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
const newLine = () => ({ key: crypto.randomUUID(), productId: '', quantity: '', basis: 'Bottle' });
const paise = (value) => Math.round(Number(value) * 100);
const taxModes = ['GST included', 'GST extra', 'No GST'];
const priceFields = [
  ['bottlePrice', 'Bottle price (₹)'], ['boxPrice', 'Box price (₹)'], ['bottleCost', 'Fallback cost per bottle before GST (₹)'],
];

function stockPack(product) {
  if (product?.unit !== 'Nos') return {};
  const { packMl, packGrams } = product;
  if (packMl || packGrams || product.category !== 'Ingredient') return { packMl, packGrams };

  const match = product.name.match(/\b(\d+(?:\.\d+)?)\s*(ml|l|g|kg)\s+(?:can|bottle|pack|bag|jar|drum)$/i);
  if (!match) return {};
  const unit = match[2].toLowerCase();
  const size = Number(match[1]) * (unit === 'l' || unit === 'kg' ? 1000 : 1);
  if (size < 0.001 || size > 1000000) return {};
  return unit === 'ml' || unit === 'l' ? { packMl: size } : { packGrams: size };
}

function estimatedBottleCost(recipe, materials) {
  let cost = 0;
  for (const line of recipe.lines) {
    const product = materials.find((item) => item.id === line.productId);
    if (!Number.isFinite(product?.purchaseRatePaise)) return null;
    const unit = line.unit ?? product.unit;
    const stockUnit = line.stockUnit ?? product.unit;
    const pack = stockPack(product);
    const conversion = stockUnit === 'Nos' && unit !== 'Nos'
      ? (['ML', 'Litre'].includes(unit) ? line.packMl || pack.packMl : line.packGrams || pack.packGrams)
      : unitFactor[stockUnit];
    const amount = amountPerBottle(line, Number(recipe.bottleMl));
    if (!conversion || !Number.isFinite(amount) || amount <= 0) return null;
    cost += amount * unitFactor[unit] / conversion * product.purchaseRatePaise;
  }
  return Number.isFinite(cost) && cost > 0 ? Math.ceil(cost) : null;
}

function RecipeForm({ recipe, data, busy, error, onSave, onClose }) {
  const { tr, translateMessage } = useLanguage();
  const [draft, setDraft] = useState(recipe
    ? { ...recipe, lines: recipe.lines.map((line) => ({ ...line, key: crypto.randomUUID() })) }
    : { name: '', machine: 'Soda', bottleMl: 250, packSize: 24, effectiveDate: today(), lines: [newLine()] });
  const [validation, setValidation] = useState('');
  const [billingEnabled, setBillingEnabled] = useState(Boolean(recipe?.pricing));
  const [pricing, setPricing] = useState(() => ({
    ...Object.fromEntries(priceFields.map(([key]) => [key, recipe?.pricing ? String(recipe.pricing[key] / 100) : ''])),
    hsn: recipe?.pricing?.hsn ?? '',
    taxMode: recipe?.pricing?.taxMode ?? 'GST extra',
    gstRate: String((recipe?.pricing?.gstRate ?? 0) / 100),
  }));
  const updatePricing = (patch) => setPricing((current) => ({ ...current, ...patch }));
  const estimatedCost = billingEnabled ? estimatedBottleCost(draft, data.materials) : null;
  const change = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const changeLine = (key, updates) => {
    setDraft((current) => ({ ...current, lines: current.lines.map((line) => line.key === key ? { ...line, ...updates } : line) }));
  };

  function submit(event) {
    event.preventDefault();
    if (draft.lines.some((line) => !line.productId) || !draft.effectiveDate) {
      setValidation('Select a material for every ingredient and choose a recipe date.');
      return;
    }
    if (billingEnabled && !data.taxModes) {
      setValidation('Restart the backend to save sales pricing with this recipe.');
      return;
    }
    setValidation('');
    const savedPricing = billingEnabled ? {
      ...pricing, hsn: pricing.hsn.trim(), bottlePrice: paise(pricing.bottlePrice), boxPrice: paise(pricing.boxPrice),
      bottleCost: paise(pricing.bottleCost), gstRate: pricing.taxMode === 'No GST' ? 0 : paise(pricing.gstRate),
    } : null;
    onSave({ ...draft, bottleMl: Number(draft.bottleMl), packSize: Number(draft.packSize), pricing: savedPricing,
      lines: draft.lines.map(({ productId, basis, unit, packMl, packGrams, quantity: amount }) =>
        ({ productId, basis, unit, packMl: packMl ? Number(packMl) : undefined,
          packGrams: packGrams ? Number(packGrams) : undefined, quantity: Number(amount) })) });
  }

  return <form onSubmit={submit}>
    <div className="dialog-body">
      {(validation || error) && <p className="error" role="alert">{validation ? tr(validation) : translateMessage(error)}</p>}
      <fieldset disabled={busy} className="flavour-fields">
        <label>{tr('Flavour name')}<input autoFocus required maxLength={120} value={draft.name} onChange={(e) => change('name', e.target.value)} /></label>
        <Dropdown label={tr('Machine type')} options={options(data.machines, tr)} value={draft.machine} disabled={busy} onChange={(value) => change('machine', value)} />
        <label>{tr('Bottle size (ml)')}<input required type="number" min="1" max="100000" value={draft.bottleMl} onChange={(e) => change('bottleMl', e.target.value)} /></label>
        <label>{tr('Bottles per box')}<input required type="number" min="1" max="10000" value={draft.packSize} onChange={(e) => {
          const packSize = e.target.value;
          if (pricing.bottlePrice && paise(pricing.boxPrice) === paise(pricing.bottlePrice) * Number(draft.packSize)) {
            updatePricing({ boxPrice: packSize ? String(paise(pricing.bottlePrice) * Number(packSize) / 100) : '' });
          }
          change('packSize', packSize);
        }} /></label>
        <ExpiryCalendar label={tr('Recipe date')} required disabled={busy} value={draft.effectiveDate} todayValue={today()} onChange={(value) => change('effectiveDate', value)} />
      </fieldset>
      <fieldset disabled={busy} className="flavour-ingredients">
        <legend>{tr('Ingredients & packaging')}</legend>
        <p className="muted flavour-ingredient-hint">{tr('Choose what goes into one bottle. For example, add 1 cap and 5 g of sugar.')}</p>
        {!data.materials.length && <p className="muted">{tr('Add raw materials in Purchase & Stock → Products to use them here.')}</p>}
        {draft.lines.map((line, index) => {
          const material = data.materials.find((item) => item.id === line.productId);
          const knownPack = stockPack(material);
          const stockUnit = material?.unit ?? line.stockUnit ?? line.unit;
          const unit = line.unit ?? stockUnit;
          const isPieceStock = stockUnit === 'Nos';
          const compatibleUnits = isPieceStock ? ['Nos', 'Gram', 'KG', 'ML', 'Litre'] : compatibleWith(stockUnit, data.unitGroups);
          const isLiquid = unit === 'Litre' || unit === 'ML';
          const perBottle = amountPerBottle(line, draft.bottleMl);
          const bottleAmount = isLiquid ? perBottle * unitFactor[unit] : perBottle;
          const choices = data.materials.map((item) => ({
            value: item.id, label: item.category ? item.name + ' · ' + item.category : item.name,
            disabled: draft.lines.some((other) => other.key !== line.key && other.productId === item.id),
          }));
          if (line.productId && !material) choices.push({ value: line.productId, label: line.name });
          return <div className="flavour-line" key={line.key}>
            <Dropdown label={tr('Material')} placeholder={tr('Choose a product')} options={choices} value={line.productId} disabled={busy} onChange={(productId) => {
              if (productId === line.productId) return;
              const product = data.materials.find((item) => item.id === productId);
              const stockUnit = product?.unit;
              const { packMl, packGrams } = stockPack(product);
              const packedUnit = stockUnit === 'Nos' && (packMl ? 'ML' : packGrams ? 'Gram' :
                product.category === 'Ingredient' ? 'ML' : null);
              const group = compatibleWith(stockUnit, data.unitGroups);
              const preferred = stockUnit === 'KG' ? 'Gram' : stockUnit === 'Litre' ? 'ML' : stockUnit;
              changeLine(line.key, { productId, unit: packedUnit || (group.includes(preferred) ? preferred : stockUnit),
                stockUnit: undefined, packMl: packMl ?? '', packGrams: packGrams ?? '',
                quantity: stockUnit === 'Nos' && !packedUnit ? '1' : '', basis: 'Bottle' });
            }} />
            <label>{tr('Amount')}
              <input required type="number" min="0.000000001" max="1000000" step="any" value={line.quantity}
                onChange={(e) => changeLine(line.key, { quantity: e.target.value })} />
            </label>
            <Dropdown label={tr('Unit')} placeholder={tr('Select unit')} options={compatibleUnits.map((value) => ({ value, label: unitLabel(value, tr) }))}
              value={unit} disabled={busy || !compatibleUnits.length} onChange={(value) => {
                const amount = Number(line.quantity) * unitFactor[unit] / unitFactor[value];
                const changesDimension = !compatibleWith(unit, data.unitGroups).includes(value);
                changeLine(line.key, { unit: value, quantity: line.quantity === '' || changesDimension ? '' : Number(amount.toPrecision(15)) });
              }} />
            <Dropdown label={tr('Amount is for')} options={basisOptions(data.bases, tr)} value={line.basis}
              disabled={busy || !line.productId} onChange={(basis) => changeLine(line.key, { basis })} />
            <IconActionButton action="delete" label={tr('Remove ingredient {n}', { n: index + 1 })} disabled={busy || draft.lines.length === 1} onClick={() => change('lines', draft.lines.filter((item) => item.key !== line.key))} />
            {isPieceStock && isLiquid && (!knownPack.packMl || Number(line.packMl) !== knownPack.packMl) && <label className="flavour-pack-size">{tr('Liquid in one stock piece (ml)')}
              <input required type="number" min="0.001" max="1000000" step="any" placeholder={tr('e.g. 5000 for a 5 L can')}
                value={line.packMl ?? ''} onChange={(e) => changeLine(line.key, { packMl: e.target.value })} />
            </label>}
            {isPieceStock && (unit === 'Gram' || unit === 'KG') &&
              (!knownPack.packGrams || Number(line.packGrams) !== knownPack.packGrams) && <label className="flavour-pack-size">{tr('Weight of one stock piece (g)')}
              <input required type="number" min="0.001" max="1000000" step="any" placeholder={tr('e.g. 5000 for a 5 kg pack')}
                value={line.packGrams ?? ''} onChange={(e) => changeLine(line.key, { packGrams: e.target.value })} />
            </label>}
            {line.productId && (isLiquid || line.basis === 'Litre') && Number(line.quantity) > 0 && Number(draft.bottleMl) > 0 && <div className="flavour-quantity-summary">
              <output><strong>{displayAmount(bottleAmount, isLiquid ? 'ml' : unitLabel(unit, tr))}</strong> {tr('in one {size} ml bottle', { size: draft.bottleMl })}</output>
            </div>}
          </div>;
        })}
        <button type="button" disabled={busy || draft.lines.length >= 100} onClick={() => change('lines', [...draft.lines, newLine()])}>{tr('+ Add material')}</button>
      </fieldset>
      <fieldset disabled={busy} className="flavour-ingredients">
        <legend>{tr('Sales pricing')}</legend>
        <label className="check"><input type="checkbox" checked={billingEnabled}
          onChange={(event) => setBillingEnabled(event.target.checked)} />{tr('Enable billing for this flavour')}</label>
        {!billingEnabled && recipe?.pricing && <p className="muted">{tr('Saving will remove this flavour’s billing pricing.')}</p>}
        {billingEnabled && <div className="flavour-fields">
          {priceFields.map(([key, label]) => <label key={key}>{tr(label)}
            <input type="number" required min="0.01" max="1000000" step="0.01" value={pricing[key]}
              onChange={(event) => {
                const value = event.target.value;
                updatePricing(key === 'bottlePrice' ? { bottlePrice: value,
                  boxPrice: value && draft.packSize ? String(paise(value) * Number(draft.packSize) / 100) : '' } : { [key]: value });
              }} />
          </label>)}
          <label>{tr(pricing.taxMode === 'No GST' ? 'HSN code (optional)' : 'HSN code')}
            <input required={pricing.taxMode !== 'No GST'} inputMode="numeric" pattern="[0-9]{4,8}" value={pricing.hsn}
              onChange={(event) => updatePricing({ hsn: event.target.value })} /></label>
          <Dropdown label={tr('GST treatment')} options={options(data.taxModes ?? taxModes, tr)} value={pricing.taxMode}
            disabled={busy} onChange={(taxMode) => updatePricing({ taxMode })} />
          {pricing.taxMode !== 'No GST' && <label>{tr('GST %')}<input type="number" required min="0" max="100" step="0.01"
            value={pricing.gstRate} onChange={(event) => updatePricing({ gstRate: event.target.value })} /></label>}
        </div>}
        {billingEnabled && (estimatedCost === null
          ? <p className="muted">{tr('A material cost estimate needs a purchase rate for each recipe item.')}</p>
          : <div className="production-actions">
            <span>{tr('Estimated materials per bottle')} <strong>₹{(estimatedCost / 100).toFixed(2)}</strong></span>
            <button type="button" onClick={() => updatePricing({ bottleCost: (estimatedCost / 100).toFixed(2) })}>{tr('Use estimate')}</button>
          </div>)}
      </fieldset>
    </div>
    <footer className="dialog-footer actions">
      <button type="button" disabled={busy} onClick={onClose}>{tr('Cancel')}</button>
      <button type="submit" className="primary" disabled={busy}>{busy ? tr('Saving...') : tr('Save recipe')}</button>
    </footer>
  </form>;
}

function RecipeDetails({ recipe }) {
  const { tr } = useLanguage();
  const [batch, setBatch] = useState('1');
  const litres = Number(batch);
  const validBatch = Number.isFinite(litres) && litres > 0 && litres <= 1000000;
  const bottles = Math.floor((validBatch ? litres : 0) * 1000 / recipe.bottleMl + 1e-9);
  return <div className="dialog-body">
    <p>{recipe.machine} · {recipe.bottleMl} ml · {recipe.packSize} {tr('bottles per box')} · {formatMaterialDate(recipe.effectiveDate)}</p>
    <label>{tr('Batch size (litres)')}<input type="number" min="0.001" max="1000000" step="any" value={batch} onChange={(e) => setBatch(e.target.value)} /></label>
    {validBatch && <p className="muted">{bottles} {tr('full bottles')} · {Math.floor(bottles / recipe.packSize)} {tr('full boxes')}</p>}
    <div className="material-table-wrap"><table className="material-table">
      <thead><tr><th>{tr('Material')}</th><th>{tr('Per bottle')}</th><th>{tr('Per litre')}</th><th>{tr('Batch quantity')}</th></tr></thead>
      <tbody>{recipe.lines.map((line) => {
        const perBottle = amountPerBottle(line, recipe.bottleMl);
        const batchQuantity = line.basis === 'Litre' ? line.quantity * litres : perBottle * bottles;
        const liquid = line.unit === 'Litre' || line.unit === 'ML';
        return <tr key={line.productId}><td>{line.name}</td>
          <td>{liquid ? recipeAmount(perBottle * unitFactor[line.unit], 'ML', tr) : recipeAmount(perBottle, line.unit, tr)}</td>
          <td>{recipeAmount(amountPerLitre(line, recipe.bottleMl), line.unit, tr)}</td>
          <td>{validBatch ? recipeAmount(batchQuantity, line.unit, tr) : '—'}</td></tr>;
      })}</tbody>
    </table></div>
  </div>;
}

export default function Flavours({ api, Dialog, admin, actions }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [machine, setMachine] = useState('');
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    api('flavours').then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, revision]);

  async function save(record) {
    setBusy(true);
    setSaveError('');
    try {
      await api(record.id ? 'flavours/' + encodeURIComponent(record.id) : 'flavours', record.id ? 'PATCH' : 'POST', record);
      setDialog(null);
      setRevision((value) => value + 1);
    } catch (failure) {
      setSaveError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function open(mode, recipe) {
    setSaveError('');
    setDialog({ mode, recipe });
  }

  async function remove(event) {
    event.preventDefault();
    setBusy(true);
    setSaveError('');
    const id = dialog.recipe.id;
    try {
      await api('flavours/' + encodeURIComponent(id), 'DELETE');
      setData((current) => ({ ...current, recipes: current.recipes.filter((recipe) => recipe.id !== id) }));
      setDialog(null);
      setRevision((value) => value + 1);
    } catch (failure) {
      setSaveError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const canCreate = admin || actions.includes('create');
  const search = query.trim().toLowerCase();
  const visible = data?.recipes.filter((recipe) => (!machine || recipe.machine === machine) &&
    (recipe.name + ' ' + recipe.machine).toLowerCase().includes(search));
  const [removeBefore, removeAfter] = tr('Remove {name} from Flavour Making?', { name: '\0' }).split('\0');
  return <>
    <PageHeader title={tr('Flavour Making')}>
      {data && canCreate && <button type="button" className="primary" onClick={() => open('add')}>{tr('+ Add flavour')}</button>}
    </PageHeader>
    {error && <p className="error" role="alert">{translateMessage(error)} <button onClick={() => setRevision((value) => value + 1)}>{tr('Retry')}</button></p>}
    {!data && !error && <p role="status">{tr('Loading recipes...')}</p>}
    {data && <section className="card flavour-directory">
      <header className="heading flavour-toolbar">
        <div>
          <h2>{tr('Recipes & bill of materials')}</h2>
          {data.recipes.length > 0 && <p className="muted">{tr('{visible} of {total} recipes', { visible: visible.length, total: data.recipes.length })}</p>}
        </div>
        {data.recipes.length > 0 && <div className="flavour-filters">
          <input type="search" aria-label={tr('Search flavours')} placeholder={tr('Search flavours')} value={query} onChange={(e) => setQuery(e.target.value)} />
          <Dropdown ariaLabel={tr('Filter by machine')} options={[{ value: '', label: tr('All machines') }, ...options(data.machines, tr)]}
            value={machine} onChange={setMachine} />
        </div>}
      </header>
      {visible.length ? <div className="material-table-wrap flavour-table"><table className="material-table mobile-record-table" role="table">
        <thead><tr><th>{tr('Flavour')}</th><th>{tr('Machine')}</th><th>{tr('Packaging')}</th><th>{tr('Recipe date')}</th><th>{tr('Actions')}</th></tr></thead>
        <tbody role="rowgroup">{visible.map((recipe) => <tr role="row" key={recipe.id}>
          <td role="cell" className="mobile-record-title"><strong>{recipe.name}</strong><small className="flavour-row-meta">{recipe.lines.length} {tr(recipe.lines.length === 1 ? 'material' : 'materials')}</small></td>
          <td role="cell" data-label={tr('Machine')}><span className="pill flavour-machine">{recipe.machine}</span></td>
          <td role="cell" data-label={tr('Packaging')}><div className="flavour-packaging">
            <span>{recipe.bottleMl} ml</span><small className="flavour-row-meta">{recipe.packSize} {tr('bottles per box')}</small>
          </div></td>
          <td role="cell" data-label={tr('Recipe date')}>{formatMaterialDate(recipe.effectiveDate)}</td>
          <td role="cell" data-label={tr('Actions')}><MaterialActions label={recipe.name + ' ' + tr('recipe')}
            onView={() => open('view', recipe)}
            onEdit={admin || actions.includes('edit') ? () => open('edit', recipe) : undefined}
            onDelete={admin || actions.includes('delete') ? () => open('delete', recipe) : undefined} /></td>
        </tr>)}</tbody>
      </table></div> : <div className="directory-empty flavour-empty">
        <h3>{tr(data.recipes.length ? 'No matching flavours' : 'No flavour recipes yet')}</h3>
        {data.recipes.length > 0 && <button type="button" onClick={() => { setQuery(''); setMachine(''); }}>{tr('Clear filters')}</button>}
      </div>}
    </section>}
    {dialog && <Dialog title={dialog.mode === 'view' ? dialog.recipe.name : tr(dialog.mode === 'edit' ? 'Edit flavour'
      : dialog.mode === 'delete' ? 'Delete flavour' : 'Add flavour')}
      className={dialog.mode === 'delete' ? 'team-member-dialog' : 'team-member-dialog flavour-dialog'} busy={busy} onDismiss={() => setDialog(null)}>
      {dialog.mode === 'delete' ? <form onSubmit={remove}>
        <div className="dialog-body">
          <p>{removeBefore}<strong>{dialog.recipe.name}</strong>{removeAfter}</p>
          {saveError && <p className="error" role="alert">{translateMessage(saveError)}</p>}
        </div>
        <div className="dialog-footer actions">
          <button type="button" autoFocus disabled={busy} onClick={() => setDialog(null)}>{tr('Cancel')}</button>
          <IconActionButton type="submit" action="delete" label={tr('Delete flavour')} disabled={busy} aria-busy={busy} />
        </div>
      </form> :
        dialog.mode === 'view' ? <RecipeDetails recipe={dialog.recipe} /> : <RecipeForm recipe={dialog.recipe}
        data={data} busy={busy} error={saveError} onSave={save} onClose={() => setDialog(null)} />
      }
    </Dialog>}
  </>;
}
