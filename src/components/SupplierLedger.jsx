import { useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import { formatMaterialDate } from './materialDate.js';
import { useLanguage } from '../i18n/index.jsx';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export default function SupplierLedger({ api }) {
  const { tr, translateMessage } = useLanguage();
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [supplier, setSupplier] = useState('');

  useEffect(() => {
    let active = true;
    api('materials/supplier-ledger')
      .then((rows) => { if (active) setEntries(rows); })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [api]);

  const suppliers = new Map();
  for (const entry of entries ?? []) {
    const number = entry.number.slice(-10);
    if (!suppliers.has(number)) suppliers.set(number, entry.supplier);
  }
  const options = [...suppliers].map(([value, name]) => ({ value, label: name + ' · ' + value }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const rows = entries?.filter((entry) => !supplier || entry.number.slice(-10) === supplier);
  const total = rows?.reduce((sum, entry) => sum + entry.total, 0) ?? 0;
  const credit = rows?.reduce((sum, entry) => sum + (entry.paymentMode === 'Credit' ? entry.total : 0), 0) ?? 0;

  return <div className="dialog-body">
    {error ? <p className="error" role="alert">{translateMessage(error)}</p> : !rows ? <p role="status">{tr('Loading supplier purchases…')}</p>
      : !rows.length ? <p className="muted">{tr('No supplier purchases recorded.')}</p> : <>
        <Dropdown label={tr('Supplier')} options={[{ value: '', label: tr('All suppliers') }, ...options]} value={supplier} onChange={setSupplier} />
        <div className="stats material-stats">
          <article><span>{tr('Purchase total')}</span><strong>{money.format(total)}</strong></article>
          <article><span>{tr('Invoiced on credit')}</span><strong>{money.format(credit)}</strong></article>
        </div>
        <div className="material-table-wrap">
          <table className="material-table">
            <thead><tr><th>{tr('Date')}</th><th>{tr('Supplier')}</th><th>{tr('Payment mode')}</th><th>{tr('Amount')}</th></tr></thead>
            <tbody>{rows.map((entry) => <tr key={entry.id}>
              <td>{formatMaterialDate(entry.date)}</td><td>{entry.supplier}</td>
              <td>{tr(entry.paymentMode)}</td><td>{money.format(entry.total)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
  </div>;
}
