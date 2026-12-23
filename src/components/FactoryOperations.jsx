import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import PageHeader from './PageHeader.jsx';
import MaterialActions, { IconActionButton } from './MaterialActions.jsx';
import { readView, saveView } from '../viewStorage.js';
import { apiUrl } from '../api.js';
import { trStatic, useLanguage } from '../i18n/index.jsx';
import './FactoryOperations.css';

const money = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const timestamp = (value) => new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
const useRead = (api, path) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    api(path).then((value) => { if (active) { setData(value); setError(''); } })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, path, revision]);
  return [data, error, () => setRevision((value) => value + 1), setData];
};

function readFile(file, bytes, allowed) {
  if (!file?.size) return Promise.resolve(undefined);
  if (file.size > bytes || !allowed.includes(file.type)) return Promise.reject(new Error(trStatic('Choose a supported file within the size limit.')));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(trStatic('The attachment could not be read.')));
    reader.readAsDataURL(file);
  });
}

function useMutation(reload) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action, onSuccess) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await action();
      if (onSuccess?.(result) !== false) reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, clear: () => setError(''), run };
}

function ErrorText({ value }) {
  const { translateMessage } = useLanguage();
  return value && <p className="error" role="alert">{translateMessage(value)}</p>;
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];

function AddIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
}

export function SopRules({ api, Dialog, admin, viewKey }) {
  const { tr } = useLanguage();
  const [data, error, reload, setData] = useRead(api, 'sops');
  const [tab, setTab] = useState(() => readView(viewKey + ':tab', ['sop', 'rule'], 'sop'));
  const [selection, setSelection] = useState(() => ({
    sop: readView(viewKey + ':sop', null, ''),
    rule: readView(viewKey + ':rule', null, ''),
  }));
  const [query, setQuery] = useState(() => readView(viewKey + ':query', null, ''));
  const [memberFilter, setMemberFilter] = useState(() => readView(viewKey + ':member', null, ''));
  const [editor, setEditor] = useState(null);
  const change = useMutation(reload);
  const label = tab === 'sop' ? 'SOP' : 'Rule';
  const isAssigned = (rule, member) => rule.memberIds?.includes(member._id) || rule.roles?.includes(member.role);
  const members = data?.team ?? [];
  const selectedMember = members.find((member) => member._id === memberFilter);
  const groups = (data?.rules ?? []).filter((rule) => (rule.type ?? 'sop') === tab &&
    rule.title.toLowerCase().includes(query.trim().toLowerCase()) && (!selectedMember || isAssigned(rule, selectedMember)));
  const group = groups.find((rule) => rule.id === selection[tab]) ?? (admin ? groups[0] : null);
  const points = group?.points ?? (group?.content ? [{ id: 'original', text: group.content }] : []);

  useEffect(() => {
    saveView(viewKey + ':tab', tab);
    saveView(viewKey + ':sop', selection.sop ?? '');
    saveView(viewKey + ':rule', selection.rule ?? '');
    saveView(viewKey + ':query', query);
    saveView(viewKey + ':member', memberFilter);
  }, [viewKey, tab, selection, query, memberFilter]);

  function selectTab(value) {
    setTab(value);
    setQuery('');
    change.clear();
  }

  function selectGroup(id) {
    setSelection((previous) => ({ ...previous, [tab]: id }));
    change.clear();
  }

  function open(mode, group, point) {
    change.clear();
    const defaultMember = !group && mode === 'edit-group' ? selectedMember : null;
    setEditor({ mode, group: group ?? {}, point, defaultMember,
      roles: group?.roles ?? [], memberIds: group?.memberIds ?? (defaultMember ? [defaultMember._id] : []) });
  }

  function toggleAssignment(field, value, checked) {
    setEditor((current) => ({
      ...current, [field]: checked ? [...current[field], value] : current[field].filter((item) => item !== value),
    }));
  }

  function saveGroup(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const { group, mode } = editor;
    const path = 'sops' + (group.id ? '/' + encodeURIComponent(group.id) : '');
    let created;
    change.run(async () => {
      if (mode === 'delete-group') return api(path, 'DELETE', { version: group.version });
      const attachment = await readFile(form.get('attachment'), 2 * 1024 * 1024, [...imageTypes, 'application/pdf']);
      created = await api(path, group.id ? 'PUT' : 'POST', {
        version: group.version, type: tab, title: form.get('title'), attachment,
        removeAttachment: form.has('removeAttachment'), memberIds: editor.memberIds, roles: editor.roles,
      });
    }, () => {
      if (created?.id) {
        setQuery('');
        setMemberFilter('');
        selectGroup(created.id);
      }
      setEditor(null);
    });
  }

  function savePoint(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = new FormData(form).get('point') ?? undefined;
    const { mode, group: target = group, point } = editor ?? {};
    const path = 'sops/' + encodeURIComponent(target.id) + '/points' + (point ? '/' + encodeURIComponent(point.id) : '');
    change.run(async () => {
      try {
        return await api(path, mode === 'delete-point' ? 'DELETE' : point ? 'PUT' : 'POST', {
          version: target.version, text,
        });
      } catch (failure) {
        if (failure.status === 409) reload();
        throw failure;
      }
    }, (saved) => {
      if (editor) setEditor(null);
      else form.reset();
      if (!saved) return;
      setData((current) => ({ ...current, rules: current.rules.map((rule) =>
        rule.id === target.id ? { ...rule, ...saved, content: undefined, reads: [] } : rule) }));
      return false;
    });
  }

  const pointEditor = Boolean(editor?.point);
  const deleting = editor?.mode.startsWith('delete');
  const groupName = tab === 'sop' ? tr('SOP group') : tr('Rule group');
  const groupsLabel = tab === 'sop' ? tr('SOP groups') : tr('Rule groups');
  const itemName = pointEditor ? tr('point') : groupName;
  const pointDetails = group && <>
        {points.length ? <ol className="operation-point-list">
          {points.map((point, index) => <li className="operation-point-row" key={point.id}>
            <p className="operation-instructions">{point.text}</p>
            {admin && <MaterialActions label={tr('point') + ' ' + (index + 1)} disabled={change.busy}
              onEdit={() => open('edit-point', group, point)} onDelete={() => open('delete-point', group, point)} />}
          </li>)}
        </ol> : <p className="muted">{tr('No points in this group yet.')}</p>}
        {group.hasAttachment && <a href={apiUrl('/api/sops/' + encodeURIComponent(group.id) + '/attachment')}>{tr('Download attachment')}</a>}
        {admin ? <details className="operation-point-acknowledgements">
          <summary>{tr('Acknowledgements')} ({(group.reads ?? []).length})</summary>
          <ul>{data.team.filter((member) => group.memberIds?.includes(member._id) || group.roles?.includes(member.role)).map((member) => {
            const read = (group.reads ?? []).find((item) => item.memberId === member._id);
            return <li key={member._id}>{member.name} · {read ? tr('Read') + ' ' + timestamp(read.at) : tr('Awaiting acknowledgement')}</li>;
          })}</ul>
        </details> : group.acknowledged ? <span className="pill">{tr('Read & understood')}</span> :
          (points.length > 0 || group.hasAttachment) && <div className="actions">
            <button type="button" className="primary" disabled={change.busy}
              onClick={() => change.run(() => api('sops/' + encodeURIComponent(group.id) + '/acknowledge', 'POST', { version: group.version }))}>
              {tr('Read & understood')}
            </button>
          </div>}
  </>;

  return <div className="outlet-module factory-operations">
    <PageHeader title={tr('SOP & Rules')}>
      {admin && data && <button type="button" className="primary operation-add-icon" title={tab === 'sop' ? tr('Add SOP group') : tr('Add Rule group')}
        aria-label={tab === 'sop' ? tr('Add SOP group') : tr('Add Rule group')} onClick={() => open('edit-group')}><AddIcon /></button>}
    </PageHeader>
    <nav className="team-views operation-type-switch" aria-label={tr('SOP and Rules views')}>
      <button type="button" aria-pressed={tab === 'sop'} onClick={() => selectTab('sop')}>{tr('SOP')}</button>
      <button type="button" aria-pressed={tab === 'rule'} onClick={() => selectTab('rule')}>{tr('Rules')}</button>
    </nav>
    <ErrorText value={error || (!editor && (!admin || !group) && change.error)} />
    {!data && !error && <p role="status">{tr('Loading groups…')}</p>}
    {admin && data && <section className="operation-member-filter" aria-labelledby="operation-members-label">
      <h2 id="operation-members-label">{tr('Team members')}</h2>
      <div className="operation-member-dropdown">
        <Dropdown ariaLabel={tr('Filter groups by team member')} value={memberFilter} onChange={setMemberFilter}
          options={[{ value: '', label: tr('All members') }, ...members.map((member) => ({ value: member._id, label: member.name }))]} />
      </div>
      <div className="team-views" role="group" aria-label={tr('Filter groups by team member')}>
        <button type="button" aria-pressed={!memberFilter} onClick={() => setMemberFilter('')}>{tr('All members')}</button>
        {members.map((member) => <button key={member._id} type="button" aria-pressed={memberFilter === member._id}
          onClick={() => setMemberFilter(member._id)}>{member.name}</button>)}
      </div>
    </section>}
    {data && <div className={admin ? "operation-group-workspace" : "operation-group-workspace operation-group-workspace-team"}>
      <section className={admin ? "card operation-card operation-group-list" : "operation-group-list"} aria-label={groupsLabel}>
        {admin && <>
          <h2>{groupsLabel}</h2>
          <input type="search" aria-label={tab === 'sop' ? tr('Search SOP groups') : tr('Search Rule groups')} placeholder={tab === 'sop' ? tr('Search SOP groups') : tr('Search Rule groups')}
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </>}
        {groups.length ? <ul>
          {groups.map((entry) => {
            const selected = group?.id === entry.id;
            const count = entry.points?.length ?? Number(Boolean(entry.content));
            const assignedNames = admin ? members.filter((member) => isAssigned(entry, member)).map((member) => member.name).join(', ') : '';
            return <li className="operation-group-item" key={entry.id}>
              <button type="button" className="operation-group-button" aria-pressed={admin ? selected : undefined}
                aria-expanded={!admin ? selected : undefined}
                aria-controls={!admin && selected ? 'team-group-' + entry.id : undefined}
                onClick={() => selectGroup(!admin && selected ? null : entry.id)}>
                <span className="operation-group-count" aria-label={count + ' ' + tr(count === 1 ? 'point' : 'points')}>{count}</span>
                <span className="operation-group-info">
                  <strong>{entry.title}</strong>
                  {(assignedNames || admin) && <small>{assignedNames ? tr('Assigned to') + ' ' + assignedNames : tr('Unassigned')}</small>}
                </span>
                <span className="operation-group-arrow" aria-hidden="true" />
              </button>
              {!admin && selected && <section className="operation-team-details" id={'team-group-' + entry.id}
                aria-label={entry.title + ' ' + tr('points')}>{pointDetails}</section>}
            </li>;
          })}
        </ul> : <p className="card">{query.trim() ? tr('No matching groups.') : selectedMember ?
          tr(tab === 'sop' ? 'No SOP groups assigned to {name}.' : 'No rule groups assigned to {name}.', { name: selectedMember.name }) :
          tr(admin ? 'No groups created yet.' : 'No groups assigned yet.')}</p>}
      </section>
      {admin && group && <section className="card operation-card operation-points" key={group.id} aria-label={group.title + ' ' + tr('points')}>
        <header className="operation-points-heading">
          <div><h2>{group.title}</h2><span className="muted">{points.length} {tr(points.length === 1 ? 'point' : 'points')}</span></div>
          {admin && <div className="operation-group-edit">
          <MaterialActions label={group.title} editTitle={tr('Edit group')} deleteTitle={tr('Delete group')} disabled={change.busy}
            onEdit={() => open('edit-group', group)} onDelete={() => open('delete-group', group)} />
          </div>}
        </header>
        {admin && <form className="operation-point-form" onSubmit={savePoint}>
          <label>{tr('New point')}<textarea name="point" placeholder={tr('Write an instruction…')} rows={1} maxLength={20000} required disabled={change.busy} /></label>
          <div className="actions"><button type="submit" className="primary operation-add-icon" title={tr('Add point')} aria-label={tr('Add point')}
            disabled={change.busy}><AddIcon /></button></div>
        </form>}
        {!editor && <ErrorText value={change.error} />}
        {pointDetails}
      </section>}
    </div>}

    {editor && <Dialog title={deleting ? tr('Delete {item}?', { item: itemName }) : tr(editor.group.id ? 'Edit {item}' : 'Add {item}', { item: itemName })}
      className={pointEditor || deleting ? 'outlet-dialog' : 'outlet-dialog operation-group-dialog'}
      busy={change.busy} onDismiss={() => setEditor(null)}>
      <form onSubmit={pointEditor ? savePoint : saveGroup}>
        <fieldset disabled={change.busy} className="dialog-body outlet-fields">
          {deleting ? (pointEditor ? <p>{tr('Remove this point from')} <strong>{editor.group.title}</strong>?</p> :
            <p>{tr('Remove')} <strong>{editor.group.title}</strong> {tr('and all its points from the group list?')}</p>) : pointEditor ?
            <label>{tr('Point')}<textarea name="point" defaultValue={editor.point.text} required maxLength={20000} rows={6} /></label> : <>
              <label className="operation-group-title">{tr('Group title')}
                <input name="title" defaultValue={editor.group.title} placeholder={tab === 'sop' ? tr('e.g. Production opening checklist') : tr('e.g. Factory safety')}
                  autoFocus required maxLength={160} />
              </label>
              <details className="operation-group-option">
                <summary><span>{tr('Attachment')}</span><small>{editor.group.hasAttachment ? tr('File attached') : tr('Optional')}</small></summary>
                <div className="operation-group-option-body">
                  <label>{tr('Image or PDF, up to 2 MB')}
                    <input type="file" name="attachment" accept="image/jpeg,image/png,image/webp,application/pdf" />
                  </label>
                  {editor.group.hasAttachment && <label className="operation-check">
                    <input type="checkbox" name="removeAttachment" />{tr('Remove current attachment')}
                  </label>}
                </div>
              </details>
              <details className="operation-group-option" open={editor.defaultMember ? true : undefined}>
                <summary><span>{tr('Assign to team')}</span><small>
                  {editor.roles.length || editor.memberIds.length ? tr('Selected') : tr('Optional')}
                </small></summary>
                <div className="operation-group-option-body operation-assignment">
                  <fieldset><legend>{tr('By role')}</legend>{data.roles.map((role) =>
                    <label className="operation-check" key={role.id}><input type="checkbox" name="role" value={role.id}
                      checked={editor.roles.includes(role.id)}
                      onChange={(event) => toggleAssignment('roles', role.id, event.target.checked)} />{tr(role.label)}</label>)}</fieldset>
                  <fieldset><legend>{tr('By member')}</legend>{data.team.map((member) => {
                    const byRole = editor.roles.includes(member.role);
                    return <label className="operation-check" key={member._id}><input type="checkbox" name="member" value={member._id}
                      checked={byRole || editor.memberIds.includes(member._id)} disabled={byRole}
                      onChange={(event) => toggleAssignment('memberIds', member._id, event.target.checked)} />
                      <span>{member.name}{byRole && <small className="muted"> · {tr('By role')}</small>}</span></label>;
                  })}</fieldset>
                </div>
              </details>
            </>}
          <ErrorText value={change.error} />
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={change.busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          {deleting ? <IconActionButton action="delete" type="submit" label={tr('Delete {item}', { item: itemName })} disabled={change.busy} aria-busy={change.busy} /> :
            <button type="submit" className="primary" disabled={change.busy}>
              {pointEditor ? tr('Save point') : editor.group.id ? tr('Save group') : tr('Create group')}
            </button>}
        </footer>
      </form>
    </Dialog>}
  </div>;
}

export function Cylinders({ api, Dialog, canEdit }) {
  const { tr } = useLanguage();
  const [data, error, reload] = useRead(api, 'cylinders');
  const [editor, setEditor] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const historyCylinder = data?.cylinders.find((cylinder) => cylinder.id === historyId);
  const change = useMutation(reload);
  const refill = editor?.cylinder.status === 'Sent for refill' && editor.status === 'Full';
  const usage = editor?.cylinder.status === 'In use' && editor.status === 'Empty';

  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    change.run(() => api('cylinders/' + encodeURIComponent(editor.cylinder.id) + '/events', 'POST', {
      id: editor.id, version: editor.cylinder.version, status: editor.status, day: editor.day,
      vendor: form.get('vendor'), accountId: editor.account, cost: refill ? Math.round(Number(form.get('cost')) * 100) : undefined,
      usedKg: usage ? Number(form.get('usage')) : undefined, notes: form.get('notes'),
    }), () => setEditor(null));
  }

  function openStatus(cylinder, status) {
    change.clear();
    setEditor({ cylinder, status, id: crypto.randomUUID(), cost: '', day: data.today, account: '' });
  }

  const cylinders = data?.cylinders ?? [];

  return <div className="outlet-module factory-operations cylinder-page">
    <PageHeader title={tr('CO₂ & LPG Cylinders')} />
    <ErrorText value={error} />
    {!data && !error && <p role="status">{tr('Loading cylinders…')}</p>}
    {data && <div className="operation-cylinder-groups">
      {['CO₂', 'LPG'].map((gas) => {
        const group = cylinders.filter((cylinder) => cylinder.gas === gas);
        return <section className="operation-cylinder-group" key={gas} data-gas={gas} aria-label={tr('{gas} cylinders', { gas })}>
          <header className="operation-cylinder-group-heading">
            <span className="cylinder-gas-label" aria-hidden="true">{gas}</span>
            <h2>{tr('{gas} cylinders', { gas })}</h2>
            <span className="cylinder-group-count">{group.length} {tr(group.length === 1 ? 'cylinder' : 'cylinders')}</span>
          </header>
          <div className="operation-cylinder-grid">
            {group.map((cylinder) => {
              const total = cylinder.history.reduce((sum, event) => sum + (event.usedKg ?? 0), 0);
              const statusOptions = [
                { value: cylinder.status, label: tr(cylinder.status), disabled: true },
                ...cylinder.nextStatuses.map((status) => ({ value: status, label: tr(status) })),
              ];

              return <article className="operation-cylinder-card" key={cylinder.id}>
                <header className="operation-cylinder-heading">
                  <h3>{cylinder.id}</h3>
                  <IconActionButton action="history" label={tr('History for {id} ({count})', { id: cylinder.id, count: cylinder.history.length })}
                    aria-haspopup="dialog" onClick={() => setHistoryId(cylinder.id)} />
                </header>
                <dl className="operation-cylinder-metrics">
                  <div><dt>{tr('Logged usage')}</dt><dd>{Number(total.toFixed(3))} <span>kg</span></dd></div>
                  {cylinder.capacity != null && <div><dt>{tr('Capacity')}</dt><dd>{cylinder.capacity} <span>kg</span></dd></div>}
                </dl>
                <div className="cylinder-status-control" data-status={cylinder.status}>
                  {canEdit && cylinder.nextStatuses.length > 0 ?
                    <Dropdown ariaLabel={tr('Change status for {id}, current status {status}', { id: cylinder.id, status: tr(cylinder.status) })}
                      value={cylinder.status} options={statusOptions} onChange={(status) => openStatus(cylinder, status)} /> :
                    <span className="operation-cylinder-badge">{tr(cylinder.status)}</span>}
                </div>
              </article>;
            })}
          </div>
        </section>;
      })}
    </div>}
    {historyCylinder && <Dialog title={tr('{id} history', { id: historyCylinder.id })}
      className="outlet-dialog operation-cylinder-dialog" onDismiss={() => setHistoryId(null)}>
      <div className="dialog-body">
        {historyCylinder.history.length === 0 ? <p>{tr('No updates recorded.')}</p> :
          <ol className="operation-cylinder-history">
            {[...historyCylinder.history].reverse().map((event) => <li key={event.id}>
              <strong>{tr(event.status)}</strong>
              <time dateTime={event.day}>{event.day}</time>
              <div>{event.by}{event.vendor && ' · ' + event.vendor + (event.cost != null ? ' · ' + money(event.cost) : '')}
                {event.usedKg && ' · ' + tr('{kg} kg used', { kg: event.usedKg })}</div>
              {event.notes && <p>{event.notes}</p>}
            </li>)}
          </ol>}
      </div>
      <footer className="dialog-footer actions">
        <button type="button" onClick={() => setHistoryId(null)}>{tr('Close')}</button>
      </footer>
    </Dialog>}
    {editor && <Dialog title={tr(refill ? 'Record refill for {id}' : 'Update status for {id}', { id: editor.cylinder.id })}
      className="outlet-dialog operation-cylinder-dialog" busy={change.busy}
      onDismiss={() => setEditor(null)}>
      <form onSubmit={save}>
        <fieldset disabled={change.busy} className="dialog-body outlet-fields">
          <div className="operation-cylinder-current">
            <span>{editor.cylinder.gas}{editor.cylinder.capacity && ' · ' + tr('{kg} kg capacity', { kg: editor.cylinder.capacity })}</span>
            <span>{tr('Current status')} <strong>{tr(editor.cylinder.status)}</strong></span>
          </div>
          <fieldset className="operation-cylinder-statuses">
            <legend>{tr('New status')}</legend>
            <div className="operation-cylinder-status-grid">
              {editor.cylinder.nextStatuses.map((status) => <label className="operation-cylinder-status" key={status} data-status={status}>
                <span>{tr(status)}</span>
                <input type="radio" name="status" value={status} checked={editor.status === status}
                  onChange={(event) => setEditor({ ...editor, status: event.target.value })} />
              </label>)}
            </div>
          </fieldset>
          <div className="operation-cylinder-fields">
          <ExpiryCalendar label={tr('Update date')} required value={editor.day} todayValue={data.today}
            min={editor.cylinder.history.at(-1)?.day} max={data.today} disabled={change.busy}
            onChange={(day) => setEditor((current) => ({ ...current, day }))} />
          {usage && <label>{tr('Gas used (kg)')}<input type="number" name="usage" min="0.001" max={editor.cylinder.capacity ?? 1000000}
            step="0.001" defaultValue={editor.cylinder.capacity ?? ''} required /></label>}
          {refill && <>
            <label>{tr('Vendor')}<input name="vendor" required maxLength={150} /></label>
            <label>{tr('Refill cost (₹)')}<input name="cost" type="number" min="0" max="1000000" step="0.01" required
              value={editor.cost} onChange={(event) => setEditor({ ...editor, cost: event.target.value })} /></label>
            {Number(editor.cost) > 0 && <Dropdown label={tr('Payment account')} placeholder={tr('Select account')}
              value={editor.account} disabled={change.busy}
              onChange={(account) => setEditor((current) => ({ ...current, account }))}
              options={data.accounts.map(({ _id, name }) => ({ value: _id, label: name }))} />}
          </>}
          <label className="operation-cylinder-notes">{tr('Notes (optional)')}<textarea name="notes" rows={3} maxLength={500} /></label>
          </div>
          <ErrorText value={change.error} />
        </fieldset>
        <footer className="dialog-footer actions">
          <button type="button" disabled={change.busy} onClick={() => setEditor(null)}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={change.busy || (refill && Number(editor.cost) > 0 && !editor.account)}>
            {change.busy ? tr('Saving…') : refill ? tr('Save refill') : tr('Save update')}
          </button>
        </footer>
      </form>
    </Dialog>}
  </div>;
}

const units = ['Nos', 'KG', 'Gram', 'Litre', 'ML'];
const categoryList = (value) => String(value ?? '').split('\n').map((line) => line.trim()).filter(Boolean);

export function FactorySettings({ api, onNavigate }) {
  const { tr } = useLanguage();
  const [data, error, reload] = useRead(api, 'settings');
  const [notice, setNotice] = useState('');
  const change = useMutation(reload);

  function save(event, section) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setNotice('');
    change.run(async () => {
      const fields = section === 'company' ? {
        name: form.get('name'), gst: form.get('gst'), address: form.get('address'), invoiceTitle: form.get('invoiceTitle'),
        invoicePrefix: form.get('invoicePrefix'), outletInvoicePrefix: form.get('outletInvoicePrefix'),
        invoicePadding: Number(form.get('invoicePadding') || 6), invoiceStartNumber: Number(form.get('invoiceStartNumber') || 1),
        invoiceFooter: form.get('invoiceFooter'),
        logo: form.has('removeLogo') ? null : await readFile(form.get('logo'), 500 * 1024, imageTypes),
      } : { materialCategories: categoryList(form.get('materialCategories')),
        expenseCategories: categoryList(form.get('expenseCategories')),
        unitLabels: Object.fromEntries(units.map((unit) => [unit, form.get(unit)])) };
      await api('settings', 'PUT', { section, ...fields });
    }, () => setNotice(tr('Settings saved.')));
  }

  const company = data?.company ?? {};
  const preferences = data?.preferences ?? {};
  return <div className="outlet-module factory-operations">
    <PageHeader title={tr('Settings')} />
    <ErrorText value={error || change.error} />
    {notice && <p className="operation-settings-notice" role="status">{notice}</p>}
    {!data && !error && <p role="status">{tr('Loading settings…')}</p>}
    {data && <div className="operation-settings-grid">
      <section className="card operation-card operation-settings-panel">
        <header><h2>{tr('Company & invoices')}</h2><p>{tr('Manage the business details shown on sales invoices.')}</p></header>
        <form onSubmit={(event) => save(event, 'company')} key={company.logo ?? 'default-logo'}>
          <fieldset className="outlet-fields" disabled={change.busy}>
            <div className="operation-company-details">
              <label>{tr('Company name')}<input name="name" required maxLength={100} defaultValue={company.name ?? 'Bery Biz'} /></label>
              <label>GSTIN<input name="gst" maxLength={15} defaultValue={company.gst} /></label>
            </div>
            <label>{tr('Company address')}<textarea name="address" maxLength={500} rows={3} defaultValue={company.address} /></label>
            <label>{tr('Invoice heading')}<input name="invoiceTitle" maxLength={80} placeholder={tr('Sales invoice')} defaultValue={company.invoiceTitle} /></label>
            <div className="operation-company-details">
              <label>{tr('Sales invoice prefix')}<input name="invoicePrefix" maxLength={16} pattern="[A-Za-z0-9][A-Za-z0-9/-]{0,15}"
                placeholder="SB-" defaultValue={company.invoicePrefix ?? 'SB-'} /></label>
              <label>{tr('Outlet invoice prefix')}<input name="outletInvoicePrefix" maxLength={16} pattern="[A-Za-z0-9][A-Za-z0-9/-]{0,15}"
                placeholder="OB-" defaultValue={company.outletInvoicePrefix ?? 'OB-'} /></label>
              <label>{tr('Number digits')}<input name="invoicePadding" type="number" min={1} max={10}
                defaultValue={company.invoicePadding ?? 6} /></label>
              <label>{tr('Starting sales bill no.')}<input name="invoiceStartNumber" type="number" min={1} max={999999}
                defaultValue={company.invoiceStartNumber ?? 1} /></label>
            </div>
            <p className="muted">{tr('Format preview')}: <strong>
              {(company.invoicePrefix ?? 'SB-') + String(company.invoiceStartNumber ?? 1).padStart(company.invoicePadding ?? 6, '0')}
            </strong> · <strong>
              {(company.outletInvoicePrefix ?? 'OB-') + String(1).padStart(company.invoicePadding ?? 6, '0')}
            </strong></p>
            <label>{tr('Invoice footer / terms note')}<textarea name="invoiceFooter" maxLength={300} rows={2}
              placeholder={tr('e.g. Subject to local jurisdiction.')} defaultValue={company.invoiceFooter} /></label>
            <div className="operation-settings-logo">
              {company.logo && <img className="operation-logo" src={company.logo} alt={tr('Current invoice logo')} />}
              <label>{tr('Invoice logo')} <small>{tr('JPEG, PNG or WebP · Up to 500 KB')}</small>
                <input type="file" name="logo" accept="image/jpeg,image/png,image/webp" />
              </label>
              {company.logo && <label className="operation-check"><input type="checkbox" name="removeLogo" />{tr('Remove logo')}</label>}
            </div>
            <div className="actions"><button type="submit" className="primary">{tr('Save company settings')}</button></div>
          </fieldset>
        </form>
      </section>
      <section className="card operation-card operation-settings-panel">
        <header><h2>{tr('Units & categories')}</h2><p>{tr('Customize unit labels and add material or expense categories.')}</p></header>
        <form onSubmit={(event) => save(event, 'catalog')}>
          <fieldset className="outlet-fields" disabled={change.busy}>
            <div className="operation-unit-grid">{units.map((unit) => <label key={unit}>{tr(unit)}
              <input name={unit} maxLength={30} defaultValue={preferences.unitLabels?.[unit] ?? unit} /></label>)}</div>
            <label>{tr('Additional material categories (one per line)')}<textarea name="materialCategories" rows={3}
              defaultValue={preferences.materialCategories?.join('\n')} /></label>
            <label>{tr('Additional expense categories (one per line)')}<textarea name="expenseCategories" rows={3}
              defaultValue={preferences.expenseCategories?.join('\n')} /></label>
            <div className="actions"><button type="submit" className="primary">{tr('Save units & categories')}</button></div>
          </fieldset>
        </form>
      </section>
      <section className="card operation-card operation-settings-panel operation-settings-team">
        <header><h2>{tr('Users, roles & shifts')}</h2></header>
        <div className="actions">
          <button type="button" onClick={() => onNavigate('team', 'directory')}>{tr('Users & shift timings')}</button>
          <button type="button" onClick={() => onNavigate('access')}>{tr('Roles & access')}</button>
        </div>
      </section>
    </div>}
  </div>;
}
