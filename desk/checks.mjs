// The checks a story must pass before it can go out. Plain code, no AI, so a model cannot talk its way past them.

const DEV = '०१२३४५६७८९';
export const digits = (s) => String(s).replace(/[०-९]/g, (c) => DEV.indexOf(c));
const flat = (s) => digits(s).toLowerCase().normalize('NFKC').replace(/[’‘`´]/g, "'").replace(/[^\p{L}\p{M}\p{N}%₹.]+/gu, ' ').replace(/\s+/g, ' ').trim();
export const tokens = (s) => flat(s).replace(/[.%₹]/g, ' ').split(/\s+/).filter(Boolean);

// Every figure in a text, as plain numbers: "₹1,02,300", "1.02 lakh" and "५" all become comparable.
export function numbers(s) {
  const out = new Set();
  for (const m of digits(s).matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(String(Number(m[0].replace(/,/g, ''))));
  return out;
}
const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
export function missingNumbers(text, sources) {
  const have = numbers(sources); for (const t of tokens(sources)) if (t in WORDS) have.add(String(WORDS[t]));
  return [...numbers(text)].filter((n) => !have.has(n));
}

// True when the quoted words really are in the source, allowing for punctuation and spacing.
export const quoted = (quote, source) => { const q = tokens(quote).join(' '); return q.length >= 12 && (' ' + tokens(source).join(' ') + ' ').includes(' ' + q + ' '); };

// The longest run of words shared with a source. A long run means copied writing.
export function copied(text, source) {
  const a = tokens(text), b = tokens(source), at = new Map(); b.forEach((w, i) => (at.has(w) ? at.get(w).push(i) : at.set(w, [i])));
  let best = 0, where = 0, prev = new Map();
  a.forEach((w, i) => { const now = new Map(); for (const j of at.get(w) || []) { const n = (prev.get(j - 1) || 0) + 1; now.set(j, n); if (n > best) { best = n; where = i; } } prev = now; });
  return { words: best, text: a.slice(where - best + 1, where + 1).join(' ') };
}

// Capitalised names in the English text that appear in no source.
const COMMON = new Set('a an the in on at of for to by and but or if it its he she they we you this that these those his her their there here when where what who why how as is are was were be been has have had will would can could may might not no yes from with after before during under over more most many some all any each every both new now then than also only such india indian indians government officials experts key points what comes next meanwhile however although while since until because according overall january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday crore lakh rs ₹ centre center union central state states national international global world parliament lok sabha rajya minister ministry prime president chief secretary secretaries united nations association board council commission authority committee department office agency bureau bank reserve railway railways metro airport airlines police army navy air force north south east west northern southern eastern western himalayan himalayas asian european american british chinese russian african full member members chair chairman chairperson director executive unified payments interface digital public private sector service services system systems index report survey data year years quarter phase series match matches test cup trophy league championship award awards honours honors day eve festival festivals holiday winter summer monsoon republic independence budget economy finance trade market markets energy power petroleum space defence defense health education science technology climate environment supreme high upgrades billion million thousand hundred percent rupees dollars'.split(' '));
export function strangers(text, sources) {
  const have = new Set(tokens(sources)), out = new Set(), stem = (w) => w.replace(/'?s$/, ''), near = (w) => w.length > 6 && [...have].some((h) => h.startsWith(w.slice(0, 6)));   // produced, producers
  const titled = (h) => { const w = h.replace(/^#+\s*/, '').split(/\s+/).filter((x) => /^[A-Za-z]{4,}/.test(x)); return w.length > 1 && w.filter((x) => /^[A-Z]/.test(x)).length / w.length > 0.7; };   // A Heading Written Like This
  const body = String(text).replace(/^#+ .*$/gm, (h) => (titled(h) ? '' : h)).replace(/^\|.*\|\n(?=\|[ :|-]+\|$)/gm, '').replace(/^[-*]\s+\*\*[^*]{1,60}\*\*:\s*/gm, '- ');   // table headers and bold list labels are not names
  for (const s of body.replace(/^[-*\s]+/gm, '').split(/(?<=[.!?:])\s+|\n+|\||[—–]\s+|(?<=\()\s*/)) for (const m of s.replace(/[*#|]/g, ' ').matchAll(/(?<=\S\s+)[A-Z][A-Za-z'’&-]{2,}/g)) {
    for (const w of tokens(m[0])) if (!COMMON.has(w) && !have.has(w) && !have.has(stem(w)) && !have.has(w + 's') && !near(w)) out.add(w);
  }
  return [...out];
}
// A list that only repeats the paragraphs above it adds nothing for the reader.
export const repeats = (list, text) => { const words = (s) => String(s).toLowerCase().match(/[\p{L}\p{M}\p{N}.]{3,}/gu) || [], have = new Set(words(text)), all = words(list); return all.length > 0 && all.filter((w) => have.has(w)).length / all.length >= 0.7; };
// Long paragraphs are hard to read on a phone, so they are cut at the end of a sentence.
export const shorter = (p) => { if (p.split(/\s+/).length <= 55) return [p]; const parts = p.split(/(?<=[।!?]|[a-z)”"]\.)\s+(?=\S)/u), out = ['']; for (const x of parts) { if (out.at(-1) && (out.at(-1) + ' ' + x).split(/\s+/).length > 45) out.push(x); else out[out.length - 1] = (out.at(-1) + ' ' + x).trim(); } return out; };
// A reviewer's complaint counts only if the words it quotes are really in the story.
export const within = (quote, text) => { const n = (s) => (String(s ?? '').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).join(' '), q = n(String(quote ?? '').split(/\.\.\.|…/)[0]); return q.length > 2 && n(text).includes(q); };
export const hindi = (s) => { const l = String(s).replace(/[^\p{L}]/gu, ''); return l ? l.replace(/[^\u0900-\u097f]/g, '').length / l.length : 0; };

// Similar headlines, for grouping the same story from different publishers and for spotting one we already ran.
const STOP = new Set('the a an of in on at to for and or is are was were be by with from as after before over under into out up down new says say said will may can his her its their this that how why what who when india indian india’s live updates top today day year here all you your more than not no has have had amid set gets get check know'.split(' '));
export const keys = (t) => new Set(tokens(t).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ies|es|s|ing|ed)$/, '')).filter((w) => w.length > 2));
export const alike = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return { n, share: n / Math.max(1, Math.min(a.size, b.size)) }; };

const BAD = [/\bas an ai\b/i, /\blanguage model\b/i, /\bin conclusion\b/i, /\bprovided (facts|sources?)\b/i, /\bfact \d/i, /\bsource \d/i, /\[\d+\]/, /lorem ipsum/i, /https?:\/\//i, /<\/?[a-z][^>]*>/i, /\bundefined\b|\bnull\b/, /दिए गए तथ्य/, /\{|\}/];

// The headline is what most people read, so it is held to more than the rest of the story.
const SOFT = /\b(propos\w*|draft|likely|might|could|plan(s|ned|ning)?|expect(s|ed)?|set to|claim(s|ed)?|reportedly|rumou?r\w*|consider(s|ing)|mull(s|ing)?|seek(s|ing)?|eye(s|ing)?|aim(s|ing)?|target(s|ing)?)\b/i;
const SOFTER = /\b(will|would|may|to|says?|said|makers?|report(s|ed)?|according)\b/i;
export function headline(s, sources) {
  const out = [], top = `${s.title_en} . ${s.summary_en}`;
  // A main figure that only one publisher prints is often the one that is wrong.
  if (sources.length > 1 && !sources.some((x) => x.official)) { const lone = [...numbers(s.title_en)].filter((n) => sources.filter((x) => !missingNumbers(n, x.title + ' ' + x.text).length).length < 2); if (lone.length) out.push(`English title: only one source gives the figure ${lone.join(', ')}. Use a figure that two sources give, or put this one in the text and name the publisher`); }
  if (sources.length && sources.every((x) => SOFT.test(x.title)) && !SOFT.test(top) && !SOFTER.test(top)) out.push(`English title: the sources call this a plan or a claim (“${sources[0].title.slice(0, 90)}”), so the title or summary must say so too`);
  return out;
}

// Checks that need no fetched source pages (safe to enforce even when the local VM is offline).
export function offlineProblems(s) {
  const out = [], en = [s.title_en, s.summary_en, s.body_en].join('\n'), hi = [s.title_hi, s.summary_hi, s.body_hi].join('\n');
  for (const [l, t] of [['English', en], ['Hindi', hi]]) {
    for (const b of BAD) if (b.test(t)) out.push(`${l}: wording that does not belong in a story (${String(t.match(b)[0]).slice(0, 30)})`);
    const body = l === 'English' ? s.body_en : s.body_hi, w = tokens(body).length;
    if (w < 170 || w > 1100) out.push(`${l}: the story has ${w} words`);
    if ((body.match(/^## /gm) || []).length < 3 || (body.match(/^- /gm) || []).length < 3) out.push(`${l}: headings or key points are missing`);
  }
  const count = `${s.title_en} . ${s.summary_en} . ${s.body_en}`.match(/\b(two|three|four|five|six|[2-6])[ -](T20I?s?|ODI|Test|T20 International|one-day)(?: international)? series\b/i); if (count) out.push(`English: “${count[0]}” reads as several series, write “${count[1]}-match ${count[2]} series”`);
  if (/\b(crore|lakh|rs|rupees|million|billion|according)\b/i.test(hi)) out.push('Hindi: units or words left in English (write ₹ and करोड़, लाख, मिलियन, बिलियन)');
  if (hindi(s.title_hi) < 0.5 || hindi(s.body_hi) < 0.72) out.push('Hindi: too much of the text is not in Hindi');
  if (s.title_en.length < 25 || s.title_en.length > 120 || s.title_hi.length < 20 || s.title_hi.length > 130) out.push('A headline is too short or too long');
  if (s.summary_en.length < 50 || s.summary_en.length > 330 || s.summary_hi.length < 40 || s.summary_hi.length > 330) out.push('A summary is too short or too long');
  const off = missingNumbers(`${s.title_hi} . ${s.summary_hi}`, en); if (off.length) out.push(`Hindi title or summary: figures that the English does not have: ${off.join(', ')}`);
  return out;
}

// A real photograph has to show something the headline names. A script cannot see the picture, so it compares the headline
// with the sentence that describes it and with the photo's own file name.
const PLAIN = new Set('the and for with from into over after under new more than old clear open top view photo file drive drives driving india indian year day first next will can has have its his her their this that are was were been being all out off per says said set get gets government'.split(' '));
const stem = (w) => w.replace(/'s$/, '').replace(/(ing|ies|es|ed|s)$/, '').replace(/e$/, '');
export function photoFits(title, described, url = '') {
  let file = String(url).split('/').pop() || ''; try { file = decodeURIComponent(file); } catch { /* keep it as it is */ }
  const text = `${described} . ${file.replace(/^File:/, '').replace(/[_.,()-]+/g, ' ')}`, have = new Set(tokens(text).map(stem));
  const caps = String(text).split(/[.,;:]/).map((part) => part.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join(''));
  const words = String(title).replace(/[’']s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const names = words.filter((w) => /^[A-Z]/.test(w) && w.length > 1 && !COMMON.has(w.toLowerCase()) && !PLAIN.has(w.toLowerCase()));
  if (!names.length) return true;
  if (names.some((n) => have.has(stem(n.toLowerCase())) || (/^[A-Z]{3,}$/.test(n) && caps.some((c) => c.includes(n))))) return true;
  return tokens(title).some((w) => w.length > 2 && !PLAIN.has(w) && !COMMON.has(w) && have.has(stem(w)));
}

// Everything wrong with a finished story. An empty list means it passes.
export function problems(s, sources) {
  const all = sources.map((x) => x.name + ' ' + x.title + ' ' + x.text).join('\n'), out = [], en = [s.title_en, s.summary_en, s.body_en].join('\n'), hi = [s.title_hi, s.summary_hi, s.body_hi].join('\n');
  for (const [l, t] of [['English', en], ['Hindi', hi]]) {
    const n = missingNumbers(t.replace(/^\d+\. /gm, ''), all); if (n.length) out.push(`${l}: figures not in the sources: ${n.slice(0, 6).join(', ')}`);
  }
  out.push(...offlineProblems(s));
  const who = strangers(en, all); if (who.length) out.push(`English: names not in the sources: ${who.slice(0, 6).join(', ')}`);
  for (const x of sources) { const c = copied(en.replace(/[“"][^”"]{0,400}[”"]/g, ' . '), x.text); if (c.words > 12) out.push(`English: too close to ${x.name}: “${c.text.slice(0, 120)}”`); }
  return out;
}
