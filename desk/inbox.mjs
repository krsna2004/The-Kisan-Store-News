// Stories written in Google Antigravity arrive here.
// Antigravity saves each story as desk/inbox/<slug>/story.json with a cover picture and pushes it on a branch of its own:
// bot/news-<slug> for the daily run (held to the number a day set in the panel), bot/extra-<slug> for a story the owner asked for
// by hand (published at once, outside that number) and bot/draft-<slug> for one the owner wants to publish later.
// Nothing on that branch is ever run. This file, from the main branch, reads the story as plain data, opens its sources once,
// compares the story with them in plain code, and hands it to the newsroom. No AI takes part, so nothing waits for an allowance.
// A story that fails goes to the drafts with a note.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { OFFICIAL, NEVER, TRUSTED, CI_BLOCKED, CI_RELIABLE_LIST } from './sources.mjs';
import { problems, headline, offlineProblems, numbers, keys, alike, photoFits } from './checks.mjs';
import { kind, dimensions, inspectImageDetail, MIN_JPG800_BYTES } from './photo.mjs';
import { log, note, rpc, get, may, strip, article, one, compose, usableRows, ROWS, jpegs, upload, unreachable, cleanUrl, NON_ARTICLE_URL, isBareSectionUrl } from './run.mjs';

export { kind };
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){2,11}$/, BRANCH = /^bot\/(news|extra|draft)-[a-z0-9-]{3,90}$/, MAX_JSON = 60_000, MAX_COVER = 9_000_000, FRESH = 40 * 36e5;
export const KIND = { news: 'daily', extra: 'extra', draft: 'draft' };
export const SECTIONS = ['india', 'business', 'technology', 'sports', 'entertainment', 'viral'];
export const RIGHTS = ['press_release', 'creative_commons', 'public_domain', 'permission', 'own', 'ai_generated'];
export const NEED_SOURCE_URL = new Set(['creative_commons', 'public_domain', 'press_release']);
const host = (u) => new URL(u).hostname.replace(/^www\./, '');
const known = (h) => Object.keys(TRUSTED).filter((k) => h === k || h.endsWith('.' + k)).sort((a, b) => b.length - a.length)[0];
export const trusted = (url) => !!known(host(url)) || OFFICIAL.test(host(url));
export const nameOf = (url) => TRUSTED[known(host(url))] || host(url);
export const validHttpsUrl = (u) => {
  if (typeof u !== 'string') return false;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && u.length <= 490 && !x.username && !x.port && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x.hostname);
  } catch {
    return false;
  }
};
export const isArticleUrl = (u) => validHttpsUrl(u) && !NON_ARTICLE_URL.test(u) && !isBareSectionUrl(u);

// ---------------------------------------------------------------- the shape of a story file
export function shapeProblems(s) {
  const out = [], text = (x, n = 1, m = 3000) => typeof x === 'string' && x.trim().length >= n && x.length <= m, list = (x, a, b) => Array.isArray(x) && x.length >= a && x.length <= b;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['story.json is not one JSON object'];
  if (!SECTIONS.includes(s.section)) out.push(`section must be one of ${SECTIONS.join(', ')}`);
  if (!list(s.sources, 1, 5) || !s.sources.every(validHttpsUrl)) {
    out.push('sources must be a list of 1 to 5 full https addresses');
  } else {
    const untrusted = s.sources.filter((u) => !trusted(u)).map(nameOf);
    if (untrusted.length) out.push(`sources contain unapproved publisher(s): ${untrusted.join(', ')}. Only the 24 authentic sources (or official gov/RBI/ISRO/NASA pages) are allowed`);
    const nonArticles = s.sources.filter((u) => !isArticleUrl(u));
    if (nonArticles.length) out.push(`sources contain a section homepage or video/live URL instead of a readable article: ${nonArticles.join(', ')}`);
    const pubs = new Set(s.sources.map(nameOf));
    const hasOfficial = s.sources.some((u) => OFFICIAL.test(host(u)));
    if (pubs.size < 2 && !hasOfficial) out.push('sources must come from at least 2 different authentic publishers (or 1 official page)');
  }
  if (!list(s.tags, 1, 8) || !s.tags.every((t) => text(t, 2, 40))) out.push('tags must be a list of 1 to 8 short names');
  if (!text(s.picture, 10, 400)) out.push('picture must be one English sentence that describes the cover');
  if (s.picture_hi !== undefined && !text(s.picture_hi, 5, 400)) out.push('picture_hi must be the same sentence in Hindi');
  if (s.picture_rights !== undefined) {
    if (!RIGHTS.includes(s.picture_rights)) out.push(`picture_rights must be one of ${RIGHTS.join(', ')}`);
    else {
      if (s.picture_rights !== 'ai_generated' && !text(s.picture_credit, 2, 160)) out.push('picture_credit must name the photographer or agency (2 to 160 chars) for non-AI photos');
      if (NEED_SOURCE_URL.has(s.picture_rights) && !validHttpsUrl(s.picture_source_url)) out.push('picture_source_url must be a full https page address where the licensed or official photo came from');
    }
  }
  if (s.picture_credit !== undefined && !text(s.picture_credit, 2, 160)) out.push('picture_credit must be 2 to 160 characters');
  if (s.picture_source_url !== undefined && s.picture_source_url !== '' && !validHttpsUrl(s.picture_source_url)) out.push('picture_source_url must be a full https address');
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

const metaTitle = (html) => strip(
  html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
  || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1]
  || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  || '',
);

// ---------------------------------------------------------------- the pages it rests on, opened once and all at the same time
export async function pages(urls) {
  const got = await Promise.all(urls.map(async (u) => {
    const name = nameOf(u);
    try {
      if (!trusted(u)) return { why: `${name}: not on the list of trusted publishers` };
      const clean = cleanUrl(u);
      if (!(await may(clean))) return { why: unreachable.has(new URL(clean).origin) ? `${name}: could not be reached` : `${name}: its robots.txt says no` };
      const r = await get(clean, 12_000), text = article(r.text), url = new URL(cleanUrl(r.url));
      if (url.protocol !== 'https:' || !trusted(url.href) || text.length < 600) return { why: `${name}: only ${text.length} letters readable` };
      const title = (metaTitle(r.text) || name).slice(0, 200);
      const at = Date.parse(r.text.match(/"datePublished"\s*:\s*"([^"]{10,40})"/)?.[1] || r.text.match(/article:published_time["'][^>]+content=["']([^"']{10,40})/i)?.[1] || '') || null;
      return { name: nameOf(url.href), title, url: url.href.slice(0, 490), text, at, official: OFFICIAL.test(url.hostname) };
    } catch (e) { return { why: `${name}: could not be opened (${e.message})` }; }
  }));
  const src = [], why = [];
  for (const x of got) if (x.why) why.push(x.why); else if (src.some((y) => y.name === x.name)) why.push(`${x.name}: listed twice`); else src.push(x);
  return { src, why };
}

function commonStoryChecks(s, story) {
  const bad = [];
  for (const l of ['en', 'hi']) if (/https?:|www\.|<[a-z/!]/i.test(story['body_' + l] + story['title_' + l] + story['summary_' + l])) bad.push(`${l}: no web addresses or code in the text`);
  // The two languages are written from the same brief, so a table that differs between them holds a slip in one of them.
  s.en.parts.forEach((p, i) => { const q = s.hi.parts[i]; (p.table?.rows || []).forEach((r, j) => { const a = numbers(r.slice(1).join(' ')), b = numbers((q.table?.rows?.[j] || []).slice(1).join(' ')); if (q.table && [...a].join() !== [...b].join()) bad.push(`Table “${one(p.heading)}”, row ${j + 1}: English says ${[...a].join(', ') || 'no figure'} and Hindi says ${[...b].join(', ') || 'no figure'}`); }); });
  for (const l of ['en', 'hi']) for (const p of s[l].parts) {
    const lost = p.table?.rows ? p.table.rows.length - Math.min(usableRows(p.table).length, ROWS) : 0;
    if (lost > 0) bad.push(`${l}: table “${one(p.heading)}” would lose ${lost} row(s). Give every column a short entry, write a multiple as a plain figure without “times”, and keep it to ${ROWS} rows`);
  }
  if (s.picture_rights && s.picture_rights !== 'ai_generated' && !photoFits(s.en.title, s.picture, s.picture_source_url)) bad.push('The photo does not seem to show anything the headline names. Use a photo of that person, place or thing, or an AI illustration marked ai_generated. If the photo does show it, say what is visible in the picture sentence with the headline’s own words');
  return bad;
}

// Offline/restricted-egress gate: enforces every rule that does not need live source fetches.
export function offlineInspect(s) {
  const bad = shapeProblems(s); if (bad.length) return { bad, fatal: true };
  if ([s.en.title, s.en.summary].some((t) => NEVER.test(t))) return { bad: ['The subject is on the leave-out list'], fatal: true };
  const blocked = s.sources.filter((u) => CI_BLOCKED.test(new URL(u).hostname));
  const readablePubs = new Set(s.sources.filter((u) => !CI_BLOCKED.test(new URL(u).hostname)).map(nameOf));
  const hasOfficial = s.sources.some((u) => OFFICIAL.test(host(u)));
  if (readablePubs.size < 2 && !hasOfficial) {
    return { bad: [`Fewer than 2 CI-readable authentic sources (${blocked.join(', ') || 'none'}). Use at least 2 from: ${CI_RELIABLE_LIST}`], fatal: true };
  }
  const story = compose({ ...s.en, slug: s.slug, tags: s.tags }, s.hi, s.section, s.sources.map((url) => ({ name: nameOf(url), title: '', url })));
  bad.push(...commonStoryChecks(s, story), ...offlineProblems(story));
  return { bad, fatal: false, story };
}

// The one check. It is plain code and takes a few seconds. desk/tool.mjs runs the same thing just before a story is sent, so a slip is mended at once.
export async function inspect(s, open = pages) {
  const bad = shapeProblems(s); if (bad.length) return { bad, fatal: true };
  const { src, why } = await open(s.sources);
  if (src.length < 2 && !src.some((x) => x.official)) return { bad: ['Fewer than two sources could be read. ' + why.join('. ')], fatal: true, src };
  if ([s.en.title, s.en.summary, ...src.map((x) => x.title)].some((t) => NEVER.test(t))) return { bad: ['The subject is on the leave-out list'], fatal: true, src };
  if (src.every((x) => x.at && Date.now() - x.at > 4 * 864e5)) bad.push('All the sources are more than four days old');
  const story = compose({ ...s.en, slug: s.slug, tags: s.tags }, s.hi, s.section, src);
  bad.push(...commonStoryChecks(s, story), ...problems(story, src), ...headline(story, src));
  return { bad, src, why, story };
}

// ---------------------------------------------------------------- the cover
export function cover(bytes, to) {
  const dim = dimensions(bytes);
  if (!dim) throw new Error('The cover is not a JPEG, PNG or WebP picture');
  const { kind: k, width: w, height: h } = dim;
  if (w < 1000 || h < 560 || w > 8000 || h > 8000) throw new Error(`The cover is ${w} by ${h}. It must be at least 1000 by 560`);
  fs.mkdirSync(to, { recursive: true });
  const f = path.join(to, 'sent');
  fs.writeFileSync(f, bytes);
  jpegs(`${k}:${f}[0]`, to);
  const small = path.join(to, '800.jpg');
  const detail = inspectImageDetail(small);
  if (fs.statSync(small).size < MIN_JPG800_BYTES || (detail.checked && detail.blank)) {
    throw new Error('The cover looks blank or like a plain color gradient. Use a real photograph or proper illustration');
  }
}
// The writer describes the cover and carries its license/credit metadata.
export const altOf = (s) => {
  const rights = RIGHTS.includes(s.picture_rights) ? s.picture_rights : 'ai_generated';
  const credit = (rights === 'ai_generated' ? (one(s.picture_credit) || 'TKS News') : one(s.picture_credit)).slice(0, 160);
  const source_url = rights === 'ai_generated' ? '' : String(s.picture_source_url || '').trim().slice(0, 490);
  const fallbackHi = rights === 'ai_generated' ? `सांकेतिक तस्वीर: ${s.hi.title}` : s.hi.title;
  return {
    alt_en: one(s.picture).slice(0, 290),
    alt_hi: one(s.picture_hi || fallbackHi).slice(0, 290),
    credit,
    rights,
    source_url,
  };
};

// ---------------------------------------------------------------- the branches
const git = (...a) => execFileSync('git', a, { maxBuffer: 20_000_000, timeout: 60_000 });
export function arrivals(now = Date.now()) {
  git('fetch', '--no-tags', '--depth=1', 'origin', ...Object.keys(KIND).map((k) => `+refs/heads/bot/${k}-*:refs/remotes/origin/bot/${k}-*`));
  const out = [];
  for (const l of git('for-each-ref', '--format=%(refname:lstrip=3) %(committerdate:unix)', 'refs/remotes/origin/bot/').toString().split('\n').filter(Boolean)) {
    const [branch, at] = l.split(' '); if (!BRANCH.test(branch) || now - at * 1000 > FRESH) continue;
    const files = git('ls-tree', '-r', '-l', '-z', `refs/remotes/origin/${branch}`, 'desk/inbox/').toString().split('\0').map((x) => x.match(/^100644 blob ([0-9a-f]{40,64})\s+(\d+)\tdesk\/inbox\/([^/]+)\/(story\.json|cover\.(?:png|jpe?g|webp))$/)).filter(Boolean);
    for (const f of files.filter((x) => x[4] === 'story.json' && SLUG.test(x[3]))) { const c = files.find((x) => x[3] === f[3] && x[4] !== 'story.json'); out.push({ branch, kind: KIND[branch.match(BRANCH)[1]], at: Number(at), slug: f[3], json: { id: f[1], size: Number(f[2]) }, cover: c && { id: c[1], size: Number(c[2]) } }); }
  }
  return out.sort((a, b) => a.at - b.at);
}
const blob = (x, max) => { if (x.size > max) throw new Error('The file is too large'); return git('cat-file', 'blob', x.id); };
const tell = (slug, line) => { log(`   ${line}`); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- **${slug}**: ${line.replace(/[<>`|]/g, ' ')}\n`); };

// With dry, it says what would happen and saves nothing.
export async function inbox(st, dry = false) {
  const sent = arrivals(), done = new Set(st.recent.map((r) => r.slug)), told = !dry && process.env.GITHUB_EVENT_NAME !== 'schedule'; let room = st.per_day - st.made;
  log(`${sent.length} stories from Antigravity in the last 40 hours, room for ${Math.max(room, 0)} more daily ones today. Your own stories do not count`);
  for (const a of sent) {
    if (done.has(a.slug)) continue; log(`\n${a.slug} (${a.branch})`); const daily = a.kind === 'daily';
    if (daily && room < 1) { tell(a.slug, 'waits, because today already has its full number of stories'); continue; }
    const t0 = Date.now();
    try {
      let s; try { s = JSON.parse(blob(a.json, MAX_JSON).toString('utf8')); } catch (e) { throw new Error('story.json could not be read: ' + e.message.slice(0, 120)); }
      s.slug = a.slug; const x = await inspect(s); if (x.fatal) throw new Error(x.bad.join('. '));
      const k = keys(x.story.title_en), twin = st.recent.find((r) => { const m = alike(keys(r.title), k); return m.n >= 4 && m.share >= 0.6; }); if (twin) throw new Error(`We already have this story: ${twin.title}`);
      x.story.slug = a.slug;
      if (dry) { let c = 'no cover sent'; try { if (a.cover) { cover(blob(a.cover, MAX_COVER), path.resolve('out', a.slug)); c = 'the cover is usable'; } } catch (e) { c = e.message; } done.add(a.slug); tell(a.slug, `DRY RUN, nothing saved. ${x.bad.length ? 'Would be kept back: ' + x.bad.join(' | ').slice(0, 900) : a.kind === 'draft' ? 'Would wait in your drafts' : 'Would be published'}. Compared with ${x.src.map((y) => y.name).join(' and ')}, ${c}. Took ${((Date.now() - t0) / 1000).toFixed(1)} seconds`); continue; }
      const dir = path.resolve('out', a.slug);
      if (!a.cover) throw new Error('No cover image was sent. Attach a real licensed photo with credits (or an explicit AI fallback)');
      cover(blob(a.cover, MAX_COVER), dir);
      const alt = altOf(s);
      const r = await rpc('story', { p: { ...x.story, kind: a.kind, hero: await upload(dir, alt), note: x.bad.length ? 'The checks kept this back. ' + x.bad.join(' | ').slice(0, 900) : '' } });
      done.add(a.slug); st.recent.push({ slug: a.slug, title: x.story.title_en }); if (daily) room--; tell(a.slug, x.bad.length ? `kept as a draft: ${x.bad.join(' | ').slice(0, 900)}` : `${r.status} after ${((Date.now() - t0) / 1000).toFixed(1)} seconds`);
    } catch (e) {
      if (e.spent) { tell(a.slug, 'waits for a cover, because none was sent. ' + e.message); if (told && Date.now() - a.at * 1000 < 30 * 60_000) await note('idle', a.slug, 'Waits for a cover. ' + e.message); continue; }
      if (/switched off|No more AI calls/.test(e.message)) { tell(a.slug, e.message); break; }
      tell(a.slug, 'not taken: ' + e.message); if (told && Date.now() - a.at * 1000 < 30 * 60_000) await note('skipped', s0(a.slug), e.message.slice(0, 480));
    }
  }
}
const s0 = (slug) => slug.replace(/-/g, ' ');
