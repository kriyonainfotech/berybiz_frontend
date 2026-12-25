import { useEffect, useState } from 'react';
import ExpiryCalendar from './ExpiryCalendar.jsx';
import { useLanguage } from '../i18n/index.jsx';

const indiaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (paise) => paise === null ? '—' : currency.format(paise / 100);

function businessDate(record) {
  const value = record.day ?? record.date;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : indiaDay.format(new Date(value));
}

export function calculateProfitLoss({ bills, returns, flavours, entries }, { from, to }) {
  const inPeriod = (date) => (!from || date >= from) && (!to || date <= to);
  const costs = new Map(flavours.map((flavour) => [flavour.id, flavour.usedCost]));
  const missing = new Set();
  let sales = 0;
  let returned = 0;
  let productCost = 0;
  let otherIncome = 0;
  let expenses = 0;
  const categories = new Map();

  function addCost(line, direction) {
    const cost = costs.get(line.flavourId);
    if (!Number.isFinite(cost)) {
      missing.add(line.name ?? line.flavourId);
      return;
    }
    productCost += direction * line.bottles * cost;
  }

  for (const bill of bills) {
    if (!inPeriod(businessDate(bill))) continue;
    for (const line of bill.lines) {
      sales += line.taxable;
      addCost(line, 1);
    }
  }
  for (const item of returns) {
    if (!inPeriod(businessDate(item))) continue;
    for (const line of item.lines) {
      returned += line.taxable;
      if (line.destination === 'Stock') addCost(line, -1);
    }
  }
  for (const entry of entries) {
    if (!inPeriod(entry.day)) continue;
    if (entry.type === 'Income') otherIncome += entry.amount;
    if (entry.type === 'Expense') {
      expenses += entry.amount;
      const category = entry.category || 'Other';
      categories.set(category, (categories.get(category) ?? 0) + entry.amount);
    }
  }

  const netSales = sales - returned;
  const income = netSales + otherIncome;
  const totalCost = productCost + expenses;
  return {
    sales, returned, netSales, otherIncome, income, expenses, categories, missing: [...missing],
    productCost: missing.size ? null : productCost,
    totalCost: missing.size ? null : totalCost,
    result: missing.size ? null : income - totalCost,
  };
}

function Breakdown({ title, rows, total }) {
  const { tr } = useLanguage();
  return <section className="finance-breakdown">
    <h3>{tr(title)}</h3>
    <dl>{rows.map(([label, amount]) => <div key={label}>
      <dt>{tr(label)}</dt><dd>{money(amount)}</dd>
    </div>)}
    <div className="finance-breakdown-total"><dt>{tr(total[0])}</dt><dd>{money(total[1])}</dd></div>
    </dl>
  </section>;
}

export default function ProfitLoss({ api, entries, today }) {
  const { tr, translateMessage } = useLanguage();
  const [period, setPeriod] = useState({ from: today.slice(0, 7) + '-01', to: today });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    Promise.all([api('sales'), api('sales-returns'), api('outlets'), api('costing')])
      .then(([sales, returns, outlets, costing]) => {
        if (active) setData({
          bills: [...sales.bills, ...outlets.bills],
          returns: [...returns.returns, ...outlets.returns],
          flavours: costing.flavours,
        });
      })
      .catch((failure) => { if (active) setError(failure); });
    return () => { active = false; };
  }, [api, revision]);

  const summary = data && calculateProfitLoss({ ...data, entries }, period);
  return <section className="card production-directory finance-directory" aria-label={tr('Profit & Loss')}>
    <div className="finance-toolbar">
      <h2>{tr('Profit & Loss')}</h2>
      <ExpiryCalendar label={tr('From')} value={period.from} max={period.to || today} todayValue={today}
        onChange={(from) => setPeriod({ ...period, from })} />
      <ExpiryCalendar label={tr('To')} value={period.to} min={period.from} max={today} todayValue={today}
        onChange={(to) => setPeriod({ ...period, to })} />
      <button type="button" onClick={() => setPeriod({ from: '', to: '' })}>{tr('All dates')}</button>
    </div>
    {error ? <p className="error sales-empty" role="alert">
      {error.status === 403 ? tr('Profit & Loss requires access to sales, returns, outlets and costing.') : translateMessage(error.message)}
      <button type="button" onClick={() => setRevision((value) => value + 1)}>{tr('Retry')}</button>
    </p> : !summary ? <p className="muted sales-empty" role="status">{tr('Loading Profit & Loss…')}</p> : <>
      <dl className="finance-totals finance-profit-totals">
        <div><dt>{tr('Total income')}</dt><dd>{money(summary.income)}</dd></div>
        <div><dt>{tr('Total costs & expenses')}</dt><dd>{money(summary.totalCost)}</dd></div>
        <div data-result={summary.result === null ? 'unknown' : summary.result < 0 ? 'loss' : 'profit'}>
          <dt>{tr(summary.result === null ? 'Profit & Loss' : summary.result < 0 ? 'Estimated net loss' : 'Estimated net profit')}</dt>
          <dd>{money(summary.result === null ? null : Math.abs(summary.result))}</dd>
        </div>
      </dl>
      {summary.missing.length > 0 && <p className="error sales-empty" role="alert">
        {tr('Product cost missing for')} {summary.missing.join(', ')}
      </p>}
      <div className="finance-breakdowns">
        <Breakdown title="Income" rows={[
          ['Sales excluding GST', summary.sales], ['Sales returns', summary.returned ? -summary.returned : 0],
          ['Net sales', summary.netSales], ['Other income', summary.otherIncome],
        ]} total={['Total income', summary.income]} />
        <Breakdown title="Costs & expenses" rows={[
          ['Cost of goods sold', summary.productCost], ...summary.categories,
          ['Total expenses', summary.expenses],
        ]} total={['Total costs & expenses', summary.totalCost]} />
      </div>
      <p className="muted finance-profit-note">{tr('Includes factory and outlet sales, including credit bills. Product costs use current Costing rates. Collections and supplier payments are excluded.')}</p>
    </>}
  </section>;
}
