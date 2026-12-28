// How the For you page orders stories. Plain sums, no AI, and it runs only in the reader's own browser.
// The builder puts this file in front of site.js; the tests import it by itself.
// A day here is a whole number of days since 1970. A story is { id, s: section, t: [topics], g: [tags], at: milliseconds, e: place in the editor's trending list or 0 }.
export const HALF_LIFE = 14, KEEP_READ = 200, KEEP_FEATURES = 300, IDLE_DAYS = 90, CHOSEN = 5;
export const today = (now) => Math.floor(now / 864e5);
export const fade = (w, days) => w * 2 ** (-Math.max(0, days) / HALF_LIFE);
export const blank = (arm, day) => ({ v: 1, arm, since: day, used: day, f: {}, read: [], sec: {} });

// What was saved, or null when it is missing, damaged, or unused for IDLE_DAYS (then it is thrown away).
export function readProfile(text, day) {
  let p; try { p = JSON.parse(text); } catch { return null; }
  if (!p || p.v !== 1 || !['on', 'hold'].includes(p.arm) || typeof p.f !== 'object' || !p.f || !Array.isArray(p.read) || typeof p.sec !== 'object' || !p.sec) return null;
  return day - p.used > IDLE_DAYS ? null : p;
}

const features = (s) => [['s:' + s.s, 1], ...s.t.map((x) => ['t:' + x, 1]), ...s.g.map((x) => ['g:' + x, 0.5])];
function add(p, story, points, day) {
  for (const [k, share] of features(story)) { const [w, d] = p.f[k] || [0, day]; p.f[k] = [Math.round((fade(w, day - d) + points * share) * 1000) / 1000, day]; }
  const keys = Object.keys(p.f);
  if (keys.length > KEEP_FEATURES) for (const k of keys.sort((a, b) => fade(p.f[b][0], day - p.f[b][1]) - fade(p.f[a][0], day - p.f[a][1])).slice(KEEP_FEATURES)) delete p.f[k];
}

// level: 1 opened (stayed 10 seconds), 2 read part of it, 3 read most of it. Each story earns a level once.
const WORTH = [0, 1, 2.5, 4];
export function note(p, story, level, day) {
  if (p.arm !== 'on') return p;
  let row = p.read.find((r) => r[0] === story.id);
  if (!row) { row = [story.id, 0, 0]; p.read.push(row); if (p.read.length > KEEP_READ) p.read.splice(0, p.read.length - KEEP_READ); }
  if (level > row[1]) { add(p, story, WORTH[level] - WORTH[row[1]], day); row[1] = level; }
  p.sec[story.s] = day; p.used = day; return p;
}
export function noteShare(p, story, day) {
  if (p.arm !== 'on') return p;
  note(p, story, 1, day);
  const row = p.read.find((r) => r[0] === story.id);
  if (!row[2]) { add(p, story, 4, day); row[2] = 1; }
  return p;
}

// Each kind of feature is measured against the reader's own strongest one of that kind, so every part is 0 to 1.
function weights(p, chosen, day) {
  const w = {}, max = { s: 0, t: 0, g: 0 };
  for (const [k, [v, d]] of Object.entries(p?.f || {})) w[k] = fade(v, day - d);
  for (const s of chosen) w['s:' + s] = (w['s:' + s] || 0) + CHOSEN;
  for (const [k, v] of Object.entries(w)) max[k[0]] = Math.max(max[k[0]], v);
  return (kind, name) => (max[kind] ? (w[kind + ':' + name] || 0) / max[kind] : 0);
}
export const confidence = (p, chosen) => (chosen.size ? 1 : Math.min(1, (p?.read.length || 0) / 8));
export function scorer(p, chosen, now) {
  const at = weights(p, chosen, today(now)), sure = confidence(p, chosen);
  return (s) => {
    const best = Math.max(0, ...s.t.map((x) => at('t', x))), tags = s.g.map((x) => at('g', x)).sort((a, b) => b - a);
    const match = 0.5 * best + 0.3 * at('s', s.s) + 0.2 * (((tags[0] || 0) + (tags[1] || 0)) / 2);
    return 0.55 * sure * match + 0.35 * 2 ** (-Math.max(0, now - s.at) / 864e5) + 0.1 * (s.e ? 1 : 0);
  };
}

// Of every ten places: 7 by score, 2 from the editor's trending list, 1 from a section not opened for 14 days.
const PATTERN = ['score', 'score', 'trend', 'score', 'score', 'new', 'score', 'score', 'trend', 'score'];
const subject = (s) => s.t[0] || s.s;

// The order of the For you page. Returns ids; an id that is left out has been read already.
//   p: the saved profile or null. chosen: a Set of sections the reader picked. The stories come newest first.
export function order(stories, p, chosen, now) {
  const newest = [...stories];
  // Not turned on (or in the comparison group): chosen sections first, then newest. Nothing about reading is used.
  if (!p || p.arm !== 'on') return newest.sort((a, b) => chosen.has(b.s) - chosen.has(a.s) || b.at - a.at).map((s) => s.id);
  const read = new Set(p.read.map((r) => r[0])), unread = newest.filter((s) => !read.has(s.id));
  if (!confidence(p, chosen)) return unread.sort((a, b) => b.at - a.at).map((s) => s.id);
  const score = scorer(p, chosen, now), day = today(now);
  const picks = unread.filter((s) => s.e).sort((a, b) => a.e - b.e), latest = [...unread].sort((a, b) => b.at - a.at);
  const pools = { score: [...unread].sort((a, b) => score(b) - score(a) || b.at - a.at), trend: picks.length ? picks : latest, new: unread.filter((s) => !(day - p.sec[s.s] < 14)).sort((a, b) => b.at - a.at) };
  const out = [], used = new Set();
  while (out.length < unread.length) {
    // no more than two stories on one subject in a row, unless nothing else is left
    const [x, y] = out.slice(-2), crowded = out.length > 1 && subject(x) === subject(y) ? subject(x) : null, fits = (s) => !used.has(s) && subject(s) !== crowded;
    const next = pools[PATTERN[out.length % 10]].find(fits) || pools.score.find(fits) || pools.score.find((s) => !used.has(s));
    out.push(next); used.add(next);
  }
  return out.map((s) => s.id);
}
