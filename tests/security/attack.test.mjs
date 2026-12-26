import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { Browser, direct, directSignIn, sql, sqlFails, totp, claims, sign, jpeg, newIp, WORKER, startIssuer, pass } from './lib.mjs';
await startIssuer(); const builder = (p) => new Browser().go(p, { headers: { authorization: pass() } });

const P = { owner: 'Blue-tractor-91-lamp', editor: 'Quiet_Monsoon_44_gate', writer: 'Seven!Neem!Trees!22', writer2: 'Copper~kettle~58~sky' };
const owner = new Browser(), editor = new Browser(), writer = new Browser(), writer2 = new Browser();
const story = (o = {}) => ({ slug: 'test-' + crypto.randomBytes(4).toString('hex'), section: 'india', title_en: 'Headline', summary_en: 'Summary', body_en: 'Body', title_hi: '', summary_hi: '', body_hi: '', hero: null, tags: [], sources: [{ title: 'S', url: 'https://example.com/a' }], breaking: false, is_sample: false, ...o });
const save = (b, o, id = null, v = null) => b.call('article_save', { p_id: id, p_version: v, p: story(o) });
const move = (b, a, to, opts = {}) => b.call('article_move', { p_id: a.id, p_version: a.version, p_to: to, p_opts: opts });
const RPC = ['article_save', 'article_list', 'article_get', 'article_move', 'revision_get', 'media_add', 'media_list', 'media_remove', 'staff_list', 'staff_invite', 'staff_set', 'settings_get', 'settings_save', 'section_save', 'front_get', 'front_save', 'audit_list', 'audit_check', 'backup_make', 'signed_in', 'whoami'];
const ID = '00000000-0000-4000-8000-000000000000';
const ARGS = { front_save: { p: {} }, article_save: { p_id: null, p_version: null, p: story() }, article_get: { p_id: ID }, article_move: { p_id: ID, p_version: 1, p_to: 'publish', p_opts: {} }, revision_get: { p_id: 1 }, media_add: { p: { id: ID } }, media_remove: { p_id: ID }, staff_invite: { p_email: 'x@y.zz', p_name: 'x', p_role: 'owner' }, staff_set: { p_id: ID, p: {} }, settings_save: { p: {} }, section_save: { p_slug: 'x1', p: {} } };

test('sign-up is closed', async (t) => {
  await t.test('no invite', async () => { const r = await direct('/auth/v1/signup', { body: { email: 'evil@test.local', password: 'Password-1234-x' } }); assert.notEqual(r.status, 200); });
  await t.test('made-up invite', async () => { const r = await direct('/auth/v1/signup', { body: { email: 'evil@test.local', password: 'Password-1234-x', data: { invite: 'A'.repeat(43) } } }); assert.notEqual(r.status, 200); });
  await t.test('anonymous account', async () => { const r = await direct('/auth/v1/signup', { body: {} }); assert.notEqual(r.status, 200); });
  const inv = sql(`select news.owner_setup('owner@test.local','Asha Owner')`);
  await t.test("someone else's invite with a different email", async () => { const r = await direct('/auth/v1/signup', { body: { email: 'evil@test.local', password: 'Password-1234-x', data: { invite: inv } } }); assert.notEqual(r.status, 200); });
  await t.test('expired invite', async () => { sql(`update news.invites set expires_at = now() - interval '1 minute'`); const r = await owner.post('/join', { invite: inv, email: 'owner@test.local', password: P.owner }); assert.equal(r.status, 400); });
  await t.test('weak passwords refused', async () => { for (const password of ['short', 'aaaaaaaaaaaaaaa', 'owner-owner-owner']) assert.equal((await new Browser().post('/join', { invite: inv, email: 'owner@test.local', password })).status, 400); });
  assert.equal(sql('select count(*) from auth.users'), '0');
});

test('real accounts work', async () => {
  const inv = sql(`select news.owner_setup('owner@test.local','Asha Owner')`);
  const r = await owner.join(inv, 'owner@test.local', P.owner); assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await owner.go('/api/state')).data.role, 'owner');
  assert.equal(sql(`select raw_user_meta_data ? 'invite' from auth.users`), 'f');
  assert.notEqual((await new Browser().post('/join', { invite: inv, email: 'owner@test.local', password: P.owner })).status, 200, 'an invite works once');
  for (const [b, role, email] of [[editor, 'editor', 'editor@test.local'], [writer, 'writer', 'writer@test.local'], [writer2, 'writer', 'writer2@test.local']]) {
    const i = await owner.call('staff_invite', { p_email: email, p_name: role, p_role: role }); assert.equal(i.status, 200, JSON.stringify(i.data));
    const j = await b.join(i.data.token, email, email.startsWith('writer2') ? P.writer2 : P[role]); assert.equal(j.status, 200, JSON.stringify(j.data));
  }
});

test('the database, attacked directly with its public key', async (t) => {
  await t.test('no table is readable or writable', async () => {
    for (const name of ['staff', 'articles', 'publications', 'audit', 'invites', 'media', 'settings', 'revisions']) for (const h of [{}, { 'accept-profile': 'news' }]) {
      const r = await direct(`/rest/v1/${name}?select=*`, { method: 'GET', headers: h }); assert.ok(r.status >= 400, name); }
    const w = await direct('/rest/v1/staff', { headers: { 'content-profile': 'news' }, body: { email: 'evil@x.yy', name_en: 'e', role: 'owner' } }); assert.ok(w.status >= 400);
  });
  await t.test('every staff function refuses a stranger', async () => { for (const f of RPC) { const r = await direct(`/rest/v1/rpc/nr_${f}`, { body: ARGS[f] || {} }); assert.ok([401, 403, 404].includes(r.status), `${f} ${r.status}`); } });
  await t.test('inner functions are not reachable', async () => { for (const f of ['owner_setup', 'new_invite', 'log', 'backup_restore', 'me']) { const r = await direct(`/rest/v1/rpc/${f}`, { headers: { 'content-profile': 'news' }, body: {} }); assert.ok(r.status >= 400); } });
  const half = await directSignIn('owner@test.local', P.owner);
  await t.test('password alone, without the second step, opens nothing', async () => { for (const f of RPC) { const r = await direct(`/rest/v1/rpc/nr_${f}`, { token: half.access_token, body: ARGS[f] || {} }); if (f === 'whoami') assert.deepEqual(r.data, { step: 'second' }); else assert.equal(r.status, 403, f); } });
  await t.test('password alone cannot add or remove a second step', async () => {
    const f = half.user.factors[0].id;
    assert.ok((await direct(`/auth/v1/factors/${f}`, { method: 'DELETE', token: half.access_token })).status >= 400);
    const e = await direct('/auth/v1/factors', { token: half.access_token, body: { factor_type: 'totp', friendly_name: 'evil' } }); assert.ok(e.status >= 400, JSON.stringify(e.data));
  });
  await t.test('password alone cannot change the password or email', async () => {
    const e = await direct('/auth/v1/user', { method: 'PUT', token: half.access_token, body: { email: 'evil@test.local' } }); assert.notEqual(e.status, 200);
    const r = await direct('/auth/v1/user', { method: 'PUT', token: half.access_token, body: { password: 'Evil-password-123' } }); assert.notEqual(r.status, 200, 'password changed with only the password');
  });
  await t.test('forged tokens', async () => {
    const c = { ...claims(half.access_token), aal: 'aal2' };
    for (const tok of [sign(c, 'wrong-secret-wrong-secret-wrong-secret'), sign(c, '', 'none'), half.access_token.split('.').map((x, i) => (i === 1 ? Buffer.from(JSON.stringify(c)).toString('base64url') : x)).join('.')])
      assert.equal((await direct('/rest/v1/rpc/nr_staff_list', { token: tok, body: {} })).status, 401);
    // Even a correctly signed token that merely claims the second step fails, because the database checks the session itself.
    assert.equal((await direct('/rest/v1/rpc/nr_staff_list', { token: sign(c), body: {} })).status, 403);
  });
});

test('roles, enforced in the database', async (t) => {
  const mine = (await save(writer)).data, others = (await save(writer2)).data;
  await t.test('a writer cannot publish, even their own story', async () => { const r = await move(writer, mine, 'publish'); assert.equal(r.status, 400); assert.match(r.data.error, /role/); });
  await t.test("a writer cannot read, edit, move or restore another writer's draft", async () => {
    assert.equal((await writer.call('article_get', { p_id: others.id })).status, 400);
    assert.equal((await save(writer, { slug: others.slug }, others.id, others.version)).status, 400);
    assert.equal((await move(writer, others, 'review')).status, 400);
    assert.equal((await move(writer, others, 'trash')).status, 400);
    const rev = sql(`select max(id) from news.revisions where article_id='${others.id}'`); assert.equal((await writer.call('revision_get', { p_id: Number(rev) })).status, 400);
    assert.ok(!(await writer.call('article_list', {})).data.some((a) => a.id === others.id));
  });
  await t.test('writers and editors cannot reach owner functions', async () => { for (const b of [writer, editor]) for (const f of ['staff_list', 'staff_invite', 'staff_set', 'settings_save', 'section_save', 'audit_list', 'audit_check', 'backup_make']) assert.equal((await b.call(f, ARGS[f] || {})).status, 400, f);
    for (const b of [writer, editor]) assert.equal((await b.go('/api/security')).status, 400); });
  await t.test('nobody can sneak in extra fields', async () => { for (const x of [{ status: 'published' }, { created_by: ID }, { id: ID }, { __proto__x: 1 }]) assert.equal((await writer.call('article_save', { p_id: null, p_version: null, p: { ...story(), ...x } })).status, 400); });
  await t.test('an older copy cannot overwrite a newer one', async () => { const a = (await save(writer, { title_en: 'v2', slug: mine.slug }, mine.id, mine.version)).data; assert.equal(a.version, 2); assert.equal((await save(writer, { slug: mine.slug }, mine.id, 1)).status, 409); });
  await t.test('the owner can save the site details and sections', async () => { const r = await owner.call('settings_save', { p: { tagline_en: 'Checked' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal((await owner.call('settings_get', {})).data.settings.tagline_en, 'Checked');
    assert.equal((await owner.call('section_save', { p_slug: 'viral', p: { name_hi: 'वायरल', name_en: 'Viral', position: 6, active: true } })).status, 200); });
  await t.test('the last owner cannot be removed or demoted', async () => { const id = sql(`select id from news.staff where role='owner'`); for (const p of [{ role: 'writer' }, { active: false }]) assert.equal((await owner.call('staff_set', { p_id: id, p })).status, 400); });
});

test('publishing rules', async (t) => {
  await t.test('samples and unsourced stories cannot go live', async () => {
    const s = (await save(editor, { is_sample: true })).data; assert.match((await move(editor, s, 'publish')).data.error, /Sample/);
    const u = (await save(editor, { sources: [] })).data; assert.match((await move(editor, u, 'publish')).data.error, /source/); });
  await t.test('scheduled stories stay out of the public feed until their time, edits stay private until republished', async () => {
    const a = (await save(editor, { title_en: 'SECRET-FUTURE' })).data, r = await move(editor, a, 'publish', { publish_at: new Date(Date.now() + 3600e3).toISOString() });
    assert.equal(r.data.status, 'scheduled'); assert.ok(!JSON.stringify((await direct('/rest/v1/rpc/nr_feed', { body: {} })).data).includes('SECRET-FUTURE'));
    sql(`update news.publications set publish_at = now() - interval '1 second' where slug='${a.slug}'`);
    assert.ok(JSON.stringify((await builder('/export/feed')).data).includes('SECRET-FUTURE'));
    const g = (await editor.call('article_get', { p_id: a.id })).data; assert.equal(g.status, 'published');
    const e = await save(editor, { slug: a.slug, title_en: 'UNPUBLISHED-EDIT' }, a.id, g.version); assert.equal(e.data.changed_since_live, true);
    assert.ok(!JSON.stringify((await direct('/rest/v1/rpc/nr_feed', { body: {} })).data).includes('UNPUBLISHED-EDIT'));
    assert.equal((await save(editor, { slug: 'new-' + a.slug }, a.id, e.data.version)).status, 400, 'live web address is fixed');
    const d = await move(editor, e.data, 'unpublish', { note: 'test' }); assert.equal(d.data.status, 'unpublished');
    assert.ok(!JSON.stringify((await direct('/rest/v1/rpc/nr_feed', { body: {} })).data).includes('SECRET-FUTURE'));
  });
  await t.test('only editors arrange the front page, and only with live stories', async () => {
    const a = (await save(editor, { title_en: 'FRONT-ONE' })).data, d = (await save(editor, { title_en: 'NOT-LIVE' })).data; await move(editor, a, 'publish');
    assert.equal((await writer.call('front_get', {})).status, 400); assert.equal((await writer.call('front_save', { p: { top: [a.slug] } })).status, 400);
    for (const p of [{ top: [d.slug] }, { top: ['../x'] }, { top: [null] }, { top: 'x' }, { other: [] }, [], { trending: [{}] }]) assert.equal((await editor.call('front_save', { p })).status, 400, JSON.stringify(p));
    assert.equal((await editor.call('front_save', { p: { top: [a.slug, a.slug], trending: [a.slug] } })).status, 200);
    let f = (await builder('/export/feed')).data; assert.deepEqual(f.front, { top: [a.slug], trending: [a.slug] }); const v = f.version;
    await move(editor, { ...a, version: (await editor.call('article_get', { p_id: a.id })).data.version }, 'unpublish', { note: 'x' }); f = (await builder('/export/feed')).data; assert.deepEqual(f.front, { top: [], trending: [] }); assert.notEqual(f.version, v);
  });
  await t.test('the feed never carries private fields', async () => { const f = JSON.stringify((await direct('/rest/v1/rpc/nr_feed', { body: {} })).data); for (const w of ['@test.local', 'review_note', 'token', 'user_id', 'uploaded_by']) assert.ok(!f.includes(w), w); });
  await t.test('bad source addresses refused', async () => { for (const url of ['javascript:alert(1)', 'data:text/html,x', 'https://a.b/"><script>', '//x.y']) assert.equal((await save(writer, { sources: [{ title: 'x', url }] })).status, 400, url); });
  await t.test('text that hides its direction is cleaned', async () => { const a = (await save(writer, { title_en: 'abc\u202Etxt.exe\u0000'.replace('\u0000', '\u0007') })).data; assert.equal(a.title_en, 'abctxt.exe'); });
  await t.test('search box injection', async () => { for (const q of ["' or 1=1 --", "%' ; drop table news.staff; --", '\\', '_%_']) { const r = await writer2.call('article_list', { p_query: q }); assert.equal(r.status, 200); assert.equal(r.data.length, 0); } });
});

test('pictures', async (t) => {
  const id = crypto.randomUUID(), up = (b, n, raw, i = id) => b.go(`/api/media/${i}/${n}.jpg`, { method: 'PUT', raw });
  await t.test('only clean JPEGs get in', async () => {
    for (const bad of [Buffer.from('<svg onload=alert(1)>'.repeat(20)), Buffer.from('<html><script>'.repeat(30)), Buffer.concat([jpeg(), Buffer.from('<script>alert(1)</script>')]), jpeg(1601, 900), jpeg(800, 450, Buffer.from([0xff, 0xe1, 0, 6, 1, 2, 3, 4])), jpeg(800, 450, Buffer.from([0xff, 0xfe, 0, 6, 1, 2, 3, 4]))])
      assert.equal((await up(writer, 800, bad)).status, 400);
    assert.equal((await up(writer, 1600, Buffer.alloc(3_200_000, 1))).status, 413); });
  await t.test('bad paths and strangers', async () => {
    for (const p of ['../../x/800.jpg', `${id}/900.jpg`, `${id}/800.svg`, `${id.toUpperCase()}/800.jpg`]) assert.ok([400, 401, 404].includes((await writer.go('/api/media/' + p, { method: 'PUT', raw: jpeg() })).status));
    assert.equal((await up(new Browser(), 800, jpeg())).status, 401);
    assert.ok((await direct(`/storage/v1/object/news-media/${id}/800.jpg`, { raw: jpeg(), headers: { 'content-type': 'image/jpeg' } })).status >= 400);
    assert.equal((await direct('/storage/v1/object/list/news-media', { body: { prefix: '' } })).data.length ?? 0, 0); });
  await t.test('a good one works, stays private until published, and cannot be replaced or deleted', async () => {
    assert.equal((await up(writer, 1600, jpeg(1600, 900))).status, 200); assert.equal((await up(writer, 800, jpeg())).status, 200);
    const m = await writer.call('media_add', { p: { id, width: 1600, height: 900, bytes: 9000, alt_en: 'Grey', credit: 'Test', rights: 'own' } }); assert.equal(m.status, 200, JSON.stringify(m.data));
    assert.equal((await builder(`/export/media/${id}/800.jpg`)).status, 404); assert.equal((await writer.go(`/api/media/${id}/800.jpg`)).status, 200);
    assert.notEqual((await up(writer, 800, jpeg(640, 400))).status, 200);
    const tok = await directSignIn('writer@test.local', P.writer, writer.secret);
    assert.ok(tok.access_token); { for (const method of ['PUT', 'POST']) assert.ok((await direct(`/storage/v1/object/news-media/${id}/800.jpg`, { method, token: tok.access_token, raw: jpeg(640, 400), headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' } })).status >= 400, method);
      await direct(`/storage/v1/object/news-media/${id}/800.jpg`, { method: 'DELETE', token: tok.access_token }); assert.equal((await writer.go(`/api/media/${id}/800.jpg`)).status, 200); }
    const a = (await save(editor, { hero: id })).data; assert.equal((await move(editor, a, 'publish')).status, 200);
    assert.equal((await builder(`/export/media/${id}/800.jpg`)).status, 200); assert.equal((await editor.call('media_remove', { p_id: id })).status, 400);
  });
});

test('the AI desk', async (t) => {
  const dp = (o = {}) => pass({ workflow_ref: 'krsna2004/The-Kisan-Store-News/.github/workflows/newsdesk.yml@refs/heads/main', ...o });
  const desk = (path, body = {}, o = {}, method = 'POST', raw) => new Browser().go('/desk/' + path, { method, body: raw ? undefined : body, raw, headers: { authorization: dp(o) } });
  const good = (o = {}) => ({ ...story({ title_hi: 'शीर्षक', summary_hi: 'सार', body_hi: 'पूरी ख़बर' }), sources: [{ title: 'PIB', url: 'https://pib.gov.in/x' }], note: '', ...o });
  const picture = async () => { const id = (await desk('picture', { p: {} })).data.data; for (const n of [1600, 800]) assert.equal((await desk(`media/${id}/${n}.jpg`, null, {}, 'PUT', jpeg(n, 400))).status, 200); const r = await desk('picture', { p: { id, width: 1600, height: 900, bytes: 5000, alt_hi: 'चित्र', alt_en: 'Picture' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); return id; };
  await t.test('nothing works while the switch is off', async () => { for (const p of ['state', 'note', 'picture', 'story', 'release']) assert.equal((await desk(p)).status, 403); assert.equal((await direct('/rest/v1/rpc/nr_desk_state', { body: { p_key: '' } })).status, 401); assert.equal((await direct('/rest/v1/rpc/nr_desk_state', { body: { p_key: null } })).status, 401); });
  await t.test('only the owner has the switch', async () => { for (const b of [writer, editor]) { assert.ok((await b.go('/api/desk')).status >= 400); assert.ok((await b.post('/desk', { on: true })).status >= 400); } assert.equal((await new Browser().post('/desk', { on: true })).status, 401); assert.equal(sql('select is_on from news.desk'), 'f'); });
  await t.test('the key never reaches the browser, and is stored only as a hash', async () => { const r = await owner.post('/desk', { on: true, publish: true, per_day: 2 }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.on, true); assert.ok(!('key' in r.data)); assert.equal(sql('select octet_length(key_hash) from news.desk'), '32'); });
  await t.test('other workflows, branches and repositories are refused', async () => { for (const o of [{ workflow_ref: 'krsna2004/The-Kisan-Store-News/.github/workflows/publish.yml@refs/heads/main' }, { workflow_ref: 'krsna2004/The-Kisan-Store-News/.github/workflows/newsdesk.yml@refs/heads/x' }, { workflow_ref: undefined }, { repository_id: '1' }, { ref: 'refs/heads/x' }]) assert.equal((await desk('state', {}, o)).status, 401); assert.equal((await new Browser().go('/desk/state', { method: 'POST', body: {} })).status, 401); assert.equal((await desk('state')).status, 200); });
  await t.test('strangers cannot upload pictures', async () => { const r = await direct(`/storage/v1/object/news-media/${crypto.randomUUID()}/800.jpg`, { raw: jpeg(800, 400), headers: { 'content-type': 'image/jpeg' } }); assert.ok(r.status >= 400); });
  await t.test('a complete story goes live with a picture and is marked as AI', async () => {
    const hero = await picture(), p = good({ hero }), r = await desk('story', { p }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.data.status, 'published');
    const f = (await direct('/rest/v1/rpc/nr_feed', { body: {} })).data, a = f.articles.find((x) => x.slug === p.slug); assert.equal(a.ai, true); assert.equal(f.media.find((m) => m.id === hero).rights, 'ai_generated');
    assert.ok((await direct(`/storage/v1/object/news-media/${hero}/800.jpg`, { raw: jpeg(800, 400), headers: { 'content-type': 'image/jpeg' } })).status >= 400, 'cannot be replaced');
    assert.ok((await desk('story', { p })).status >= 400, 'the same address cannot be used twice');
  });
  await t.test('a story with a failed check is held, not published', async () => { const p = good({ hero: await picture(), note: 'A number is not in the sources' }), r = await desk('story', { p }); assert.equal(r.data.data.status, 'draft'); assert.equal(r.data.data.desk, 'held'); assert.ok((await desk('release', { p_id: r.data.data.id, p_hero: null })).status >= 400, 'the desk cannot release it later'); });
  await t.test('the daily limit holds', async () => assert.ok((await desk('story', { p: good({ hero: await picture() }) })).status >= 400));
  await t.test('incomplete stories and other people’s drafts stay put', async () => {
    sql('update news.desk set per_day = 6'); const hero = await picture(); for (const x of [{ body_hi: '' }, { title_en: '' }, { sources: [] }, { sources: [{ title: 'x', url: 'javascript:alert(1)' }] }, { hero: null }, { section: 'nope' }]) assert.ok((await desk('story', { p: good({ hero, ...x }) })).status >= 400, JSON.stringify(x));
    const mine = (await save(owner, { title_en: 'Private', slug: 'owner-private-draft' })).data; assert.ok((await desk('release', { p_id: mine.id, p_hero: hero })).status >= 400); assert.equal(sql(`select status from news.articles where id = '${mine.id}'`), 'draft'); });
  await t.test('with publishing off, a finished story waits', async () => { assert.equal((await owner.post('/desk', { publish: false })).status, 200); const p = good({ hero: await picture() }), r = await desk('story', { p }); assert.equal(r.data.data.status, 'draft'); assert.equal(r.data.data.desk, 'ready'); });
  await t.test('switching off ends the key at once', async () => { const old = sql('select encode(key_hash, \'hex\') from news.desk'); assert.equal((await owner.post('/desk', { on: false })).status, 200); assert.equal((await desk('state')).status, 403); assert.equal(sql('select key_hash is null from news.desk'), 't'); assert.equal((await owner.post('/desk', { on: true })).status, 200); assert.notEqual(sql('select encode(key_hash, \'hex\') from news.desk'), old); await owner.post('/desk', { on: false }); });
});

test('the admin address itself', async (t) => {
  await t.test('requests from other websites are refused', async () => {
    const h = [{ origin: 'https://evil.example' }, { origin: '' }, { 'x-newsroom': '' }, { origin: 'null' }, { origin: WORKER + '.evil.example' }];
    for (const x of h) assert.equal((await owner.post('/call/article_list', {}, x)).status, 403, JSON.stringify(x));
    assert.equal((await owner.go('/api/call/article_list', { method: 'POST', raw: '{}', headers: { 'content-type': 'text/plain' } })).status, 415);
    assert.equal((await owner.go('/api/state', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403); });
  await t.test('cookie flags and session number change at the second step', async () => {
    const b = new Browser(); await b.post('/login', { email: 'editor@test.local', password: P.editor });
    assert.match(b.setCookies[0], /^__Host-nr=.*Path=\/; Secure; HttpOnly; SameSite=Strict$/); const first = b.jar['__Host-nr'];
    assert.equal((await b.call('article_list')).status, 401, 'half signed in opens nothing');
    assert.equal((await b.post('/enroll')).status, 400, 'cannot swap the second step with only a password');
    b.secret = editor.secret; assert.match((await b.post('/code', { code: totp(b.secret, editor.usedAt) })).data.error, /already used|wrong or has expired/, 'a used code cannot be replayed');
    const r = await b.post('/code', { code: totp(b.secret, Date.now() + 30_000) }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.notEqual(b.jar['__Host-nr'], first);
    const old = new Browser(); old.jar['__Host-nr'] = first; assert.equal((await old.go('/api/state')).data.step, 'login');
    assert.ok(!/eyJ|access_token/.test(JSON.stringify([r.data, b.setCookies])), 'database keys never reach the browser');
    await b.post('/logout'); assert.equal((await b.call('article_list')).status, 401); });
  await t.test('only listed calls pass', async () => { for (const n of ['feed', 'whoami', 'constructor', 'owner_setup', 'backup_restore']) assert.equal((await owner.call(n)).status, 404); assert.equal((await owner.go('/api/../export/../api/nothing')).status, 404); });
  await t.test('only our own site builder can use the export', async () => {
    assert.equal((await builder('/export/version')).status, 200);
    for (const a of ['', 'Bearer x.y.z', pass({ repository_id: '1' }), pass({ ref: 'refs/heads/evil' }), pass({ ref: 'refs/pull/9/merge' }), pass({ aud: 'other' }), pass({ iss: 'https://evil.example' }), pass({ exp: 1 }), pass({}, { bad: true }), pass({}, { alg: 'none' }), pass({}, { alg: 'HS256' }), pass({}, { kid: 'k9' })])
      for (const p of ['/export/version', '/export/feed', `/export/media/${ID}/800.jpg`]) assert.equal((await new Browser().go(p, { headers: { authorization: a } })).status, 401, a.slice(0, 40)); });
  await t.test('oversized and broken bodies', async () => { assert.equal((await writer.call('article_save', { p: 'x'.repeat(700_000) })).status, 413); for (const raw of ['[]', 'null', '{', '"x"']) assert.equal((await writer.go('/api/call/article_list', { method: 'POST', raw, headers: { 'content-type': 'application/json' } })).status, 400); });
  await t.test('errors reveal no internals', async () => { for (const r of [await writer.call('article_get', { p_id: 'x' }), await writer.call('article_get', { wrong: 1 }), await writer.call('staff_list')]) assert.ok(!/select|pg_|news\.|function|schema|relation/i.test(JSON.stringify(r.data)), JSON.stringify(r.data)); });
  await t.test('safety headers', async () => { const h = (await owner.go('/api/state')).headers; for (const [k, v] of [['cache-control', 'no-store'], ['x-frame-options', 'DENY'], ['x-content-type-options', 'nosniff'], ['referrer-policy', 'no-referrer']]) assert.equal(h.get(k), v); assert.match(h.get('content-security-policy'), /default-src 'none'/); assert.equal(h.get('access-control-allow-origin'), null); });
});

test('guessing', async (t) => {
  await t.test('wrong email and wrong password look the same', async () => { const a = await new Browser().post('/login', { email: 'nobody@test.local', password: 'x'.repeat(14) }), b = await new Browser().post('/login', { email: 'writer2@test.local', password: 'x'.repeat(14) }); assert.deepEqual([a.status, a.data], [b.status, b.data]); });
  await t.test('six quick guesses are stopped, even with the right password', async () => { const b = new Browser(); for (let i = 0; i < 5; i++) assert.equal((await b.post('/login', { email: 'writer2@test.local', password: 'wrong-guess-' + i })).status, 401); assert.equal((await b.post('/login', { email: 'writer2@test.local', password: P.writer2 })).status, 429); });
  await t.test('many networks at once are stopped after 30, and the real person still gets in', async () => {
    let stopped = 0; for (let i = 0; i < 34; i++) if ((await new Browser().post('/login', { email: 'editor@test.local', password: 'spray-' + i })).status === 429) stopped++;
    assert.ok(stopped >= 3, 'stopped ' + stopped);
    assert.equal((await new Browser().post('/login', { email: 'editor@test.local', password: P.editor })).status, 429);
    const known = new Browser(); known.jar['__Host-nrd'] = editor.jar['__Host-nrd']; assert.equal((await known.post('/login', { email: 'editor@test.local', password: P.editor })).status, 200); });
  await t.test('five wrong codes end the sign-in', async () => { const b = new Browser(); await b.post('/login', { email: 'writer@test.local', password: P.writer }); const s = []; for (let i = 0; i < 6; i++) s.push((await b.post('/code', { code: '00000' + i })).status); assert.deepEqual(s, [400, 400, 400, 400, 401, 401]); });
  await t.test('and the owner can see it', async () => { const r = await owner.go('/api/security'); assert.equal(r.status, 200); assert.ok(r.data.events.some((e) => /correct password/.test(e.kind))); assert.ok(!JSON.stringify(r.data).match(/eyJ|refresh|"sid"/)); });
});

test('losing access takes effect at once', async (t) => {
  const uid = () => sql(`select user_id from news.staff where email='writer2@test.local'`), sid = sql(`select id from news.staff where email='writer2@test.local'`);
  const live = sql(`select id from auth.sessions where user_id='${uid()}' and aal='aal2' limit 1`);
  const base = { sub: uid(), role: 'authenticated', aud: 'authenticated', aal: 'aal2', session_id: live, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }] };
  const list = () => direct('/rest/v1/rpc/nr_article_list', { token: sign(base), body: {} });
  assert.equal((await list()).status, 200);
  await t.test('session older than 12 hours', async () => { sql(`update auth.sessions set created_at = now() - interval '13 hours' where id='${live}'`); assert.equal((await list()).status, 403); sql(`update auth.sessions set created_at = now() where id='${live}'`); });
  await t.test('person switched off', async () => { assert.equal((await owner.call('staff_set', { p_id: sid, p: { active: false } })).status, 200); assert.equal((await list()).status, 403); assert.equal((await writer2.call('article_list')).status === 200, false); });
  await t.test('dangerous steps need a fresh code', async () => {
    const o = sql(`select user_id from news.staff where role='owner'`), s = sql(`select id from auth.sessions where user_id='${o}' and aal='aal2' limit 1`), c = { ...base, sub: o, session_id: s };
    const old = sign({ ...c, amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 700 }] });
    for (const f of ['backup_make', 'staff_invite', 'staff_set', 'settings_save']) { const r = await direct(`/rest/v1/rpc/nr_${f}`, { token: old, body: ARGS[f] || {} }); assert.equal(r.data.message, 'FRESH_CODE_NEEDED', f); }
    assert.equal((await direct('/rest/v1/rpc/nr_staff_list', { token: old, body: {} })).status, 200); });
});

test('the record of actions', async (t) => {
  await t.test('cannot be changed or emptied, even by the database owner', () => { for (const q of ["update news.audit set action='x'", 'delete from news.audit', 'truncate news.audit', 'delete from news.revisions']) assert.match(sqlFails(q), /only be added to/); });
  await t.test('tampering behind its back shows', async () => {
    assert.equal((await owner.call('audit_check')).data.first_bad, null);
    sql(`alter table news.audit disable trigger user; update news.audit set actor_name='someone else' where id=3; alter table news.audit enable trigger user`);
    assert.equal((await owner.call('audit_check')).data.first_bad, 3);
    sql(`alter table news.audit disable trigger user; update news.audit set actor_name='database owner' where id=3; alter table news.audit enable trigger user`); });
});
