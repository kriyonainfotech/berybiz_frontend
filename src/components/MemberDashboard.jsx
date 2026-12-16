import { useEffect, useState } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import PageHeader from './PageHeader.jsx';

const indiaMonth = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const statusNames = { present: 'Present', absent: 'Absent', 'half-day': 'Half day', leave: 'Leave', holiday: 'Holiday' };

export default function MemberDashboard({ api, user, onOpenTasks }) {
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
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api, month, request]);

  const workspace = result?.workspace;
  const payroll = workspace?.payroll;
  const dueTasks = result?.tasks.filter((task) =>
    task.dueDate <= workspace.today && task.dueDate.startsWith(month) && task.status !== 'Done') ?? [];

  return <div className="factory-operations">
    <PageHeader title="My Dashboard"><button type="button" onClick={onOpenTasks}>My Tasks</button></PageHeader>
    <div className="card factory-report-toolbar">
      <ExpiryCalendar label="Month" value={month} min="1000-01" max={indiaMonth()}
        todayValue={indiaMonth() + '-01'} monthOnly required onChange={(value) => {
          if (value === month) return;
          setResult(null);
          setError('');
          setMonth(value);
        }} />
      <p>{user.shift}</p>
    </div>
    {error && <p className="error" role="alert">{error} <button type="button" onClick={() => {
      setError('');
      setRequest((previous) => previous + 1);
    }}>Retry</button></p>}
    {!error && !result && <p role="status">Loading your dashboard…</p>}
    {workspace && <>
      <section className="dashboard-metrics" aria-label="Monthly summary">
        <div className="dashboard-metric"><span>Present days</span><strong>{payroll.present}</strong></div>
        <div className="dashboard-metric"><span>Half days</span><strong>{payroll.halfDays}</strong></div>
        <div className="dashboard-metric"><span>Absent days</span><strong>{payroll.absent}</strong></div>
        <div className="dashboard-metric"><span>Tasks due</span><strong>{dueTasks.length}</strong></div>
        <div className="dashboard-metric"><span>{payroll.paid ? 'Salary paid' : 'Estimated salary'}</span>
          <strong>{payroll.net == null ? 'Salary not set' : currency.format(payroll.net / 100)}</strong></div>
      </section>
      <section className="card factory-report-table">
        <div className="outlet-toolbar"><h2>My Attendance</h2></div>
        {workspace.attendance.length ? <div className="material-table-wrap"><table className="material-table">
          <thead><tr>{['Date', 'Status', 'Clock in', 'Clock out', 'Late (min)', 'Overtime (min)'].map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{workspace.attendance.map(({ date, status, timing }) => <tr key={date}>
            <td>{date}</td><td>{statusNames[status] ?? status}</td><td>{timing?.clockIn?.replace('T', ' ')}</td>
            <td>{timing?.clockOut?.replace('T', ' ')}</td><td>{timing?.lateMinutes}</td><td>{timing?.overtimeMinutes}</td>
          </tr>)}</tbody>
        </table></div> : <p className="dialog-body">No attendance marked this month.</p>}
      </section>
    </>}
  </div>;
}
