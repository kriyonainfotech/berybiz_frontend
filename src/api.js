const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

/** Resolve a backend API path against VITE_API_URL when configured. */
export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return apiBase ? `${apiBase}${normalized}` : normalized;
}
