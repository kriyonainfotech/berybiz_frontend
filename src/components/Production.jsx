import PageHeader from './PageHeader.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';

const labels = { running: 'Running', paused: 'Paused', stopped: 'Stopped', completed: 'Completed',
  start: 'Started', pause: 'Paused', resume: 'Resumed', stop: 'Stopped', complete: 'Completed', edit: 'Output edited' };
const titles = { start: 'Start batch', pause: 'Pause batch', resume: 'Resume batch', stop: 'Stop batch',
  complete: 'Complete batch', edit: 'Edit batch output', delete: 'Delete batch?' };
const choices = (values) => values.map((value) => ({ value, label: value }));
const localDate = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
const timestamp = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const count = (value) => number.format(value);

function Output({ bottles, packSize }) {
  return <span>{count(bottles)} bottles · {count(Math.floor(bottles / packSize))} boxes · {count(bottles % packSize)} loose</span>;
}

function MaterialPreview({ api, flavourId, litres }) {
  const [result, setResult] = useState(null);
  const amount = Number(litres);
  const query = new URLSearchParams({ flavourId });
  if (Number.isFinite(amount) && amount >= 0.001 && amount <= 1000000) query.set('litres', String(amount));
  const path = 'production/materials?' + query;

  useEffect(() => {
    if (!flavourId) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const rows = await api(path);
        if (active) setResult({ path, rows });
      } catch (failure) {
        if (active) setResult({ path, error: failure.message });
      }
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [api, flavourId, path]);

  if (!flavourId) return null;
  if (result?.path !== path) return <p className="muted" role="status">Checking material stock...</p>;
  if (result.error) return <p className="error" role="alert">{result.error}</p>;
  const units = { Nos: 'pcs', ML: 'ml', Litre: 'L', KG: 'kg', Gram: 'g' };
  const quantities = new Intl.NumberFormat('en-IN', { maximumSignificantDigits: 8 });
  const display = (value, unit) => quantities.format(value) + ' ' + (units[unit] ?? unit);
  return <section className="production-materials">
    <h3>Materials for selected flavour</h3>
    <div className="material-table-wrap"><table className="material-table">
      <thead><tr><th scope="col">Material</th><th scope="col">In stock</th><th scope="col">Needed for batch</th></tr></thead>
      <tbody>{result.rows.map((row) => <tr key={row.productId}>
        <td>{row.name}{row.recipeQuantity != null && <small className="flavour-row-meta">
          {display(row.recipeQuantity, row.unit)} per {row.recipeBasis}
        </small>}</td>
        <td>{display(row.available, row.unit)}
          {row.stockUnit && row.stockUnit !== row.unit && <small className="flavour-row-meta">
            {row.stockUnit === 'Nos' ? quantities.format(row.stockQuantity) + ' packs' : display(row.stockQuantity, row.stockUnit)}
          </small>}
        </td>
        <td>{row.required == null ? '—' : display(row.required, row.unit)}
          {row.unavailable ? <span className="production-shortage">Unavailable</span> :
            row.short && <span className="production-shortage">Short {display(Math.max(0, row.required - row.available), row.unit)}</span>}
        </td>
      </tr>)}</tbody>
    </table></div>
    {!query.has('litres') && <p className="muted">Enter the batch size to see how much of each material is needed.</p>}
  </section>;
}

function BatchForm({ api, dialog, data, busy, onSave, onDismiss }) {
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
  const [loose, setLoose] = useState(() => changesOutput
    ? String(action === 'edit' ? batch.loose : batch.expectedBottles % batch.recipe.packSize) : '0');
  const [error, setError] = useState('');
  const flavour = data.flavours.find((item) => item.id === flavourId);
  const expected = flavour ? Math.floor(Number(litres) * 1000 / flavour.bottleMl + 1e-9) : 0;
  const output = batch ? Number(boxes) * batch.recipe.packSize + Number(loose) : 0;
  const needsReason = action === 'pause' || action === 'stop';
  const available = (value) => !data.batches.some((item) => item.machine === value && ['running', 'paused'].includes(item.status));
  const flavours = data.flavours.filter((item) => item.machine === machine);

  function submit(event) {
    event.preventDefault();
    if (action === 'start' && (!machine || !flavour || expected < 1)) {
      return setError(fixedMachine
        ? 'Select a flavour and enter enough litres for at least one bottle.'
        : 'Select a machine and flavour, then enter enough litres for at least one bottle.');
    }
    if (needsReason && (!reason || (reason === 'Other' && !note.trim()))) return setError('Choose a reason and describe it if you selected Other.');
    if (changesOutput && (!Number.isSafeInteger(output) || output > batch.expectedBottles)) {
      return setError('Actual output cannot exceed ' + count(batch.expectedBottles) + ' bottles.');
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
        <span>{batch.machine} · {count(batch.litres)} L · {batch.recipe.bottleMl} ml bottle</span>
      </div>}
      {action === 'start' && <>
        <div className="production-fields">
          {fixedMachine ? <label>Machine<input value={fixedMachine} readOnly /></label>
            : <Dropdown label="Machine" value={machine} disabled={busy} placeholder="Select machine"
              options={data.machines.map((value) => ({ value, label: value, disabled: !available(value) }))}
              onChange={(value) => { setSelectedMachine(value); setFlavour(''); }} />}
          <Dropdown label="Flavour" value={flavourId} disabled={busy || !machine || !flavours.length}
            placeholder={machine && !flavours.length ? 'No recipes for this machine' : 'Select flavour'}
            options={flavours.map((item) => ({ value: item.id, label: item.name }))} onChange={setFlavour} />
          <label>Batch size (L)<input type="number" required min=".001" max="1000000" step="any" disabled={busy}
            value={litres} onChange={(event) => setLitres(event.target.value)} /></label>
        </div>
        {expected > 0 && <div className="production-context"><strong>Expected output</strong><Output bottles={expected} packSize={flavour.packSize} /></div>}
        <MaterialPreview api={api} flavourId={flavourId} litres={litres} />
      </>}
      {needsReason && <>
        <Dropdown label={action === 'pause' ? 'Pause reason' : 'Stop reason'} value={reason} options={choices(data.reasons)}
          placeholder="Select reason" disabled={busy} onChange={setReason} />
        <label>{reason === 'Other' ? 'Describe the reason' : 'Notes (optional)'}
          <textarea rows={3} required={reason === 'Other'} maxLength={240} disabled={busy} value={note}
            onChange={(event) => setNote(event.target.value)} />
        </label>
        {action === 'stop' && <p className="muted">The machine becomes available. Complete this batch afterward to record output and stock usage.</p>}
      </>}
      {action === 'resume' && <p>Resume production for this batch?</p>}
      {action === 'delete' && <p>Delete this batch and reverse its finished stock and material usage?</p>}
      {changesOutput && <>
        <div className="production-fields">
          <label>Full boxes made<input autoFocus type="number" required min="0" max={Math.floor(batch.expectedBottles / batch.recipe.packSize)}
            step="1" disabled={busy} value={boxes} onChange={(event) => setBoxes(event.target.value)} /></label>
          <label>Loose bottles<input type="number" required min="0" max={batch.recipe.packSize - 1}
            step="1" disabled={busy} value={loose} onChange={(event) => setLoose(event.target.value)} /></label>
        </div>
        <div className="batch-output-summary" aria-live="polite">
          <p>{count(Number(boxes))} boxes × {count(batch.recipe.packSize)} bottles + {count(Number(loose))} loose bottles</p>
          <dl>
            <div><dt>Expected bottles</dt><dd>{count(batch.expectedBottles)}</dd></div>
            <div><dt>Actual bottles</dt><dd>{count(output)}</dd></div>
            <div><dt>Wastage</dt><dd>{count(Math.max(0, batch.expectedBottles - output))}</dd></div>
          </dl>
          {output > batch.expectedBottles && <p className="error">Actual bottles cannot exceed expected bottles.</p>}
        </div>
        {output < batch.expectedBottles && <label>Reason for fewer bottles / wastage (optional)
          <textarea rows={2} maxLength={240} disabled={busy} value={note}
            placeholder="e.g. Bottle breakage, spillage, foam loss"
            onChange={(event) => setNote(event.target.value)} />
        </label>}
      </>}
    </div>
    <footer className="dialog-footer actions">
      <button type="button" autoFocus={action === 'delete'} disabled={busy} onClick={onDismiss}>Cancel</button>
      {action === 'delete' ? <IconActionButton action="delete" type="submit" label="Delete batch" disabled={busy} aria-busy={busy} /> :
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Saving...' : action === 'edit' ? 'Save changes' : titles[action]}
        </button>}
    </footer>
  </form>;
}

function BatchDetails({ batch }) {
  return <div className="dialog-body">
    <div className="production-context">
      <strong>{batch.flavourName} · {batch.machine} · {labels[batch.status]}</strong>
      <span>{count(batch.litres)} L · Started {timestamp.format(new Date(batch.startedAt))} by {batch.startedBy}</span>
      <span>Expected <Output bottles={batch.expectedBottles} packSize={batch.recipe.packSize} /></span>
      {batch.status === 'completed' && <span>Actual <Output bottles={batch.actualBottles} packSize={batch.recipe.packSize} /> · {count(batch.wastage)} wastage</span>}
      {batch.status === 'completed' && batch.wastage > 0 && batch.wastageReason && <span>Reason: {batch.wastageReason}</span>}
    </div>
    <h3>Batch timeline</h3>
    <ol className="production-timeline">
      {batch.timeline.map((entry, index) => <li key={index}>
        <strong>{labels[entry.action]}</strong>
        <span>{timestamp.format(new Date(entry.date))} · {entry.operator}</span>
        {entry.reason && <p>{entry.reason}</p>}
      </li>)}
    </ol>
  </div>;
}

function LiveBatchActions({ batch, canEdit, busy, onOpen }) {
  return <div className="production-actions">
    <button type="button" onClick={() => onOpen('view', batch)}>Timeline</button>
    {canEdit && <>
      {batch.status === 'running' && <button type="button" disabled={busy} onClick={() => onOpen('pause', batch)}>Pause</button>}
      {batch.status === 'paused' && <button type="button" disabled={busy} onClick={() => onOpen('resume', batch)}>Resume</button>}
      <button type="button" className="danger" disabled={busy} onClick={() => onOpen('stop', batch)}>Stop</button>
      <button type="button" className="primary" disabled={busy} onClick={() => onOpen('complete', batch)}>Complete</button>
    </>}
  </div>;
}

export default function Production({ api, Dialog, admin, actions }) {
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
    <PageHeader title="Production Batches">
      {data && canCreate && <button className="primary" type="button" disabled={busy || !data.flavours.length}
        onClick={() => open('start')}>+ Start batch</button>}
    </PageHeader>
    {error && <p className="error" role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
    {!data && !error && <p role="status">Loading production...</p>}
    {data && <>
      {canCreate && !data.flavours.length && <p className="muted">Add a recipe in Flavour Making before starting a batch.</p>}
      <div className="production-machines production-live-machines" aria-label="Live machine status">
        {data.machines.map((machine) => {
          const batch = data.batches.find((item) => item.machine === machine && ['running', 'paused'].includes(item.status));
          const hasRecipe = data.flavours.some((item) => item.machine === machine);
          return <section key={machine} className="card production-machine" data-status={batch?.status ?? 'idle'}>
            <div className="heading production-machine-heading"><h2>{machine} machine</h2>
              <span className={'pill production-status ' + (batch?.status ?? 'idle')}>{batch ? labels[batch.status] : 'Available'}</span></div>
            {batch ? <>
              <div className="production-machine-details">
                <div><strong>{batch.flavourName}</strong>
                  <p className="muted">Started {timestamp.format(new Date(batch.startedAt))} · {batch.startedBy}</p>
                </div>
                <dl className="production-machine-output">
                  <div><dt>Batch size</dt><dd>{count(batch.litres)} L</dd></div>
                  <div><dt>Expected bottles</dt><dd>{count(batch.expectedBottles)}</dd></div>
                </dl>
              </div>
              <LiveBatchActions batch={batch} canEdit={canEdit} busy={busy} onOpen={open} />
            </> : <>
              <p className="muted production-machine-empty">{hasRecipe ? 'No active batch' : 'No flavour recipe assigned'}</p>
              {canCreate && hasRecipe && <div className="production-actions">
                <button type="button" disabled={busy} onClick={() => open('start', null, machine)}>Start {machine.toLowerCase()} batch</button>
              </div>}
            </>}
          </section>;
        })}
      </div>
      <nav className="team-views" aria-label="Production views">
        <button type="button" aria-pressed={view === 'batches'} onClick={() => { setView('batches'); saveView('production-tab', 'batches'); }}>Batches</button>
        <button type="button" aria-pressed={view === 'finished'} onClick={() => { setView('finished'); saveView('production-tab', 'finished'); }}>Finished stock</button>
      </nav>
      {view === 'batches' ? <section className="card production-directory">
        <header className="material-stock-heading production-directory-heading">
          <div className="production-actions"><h2>{stockFlavour ? stockFlavour.name + ' batch history' : 'Batch history'}</h2>
            {stockFlavour && <button type="button" onClick={() => setStockFlavour(null)}>Clear flavour filter</button>}</div>
          <ExpiryCalendar label="Start date" value={date} max={localDate(new Date())} todayValue={localDate(new Date())} onChange={setDate} />
        </header>
        {visible.length ? <div className="material-table-wrap"><table className="material-table production-table mobile-record-table compact-record-table" role="table">
          <thead><tr><th>Flavour</th><th>Started</th><th>Ended</th><th>Batch size</th><th>Expected</th><th>Actual</th><th>Wastage</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody role="rowgroup">{visible.map((batch) => <tr role="row" key={batch.id}>
            <td role="cell" className="mobile-record-title"><strong>{batch.flavourName}</strong><small>{batch.machine}</small></td>
            <td role="cell" data-label="Started">{timestamp.format(new Date(batch.startedAt))}<small>{batch.startedBy}</small></td>
            <td role="cell" data-label="Ended">{batch.completedAt ? timestamp.format(new Date(batch.completedAt)) :
              batch.status === 'stopped' && batch.timeline.at(-1)?.date ? timestamp.format(new Date(batch.timeline.at(-1).date)) : '—'}</td>
            <td role="cell" data-label="Batch size">{count(batch.litres)} L</td><td role="cell" data-label="Expected">{count(batch.expectedBottles)}</td>
            <td role="cell" data-label="Actual">{batch.actualBottles == null ? '—' : count(batch.actualBottles)}</td>
            <td role="cell" data-label="Wastage">{batch.wastage == null ? '—' : count(batch.wastage)}</td>
            <td role="cell" data-label="Status"><span className={'pill production-status ' + batch.status}>{labels[batch.status]}</span></td>
            <td role="cell" data-label="Actions"><div className="production-actions">
              <MaterialActions label={batch.flavourName + ' batch'} disabled={busy} onHistory={() => open('view', batch)}
                onEdit={canEdit && batch.status === 'completed' ? () => open('edit', batch) : undefined}
                onDelete={canDelete && batch.status === 'completed' ? () => open('delete', batch) : undefined} />
              {canEdit && batch.status === 'stopped' && <button type="button" className="primary" disabled={busy} onClick={() => open('complete', batch)}>Complete</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">{date ? 'No batches started on this date.' : 'No production batches yet.'}</p>}
      </section> : <section className="card production-directory">
        <header className="material-stock-heading production-directory-heading"><h2>Finished stock by flavour</h2></header>
        {data.finished.length ? <div className="material-table-wrap"><table className="material-table mobile-record-table compact-record-table" role="table">
          <thead><tr><th>Flavour</th><th>Bottles in stock</th><th>Actions</th></tr></thead>
          <tbody role="rowgroup">{data.finished.map((item) => <tr role="row" key={item.id}>
            <td role="cell" className="mobile-record-title"><strong>{item.name}</strong></td>
            <td role="cell" data-label="Bottles in stock">{count(item.bottles)}</td><td role="cell" data-label="Actions">
            <MaterialActions label={item.name} viewTitle="View source batches" onView={() => {
              setStockFlavour(item);
              setDate('');
              setView('batches');
              saveView('production-tab', 'batches');
            }} />
          </td></tr>)}</tbody>
        </table></div> : <p className="muted production-directory-empty">Finished stock appears after completing a batch.</p>}
      </section>}
    </>}
    {dialog && <Dialog title={dialog.action === 'view' ? 'Batch timeline' : titles[dialog.action]} busy={busy}
      className="team-member-dialog production-dialog" onDismiss={dismiss}>
      {formError && <p className="error dialog-error" role="alert">{formError}</p>}
      {dialog.action === 'view' ? <BatchDetails batch={data.batches.find((item) => item.id === dialog.batch.id) ?? dialog.batch} /> :
        <BatchForm api={api} dialog={dialog} data={data} busy={busy} onSave={save} onDismiss={dismiss} />}
    </Dialog>}
  </>;
}
