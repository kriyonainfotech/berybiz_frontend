import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/index.jsx';

const hour = 3_600_000;

function taskReminders({ tasks, now }) {
  let next = Infinity;
  const due = [];
  for (const task of tasks) {
    if (task.status === 'Done' || task.displayStatus === 'Done' || task.reminderAt == null) continue;
    if (task.reminderAt > now) {
      next = Math.min(next, task.reminderAt);
      continue;
    }
    let at = task.reminderAt;
    if (task.dueTime) {
      at += Math.floor((now - at) / hour) * hour;
      next = Math.min(next, at + hour);
    }
    due.push({ task, at });
  }
  due.sort((a, b) => b.at - a.at);
  return { due, next };
}

export function useDashboardTasks(api, month, revision) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    let timer;
    let request = 0;
    async function refresh() {
      clearTimeout(timer);
      const current = ++request;
      let delay = 30000;
      try {
        const data = await api(month ? 'tasks?' + new URLSearchParams({ month }) : 'tasks');
        if (!active || current !== request) return;
        const reminders = taskReminders(data);
        setResult({ data, reminders });
        delay = Math.min(delay, reminders.next - data.now);
      } catch (error) {
        if (!active || current !== request) return;
        setResult((previous) => ({ error, reminders: previous?.reminders }));
      }
      timer = setTimeout(refresh, delay);
    }
    function refreshOnReturn() {
      if (!document.hidden) refresh();
    }
    refresh();
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [api, month, revision]);
  return result;
}

export default function DashboardAlerts({ reminders, onOpen, alerts = [] }) {
  const { tr } = useLanguage();
  const [dismissed, setDismissed] = useState({});
  const tasks = (reminders?.due ?? []).map(({ task, at }) => ({
    id: task.id,
    version: at,
    title: tr('Task not completed'),
    message: tr(task.title) + ' · ' + task.assignee,
    action: [tr('Due date') + ' ' + task.dueDate, task.dueTime && task.dueTime + ' IST', tr('See Tasks')]
      .filter(Boolean).join(' · '),
    open: () => onOpen(task.dueDate),
  }));
  const visible = [...tasks, ...alerts].filter((alert) => dismissed[alert.id] !== (alert.version ?? alert.message));

  if (!visible.length) return null;
  return <section className="dashboard-alerts" aria-label={tr('Alerts')} aria-live="polite">
    {visible.map((alert) => <div key={alert.id} className="task-toast" data-warning={alert.warning}>
      <button type="button" onClick={alert.open}>
        <strong>{alert.title}</strong>
        <span>{alert.message}</span>
        <small>{alert.action} ↗</small>
      </button>
      <button type="button" aria-label={tr('Close') + ' ' + alert.message}
        onClick={() => setDismissed((previous) => ({ ...previous, [alert.id]: alert.version ?? alert.message }))}>×</button>
    </div>)}
  </section>;
}
