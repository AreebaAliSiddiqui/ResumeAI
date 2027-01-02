/**
 * Where the browser finds the API. The container image is the same for every environment, so without
 * a setting it uses its own address, where Caddy sends /v1 to the API.
 */
export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8000')
).replace(/\/$/, '');
