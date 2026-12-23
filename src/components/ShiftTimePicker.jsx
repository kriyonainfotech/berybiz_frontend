import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/index.jsx';

const pad = (number) => String(number).padStart(2, '0');
const hours = Array.from({ length: 12 }, (_, index) => pad(index + 1));
const minutes = Array.from({ length: 60 }, (_, index) => pad(index));
const periods = ['AM', 'PM'];

function TimeWheel({ label, options, value, onChange }) {
  const wheel = useRef(null);
  const selected = options.indexOf(value);

  useLayoutEffect(() => {
    const list = wheel.current;
    const frame = requestAnimationFrame(() => {
      list.scrollTop = selected * list.firstElementChild.offsetHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  function selectCentered() {
    const list = wheel.current;
    const index = Math.round(list.scrollTop / list.firstElementChild.offsetHeight);
    if (options[index] !== undefined) onChange(options[index]);
  }

  return <div ref={wheel} className="shift-time-wheel" role="group" aria-label={label} onScrollEnd={selectCentered}>
    {options.map((option) => <button type="button" key={option} aria-pressed={option === value}
      onClick={() => onChange(option)}>{option}</button>)}
  </div>;
}

export default function ShiftTimePicker({ label, value, onChange, disabled = false }) {
  const { tr } = useLanguage();
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const [hour24, minute] = (value || '00:00').split(':');
  const hour = pad(Number(hour24) % 12 || 12);
  const period = Number(hour24) < 12 ? 'AM' : 'PM';

  useLayoutEffect(() => {
    if (!open || disabled) return;
    const popup = panel.current;
    const button = trigger.current;

    function position() {
      const rect = button.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const opensAbove = below < popup.scrollHeight + 8 && rect.top > below;
      popup.style.left = rect.left + 'px';
      popup.style.width = rect.width + 'px';
      popup.style.maxHeight = Math.max(0, (opensAbove ? rect.top : below) - 12) + 'px';
      popup.style.top = opensAbove ? 'auto' : rect.bottom + 6 + 'px';
      popup.style.bottom = opensAbove ? window.innerHeight - rect.top + 6 + 'px' : 'auto';
    }

    function closeOutside(event) {
      if (!button.contains(event.target) && !popup.contains(event.target)) setOpen(false);
    }

    popup.showPopover();
    position();
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      if (popup.matches(':popover-open')) popup.hidePopover();
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, disabled]);

  function select(nextHour, nextMinute, nextPeriod) {
    const next = pad(Number(nextHour) % 12 + (nextPeriod === 'PM' ? 12 : 0)) + ':' + nextMinute;
    if (next !== value) onChange(next);
  }

  function close() {
    setOpen(false);
    trigger.current.focus();
  }

  return <div className="dropdown shift-wheel-picker" onKeyDown={(event) => {
    if (open && event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }}>
    <span id={id} className="dropdown-label">{label}</span>
    <button ref={trigger} type="button" className="dropdown-trigger" disabled={disabled} aria-expanded={open && !disabled}
      aria-controls={id + '-picker'} aria-labelledby={id + ' ' + id + '-value'} onClick={() => setOpen(!open)}>
      <span id={id + '-value'}>{hour}:{minute} {tr(period)}</span><span className="dropdown-chevron" aria-hidden="true" />
    </button>
    <div ref={panel} id={id + '-picker'} className="shift-wheel-panel" popover="manual">
      {open && <>
        <div className="shift-wheel-columns">
          <TimeWheel label={tr('Hour')} options={hours} value={hour} onChange={(next) => select(next, minute, period)} />
          <TimeWheel label={tr('Minute')} options={minutes} value={minute} onChange={(next) => select(hour, next, period)} />
          <TimeWheel label={tr('AM or PM')} options={periods} value={period} onChange={(next) => select(hour, minute, next)} />
        </div>
        <button type="button" className="shift-wheel-done" onClick={close}>{tr('Done')}</button>
      </>}
    </div>
  </div>;
}
