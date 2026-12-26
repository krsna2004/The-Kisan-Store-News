// Stories written in Google Antigravity arrive here.
// Antigravity saves each story as desk/inbox/<slug>/story.json with a cover picture and pushes it on a branch of its own, bot/news-<slug>.
// Nothing on that branch is ever run. This file, from the main branch, reads the story as plain data, opens its sources again,
// repeats every check, and only then hands it to the newsroom. A story that fails goes to the drafts with a note.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { FEEDS, OFFICIAL, NEVER } from './sources.mjs';
import { problems, quoted, missingNumbers, keys, alike } from './checks.mjs';
import { log, note, rpc, ask, get, may, strip, article, one, compose, review, jpegs, draw, upload, LOOK, unreachable } from './run.mjs';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){2,11}$/, BRANCH = /^bot\/news-[a-z0-9-]{3,90}$/, MAX_JSON = 60_000, MAX_COVER = 9_000_000, FRESH = 40 * 36e5;
export const SECTIONS = ['india', 'business', 'technology', 'sports', 'entertainment', 'viral'];
const host = (u) => new URL(u).hostname.replace(/^www\./, '');
const NAMES = new Map(FEEDS.map(([name, url]) => [host(url).split('.').slice(-2).join('.') === 'co.uk' ? 'bbc' : host(url), name]).filter(([h]) => !/feedburner/.test(h)));
NAMES.set('ndtv.com', 'NDTV'); NAMES.set('pib.gov.in', 'Press Information Bureau'); NAMES.set('isro.gov.in', 'ISRO');
export const nameOf = (url) => { const h = host(url); for (const [k, v] of NAMES) if (h === k || h.endsWith('.' + k)) return v; if (/(^|\.)bbc\.(com|co\.uk)$/.test(h)) return 'BBC News'; return h; };

// ---------------------------------------------------------------- the shape of a story file
export function shapeProblems(s) {
  const out = [], text = (x, n = 1, m = 3000) => typeof x === 'string' && x.trim().length >= n && x.length <= m, list = (x, a, b) => Array.isArray(x) && x.length >= a && x.length <= b;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['story.json is not one JSON object'];
  if (!SECTIONS.includes(s.section)) out.push(`section must be one of ${SECTIONS.join(', ')}`);
  if (!list(s.sources, 1, 5) || !s.sources.every((u) => { try { const x = new URL(u); return x.protocol === 'https:' && u.length <= 490 && !x.username && !x.port && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x.hostname); } catch { return false; } })) out.push('sources must be a list of 1 to 5 full https addresses');
  if (!list(s.facts, 7, 30) || !s.facts.every((f) => f && text(f.fact, 10, 600) && text(f.quote, 10, 600))) out.push('facts must be a list of 7 to 30 entries, each with "fact" and "quote"');
  if (!list(s.tags, 1, 8) || !s.tags.every((t) => text(t, 2, 40))) out.push('tags must be a list of 1 to 8 short names');
  if (!text(s.picture, 10, 400)) out.push('picture must be one sentence that describes the cover');
  for (const l of ['en', 'hi']) {
    const x = s[l]; if (!x || typeof x !== 'object') { out.push(`"${l}" is missing`); continue; }
    if (!text(x.title, 10, 200) || !text(x.summary, 20, 500)) out.push(`${l}: title or summary is missing`);
    if (!list(x.key, 3, 4) || !x.key.every((k) => text(k, 5, 300))) out.push(`${l}: key needs 3 or 4 lines`);
    if (!(text(x.intro, 40) || (list(x.intro, 1, 3) && x.intro.every((p) => text(p, 20))))) out.push(`${l}: intro is missing`);
    if (!list(x.parts, 2, 5) || !x.parts.every((p) => p && text(p.heading, 3, 120) && [p.text].flat().every((t) => text(t, 10)) && (p.list === undefined || (list(p.list, 2, 9) && p.list.every((t) => text(t, 3, 400)))) && (p.table === undefined || (list(p.table?.head, 2, 4) && list(p.table?.rows, 2, 12) && p.table.rows.every((r) => list(r, p.table.head.length, p.table.head.length) && r.every((c) => ['string', 'number'].includes(typeof c))))))) out.push(`${l}: parts need 2 to 5 entries, each with "heading" and "text", and "list" or "table" only in the shape the guide shows`);
    if (x.next !== undefined && !(text(x.next?.heading, 3, 120) && text(x.next?.text, 10))) out.push(`${l}: next needs "heading" and "text"`);
  }
  if (!out.length && s.en.parts.length !== s.hi.parts.length) out.push('Hindi and English must have the same number of parts');
  return out;
}

// ---------------------------------------------------------------- the pages it rests on, opened again
export async function pages(urls) {
  const src = [], why = [];
  for (const u of urls) {
    const name = nameOf(u);
    try {
      if (!(await may(u))) { why.push(unreachable.has(new URL(u).origin) ? `${name}: could not be reached` : `${name}: its robots.txt says no`); continue; }
      const r = await get(u), text = article(r.text), url = new URL(r.url); url.search = /pib\.gov\.in|rbi\.org\.in/.test(url.hostname) ? url.search : ''; url.hash = '';
      if (url.protocol !== 'https:' || text.length < 600) { why.push(`${name}: only ${text.length} letters readable`); continue; }
      const title = strip(r.text.match(/<meta[^>]+property=["']og:title["'][^>]+content="([^"]+)"/i)?.[1] || r.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || name).slice(0, 200);
      const at = Date.parse(r.text.match(/"datePublished"\s*:\s*"([^"]{10,40})"/)?.[1] || r.text.match(/article:published_time["'][^>]+content=["']([^"']{10,40})/i)?.[1] || '') || null;
      if (!src.some((x) => x.name === nameOf(url.href))) src.push({ name: nameOf(url.href), title, url: url.href.slice(0, 490), text, at, official: OFFICIAL.test(url.hostname) }); else why.push(`${name}: listed twice`);
    } catch (e) { why.push(`${name}: could not be opened (${e.message})`); }
  }
  return { src, why };
}

// Everything that plain code can check. Antigravity runs the same check before it sends, through desk/tool.mjs.
export async function inspect(s, open = pages) {
  const bad = shapeProblems(s); if (bad.length) return { bad, fatal: true };
  const { src, why } = await open(s.sources);
  if (src.length < 2 && !src.some((x) => x.official)) return { bad: ['Fewer than two sources could be read. ' + why.join('. ')], fatal: true, src };
  if ([s.en.title, s.en.summary, ...src.map((x) => x.title)].some((t) => NEVER.test(t))) return { bad: ['The subject is on the leave-out list'], fatal: true, src };
  if (src.every((x) => x.at && Date.now() - x.at > 4 * 864e5)) bad.push('All the sources are more than four days old');
  const lost = [], good = s.facts.filter((f) => { const p = src.find((x) => quoted(f.quote, x.text)), ok = p && !missingNumbers(f.fact, p.title + ' ' + p.text).length; if (ok) f.name = p.name; else lost.push(f.fact); return ok; });
  if (good.length < 7) bad.push(`Only ${good.length} facts have a quote that is really on a readable page. Not found: ${lost.slice(0, 5).map((x) => x.slice(0, 90)).join(' | ')}`);
  const story = compose({ ...s.en, slug: s.slug, tags: s.tags }, s.hi, s.section, src);
  for (const l of ['en', 'hi']) if (/https?:|www\.|<[a-z/!]/i.test(story['body_' + l] + story['title_' + l] + story['summary_' + l])) bad.push(`${l}: no web addresses or code in the text`);
  bad.push(...problems(story, src));
  return { bad, src, why, lost, story, facts: good.map((f, i) => `${i + 1}. ${one(f.fact)} (${f.name})`).join('\n') };
}

// ---------------------------------------------------------------- the cover
export const kind = (b) => (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpeg' : b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10])) ? 'png' : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null);
export function cover(bytes, to) {
  const k = kind(bytes); if (!k) throw new Error('The cover is not a JPEG, PNG or WebP picture');
  fs.mkdirSync(to, { recursive: true }); const f = path.join(to, 'sent'); fs.writeFileSync(f, bytes);
  const [w, h] = execFileSync('identify', ['-format', '%w %h\n', `${k}:${f}[0]`], { timeout: 20_000 }).toString().split(/\s+/).map(Number);
  if (w < 1000 || h < 560 || w > 8000 || h > 8000) throw new Error(`The cover is ${w} by ${h}. It must be at least 1000 by 560`);
  jpegs(`${k}:${f}[0]`, to);
}
async function look(dir, scene) {
  const v = await ask('write', LOOK, 'Description: ' + scene, { max: 300, image: fs.readFileSync(path.join(dir, '800.jpg')).toString('base64') });
  const bad = ['writing', 'faces', 'broken'].filter((k) => v[k] === true); if (v.fits === false) bad.push('does not fit'); if (bad.length) throw new Error('The cover was refused: ' + bad.join(', '));
  return { alt_en: one(v.shows_en).slice(0, 290) || scene.slice(0, 290), alt_hi: one(v.shows_hi).slice(0, 290) };
}

// ---------------------------------------------------------------- the branches
const git = (...a) => execFileSync('git', a, { maxBuffer: 20_000_000, timeout: 60_000 });
export function arrivals(now = Date.now()) {
  git('fetch', '--no-tags', '--depth=1', 'origin', '+refs/heads/bot/news-*:refs/remotes/origin/bot/news-*');
  const out = [];
  for (const l of git('for-each-ref', '--format=%(refname:lstrip=3) %(committerdate:unix)', 'refs/remotes/origin/bot/').toString().split('\n').filter(Boolean)) {
    const [branch, at] = l.split(' '); if (!BRANCH.test(branch) || now - at * 1000 > FRESH) continue;
    const files = git('ls-tree', '-r', '-l', '-z', `refs/remotes/origin/${branch}`, 'desk/inbox/').toString().split('\0').map((x) => x.match(/^100644 blob ([0-9a-f]{40,64})\s+(\d+)\tdesk\/inbox\/([^/]+)\/(story\.json|cover\.(?:png|jpe?g|webp))$/)).filter(Boolean);
    for (const f of files.filter((x) => x[4] === 'story.json' && SLUG.test(x[3]))) { const c = files.find((x) => x[3] === f[3] && x[4] !== 'story.json'); out.push({ branch, at: Number(at), slug: f[3], json: { id: f[1], size: Number(f[2]) }, cover: c && { id: c[1], size: Number(c[2]) } }); }
  }
  return out.sort((a, b) => a.at - b.at);
}
const blob = (x, max) => { if (x.size > max) throw new Error('The file is too large'); return git('cat-file', 'blob', x.id); };
const tell = (slug, line) => { log(`   ${line}`); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- **${slug}**: ${line.replace(/[<>`|]/g, ' ')}\n`); };

// With dry, it says what would happen and saves nothing.
export async function inbox(st, dry = false) {
  const sent = arrivals(), done = new Set(st.recent.map((r) => r.slug)), told = !dry && process.env.GITHUB_EVENT_NAME !== 'schedule'; let room = st.per_day - st.made;
  log(`${sent.length} stories from Antigravity in the last 40 hours, room for ${Math.max(room, 0)} more today`);
  for (const a of sent) {
    if (done.has(a.slug)) continue; log(`\n${a.slug} (${a.branch})`);
    if (room < 1) { tell(a.slug, 'waits, because today already has its full number of stories'); continue; }
    try {
      let s; try { s = JSON.parse(blob(a.json, MAX_JSON).toString('utf8')); } catch (e) { throw new Error('story.json could not be read: ' + e.message.slice(0, 120)); }
      s.slug = a.slug; const x = await inspect(s); if (x.fatal) throw new Error(x.bad.join('. '));
      const k = keys(x.story.title_en), twin = st.recent.find((r) => { const m = alike(keys(r.title), k); return m.n >= 4 && m.share >= 0.6; }); if (twin) throw new Error(`We already have this story: ${twin.title}`);
      x.story.slug = a.slug;
      if (dry) { let c = 'no cover sent'; try { if (a.cover) { cover(blob(a.cover, MAX_COVER), path.resolve('out', a.slug)); c = 'the cover is usable'; } } catch (e) { c = e.message; } done.add(a.slug); tell(a.slug, `DRY RUN, nothing saved. ${x.bad.length ? 'Would be kept back: ' + x.bad.join(' | ').slice(0, 900) : 'Passed the code checks'}. ${x.facts.split('\n').length} facts confirmed on ${x.src.length} pages, ${c}`); continue; }
      x.bad.push(...(await review(x.story, x.src, x.facts)));
      const dir = path.resolve('out', a.slug); let alt;
      try { if (!a.cover) throw new Error('No cover was sent'); cover(blob(a.cover, MAX_COVER), dir); alt = await look(dir, s.picture); } catch (e) { if (e.spent) throw e; tell(a.slug, `${e.message}. Drawing one here instead`); alt = await draw(s.picture, dir); }
      const r = await rpc('story', { p: { ...x.story, hero: await upload(dir, alt), note: x.bad.length ? 'The checks kept this back. ' + x.bad.join(' | ').slice(0, 900) : '' } });
      done.add(a.slug); st.recent.push({ slug: a.slug, title: x.story.title_en }); room--; tell(a.slug, x.bad.length ? `kept as a draft: ${x.bad.join(' | ').slice(0, 900)}` : `passed every check (${r.status})`);
    } catch (e) {
      if (e.spent) { tell(a.slug, 'waits for the last check. ' + e.message); if (told) await note('idle', a.slug, 'Waits for the last check. ' + e.message); break; }
      if (/switched off|No more AI calls/.test(e.message)) { tell(a.slug, e.message); break; }
      tell(a.slug, 'not taken: ' + e.message); if (told) await note('skipped', s0(a.slug), e.message.slice(0, 480));
    }
  }
}
const s0 = (slug) => slug.replace(/-/g, ' ');
