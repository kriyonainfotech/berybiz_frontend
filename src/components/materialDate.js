const formatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: '2-digit',
});

export function formatMaterialDate(value) {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value + 'T00:00:00') : value;
  return formatter.format(typeof date === 'string' ? new Date(date) : date);
}
