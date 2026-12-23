import { useState } from 'react';
import Dropdown from './Dropdown.jsx';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { tableReportPdf } from './attendancePdf.js';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const headers = ['Product', 'Category', 'Unit', 'Opening', 'Received', 'Used', 'Closing', 'Status', 'Expiry', 'Value (₹)'];
const widths = [190, 111, 61, 96, 96, 96, 96, 87, 105, 132];
const currency = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const todayInIndia = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function RawStockReport({ api, products }) {
  const { tr, translateMessage } = useLanguage();
  const today = todayInIndia();
  const [filters, setFilters] = useState({ from: today.slice(0, 7) + '-01', to: today, category: '', product: '' });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const categories = [...new Set(products.map(({ category }) => category))].sort();

  function change(key, value) {
    setFilters((previous) => ({ ...previous, [key]: value, ...(key === 'category' && { product: '' }) }));
    setResult(null);
    setError('');
  }

  async function generate(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const rows = await api('materials/report?' + new URLSearchParams(filters));
      setResult(rows.map((row) => [row.name, row.category, row.unit, row.opening, row.received, row.used,
        row.balance, row.low ? 'Low stock' : 'OK', row.expiry ? formatMaterialDate(row.expiry) : '', row.value]));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  function exportPdf() {
    try {
      const rows = result.map((row) => [
        ...row.slice(0, 7),
        tr(row[7]),
        row[8],
        row.at(-1) == null ? '—' : currency.format(row.at(-1)),
      ]);
      const subtitle = formatMaterialDate(filters.from) + ' – ' + formatMaterialDate(filters.to);
      download(tableReportPdf(tr('Raw Stock Report'), subtitle, headers.map((header) => tr(header)), rows, widths), 'raw-stock-report.pdf');
    } catch (failure) {
      setError(failure.message);
    }
  }

  return <div className="dialog-body">
    <form onSubmit={generate} className="raw-stock-report-filters">
      <fieldset disabled={loading} className="fields">
        <ExpiryCalendar label={tr('From')} required disabled={loading} value={filters.from} min="1000-01-01" max={filters.to}
          todayValue={today} onChange={(value) => change('from', value)} />
        <ExpiryCalendar label={tr('To')} required disabled={loading} value={filters.to} min={filters.from} max={today}
          todayValue={today} onChange={(value) => change('to', value)} />
        <Dropdown label={tr('Category')} value={filters.category} disabled={loading} onChange={(value) => change('category', value)}
          options={[{ value: '', label: tr('All categories') }, ...categories.map((category) => ({ value: category, label: category }))]} />
        <Dropdown label={tr('Product')} value={filters.product} disabled={loading} onChange={(value) => change('product', value)}
          options={[{ value: '', label: tr('All products') }, ...products.filter(({ category }) => !filters.category || filters.category === category)
            .map(({ id, name }) => ({ value: id, label: name }))]} />
      </fieldset>
      <button type="submit" className="primary" disabled={loading}>{loading ? tr('Generating…') : tr('Generate report')}</button>
    </form>
    {error && <p role="alert" className="error">{translateMessage(error)}</p>}
    {result && (result.length ? <>
      <p className="muted">{tr('Closing stock uses the purchase rates of remaining batches. Expiry shows the earliest batch due by 30 days after the To date.')}</p>
      <div className="material-table-wrap">
        <table className="material-table"><thead><tr>{headers.map((header) => <th key={header} scope="col">{tr(header)}</th>)}</tr></thead>
          <tbody>{result.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>
            {column === headers.length - 1 && cell != null ? currency.format(cell) : column === 7 ? tr(cell) : cell || (cell === 0 ? 0 : '—')}
          </td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className="actions">
        <button type="button" onClick={exportPdf}>{tr('Download PDF')}</button>
      </div>
    </> : <p className="muted">{tr('No products match these filters.')}</p>)}
  </div>;
}
