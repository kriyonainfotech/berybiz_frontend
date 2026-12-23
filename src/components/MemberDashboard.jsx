import { useEffect, useState } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import PageHeader from './PageHeader.jsx';
import { translateShiftLabel, useLanguage } from '../i18n/index.jsx';

const indiaMonth = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const statusNames = { present: 'Present', absent: 'Absent', 'half-day': 'Half day', leave: 'Leave', holiday: 'Holiday' };

export default function MemberDashboard({ api, user, onOpenTasks }) {
  const { tr, lang, translateMessage } = useLanguage();
  const [month, setMonth] = useState(indiaMonth);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [request, setRequest] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      api('team/me?' + new URLSearchParams({ month })),
      api('tasks?' + new URLSearchParams({ month })),
    ]).then(([workspace, { tasks }]) => {
      if (active) setResult({ workspace, tasks });
    }).catch((failure) => { if (active) setError(failure.rawMessage ?? failure.message); });
    return () => { active = false; };
  }, [api, month, request]);

  const workspace = result?.workspace;
  const payroll = workspace?.payroll;
  const dueTasks = result?.tasks.filter((task) =>
    task.dueDate <= workspace.today && task.dueDate.startsWith(month) && task.status !== 'Done') ?? [];

  return <div className="factory-operations">
    <PageHeader title={tr('My Dashboard')}><button type="button" onClick={onOpenTasks}>{tr('My Tasks')}</button></PageHeader>
    <div className="card factory-report-toolbar">
      <ExpiryCalendar label={tr('Month')} value={month} min="1000-01" max={indiaMonth()}
        todayValue={indiaMonth() + '-01'} monthOnly required onChange={(value) => {
          if (value === month) return;
          setResult(null);
          setError('');
          setMonth(value);
        }} />
      <p>{translateShiftLabel(lang, user.shift)}</p>
    </div>
    {error && <p className="error" role="alert">{translateMessage(error)} <button type="button" onClick={() => {
      setError('');
      setRequest((previous) => previous + 1);
    }}>{tr('Retry')}</button></p>}
    {!error && !result && <p role="status">{tr('Loading your dashboard…')}</p>}
    {workspace && <>
      <section className="dashboard-metrics" aria-label={tr('Monthly summary')}>
        <div className="dashboard-metric"><span>{tr('Present days')}</span><strong>{payroll.present}</strong></div>
        <div className="dashboard-metric"><span>{tr('Half days')}</span><strong>{payroll.halfDays}</strong></div>
        <div className="dashboard-metric"><span>{tr('Absent days')}</span><strong>{payroll.absent}</strong></div>
        <div className="dashboard-metric"><span>{tr('Tasks due')}</span><strong>{dueTasks.length}</strong></div>
        <div className="dashboard-metric"><span>{tr(payroll.paid ? 'Salary paid' : 'Estimated salary')}</span>
          <strong>{payroll.net == null ? tr('Salary not set') : currency.format(payroll.net / 100)}</strong></div>
      </section>
      <section className="card factory-report-table">
        <div className="outlet-toolbar"><h2>{tr('My Attendance')}</h2></div>
        {workspace.attendance.length ? <div className="material-table-wrap"><table className="material-table">
          <thead><tr>{['Date', 'Status', 'Clock in', 'Clock out', 'Late (min)', 'Overtime (min)'].map((label) => <th key={label}>{tr(label)}</th>)}</tr></thead>
          <tbody>{workspace.attendance.map(({ date, status, timing }) => <tr key={date}>
            <td>{date}</td><td>{tr(statusNames[status] ?? status)}</td><td>{timing?.clockIn?.replace('T', ' ')}</td>
            <td>{timing?.clockOut?.replace('T', ' ')}</td><td>{timing?.lateMinutes}</td><td>{timing?.overtimeMinutes}</td>
          </tr>)}</tbody>
        </table></div> : <p className="dialog-body">{tr('No attendance marked this month.')}</p>}
      </section>
    </>}
  </div>;
}
