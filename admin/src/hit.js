// What the public site may tell the counter, and nothing more. Anyone can call it, so every field has a fixed list of values.
const E = ['visit', 'open', 'read'], ARM = ['on', 'hold', 'off'], BACK = ['new', 'day', 'week', 'later'];
export function parseHit(text) {
  if (typeof text !== 'string' || text.length > 100) return null;
  let h; try { h = JSON.parse(text); } catch { return null; }
  if (!h || typeof h !== 'object' || Array.isArray(h) || !E.includes(h.e) || !ARM.includes(h.a)) return null;
  const extra = h.e === 'visit' ? ['b'] : h.e === 'open' ? ['f'] : [];
  if (Object.keys(h).some((k) => !['e', 'a', ...extra].includes(k))) return null;
  if (h.e === 'visit' && !BACK.includes(h.b)) return null;
  if (h.e === 'open' && h.f !== 0 && h.f !== 1) return null;
  return h;
}
// The totals one message adds 1 to.
export const totalsFor = (h) => (h.e === 'visit' ? ['visits', 'back_' + h.b] : h.e === 'open' ? (h.f ? ['opens', 'from_list'] : ['opens']) : ['reads']);
export const indiaDay = (ms) => new Date(ms + 19_800_000).toISOString().slice(0, 10);
