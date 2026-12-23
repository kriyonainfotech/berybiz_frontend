import { useEffect, useId, useRef, useState } from 'react';

import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
}

export default function ExpiryCalendar({ value, onChange, disabled, label = 'Expiry date', min, max, required = false, todayValue, monthOnly = false }) {
  const { tr } = useLanguage();
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const today = todayValue ? new Date(todayValue + 'T00:00:00') : new Date();
  const selected = value ? new Date(value + (monthOnly ? '-01' : '') + 'T00:00:00') : null;
  const [month, setMonth] = useState(() => selected ?? today);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  const allowed = (key) => (!min || key >= min) && (!max || key <= max);
  const periodKey = (date) => monthOnly ? dateKey(date).slice(0, 7) : dateKey(date);
  const previousEnd = monthOnly ? new Date(year - 1, 11, 1) : new Date(year, monthIndex, 0);
  const nextStart = monthOnly ? new Date(year + 1, 0, 1) : new Date(year, monthIndex + 1, 1);

  function position() {
    if (!panel.current.matches(':popover-open')) return;
    const rect = trigger.current.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = panel.current;
    const padding = 8;
    const below = window.innerHeight - rect.bottom;
    const top = below >= offsetHeight + padding || below >= rect.top
      ? rect.bottom + padding : rect.top - offsetHeight - padding;
    panel.current.style.left = Math.max(padding, Math.min(rect.right - offsetWidth, window.innerWidth - offsetWidth - padding)) + 'px';
    panel.current.style.top = Math.max(padding, Math.min(top, window.innerHeight - offsetHeight - padding)) + 'px';
  }

  useEffect(() => {
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, []);

  function pick(next) {
    onChange(next);
    panel.current.hidePopover();
    trigger.current.focus();
  }

  return <div className="expiry-calendar">
    <span id={id + '-label'}>{label}</span>
    <button type="button" ref={trigger} className="expiry-calendar-trigger" disabled={disabled}
      popoverTarget={id} aria-labelledby={id + '-label ' + id + '-value'}
      onClick={() => { if (!panel.current.matches(':popover-open')) setMonth(selected ?? today); }}>
      <span id={id + '-value'}>{selected ? (monthOnly ? monthLabel.format(selected) : formatMaterialDate(selected)) :
        tr(monthOnly ? 'Select month' : 'Select date')}</span>
      <span className="expiry-calendar-icon" aria-hidden="true" />
    </button>
    <div ref={panel} id={id} popover="auto" className="expiry-calendar-panel" role="group" aria-label={label + ' calendar'} onToggle={position}>
      <div className="expiry-calendar-header">
        <button type="button" aria-label={tr(monthOnly ? 'Previous year' : 'Previous month')} disabled={Boolean(min && periodKey(previousEnd) < min)}
          onClick={() => setMonth(new Date(year - (monthOnly ? 1 : 0), monthOnly ? 0 : monthIndex - 1, 1))}>&lsaquo;</button>
        <strong aria-live="polite">{monthOnly ? year : monthLabel.format(month)}</strong>
        <button type="button" aria-label={tr(monthOnly ? 'Next year' : 'Next month')} disabled={Boolean(max && periodKey(nextStart) > max)}
          onClick={() => setMonth(nextStart)}>&rsaquo;</button>
      </div>
      {monthOnly ? <div className="expiry-calendar-days expiry-calendar-months">
        {Array.from({ length: 12 }, (_, index) => {
          const date = new Date(year, index, 1);
          const key = periodKey(date);
          return <button type="button" key={key} aria-label={monthLabel.format(date)} aria-pressed={key === value} disabled={!allowed(key)}
            aria-current={key === periodKey(today) ? 'date' : undefined} onClick={() => pick(key)}>{shortMonth.format(date)}</button>;
        })}
      </div> : <div className="expiry-calendar-days">
        {weekdays.map((day) => <span key={day} aria-hidden="true">{tr(day)}</span>)}
        {Array.from({ length: offset }, (_, index) => <span key={'blank-' + index} />)}
        {Array.from({ length: totalDays }, (_, index) => {
          const date = new Date(year, monthIndex, index + 1);
          const key = dateKey(date);
          return <button type="button" key={key} aria-label={formatMaterialDate(date)} aria-pressed={key === value} disabled={!allowed(key)}
            aria-current={key === dateKey(today) ? 'date' : undefined} onClick={() => pick(key)}>{index + 1}</button>;
        })}
        {Array.from({ length: 42 - offset - totalDays }, (_, index) => <span key={'end-' + index} />)}
      </div>}
      <div className="expiry-calendar-actions">
        {!required && <button type="button" onClick={() => pick('')} disabled={!value}>{tr('Clear')}</button>}
        <button type="button" disabled={!allowed(periodKey(today))} onClick={() => pick(periodKey(today))}>{tr(monthOnly ? 'This month' : 'Today')}</button>
      </div>
    </div>
  </div>;
}
