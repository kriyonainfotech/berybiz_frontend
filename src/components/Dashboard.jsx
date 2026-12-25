import { useEffect, useState } from 'react';
import { formatMaterialDate } from './materialDate.js';
import { purchaseTotal } from './Materials.jsx';
import PageHeader from './PageHeader.jsx';
import DashboardAlerts, { useDashboardTasks } from './TaskToast.jsx';
import { useLanguage } from '../i18n/index.jsx';
import './Dashboard.css';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const reports = { purchases: 'materials/purchases', team: 'team', contacts: 'parties' };
const stockReports = { stock: 'materials' };
const liveReports = { production: 'production', ro: 'ro-filter', quality: 'ro-filter/alerts', machinery: 'machinery/alerts',
  sales: 'sales', finance: 'finance', outlets: 'outlets', cylinders: 'cylinders' };
const indiaDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' });
const dashboardDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const chartDay = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });
const chartDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const chartMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });

function lastSevenDays(today, sales, outletBills, finance, production) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.parse(today) - (6 - index) * 86400000);
    return { id: date.toISOString().slice(0, 10), day: chartDay.format(date), label: chartDate.format(date), sales: 0, collections: 0, expenses: 0, bottles: 0 };
  });
  const byDay = new Map(days.map((day) => [day.id, day]));
  for (const bill of [...(sales ?? []), ...(outletBills ?? [])]) {
    if (!bill.date) continue;
    const day = byDay.get(indiaDay.format(new Date(bill.date)));
    if (day) day.sales += bill.netTotal ?? bill.total;
  }
  for (const entry of finance ?? []) {
    const day = byDay.get(entry.day);
    if (day && entry.type === 'Collection') day.collections += entry.amount;
    if (day && entry.type === 'Expense') day.expenses += entry.amount;
  }
  for (const batch of production ?? []) {
    if (batch.status !== 'completed' || !batch.completedAt) continue;
    const day = byDay.get(indiaDay.format(new Date(batch.completedAt)));
    if (day) day.bottles += batch.actualBottles;
  }
  return days;
}

function SalesChart({ days, available, loading }) {
  const { tr } = useLanguage();
  const [selectedId, setSelectedId] = useState('');
  const selected = days.find((day) => day.id === selectedId) ?? days.at(-1);
  const maximum = Math.max(100, ...days.flatMap((day) => [day.sales, day.collections, day.expenses]));
  const step = 10 ** Math.floor(Math.log10(maximum / 2));
  const limit = Math.ceil(maximum / (2 * step)) * 2 * step;
  const hasActivity = days.some((day) => day.sales || day.collections || day.expenses);

  return <section className="dashboard-widget dashboard-sales-chart" aria-label={tr('Sales, collections and expenses over the last seven days')}>
    <div className="dashboard-widget-heading">
      <h3>{tr('Sales, collections & expenses')}</h3>
      <div className="dashboard-chart-legend"><span>{tr('Sales')}</span><span>{tr('Collections')}</span><span>{tr('Expenses')}</span></div>
    </div>
    {available ? <>
      <div className="dashboard-sales-plot">
        <div className="dashboard-chart-axis" aria-hidden="true">{[limit, limit / 2, 0].map((value) =>
          <span key={value}>{chartMoney.format(value / 100)}</span>)}</div>
        <div className="dashboard-chart-bars">
          {days.map((day) => <button type="button" key={day.id} aria-pressed={selected.id === day.id}
            aria-label={day.label + ': ' + tr('Sales') + ' ' + money.format(day.sales / 100) + ', ' + tr('Collections') + ' ' + money.format(day.collections / 100) +
              ', ' + tr('Expenses') + ' ' + money.format(day.expenses / 100)}
            onClick={() => setSelectedId(day.id)}>
            <div className="dashboard-bar-pair" aria-hidden="true">
              <span style={{ height: (day.sales ? day.sales / limit * 100 : 0) + '%' }} />
              <span style={{ height: (day.collections ? day.collections / limit * 100 : 0) + '%' }} />
              <span style={{ height: (day.expenses ? day.expenses / limit * 100 : 0) + '%' }} />
            </div>
            <span className="dashboard-bar-day">{day.day}</span>
          </button>)}
          {!hasActivity && <span className="dashboard-chart-empty">{tr('No activity in this period')}</span>}
        </div>
      </div>
      <dl className="dashboard-chart-detail" aria-live="polite">
        <div><dt>{tr('Selected day')}</dt><dd>{selected.label}</dd></div>
        <div><dt>{tr('Sales')}</dt><dd>{money.format(selected.sales / 100)}</dd></div>
        <div><dt>{tr('Collections')}</dt><dd>{money.format(selected.collections / 100)}</dd></div>
        <div><dt>{tr('Expenses')}</dt><dd>{money.format(selected.expenses / 100)}</dd></div>
      </dl>
    </> : <p className="muted">{tr(loading ? 'Loading sales and accounts...' : 'Sales and accounts data is unavailable.')}</p>}
  </section>;
}

function ProductionChart({ days, available, loading, onOpen }) {
  const { tr } = useLanguage();
  const total = days.reduce((sum, day) => sum + day.bottles, 0);
  const max = Math.max(1, ...days.map((day) => day.bottles));
  const points = days.map((day, index) => [index * 50 + 8, 96 - day.bottles / max * 80]);
  const line = points.map(([x, y]) => x + ',' + y).join(' ');

  return <section className="dashboard-widget dashboard-output-chart" aria-label={tr('Production output over the last seven days')}>
    <div className="dashboard-widget-heading">
      <h3>{tr('Production output')}</h3>
      <button type="button" onClick={onOpen}>{tr('View batches')}</button>
    </div>
    {available ? <>
      <p className="dashboard-output-total"><strong>{number.format(total)}</strong> {tr('bottles produced')}</p>
      <svg className="dashboard-output-plot" viewBox="0 0 316 104" role="img"
        aria-label={days.map((day) => day.label + ': ' + number.format(day.bottles) + ' ' + tr('bottles')).join(', ')}>
        <path className="dashboard-output-grid" d="M8 16h300M8 56h300M8 96h300" />
        <polygon className="dashboard-output-fill" points={'8,96 ' + line + ' 308,96'} />
        <polyline className="dashboard-output-line" points={line} />
        {points.map(([x, y], index) => <circle key={days[index].id} cx={x} cy={y} r="3">
          <title>{days[index].label}: {number.format(days[index].bottles)} {tr('bottles')}</title>
        </circle>)}
      </svg>
      <div className="dashboard-output-days" aria-hidden="true">{days.map((day) => <span key={day.id}>{day.day}</span>)}</div>
    </> : <p>{tr(loading ? 'Loading production output...' : 'Production output is unavailable.')}</p>}
  </section>;
}

function Metric({ label, value, accent, onClick }) {
  return <button type="button" className="dashboard-kpi" data-accent={accent || undefined} onClick={onClick}>
    <span>{label}</span><strong>{value ?? '—'}</strong><span className="dashboard-arrow" aria-hidden="true">↗</span>
  </button>;
}

function Panel({ title, action, onOpen, children }) {
  return <section className="dashboard-widget" aria-label={title}>
    <div className="dashboard-widget-heading"><h3>{title}</h3><button type="button" onClick={onOpen}>{action}</button></div>
    {children}
  </section>;
}

function useDashboardData(api, endpoints, revision, interval) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    let request = 0;
    const entries = Object.entries(endpoints);
    async function refresh() {
      const current = ++request;
      const responses = await Promise.allSettled(entries.map(([, path]) => api(path)));
      if (active && current === request) {
        setResult(Object.fromEntries(entries.map(([key], index) => [key, responses[index]])));
      }
    }
    refresh();
    const timer = interval && setInterval(refresh, interval);
    return () => { active = false; if (timer) clearInterval(timer); };
  }, [api, endpoints, revision, interval]);
  return result;
}

export default function Dashboard({ api, onNavigate }) {
  const { tr, lang } = useLanguage();
  const [revision, setRevision] = useState(0);
  const results = useDashboardData(api, reports, revision);
  const stockResults = useDashboardData(api, stockReports, revision, 30000);
  const live = useDashboardData(api, liveReports, revision, 30000);
  const stock = stockResults?.stock.value;
  const products = stock?.products;
  const tracked = products?.filter((product) => product.hasStockHistory ?? product.quantity > 0) ?? [];
  const outOfStock = tracked.filter((product) => product.outOfStock);
  const low = tracked.filter((product) => product.lowStock && !product.outOfStock);
  const stockAlerts = [...outOfStock, ...low];
  const expiring = products?.flatMap((product) => product.expiryLots.map((lot) => ({ product, lot })))
    .sort((a, b) => (a.lot.expiry ?? '').localeCompare(b.lot.expiry ?? '')) ?? [];
  const purchases = results?.purchases.value?.entries?.slice(0, 5);
  const team = results?.team.value;
  const contacts = results?.contacts.value;
  const production = live?.production.value;
  const ro = live?.ro.value;
  const qualityAlerts = live?.quality.value?.count ?? ro?.alerts?.length ?? 0;
  const machinery = live?.machinery.value;
  const now = new Date();
  const today = indiaDay.format(now);
  const sales = live?.sales.value;
  const outletBills = live?.outlets.value?.bills;
  const finance = live?.finance.value?.entries;
  const taskResult = useDashboardTasks(api, undefined, revision);
  const tasks = taskResult?.data?.tasks;
  const days = lastSevenDays(today, sales?.bills, outletBills, finance, production?.batches);
  const todayActivity = days.at(-1);
  const pendingTasks = tasks?.filter((task) => task.version && task.status !== 'Done' &&
    task.displayStatus !== 'Done' && task.dueDate <= today).length;
  const runningMachines = production?.batches.filter((batch) => batch.status === 'running').length;
  const submittedReadings = ro?.slots.filter((slot) => slot.status === 'reported').length;
  const failed = taskResult?.error || Object.values({ ...results, ...stockResults, ...live }).some((result) => result.status === 'rejected');
  const openStock = () => onNavigate('materials.stock', 'stock');
  const openPurchases = () => onNavigate('materials.stock', 'purchases');
  const openProduction = () => onNavigate('production.batches', 'batches');
  const openRo = () => onNavigate('quality.ro', 'reports');

  const records = [
    ['Products', products?.filter((product) => !product.archived).length, () => onNavigate('materials.stock', 'products')],
    ['Products with stock history', stock && tracked.length, openStock],
    ['Team members', team?.length, () => onNavigate('team', 'directory')],
    ['Parties & drivers', contacts && contacts.parties.length + contacts.drivers.length, () => onNavigate('parties.master')],
    ['Flavour recipes', production?.flavours.length, () => onNavigate('production.flavours')],
  ];
  const machineryAlerts = [
    machinery?.missed ? machinery.missed + (lang === 'gu'
      ? ' ચૂકી ગયેલ ઓઇલિંગ કાર્ય'
      : (machinery.missed === 1 ? ' missed oiling task' : ' missed oiling tasks')) : '',
    machinery?.expiries ? machinery.expiries + (lang === 'gu'
      ? ' વોરંટી/ગેરંટી ચેતવણી'
      : (machinery.expiries === 1 ? ' warranty or guarantee alert' : ' warranty or guarantee alerts')) : '',
  ].filter(Boolean);
  const serviceDueAlert = machinery?.serviceDue > 0
    ? (lang === 'gu'
      ? `${machinery.serviceDue} મશીન સર્વિસ બાકી છે (પૂર્ણ ચિહ્નિત નથી)`
      : `${machinery.serviceDue} machine ${machinery.serviceDue === 1 ? 'service due' : 'services due'} (not completed)`)
    : '';
  const cylinderList = live?.cylinders.value?.cylinders ?? [];
  const emptyCo2 = cylinderList.filter((item) => item.id?.startsWith('CO2-') && item.status === 'Empty').length;
  const emptyLpg = cylinderList.filter((item) => item.id?.startsWith('LPG-') && item.status === 'Empty').length;
  const cylinderAlerts = [
    emptyCo2 >= 4 ? (lang === 'gu' ? `${emptyCo2} CO₂ સિલિન્ડર ખાલી છે` : `${emptyCo2} CO₂ cylinders are empty`) : '',
    emptyLpg >= 2 ? (lang === 'gu' ? `${emptyLpg} LPG સિલિન્ડર ખાલી છે` : `${emptyLpg} LPG cylinders are empty`) : '',
  ].filter(Boolean);

  const alerts = [];
  if (serviceDueAlert) alerts.push({
    id: 'service', title: tr('Machinery'), message: serviceDueAlert, action: tr('Machinery Management'),
    open: () => onNavigate('machinery.management', 'Service'),
  });
  if (cylinderAlerts.length) alerts.push({
    id: 'cylinders', title: tr('CO₂ & LPG Cylinders'), message: cylinderAlerts.join(' · '),
    action: tr('View details'), open: () => onNavigate('cylinders.tracking'),
  });
  if (qualityAlerts > 0) alerts.push({
    id: 'quality', warning: true, title: tr('RO water checks'), action: tr('View RO reports'), open: openRo,
    message: lang === 'gu' ? `આજે ${qualityAlerts} નકારેલ RO રીડિંગ`
      : `${qualityAlerts} rejected RO ${qualityAlerts === 1 ? 'reading' : 'readings'} today`,
  });
  if (machineryAlerts.length) alerts.push({
    id: 'machinery', warning: true, title: tr('Machinery'), message: machineryAlerts.join(' · '),
    action: tr('Machinery Management'), open: () => onNavigate('machinery.management', 'Weekly Oiling'),
  });

  return <div className="factory-dashboard">
    <PageHeader title={tr('Dashboard')} description={<time dateTime={today}>{dashboardDate.format(now)}</time>}>
      <button className="primary" type="button" onClick={() => setRevision((value) => value + 1)}>{tr('Refresh dashboard')}</button>
    </PageHeader>
    <DashboardAlerts reminders={taskResult?.reminders} alerts={alerts} onOpen={(day) => onNavigate('tasks.management', day)} />
    {(!results || !stockResults || !live) && <p className="sr-only" role="status">{tr('Loading dashboard...')}</p>}
    {failed && <div className="heading card dashboard-feedback" role="alert">
      <span>{tr('Some dashboard data could not be loaded.')}</span>
      <button type="button" onClick={() => setRevision((value) => value + 1)}>{tr('Retry')}</button>
    </div>}
    <section className="dashboard-section" aria-label={tr("Today's activity")}>
      <div className="dashboard-section-heading"><h2>{tr('Today’s activity')}</h2></div>
      <div className="dashboard-kpis">
        <Metric label={tr('Sales')} accent value={sales && outletBills && money.format(todayActivity.sales / 100)}
          onClick={() => onNavigate('sales.billing')} />
        <Metric label={tr('Collections')} value={finance && money.format(todayActivity.collections / 100)} onClick={() => onNavigate('finance.accounts')} />
        <Metric label={tr('Expenses')} value={finance && money.format(todayActivity.expenses / 100)} onClick={() => onNavigate('finance.accounts')} />
        <Metric label={tr('Bottles produced')} value={production && number.format(todayActivity.bottles)} onClick={openProduction} />
      </div>
    </section>
    <section className="dashboard-section" aria-label={tr('Last seven days')}>
      <div className="dashboard-section-heading"><h2>{tr('Last 7 days')}</h2><span className="muted">{days[0].label} – {todayActivity.label}</span></div>
      <div className="dashboard-trends">
        <SalesChart days={days} available={Boolean(sales && outletBills && finance)} loading={!live} />
        <ProductionChart days={days} available={Boolean(production)} loading={!live} onOpen={openProduction} />
      </div>
    </section>
    <section className="dashboard-section" aria-label={tr('Factory operations')}>
      <div className="dashboard-section-heading">
        <h2>{tr('Factory operations')}</h2>
        <button type="button" className="dashboard-task-link" data-warning={pendingTasks > 0 || undefined}
          onClick={() => onNavigate('tasks.management')}>{pendingTasks ?? '—'} {lang === 'gu' ? 'બાકી કાર્યો' : `${pendingTasks === 1 ? 'task' : 'tasks'} due`} <span aria-hidden="true">↗</span></button>
      </div>
      <div className="dashboard-widgets">
        <Panel title={tr('Production')} action={tr('View batches')} onOpen={openProduction}>
          {production ? <>
            <div className="dashboard-widget-stat"><strong>{runningMachines}</strong> {lang === 'gu' ? `/ ${production.machines.length} મશીનો ચાલુ` : `of ${production.machines.length} machines running`}</div>
            <ul className="dashboard-list dashboard-live-list">
              {production.machines.map((machine) => {
                const batch = production.batches.find((item) => item.machine === machine && ['running', 'paused'].includes(item.status));
                return <li key={machine}><div><strong>{machine} {tr('machine')}</strong>
                  {batch && <small>{batch.flavourName} · {number.format(batch.litres)} L · {batch.startedBy}</small>}</div>
                  <span className={'pill production-status ' + (batch?.status ?? 'idle')}>
                    {tr(batch ? batch.status === 'running' ? 'Running' : 'Paused' : 'Available')}</span></li>;
              })}
            </ul>
            <p className="dashboard-footnote"><strong>{number.format((production.finished ?? []).reduce((sum, row) => sum + (row.bottles ?? 0), 0))}</strong> {tr('bottles in finished stock')}</p>
          </> : <p className="muted">{tr(live ? 'Production summary is unavailable.' : 'Loading production...')}</p>}
        </Panel>
        <Panel title={tr('RO water checks')} action={tr('View RO reports')} onOpen={openRo}>
          {ro ? <>
            <div className="dashboard-widget-stat">
              <span><strong>{submittedReadings}</strong> {lang === 'gu' ? `/ ${ro.slots.length} રીડિંગ્સ` : `of ${ro.slots.length} readings`}</span>
              <span className={'pill production-status ' + ro.plant.status}>
                {tr(({ idle: 'Plant available', running: 'Plant running', stopped: 'Plant stopped' })[ro.plant.status])}
              </span>
            </div>
            <ul className="dashboard-ro-slots">
              {ro.slots.map((slot) => <li key={slot.id} data-status={slot.status}><strong>{tr(slot.label)}</strong>
                <span className={'pill production-status ' + ({ reported: 'completed', missed: 'stopped', open: 'running' }[slot.status] ?? '')}>
                  {tr({ reported: 'Reported', missed: 'Missed', open: 'Open', upcoming: 'Upcoming' }[slot.status])}</span></li>)}
            </ul>
            <p className="dashboard-footnote">
              <button type="button" className="dashboard-inline-link" onClick={() => onNavigate('quality.ro', 'services')}>
                {tr('RO service')} ↗
              </button>
            </p>
          </> : <p className="muted">{tr(live ? 'RO summary is unavailable.' : 'Loading RO reports...')}</p>}
        </Panel>
      </div>
    </section>
    <section className="dashboard-section" aria-label={tr('Inventory')}>
      <div className="dashboard-section-heading"><h2>{tr('Inventory')}</h2></div>
      <div className="dashboard-widgets">
        <Panel title={tr('Recent purchases')} action={tr('View purchases')} onOpen={openPurchases}>
          {purchases && !purchases.length && <p className="muted">{tr('No purchases recorded yet.')}</p>}
          {Boolean(purchases?.length) && <ul className="dashboard-list dashboard-purchase-list">
            {purchases.map((purchase) => <li key={purchase.id}>
              <div><strong>{purchase.party.name}</strong>
                <small>{formatMaterialDate(purchase.date)} · {purchase.lines.length} {lang === 'gu' ? 'આઇટમ' : (purchase.lines.length === 1 ? 'item' : 'items')}</small>
                {purchase.lines[0] && <span className="dashboard-purchase-item">{purchase.lines[0].name}
                  {purchase.lines.length > 1 && ' +' + (purchase.lines.length - 1) + (lang === 'gu' ? ' વધુ' : ' more')}</span>}
              </div>
              <strong className="dashboard-purchase-total">{money.format(purchaseTotal(purchase))}</strong>
            </li>)}
          </ul>}
        </Panel>
        <Panel title={tr('Stock alerts')} action={tr('View stock')} onOpen={openStock}>
          {stock && <div className="dashboard-stock-counts">
            <span><strong>{outOfStock.length}</strong> {tr('out of stock')}</span>
            <span><strong>{low.length}</strong> {tr('below minimum')}</span>
            <span><strong>{expiring.length}</strong> {tr('expiry alerts')}</span>
          </div>}
          {stock && !stockAlerts.length && !expiring.length && <p className="dashboard-empty-state">{tr('No active stock alerts.')}</p>}
          {Boolean(stockAlerts.length || expiring.length) && <ul className="dashboard-list">
            {stockAlerts.slice(0, 5).map((product) => <li key={product.id}>
              <div><strong>{product.name}</strong><small>{number.format(product.quantity)} {product.unit} {lang === 'gu' ? 'સ્ટોકમાં · ન્યૂનતમ' : 'in stock · Minimum'} {number.format(product.minimum)}</small></div>
              <span className="pill material-low-summary">{tr(product.outOfStock ? 'Out of stock' : 'Low stock')}</span>
            </li>)}
            {expiring.slice(0, 5).map(({ product, lot }, index) => <li key={product.id + '-' + lot.id + '-' + index}>
              <div><strong>{product.name}</strong><small>{number.format(lot.remaining)} {product.unit} · {formatMaterialDate(lot.expiry)}</small></div>
              <span className={'pill ' + (lot.expired || lot.expiresToday ? 'material-low-summary' : 'material-expiry-summary')}>
                {tr(lot.expired ? 'Expired' : lot.expiresToday ? 'Expires today' : 'Expiring soon')}
              </span>
            </li>)}
          </ul>}
        </Panel>
      </div>
    </section>
    <section className="dashboard-section" aria-label={tr('Factory records')}>
      <div className="dashboard-section-heading"><h2>{tr('Factory records')}</h2></div>
      <div className="dashboard-records">
        {records.map(([label, value, open]) => <button type="button" key={label} onClick={open}>
          <strong>{value ?? '—'}</strong><span>{tr(label)}</span>
        </button>)}
      </div>
    </section>
  </div>;
}
