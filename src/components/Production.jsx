import PageHeader from './PageHeader.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';
import { useLanguage } from '../i18n/index.jsx';

const labels = { running: 'Running', paused: 'Paused', stopped: 'Stopped', completed: 'Completed',
  start: 'Started', pause: 'Paused', resume: 'Resumed', stop: 'Stopped', complete: 'Completed', edit: 'Output edited' };
const titles = { start: 'Start batch', pause: 'Pause batch', resume: 'Resume batch', stop: 'Stop batch',
  complete: 'Complete batch', edit: 'Edit batch output', delete: 'Delete batch?' };
const choices = (values, tr) => values.map((value) => ({ value, label: tr(value) }));
const localDate = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
const timestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const count = (value) => number.format(value);

function Output({ bottles, packSize }) {
  const { tr } = useLanguage();
  return <span>{count(bottles)} {tr('bottles')} · {count(Math.floor(bottles / packSize))} {tr('boxes')} · {count(bottles % packSize)} {tr('loose')}</span>;
}

function useMaterialPreview(api, flavourId, litres) {
  const [result, setResult] = useState(null);
  const amount = Number(litres);
  const query = new URLSearchParams({ flavourId });
  if (Number.isFinite(amount) && amount >= 0.001 && amount <= 1000000) query.set('litres', String(amount));
  const path = 'production/materials?' + query;

  useEffect(() => {
    if (!flavourId) return;
    let active = true;
    let timer = setTimeout(checkStock, 180);
    async function checkStock() {
      try {
        const rows = await api(path);
        if (active) setResult({ path, rows });
      } catch (failure) {
        if (active) setResult({ path, error: failure.message });
      } finally {
        if (active) timer = setTimeout(checkStock, 10000);
      }
    }
    return () => { active = false; clearTimeout(timer); };
  }, [api, flavourId, path]);

  return { result: result?.path === path ? result : null, hasVolume: query.has('litres') };
}

function MaterialPreview({ result, hasVolume, hasShortage }) {
  const { tr, translateMessage } = useLanguage();
  if (!result) return <p className="muted" role="status">{tr('Checking material stock...')}</p>;
  if (result.error) return <p className="error" role="alert">{translateMessage(result.error)}</p>;
  const units = { Nos: tr('pcs'), ML: 'ml', Litre: 'L', KG: 'kg', Gram: 'g' };
  const quantities = new Intl.NumberFormat('en-IN', { maximumSignificantDigits: 8 });
  const display = (value, unit) => quantities.format(value) + ' ' + (units[unit] ?? unit);
  return <section className="production-materials">
    <h3>{tr('Materials for selected flavour')}</h3>
    <div className="material-table-wrap"><table className="material-table">
      <thead><tr><th scope="col">{tr('Material')}</th><th scope="col">{tr('Available for this batch')}</th><th scope="col">{tr('Needed for batch')}</th></tr></thead>
      <tbody>{result.rows.map((row) => <tr key={row.productId}>
        <td>{row.name}{row.recipeQuantity != null && <small className="flavour-row-meta">
          {tr('{amount} per {basis}', { amount: display(row.recipeQuantity, row.unit), basis: tr(row.recipeBasis) })}
        </small>}</td>
        <td>{display(row.available, row.unit)}
          {row.stockUnit && row.stockUnit !== row.unit && <small className="flavour-row-meta">
            {row.stockUnit === 'Nos' ? quantities.format(row.stockQuantity) + ' ' + tr('packs') : display(row.stockQuantity, row.stockUnit)}
          </small>}
        </td>
        <td>{row.required == null ? '—' : display(row.required, row.unit)}
          {row.unavailable ? <span className="production-shortage">{tr('Unavailable')}</span> :
            row.short && <span className="production-shortage">{tr('Short {amount}', { amount: display(Math.max(0, row.required - row.available), row.unit) })}</span>}
        </td>
      </tr>)}</tbody>
    </table></div>
    {!hasVolume && <p className="muted">{tr('Enter the batch size to see how much of each material is needed.')}</p>}
    {hasVolume && hasShortage && <p className="error" role="status">{tr('There is not enough stock to start a batch of this size.')}</p>}
  </section>;
}

function BatchForm({ api, dialog, data, busy, onSave, onDismiss }) {
  const { tr } = useLanguage();
  const { action, batch, machine: fixedMachine } = dialog;
  const changesOutput = action === 'complete' || action === 'edit';
  const id = useRef(crypto.randomUUID());
  const [selectedMachine, setSelectedMachine] = useState('');
  const machine = fixedMachine ?? selectedMachine;
  const [flavourId, setFlavour] = useState('');
  const [litres, setLitres] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState(() => action === 'edit' ? (batch?.wastageReason ?? '') : '');
  const [boxes, setBoxes] = useState(() => changesOutput
    ? String(action === 'edit' ? batch.boxes : Math.floor(batch.expectedBottles / batch.recipe.packSize)) : '');
  const [loose, setLoose] = useState(() => {
    if (!changesOutput) return '';
    const bottles = action === 'edit' ? batch.loose : batch.expectedBottles % batch.recipe.packSize;
    return bottles ? String(bottles) : '';
  });
  const [wastageInput, setWastageInput] = useState(null);
  const [error, setError] = useState('');
  const flavour = data.flavours.find((item) => item.id === flavourId);
  const expected = flavour ? Math.floor(Number(litres) * 1000 / flavour.bottleMl + 1e-9) : 0;
  const { result: stock, hasVolume } = useMaterialPreview(api, flavourId, litres);
  const hasShortage = stock?.rows?.some((row) => row.short || row.unavailable);
  const canStart = machine && flavour && hasVolume && expected >= 1 && stock?.rows && !hasShortage;
  const output = changesOutput && boxes !== '' ? Number(boxes) * batch.recipe.packSize + Number(loose) : null;
  const wastage = output === null ? '' : Math.max(0, batch.expectedBottles - output);
  const wastageValid = wastageInput === null || isValidWastage(wastageInput);
  const wastageError = wastageValid ? '' : tr('Enter whole bottles of wastage from 0 to {count}.', { count: count(batch.expectedBottles) });
  const needsReason = action === 'pause' || action === 'stop';
  const available = (value) => !data.batches.some((item) => item.machine === value && ['running', 'paused'].includes(item.status));
  const resumeBlocked = action === 'resume' && batch?.status === 'stopped' && !available(batch.machine);
  const flavours = data.flavours.filter((item) => item.machine === machine);

  function isValidWastage(value) {
    const bottles = Number(value);
    return value !== '' && Number.isSafeInteger(bottles) && bottles >= 0 && bottles <= batch.expectedBottles;
  }

  function changeWastage(value) {
    setWastageInput(value);
    if (isValidWastage(value)) {
      const actual = batch.expectedBottles - Number(value);
      setBoxes(String(Math.floor(actual / batch.recipe.packSize)));
      const looseBottles = actual % batch.recipe.packSize;
      setLoose(looseBottles ? String(looseBottles) : '');
    }
  }

  function submit(event) {
    event.preventDefault();
    if (action === 'start' && (!machine || !flavour || expected < 1)) {
      return setError(fixedMachine
        ? tr('Select a flavour and enter enough litres for at least one bottle.')
        : tr('Select a machine and flavour, then enter enough litres for at least one bottle.'));
    }
    if (action === 'start' && !canStart) return;
    if (needsReason && (!reason || (reason === 'Other' && !note.trim()))) return setError(tr('Choose a reason and describe it if you selected Other.'));
    if (changesOutput && !wastageValid) return;
    if (changesOutput && (!Number.isSafeInteger(output) || output > batch.expectedBottles)) {
      return setError(tr('Actual output cannot exceed {count} bottles.', { count: count(batch.expectedBottles) }));
    }
    setError('');
    onSave({ id: id.current, action, machine, flavourId, litres: Number(litres), reason, note,
      boxes: Number(boxes), loose: Number(loose) });
  }

  return <form onSubmit={submit}>
    <div className="dialog-body production-form">
      {error && <p role="alert" className="error">{error}</p>}
      {batch && <div className="production-context">
        <strong>{batch.flavourName}</strong>
        <span>{batch.machine} · {count(batch.litres)} L · {batch.recipe.bottleMl} ml {tr('bottle')}</span>
      </div>}
      {action === 'start' && <>
        <div className="production-fields">
          {fixedMachine ? <label>{tr('Machine')}<input value={fixedMachine} readOnly /></label>
            : <Dropdown label={tr('Machine')} value={machine} disabled={busy} placeholder={tr('Select machine')}
              options={data.machines.map((value) => ({ value, label: value, disabled: !available(value) }))}
              onChange={(value) => { setSelectedMachine(value); setFlavour(''); }} />}
          <Dropdown label={tr('Flavour')} value={flavourId} disabled={busy || !machine || !flavours.length}
            placeholder={machine && !flavours.length ? tr('No recipes for this machine') : tr('Select flavour')}
            options={flavours.map((item) => ({ value: item.id, label: item.name }))} onChange={setFlavour} />
          <label>{tr('Batch size (L)')}<input type="number" required min=".001" max="1000000" step="any" disabled={busy}
            value={litres} onChange={(event) => setLitres(event.target.value)} /></label>
        </div>
        {expected > 0 && <div className="production-context"><strong>{tr('Expected output')}</strong><Output bottles={expected} packSize={flavour.packSize} /></div>}
        {flavourId && <MaterialPreview result={stock} hasVolume={hasVolume} hasShortage={hasShortage} />}
      </>}
      {needsReason && <>
        <Dropdown label={tr(action === 'pause' ? 'Pause reason' : 'Stop reason')} value={reason} options={choices(data.reasons, tr)}
          placeholder={tr('Select reason')} disabled={busy} onChange={setReason} />
        <label>{tr(reason === 'Other' ? 'Describe the reason' : 'Notes (optional)')}
          <textarea rows={3} required={reason === 'Other'} maxLength={240} disabled={busy} value={note}
            onChange={(event) => setNote(event.target.value)} />
        </label>
        {action === 'stop' && <p className="muted">{tr('The machine becomes available. Resume, complete or delete this batch afterward.')}</p>}
      </>}
      {action === 'resume' && (resumeBlocked
        ? <p role="alert" className="error">{tr('This machine already has an open batch. Finish or stop it before resuming this batch.')}</p>
        : <p>{tr(batch?.status === 'stopped' ? 'Restart production for this stopped batch?' : 'Resume production for this batch?')}</p>)}
      {action === 'delete' && <p>{tr(batch?.status === 'stopped'
        ? 'Delete this stopped batch and release its reserved materials?'
        : 'Delete this batch and reverse its finished stock and material usage?')}</p>}
      {changesOutput && <>
        <div className="production-fields">
          <label>{tr('Full boxes made')}<input autoFocus type="number" required min="0" max={Math.floor(batch.expectedBottles / batch.recipe.packSize)}
            step="1" disabled={busy} value={boxes} onChange={(event) => { setBoxes(event.target.value); setWastageInput(null); }} /></label>
          <label>{tr('Loose bottles (optional)')}<input type="number" min="0" max={batch.recipe.packSize - 1} placeholder="0"
            step="1" disabled={busy} value={loose} onChange={(event) => { setLoose(event.target.value); setWastageInput(null); }} /></label>
          <label>{tr('Wastage (bottles)')}<input type="number" required min="0" max={batch.expectedBottles}
            step="1" disabled={busy} value={wastageInput ?? wastage} aria-invalid={Boolean(wastageError && wastageInput !== '')}
            onChange={(event) => changeWastage(event.target.value)} /></label>
        </div>
        <div className="batch-output-summary" aria-live="polite">
          {wastageValid && output !== null && <p>{tr('{boxes} boxes × {packSize} bottles + {loose} loose bottles', { boxes: count(Number(boxes)), packSize: count(batch.recipe.packSize), loose: count(Number(loose)) })}</p>}
          <dl>
            <div><dt>{tr('Expected bottles')}</dt><dd>{count(batch.expectedBottles)}</dd></div>
            <div><dt>{tr('Actual bottles')}</dt><dd>{wastageValid && output !== null ? count(output) : '—'}</dd></div>
            <div><dt>{tr('Wastage')}</dt><dd>{wastageValid && wastage !== '' ? count(wastage) : '—'}</dd></div>
          </dl>
          {wastageValid && output > batch.expectedBottles && <p className="error">{tr('Actual bottles cannot exceed expected bottles.')}</p>}
          {wastageError && wastageInput !== '' && <p className="error">{wastageError}</p>}
        </div>
        {wastage > 0 && <label>{tr('Reason for fewer bottles / wastage (optional)')}
          <textarea rows={2} maxLength={240} disabled={busy} value={note}
            placeholder={tr('e.g. Bottle breakage, spillage, foam loss')}
            onChange={(event) => setNote(event.target.value)} />
        </label>}
      </>}
    </div>
    <footer className="dialog-footer actions">
      <button type="button" autoFocus={action === 'delete'} disabled={busy} onClick={onDismiss}>{tr('Cancel')}</button>
      {action === 'delete' ? <IconActionButton action="delete" type="submit" label={tr('Delete batch')} disabled={busy} aria-busy={busy} /> :
        <button type="submit" className="primary" disabled={busy || (action === 'start' && !canStart) || resumeBlocked}>
          {busy ? tr('Saving...') : tr(action === 'edit' ? 'Save changes' : titles[action])}
        </button>}
    </footer>
  </form>;
}

function BatchDetails({ batch }) {
  const { tr } = useLanguage();
  return <div className="dialog-body">
    <div className="production-context">
      <strong>{batch.flavourName} · {batch.machine} · {tr(labels[batch.status])}</strong>
      <span>{count(batch.litres)} L · {tr('Started')} {timestamp.format(new Date(batch.startedAt))} {tr('by')} {batch.startedBy}</span>
      <span>{tr('Expected')} <Output bottles={batch.expectedBottles} packSize={batch.recipe.packSize} /></span>
      {batch.status === 'completed' && <span>{tr('Actual')} <Output bottles={batch.actualBottles} packSize={batch.recipe.packSize} /> · {count(batch.wastage)} {tr('wastage')}</span>}
      {batch.status === 'completed' && batch.wastage > 0 && batch.wastageReason && <span>{tr('Reason')}: {batch.wastageReason}</span>}
    </div>
    <h3>{tr('Batch timeline')}</h3>
    <ol className="production-timeline">
      {batch.timeline.map((entry, index) => <li key={index}>
        <strong>{tr(labels[entry.action])}</strong>
        <span>{timestamp.format(new Date(entry.date))} · {entry.operator}</span>
        {entry.reason && <p>{entry.reason}</p>}
      </li>)}
    </ol>
  </div>;
}

function ClockIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5l3.2 2" /></svg>;
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6.5v11l9-5.5-9-5.5Z" /></svg>;
}

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" /></svg>;
}

function LiveBatchActions({ batch, canEdit, busy, onOpen }) {
  const { tr } = useLanguage();
  return <div className="production-actions production-batch-actions">
    <button type="button" className="batch-action-btn show-time" onClick={() => onOpen('view', batch)}>
      <ClockIcon /><span>{tr('Show time')}</span>
    </button>
    {canEdit && <>
      {batch.status === 'running' && <button type="button" className="batch-action-btn" disabled={busy} onClick={() => onOpen('pause', batch)}>{tr('Pause')}</button>}
      {batch.status === 'paused' && <button type="button" className="batch-action-btn resume" disabled={busy} onClick={() => onOpen('resume', batch)}>
        <PlayIcon /><span>{tr('Resume')}</span>
      </button>}
      <button type="button" className="batch-action-btn danger" disabled={busy} onClick={() => onOpen('stop', batch)}>{tr('Stop')}</button>
      <button type="button" className="batch-action-btn primary" disabled={busy} onClick={() => onOpen('complete', batch)}>
        <CheckIcon /><span>{tr('Complete')}</span>
      </button>
    </>}
  </div>;
}

export default function Production({ api, Dialog, admin, actions }) {
  const { tr, translateMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [date, setDate] = useState('');
  const [view, setView] = useState(() => readView('production-tab', ['batches', 'finished'], 'batches'));
  const sequence = useRef(0);
  const canCreate = admin || actions.includes('create');
  const canEdit = admin || actions.includes('edit');
  const canDelete = admin || actions.includes('delete');
  const [stockFlavour, setStockFlavour] = useState(null);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const result = await api('production');
      if (request === sequence.current) { setData(result); setError(''); }
    } catch (failure) {
      if (request === sequence.current) setError(failure.message);
    }
  }, [api]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => { clearInterval(interval); sequence.current += 1; };
  }, [refresh]);

  function open(action, batch, machine) {
    setFormError('');
    setDialog({ action, batch, machine });
  }

  async function save(payload) {
    setBusy(true);
    setFormError('');
    try {
      const batchPath = dialog.batch && 'production/' + encodeURIComponent(dialog.batch.id);
      if (dialog.action === 'edit' || dialog.action === 'delete') {
        await api(batchPath, dialog.action === 'edit' ? 'PATCH' : 'DELETE', payload);
      } else {
        await api(batchPath ? batchPath + '/transition' : 'production', 'POST', payload);
      }
      setDialog(null);
      await refresh();
    } catch (failure) {
      setFormError(failure.message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const visible = data?.batches.filter((batch) => (!date || localDate(batch.startedAt) === date) &&
    (!stockFlavour || batch.flavourId === stockFlavour.id));
  const dismiss = () => setDialog(null);
  return <>
    <PageHeader title={tr('Production Batches')}>
      {data && canCreate && <button className="primary" type="button" disabled={busy || !data.flavours.length}
        onClick={() => open('start')}>{tr('+ Start batch')}</button>}
    </PageHeader>
    {error && <p className="error" role="alert">{translateMessage(error)} <button type="button" onClick={refresh}>{tr('Retry')}</button></p>}
    {!data && !error && <p role="status">{tr('Loading production...')}</p>}
    {data && <>
      {canCreate && !data.flavours.length && <p className="muted">{tr('Add a recipe in Flavour Making before starting a batch.')}</p>}
      <div className="production-machines production-live-machines" aria-label={tr('Live machine status')}>
        {data.machines.map((machine) => {
          const batch = data.batches.find((item) => item.machine === machine && ['running', 'paused'].includes(item.status));
          const hasRecipe = data.flavours.some((item) => item.machine === machine);
          return <section key={machine} className="card production-machine" data-status={batch?.status ?? 'idle'}>
            <div className="heading production-machine-heading"><h2>{tr('{machine} machine', { machine })}</h2>
              <span className={'pill production-status ' + (batch?.status ?? 'idle')}>{batch ? tr(labels[batch.status]) : tr('Available')}</span></div>
            {batch ? <>
              <div className="production-machine-details">
                <div><strong>{batch.flavourName}</strong>
                  <p className="muted">{tr('Started')} {timestamp.format(new Date(batch.startedAt))} · {batch.startedBy}</p>
                </div>
                <dl className="production-machine-output">
                  <div><dt>{tr('Batch size')}</dt><dd>{count(batch.litres)} L</dd></div>
                  <div><dt>{tr('Expected bottles')}</dt><dd>{count(batch.expectedBottles)}</dd></div>
                </dl>
              </div>
              <LiveBatchActions batch={batch} canEdit={canEdit} busy={busy} onOpen={open} />
            </> : <>
              <p className="muted production-machine-empty">{tr(hasRecipe ? 'No active batch' : 'No flavour recipe assigned')}</p>
              {canCreate && hasRecipe && <div className="production-actions">
                <button type="button" disabled={busy} onClick={() => open('start', null, machine)}>{tr('Start {machine} batch', { machine: machine.toLowerCase() })}</button>
              </div>}
            </>}
          </section>;
        })}
      </div>
      <nav className="team-views" aria-label={tr('Production views')}>
        <button type="button" aria-pressed={view === 'batches'} onClick={() => { setView('batches'); saveView('production-tab', 'batches'); }}>{tr('Batches')}</button>
        <button type="button" aria-pressed={view === 'finished'} onClick={() => { setView('finished'); saveView('production-tab', 'finished'); }}>{tr('Finished stock')}</button>
      </nav>
      {view === 'batches' ? <section className="card production-directory">
        <header className="material-stock-heading production-directory-heading">
          <div className="production-actions"><h2>{stockFlavour ? tr('{name} batch history', { name: stockFlavour.name }) : tr('Batch history')}</h2>
            {stockFlavour && <button type="button" onClick={() => setStockFlavour(null)}>{tr('Clear flavour filter')}</button>}</div>
          <ExpiryCalendar label={tr('Start date')} value={date} max={localDate(new Date())} todayValue={localDate(new Date())} onChange={setDate} />
        </header>
        {visible.length ? <div className="material-table-wrap"><table className="material-table production-table mobile-record-table compact-record-table" role="table">
          <thead><tr><th>{tr('Flavour')}</th><th>{tr('Started')}</th><th>{tr('Ended')}</th><th>{tr('Batch size')}</th><th>{tr('Expected')}</th><th>{tr('Actual')}</th><th>{tr('Wastage')}</th><th>{tr('Status')}</th><th>{tr('Actions')}</th></tr></thead>
          <tbody role="rowgroup">{visible.map((batch) => <tr role="row" key={batch.id}>
            <td role="cell" className="mobile-record-title"><strong>{batch.flavourName}</strong><small>{batch.machine}</small></td>
            <td role="cell" data-label={tr('Started')}>{timestamp.format(new Date(batch.startedAt))}<small>{batch.startedBy}</small></td>
            <td role="cell" data-label={tr('Ended')}>{batch.completedAt ? timestamp.format(new Date(batch.completedAt)) :
              batch.status === 'stopped' && batch.timeline.at(-1)?.date ? timestamp.format(new Date(batch.timeline.at(-1).date)) : '—'}</td>
            <td role="cell" data-label={tr('Batch size')}>{count(batch.litres)} L</td><td role="cell" data-label={tr('Expected')}>{count(batch.expectedBottles)}</td>
            <td role="cell" data-label={tr('Actual')}>{batch.actualBottles == null ? '—' : count(batch.actualBottles)}</td>
            <td role="cell" data-label={tr('Wastage')}>{batch.wastage == null ? '—' : count(batch.wastage)}</td>
            <td role="cell" data-label={tr('Status')}><span className={'pill production-status ' + batch.status}>{tr(labels[batch.status])}</span></td>
            <td role="cell" data-label={tr('Actions')}><div className="production-actions production-batch-actions">
              <button type="button" className="batch-action-btn show-time" disabled={busy}
                title={tr('Show time') + ' · ' + batch.flavourName}
                onClick={() => open('view', batch)}>
                <ClockIcon /><span>{tr('Show time')}</span>
              </button>
              {canEdit && batch.status === 'stopped' && (() => {
                const machineBusy = data.batches.some((item) => item.id !== batch.id && item.machine === batch.machine && ['running', 'paused'].includes(item.status));
                return <>
                  <button type="button" className="batch-action-btn resume" disabled={busy || machineBusy}
                    title={machineBusy ? tr('This machine already has an open batch. Finish or stop it before resuming this batch.') : tr('Resume')}
                    onClick={() => open('resume', batch)}>
                    <PlayIcon /><span>{tr('Resume')}</span>
                  </button>
                  <button type="button" className="batch-action-btn primary" disabled={busy} onClick={() => open('complete', batch)}>
                    <CheckIcon /><span>{tr('Complete')}</span>
                  </button>
                </>;
              })()}
              {(canEdit && batch.status === 'completed' || canDelete && ['completed', 'stopped'].includes(batch.status)) &&
                <MaterialActions label={batch.flavourName + ' ' + tr('batch')} disabled={busy}
                  onEdit={canEdit && batch.status === 'completed' ? () => open('edit', batch) : undefined}
                  onDelete={canDelete && ['completed', 'stopped'].includes(batch.status) ? () => open('delete', batch) : undefined} />}
            </div></td>
          </tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">{tr(date ? 'No batches started on this date.' : 'No production batches yet.')}</p>}
      </section> : <section className="card production-directory">
        <header className="material-stock-heading production-directory-heading"><h2>{tr('Finished stock by flavour')}</h2></header>
        {data.finished.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table compact-record-table" role="table">
          <thead><tr><th>{tr('Flavour')}</th><th>{tr('Bottles in stock')}</th><th>{tr('Actions')}</th></tr></thead>
          <tbody role="rowgroup">{data.finished.map((item) => <tr role="row" key={item.id}>
            <td role="cell" className="mobile-record-title"><strong>{item.name}</strong></td>
            <td role="cell" data-label={tr('Bottles in stock')}>{count(item.bottles)}</td><td role="cell" data-label={tr('Actions')}>
            <MaterialActions label={item.name} viewTitle={tr('View source batches')} onView={() => {
              setStockFlavour(item);
              setDate('');
              setView('batches');
              saveView('production-tab', 'batches');
            }} />
          </td></tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">{tr('Finished stock appears after completing a batch.')}</p>}
      </section>}
    </>}
    {dialog && <Dialog title={tr(dialog.action === 'view' ? 'Batch timeline' : titles[dialog.action])} busy={busy}
      className="team-member-dialog production-dialog" onDismiss={dismiss}>
      {formError && <p className="error dialog-error" role="alert">{translateMessage(formError)}</p>}
      {dialog.action === 'view' ? <BatchDetails batch={data.batches.find((item) => item.id === dialog.batch.id) ?? dialog.batch} /> :
        <BatchForm api={api} dialog={dialog} data={data} busy={busy} onSave={save} onDismiss={dismiss} />}
    </Dialog>}
  </>;
}
