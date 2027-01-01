// The desk. Runs on GitHub right after a story arrives (see .github/workflows/newsdesk.yml). Plain code, no AI, so it takes seconds and costs nothing.
//   node desk/run.mjs                 publishes what is ready, only while the owner's switch is on in the admin panel
//   node desk/run.mjs --check         looks at the stories that arrived and saves nothing. Needs no switch
//   node desk/run.mjs --covers        draws the pictures in desk/covers/covers.json that do not exist yet, to choose from
//
// The stories themselves are written in Google Antigravity (.agents/skills/tks-story). An AI is used here only if a story comes without a cover.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { FEEDS, TRENDS, OFFICIAL, NEVER, AGENT, CI_BLOCKED, REACH_SIGNALS } from './sources.mjs';
import { keys, alike, tokens, repeats, shorter } from './checks.mjs';
import { checkJpeg } from '../admin/src/jpeg.js';

const HERE = import.meta.dirname, OUT = path.resolve('out'), arg = process.argv[2], COVERS = arg === '--covers', LOOKS = arg === '--check', UPLOAD_COVERS = arg === '--upload-covers';
const { admin } = JSON.parse(fs.readFileSync(path.join(HERE, '../site/config.json'), 'utf8')), HOST = process.env.ADMIN || admin;
export const log = (...a) => console.log(...a), wait = (ms) => new Promise((z) => setTimeout(z, ms));

// ---------------------------------------------------------------- the backend, with GitHub's signed pass for this run
let pass = { at: 0, value: process.env.TEST_PASS };
async function getPass() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: u, ACTIONS_ID_TOKEN_REQUEST_TOKEN: k } = process.env;
  if (u && Date.now() - pass.at > 120_000) { const r = await fetch(`${u}&audience=kisan-store-news`, { headers: { authorization: `Bearer ${k}` } }); if (!r.ok) throw new Error('GitHub gave no pass'); pass = { at: Date.now(), value: (await r.json()).value }; }
  return pass.value || '';
}
const SPENT = 'The free AI allowance is used up for today. It starts again at 5:30 AM India time';
async function back(method, p, body, type = 'application/json', tries = 3) {
  for (let i = 1; ; i++) {
    let r, d = null;
    try { r = await fetch(`${HOST}/desk/${p}`, { method, redirect: 'error', headers: { authorization: `Bearer ${await getPass()}`, 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body || {}) : body, signal: AbortSignal.timeout(130_000) }); d = await r.json(); } catch (e) { if (i >= tries) throw e; }
    if (r?.ok) return d;
    if (/used up your daily free allocation|\b4006\b/.test(d?.error || '')) throw Object.assign(new Error(SPENT), { spent: true });
    if (r && (r.status < 500 || i >= tries)) throw Object.assign(new Error(d?.error || `The backend answered ${r.status}`), { status: r.status, code: d?.code });
    await wait(4000 * i);
  }
}
export const rpc = async (name, body) => (await back('POST', name, body)).data;
export const note = (kind, title, reason) => (log(`[${kind}] ${title} ${reason}`), COVERS || LOOKS || UPLOAD_COVERS ? null : rpc('note', { p_kind: kind, p_title: title, p_reason: reason }).catch((e) => log('note failed', e.message)));

// Asks a model for JSON and reads it, forgiving the usual slips.
// A model sometimes writes all parts into one object, where only the last one would survive reading. Each heading starts a new part.
export const parse = (t) => JSON.parse(t.replace(/(["\]}])\s*,\s*"heading"\s*:/g, (m, c, at) => (/"parts"\s*:\s*\[/.test(t.slice(0, at)) ? `${c}},{"heading":` : m)));
export async function ask(as, system, user, { max = 2500, image } = {}) {
  for (let i = 1; ; i++) {
    const r = await back('POST', 'think', { as, system: system + '\nAnswer with one JSON object and nothing else.', user, max, image, json: as !== 'write' && i === 1 });
    const t = r.text.replace(/^[\s\S]*?```(?:json)?\s*(?=\{)/, '').replace(/```[\s\S]*$/, ''), a = t.indexOf('{'), z = t.lastIndexOf('}');
    try { return parse(t.slice(a, z + 1)); } catch { log(`   ${as}: answer was not JSON (${r.stop}, ${r.text.length} letters)`); if (i >= 2) throw new Error('The model did not give a usable answer'); }
  }
}

// ---------------------------------------------------------------- 1. headlines
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', rupee: '₹' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)), 0x10ffff) || 32) : ENT[e.toLowerCase()] ?? m));
export const strip = (h) => decode(decode(String(h).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const TRACKING_PARAMS = new Set(['traffic_source', 'at_medium', 'at_campaign', 'at_bbc_team', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ocid', 'ncid', 'ref', 'src', 's', 'CMP', 'taid', 'ns_mchannel', 'ns_source', 'ns_campaign']);
export function cleanUrl(raw) {
  const u = new URL(String(raw).trim());
  u.hash = '';
  if (!/pib\.gov\.in|rbi\.org\.in/i.test(u.hostname)) {
    for (const k of [...u.searchParams.keys()]) {
      if (/^utm_/i.test(k) || TRACKING_PARAMS.has(k) || TRACKING_PARAMS.has(k.toLowerCase())) u.searchParams.delete(k);
    }
  }
  return u.href;
}
export const NON_ARTICLE_URL = /\/(videos?|webview|live-news|live-updates|photo-?gallery|photos|podcasts?|audio|deals|shopping|horoscope|crossword|quizzes?)(\/|$)/i;
export const isBareSectionUrl = (url) => {
  try {
    const x = new URL(url);
    if (OFFICIAL.test(x.hostname) && x.search.length > 1) return false;
    return x.pathname === '/' || (!x.search && /^\/[a-z]{2,20}\/?$/i.test(x.pathname));
  } catch {
    return true;
  }
};
const BROWSER_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'en-IN,en-US;q=0.9,en;q=0.8',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
  'upgrade-insecure-requests': '1',
};
export async function get(url, ms = 15_000) {
  let r = null, timedOut = false, err = null;
  try {
    r = await fetch(url, { headers: { 'user-agent': AGENT, accept: 'text/html,application/xml,application/rss+xml;q=0.9,*/*;q=0.5', 'accept-language': 'en-IN,en' }, signal: AbortSignal.timeout(Math.min(ms, 7000)) });
  } catch (e) {
    err = e;
    timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError' || /timeout|abort/i.test(String(e?.message));
  }
  if (timedOut || !r || [401, 403, 406, 429].includes(r.status)) {
    try {
      const r2 = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(Math.max(ms - 5000, 8000)) });
      if (r2.ok || !r) { r = r2; err = null; }
    } catch (e2) {
      if (!r) err = e2;
    }
  }
  if (!r) throw err || new Error('fetch failed');
  if (!r.ok) throw new Error(String(r.status));
  const t = await r.text();
  if (t.length > 12_000_000) throw new Error('too large');
  return { text: t, url: r.url };
}
// robots.txt: the group for our own name if there is one, else the group for everyone.
const robots = new Map(); export const unreachable = new Set();
export function allows(txt, p) {
  const groups = []; let g = null, open = false;
  for (const l of txt.split(/\r?\n/)) { const m = l.replace(/#.*/, '').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i); if (!m) continue; const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (!open) { g = { who: [], rules: [] }; groups.push(g); } g.who.push(m[2].toLowerCase()); open = true; } else { open = false; if (g && m[2]) g.rules.push([k === 'allow', m[2]]); } }
  const mine = groups.filter((x) => x.who.some((w) => w !== '*' && 'tksnewsdesk'.includes(w))), rules = (mine.length ? mine : groups.filter((x) => x.who.includes('*'))).flatMap((x) => x.rules);
  let best = [true, -1]; for (const [ok, r] of rules) { const re = new RegExp('^' + r.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\?\$$/, '$')); if (re.test(p) && (r.length > best[1] || (r.length === best[1] && ok))) best = [ok, r.length]; }
  return best[0];
}
export async function may(url) { const u = new URL(cleanUrl(url)); if (!robots.has(u.origin)) robots.set(u.origin, get(u.origin + '/robots.txt', 8000).then((r) => r.text, (e) => (e.message === 'fetch failed' && unreachable.add(u.origin), /^4\d\d$/.test(e.message) ? '' : 'User-agent: *\nDisallow: /'))); return allows(await robots.get(u.origin), u.pathname + u.search); }

export async function headlines() {
  const items = [], heat = [];
  await Promise.all([...FEEDS, ['trends', TRENDS]].map(async ([name, url]) => {
    try {
      const { text } = await get(url);
      const rssRows = [...text.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map((m) => m[0]);
      const rows = rssRows.length ? rssRows : [...text.matchAll(/<url[\s>][\s\S]*?<\/url>/g)].map((m) => m[0]);
      const isSitemap = !rssRows.length && rows.length > 0;
      let n = 0;
      const tag = (x, t) => strip(x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i'))?.[1] || '');
      for (const x of rows.slice(0, isSitemap ? 60 : 40)) {
        if (name === 'trends') { heat.push(keys(tag(x, 'title') + ' ' + tag(x, 'ht:news_item_title'))); n++; continue; }
        const title = isSitemap ? (tag(x, 'news:title') || tag(x, 'title')) : tag(x, 'title');
        const rawLink = (isSitemap ? tag(x, 'loc') : (tag(x, 'link') || tag(x, 'guid'))).replace(/^http:\/\//i, 'https://');
        let link = '';
        try { link = rawLink.startsWith('https://') ? cleanUrl(rawLink) : ''; } catch { continue; }
        const dateStr = tag(x, 'pubDate') || tag(x, 'dc:date') || tag(x, 'published') || tag(x, 'updated') || tag(x, 'news:publication_date') || tag(x, 'lastmod');
        const at = Date.parse(dateStr) || Date.now();
        if (title.length < 25 || !link || Date.now() - at > 30 * 36e5 || NEVER.test(title) || NON_ARTICLE_URL.test(link) || isBareSectionUrl(link)) continue;
        items.push({ name, title, link, at, k: keys(title), about: tag(x, 'description').slice(0, 300) }); n++;
      }
      log(`  ${name.padEnd(28)} ${String(rows.length).padStart(3)} read, ${n} kept`);
    } catch (e) { log(`  ${name.padEnd(28)} not available (${e.message})`); }
  }));
  return { items, heat };
}

// The release titles on a Press Information Bureau list page, each with the address of its own page.
export function releases(html, base) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*href=["'][^"']*PRID=(\d+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = strip(m[2]);
    if (title.length >= 25) out.set(m[1], { name: 'Press Information Bureau', title, link: new URL('/PressReleasePage.aspx?PRID=' + m[1], base).href, at: Date.now(), k: keys(title) });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- 2. stories that several publishers carry
export function group({ items, heat }, recent) {
  const groups = [];
  for (const it of items.sort((a, b) => b.at - a.at)) {
    const g = groups.find((x) => x.items.some((y) => { const s = alike(y.k, it.k); return s.n >= 3 && s.share >= 0.42; }));
    if (g) { if (!g.items.some((y) => y.link === it.link)) g.items.push(it); } else groups.push({ items: [it] });
  }
  const seen = recent.map((r) => ({ k: keys(r.title), urls: new Set(r.urls || []) }));
  for (const g of groups) {
    g.names = new Set(g.items.map((x) => x.name));
    g.readableNames = new Set(g.items.filter((x) => { try { return !CI_BLOCKED.test(new URL(x.link).hostname); } catch { return false; } }).map((x) => x.name));
    g.official = g.items.some((x) => OFFICIAL.test(new URL(x.link).hostname));
    const all = new Set(g.items.flatMap((x) => [...x.k]));
    g.trend = heat.some((h) => alike(h, all).n >= 2);
    g.reach = REACH_SIGNALS.test(g.items.map((x) => x.title).join(' '));
    g.old = seen.some((s) => g.items.some((x) => s.urls.has(x.link) || (alike(s.k, x.k).n >= 3 && alike(s.k, x.k).share >= 0.5)));
    g.score = g.names.size * 3 + (g.official ? 2 : 0) + (g.trend ? 8 : 0) + (g.reach ? 4 : 0) - (Date.now() - Math.max(...g.items.map((x) => x.at))) / 36e5 / 4;
  }
  return groups.filter((g) => !g.old && (g.readableNames.size >= 2 || g.official)).sort((a, b) => b.score - a.score).slice(0, 40);
}

// ---------------------------------------------------------------- 3. the text of a page
export function article(html) {
  let best = '';
  for (const m of html.matchAll(/"articleBody"\s*:\s*("(?:[^"\\]|\\.)*")/g)) { try { const t = strip(JSON.parse(m[1])); if (t.length > best.length) best = t; } catch { /* broken data */ } }
  const clean = html.replace(/<(script|style|noscript|svg|nav|footer|header|aside|figure|iframe)\b[\s\S]*?<\/\1>/gi, ' ');
  const paras = [...clean.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => strip(m[1])).filter((t) => t.length > 45 && !/(subscribe|sign in|also read|read more|click here|download the app|whatsapp channel|all rights reserved|cookies)/i.test(t));
  const t = paras.join('\n');
  let out = best.length > t.length * 0.7 ? best : t;
  if (out.length < 600) {
    let jsonBody = '';
    for (const m of html.matchAll(/"body"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
      try {
        const parsed = JSON.parse(m[1]);
        if (typeof parsed === 'string' && /<p\b|<div\b|<br\b/i.test(parsed)) {
          const s = strip(parsed);
          if (s.length > jsonBody.length) jsonBody = s;
        }
      } catch { /* broken data */ }
    }
    if (jsonBody.length > out.length) out = jsonBody;
  }
  return out.slice(0, 30000);
}

// ---------------------------------------------------------------- 4. the story, in the one shape the site uses
export const one = (s) => String(s ?? '').replace(/[ \t]*\n+[ \t]*/g, ' ').replace(/\s[—–]\s/g, ', ').replace(/^#+\s*/, '').trim(), cell = (s) => one(s).replace(/\|/g, '/');
// One way of writing money, whatever a model returns.
export const money = (s, l) => { let t = String(s).replace(/(?:\bRs\.?|\bINR|₹)\s*(?=\d)/g, '₹'); if (l === 'hi') t = t.replace(/(\d)\s*(crore|lakh|million|billion)\b/gi, (m, d, u) => `${d} ${{ crore: 'करोड़', lakh: 'लाख', million: 'मिलियन', billion: 'बिलियन' }[u.toLowerCase()]}`).replace(/(₹[\d,.]+(?: (?:करोड़|लाख))?) रुपये/g, '$1'); return t; };
// A row needs a label and a value in every column, and no "3 times" style comparison. desk/inbox.mjs reports any row this leaves out.
export const ROWS = 20;
export const usableRows = (t) => (Array.isArray(t?.head) && Array.isArray(t?.rows) && t.head.length > 1 ? t.rows.filter((r) => Array.isArray(r) && t.head.every((_, i) => one(r[i])) && !r.slice(1).some((c) => /\btimes\b|गुना/i.test(c))) : []);
// Short entries make a table. Long ones are shown as a list, so nothing is ever lost and no heading is left empty.
export function table(t) {
  const rows = usableRows(t).slice(0, ROWS); if (!rows.length) return '';
  const values = (r) => t.head.slice(1).map((_, i) => one(r[i + 1]));
  if (rows.length > 1 && rows.every((r) => values(r).every((c) => c.split(/\s+/).length <= 16))) return [t.head, t.head.map(() => '---'), ...rows].map((r) => `| ${t.head.map((_, i) => cell(r[i])).join(' | ')} |`).join('\n');
  return rows.map((r) => `- ${one(r[0])}: ${values(r).join('; ')}`).join('\n');
}
// A closing line that only says things go on, with no figure or day in it, tells the reader nothing and is left out.
const DATED = /\d|\b(january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
const EMPTY = /\b(continues? (to|ongoing|its|their)|will continue|keep working to|remains? to be seen|will be (monitored|watched|reviewed)|closely (watch|monitor)\w*|turn(s|ed)? (their )?attention|going forward|in the coming (days|weeks|months)|further (updates|details|developments)|upcoming|awaits?|reinforcing|the message that)\b/i;
export const filler = (text) => !DATED.test(String(text)) && EMPTY.test(String(text));
export function markdown(s, l, closing = true) {
  const out = [`## ${l === 'hi' ? 'मुख्य बातें' : 'Key points'}`, (s.key || []).slice(0, 4).map((k) => '- ' + one(k).replace(/^[-•*]\s+/, '')).join('\n')];
  out.push(...(Array.isArray(s.intro) ? s.intro : String(s.intro || '').split(/\n\s*\n/)).map(one).flatMap(shorter));
  for (const p of (s.parts || []).slice(0, 5)) {
    out.push('## ' + one(p.heading).replace(/\*\*/g, '').replace(/[:।.]$/, ''), ...[p.text].flat().map(one).flatMap(shorter));
    const steps = Array.isArray(p.list) && p.list.length > 1 && p.list.every((x) => /^[-•*\s]*(?:step|चरण)\s*\d+/i.test(one(x)));
    if (steps) out.push(p.list.slice(0, 9).map((x, i) => `${i + 1}. ` + one(x).replace(/^[-•*\s]*(?:step|चरण)\s*\d+[\s*:.-]*/i, '')).join('\n'));
    else if (Array.isArray(p.list) && p.list.length > 1 && !repeats(p.list.join(' '), [p.text].flat().join(' '))) out.push(p.list.slice(0, 9).map((x) => '- ' + one(x).replace(/^[-•*]\s+/, '')).join('\n'));
    const t = table(p.table); if (t) out.push(t);
  }
  if (closing && s.next?.text && s.next?.heading) out.push('## ' + one(s.next.heading).replace(/\*\*/g, ''), one(s.next.text));
  return money(out.filter((x) => x && x !== '-').join('\n\n'), l);
}
// Trial runs print what they made, so it can be looked at without publishing anything.
const showPic = (name, dir, sizes) => { for (const n of sizes) log(fs.readFileSync(path.join(dir, n + '.jpg')).toString('base64').match(/.{1,8000}/g).map((x, i) => `PIC ${name} ${n} ${i} ${x}`).join('\n')); };
export const compose = (en, hi, section, src) => ({ slug: tokens(String(en.slug || en.title)).join('-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 9).join('-').slice(0, 80).replace(/-$/, ''), section, title_en: money(one(en.title), 'en'), title_hi: money(one(hi.title), 'hi'), summary_en: money(one(en.summary), 'en').replace(/\*\*/g, ''), summary_hi: money(one(hi.summary), 'hi').replace(/\*\*/g, ''), body_en: markdown(en, 'en', !filler(en.next?.text)), body_hi: markdown(hi, 'hi', !filler(en.next?.text)),
  tags: (Array.isArray(en.tags) ? en.tags : []).map((t) => one(t).slice(0, 40)).slice(0, 8), sources: src.map((s) => ({ title: `${s.name}: ${s.title}`.slice(0, 158), url: s.url })) });
// ---------------------------------------------------------------- 5. the picture, only when a story comes without one
const STYLE = 'Premium editorial news cover illustration, realistic 3D render, soft studio light, rich deep colours, clean uncluttered background, one clear subject slightly right of centre, wide 16:9 composition, sharp detail. No text, no letters, no numbers, no logos, no watermark, no flags, no maps, no human faces.';
export const LOOK = 'You check pictures for a news site. JSON: {"writing":true if any readable or garbled letters or numbers appear,"faces":true if a human face is clearly visible,"broken":true if something looks deformed or impossible,"fits":true if it suits the description,"shows_en":"what it shows, 5 to 14 words","shows_hi":"वही बात आसान हिंदी में"}';
export function jpegs(file, to) {
  const raw = String(file).replace(/^(?:jpeg|png|webp):/, '').replace(/\[0\]$/, '');
  const py = `
import sys
from PIL import Image, ImageOps
src, dst, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
with Image.open(src) as im:
    im = ImageOps.exif_transpose(im).convert("RGB")
    im = ImageOps.fit(im, (w, h), Image.Resampling.LANCZOS)
    im.save(dst, "JPEG", quality=80, subsampling=2, progressive=False)
`;
  for (const n of [1600, 800]) {
    const f = path.join(to, n + '.jpg');
    try {
      execFileSync('convert', [file, '-resize', `${n}x${n * 9 / 16}^`, '-gravity', 'center', '-extent', `${n}x${n * 9 / 16}`, '-strip', '-interlace', 'none', '-sampling-factor', '4:2:0', '-quality', '80', f]);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      execFileSync('python3', ['-c', py, raw, f, String(n), String(n * 9 / 16)]);
    }
    const bad = checkJpeg(fs.readFileSync(f), n);
    if (bad) throw new Error(bad);
  }
}
export async function draw(scene, to, tries = 3) {
  fs.mkdirSync(to, { recursive: true }); let last;
  for (let i = 1; i <= tries; i++) {
    const r = await back('POST', 'paint', { prompt: `${STYLE} Scene: ${scene}`.slice(0, 1900) }); if (!r.image) { last = 'no picture came back'; continue; }
    const raw = path.join(to, `raw${i}`); fs.writeFileSync(raw, Buffer.from(r.image, 'base64')); jpegs(raw, to);
    const v = await ask('write', LOOK, 'Description: ' + scene, { max: 300, image: fs.readFileSync(path.join(to, '800.jpg')).toString('base64') });
    if (!v.writing && !v.faces && !v.broken && v.fits !== false) return { alt_en: one(v.shows_en).slice(0, 290) || scene.slice(0, 290), alt_hi: one(v.shows_hi).slice(0, 290), credit: 'TKS News', rights: 'ai_generated', source_url: '' };
    last = Object.entries(v).filter(([k, x]) => (k === 'fits' ? x === false : x === true)).map(([k]) => k).join(', '); log(`   picture ${i} refused: ${last}`);
  }
  throw new Error('No good picture: ' + last);
}
export async function upload(dir, alt) {
  const id = await rpc('picture', { p: {} }), big = fs.readFileSync(path.join(dir, '1600.jpg'));
  await Promise.all([back('PUT', `media/${id}/1600.jpg`, big, 'image/jpeg'), back('PUT', `media/${id}/800.jpg`, fs.readFileSync(path.join(dir, '800.jpg')), 'image/jpeg')]);
  return rpc('picture', { p: { id, width: 1600, height: 900, bytes: big.length, ...alt } });
}

export function buildCoverSwapSql(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('No cover rows to update');
  const slugRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const clean = rows.map((r) => {
    const slug = String(r?.slug || '');
    const hero = String(r?.hero || '');
    if (!slugRe.test(slug)) throw new Error(`Invalid slug: ${slug}`);
    if (!uuidRe.test(hero)) throw new Error(`Invalid hero UUID for ${slug}: ${hero}`);
    return { slug, hero: hero.toLowerCase() };
  });
  const json = JSON.stringify(clean).replace(/'/g, "''");
  return [
    'begin;',
    'do $$',
    'declare',
    `  v_map constant jsonb := '${json}'::jsonb;`,
    '  v_item jsonb;',
    '  v_art news.articles;',
    '  v_hero uuid;',
    'begin',
    '  for v_item in select * from jsonb_array_elements(v_map) loop',
    "    v_hero := (v_item ->> 'hero')::uuid;",
    '    if not exists (select 1 from news.media where id = v_hero and deleted_at is null) then',
    "      raise exception 'Media % not found for %', v_hero, v_item ->> 'slug';",
    '    end if;',
    '    update news.articles',
    '    set hero = v_hero,',
    '        version = version + 1,',
    '        updated_at = now()',
    "    where slug = v_item ->> 'slug'",
    '      and deleted_at is null',
    '    returning * into v_art;',
    '    if v_art.id is null then',
    "      raise exception 'Article % not found', v_item ->> 'slug';",
    '    end if;',
    '    update news.publications',
    "    set snapshot = jsonb_set(snapshot, '{hero}', to_jsonb(v_hero::text), true),",
    '        updated_at = now()',
    '    where article_id = v_art.id',
    '      and withdrawn_at is null;',
    '    insert into news.revisions (article_id, version, action, snapshot)',
    "    values (v_art.id, v_art.version, 'save', news.snapshot(v_art));",
    "    perform news.log(null, 'database owner', 'story.cover_replaced', v_art.slug, jsonb_build_object('hero', v_hero));",
    '  end loop;',
    'end $$;',
    'commit;',
  ].join('\n');
}

// ---------------------------------------------------------------- the run
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const covers = path.join(HERE, 'covers'), list = fs.existsSync(path.join(covers, 'covers.json')) ? JSON.parse(fs.readFileSync(path.join(covers, 'covers.json'), 'utf8')) : {};
  if (COVERS) { for (const [slug, c] of Object.entries(list).filter(([slug]) => !fs.existsSync(path.join(covers, slug, '1600.jpg')))) for (let i = 1; i <= Number(process.argv[3] || 2); i++) { try { const a = await draw(c.scene, path.join(OUT, slug, String(i)), 2); log(slug, i, a.alt_en, '|', a.alt_hi); showPic(slug + '.' + i, path.join(OUT, slug, String(i)), [1600, 800]); } catch (e) { log(slug, i, e.message); } } return; }
  if (UPLOAD_COVERS) {
    const manifestPath = process.argv[3] ? path.resolve(process.argv[3]) : path.join(covers, 'replace.json');
    const entries = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : [];
    if (!Array.isArray(entries) || !entries.length) { log('Nothing in replace.json to upload.'); return; }
    const { cover, RIGHTS, NEED_SOURCE_URL, validHttpsUrl } = await import('./inbox.mjs');
    const { downloadPhoto, inspectImageDetail, MIN_JPG800_BYTES } = await import('./photo.mjs');
    const uploaded = [];
    for (const e of entries) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(e.slug || ''))) throw new Error(`Invalid slug: ${e.slug}`);
      if (!RIGHTS.includes(e.rights)) throw new Error(`Invalid rights for ${e.slug}: ${e.rights}`);
      if (NEED_SOURCE_URL.has(e.rights) && !validHttpsUrl(e.source_url)) throw new Error(`Invalid source_url for ${e.slug}`);
      const preDir = path.join(covers, e.slug);
      let dir = preDir;
      if (fs.existsSync(path.join(preDir, '1600.jpg')) && fs.existsSync(path.join(preDir, '800.jpg'))) {
        for (const n of [1600, 800]) {
          const bad = checkJpeg(fs.readFileSync(path.join(preDir, `${n}.jpg`)), n);
          if (bad) throw new Error(`${e.slug} ${n}.jpg: ${bad}`);
        }
        const small = path.join(preDir, '800.jpg');
        const detail = inspectImageDetail(small);
        if (fs.statSync(small).size < MIN_JPG800_BYTES || (detail.checked && detail.blank)) {
          throw new Error(`${e.slug}: cover looks blank or like a gradient`);
        }
      } else {
        if (!validHttpsUrl(e.image_url)) throw new Error(`${e.slug}: no pre-rendered cover files and no valid image_url`);
        const rawDir = path.join(OUT, 'replace-raw', e.slug);
        const dl = await downloadPhoto(e.image_url, rawDir);
        dir = path.join(OUT, 'replace', e.slug);
        cover(fs.readFileSync(dl.file), dir);
        await wait(500);
      }
      const meta = {
        alt_en: one(e.alt_en).slice(0, 290),
        alt_hi: one(e.alt_hi).slice(0, 290),
        credit: one(e.credit).slice(0, 160),
        rights: e.rights,
        source_url: e.rights === 'ai_generated' ? '' : String(e.source_url || '').trim().slice(0, 490),
      };
      const hero = await upload(dir, meta);
      log(`Uploaded ${e.slug} -> ${hero} (${meta.credit})`);
      uploaded.push({ slug: e.slug, hero });
    }
    const sql = buildCoverSwapSql(uploaded);
    log('\n--- BEGIN SQL ---\n' + sql + '\n--- END SQL ---');
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Cover replacement SQL\n\n```sql\n' + sql + '\n```\n');
    }
    return;
  }
  let st = { publish: false, per_day: 1, made: 0, ready: [], recent: [], sections: ['india', 'business', 'technology', 'sports', 'entertainment', 'viral'] };
  if (LOOKS) { await (await import('./inbox.mjs')).inbox({ ...st, per_day: 6 }, true); return; }
  try { st = await rpc('state'); } catch (e) { if (e.code === 'off') { log('The AI desk is switched off in the admin panel. Nothing to do.'); return; } throw e; }

  // Finished stories that were waiting for the switch go first.
  if (st.publish) for (const a of st.ready) {
    try { let hero = null;
      if (!a.hero) { const c = list[a.slug]; if (c && fs.existsSync(path.join(covers, a.slug, '1600.jpg'))) hero = await upload(path.join(covers, a.slug), { alt_hi: c.alt_hi, alt_en: c.alt_en }); else { const dir = path.join(OUT, a.slug); hero = await upload(dir, await draw('A simple scene that stands for this news: ' + a.title_en, dir)); } }
      await rpc('release', { p_id: a.id, p_hero: hero }); log('Published', a.slug);
    } catch (e) { await note('error', a.title_en, e.message); }
  }

  await (await import('./inbox.mjs')).inbox(st);
}
if (process.argv[1] === import.meta.filename) main().catch(async (e) => { if (e.spent) { await note('idle', '', e.message); return; } console.error(e); await note('error', '', e.message); process.exitCode = 1; });
