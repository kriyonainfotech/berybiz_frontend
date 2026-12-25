import { DownloadIcon, IconActionButton } from './MaterialActions.jsx';
import { useEffect, useRef, useState } from 'react';

import { attendancePdf, downloadPdf, teamAttendancePdf } from './attendancePdf.js';
import TeamDialog from './TeamDialog.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import ShiftTimePicker from './ShiftTimePicker.jsx';
import { translateShiftLabel, useLanguage } from '../i18n/index.jsx';

const statuses = {
  present: { code: 'P', label: 'Present' },
  absent: { code: 'A', label: 'Absent' },
  'half-day': { code: 'H', label: 'Half day' },
  leave: { code: 'L', label: 'Leave' },
  holiday: { code: 'F', label: 'Holiday' },
};

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fullDay = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const todayInIndia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
const asDate = (date) => new Date(date + 'T00:00:00Z');
const dateKey = (date) => date.toISOString().slice(0, 10);
const historyTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' });
const backendUpdateMessage = 'Restart the Bery Biz backend to enable factory holidays and edit history.';

const reportColumns = [...Object.entries(statuses).map(([key, { label }]) => ({ key, label })), { key: 'unmarked', label: 'Not marked' }];

async function loadAttendanceMonth(api, date) {
  const selected = asDate(date);
  const year = selected.getUTCFullYear();
  const month = selected.getUTCMonth();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dates = Array.from({ length: days }, (_, index) => dateKey(new Date(Date.UTC(year, month, index + 1))));
  const rows = [];
  for (let start = 0; start < dates.length; start += 8) {
    const batch = await Promise.all(dates.slice(start, start + 8).map(async (day) => ({
      day, entries: await api('team/attendance/' + day),
    })));
    rows.push(...batch);
  }

  return rows;
}

async function downloadMonthlyReport(api, date, member) {
  const rows = (await loadAttendanceMonth(api, date)).map(({ day, entries }) => {
    const entry = entries.find(({ memberId }) => memberId === member.id);
    const status = entry?.status ?? (entries.some(({ memberId }) => memberId === null) ? 'holiday' : undefined);
    return { date: day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(2, 4), status: statuses[status]?.label ?? 'Not marked' };
  });
  const name = member.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-');
  downloadPdf(attendancePdf(member.name, monthLabel.format(asDate(date)), rows), name + '-attendance-' + date.slice(0, 7) + '.pdf');
}


function MonthlyTeamReport({ api, date, members, onClose }) {
  const { tr, translateMessage } = useLanguage();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [attempt, retry] = useState(0);
  const month = monthLabel.format(asDate(date));


  useEffect(() => {
    let active = true;
    loadAttendanceMonth(api, date).then((days) => {
      if (!active) return;
      const summary = new Map(members.map(({ id, name }) => [
        id, { id, name, counts: Object.fromEntries(reportColumns.map(({ key }) => [key, 0])) },
      ]));
      for (const { entries } of days) {
        const daily = new Map(entries.map(({ memberId, status }) => [memberId, status]));
        const fallback = daily.has(null) ? 'holiday' : 'unmarked';
        for (const { id, counts } of summary.values()) {
          counts[daily.get(id) ?? fallback] += 1;
        }
      }
      setRows([...summary.values()]);
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, date, members, attempt]);

  function exportReport() {
    setDownloadError('');
    try {
      downloadPdf(teamAttendancePdf(month, reportColumns, rows), 'team-attendance-' + date.slice(0, 7) + '.pdf');
    } catch (failure) {
      setDownloadError(failure.message);
    }
  }

  return <TeamDialog title={tr('Monthly team report')} subtitle={month} className="monthly-team-report" onDismiss={onClose}>
    <div className="dialog-body">
      {error ? <div className="attendance-feedback">
        <p className="error" role="alert">{translateMessage(error)}</p>
        <button type="button" onClick={() => { setError(''); retry((value) => value + 1); }}>{tr('Retry')}</button>
      </div> : !rows ? <p role="status">{tr('Loading monthly attendance…')}</p> : <table>
        <thead><tr><th scope="col">{tr('Team member')}</th>{reportColumns.map(({ key, label }) => <th key={key} scope="col">{tr(label)}</th>)}</tr></thead>
        <tbody>{rows.map(({ id, name, counts }) => <tr key={id}>
          <th scope="row">{name}</th>{reportColumns.map(({ key }) => <td key={key}>{counts[key]}</td>)}
        </tr>)}</tbody>
      </table>}
      {downloadError && <p className="error" role="alert">{translateMessage(downloadError)}</p>}
    </div>
    <footer className="dialog-footer">
      <button type="button" className="attendance-report" disabled={!rows?.length} onClick={exportReport}
        title={tr('Download team PDF')} aria-label={tr('Download team PDF') + ' · ' + month}><DownloadIcon /></button>
    </footer>
  </TeamDialog>;
}

function AttendanceHistory({ api, date, onClose }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [changes, setChanges] = useState(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    api('team/attendance/' + date + '/history')
      .then((rows) => { if (active) setChanges(rows); })
      .catch((failure) => { if (active) setError(failure.status === 404 ? backendUpdateMessage : failure.message); });
    return () => { active = false; };
  }, [api, date, attempt]);
  return <TeamDialog title={tr('Attendance edit history')} subtitle={fullDay.format(asDate(date))} className="monthly-team-report" onDismiss={onClose}>
    <div className="dialog-body">
      {error ? <div className="attendance-feedback">
        <p className="error" role="alert">{translateMessage(error)}</p>
        <button type="button" onClick={() => { setError(''); retry((value) => value + 1); }}>{tr('Retry')}</button>
      </div> : !changes ? <p role="status">{tr('Loading edit history…')}</p> : changes.length ? <table>
        <thead><tr><th scope="col">{tr('Team member / day')}</th><th scope="col">{tr('Change')}</th><th scope="col">{tr('Changed by')}</th><th scope="col">{tr('Time (IST)')}</th></tr></thead>
        <tbody>{changes.map(({ at, name, actor, previous, status, source }, index) => {
          const fallback = lang === 'gu'
            ? (source === 'holiday' ? 'રજા બંધ' : 'તારીખ ડિફોલ્ટ')
            : (source === 'holiday' ? 'Holiday off' : 'Date default');
          return <tr key={index}><th scope="row">{name}</th>
            <td>{statuses[previous] ? tr(statuses[previous].label) : fallback} → {statuses[status] ? tr(statuses[status].label) : fallback}{source === 'bulk' && <small>{tr('Mark All Present')}</small>}</td>
            <td>{actor}</td><td>{historyTime.format(new Date(at))}</td></tr>;
        })}</tbody>
      </table> : <p className="muted">{tr('No changes recorded for this date yet.')}</p>}
    </div>
  </TeamDialog>;
}

function AttendanceCalendar({ date, today, holidays, onChange, disabled, selectedDates, onToggle, isUnavailable, children }) {
  const { tr } = useLanguage();
  const selected = asDate(date);
  const year = selected.getUTCFullYear();
  const month = selected.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;

  function moveMonth(direction) {
    const next = new Date(Date.UTC(year, month + direction, 1));
    const lastDay = new Date(Date.UTC(year, month + direction + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(selected.getUTCDate(), lastDay));
    onChange(dateKey(next));
  }

  return <aside className="attendance-calendar" aria-label={tr('Attendance calendar')}>
    <div className="attendance-calendar-toolbar">
      <button type="button" aria-label={tr('Previous month')} disabled={disabled || (year === 1000 && month === 0)} onClick={() => moveMonth(-1)}>‹</button>
      <strong>{monthLabel.format(selected)}</strong>
      <button type="button" aria-label={tr('Next month')} disabled={disabled || (year === 9999 && month === 11)} onClick={() => moveMonth(1)}>›</button>
      <button type="button" disabled={disabled} onClick={() => onChange(today)}>{tr('Today')}</button>
    </div>
    <div className="attendance-month" role="group" aria-label={monthLabel.format(selected)}>
      {weekdays.map((name) => <small key={name}>{tr(name.slice(0, 2))}</small>)}
      {Array.from({ length: offset }, (_, index) => <span key={'space-' + index} />)}
      {Array.from({ length: days }, (_, index) => {
        const day = new Date(Date.UTC(year, month, index + 1));
        const key = dateKey(day);
        const holiday = holidays.has(key);
        return <button type="button" key={key} data-holiday={holiday || undefined}
          aria-label={fullDay.format(day) + (holiday ? ', ' + tr('Factory holiday') : '')} aria-current={key === today ? 'date' : undefined}
          aria-pressed={selectedDates ? selectedDates.has(key) : key === date}
          disabled={disabled || isUnavailable?.(holiday)} onClick={() => (onToggle ?? onChange)(key)}>
          {index + 1}{holiday && <span className="calendar-holiday-dot" aria-hidden="true" />}
        </button>;
      })}
    </div>
    <p className="calendar-holiday-legend"><span className="calendar-holiday-dot" aria-hidden="true" />{tr('Factory holiday')}</p>
    <ExpiryCalendar label={tr('Jump to attendance date')} min="1000-01-01" max="9999-12-31"
      value={date} todayValue={today} disabled={disabled} required onChange={onChange} />
    {children}
  </aside>;
}

function HolidayCalendarDialog({ api, date, today, factoryHoliday, saving, onCancel, onSave }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [calendarDate, setCalendarDate] = useState(date);
  const [remove, setRemove] = useState(factoryHoliday);
  const [selected, setSelected] = useState(() => new Set([date]));
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const month = calendarDate.slice(0, 7);


  useEffect(() => {
    let active = true;
    loadAttendanceMonth(api, month + '-01').then((days) => {
      if (!active) return;
      setLoaded({ month, dates: new Set(days.filter(({ entries }) =>
        entries.some(({ memberId, status }) => memberId === null && status === 'holiday')).map(({ day }) => day)) });
    }).catch((failure) => { if (active) setLoaded({ month, error: failure.message }); });
    return () => { active = false; };
  }, [api, month, attempt]);

  const current = loaded?.month === month ? loaded : null;
  const action = remove ? 'Remove' : 'Set';

  async function submit() {
    setError('');
    const failed = await onSave([...selected].sort(), remove);
    if (failed.length) {
      setSelected(new Set(failed));
      setError('Some dates could not be saved. The remaining dates are still selected.');
      setAttempt((value) => value + 1);
    }
  }

  return <TeamDialog title={tr('Factory holidays')} busy={saving} onDismiss={onCancel}>
    <div className="dialog-body">
      <div className="team-views" role="group" aria-label={tr('Holiday action')}>
        {[false, true].map((mode) => <button key={String(mode)} type="button" disabled={saving}
          aria-pressed={remove === mode} onClick={() => {
            if (remove !== mode) {
              setRemove(mode);
              setSelected(new Set());
              setError('');
            }
          }}>{lang === 'gu' ? (mode ? 'રજાઓ દૂર કરો' : 'રજાઓ સેટ કરો') : (mode ? 'Remove holidays' : 'Set holidays')}</button>)}
      </div>
      <p>{tr('Select dates on the calendar. Selections stay when you change months.')}</p>
      <AttendanceCalendar date={calendarDate} today={today} holidays={current?.dates ?? new Set()}
        selectedDates={selected} onChange={setCalendarDate} disabled={saving}
        isUnavailable={(holiday) => !current?.dates || holiday !== remove} onToggle={(day) => {
          setSelected((previous) => {
            const next = new Set(previous);
            if (next.has(day)) next.delete(day);
            else next.add(day);
            return next;
          });
        }} />
      {current?.error && <p className="error" role="alert">{translateMessage(current.error)} <button type="button" disabled={saving}
        onClick={() => { setLoaded(null); setAttempt((value) => value + 1); }}>{tr('Retry')}</button></p>}
      {!current && <p role="status">{tr('Loading holidays…')}</p>}
      <p className="holiday-confirm-date" aria-live="polite">{selected.size} {lang === 'gu' ? 'તારીખ પસંદ' : (selected.size === 1 ? 'date selected' : 'dates selected')}</p>
      {error && <p className="error" role="alert">{tr(error)}</p>}
    </div>
    <div className="actions dialog-footer">
      <button type="button" disabled={saving} onClick={onCancel}>{tr('Cancel')}</button>
      <button type="button" className="primary" disabled={saving || !selected.size || !current?.dates}
        onClick={submit}>{saving ? tr('Saving…') : (lang === 'gu' ? (remove ? 'રજા દૂર કરો' : 'રજા સેટ કરો') : action + (selected.size === 1 ? ' holiday' : ' holidays'))}</button>
    </div>
  </TeamDialog>;
}

function AttendanceConfirmation({ prompt, date, saving, onCancel, onConfirm }) {
  const { tr, lang } = useLanguage();
  return <TeamDialog title={tr('Confirm attendance')} busy={saving} onDismiss={onCancel}>
    <div className="dialog-body">
      <p>{lang === 'gu'
        ? (prompt.name
          ? (prompt.status ? `${prompt.name} ને ${tr(statuses[prompt.status].label)} તરીકે ચિહ્નિત કરવા?` : `${prompt.name} ની હાજરી સાફ કરવી?`)
          : `તમામ ${prompt.total} ટીમ સભ્યોને હાજર ચિહ્નિત કરવા? આનાથી પસંદ કરેલ તારીખની હાલની સ્થિતિ પણ અપડેટ થશે.`)
        : (prompt.name ? (prompt.status ? 'Mark ' + prompt.name + ' as ' + statuses[prompt.status].label + '?' : 'Clear attendance for ' + prompt.name + '?')
          : 'Mark all ' + prompt.total + ' team members as Present? This also updates any existing statuses for the selected date.')}</p>
      {prompt.removesTiming && <p>{tr('This will remove the saved shift timing for this date.')}</p>}
      <p className="muted">{fullDay.format(asDate(date))}</p>
    </div>
    <div className="actions dialog-footer">
      <button type="button" autoFocus disabled={saving} onClick={onCancel}>{tr('Cancel')}</button>
      <button type="button" className="primary" disabled={saving} onClick={onConfirm}>{saving ? tr('Saving…') : (lang === 'gu' ? 'બરાબર' : 'OK')}</button>
    </div>
  </TeamDialog>;
}

function TimingFields({ label, value, min, max, disabled, onChange }) {
  const { tr, lang } = useLanguage();
  const [day, time] = value.split('T');
  const minDay = min.slice(0, 10);
  const maxDay = max.slice(0, 10);
  return <div className="attendance-timing-fields">
    <ExpiryCalendar label={tr(label) + ' ' + tr('Date')} value={day} min={minDay} max={maxDay} required disabled={disabled}
      todayValue={todayInIndia()} onChange={(next) => onChange(next + 'T' + time)} />
    <ShiftTimePicker label={tr(label) + ' ' + (lang === 'gu' ? 'સમય' : 'time')} value={time} disabled={disabled}
      onChange={(next) => onChange(day + 'T' + next)} />
  </div>;
}

function AttendanceTiming({ member, date, timing, api, onClose, onSaved }) {
  const { tr, lang, translateMessage } = useLanguage();
  const nextDay = dateKey(new Date(asDate(date).getTime() + 86400000));
  const shiftStart = member.shiftStart || '09:00';
  const shiftEnd = member.shiftEnd || '18:00';
  const [clockIn, setClockIn] = useState(timing?.clockIn ?? date + 'T' + shiftStart);
  const [clockOut, setClockOut] = useState(timing?.clockOut ?? (shiftEnd < shiftStart ? nextDay : date) + 'T' + shiftEnd);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');


  async function submit(event) {
    event.preventDefault();
    if (clockOut <= clockIn) {
      setError('Clock out must be later than clock in.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await api('team/attendance/' + date + '/' + encodeURIComponent(member.id) + '/timing', 'PUT', { clockIn, clockOut });
      onSaved(result);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <TeamDialog title={tr('Record shift timing')} busy={saving} onDismiss={onClose}>
    <form className="dialog-form" onSubmit={submit}>
      <div className="dialog-body">
        <p><strong>{member.name}</strong><br />{translateShiftLabel(lang, member.shift)}</p>
        <TimingFields label="Clock in" value={clockIn} min={date + 'T00:00'}
          max={nextDay + 'T23:59'} disabled={saving} onChange={setClockIn} />
        <TimingFields label="Clock out" value={clockOut} min={clockIn}
          max={nextDay + 'T23:59'} disabled={saving} onChange={setClockOut} />
        {error && <p className="error" role="alert">{translateMessage(error)}</p>}
      </div>
      <div className="actions dialog-footer">
        <button type="button" disabled={saving} onClick={onClose}>{tr('Cancel')}</button>
        <button type="submit" className="primary" disabled={saving}>{saving ? tr('Saving…') : (lang === 'gu' ? 'સમય સાચવો' : 'Save timing')}</button>
      </div>
    </form>
  </TeamDialog>;
}

export default function Attendance({ members, api }) {
  const { tr, lang, translateMessage } = useLanguage();
  const today = todayInIndia();
  const [date, setDate] = useState(todayInIndia);
  const [records, setRecords] = useState(null);
  const [timings, setTimings] = useState(new Map());
  const [timingMember, setTimingMember] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [prompt, setPrompt] = useState(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const attendanceOptions = useRef(null);
  const [reportMember, setReportMember] = useState(null);
  const [reportError, setReportError] = useState('');
  const [teamReportOpen, setTeamReportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [monthHolidays, setMonthHolidays] = useState(null);
  const [holidayVersion, refreshHolidays] = useState(0);
  const [upcomingHolidays, setUpcomingHolidays] = useState(null);
  const [version, retry] = useState(0);
  const month = date.slice(0, 7);

  useEffect(() => {
    const menu = attendanceOptions.current;
    if (!menu) return;
    const anchor = menu.parentElement;

    function position() {
      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const opensAbove = below < Math.min(menu.scrollHeight + 2, 270) && above > below;
      menu.dataset.opensAbove = String(opensAbove);
      menu.style.maxHeight = Math.max(0, Math.min(270, opensAbove ? above : below)) + 'px';
    }

    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [openMenu]);

  useEffect(() => {
    let active = true;
    api('team/attendance/holidays?from=' + today)
      .then((dates) => { if (active) setUpcomingHolidays({ dates }); })
      .catch(() => { if (active) setUpcomingHolidays({ error: true }); });
    return () => { active = false; };
  }, [api, today, holidayVersion]);

  useEffect(() => {
    let active = true;
    loadAttendanceMonth(api, month + '-01').then((days) => {
      if (!active) return;
      const dates = days.filter(({ entries }) => entries.some(({ memberId, status }) => memberId === null && status === 'holiday'));
      setMonthHolidays({ month, dates: new Set(dates.map(({ day }) => day)) });
    }).catch(() => {});
    return () => { active = false; };
  }, [api, month, holidayVersion]);

  useEffect(() => {
    let active = true;
    api('team/attendance/' + date)
      .then((items) => {
        if (active) {
          setRecords(new Map(items.map(({ memberId, status }) => [memberId, status])));
          setTimings(new Map(items.filter(({ timing }) => timing).map(({ memberId, timing }) => [memberId, timing])));
        }
      })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, date, version]);

  const factoryHoliday = records?.has(null);
  const holidayDates = new Set(monthHolidays?.month === month ? monthHolidays.dates : []);
  if (factoryHoliday) holidayDates.add(date);
  else if (records) holidayDates.delete(date);
  const dayDefault = factoryHoliday ? 'holiday' : undefined;
  const marked = members.filter(({ id }) => records?.has(id) || dayDefault).length;
  const counts = Object.fromEntries(Object.keys(statuses).map((status) => [status, 0]));
  for (const { id } of members) {
    const status = records?.get(id) ?? dayDefault;
    if (status) counts[status] += 1;
  }
  const visible = members.filter(({ name, email }) => [name, email].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  async function downloadReport(member) {
    setReportMember(member.id);
    setReportError('');
    try {
      await downloadMonthlyReport(api, date, member);
    } catch (failure) {
      setReportError('Could not download the report for ' + member.name + '. ' + failure.message);
    } finally {
      setReportMember(null);
    }
  }

  function selectDate(nextDate) {
    if (nextDate === date) return;
    setRecords(null);
    setError('');
    setMessage('');
    setOpenMenu(null);
    setDate(nextDate);
  }

  async function save({ ids, status, total }) {
    if (saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    const saved = [];
    for (let start = 0; start < ids.length; start += 8) {
      await Promise.all(ids.slice(start, start + 8).map(async (id) => {
        try {
          await api('team/attendance/' + date + '/' + encodeURIComponent(id),
            'PUT', { status: status || null, source: total ? 'bulk' : undefined });
          saved.push(id);
        } catch (failure) {
          setError(failure.message);
        }
      }));
    }
    setRecords((previous) => {
      const next = new Map(previous);
      for (const id of saved) {
        if (status) next.set(id, status);
        else next.delete(id);
      }
      return next;
    });
    if (saved.length && status !== 'present' && status !== 'half-day') {
      setTimings((previous) => {
        const next = new Map(previous);
        for (const id of saved) next.delete(id);
        return next;
      });
    }
    if (saved.length) setMessage(lang === 'gu'
      ? `${saved.length} સભ્યની હાજરી સાચવાઈ.`
      : (saved.length === 1 ? 'Attendance saved for 1 member.' : 'Attendance saved for ' + saved.length + ' members.'));
    setPrompt(null);
    setSaving(false);
  }

  async function saveHolidays(dates, remove) {
    setSaving(true);
    setError('');
    setMessage('');
    const failed = [];
    for (const day of dates) {
      try {
        await api('team/attendance/' + day + '/holiday', 'PUT', { status: remove ? null : 'holiday' });
      } catch (failure) {
        failed.push(day);
        setError([400, 404].includes(failure.status) ? backendUpdateMessage : failure.message);
      }
    }
    if (dates.includes(date) && !failed.includes(date)) {
      setRecords((previous) => {
        const next = new Map(previous);
        if (remove) next.delete(null);
        else next.set(null, 'holiday');
        return next;
      });
    }
    const count = dates.length - failed.length;
    if (count) {
      refreshHolidays((value) => value + 1);
      setMessage(lang === 'gu'
        ? `${count} તારીખ માટે ફેક્ટરી રજા ${remove ? 'દૂર થઈ' : 'સેટ થઈ'}.`
        : (remove ? 'Factory holidays removed for ' : 'Factory holidays set for ') + count + (count === 1 ? ' date.' : ' dates.'));
    }
    if (!failed.length) setHolidayOpen(false);
    setSaving(false);
    return failed;
  }

  return <section className="card attendance-panel">
    <header className="attendance-heading">
      <div><h2>{tr('Daily attendance')}</h2><p>{fullDay.format(asDate(date))}{factoryHoliday && ' · ' + tr('Factory holiday')}</p></div>
      <div className="actions attendance-heading-actions">
      <div className="attendance-secondary-actions" role="group" aria-label={tr('Attendance tools')}>
      <button type="button" disabled={saving || !records} onClick={() => {
        setOpenMenu(null);
        setHolidayOpen(true);
      }}>{tr('Factory holidays')}</button>
      <IconActionButton action="history" label={tr('Attendance edit history')} disabled={saving} onClick={() => { setOpenMenu(null); setHistoryOpen(true); }} />
      <button type="button" disabled={!members.length || saving} onClick={() => { setOpenMenu(null); setTeamReportOpen(true); }}>{tr('Monthly report')}</button>
      </div>
      <button className="primary" type="button"
        disabled={saving || !records || counts.present === members.length}
        onClick={() => {
          setOpenMenu(null);
          setPrompt({ total: members.length, ids: members.filter(({ id }) => records.get(id) !== 'present').map(({ id }) => id), status: 'present' });
        }}>{tr('Mark All Present')}</button>
      </div>
    </header>
    <div className="attendance-layout">
      <div className="attendance-staff">
        <div className="attendance-toolbar">
          <div><h3>{tr('Team members')}</h3>{records && <p className="muted">{lang === 'gu' ? `${marked} / ${members.length} નોંધાયેલ` : `${marked} of ${members.length} marked`}</p>}</div>
          <input type="search" aria-label={tr('Search attendance members')} placeholder={tr('Search members')} value={query}
            onChange={(event) => { setQuery(event.target.value); setOpenMenu(null); }} />
        </div>
        {!records && (error
          ? <div className="attendance-feedback"><p className="error" role="alert">{translateMessage(error)}</p><button type="button" onClick={() => { setError(''); retry((value) => value + 1); }}>{tr('Retry')}</button></div>
          : <p role="status">{tr('Loading attendance…')}</p>)}
        {records && <>
          <ul className="attendance-summary" aria-label={tr('Attendance summary')}>
            {Object.entries(statuses).map(([status, { label }]) => <li key={status} data-status={status}><strong>{counts[status]}</strong> {tr(label)}</li>)}
            <li><strong>{members.length - marked}</strong> {tr('Not marked')}</li>
          </ul>
          {message && <p className="attendance-saved" role="status">{message}</p>}
          {error && <p className="error" role="alert">{translateMessage(error)}</p>}
          {reportError && <p className="error" role="alert">{translateMessage(reportError)}</p>}
          {visible.length ? <ul className="attendance-list">
            {visible.map((member) => {
              const { id, name, shift } = member;
              const savedStatus = records.get(id);
              const status = savedStatus ?? dayDefault;
              const worked = savedStatus === 'present' || savedStatus === 'half-day';
              const timing = worked ? timings.get(id) : null;
              return <li className="attendance-row" key={id}>
                <div className="attendance-member">
                  <span className="avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
                  <div><strong>{name}</strong><small>{translateShiftLabel(lang, shift)}</small>
                    {timing && <small>{timing.clockIn.slice(11)}–{timing.clockOut.slice(11)}
                      {timing.clockOut.slice(0, 10) !== date && (lang === 'gu' ? ' (બીજા દિવસે)' : ' (next day)')}
                      {' · '}{timing.lateMinutes} {lang === 'gu' ? 'મિનિટ મોડું' : 'min late'} · {timing.overtimeMinutes} {lang === 'gu' ? 'મિનિટ ઓવરટાઇમ' : 'min overtime'}</small>}
                  </div>
                </div>
                {!status || status === 'present' || status === 'absent' ? (
                  <div className="attendance-toggle" role="group" aria-label={tr('Attendance') + ' · ' + name}>
                    {['present', 'absent'].map((value) => <button key={value} type="button" data-status={value}
                      aria-pressed={status === value} disabled={saving} onClick={() => {
                        if (status === value) return;
                        setOpenMenu(null);
                        const change = { name, ids: [id], status: value };
                        if (timing && value === 'absent') setPrompt({ ...change, removesTiming: true });
                        else save(change);
                      }}>{tr(statuses[value].label)}</button>)}
                  </div>
                ) : <span className="attendance-status" data-status={status}>{tr(statuses[status].label)}</span>}
                <button className="attendance-report" type="button" disabled={reportMember !== null || saving}
                  title={reportMember === id ? (lang === 'gu' ? 'ડાઉનલોડ થઈ રહ્યું છે…' : 'Downloading…') : tr('Download')} aria-busy={reportMember === id}
                  aria-label={tr('Download') + ' · ' + name}
                  onClick={() => downloadReport({ id, name })}>
                  <DownloadIcon />
                </button>
                <div className="attendance-member-actions" onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setOpenMenu((current) => current === id ? null : current);
                }} onKeyDown={(event) => {
                  if (event.key === 'Escape') { setOpenMenu(null); event.currentTarget.firstElementChild.focus(); }
                }}>
                  <button type="button" className="attendance-more" aria-label={tr('Actions') + ' · ' + name}
                    aria-expanded={openMenu === id} disabled={saving} onClick={() => setOpenMenu(openMenu === id ? null : id)}>⋯</button>
                  {openMenu === id && <div ref={attendanceOptions} className="attendance-options">
                    {worked && (timing ?
                      <IconActionButton action="edit" label={tr('Record shift timing') + ' · ' + name}
                        onClick={() => { setOpenMenu(null); setTimingMember(member); }} /> :
                      <button type="button" onClick={() => { setOpenMenu(null); setTimingMember(member); }}>{tr('Record shift timing')}</button>)}
                    {[...Object.entries(statuses).filter(([value]) => value !== 'holiday'), ['', { code: '×', label: 'Clear' }]].map(([value, option]) =>
                      <button type="button" key={value} disabled={value === (savedStatus ?? '')} onClick={(event) => {
                        event.currentTarget.closest('.attendance-member-actions').firstElementChild.focus();
                        setOpenMenu(null);
                        setPrompt({ name, ids: [id], status: value });
                      }}><strong>{option.code}</strong> {tr(option.label)}</button>)}
                  </div>}
                </div>
              </li>;
            })}
          </ul> : <p className="muted">{tr(members.length ? 'No matching members' : 'No team members yet')}</p>}
        </>}
      </div>
      <AttendanceCalendar date={date} today={today} holidays={holidayDates} onChange={selectDate} disabled={saving}>
        <section className="upcoming-factory-holidays" aria-label={tr('Upcoming factory holidays')}>
          <h3>{tr('Upcoming factory holidays')}</h3>
          {!upcomingHolidays ? <p className="muted">{tr('Loading holidays…')}</p>
            : upcomingHolidays.error ? <p className="error">{tr('Could not load upcoming holidays.')} <button type="button"
              onClick={() => refreshHolidays((value) => value + 1)}>{tr('Retry')}</button></p>
            : upcomingHolidays.dates.length ? <ul>{upcomingHolidays.dates.map((day) => <li key={day}>
              <button type="button" disabled={saving} onClick={() => selectDate(day)}>
                <time dateTime={day}>{fullDay.format(asDate(day))}</time>
                {day === today && <small>{tr('Today')}</small>}
              </button>
            </li>)}</ul> : <p className="muted">{tr('No factory holidays from today onward.')}</p>}
        </section>
      </AttendanceCalendar>
    </div>
    {prompt && <AttendanceConfirmation prompt={prompt} date={date} saving={saving} onCancel={() => setPrompt(null)} onConfirm={() => save(prompt)} />}
    {timingMember && <AttendanceTiming member={timingMember} date={date} timing={timings.get(timingMember.id)} api={api}
      onClose={() => setTimingMember(null)} onSaved={(timing) => {
        setTimings((previous) => new Map(previous).set(timingMember.id, timing));
        setTimingMember(null);
      }} />}
    {holidayOpen && <HolidayCalendarDialog api={api} date={date} today={today} factoryHoliday={factoryHoliday}
      saving={saving} onCancel={() => setHolidayOpen(false)} onSave={saveHolidays} />}
    {teamReportOpen && <MonthlyTeamReport api={api} date={date} members={members} onClose={() => setTeamReportOpen(false)} />}
    {historyOpen && <AttendanceHistory api={api} date={date} onClose={() => setHistoryOpen(false)} />}
  </section>;
}

