// The newsroom's own backend. It serves the admin panel, signs people in, and passes
// a fixed list of requests to the database as that person. It holds no master key:
// if this code were tricked, the database would still apply the caller's own limits.
import { Guard } from './guard.js';
import { checkJpeg } from './jpeg.js';
import { isOurWorkflow } from './oidc.js';
import { think, paint, CALLS_A_DAY } from './desk.js';
import * as seo from './seo.js';
import * as fix from './fix.js';
import { Counts } from './counts.js';
import { parseHit } from './hit.js';
export { Guard, Counts };

const REPO = 'krsna2004/The-Kisan-Store-News';
const SITE = 'https://news.thekisanstore.in';
const COOKIE = '__Host-nr', DEVICE = '__Host-nrd';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

// Everything the panel may ask the database for. Anything else is refused.
const CALLS = new Set(['article_save', 'article_list', 'article_get', 'article_move', 'revision_get', 'media_add', 'media_list', 'media_remove',
  'staff_list', 'staff_invite', 'staff_set', 'settings_get', 'settings_save', 'section_save', 'front_get', 'front_save', 'audit_list', 'audit_check', 'backup_make']);
const REBUILDS = new Set(['settings_save', 'section_save', 'front_save']);

const HEADERS = {
  'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'", 'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer', 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'x-robots-tag': 'noindex, nofollow',
};
const json = (data, status = 200, extra = []) => {
  const h = new Headers({ ...HEADERS, 'content-type': 'application/json; charset=utf-8' });
  for (const [k, v] of extra) h.append(k, v);
  return new Response(JSON.stringify(data), { status, headers: h });
};
const no = (status, message, code) => json({ error: message, code }, status);
class Refuse extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const cookie = (req, name) => {
  const m = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  const v = m && m.slice(name.length + 1);
  return v && /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
};
const setCookie = (name, value, age) => ['set-cookie', `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${age === undefined ? '' : `; Max-Age=${age}`}`];

// The visitor's network, shortened so a full address is never stored.
const network = (req) => {
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') + '::/64' : ip.replace(/\.\d+$/, '.0/24');
};

// Cloudflare's own per-minute counter. The exact counting is in guard.js; this only sheds floods.
async function tooMany(limiter, key) {
  try { return limiter ? !(await limiter.limit({ key })).success : false; } catch { return false; }
}
async function readJson(req, limit) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new Refuse(415, 'Wrong request type');
  const bytes = await readBytes(req, limit);
  try { const v = JSON.parse(new TextDecoder().decode(bytes)); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* below */ }
  throw new Refuse(400, 'Bad request');
}
async function readBytes(req, limit) {
  if (Number(req.headers.get('content-length') || 0) > limit) throw new Refuse(413, 'That is too large');
  const parts = []; let n = 0;
  if (req.body) for await (const c of req.body) { n += c.length; if (n > limit) throw new Refuse(413, 'That is too large'); parts.push(c); }
  const out = new Uint8Array(n); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out;
}
const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : (() => { throw new Refuse(400, 'Bad request'); })());

const supa = (env, path, { token, ...init } = {}) => fetch(env.SUPABASE_URL + path, {
  ...init, redirect: 'manual', headers: { apikey: env.SUPABASE_KEY, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) } });
const supaJson = async (env, path, body, token, method = 'POST') => {
  const r = await supa(env, path, { method, token, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { /* not json */ }
  return { ok: r.ok, status: r.status, data: d };
};
const rpc = (env, name, body, token) => supaJson(env, `/rest/v1/rpc/nr_${name}`, body, token);

// Database refusals carry plain words written for the reader. Anything else stays general.
const PLAIN = new Set(['22023', '42501', 'PT409', 'P0002']);
function dbError(r) {
  const c = r.data?.code;
  if (c === '42501' && r.data.message === 'FRESH_CODE_NEEDED') return new Refuse(403, 'Type a new code from your authenticator app to do this', 'fresh');
  if (c === '42501' && /session has ended|second step/.test(r.data.message)) return new Refuse(401, 'Sign in again', 'signin');
  if (PLAIN.has(c) && !/permission denied/.test(r.data.message)) return new Refuse(c === 'PT409' ? 409 : 400, r.data.message, c === 'PT409' ? 'conflict' : undefined);
  if (c === '23505') return new Refuse(400, 'That is already in use. Choose another web address or email');
  if (c === '23514' || c === '22P02' || c === '22007' || c === '23502' || c === '23503' || c === '22008') return new Refuse(400, 'One of the boxes has a value that is not allowed');
  console.error('database error', r.status, c, String(r.data?.message || '').slice(0, 200));
  return new Refuse(502, 'The database did not answer properly. Try again in a minute');
}

// Refuses passwords found in known leaks. Only the first 5 characters of a scrambled copy leave this server.
async function leaked(password) {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', enc.encode(password)))].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { 'add-padding': 'true' }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return false;
    return (await r.text()).split('\n').some((l) => { const [s, n] = l.trim().split(':'); return s === h.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
async function checkNewPassword(password, email) {
  if (password.length < 12) throw new Refuse(400, 'Use at least 12 characters');
  if (enc.encode(password).length > 72) throw new Refuse(400, 'Use at most 72 characters');
  if (password.toLowerCase().includes(email.split('@')[0])) throw new Refuse(400, 'Leave your email name out of the password');
  if (new Set(password).size < 6 || (await leaked(password))) throw new Refuse(400, 'That password is easy to guess or has leaked before. Choose another');
}

async function rebuild(env) {
  if (!env.GITHUB_TOKEN) return false;
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/publish.yml/dispatches`, { method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'newsroom', 'content-type': 'application/json' }, body: '{"ref":"main"}' });
  return r.ok;
}

async function api(req, env, ctx, url) {
  const path = url.pathname.slice(4), net = network(req), agent = req.headers.get('user-agent') || '';
  const guard = env.GUARD.get(env.GUARD.idFromName('main'), { locationHint: 'apac' });
  const write = req.method !== 'GET';

  // Only this site's own pages may call in: right origin, right header, no other site's cookies (SameSite=Strict).
  if (write && (req.headers.get('origin') !== url.origin || req.headers.get('x-newsroom') !== '1')) throw new Refuse(403, 'Request refused');
  if (!write && req.headers.get('sec-fetch-site') && req.headers.get('sec-fetch-site') !== 'same-origin') throw new Refuse(403, 'Request refused');
  if (await tooMany(env.API_LIMIT, net)) throw new Refuse(429, 'Too many requests. Wait a minute');

  const raw = cookie(req, COOKIE), sid = raw && (await hash(raw));
  const dev = cookie(req, DEVICE), device = dev && (await hash(dev));

  if (path === '/login' && req.method === 'POST') {
    if (await tooMany(env.SIGNIN_LIMIT, net)) throw new Refuse(429, 'Too many tries. Wait a minute');
    const b = await readJson(req, 4096), email = text(b.email, 254).trim().toLowerCase(), password = text(b.password, 200);
    const g = await guard.gate({ email, net, device });
    if (g.wait) throw new Refuse(429, `Too many wrong tries. Wait ${Math.ceil(g.wait / 60)} minutes`);
    const r = await supaJson(env, '/auth/v1/token?grant_type=password', { email, password });
    if (!r.ok) {
      if (r.status === 429) throw new Refuse(429, 'Too many tries. Wait a few minutes');
      if (r.status >= 500) throw new Refuse(502, 'The sign-in service did not answer. Try again in a minute');
      await guard.fail({ email, net, device, known: g.known, agent });
      throw new Refuse(401, 'Wrong email or password');
    }
    return startSession(env, guard, r.data, email, net, agent, sid);
  }

  if (path === '/join' && req.method === 'POST') {
    if (await tooMany(env.SIGNIN_LIMIT, net)) throw new Refuse(429, 'Too many tries. Wait a minute');
    const b = await readJson(req, 4096), email = text(b.email, 254).trim().toLowerCase(), password = text(b.password, 200), invite = text(b.invite, 100);
    const g = await guard.gate({ email, net });
    if (g.wait) throw new Refuse(429, `Too many wrong tries. Wait ${Math.ceil(g.wait / 60)} minutes`);
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(invite)) throw new Refuse(400, 'This invite link is not complete');
    await checkNewPassword(password, email);
    const r = await supaJson(env, '/auth/v1/signup', { email, password, data: { invite } });
    if (!r.ok || !r.data?.access_token) {
      await guard.fail({ email, net, known: false, agent });
      if (r.ok) throw new Refuse(502, 'Account made, but email confirmation is still on in Supabase. Turn it off there and sign in');
      throw new Refuse(400, 'This invite does not match that email, or it has been used or has expired');
    }
    return startSession(env, guard, r.data, email, net, agent, sid);
  }

  if (path === '/state' && !write) {
    const s = sid && (await guard.read(sid));
    if (!s) return json({ step: 'login' });
    if (s.stage === 'in') {
      const w = await rpc(env, 'whoami', {}, s.access);
      if (w.ok && w.data.step === 'in') return json({ ...w.data, instant: !!env.GITHUB_TOKEN });
      if (w.status >= 500) throw dbError(w);
      await guard.close(sid); return json({ step: 'login' });
    }
    return json({ step: (await factor(env, s.access)) ? 'code' : 'enroll', email: s.email });
  }

  // Everything below needs a session.
  const s = sid && (await guard.read(sid));
  if (!s) throw new Refuse(401, 'Sign in again', 'signin');

  if (path === '/logout' && write) {
    const everywhere = url.searchParams.has('everywhere');
    ctx.waitUntil(supa(env, `/auth/v1/logout?scope=${everywhere ? 'global' : 'local'}`, { method: 'POST', token: s.access }).catch(() => {}));
    if (everywhere) await guard.closeAll(s.email); else await guard.close(sid);
    return json({ ok: true }, 200, [setCookie(COOKIE, '', 0)]);
  }

  if (path === '/enroll' && write && s.stage === 'password') {
    const u = await supaJson(env, '/auth/v1/user', undefined, s.access, 'GET');
    if (!u.ok) throw new Refuse(401, 'Sign in again', 'signin');
    if ((u.data.factors || []).some((f) => f.status === 'verified')) throw new Refuse(400, 'A second step is already set up');
    for (const f of u.data.factors || []) await supa(env, `/auth/v1/factors/${f.id}`, { method: 'DELETE', token: s.access });
    const r = await supaJson(env, '/auth/v1/factors', { factor_type: 'totp', friendly_name: `app-${Date.now()}`, issuer: 'TKS News' }, s.access);
    if (!r.ok) throw new Refuse(502, 'Could not start the second step. Try again');
    return json({ qr: r.data.totp.qr_code, secret: r.data.totp.secret, uri: r.data.totp.uri });
  }

  if (path === '/code' && write) {
    if (await tooMany(env.SIGNIN_LIMIT, net)) throw new Refuse(429, 'Too many tries. Wait a minute');
    const b = await readJson(req, 1024), code = text(b.code, 12).replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw new Refuse(400, 'The code has 6 digits');
    const g = await guard.gate({ email: s.email, net, device, code: true });
    if (g.wait) throw new Refuse(429, `Too many wrong codes. Wait ${Math.ceil(g.wait / 60)} minutes`);
    const f = await factor(env, s.access, true);
    if (!f) throw new Refuse(400, 'Set up the second step first');
    const c = await supaJson(env, `/auth/v1/factors/${f}/challenge`, {}, s.access);
    const v = c.ok ? await supaJson(env, `/auth/v1/factors/${f}/verify`, { challenge_id: c.data.id, code }, s.access) : c;
    if (!v.ok) {
      if (v.status === 429) throw new Refuse(429, 'Too many tries. Wait a minute');
      if (v.status >= 500) throw new Refuse(502, 'The sign-in service did not answer. Try again in a minute');
      await guard.fail({ email: s.email, net, device, known: g.known, agent, code: true });
      const ended = await guard.wrongCode(sid);
      if (ended) return json({ error: 'Five wrong codes. Sign in again from the start', code: 'signin' }, 401, [setCookie(COOKIE, '', 0)]);
      throw new Refuse(400, 'That code is wrong or has expired');
    }
    if (!(await guard.useCode(await hash(`${s.email}|${code}`)))) throw new Refuse(400, 'That code was already used. Wait for the next one');
    const next = random(), newDev = dev || random();
    await guard.promote({ oldSid: sid, newSid: await hash(next), access: v.data.access_token, refresh: v.data.refresh_token, expires: Date.now() + v.data.expires_in * 1000, device: await hash(newDev) });
    if (s.stage !== 'in') {
      const w = await rpc(env, 'signed_in', {}, v.data.access_token);
      if (!w.ok) { await guard.close(await hash(next)); return json({ error: 'This account has no access', code: 'signin' }, 403, [setCookie(COOKIE, '', 0)]); }
    }
    return json({ ok: true }, 200, [setCookie(COOKIE, next), setCookie(DEVICE, newDev, 7_776_000)]);
  }

  if (s.stage !== 'in') throw new Refuse(401, 'Finish the second step first', 'signin');

  if (path === '/password' && write) {
    const b = await readJson(req, 4096), now = text(b.now, 200), next = text(b.next, 200);
    const g = await guard.gate({ email: s.email, net, device });
    if (g.wait) throw new Refuse(429, 'Too many wrong tries. Wait 15 minutes');
    await checkNewPassword(next, s.email);
    const old = await supaJson(env, '/auth/v1/token?grant_type=password', { email: s.email, password: now });
    if (!old.ok) { await guard.fail({ email: s.email, net, device, known: g.known, agent }); throw new Refuse(400, 'Your current password is wrong'); }
    ctx.waitUntil(supa(env, '/auth/v1/logout?scope=local', { method: 'POST', token: old.data.access_token }).catch(() => {}));
    const r = await supaJson(env, '/auth/v1/user', { password: next }, s.access, 'PUT');
    if (!r.ok) throw new Refuse(400, r.data?.error_code === 'same_password' ? 'Choose a password you have not used here' : 'The password was not changed. Sign in again and retry');
    ctx.waitUntil(supa(env, '/auth/v1/logout?scope=others', { method: 'POST', token: s.access }).catch(() => {}));
    return json({ ok: true });
  }

  let m;
  if ((m = path.match(/^\/call\/([a-z_]+)$/)) && write) {
    if (!CALLS.has(m[1])) throw new Refuse(404, 'Not found');
    const body = await readJson(req, m[1] === 'article_save' ? 600_000 : 20_000);
    const r = await rpc(env, m[1], body, s.access);
    if (!r.ok) throw dbError(r);
    const live = REBUILDS.has(m[1]) || (m[1] === 'article_move' && ['publish', 'unpublish'].includes(body.p_to));
    if (live) ctx.waitUntil(rebuild(env).catch(() => {}));
    return json(r.data);
  }

  if ((m = path.match(new RegExp(`^/media/(${UUID})/(1600|800)\\.jpg$`)))) {
    const object = `/storage/v1/object/news-media/${m[1]}/${m[2]}.jpg`;
    if (req.method === 'PUT') {
      const bytes = await readBytes(req, 3_145_728), bad = checkJpeg(bytes, Number(m[2]));
      if (bad) throw new Refuse(400, bad);
      const r = await supa(env, object, { method: 'POST', token: s.access, headers: { 'content-type': 'image/jpeg', 'x-upsert': 'false' }, body: bytes });
      if (!r.ok) throw new Refuse(r.status >= 500 ? 502 : 400, 'The picture was not saved. Try again');
      return json({ ok: true });
    }
    if (req.method === 'GET') return picture(await supa(env, object.replace('/object/', '/object/authenticated/'), { token: s.access }), 'private, max-age=3600');
  }

  // The AI desk's switch. The database makes the key and decides who may; the key stays in here and is never shown.
  if (path === '/desk') {
    const r = write ? await rpc(env, 'desk_set', { p: await readJson(req, 1000) }, s.access) : await rpc(env, 'desk_get', {}, s.access);
    if (!r.ok) throw dbError(r);
    const { key, ...rest } = r.data;
    if (key) await guard.setDesk(key); else if (!rest.on) await guard.setDesk(null);
    return json(rest);
  }

  // Auto fix, one story a call. It runs as the person who pressed the button, so the database's own rules apply.
  if (path === '/seo/fix' && req.method === 'POST') {
    const id = text((await readJson(req, 200)).id, 36);
    if (!new RegExp(`^${UUID}$`).test(id)) throw new Refuse(400, 'Bad request');
    const as = async (name, body) => { const r = await rpc(env, name, body, s.access); if (!r.ok) throw dbError(r); return r.data; };
    if (!['editor', 'owner'].includes((await as('whoami', {})).role)) throw new Refuse(403, 'Only editors can open this');
    try {
      const r = await fix.apply(env, await as('article_get', { p_id: id }), as);
      if (r.version) ctx.waitUntil(rebuild(env).catch(() => {}));
      return json(r);
    } catch (e) { throw e instanceof seo.SeoError ? new Refuse(502, e.message, e.code) : e; }
  }

  // The SEO tab reads our own public pages and our own numbers at Google. An owner can also join the Google key to the site.
  if (path.startsWith('/seo/')) {
    const w = await rpc(env, 'whoami', {}, s.access);
    if (!w.ok) throw dbError(w);
    if (!(write ? ['owner'] : ['editor', 'owner']).includes(w.data.role)) throw new Refuse(403, write ? 'Only an owner can do this' : 'Only editors can open this');
    try {
      if (path === '/seo/connect' && req.method === 'POST') { const r = await seo.connect(env); if (r.waiting) ctx.waitUntil(rebuild(env).catch(() => {})); return json(r); }
      if (write) throw new Refuse(404, 'Not found');
      if (path === '/seo/live') return json(await seo.live());
      if (path === '/seo/google') return json(await seo.google(env));
      if ((m = path.match(/^\/seo\/(page|inspect)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)) && m[2].length <= 120) return json({ data: await (m[1] === 'page' ? seo.page(m[2]) : seo.inspect(env, m[2])) });
    } catch (e) { throw e instanceof seo.SeoError ? new Refuse(502, e.message, e.code || 'google') : e; }
    throw new Refuse(404, 'Not found');
  }

  if (path === '/readers' && !write) {
    const w = await rpc(env, 'whoami', {}, s.access);
    if (!w.ok) throw dbError(w);
    if (!['editor', 'owner'].includes(w.data.role)) throw new Refuse(403, 'Only editors can open this');
    return json({ rows: await counts(env).report() });
  }

  if (path === '/security' && !write) {
    const w = await rpc(env, 'staff_list', {}, s.access);   // the database decides who is an owner
    if (!w.ok) throw dbError(w);
    return json(await guard.report());
  }
  throw new Refuse(404, 'Not found');
}

async function factor(env, token, any = false) {
  const u = await supaJson(env, '/auth/v1/user', undefined, token, 'GET');
  const fs = (u.data?.factors || []).filter((f) => f.factor_type === 'totp');
  return (fs.find((f) => f.status === 'verified') || (any ? fs[fs.length - 1] : null))?.id;
}
async function startSession(env, guard, t, email, net, agent, oldSid) {
  const raw = random();
  if (oldSid) await guard.close(oldSid);
  await guard.open({ sid: await hash(raw), email, stage: 'password', access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000, agent, net });
  return json({ ok: true }, 200, [setCookie(COOKIE, raw)]);
}
function picture(r, cache) {
  if (!r.ok) throw new Refuse(404, 'Not found');
  return new Response(r.body, { headers: { ...HEADERS, 'content-type': 'image/jpeg', 'cache-control': cache } });
}

const counts = (env) => env.COUNTS.get(env.COUNTS.idFromName('main'), { locationHint: 'apac' });
// The public site's counter. It answers the same whatever happens, and only ever adds 1 to a few fixed totals.
// The caller's network is used to stop floods and is not stored.
async function count(req, env) {
  const done = new Response(null, { status: 204, headers: { ...HEADERS, 'cross-origin-resource-policy': 'cross-origin' } });
  if (req.method !== 'POST' || req.headers.get('origin') !== SITE || /bot\b|crawl|spider|headless/i.test(req.headers.get('user-agent') || '') || req.headers.get('sec-gpc') === '1' || req.headers.get('dnt') === '1') return done;
  if (await tooMany(env.API_LIMIT, 'count|' + network(req))) return done;
  try { const hit = parseHit(new TextDecoder().decode(await readBytes(req, 100))); if (hit) await counts(env).add(hit); } catch (e) { console.error('count', String(e?.message).slice(0, 100)); }
  return done;
}

// What the public site is built from: only stories that are already live, and only for our own site builder.
async function exported(req, env, url) {
  if (req.method !== 'GET') throw new Refuse(405, 'Not allowed');
  if (await tooMany(env.EXPORT_LIMIT, network(req))) throw new Refuse(429, 'Too many requests');
  if (!(await isOurWorkflow(req, env))) throw new Refuse(401, 'Only the site builder may ask for this');
  if (url.pathname === '/export/version' || url.pathname === '/export/feed') {
    const r = await rpc(env, url.pathname === '/export/feed' ? 'feed' : 'feed_version', {});
    if (!r.ok) throw new Refuse(502, 'The database did not answer');
    // With a Google key, the site also shows Google's code for it. The mark in the version makes the site rebuild once when the key arrives.
    const mark = seo.connected(env) ? '-g' : '';
    if (url.pathname === '/export/version') return json({ version: r.data + mark });
    return json({ ...r.data, version: r.data.version + mark, google: await seo.code(env).catch(() => null) });
  }
  const m = url.pathname.match(new RegExp(`^/export/media/(${UUID})/(1600|800)\\.jpg$`));
  if (m) return picture(await supa(env, `/storage/v1/object/news-media/${m[1]}/${m[2]}.jpg`), 'no-store');
  throw new Refuse(404, 'Not found');
}

// What the AI desk's own workflow may ask for. Reading and writing stories needs the key, so it works only while the owner's switch is on.
const DESK = { state: 'desk_state', note: 'desk_note', picture: 'desk_picture', story: 'desk_story', release: 'desk_release' };
async function desk(req, env, url) {
  if (await tooMany(env.EXPORT_LIMIT, network(req))) throw new Refuse(429, 'Too many requests');
  if (!(await isOurWorkflow(req, env, 'newsdesk.yml'))) throw new Refuse(401, 'Only the AI desk may ask for this');
  const guard = env.GUARD.get(env.GUARD.idFromName('main'), { locationHint: 'apac' }), path = url.pathname.slice(6);
  if (req.method === 'POST' && (path === 'think' || path === 'paint')) {
    if (!env.AI) throw new Refuse(503, 'The AI models are not connected');
    const b = await readJson(req, 2_000_000);
    if (!(await guard.deskCall(CALLS_A_DAY))) throw new Refuse(429, 'No more AI calls today');
    let r; try { r = await (path === 'think' ? think : paint)(env, b); } catch (e) { console.error('model error', path, String(e?.message).slice(0, 300)); throw new Refuse(502, 'The model did not answer: ' + String(e?.message).slice(0, 200)); }
    if (!r) throw new Refuse(400, 'Bad request');
    return json(r);
  }
  const key = await guard.desk();
  if (!key) throw new Refuse(403, 'The AI desk is switched off', 'off');
  if (req.method === 'POST' && Object.hasOwn(DESK, path)) {
    const r = await rpc(env, DESK[path], { ...(await readJson(req, 400_000)), p_key: key });
    if (!r.ok) throw dbError(r);
    return json({ data: r.data });
  }
  const m = path.match(new RegExp(`^media/(${UUID})/(1600|800)\\.jpg$`));
  if (m && req.method === 'PUT') {
    const bytes = await readBytes(req, 3_145_728), bad = checkJpeg(bytes, Number(m[2])); if (bad) throw new Refuse(400, bad);
    const r = await supa(env, `/storage/v1/object/news-media/${m[1]}/${m[2]}.jpg`, { method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'false' }, body: bytes });
    if (!r.ok) throw new Refuse(502, 'The picture was not saved');
    return json({ ok: true });
  }
  throw new Refuse(404, 'Not found');
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (!env.SUPABASE_URL || !env.SUPABASE_KEY) throw new Refuse(503, 'Setup is not finished: SUPABASE_URL and SUPABASE_KEY are missing in Cloudflare');
      if (url.pathname === '/count') return await count(req, env);
      if (url.pathname.startsWith('/api/')) return await api(req, env, ctx, url);
      if (url.pathname.startsWith('/export/')) return await exported(req, env, url);
      if (url.pathname.startsWith('/desk/')) return await desk(req, env, url);
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof Refuse) return no(e.status, e.message, e.code);
      console.error('unexpected', e?.message);
      return no(500, 'Something went wrong. Try again');
    }
  },
};
