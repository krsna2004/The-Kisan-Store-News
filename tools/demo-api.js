// Stands in for the real backend in the private preview. Everything stays in this page and is lost on reload.
class ApiError extends Error { constructor(message, code, status) { super(message); this.code = code; this.status = status; } }
const demo = (() => {
  const F = window.DEMO, now = () => new Date().toISOString(), id = () => crypto.randomUUID(), pics = F.media.map((m) => ({ ...m, by: 'Demo', created_at: now() }));
  const st = ['published', 'published', 'review', 'draft', 'scheduled', 'published', 'published', 'draft', 'published', 'published', 'published', 'published'];
  const rows = F.articles.map((a, i) => ({ ...a, id: id(), is_sample: false, status: st[i], version: 1, author: i % 3 ? 'Demo writer' : 'Demo owner', review_note: '', updated_at: a.published_at, live: ['published', 'scheduled'].includes(st[i]), publish_at: st[i] === 'scheduled' ? new Date(Date.now() + 864e5).toISOString() : st[i] === 'published' ? a.published_at : null, revs: [] }));
  const front = structuredClone(F.front), settings = { ...F.settings }, sections = F.sections.map((s, i) => ({ ...s, position: i + 1, active: true })), log = [{ at: now(), actor_name: 'Demo owner', action: 'signed.in', target: '' }];
  const staff = [{ id: id(), email: 'owner@example.com', name_en: 'Demo owner', role: 'owner', active: true, joined: true, second_step: true, last_sign_in: now() }, { id: id(), email: 'writer@example.com', name_en: 'Demo writer', role: 'writer', active: true, joined: true, second_step: true, last_sign_in: now() }];
  const find = (i) => rows.find((r) => r.id === i), note = (action, target) => log.unshift({ at: now(), actor_name: 'Demo owner', action, target }), files = {};
  const calls = {
    settings_get: () => ({ settings, sections, last_backup: null }),
    article_list: ({ p_status: s = 'all', p_query: q = '' }) => rows.filter((r) => (s === 'trash' ? r.bin : !r.bin) && (['all', 'trash'].includes(s) || r.status === s) && (r.title_hi + r.title_en).toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    article_get: ({ p_id }) => ({ ...structuredClone(find(p_id)), can_edit: true, revisions: find(p_id).revs.map((r, i) => ({ id: p_id + '|' + i, action: 'save', at: r.at, by: 'Demo owner' })).reverse() }),
    revision_get: ({ p_id }) => { const [a, i] = p_id.split('|'); return find(a).revs[i].v; },
    article_save: ({ p_id, p }) => { if (!p.title_hi && !p.title_en) throw new ApiError('Give the story a headline first'); let r = find(p_id); if (!r) { r = { id: id(), status: 'draft', version: 0, author: 'Demo owner', revs: [], review_note: '', live: false, publish_at: null }; rows.push(r); } Object.assign(r, structuredClone(p), { version: r.version + 1, updated_at: now(), changed_since_live: r.live }); r.revs.push({ at: now(), v: structuredClone(p) }); return structuredClone(r); },
    article_move: ({ p_id, p_to, p_opts: o = {} }) => { const r = find(p_id); if (p_to === 'publish') { if (r.is_sample) throw new ApiError('Sample stories can never be published'); if (!r.sources.length) throw new ApiError('Add at least one source before publishing'); r.publish_at = o.publish_at || now(); r.status = o.publish_at ? 'scheduled' : 'published'; r.live = true; r.changed_since_live = false; } else if (p_to === 'unpublish') { r.status = 'unpublished'; r.live = false; } else if (p_to === 'trash') r.bin = true; else if (p_to === 'untrash') r.bin = false; else { r.status = p_to; r.review_note = o.note || ''; } r.version++; r.updated_at = now(); note('story.' + p_to, r.slug); return r; },
    front_get: () => ({ ...front, live: rows.filter((r) => r.live && r.status === 'published').map((r) => ({ slug: r.slug, title_hi: r.title_hi, title_en: r.title_en, section: r.section, hero: r.hero, published_at: r.publish_at })) }), front_save: ({ p }) => { Object.assign(front, structuredClone(p)); note('front.changed', ''); },
    media_list: () => [...pics].reverse(), media_add: ({ p }) => { const m = { ...p, by: 'Demo owner' }; pics.push(m); return m; }, media_remove: ({ p_id }) => { pics.splice(pics.findIndex((m) => m.id === p_id), 1); },
    staff_list: () => staff, staff_invite: ({ p_email, p_name, p_role }) => { staff.push({ id: id(), email: p_email, name_en: p_name, role: p_role, active: true, joined: false }); return { email: p_email, token: 'demo-link-that-does-not-work-anywhere-0000000' }; }, staff_set: ({ p_id, p }) => { Object.assign(staff.find((s) => s.id === p_id), p); },
    settings_save: ({ p }) => Object.assign(settings, p), section_save: ({ p_slug, p }) => { Object.assign(sections.find((s) => s.slug === p_slug), p); }, audit_list: () => log, audit_check: () => ({ entries: log.length, first_bad: null }), backup_make: () => { throw new ApiError('The preview has nothing to back up. The real panel downloads a file here'); },
  };
  return { calls, files, pics };
})();
// Made-up answers for the SEO tab, so that its numbers can be seen before Google is connected.
function demoSeo(path) {
  const S = 'https://news.thekisanstore.in', live = demo.calls.article_list({ p_status: 'published' }), url = (a, l) => `${S}${l === 'en' ? '/en' : ''}/news/${a.slug}/`, day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), row = (keys, impressions, clicks, position) => ({ keys, impressions, clicks, position, ctr: clicks / impressions });
  if (path === '/seo/live') return { reached: true, robots: true, sitemap: true, listed: live.map((a) => a.slug), news: true, fresh: live.map((a) => a.slug) };
  if (path.startsWith('/seo/page/')) return { data: ['hi', 'en'].map((l) => ({ l, status: 200, address: true, hidden: false, pair: true, label: true })) };
  if (path.startsWith('/seo/inspect/')) return { data: [{ l: 'hi', in: true, says: 'Submitted and indexed', seen: new Date(Date.now() - 864e5).toISOString() }, { l: 'en', in: false, says: 'Discovered, currently not indexed', seen: null }] };
  const pages = live.slice(0, 8).map((a, i) => row([url(a, i % 2 ? 'en' : 'hi')], 640 - i * 70, i === 1 ? 3 : 40 - i * 4, 4 + i)), queries = live.slice(0, 8).map((a, i) => row([url(a, i % 2 ? 'en' : 'hi'), (a.tags[0] || a.title_en.split(' ').slice(0, 3).join(' ')).toLowerCase()], 210 - i * 22, 14 - i, 5 + i));
  return { connected: true, from: day(30), end: day(3), days: Array.from({ length: 56 }, (_, i) => row([day(58 - i)], 6 + i * 2, Math.floor(i / 9), 24 - i / 5)), pages, queries, discover: live.slice(0, 3).map((a, i) => row([url(a, 'hi')], 380 - i * 90, 20 - i * 5)) };
}
async function request(method, path, body, raw) {
  await new Promise((z) => setTimeout(z, 120)); let m;
  if (path === '/state') return { step: 'in', name: 'Demo owner', email: 'owner@example.com', role: 'owner', instant: false };
  if (path === '/security') return { events: [{ at: Date.now() - 36e5, kind: 'wrong password', email: 'someone@example.com', net: '203.0.113.0/24', agent: '' }], sessions: [{ email: 'owner@example.com', seen: Date.now(), agent: navigator.userAgent, net: '198.51.100.0/24' }] };
  // Auto fix in the demo: a stand-in for Gemini that adds one tag, so that the list of changes and Undo can be seen.
  if (path === '/seo/fix') { const s = demo.calls.article_get({ p_id: body.id }), tags = [...s.tags, 'डेमो'].slice(-8), p = Object.fromEntries(['slug', 'section', 'title_hi', 'title_en', 'summary_hi', 'summary_en', 'body_hi', 'body_en', 'hero', 'sources', 'breaking', 'is_sample'].map((k) => [k, s[k]]));
    const saved = demo.calls.article_save({ p_id: s.id, p_version: s.version, p: { ...p, tags } }); demo.calls.article_move({ p_id: s.id, p_version: saved.version, p_to: 'publish', p_opts: {} });
    return { changed: [{ field: 'tags', was: s.tags, now: tags }], refused: [], version: demo.calls.article_get({ p_id: body.id }).version }; }
  if (path.startsWith('/seo/')) return demoSeo(path);
  if (path === '/readers') { const arms = { on: 14, hold: 3, off: 83 }, rows = []; for (let i = 0; i < 7; i++) { const day = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); for (const [arm, w] of Object.entries(arms)) for (const [k, f] of Object.entries({ visits: 1, back_day: 0.14, back_week: 0.09, opens: 1.4, reads: 0.6 })) rows.push({ day, arm, k, n: Math.round(w * f * (arm === 'on' ? 1.1 : 1) * (7 - i) / 3) }); } return { rows }; }
  if ((m = path.match(/^\/media\/(.+)\/(\d+)\.jpg$/))) { demo.files[m[1]] = URL.createObjectURL(new Blob([raw], { type: 'image/jpeg' })); return { ok: true }; }
  if ((m = path.match(/^\/call\/(\w+)$/))) return structuredClone(demo.calls[m[1]](structuredClone(body || {})) ?? null);
  throw new ApiError('This works in the real panel, not in the preview');
}
const pictureUrl = (i) => demo.files[i] || window.DEMO_PICS[i] || '';
