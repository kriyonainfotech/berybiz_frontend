import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/index.jsx';

export default function Dropdown({ options, value, onChange, onClear, label, ariaLabel, placeholder = 'Select an option', disabled = false }) {
  const { tr } = useLanguage();
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const selected = options.findIndex((option) => option.value === value);
  const enabled = options.flatMap((option, index) => option.disabled ? [] : [index]);

  useLayoutEffect(() => {
    if (!open || disabled) return;
    const button = trigger.current;
    const list = menu.current;

    function position() {
      const rect = button.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      const opensUp = below < Math.min(list.scrollHeight, 220) && above > below;
      list.style.left = rect.left + 'px';
      list.style.width = rect.width + 'px';
      list.style.top = opensUp ? 'auto' : rect.bottom + 6 + 'px';
      list.style.bottom = opensUp ? window.innerHeight - rect.top + 6 + 'px' : 'auto';
      list.style.maxHeight = Math.min(280, Math.max(40, opensUp ? above : below)) + 'px';
    }

    function closeOutside(event) {
      if (!button.contains(event.target) && !list.contains(event.target)) setOpen(false);
    }

    list.showPopover();
    position();
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      if (list.matches(':popover-open')) list.hidePopover();
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [open, disabled]);

  useLayoutEffect(() => {
    if (open) menu.current.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function choose(index) {
    if (!enabled.includes(index)) return;
    onChange(options[index].value);
    setOpen(false);
  }

  function show(index = enabled.includes(selected) ? selected : enabled[0]) {
    setActive(index ?? -1);
    setOpen(true);
  }

  function handleKey(event) {
    const { key } = event;
    if (key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (key === 'Delete' && open && options[active]?.onRemove) {
      event.preventDefault();
      options[active].onRemove();
      setOpen(false);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show(enabled.includes(selected) ? selected : key === 'ArrowDown' ? enabled[0] : enabled.at(-1));
      else {
        const step = key === 'ArrowDown' ? 1 : -1;
        const next = Math.max(0, Math.min(enabled.length - 1, enabled.indexOf(active) + step));
        setActive(enabled[next] ?? -1);
      }
    } else if (open && (key === 'Home' || key === 'End')) {
      event.preventDefault();
      setActive((key === 'Home' ? enabled[0] : enabled.at(-1)) ?? -1);
    } else if (open && (key === 'Enter' || key === ' ')) {
      event.preventDefault();
      choose(active);
    }
  }

  return <div className="dropdown">
    {label && <span id={id + '-label'} className="dropdown-label">{label}</span>}
    <div className="dropdown-control">
    <button ref={trigger} type="button" role="combobox" className="dropdown-trigger"
      disabled={disabled} aria-expanded={open && !disabled} aria-controls={id + '-options'}
      aria-label={ariaLabel} aria-labelledby={ariaLabel ? undefined : label ? id + '-label ' + id + '-value' : id + '-value'}
      aria-activedescendant={open && !disabled && active >= 0 ? id + '-' + active : undefined}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={handleKey} onBlur={() => setOpen(false)}>
      <span id={id + '-value'}>{options[selected]?.label ?? tr(placeholder)}</span><span className="dropdown-chevron" aria-hidden="true" />
    </button>
    {onClear && value && <button type="button" className="dropdown-clear" disabled={disabled}
      aria-label={tr('Clear') + ' ' + (label ?? ariaLabel ?? '')} title={tr('Clear selection')}
      onClick={() => { setOpen(false); onClear(); trigger.current.focus(); }}>&times;</button>}
    </div>
    <ul ref={menu} popover="manual" role="listbox" id={id + '-options'} className="dropdown-menu"
      aria-labelledby={label ? id + '-label' : id + '-value'}>
      {options.map((option, index) => (
        <li key={option.value} id={id + '-' + index} role="option" aria-selected={index === selected}
          aria-disabled={option.disabled || undefined} data-active={index === active} data-value={option.value}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)}>
          {option.label}
          {option.onRemove && <span className="dropdown-option-remove" title={tr('Remove from dropdown (Delete)')} aria-hidden="true"
            onClick={(event) => { event.stopPropagation(); option.onRemove(); setOpen(false); }}>&times;</span>}
        </li>
      ))}
    </ul>
  </div>;
}
