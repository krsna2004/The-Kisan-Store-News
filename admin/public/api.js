// The panel's only way out: this site's own /api. No keys, no other addresses.
export class ApiError extends Error { constructor(message, code, status) { super(message); this.code = code; this.status = status; } }
export async function request(method, path, body, raw) {
  let r;
  try {
    r = await fetch('/api' + path, { method, credentials: 'same-origin', headers: { ...(method === 'GET' ? {} : { 'x-newsroom': '1' }), ...(raw || method === 'GET' ? {} : { 'content-type': 'application/json' }) }, body: raw || (method === 'GET' ? undefined : JSON.stringify(body || {})) });
  } catch { throw new ApiError('No connection. Your text is still here. Try again', 'offline', 0); }
  let d = null; try { d = await r.json(); } catch { /* empty */ }
  if (!r.ok) throw new ApiError(d?.error || 'Something went wrong. Try again', d?.code, r.status);
  return d;
}
export const pictureUrl = (id, size = 800) => `/api/media/${id}/${size}.jpg`;
