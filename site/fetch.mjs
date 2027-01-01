// Gets the live stories and their pictures from the newsroom backend, only when something changed.
//   node site/fetch.mjs [--force]
// No password or key is stored anywhere: GitHub signs a short pass for this one run, and the backend checks it.
import fs from 'node:fs'; import path from 'node:path';
import { checkJpeg } from '../admin/src/jpeg.js'; import { getWeather } from './weather.mjs';
const { admin } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'config.json'), 'utf8'));
const say = (k, v) => process.env.GITHUB_OUTPUT && fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
const LIVE = process.env.LIVE || 'https://news.thekisanstore.in/version.json', OK = /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
const from = process.env.ADMIN || admin;
if (!from) { console.log('The admin address is not set in site/config.json yet. Nothing to do.'); say('build', 'no'); process.exit(0); }
if (!OK.test(from)) throw new Error('site/config.json: unexpected admin address');
const { ACTIONS_ID_TOKEN_REQUEST_URL: passUrl, ACTIONS_ID_TOKEN_REQUEST_TOKEN: passKey } = process.env; let pass = { at: 0, value: process.env.TEST_PASS };
async function getPass() {
  if (passUrl && Date.now() - pass.at > 120_000) { const r = await fetch(`${passUrl}&audience=kisan-store-news`, { headers: { authorization: `Bearer ${passKey}` } }); if (!r.ok) throw new Error('GitHub gave no pass'); pass = { at: Date.now(), value: (await r.json()).value }; }
  return pass.value || '';
}
async function get(p, tries = 4) {
  for (let i = 1; ; i++) {
    let wait = 2000 * 2 ** i;
    try { const r = await fetch(from + p, { redirect: 'error', headers: { authorization: `Bearer ${await getPass()}` }, signal: AbortSignal.timeout(20_000) }); if (r.ok) return r; if (r.status === 429) wait = 21_000; if (r.status === 404 || i >= tries) throw Object.assign(new Error(`${p} answered ${r.status}`), { status: r.status }); }
    catch (e) { if (e.status === 404 || i >= tries) throw e; }
    await new Promise((z) => setTimeout(z, wait));
  }
}
const { version } = await (await get('/export/version')).json();
if (!process.argv.includes('--force')) {
  try { const l = await (await fetch(LIVE + '?t=' + Date.now(), { signal: AbortSignal.timeout(10_000) })).json();
    // Rebuild every 6 hours even without news, so "breaking" labels and the news sitemap age correctly.
    if (l.version === version && Date.now() - new Date(l.built) < 6 * 36e5) { console.log('No change.'); say('build', 'no'); process.exit(0); } } catch { console.log('The live site has no version yet. Building.'); }
}
const feed = await (await get('/export/feed')).json();
fs.writeFileSync('feed.json', JSON.stringify(feed));
// A picture file never changes once it is uploaded, so one that is already on the live site is copied from there.
// Only new pictures come from the newsroom. That is quicker, and it saves the free database's monthly data allowance.
let liveUp = true, reused = 0;
async function fromLive(id, n) {
  if (!liveUp) return null;
  try { const r = await fetch(new URL(`/media/${id}/${n}.jpg`, LIVE), { redirect: 'error', signal: AbortSignal.timeout(10_000) }); if (!r.ok) { await r.body?.cancel(); return null; }
    const b = Buffer.from(await r.arrayBuffer()); if (checkJpeg(b, n)) return null; reused++; return b; }
  catch { liveUp = false; console.warn('The live site did not answer. Taking the other pictures from the newsroom.'); return null; }
}
async function savePicture(m) {
  if (!/^[0-9a-f-]{36}$/.test(m.id)) throw new Error('bad picture id'); fs.mkdirSync(`media/${m.id}`, { recursive: true });
  for (const n of [1600, 800]) { const b = await fromLive(m.id, n) || Buffer.from(await (await get(`/export/media/${m.id}/${n}.jpg`)).arrayBuffer()), bad = checkJpeg(b, n); if (bad) { console.warn(`Picture ${m.id} left out: ${bad}`); break; } fs.writeFileSync(`media/${m.id}/${n}.jpg`, b); }
}
// Four at a time: the newsroom answers at most 300 requests a minute.
const queue = [...feed.media]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await savePicture(queue.shift()); }));
// Weather is an extra: if it fails, the site is built without it.
let old = null; try { old = await (await fetch(new URL('/weather.json', LIVE), { signal: AbortSignal.timeout(10_000) })).json(); } catch { /* first build */ }
try { const w = process.env.NO_WEATHER ? null : await getWeather(old); if (w) fs.writeFileSync('weather.json', JSON.stringify(w)); } catch (e) { console.warn('No weather this time:', e.message); }
console.log(`Fetched ${feed.articles.length} stories and ${feed.media.length} pictures (${reused} of ${feed.media.length * 2} files were already on the live site).`); say('build', 'yes');
