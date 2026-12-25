import PasswordInput, { generatePassword } from './components/PasswordInput.jsx';
import Tasks from './components/Tasks.jsx';
import MaterialActions, { IconActionButton } from './components/MaterialActions.jsx';
import PageHeader from './components/PageHeader.jsx';
import PartyMaster from './components/PartyMaster.jsx';
import Flavours from './components/Flavours.jsx';
import Production from './components/Production.jsx';
import { Cylinders, FactorySettings, SopRules } from './components/FactoryOperations.jsx';
import FactoryReports from './components/FactoryReports.jsx';
import RoFilter from './components/RoFilter.jsx';
import Machinery from './components/Machinery.jsx';
import SalesBilling from './components/SalesBilling.jsx';
import Costing from './components/Costing.jsx';
import Samples from './components/Samples.jsx';
import SalesReturns from './components/SalesReturns.jsx';
import Finance from './components/Finance.jsx';
import Outlets from './components/Outlets.jsx';
import { useEffect, useState } from 'react';
import TeamDialog from './components/TeamDialog.jsx';
import BillPhoto from './components/BillPhoto.jsx';
import { readFile } from './components/readFile.js';
import { createRoot } from 'react-dom/client';
import Dropdown from './components/Dropdown.jsx';
import ShiftTimePicker from './components/ShiftTimePicker.jsx';
import Payroll from './components/Payroll.jsx';
import Attendance from './components/Attendance.jsx';
import Materials from './components/Materials.jsx';
import Dashboard from './components/Dashboard.jsx';
import MemberDashboard from './components/MemberDashboard.jsx';
import AccessControl from './components/AccessControl.jsx';
import { readView, saveView } from './viewStorage.js';
import { apiUrl } from './api.js';
import { LanguageProvider, LanguageSwitch, translateMessageStatic, translateShiftLabel, trStatic, useLanguage } from './i18n/index.jsx';
import './style.css';
import './components/TeamManagement.css';

async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(apiUrl('/api/' + path), {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkError) {
    throw Object.assign(new Error(translateMessageStatic(networkError?.message || 'Failed to fetch')), { rawMessage: networkError?.message || 'Failed to fetch' });
  }
  if (response.status === 204) return;
  if (!response.headers.get('content-type')?.includes('application/json')) {
    const raw = 'The login API is unavailable. Start or restart the Bery Biz backend and try again.';
    throw Object.assign(new Error(translateMessageStatic(raw)), { rawMessage: raw });
  }
  const data = await response.json();
  if (!response.ok) {
    const raw = data.message ?? 'The server could not complete the request.';
    throw Object.assign(new Error(translateMessageStatic(raw)), { status: response.status, rawMessage: raw, field: data.field });
  }
  return data;
}

const emptyMember = { name: '', email: '', mobileNumber: '', role: 'factory', panelEnabled: false, permissions: {} };
const salaryFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const initials = (name) => (name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

const sidebarGroups = [
  ['Workspace', ['dashboard', 'personal.dashboard', 'team', 'tasks.management', 'sop.rules']],
  ['Factory Operations', ['materials.stock', 'parties.master', 'production.flavours', 'production.batches',
    'quality.ro', 'machinery.management', 'cylinders.tracking']],
  ['Sales & Finance', ['sales', 'outlets.management', 'costing.panel', 'finance.accounts']],
  ['Administration', ['reports.overview', 'access', 'settings.company']],
];
const sidebarLabels = {
  'materials.stock': 'Purchases & Stock',
  'parties.master': 'Parties & Drivers',
  'production.flavours': 'Flavour Recipes',
  'machinery.management': 'Machinery',
  'outlets.management': 'Outlets',
  'costing.panel': 'Costing',
  'finance.accounts': 'Finance',
};

// Older team APIs return only a display label for these shifts.
const legacyShiftTimes = {
  factory: { shiftStart: '09:00', shiftEnd: '18:00' },
  driver: { shiftStart: '09:00', shiftEnd: '18:00' },
  watchman: { shiftStart: '19:00', shiftEnd: '08:00' },
};

function readPreview(path, method = 'GET') {
  if (method !== 'GET' || !/^(?:materials|parties|flavours|production|ro-filter|machinery|sales|sales-returns|samples|costing|finance|outlets|cylinders)(?:[/?]|$)/.test(path)) {
    return Promise.reject(new Error(trStatic('Panel preview is read-only.')));
  }
  return api(path);
}

function loadMemberDetails(id) {
  return api('team/' + encodeURIComponent(id) + '/details');
}

function MemberProfile({ member, role }) {
  const { tr, lang } = useLanguage();
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    let active = true;
    loadMemberDetails(member.id)
      .then((data) => { if (active) setDetails(data); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [member.id]);

  const fields = [
    ['Full name', member.name],
    ['Login email', member.email],
    ['Mobile number', member.mobileNumber],
    ['Role', tr(role?.label)],
    ['Assigned shift', translateShiftLabel(lang, member.shift ?? role?.shift)],
    ['Monthly salary', member.monthlySalary == null ? null : salaryFormat.format(member.monthlySalary)],
    ['Panel login', tr(member.panelEnabled ? 'Enabled' : 'Disabled')],
    ['Aadhaar number', details?.aadhaarNumber],
    ['Village name or address', details?.address],
    ['Emergency contact name', details?.emergencyName],
    ['Emergency contact number', details?.emergencyNumber],
  ];
  const photos = [['Aadhaar card', details?.aadhaarCard], ['Rule photo', details?.rulePhoto]];

  return <>
    <dl className="member-profile">
      {fields.map(([label, value]) => <div key={label}>
        <dt>{tr(label)}</dt>
        <dd>{value || '—'}</dd>
      </div>)}
    </dl>
    {error ? <p className="error" role="alert">{error}</p> : !details ? <p role="status">{tr('Loading...')}</p> :
      <div className="member-profile-photos">
        {photos.map(([label, src]) => <div key={label}>
          <strong>{tr(label)}</strong>
          {src ? <button type="button" onClick={() => setPhoto({ label, src })}>
            <img src={src} alt={tr(label)} />
            <span>{tr('View photo')}</span>
          </button> : <span className="muted">{tr('No photo added')}</span>}
        </div>)}
      </div>}
    {photo && <TeamDialog title={tr(photo.label)} className="member-photo-dialog" onDismiss={() => setPhoto(null)}>
      <div className="dialog-body"><img src={photo.src} alt={tr(photo.label)} /></div>
    </TeamDialog>}
  </>;
}

function MemberPanelPreview({ member, options, onClose }) {
  const { tr } = useLanguage();
  const links = options.modules.flatMap((module) => module.links)
    .filter((link) => link.id !== 'workspace.shift' && member.permissions?.[link.id]?.includes('view'));
  const [page, setPage] = useState(links[0]?.id);
  const [showPanel, setShowPanel] = useState(false);

  return <TeamDialog title={tr('View details') + ' · ' + member.name} onDismiss={onClose} className="member-panel-preview">
    <div className="dialog-body">
      <nav className="team-views" aria-label={tr('Team Management views')}>
        <button type="button" aria-pressed={!showPanel} onClick={() => setShowPanel(false)}>{tr('Member details')}</button>
        <button type="button" aria-pressed={showPanel} onClick={() => setShowPanel(true)}>{tr('Preview panel')}</button>
      </nav>
      <div hidden={showPanel} className="member-profile-body">
        <MemberProfile member={member} role={options.roles[member.role]} />
      </div>
      {showPanel && <p className="muted">{tr(member.panelEnabled ? 'Read-only preview using this member’s assigned pages.' : 'Panel access is disabled for this member.')}</p>}
      {showPanel && member.panelEnabled && (links.length ? <>
        <nav className="team-views" aria-label={tr('Member sidebar pages')}>
          {links.map((link) => <button type="button" key={link.id} aria-pressed={page === link.id}
            onClick={() => setPage(link.id)}>{tr(link.label)}</button>)}
        </nav>
        {page === 'materials.stock' && <Materials api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'parties.master' && <PartyMaster api={readPreview} admin={false} actions={['view']} />}
        {page === 'production.flavours' && <Flavours api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'production.batches' && <Production api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'quality.ro' && <RoFilter api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'machinery.management' && <Machinery api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} readOnly />}
        {page === 'sales.billing' && <SalesBilling api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'costing.panel' && <Costing api={readPreview} Dialog={TeamDialog} />}
        {page === 'sales.samples' && <Samples api={readPreview} Dialog={TeamDialog} />}
        {page === 'sales.returns' && <SalesReturns api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'finance.accounts' && <Finance api={readPreview} Dialog={TeamDialog} admin={false} actions={['view']} />}
        {page === 'outlets.management' && <Outlets api={readPreview} Dialog={TeamDialog} />}
        {page === 'cylinders.tracking' && <Cylinders api={readPreview} Dialog={TeamDialog} canEdit={false} />}
      </> : <p>{tr('No sidebar links are assigned to this member.')}</p>)}
    </div>
  </TeamDialog>;
}

function Team() {
  const { tr, lang, translateMessage } = useLanguage();
  const [view, setView] = useState(() => readView('team-tab', ['directory', 'attendance', 'payroll'], 'directory'));
  const [attendanceOpened, setAttendanceOpened] = useState(view === 'attendance');

  function changeView(next) {
    setView(next);
    saveView('team-tab', next);
  }
  const [members, setMembers] = useState([]);
  const [options, setOptions] = useState(null);
  const [editor, setEditor] = useState(null);
  const [aadhaarError, setAadhaarError] = useState('');
  const [credentials, setCredentials] = useState(null);
  const [passwordMember, setPasswordMember] = useState(null);
  const [deleteMember, setDeleteMember] = useState(null);
  const [previewMember, setPreviewMember] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([api('team'), api('team/options')])
      .then(([items, config]) => {
        if (!active) return;
        const roles = Object.fromEntries(Object.entries(config.roles).map(([id, role]) => [
          id, { ...legacyShiftTimes[id], ...role },
        ]));
        setMembers(items);
        setOptions({ ...config, roles });
      })
      .catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function open(member) {
    if (busy) return;
    setError('');
    setAadhaarError('');
    setCredentials(null);
    setBusy(true);
    try {
      const savedDetails = member.id ? await loadMemberDetails(member.id) : {};
      const defaults = options.roles[member.role];
      setEditor({ ...member, savedDetails, ...(!member.id && { password: generatePassword() }),
        shiftStart: member.shiftStart ?? defaults?.shiftStart ?? '09:00', shiftEnd: member.shiftEnd ?? defaults?.shiftEnd ?? '18:00' });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const mobile = (editor.mobileNumber ?? '').trim();
    if (mobile && !/^\d{10}$/.test(mobile)) {
      setError(translateMessage('Enter a valid 10-digit mobile number.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { savedDetails, ...changes } = editor;
      for (const field of ['aadhaarCard', 'rulePhoto']) {
        if (changes[field] instanceof File) changes[field] = await readFile(changes[field]);
      }
      if (editor.id) {
        const { panelEnabled, permissions, ...profile } = changes;
        const updated = await api('team/' + editor.id, 'PATCH',
          options.preservesAccessOnProfileEdit ? profile : { ...profile, panelEnabled, permissions });
        setMembers((items) => items.map((item) => item.id === updated.id ? updated : item));
      } else {
        const result = await api('team', 'POST', changes);
        setMembers((items) => [...items, result.member]);
        setCredentials({ email: result.member.email, password: result.password });
      }
      setEditor(null);
    } catch (failure) {
      if (failure.field === 'aadhaarNumber') {
        setAadhaarError(failure.rawMessage);
        form.elements.namedItem('aadhaarNumber')?.focus();
      } else {
        setError(failure.message);
      }
    } finally {
      setBusy(false);
    }
  }

  function openPassword(member) {
    setError('');
    setPasswordMember(member);
  }

  function closePassword() {
    setPasswordMember(null);
    setCredentials(null);
    setError('');
  }

  async function setMemberPassword(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    if (password !== fields.get('confirmPassword')) {
      setError(translateMessage('The passwords do not match.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api('team/' + encodeURIComponent(passwordMember.id) + '/reset-password', 'POST', { password });
      if (previewMember?.id === passwordMember.id) {
        closePassword();
      } else {
        setCredentials({ ...result, password, reset: true });
      }
    } catch (failure) {
      setError(failure.status === 404 && (failure.rawMessage ?? failure.message).startsWith('API route')
        ? translateMessage('Restart the Bery Biz backend to enable setting member passwords.')
        : translateMessage(failure.rawMessage ?? failure.message));
    } finally {
      setBusy(false);
    }
  }

  async function remove(member) {
    setBusy(true);
    setError('');
    try {
      await api('team/' + member.id, 'DELETE');
      setMembers((items) => items.filter((item) => item.id !== member.id));
      setDeleteMember(null);
      if (credentials?.email === member.email) setCredentials(null);
      if (editor?.id === member.id) setEditor(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePanelLogin(member) {
    setBusy(true);
    setError('');
    try {
      const updated = await api('team/' + encodeURIComponent(member.id) + '/panel-access', 'PATCH', {
        panelEnabled: !member.panelEnabled,
      });
      setMembers((items) => items.map((item) => item.id === updated.id ? updated : item));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const visible = members.filter((member) =>
    [member.name, member.email, member.mobileNumber].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const change = (field, value) => setEditor((member) => ({ ...member, [field]: value }));
  const detail = (field) => editor[field] ?? editor.savedDetails[field] ?? '';
  return <div className="team-management">
    <PageHeader title={tr('Team Management')}>
      {options && <button type="button" className="primary team-add-member" disabled={busy} onClick={() => open({ ...emptyMember })}><span aria-hidden="true">+</span> {tr('Add member')}</button>}
    </PageHeader>
    {options && <dl className="team-metrics">
        <div><dt>{tr('Members')}</dt><dd>{members.length}</dd></div>
        <div><dt>{tr('Panel enabled')}</dt><dd>{members.filter((member) => member.panelEnabled).length}</dd></div>
        <div><dt>{tr('Shift roles')}</dt><dd>{Object.keys(options.roles).length}</dd></div>
    </dl>}
    {error && !editor && !credentials && !passwordMember && !deleteMember && <p className="error" role="alert">{translateMessage(error)}</p>}
    {deleteMember && <TeamDialog title={tr('Delete team member?')} busy={busy}
      onDismiss={() => { setDeleteMember(null); setError(''); }}>
      <div className="dialog-body">
        <p>{lang === 'gu'
          ? `${deleteMember.name} ને કાઢી નાખવા? તેમનો પેનલ એક્સેસ તરત જ બંધ થઈ જશે.`
          : `Delete ${deleteMember.name}? Their panel access will end immediately.`}</p>
        {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" disabled={busy} onClick={() => { setDeleteMember(null); setError(''); }}>{tr('Cancel')}</button>
        <IconActionButton action="delete" label={tr('Delete team member')} disabled={busy} aria-busy={busy} onClick={() => remove(deleteMember)} />
      </footer>
    </TeamDialog>}
    {(credentials || passwordMember) && <TeamDialog key="credentials" busy={busy} title={tr(credentials?.reset ? 'Member password saved' : passwordMember ? 'Set member password' : 'Member created')} onDismiss={closePassword}>
      {credentials ? <>
      <div className="dialog-body credentials">
        <p>{tr('Copy these credentials to share with the member.')}</p>
        <dl className="credential-values"><dt>{tr('Email')}</dt><dd>{credentials.email}</dd><dt>{tr('Password')}</dt><dd><PasswordInput readOnly value={credentials.password} /></dd></dl>
        {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      </div>
      <div className="actions dialog-footer">
        <button className="primary" onClick={async () => {
          try {
            await navigator.clipboard.writeText(credentials.reset ? credentials.password : 'Login ID: ' + credentials.email + '\nPassword: ' + credentials.password);
            closePassword();
          } catch { setError(translateMessage('Clipboard unavailable. Select and copy the credentials manually.')); }
        }}>{tr(credentials.reset ? 'Copy password' : 'Copy credentials')}</button>
        <button onClick={closePassword}>{tr('Done')}</button>
      </div>
      </> : <form onSubmit={setMemberPassword}>
        <fieldset className="dialog-body outlet-fields" disabled={busy}>
          <p>{lang === 'gu'
            ? <><strong>{passwordMember.name}</strong> માટે પાસવર્ડ સેટ કરો. સાચવવાથી તેમના ચાલુ સેશન બંધ થઈ જશે.</>
            : <>Set a password for <strong>{passwordMember.name}</strong>. Saving it ends their active sessions.</>}</p>
          <label>{tr('New password')}
            <PasswordInput name="password" label={tr('New password')} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          <label>{tr('Confirm password')}
            <PasswordInput name="confirmPassword" label={tr('Confirm password')} autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>
          {error && <p className="error" role="alert">{translateMessage(error)}</p>}
        </fieldset>
        <div className="actions dialog-footer">
          <button type="button" disabled={busy} onClick={closePassword}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={busy}>{tr(busy ? 'Saving...' : 'Save password')}</button>
        </div>
      </form>}
    </TeamDialog>}
    {editor && options && !credentials && !passwordMember && <TeamDialog key="editor" className="team-member-dialog" title={tr(editor.id ? 'Edit member' : 'Add team member')} busy={busy} onDismiss={() => { setEditor(null); setError(''); }}>
      <form onSubmit={save}>
        <div className="dialog-body">
        <div className="fields">
          <label>{tr('Full name')}<input required maxLength="100" value={editor.name} onChange={(event) => change('name', event.target.value)} /></label>
          <label>{tr('Email')}<input required type="email" maxLength="254" value={editor.email} onChange={(event) => change('email', event.target.value)} /></label>
          {!editor.id && <label>{tr('Password')}
            <PasswordInput value={editor.password} onChange={(event) => change('password', event.target.value)}
              autoComplete="new-password" minLength={8} maxLength={256} required />
          </label>}
          <label>{tr('Mobile number')}<input type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} pattern="\d{10}"
            title={tr('Enter a valid 10-digit mobile number.')} value={editor.mobileNumber ?? ''}
            onChange={(event) => change('mobileNumber', event.target.value.replace(/\D/g, '').slice(0, 10))} /></label>
            <Dropdown label={tr('Role')} value={editor.role}
              options={Object.entries(options.roles).map(([value, role]) => ({ value, label: tr(role.label) }))}
              onChange={(role) => {
                const { shiftStart, shiftEnd } = options.roles[role];
                setEditor((member) => ({ ...member, role, shiftStart, shiftEnd }));
              }} />
          <label>{tr('Monthly salary (₹)')}<input type="number" min="0" max="99999999.99" step="0.01" value={editor.monthlySalary ?? ''} onChange={(event) => change('monthlySalary', event.target.value)} /></label>
        </div>
        <fieldset className="shift-fields">
          <legend>{tr('Personal details')}</legend>
          <div className="fields">
            <label>{tr('Aadhaar number')}
              <input name="aadhaarNumber" inputMode="numeric" autoComplete="off" pattern="[2-9][0-9]{11}"
                title={tr('Enter 12 digits starting with 2 to 9.')} value={detail('aadhaarNumber')}
                aria-invalid={Boolean(aadhaarError)} aria-describedby={aadhaarError ? 'aadhaar-error' : undefined}
                onChange={(event) => {
                  setAadhaarError('');
                  change('aadhaarNumber', event.target.value.replace(/[\s-]/g, ''));
                }}
                onBlur={(event) => {
                  if (event.target.validity.patternMismatch) setAadhaarError('Enter 12 digits starting with 2 to 9.');
                }}
                onInvalid={() => setAadhaarError('Enter 12 digits starting with 2 to 9.')} />
              {aadhaarError && <small id="aadhaar-error" role="alert">{tr(aadhaarError)}</small>}
            </label>
            <label>{tr('Village name or address')}
              <input maxLength={500} autoComplete="off" value={detail('address')} onChange={(event) => change('address', event.target.value)} />
            </label>
            <label>{tr('Emergency contact name')}
              <input maxLength={100} autoComplete="off" value={detail('emergencyName')} onChange={(event) => change('emergencyName', event.target.value)} />
            </label>
            <label>{tr('Emergency contact number')}
              <input type="tel" inputMode="numeric" autoComplete="off" pattern="[0-9]{10}" title={tr('Enter a valid 10-digit mobile number.')}
                value={detail('emergencyNumber')} onChange={(event) => change('emergencyNumber', event.target.value.replace(/[\s-]/g, ''))} />
            </label>
            <BillPhoto compact label="Aadhaar card" file={detail('aadhaarCard')} disabled={busy} onChange={(file) => change('aadhaarCard', file ?? '')} />
            <BillPhoto compact label="Rule photo" file={detail('rulePhoto')} disabled={busy} onChange={(file) => change('rulePhoto', file ?? '')} />
          </div>
        </fieldset>
        <fieldset className="shift-fields">
          <legend>{tr('Assigned shift')}</legend>
          <div className="fields">
            <ShiftTimePicker label={tr('Start time')} value={editor.shiftStart} onChange={(value) => change('shiftStart', value)} />
            <ShiftTimePicker label={tr('End time')} value={editor.shiftEnd} onChange={(value) => change('shiftEnd', value)} />
          </div>
          {editor.shiftStart && editor.shiftEnd && editor.shiftEnd < editor.shiftStart && <p className="muted">{tr('Ends the next day.')}</p>}
        </fieldset>
        </div>
        {error && <p className="error dialog-error" role="alert">{translateMessage(error)}</p>}
        <div className="actions dialog-footer">
          {editor.id && <button type="button" className="member-reset-password" disabled={busy} onClick={() => openPassword(editor)}>{tr('Set password')}</button>}
          <button type="button" disabled={busy} onClick={() => { setEditor(null); setError(''); }}>{tr('Cancel')}</button>
          <button type="submit" className="primary" disabled={busy}>{tr(editor.id ? 'Save changes' : 'Create member')}</button>
        </div>
      </form>
    </TeamDialog>}
    <nav className="team-views" aria-label={tr('Team Management views')}>
      <button type="button" aria-pressed={view === 'directory'} onClick={() => changeView('directory')}>{tr('Team directory')}</button>
      <button type="button" aria-pressed={view === 'attendance'} onClick={() => { setAttendanceOpened(true); changeView('attendance'); }}>{tr('Attendance')}</button>
      <button type="button" aria-pressed={view === 'payroll'} onClick={() => changeView('payroll')}>{tr('Payroll')}</button>
    </nav>
    {view === 'payroll' && <Payroll api={api} Dialog={TeamDialog} onSetupSaved={async () => {
      setMembers(await api('team'));
    }} />}
    {attendanceOpened && <div hidden={view !== 'attendance'}><Attendance members={members} api={api} /></div>}
    {view === 'directory' && <section className="team-directory" aria-labelledby="team-directory-title">
      <div className="team-directory-heading">
        <h2 id="team-directory-title">{tr('Team directory')}</h2>
        <div className="team-search">
          <input type="search" aria-label={tr('Search members')} placeholder={tr('Search members')} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      </div>
      {loading ? <p>{tr('Loading team…')}</p> : !visible.length ? <div className="directory-empty">
        <h3>{tr(query.trim() ? 'No matching members' : 'No team members yet')}</h3>
        {!query.trim() && options && <button disabled={busy} onClick={() => open({ ...emptyMember })}>{tr('Add your first member')}</button>}
      </div> : <div className="team-member-list">
        <table className="team-member-table" role="table" aria-labelledby="team-directory-title">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">{tr('Member')}</th>
            <th scope="col" role="columnheader">{tr('Role & shift')}</th>
            <th scope="col" role="columnheader">{tr('Monthly salary')}</th>
            <th scope="col" role="columnheader">{tr('Panel access')}</th>
            <th scope="col" role="columnheader">{tr('Actions')}</th>
          </tr></thead>
          <tbody role="rowgroup">{visible.map((member) => (
          <tr className="team-member-card" role="row" key={member.id}>
            <td className="team-member-identity" role="cell"><div className="identity">
              <span className="avatar" aria-hidden="true">{initials(member.name)}</span>
              <div><strong>{member.name}</strong><small>{member.email}</small>{member.mobileNumber && <small>{member.mobileNumber}</small>}</div>
            </div></td>
            <td className="team-member-role" role="cell">
              <span className="team-card-label">{tr('Role & shift')}</span>
              {tr(options.roles[member.role]?.label)}<small>{translateShiftLabel(lang, member.shift ?? options.roles[member.role]?.shift)}</small>
            </td>
            <td className="team-member-salary" role="cell">
              <span className="team-card-label">{tr('Monthly salary')}</span>
              {member.monthlySalary == null ? '—' : salaryFormat.format(member.monthlySalary)}
            </td>
            <td className="team-member-panel" role="cell">
              <div className="team-member-access">
                <div><strong className="team-card-label">{tr('Panel access')}</strong><small>{Object.keys(member.permissions ?? {}).length} {tr('sidebar links')}</small></div>
                <button type="button" className="team-panel-switch" role="switch" aria-checked={member.panelEnabled === true}
                  aria-label={(lang === 'gu' ? 'પેનલ લોગિન: ' : 'Panel login for ') + member.name} disabled={busy} onClick={() => togglePanelLogin(member)}>
                  <span className="team-panel-switch-track" aria-hidden="true" />
                  <span aria-hidden="true">{tr(member.panelEnabled ? 'Enabled' : 'Disabled')}</span>
                </button>
              </div>
            </td>
            <td className="team-member-actions" role="cell">
              <MaterialActions label={member.name} viewTitle={tr('View details')} disabled={busy}
                onView={() => setPreviewMember(member)} resetTitle={tr('Set password')} onReset={() => openPassword(member)}
                onEdit={() => open(member)} onDelete={() => { setError(''); setDeleteMember(member); }} />
            </td>
          </tr>
          ))}</tbody>
        </table>
      </div>}
    </section>}
    {previewMember && !passwordMember && !credentials && <MemberPanelPreview member={previewMember}
      options={options} onClose={() => setPreviewMember(null)} />}
  </div>;
}

function App() {
  const { tr, lang, translateMessage } = useLanguage();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const outletLogin = /^\/outlet\/login\/?$/.test(window.location.pathname);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState('team');
  const [taskDay, setTaskDay] = useState();
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 820px)').matches);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 820px)');
    const update = (event) => setCompact(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  function loadSession(verifiedEmail) {
    return api('session').then((result) => {
      const user = { ...result.user, email: result.user.email ?? verifiedEmail };
      if ((user.role === 'outlet') !== outletLogin) {
        setSession(null);
        setError(trStatic(outletLogin
          ? 'This account is not an outlet login. Please sign in from the factory portal.'
          : 'This account is an outlet login. Please sign in from the outlet portal.'));
        return;
      }
      const admin = user.role === 'admin';
      const pages = result.navigation.flatMap((module) => module.links)
        .filter((item) => item.id !== 'workspace.overview' && item.id !== 'workspace.shift')
        .map((item) => item.id);
      if (admin) pages.unshift('dashboard', 'team', 'access');
      setPage(readView('page:' + (user.role === 'outlet' ? user.id : user.email ?? user.role), pages, pages[0] ?? ''));
      setSession({ ...result, user });
    });
  }

  useEffect(() => {
    loadSession().catch((failure) => { if (failure.status !== 401) setError(failure.message); })
      .finally(() => setLoading(false));
  }, []);

  async function signIn(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', { email, password, accountType: outletLogin ? 'outlet' : 'factory' });
      await loadSession(email.trim().toLowerCase());
      setPassword('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    try {
      await api('logout', 'POST');
      setSession(null);
      setEmail('');
      setMenuOpen(false);
    } catch (failure) { setError(failure.message); }
  }

  if (loading) return <main className="login">{tr('Loading Bery Biz…')}</main>;
  if (!session) return <main className="login login-screen">
    <div className="login-layout">
      <div className="login-brand">
        <div className="login-wordmark"><span className="login-mark" aria-hidden="true">B</span> Bery Biz</div>
        <div className="login-art" aria-hidden="true"><i /><i /><i /></div>
        <span className="login-brand-caption">{tr(outletLogin ? 'Outlet operations' : 'Factory operations')}</span>
      </div>
      <section className="sign-in" aria-labelledby="sign-in-title">
        <div className="login-lang-row"><LanguageSwitch /></div>
        <h1 id="sign-in-title">{tr(outletLogin ? 'Outlet sign in' : 'Sign in')}</h1>
        <form onSubmit={signIn}>
          <label htmlFor="login-email">{tr('Email address')}</label>
          <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="login-password">{tr('Password')}</label>
          <PasswordInput id="login-password" autoComplete="current-password" required value={password}
            onChange={(event) => setPassword(event.target.value)} />
          {error && <p className="error" role="alert">{translateMessage(error)}</p>}
          <button type="submit" className="login-submit" disabled={busy}>{tr(busy ? 'Signing in…' : 'Sign in')}</button>
        </form>
      </section>
    </div>
  </main>;

  const admin = session.user.role === 'admin';
  const sidebarVisible = compact ? menuOpen : desktopSidebarOpen;
  const accountRole = tr(admin ? 'Super Admin' : session.user.role === 'outlet' ? 'Outlet' : 'Team Member');
  const link = session.navigation.flatMap((module) => module.links).find((item) => item.id === page);
  const salesLinks = session.navigation.find((module) => module.id === 'sales')?.links ?? [];
  const allLinks = session.navigation.filter((module) => module.id !== 'sales').flatMap((module) => module.links)
    .filter((item) => item.id !== 'workspace.overview' && item.id !== 'workspace.shift');
  const sidebarLinks = new Map(allLinks.map((item) => [item.id, { ...item, label: tr(sidebarLabels[item.id] ?? item.label) }]));
  if (admin) {
    sidebarLinks.set('dashboard', { id: 'dashboard', label: tr('Dashboard') });
    sidebarLinks.set('team', { id: 'team', label: tr('Team Management') });
    sidebarLinks.set('access', { id: 'access', label: tr('Access Control') });
  }
  if (salesLinks.length) {
    sidebarLinks.set('sales', { id: (salesLinks.find((item) => item.id === page) ?? salesLinks[0]).id, label: tr('Sales & Billing') });
  }
  const groups = session.user.role === 'outlet' ? [['Outlet Workspace', [...sidebarLinks.keys()]]] : [
    ...sidebarGroups,
    ['More', [...sidebarLinks.keys()].filter((id) => !sidebarGroups.some(([, ids]) => ids.includes(id)))],
  ];
  const salesNavigation = salesLinks.length > 1 && <nav className="team-views" aria-label={tr('Sales views')}>
    {salesLinks.map((item) => <button key={item.id} type="button" aria-pressed={page === item.id}
      onClick={() => navigate(item.id)}>{tr(item.id === 'sales.billing' ? 'Bills' : item.id === 'sales.returns' ? 'Returns' : item.label)}</button>)}
  </nav>;
  function navigate(id, view) {
    setTaskDay(id === 'tasks.management' ? view : undefined);
    const tabKeys = {
      team: 'team-tab', 'materials.stock': 'materials-tab', 'machinery.management': 'machinery-tab',
      'production.batches': 'production-tab', 'quality.ro': admin ? 'ro-tab' : 'team-ro-tab',
    };
    if (view && tabKeys[id]) saveView(tabKeys[id], view);
    setPage(id);
    saveView('page:' + (session.user.role === 'outlet' ? session.user.id : session.user.email ?? session.user.role), id);
    setMenuOpen(false);
  }

  function nav(id, label) {
    return <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}>{label}</button>;
  }

  return <div className={sidebarVisible ? 'shell' : 'shell sidebar-hidden'}>
    <header className="topbar">
      <div className="topbar-start">
        <button type="button" className="sidebar-toggle" aria-label={tr(sidebarVisible ? 'Close sidebar' : 'Open sidebar')} aria-expanded={sidebarVisible} aria-controls="sidebar" onClick={() => {
          if (compact) setMenuOpen((open) => !open);
          else setDesktopSidebarOpen((open) => !open);
        }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>
      </div>
      <div className="topbar-end">
        <LanguageSwitch />
        <details className="account-menu" onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={(event) => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary').focus();
          }
        }}>
          <summary aria-label={tr('Signed-in account')}>
            <span className="account-avatar" aria-hidden="true">{initials(session.user.name)}</span>
            <span className="account-chevron" aria-hidden="true" />
          </summary>
          <div className="account-panel">
            <div className="account-identity">
              <span className="account-avatar" aria-hidden="true">{initials(session.user.name)}</span>
              <div><strong>{session.user.name}</strong>{session.user.name !== accountRole && <small>{accountRole}</small>}
                <p>{session.user.email ?? tr('Sign in again to show your email.')}</p>
              </div>
            </div>
            <button type="button" onClick={signOut}>{tr('Sign out')}</button>
          </div>
        </details>
      </div>
    </header>
    {compact && sidebarVisible && <button type="button" className="mobile-sidebar-backdrop" aria-label={tr('Close sidebar')}
      onClick={() => { setMenuOpen(false); document.querySelector('.sidebar-toggle')?.focus(); }} />}
    <aside id="sidebar" className={sidebarVisible ? 'sidebar open' : 'sidebar'} hidden={!sidebarVisible}
      onKeyDown={(event) => {
        if (compact && event.key === 'Escape') {
          setMenuOpen(false);
          document.querySelector('.sidebar-toggle')?.focus();
        }
      }}>
      <div className="brand">
        <span className="brand-icon" aria-hidden="true">B</span>
        <div className="sidebar-brand-text"><strong>Bery Biz</strong><small>{accountRole}</small></div>
      </div>
      <nav aria-label={tr('Sidebar')}>
        {groups.map(([title, ids]) => {
          const links = ids.map((id) => sidebarLinks.get(id)).filter(Boolean);
          return links.length > 0 && <div key={title} className="sidebar-group" role="group" aria-label={tr(title)}>
            <p className="sidebar-group-title" aria-hidden="true">{tr(title)}</p>
            {links.map((item) => nav(item.id, item.label))}
          </div>;
        })}
      </nav>
    </aside>
    <main className="content">
      {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      {admin && page === 'dashboard' ? <Dashboard api={api} onNavigate={navigate} />
        : link?.id === 'personal.dashboard' && session.user.role === 'member'
        ? <MemberDashboard api={api} user={session.user} onOpenTasks={(day) => navigate('tasks.management', day)} />
        : admin && page === 'access' ? <AccessControl api={api} Dialog={TeamDialog} account={session.user.email ?? session.user.role} />
        : admin && page === 'team' ? <Team /> : link?.id === 'materials.stock'
        ? <Materials api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} />
        : link?.id === 'parties.master'
        ? <PartyMaster api={api} admin={admin} actions={session.user.permissions?.[link.id] ?? []} />
        : link?.id === 'production.flavours'
        ? <Flavours api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} />
        : link?.id === 'production.batches'
        ? <Production api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} />
        : link?.id === 'quality.ro'
        ? <RoFilter api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []}
          useAssignedReports={!admin}
          onOpenTasks={() => { saveView('tasks-source', 'RO cartridge check'); navigate('tasks.management'); }} />
        : link?.id === 'machinery.management'
        ? <Machinery api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []}
          onOpenTasks={() => { saveView('tasks-source', 'Machine oiling'); navigate('tasks.management'); }} />
        : link?.id === 'sales.billing'
        ? <SalesBilling api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} navigation={salesNavigation} />
        : link?.id === 'tasks.management'
        ? <Tasks api={api} Dialog={TeamDialog} admin={admin} initialDay={taskDay} roActions={session.user.permissions?.['quality.ro'] ?? []}
          onOpenRoReports={!admin && sidebarLinks.has('quality.ro') ? () => navigate('quality.ro', 'reports') : undefined} />
        : link?.id === 'sop.rules'
        ? <SopRules api={api} Dialog={TeamDialog} admin={admin}
          viewKey={'sop-rules:' + (session.user.id ?? session.user.email)} />
        : link?.id === 'cylinders.tracking'
        ? <Cylinders api={api} Dialog={TeamDialog} canEdit={admin || session.user.permissions?.[link.id]?.includes('edit')} />
        : link?.id === 'reports.overview' && admin
        ? <FactoryReports api={api} />
        : link?.id === 'settings.company' && admin
        ? <FactorySettings api={api} onNavigate={navigate} />
        : link?.id === 'costing.panel'
        ? <Costing api={api} Dialog={TeamDialog} canEdit={admin || session.user.permissions?.[link.id]?.includes('edit')} />
        : link?.id === 'sales.samples'
        ? <Samples api={api} Dialog={TeamDialog} canCreate={admin || session.user.permissions?.[link.id]?.includes('create')} navigation={salesNavigation} />
        : link?.id === 'sales.returns'
        ? <SalesReturns api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} navigation={salesNavigation} />
        : link?.id === 'finance.accounts'
        ? <Finance api={api} Dialog={TeamDialog} admin={admin} actions={session.user.permissions?.[link.id] ?? []} />
        : link?.id === 'outlet.reports' && session.user.role === 'outlet'
        ? <FactoryReports api={api} outletOnly />
        : link?.id === 'outlets.management' || (link && session.user.role === 'outlet')
        ? <Outlets key={session.user.role === 'outlet' ? session.user.id : link.id} api={api} Dialog={TeamDialog} canViewPassword={admin}
          outlet={session.user.role === 'outlet' ? session.user : undefined}
          outletTab={{
            'outlet.dashboard': 'Dashboard',
            'outlet.panel': 'Transfers',
            'outlet.stock': 'Stock',
            'outlet.bills': 'Bills',
            'outlet.returns': 'Returns',
            'outlet.collections': 'Collections',
          }[link.id]}
          onNavigate={navigate}
          onBillCreated={() => navigate('outlet.bills')}
          canCreate={admin || session.user.permissions?.[link.id]?.includes('create')}
          canEdit={admin || session.user.permissions?.[link.id]?.includes('edit')}
          canDelete={admin || session.user.permissions?.[link.id]?.includes('delete')} />
        : <><PageHeader title={tr('Your workspace')} /><section className="card"><p>{tr('No sidebar links are assigned to your account yet.')}</p></section></>}
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<LanguageProvider><App /></LanguageProvider>);
