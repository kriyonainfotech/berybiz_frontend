const formatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Asia/Kolkata',
});

export function formatMaterialDate(value) {
  if (value === null || value === undefined || value === '') return '—';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T00:00:00+05:30') : new Date(value);
  return Number.isFinite(date.getTime()) ? formatter.format(date) : '—';
}
