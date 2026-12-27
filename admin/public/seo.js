// What the SEO tab knows. Plain rules, no AI: it reads a story and says what would help readers find it on Google.
// "fix" means something Google or readers need is missing. "tip" means the story works, and this would make it stronger.
import { parse, plain, words, heads } from './story.js';

export const SITE = 'https://news.thekisanstore.in';
export const address = (slug, l) => `${SITE}${l === 'en' ? '/en' : ''}/news/${slug}/`;
export const slugOf = (url) => String(url).match(/^https:\/\/news\.thekisanstore\.in(?:\/en)?\/news\/([a-z0-9-]+)\/(?:[#?].*)?$/)?.[1] || null;
export const LANG = { hi: 'Hindi', en: 'English' };
const SEEN = 60;   // about how many letters of a headline Google shows on a phone or computer before it cuts the rest
const has = (a, l) => !!(a['title_' + l] && a['summary_' + l] && a['body_' + l]);
const size = (s) => [...new Intl.Segmenter('hi', { granularity: 'grapheme' }).segment(String(s || ''))].length;
export const cut = (s, n) => { const g = [...new Intl.Segmenter('hi', { granularity: 'grapheme' }).segment(String(s || ''))].map((x) => x.segment); if (g.length <= n) return g.join(''); const t = g.slice(0, n).join(''); return t.slice(0, Math.max(t.lastIndexOf(' '), n / 2)).trim() + ' …'; };

// ---------------------------------------------------------------- which stories belong together
const flat = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[’‘`´']s?\b/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const COMMON = new Set('the and for from with after before over under into out new says said say will may can has have had not its his her their this that how why what who when are was were first last one two day days year years india indian world viral video news good top uses use sets set make made more than ahead against की का के को में से पर ने और है हैं था थी थे कि यह वह एक दो तक बाद पहले नया नई नए भारत भारतीय साल दिन कहा वायरल वीडियो ख़बर खबर लिए साथ'.normalize('NFKC').split(' '));
const keys = (s) => new Set(flat(s).split(' ').filter((w) => w.length > 2 && !COMMON.has(w)));
const shared = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
const tags = (a) => new Set((a.tags || []).map(flat).filter((t) => t && !COMMON.has(t)));
export function closeness(a, b) {
  const t = shared(tags(a), tags(b)), en = [keys(a.title_en), keys(b.title_en)], hi = [keys(a.title_hi), keys(b.title_hi)], n = Math.max(shared(...en), shared(...hi));
  const same = [en, hi].some(([x, y]) => { const s = shared(x, y); return s >= 4 && s / Math.min(x.size, y.size) >= 0.6; });
  return { score: t * 2 + n, same };
}
export const related = (a, all) => all.filter((b) => b.slug !== a.slug).map((b) => ({ b, ...closeness(a, b) })).filter((x) => x.score >= 3).sort((x, y) => y.score - x.score).slice(0, 3);
const linked = (body) => { const out = new Set(), walk = (ns) => { for (const n of ns) if (typeof n === 'object') { if (n.t === 'a') { const s = slugOf(n.href); if (s) out.add(s); } walk(n.c || []); } }; for (const b of parse(body)) walk(b.c || (b.items || b.rows?.flat() || []).flat()); return out; };

// Puts a "read also" line before the second heading that is not the key points, or at the end of a short story.
export function addLink(body, l, to) {
  if (!to['title_' + l] || linked(body).has(to.slug)) return body;
  const line = `${l === 'hi' ? '**यह भी पढ़ें:**' : '**Read also:**'} [${to['title_' + l].replace(/[[\]\n]/g, ' ')}](${address(to.slug, l)})`, h = heads(body);
  if (h.length < 2) return body.trimEnd() + '\n\n' + line;
  let n = 0; const parts = body.replace(/\r/g, '').split(/\n[ \t]*\n/), at = parts.findIndex((p) => p.trim().startsWith('## ') && plain(parse(p)[0]?.c || []) === h[1].text && ++n === 1);
  return at < 1 ? body.trimEnd() + '\n\n' + line : [...parts.slice(0, at), line, ...parts.slice(at)].join('\n\n');
}

// ---------------------------------------------------------------- one story
// `all` is the list of live stories, `pics` the picture library by id. Leave either out when it is not known.
export function check(a, { all = [], pics = null } = {}) {
  const out = [], add = (level, text, how, more = {}) => out.push({ level, text, how, ...more }), full = ['hi', 'en'].filter((l) => has(a, l));
  for (const l of ['hi', 'en']) if (!has(a, l)) add('fix', `The ${LANG[l]} version is not complete`, `It needs a headline, a summary and the full story. Without them there is no ${LANG[l]} page for Google to show.`);
  for (const l of full) {
    const title = a['title_' + l], sum = a['summary_' + l], body = a['body_' + l], n = words(body).split(/\s+/).filter(Boolean).length, L = LANG[l];
    const mine = (a.tags || []).filter((t) => (l === 'hi' ? /[\u0900-\u097f]/.test(t) || flat(title).includes(flat(t)) : !/[\u0900-\u097f]/.test(t))), start = flat([...title].slice(0, SEEN).join(''));
    if (mine.length && !mine.some((t) => flat(t).split(' ').some((w) => w.length > 2 && start.includes(w)))) add('tip', `The ${L} headline does not start with the subject`, `Google cuts a headline after about ${SEEN} letters. Put the name people would search for near the start.`);
    if (size(title) > 90) add('tip', `The ${L} headline is long (${size(title)} letters)`, `Google shows about ${SEEN}. Shorten it, or make sure the first ${SEEN} make sense alone.`);
    if (size(title) < 20) add('tip', `The ${L} headline is very short`, 'Say who did what, so that people and Google know what the story is about.');
    if (size(sum) < 50) add('tip', `The ${L} summary is very short`, 'Google often shows it under the headline. One or two full sentences give a reason to open the story.');
    if (flat(sum) === flat(title)) add('fix', `The ${L} summary only repeats the headline`, 'Add the next most useful fact in its place.');
    if (n < 120) add('fix', `The ${L} story has only ${n} words`, 'A page this short rarely answers what people search for. Add what the sources say, never filler.');
    else if (n > 250 && !heads(body).length) add('tip', `The ${L} story has no headings`, 'Headings help readers find their answer, and Google can link to a part of the page.');
    if (/!{2,}|shocking|you won.t believe|चौंक जाएंगे|यकीन नहीं करेंगे|उड़ जाएंगे होश/i.test(title.normalize('NFKC'))) add('fix', `The ${L} headline sounds like clickbait`, 'Google Discover asks for headlines that do not hold back or exaggerate. Say plainly what happened.');
  }
  const m = pics && pics.get(a.hero);
  if (!a.hero) add('fix', 'There is no main picture', 'Discover and the big news cards need one.');
  else if (m) { if (m.width < 1200) add('fix', `The picture is only ${m.width} dots wide`, 'Google asks for at least 1200 for its large cards. Upload a bigger one.');
    for (const l of full) if (!m['alt_' + l]) add('tip', `The picture has no ${LANG[l]} description`, 'It tells Google Images, and people who cannot see it, what the picture shows.'); }
  if (!(a.sources || []).length) add('fix', 'No source is listed', 'A story cannot go live without one.'); else if (a.sources.length < 2) add('tip', 'Only one source is listed', 'A second source makes the story safer and easier to trust.');
  if ((a.tags || []).length < 3) add('tip', 'There are fewer than 3 tags', 'Tags tie this story to others on the same subject.');
  else if (has(a, 'hi') && !a.tags.some((t) => /[\u0900-\u097f]/.test(t))) add('tip', 'There is no Hindi tag', 'Add the main name in Hindi as well, since many readers search in Hindi.');
  const near = related(a, all), twin = near.find((x) => x.same), links = full.length ? new Set(full.flatMap((l) => [...linked(a['body_' + l])])) : new Set();
  if (twin) add('tip', 'Another live story is about almost the same thing', `“${twin.b.title_en || twin.b.title_hi}”. Two pages on one subject compete with each other. Next time, update the first one with the new facts.`, { open: twin.b.id });
  const to = near.filter((x) => !x.same && !links.has(x.b.slug))[0]?.b;
  if (to && !near.some((x) => links.has(x.b.slug))) add('tip', 'It does not link to your related story', `“${to.title_en || to.title_hi}”. A link inside the text helps readers go on and helps Google see that the two belong together.`, { link: to.slug });
  return out.sort((x, y) => (x.level === y.level ? 0 : x.level === 'fix' ? -1 : 1));
}

// ---------------------------------------------------------------- what Google's numbers say
const sum = (rows) => { const c = rows.reduce((n, r) => n + r.clicks, 0), i = rows.reduce((n, r) => n + r.impressions, 0); return { clicks: c, shown: i, place: i ? rows.reduce((n, r) => n + (r.position || 0) * r.impressions, 0) / i : null }; };
// Two equal stretches of days, the newest last. Days with nothing are missing from what Google sends.
export const totals = (days, from) => ({ now: sum(days.filter((d) => d.keys[0] >= from)), before: sum(days.filter((d) => d.keys[0] < from)) });

// At most three jobs, the ones most likely to bring readers. One job per story.
export function jobs(stories, found, google) {
  const out = [], by = new Map(stories.map((a) => [a.slug, a])), put = (slug, j) => { if (by.has(slug) && !out.some((x) => x.a.slug === slug)) out.push({ a: by.get(slug), ...j }); };
  if (google) {
    const near = google.queries.filter((r) => r.position > 3.5 && r.position <= 20 && r.impressions >= 20).map((r) => ({ w: r.impressions, slug: slugOf(r.keys[0]), text: `People who search “${r.keys[1]}” see this story at place ${Math.round(r.position)}`, how: 'Answer that search in the first paragraph or in a heading, using what the sources say. A small push here can bring it to the top.' }));
    const dull = google.pages.filter((r) => r.position <= 10 && r.impressions >= 100 && r.ctr < 0.015).map((r) => ({ w: r.impressions, slug: slugOf(r.keys[0]), text: `Google showed this story ${Math.round(r.impressions)} times and ${r.clicks ? Math.round(r.clicks) : 'nobody'} opened it`, how: 'Write a clearer headline and summary. Say plainly what the reader will learn.' }));
    for (const j of [...near, ...dull].filter((x) => x.slug).sort((p, q) => q.w - p.w)) if (out.length < 3) put(j.slug, j);
  }
  const rest = stories.filter((a) => found.get(a.slug)?.length).map((a) => ({ a, f: found.get(a.slug) })).sort((p, q) => q.f.filter((x) => x.level === 'fix').length - p.f.filter((x) => x.level === 'fix').length || !!q.f.find((x) => x.link) - !!p.f.find((x) => x.link) || String(q.a.publish_at).localeCompare(String(p.a.publish_at)));
  for (const { a, f } of rest) if (out.length < 3) { const x = f[0].level === 'fix' ? f[0] : f.find((y) => y.link) || f[0]; put(a.slug, x); }
  return out;
}
