import { useEffect, useState } from 'react';
import PageHeader from './PageHeader.jsx';
import Dropdown from './Dropdown.jsx';
import { readView, saveView } from '../viewStorage.js';
import { useLanguage } from '../i18n/index.jsx';
import './AccessControl.css';

export default function AccessControl({ api, account, Dialog }) {
  const { tr, lang, translateMessage } = useLanguage();
  const selectionKey = 'access-member:' + account;
  const [data, setData] = useState(null);
  const [memberId, setMemberId] = useState('');
  const [nextMemberId, setNextMemberId] = useState(null);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api('team'), api('team/options')]).then(([members, options]) => {
      if (active) {
        setMemberId(readView(selectionKey, members.map((member) => member.id), ''));
        setData({ members, modules: options.modules });
      }
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, selectionKey]);

  const member = data?.members.find((item) => item.id === memberId);
  const pending = Object.entries(draft);
  const memberPath = member ? 'team/' + encodeURIComponent(member.id) + '/' : '';
  const modules = (data?.modules ?? []).map((module) => ({
    ...module, links: module.links.filter((link) => link.id !== 'workspace.overview'),
  })).filter((module) => module.links.length);

  function updateMember(updated) {
    setData((current) => ({ ...current, members: current.members.map((item) => item.id === updated.id ? updated : item) }));
  }

  function selectMember(id) {
    saveView(selectionKey, id);
    setMemberId(id);
    setNextMemberId(null);
    setDraft({});
    setError('');
    setNotice('');
  }

  async function changeLogin() {
    setBusy('login');
    setError('');
    setNotice('');
    try {
      const updated = await api(memberPath + 'panel-access', 'PATCH', { panelEnabled: !member.panelEnabled });
      updateMember(updated);
      setNotice(lang === 'gu'
        ? `${updated.name} માટે પેનલ લોગિન ${updated.panelEnabled ? 'સક્રિય' : 'નિષ્ક્રિય'} થયું.`
        : 'Panel login ' + (updated.panelEnabled ? 'enabled' : 'disabled') + ' for ' + updated.name + '.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function changePermission(link, action, checked) {
    const saved = member.permissions?.[link.id] ?? [];
    const current = draft[link.id] ?? saved;
    const actions = checked ? link.actions.filter((item) => item === 'view' || item === action || current.includes(item))
      : action === 'view' ? [] : current.filter((item) => item !== action);
    setDraft((changes) => {
      const next = { ...changes };
      if (actions.length === saved.length && actions.every((item) => saved.includes(item))) delete next[link.id];
      else next[link.id] = actions;
      return next;
    });
    setError('');
    setNotice('');
  }

  async function savePermissions(link) {
    const { id, label } = link;
    setBusy(id);
    setError('');
    setNotice('');
    try {
      const updated = await api(memberPath + 'permissions/' + encodeURIComponent(id), 'PUT', { actions: draft[id] });
      updateMember(updated);
      setDraft((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setNotice(lang === 'gu'
        ? `${member.name} માટે ${tr(label)} પરવાનગીઓ સાચવાઈ.`
        : label + ' permissions saved for ' + member.name + '.');
    } catch (failure) {
      setError(lang === 'gu'
        ? `${member.name} માટે ${tr(label)} પરવાનગીઓ સાચવી શકાઈ નથી. ${translateMessage(failure.rawMessage ?? failure.message)}`
        : 'Could not save ' + label + ' permissions for ' + member.name + '. ' + failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="access-workspace">
    <PageHeader title={tr('Access Control')} />
    {nextMemberId !== null && <Dialog title={tr('Discard unsaved permissions?')} onDismiss={() => setNextMemberId(null)}>
      <div className="dialog-body"><p>{lang === 'gu'
        ? `${member.name} માટે સાચવેલા ન હોય તેવા પરવાનગી ફેરફારો રદ કરવા છે?`
        : `Discard unsaved permission changes for ${member.name}?`}</p></div>
      <footer className="dialog-footer">
        <button type="button" onClick={() => setNextMemberId(null)}>{tr('Cancel')}</button>
        <button type="button" className="danger" onClick={() => selectMember(nextMemberId)}>{tr('Discard changes')}</button>
      </footer>
    </Dialog>}
    {error && <p className="error" role="alert">{translateMessage(error)}</p>}
    {notice && <p className="material-notice" role="status">{notice}</p>}
    {!data && !error && <p role="status">{tr('Loading access settings...')}</p>}
    {data && <div className="access-layout">
      <section className="access-member-panel" aria-label={tr('Member access')}>
        <Dropdown label={tr('Team member')} value={memberId} placeholder={tr(data.members.length ? 'Select a team member' : 'No team members yet')}
          disabled={busy || !data.members.length}
          options={data.members.map((item) => ({ value: item.id, label: item.name }))}
          onChange={(id) => {
            if (pending.length) setNextMemberId(id);
            else selectMember(id);
          }} />
        {member && <div className="access-login-panel">
          <div className="access-login-heading">
            <strong>{tr('Panel login')}</strong>
            <span className={'pill' + (member.panelEnabled ? ' enabled' : '')}>{tr(member.panelEnabled ? 'Enabled' : 'Disabled')}</span>
          </div>
          <button type="button" className={member.panelEnabled ? 'danger' : 'primary'} disabled={busy}
            onClick={changeLogin}>
            {lang === 'gu'
              ? (member.panelEnabled ? 'લોગિન બંધ કરો' : 'લોગિન શરૂ કરો')
              : (member.panelEnabled ? 'Disable login' : 'Enable login')}
          </button>
        </div>}
      </section>
      <section className="access-permissions-panel" aria-labelledby="access-permissions-title">
        <header className="access-permissions-heading">
          <h2 id="access-permissions-title">{member ? (lang === 'gu' ? `${member.name} માટે પરવાનગીઓ` : 'Permissions for ' + member.name) : (lang === 'gu' ? 'સાઇડબાર પરવાનગીઓ' : 'Sidebar permissions')}</h2>
          {data.members.length > 0 && <p>{lang === 'gu'
            ? (member ? 'મંજૂર ક્રિયાઓ પસંદ કરો અને દરેક લિંક અલગથી સાચવો.' : 'નીચેની લિંક્સ માટે પરવાનગીઓ બદલવા ટીમ સભ્ય પસંદ કરો.')
            : (member ? 'Choose the allowed actions and save each link separately.' : 'Select a team member to edit permissions for the links below.')}</p>}
        </header>
        {!modules.length && <p className="muted">{tr('No assignable links.')}</p>}
        <div className={'access-module-grid' + (member ? ' access-module-editing' : '')}>
        {modules.map((module) => <div className="permission-module" key={module.id}>
          <h3>{tr(module.label)}</h3>
          {module.links.map((link) => <div className={'permission' + (draft[link.id] ? ' access-permission-changed' : '')} key={link.id}>
            <strong>{tr(link.label)}</strong>
            {member && <>
            <div className="access-link-actions">
            {link.actions.map((action) => <label className="check" key={action}>
              <input type="checkbox" disabled={busy} aria-label={tr(link.label) + ' ' + action}
                checked={(draft[link.id] ?? member.permissions?.[link.id] ?? []).includes(action)}
                onChange={(event) => changePermission(link, action, event.target.checked)} />
              {lang === 'gu' ? ({ view: 'જુઓ', create: 'ઉમેરો', edit: 'ફેરફાર', delete: 'કાઢી નાખો' }[action] ?? action) : action}
            </label>)}
            </div>
            {draft[link.id] && <div className="access-link-save">
              <button type="button" className="primary" aria-label={tr('Save') + ' ' + tr(link.label)}
                disabled={Boolean(busy) || !draft[link.id]} onClick={() => savePermissions(link)}>
                {tr(busy === link.id ? 'Saving...' : 'Save')}
              </button>
            </div>}
            </>}
          </div>)}
        </div>)}
        </div>
      </section>
    </div>}
  </div>;
}
