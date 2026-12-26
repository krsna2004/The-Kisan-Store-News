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
async function request(method, path, body, raw) {
  await new Promise((z) => setTimeout(z, 120)); let m;
  if (path === '/state') return { step: 'in', name: 'Demo owner', email: 'owner@example.com', role: 'owner', instant: false };
  if (path === '/security') return { events: [{ at: Date.now() - 36e5, kind: 'wrong password', email: 'someone@example.com', net: '203.0.113.0/24', agent: '' }], sessions: [{ email: 'owner@example.com', seen: Date.now(), agent: navigator.userAgent, net: '198.51.100.0/24' }] };
  if ((m = path.match(/^\/media\/(.+)\/(\d+)\.jpg$/))) { demo.files[m[1]] = URL.createObjectURL(new Blob([raw], { type: 'image/jpeg' })); return { ok: true }; }
  if ((m = path.match(/^\/call\/(\w+)$/))) return structuredClone(demo.calls[m[1]](structuredClone(body || {})) ?? null);
  throw new ApiError('This works in the real panel, not in the preview');
}
const pictureUrl = (i) => demo.files[i] || window.DEMO_PICS[i] || '';
