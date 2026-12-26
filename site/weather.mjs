// Weather for the front page. The builder fetches it, so readers' phones never contact a weather company.
// Data: MET Norway (yr.no), CC BY 4.0. Their terms: name yourself, do not ask more often than needed, at most 4 decimals.
import fs from 'node:fs'; import path from 'node:path';
export const CITIES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'cities.json'), 'utf8')).map(([id, hi, en, lat, lon]) => ({ id, hi, en, lat, lon }));
export const KINDS = ['clear', 'night', 'partly', 'partlynight', 'cloudy', 'rain', 'storm', 'snow', 'fog'];
export const kind = (code) => { const [c, time] = String(code).split('_'), n = time === 'night' || time === 'polartwilight';
  if (/thunder/.test(c)) return 'storm'; if (/snow|sleet/.test(c)) return 'snow'; if (/rain/.test(c)) return 'rain'; if (c === 'fog') return 'fog'; if (c === 'cloudy') return 'cloudy'; if (c === 'partlycloudy') return n ? 'partlynight' : 'partly'; if (c === 'clearsky' || c === 'fair') return n ? 'night' : 'clear'; return null; };
// Keeps one row an hour: [hours since 1970, temperature, kind]. Two days are enough, because the site rebuilds every six hours.
export const rows = (api) => { const out = []; for (const t of api?.properties?.timeseries || []) { const h = Date.parse(t.time) / 36e5, c = t.data?.instant?.details?.air_temperature, k = kind(t.data?.next_1_hours?.summary?.symbol_code); if (Number.isInteger(h) && Number.isFinite(c) && k) out.push([h, Math.round(c), KINDS.indexOf(k)]); if (out.length === 48) break; } return out; };
export const okRows = (v) => Array.isArray(v) && v.length > 0 && v.length <= 48 && v.every((r) => Array.isArray(r) && r.length === 3 && r.every(Number.isInteger) && Math.abs(r[1]) < 70 && KINDS[r[2]]);
export async function getWeather(old) {
  if (old?.at && Date.now() - old.at < 3 * 36e5) return old;
  const c = {};
  for (const x of CITIES) { try { const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${x.lat}&lon=${x.lon}`, { headers: { 'user-agent': 'TKSNews/1.0 https://news.thekisanstore.in' }, signal: AbortSignal.timeout(10_000) }); if (r.status === 403 || r.status === 429) break; if (r.ok) { const v = rows(await r.json()); if (okRows(v)) c[x.id] = v; } } catch { /* one city missing is fine */ } await new Promise((z) => setTimeout(z, 150)); }
  return Object.keys(c).length ? { at: Date.now(), c } : old || null;
}
