import { Fragment } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import Dropdown from './Dropdown.jsx';
import MaterialActions from './MaterialActions.jsx';
import { formatMaterialDate as date } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (value) => currency.format(value);

export function Records({ headings, rows, message, expandedRow, tableClass = '' }) {
  if (!rows.length) return <p className="muted">{message}</p>;
  return <div className="material-table-wrap"><table className={`material-table mobile-record-table ${tableClass}`}>
    <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
    <tbody>{rows.map(([id, ...cells]) => <Fragment key={id}>
      <tr>{cells.map((cell, index) =>
        <td key={headings[index]} data-label={headings[index]} data-empty={cell == null ? true : undefined}
          className={index === 0 ? 'mobile-record-title' : undefined}>{cell ?? '—'}</td>
      )}</tr>
      {expandedRow?.id === id && <tr className="oiling-history-row">
        <td colSpan={headings.length}>{expandedRow.content}</td>
      </tr>}
    </Fragment>)}</tbody>
  </table></div>;
}

export function ServicePage({ services, today, options, activeIds, subjectName, selected, onSelect,
  serviceDateFilter, setServiceDateFilter, busy, showActions, onEdit, onDelete, onComplete, onReopen,
  subjectKey = 'machineId', subjectLabel = 'Machine', allLabel = 'All machines' }) {
  const { tr } = useLanguage();
  const filteredServices = services.filter((entry) =>
    (selected === 'all' || entry[subjectKey] === selected) &&
    (!serviceDateFilter || entry.serviceDate === serviceDateFilter || entry.nextServiceDate === serviceDateFilter));
  const totalServiceExpense = filteredServices.reduce((sum, entry) => sum + Math.round((entry.cost ?? 0) * 100), 0) / 100;
  const nextServiceTasks = filteredServices
    .filter((entry) => entry.nextServiceDate && activeIds.has(entry[subjectKey]))
    .sort((a, b) => Number(Boolean(a.nextServiceDone)) - Number(Boolean(b.nextServiceDone)) ||
      a.nextServiceDate.localeCompare(b.nextServiceDate));
  const nextServiceStatus = (entry) => {
    if (entry.nextServiceDone) return { key: 'done', label: tr('Done') };
    if (entry.nextServiceDate < today) return { key: 'overdue', label: tr('Overdue') };
    if (entry.nextServiceDate === today) return { key: 'due', label: tr('Due today') };
    return { key: 'upcoming', label: tr('Upcoming') };
  };
  const openServiceTasksCount = nextServiceTasks.filter((entry) => !entry.nextServiceDone).length;
  const overdueServiceCount = nextServiceTasks.filter((entry) => !entry.nextServiceDone && entry.nextServiceDate <= today).length;

  return <div className="machine-service-page">
    <div className="machine-service-kpis" aria-label={tr('Service summary')}>
      <div className="machine-service-kpi">
        <span>{tr('Total services')}</span>
        <strong>{filteredServices.length}</strong>
      </div>
      <div className="machine-service-kpi">
        <span>{tr('Total expense')}</span>
        <strong>{money(totalServiceExpense)}</strong>
      </div>
      <div className="machine-service-kpi" data-alert={overdueServiceCount > 0 || undefined}>
        <span>{tr('Next services due')}</span>
        <strong>{overdueServiceCount}</strong>
      </div>
    </div>
    <div className={nextServiceTasks.length ? 'machine-service-split has-aside' : 'machine-service-split'}>
      <div className="card machine-service-main">
        <div className="machine-service-main-head">
          <div className="machine-service-title">
            <h2>{tr('Service records')}</h2>
            <span className="machine-service-count">{filteredServices.length}</span>
          </div>
          <div className="oiling-toolbar service-toolbar">
            <Dropdown label={tr(subjectLabel)} value={selected}
              options={[{ value: 'all', label: tr(allLabel) }, ...options]} onChange={onSelect} />
            <ExpiryCalendar label={tr('Date')} value={serviceDateFilter} todayValue={today} onChange={setServiceDateFilter} />
            {(selected !== 'all' || serviceDateFilter) && <button type="button" className="oiling-clear-date"
              onClick={() => { onSelect('all'); setServiceDateFilter(''); }}>{tr('Clear filters')}</button>}
          </div>
        </div>
        <Records tableClass="machine-detail-table machine-services-table"
          headings={[tr(subjectLabel), tr('Service done'), tr('Expense'), tr('Next service'), ...(showActions ? [tr('Actions')] : [])]}
          rows={filteredServices.map((entry) => {
            const status = entry.nextServiceDate ? nextServiceStatus(entry) : null;
            return [entry._id,
              <div className="machine-service-machine-cell">
                <strong>{subjectName(entry[subjectKey])}</strong>
                <small className="flavour-row-meta">{date(entry.serviceDate)}</small>
              </div>,
              <div className="machine-service-desc-cell">
                <span>{entry.description || '—'}</span>
                {entry.vendor && <small className="machine-service-vendor">{entry.vendor}</small>}
              </div>,
              entry.cost > 0 ? <strong className="machine-service-cost">{money(entry.cost)}</strong> : <span className="muted">—</span>,
              entry.nextServiceDate ? <span className="machine-service-next-pill" data-status={status.key}>
                <strong>{date(entry.nextServiceDate)}</strong>
                <span>{status.label}</span>
              </span> : <span className="muted">—</span>,
              ...(showActions ? [<MaterialActions label={subjectName(entry[subjectKey]) + ' ' + tr('service')}
                onEdit={onEdit ? () => onEdit(entry) : undefined}
                onDelete={onDelete ? () => onDelete(entry) : undefined} />] : []),
            ];
          })}
          message={tr(services.length ? 'No service records match your filters.' : 'No service records added yet. Click + Add service to add one.')} />
      </div>
      {nextServiceTasks.length > 0 && <aside className="card machine-service-aside" aria-label={tr('Next service tasks')}>
        <div className="machine-service-aside-head">
          <div>
            <h2>{tr('Next service tasks')}</h2>
            <small className="flavour-row-meta">
              {openServiceTasksCount} {tr('pending')}{overdueServiceCount > 0 ? ` · ${overdueServiceCount} ${tr('due / overdue')}` : ''}
            </small>
          </div>
          <span className="machine-service-count" data-alert={overdueServiceCount > 0 || undefined}>{openServiceTasksCount}</span>
        </div>
        <ul className="machine-service-task-list">
          {nextServiceTasks.map((entry) => {
            const status = nextServiceStatus(entry);
            return <li key={entry._id} className="machine-service-task-card" data-status={status.key}>
              <label className="machine-service-task-check">
                <input type="checkbox" checked={Boolean(entry.nextServiceDone)} disabled={busy || !onComplete}
                  aria-label={tr('Mark next service done for {name}', { name: subjectName(entry[subjectKey]) })}
                  onChange={(event) => {
                    if (event.target.checked) onComplete(entry);
                    else onReopen(entry);
                  }} />
                <div className="machine-service-task-body">
                  <div className="machine-service-task-top">
                    <strong>{subjectName(entry[subjectKey])}</strong>
                    <span className="machine-service-status-tag" data-status={status.key}>{status.label}</span>
                  </div>
                  <small className="machine-service-task-date">{tr('Due {date}', { date: date(entry.nextServiceDate) })}</small>
                  <small className="flavour-row-meta">{entry.description}</small>
                  {entry.nextServiceDone && entry.nextServiceDoneBy &&
                    <small className="flavour-row-meta">{tr('Done by')} {entry.nextServiceDoneBy}</small>}
                </div>
              </label>
            </li>;
          })}
        </ul>
      </aside>}
    </div>
  </div>;
}

export function ServiceFields({ record, completes, selection, onSelect, options, subjectName, today,
  serviceDates, setServiceDates, busy, subjectKey = 'machineId', subjectLabel = 'Machine',
  placeholder = 'Select a machine', example = 'e.g. Belt replaced, bearing greased, motor check',
  minDate, maxDate, nextMinimum, requireDescription = true }) {
  const { tr } = useLanguage();
  return <div className="machinery-fields">
    {completes && <p className="machine-service-complete-note machinery-invoice">
      {tr('Completing due service for {name} ({date}). Save to record it and optionally set the next service date.', {
        name: subjectName(completes[subjectKey]),
        date: date(completes.nextServiceDate),
      })}
    </p>}
    <Dropdown label={tr(subjectLabel)} placeholder={tr(placeholder)} value={selection}
      options={options} disabled={busy || Boolean(completes || record.completedFromServiceId)}
      onChange={onSelect} />
    <ExpiryCalendar label={tr('Service date')} value={serviceDates.serviceDate} todayValue={today} required disabled={busy} max={maxDate} min={minDate}
      onChange={(value) => setServiceDates((current) => ({ ...current, serviceDate: value }))} />
    <label className="machinery-invoice">{tr('What service was done')}
      <textarea name="description" rows={3} required={requireDescription} maxLength={1000} defaultValue={record.description ?? ''}
        placeholder={example ? tr(example) : undefined} />
    </label>
    <label>{tr('Expense (₹)')}
      <input type="number" name="cost" min="0" max="1000000000" step="0.01" placeholder="0" defaultValue={record.cost || ''} />
    </label>
    <label>{tr('Vendor / technician')}
      <input name="vendor" maxLength={200} defaultValue={record.vendor ?? ''} />
    </label>
    <div className="machinery-invoice">
      <ExpiryCalendar label={tr('Next service date')} value={serviceDates.nextServiceDate} todayValue={today}
        min={nextMinimum || serviceDates.serviceDate || undefined} disabled={busy}
        onChange={(value) => setServiceDates((current) => ({ ...current, nextServiceDate: value }))} />
      {serviceDates.nextServiceDate && <button type="button" className="oiling-clear-date machine-clear-next-date"
        onClick={() => setServiceDates((current) => ({ ...current, nextServiceDate: '' }))}>{tr('Clear next service date')}</button>}
    </div>
  </div>;
}
