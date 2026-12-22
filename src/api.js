// The Vercel rewrite keeps API calls and their session cookie on the frontend origin.
const apiBase = import.meta.env.MODE === 'vercel'
  ? ''
  : (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return apiBase ? `${apiBase}${normalized}` : normalized;
}
