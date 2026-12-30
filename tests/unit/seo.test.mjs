// The SEO tab: its advice, the way it reads our pages and Google's numbers, and who may ask.
import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto'; import { register } from 'node:module';
import { check, related, addLink, autoLink, forWriter, jobs, totals, slugOf, address, cut } from '../../admin/public/seo.js';
import * as back from '../../admin/src/seo.js';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return s==='cloudflare:workers'?{url:'data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}',shortCircuit:true}:n(s,c)}`));
const worker = (await import('../../admin/src/index.js')).default;

const long = (w) => `## Key points\n\n- one\n- two\n\n${(w + ' ').repeat(90)}\n\n## First part\n\n${(w + ' ').repeat(90)}\n\n## Second part\n\n${(w + ' ').repeat(90)}`;
const story = (o = {}) => ({ id: 'i-' + (o.slug || 'a'), slug: 'a', title_en: 'Kishan hits 82 as India win the series against Sri Lanka', title_hi: 'ईशान किशन के 82 रन से भारत ने श्रीलंका से सीरीज़ जीती', summary_en: 'India sealed the series with a match to spare after a quick 82 from the opener.', summary_hi: 'सलामी बल्लेबाज़ के तेज़ 82 रनों से भारत ने एक मैच बाकी रहते सीरीज़ अपने नाम की।', body_en: long('cricket'), body_hi: long('क्रिकेट'), hero: 'p', tags: ['Ishan Kishan', 'IND vs SL', 'ईशान किशन'], sources: [{ url: 'https://a.b' }, { url: 'https://c.d' }], publish_at: '2026-12-26T07:00:00Z', ...o });
const pics = new Map([['p', { id: 'p', width: 1600, alt_hi: 'मैदान', alt_en: 'A ground' }], ['small', { id: 'small', width: 800, alt_hi: 'x', alt_en: '' }]]);
const says = (a, o) => check(a, { pics, ...o }).map((f) => f.text).join(' | ');

test('a complete story gets no advice', () => assert.equal(says(story()), ''));
test('each gap is named', () => {
  for (const [o, want] of [[{ title_en: '' }, /English version is not complete/], [{ title_en: 'A very long way of saying what took place yesterday evening in the city by Kishan' }, /English headline does not start with the subject/], [{ title_en: 'Kishan ' + 'word '.repeat(20) }, /headline is long/],
    [{ summary_en: 'Short.' }, /English summary is very short/], [{ summary_en: story().title_en }, /only repeats the headline/], [{ body_hi: 'छोटी ख़बर' }, /Hindi story has only 2 words/], [{ body_en: 'word '.repeat(300) }, /English story has no headings/], [{ title_en: 'Shocking 82 from Kishan leaves everyone stunned' }, /clickbait/],
    [{ hero: null }, /no main picture/], [{ hero: 'small' }, /only 800 dots wide[\s\S]*no English description/], [{ sources: [{ url: 'https://a.b' }] }, /Only one source/], [{ tags: ['Kishan'] }, /fewer than 3 tags/], [{ tags: ['Kishan', 'T20', 'Cricket'] }, /no Hindi tag/]]) assert.match(says(story(o)), want);
  assert.equal(says(story({ hero: 'older-than-the-library-page' })), '', 'a picture that is not in the list is not called missing');
  assert.equal(check(story({ hero: null, tags: ['Kishan'] }), { pics })[0].level, 'fix', 'what must be fixed comes first');
});
test('related stories are found, and unrelated ones are left alone', () => {
  const next = story({ slug: 'b', title_en: 'Tilak Varma backs Iyer before the last Sri Lanka match in Pune', title_hi: 'पुणे में आख़िरी मैच से पहले तिलक वर्मा का अय्यर को समर्थन', tags: ['Tilak Varma', 'Ishan Kishan', 'Pune'] }), other = story({ slug: 'c', title_en: 'RBI rule brings money back after online fraud', title_hi: 'ऑनलाइन ठगी में गए पैसे नए नियम से वापस मिलेंगे', tags: ['RBI', 'UPI', 'ठगी'] });
  assert.deepEqual(related(story(), [story(), next, other]).map((x) => x.b.slug), ['b']);
  assert.equal(says(story(), { all: [next, other] }), '', 'the site links related stories itself, so nothing is asked');
  assert.equal(says(other, { all: [story(), next] }), '');
  assert.match(says(story({ slug: 'd' }), { all: [story()] }), /almost the same thing/);
});
test('the link goes between the parts of a story, once, and only as a safe address', () => {
  const to = { slug: 'b', title_en: 'A [strange] title', title_hi: '' }, out = addLink(story().body_en, 'en', to), at = out.indexOf('**Read also:** [A  strange  title](https://news.thekisanstore.in/en/news/b/)');
  assert.ok(at > out.indexOf('## First part') && at < out.indexOf('## Second part')); assert.equal(addLink(out, 'en', to), out); assert.equal(addLink('x', 'hi', to), 'x'); assert.match(addLink('One short text', 'en', to), /^One short text\n\n\*\*Read also/);
  assert.equal(out.replace(/\*\*Read also.*\n\n/, ''), story().body_en, 'nothing else in the story changes');
});
test('the site adds one related link by itself, never to a missing page or a twin, and never a second one', () => {
  const next = story({ slug: 'b', title_en: 'Tilak Varma backs Iyer before the last Sri Lanka match in Pune', title_hi: 'पुणे में आख़िरी मैच से पहले तिलक वर्मा का अय्यर को समर्थन', tags: ['Tilak Varma', 'Ishan Kishan', 'Pune'] }), a = story();
  const out = autoLink(a, 'en', [a, next]); assert.match(out, /\*\*Read also:\*\* \[Tilak Varma[^\]]*\]\(https:\/\/news\.thekisanstore\.in\/en\/news\/b\/\)/); assert.equal(a.body_en, story().body_en, 'the saved story is not changed');
  assert.equal(autoLink({ ...a, body_en: out }, 'en', [next]), out);
  assert.equal(autoLink(a, 'en', [a, { ...next, body_en: '' }]), a.body_en, 'no link to a language that has no page');
  assert.equal(autoLink(a, 'en', [a, story({ slug: 'd' })]), a.body_en, 'two stories on one subject are left alone');
});
test('a writer is told only what they can mend before sending', () => {
  const s = (en = {}, tags = ['Ishan Kishan', 'क्रिकेट']) => ({ en: { title: story().title_en, summary: story().summary_en, ...en }, hi: { title: story().title_hi, summary: story().summary_hi }, tags });
  assert.deepEqual(forWriter(s()), []);
  assert.match(forWriter(s({ title: 'Kishan ' + 'word '.repeat(20) })).join(), /90 or fewer/);
  assert.match(forWriter(s({ title: 'A very long way of saying what took place yesterday evening in the city by Kishan' })).join(), /first 60 letters/);
  assert.match(forWriter(s({ title: 'Shocking 82 from Kishan leaves everyone stunned' })).join(), /clickbait/);
  assert.match(forWriter(s({ summary: 'Short.' })).join(), /English summary/);
  assert.match(forWriter(s({}, ['Ishan Kishan'])).join(), /in Hindi/);
  assert.match(forWriter(s({}, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'क्रिकेट'])).join(), /in Hindi/, 'a ninth tag is dropped, so it does not count');
});
test('a short headline is never said to be cut, and a two-letter name counts', () => {
  assert.doesNotMatch(says(story({ title_en: 'Why the last match in Pune still matters for Kishan', tags: ['Kishan', 'T20', 'क्रिकेट'] })), /start with the subject/);
  assert.doesNotMatch(says(story({ title_en: 'AI chatbots often give up safe medical advice when patients push back, study finds', tags: ['AI', 'ChatGPT', 'एआई'] })), /start with the subject/);
});
test('addresses and cutting', () => { assert.equal(slugOf(address('a-b', 'en')), 'a-b'); assert.equal(slugOf('https://news.thekisanstore.in.evil.com/news/a/'), null); assert.equal(slugOf('https://news.thekisanstore.in/india/'), null); assert.equal(cut('one two three', 8), 'one two …'); assert.equal(cut('श्रीलंका', 20), 'श्रीलंका'); });

const row = (keys, impressions, clicks, position) => ({ keys, impressions, clicks, position, ctr: clicks / impressions });
test('jobs come from Google’s numbers first, one per story, three at most', () => {
  const all = ['a', 'b', 'c', 'd'].map((slug) => story({ slug })), found = new Map(all.map((a) => [a.slug, [{ level: 'tip', text: 'tip', how: '' }]])), g = { queries: [row([address('a', 'hi'), 'kishan 82'], 400, 3, 8), row([address('a', 'en'), 'ind vs sl'], 300, 3, 9), row([address('gone', 'en'), 'x'], 900, 0, 8), row([address('b', 'en'), 'top'], 500, 90, 1)], pages: [row([address('b', 'en')], 900, 5, 3)] };
  const j = jobs(all, found, g); assert.deepEqual(j.map((x) => x.a.slug), ['b', 'a', 'c']); assert.match(j[0].text, /showed this story 900 times and 5 opened it/); assert.match(j[1].text, /“kishan 82” see this story at place 8/);
  assert.equal(jobs(all, new Map(), null).length, 0);
  const t = totals([row(['2026-11-01'], 10, 1, 4), row(['2026-12-01'], 30, 3, 2), row(['2026-12-02'], 10, 1, 6)], '2026-12-01'); assert.deepEqual([t.now.shown, t.now.clicks, t.now.place, t.before.shown], [40, 4, 3, 10]);
});

// ---------------------------------------------------------------- the backend
const real = globalThis.fetch; test.afterEach(() => { globalThis.fetch = real; });
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = JSON.stringify({ type: 'service_account', client_email: 'x@y.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const reply = (d, status = 200) => new Response(typeof d === 'string' ? d : JSON.stringify(d), { status });

test('Google’s numbers: a properly signed pass, view only, our own site only', async () => {
  const calls = []; globalThis.fetch = async (u, o) => { calls.push([String(u), o]);
    if (String(u) === 'https://oauth2.googleapis.com/token') { const jwt = o.body.get('assertion'), [h, p, s] = jwt.split('.'); assert.ok(crypto.verify('sha256', Buffer.from(h + '.' + p), publicKey, Buffer.from(s, 'base64url'))); const c = JSON.parse(Buffer.from(p, 'base64url')); assert.equal(c.scope, 'https://www.googleapis.com/auth/webmasters.readonly'); assert.ok(c.exp - c.iat <= 3600); return reply({ access_token: 'T', expires_in: 3600 }); }
    if (/urlInspection/.test(u)) return reply({ inspectionResult: { indexStatusResult: { verdict: 'PASS', coverageState: 'Submitted and indexed', lastCrawlTime: '2026-12-26T00:00:00Z' } } });
    return JSON.parse(o.body).type === 'discover' ? reply({ error: { message: 'no' } }, 400) : reply({ rows: [{ keys: ['k'], clicks: 1, impressions: 2, ctr: 0.5, position: 3 }] }); };
  const g = await back.google({ GOOGLE_KEY: KEY }, Date.parse('2026-12-27T00:00:00Z')); assert.deepEqual([g.connected, g.from, g.end, g.days.length, g.discover.length], [true, '2026-11-27', '2026-12-24', 1, 0]);
  assert.equal((await back.inspect({ GOOGLE_KEY: KEY }, 'a-b'))[0].in, true);
  assert.equal(calls.filter(([u]) => /token$/.test(u)).length, 1, 'the pass is used again'); for (const [u] of calls) assert.match(u, /^https:\/\/(oauth2|www|searchconsole)\.googleapis\.com\//); assert.ok(calls.filter(([u]) => /searchAnalytics/.test(u)).every(([u]) => u.includes(encodeURIComponent('https://news.thekisanstore.in/'))));
  assert.ok(!JSON.stringify(g).includes('PRIVATE'));
});
test('Google problems are said in plain words, and never show the key', async () => {
  assert.deepEqual(await back.google({}), { connected: false });
  await assert.rejects(back.google({ GOOGLE_KEY: '{"private_key":"SECRET"' }), (e) => /not complete/.test(e.message) && !/SECRET/.test(e.message));
  const k2 = KEY.replace('x@y', 'z@y'); globalThis.fetch = async (u) => (/token$/.test(u) ? reply({ error: 'invalid_grant' }, 400) : reply({})); await assert.rejects(back.google({ GOOGLE_KEY: k2 }), /refused the key/);
  globalThis.fetch = async (u) => (/token$/.test(u) ? reply({ access_token: 'T', expires_in: 3600 }) : reply({ error: { message: 'User does not have sufficient permission' } }, 403)); await assert.rejects(back.google({ GOOGLE_KEY: k2 }), (e) => /does not know yet/.test(e.message) && e.code === 'connect');
});
test('the live pages are read as Google would', async () => {
  const S = 'https://news.thekisanstore.in'; globalThis.fetch = async (u) => { const p = String(u).slice(S.length); assert.ok(String(u).startsWith(S + '/'));
    if (p === '/robots.txt') return reply('User-agent: *\nAllow: /\n'); if (/sitemap/.test(p)) return reply(`<loc>${S}/news/a/</loc><loc>${S}/en/news/a/</loc><loc>${S}/india/</loc>`);
    return p === '/news/a/' ? reply(`<head><link rel="canonical" href="${S}/news/a/"><link hreflang="hi"><link hreflang="en"><script>{"@type":"NewsArticle"}</script></head>`) : reply('', 404); };
  assert.deepEqual(await back.live(), { reached: true, robots: true, sitemap: true, listed: ['a'], news: true, fresh: ['a'] });
  const [hi, en] = await back.page('a'); assert.deepEqual([hi.status, hi.address, hi.hidden, hi.pair, hi.label, en.status], [200, true, false, true, true, 404]);
});
test('only signed-in editors and owners may ask, and only for plain story addresses', async () => {
  let role = 'owner', out = []; globalThis.fetch = async (u) => { u = String(u); if (u.includes('/rpc/nr_whoami')) return reply({ step: 'in', role }); out.push(u); return reply('', 404); };
  const env = (stage) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'k', GUARD: { idFromName: () => 1, get: () => ({ read: async () => stage && { stage, access: 'A', email: 'e@x' } }) } });
  const go = (p, e, headers = {}, method = 'GET') => worker.fetch(new Request('https://panel.test/api/seo' + p, { method, headers: { cookie: '__Host-nr=' + 'a'.repeat(43), ...headers } }), e, { waitUntil() {} });
  assert.equal((await go('/live', env(null))).status, 401); assert.equal((await go('/live', env('password'))).status, 401); assert.equal((await go('/live', env('in'), { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(out.length, 0); assert.equal((await go('/live', env('in'))).status, 200); assert.deepEqual(await (await go('/google', env('in'))).json(), { connected: false });
  out = []; for (const p of ['/page/..%2F..%2Fx', '/page/a/b', '/page/A', '/page/' + 'a'.repeat(200), '/other', '/page/']) assert.equal((await go(p, env('in'))).status, 404, p); assert.equal(out.length, 0);
  assert.notEqual((await go('/live', env('in'), { origin: 'https://panel.test', 'x-newsroom': '1' }, 'POST')).status, 200);
  role = 'writer'; assert.equal((await go('/live', env('in'))).status, 403); assert.equal((await go('/google', env('in'))).status, 403);
});
test('Connect: Google is told to look only once our front page shows its code', async () => {
  const C = 'abcDEF_123-456789012345678901234567890', k = KEY.replace('x@y', 'c@y'); let shown = false, calls = [];
  globalThis.fetch = async (u, o = {}) => { u = String(u); if (/oauth2/.test(u)) { calls.push('pass ' + JSON.parse(Buffer.from(o.body.get('assertion').split('.')[1], 'base64url')).scope.split('/auth/')[1]); return reply({ access_token: 'T', expires_in: 3600 }); }
    if (u.startsWith('https://news.thekisanstore.in/')) return reply(shown ? `<head><meta name="google-site-verification" content="${C}"></head>` : '<head></head>'); calls.push(`${o.method} ${u}`); if (/v1\/token$/.test(u)) { assert.deepEqual(JSON.parse(o.body), { verificationMethod: 'META', site: { type: 'SITE', identifier: 'https://news.thekisanstore.in/' } }); return reply({ method: 'META', token: `<meta name="google-site-verification" content="${C}" />` }); }
    return o.method === 'PUT' ? new Response(null, { status: 204 }) : reply({ owners: [] }); };
  assert.equal(await back.code({ GOOGLE_KEY: k }), C); assert.deepEqual(await back.connect({ GOOGLE_KEY: k }), { waiting: true }); assert.ok(!calls.some((c) => /webResource/.test(c)));
  shown = true; assert.deepEqual(await back.connect({ GOOGLE_KEY: k }), { done: true }); assert.ok(calls.includes('POST https://www.googleapis.com/siteVerification/v1/webResource?verificationMethod=META')); assert.ok(calls.at(-1).startsWith('PUT https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fnews.thekisanstore.in%2F'));
  assert.deepEqual(calls.filter((c) => /^pass/.test(c)), ['pass siteverification.verify_only', 'pass webmasters']); assert.equal(await back.code({}), null);
  globalThis.fetch = async (u) => (/oauth2/.test(u) ? reply({ access_token: 'T', expires_in: 3600 }) : reply({ error: { message: 'Google Site Verification API has not been used in project 1 before or it is disabled' } }, 403)); await assert.rejects(back.connect({ GOOGLE_KEY: k }), /Switch on the Google Site Verification API/);
  globalThis.fetch = async (u) => (/oauth2/.test(u) ? reply({ access_token: 'T', expires_in: 3600 }) : reply({ token: '"><script>alert(1)</script>' })); assert.equal(await back.code({ GOOGLE_KEY: k }), null, 'only a plain code goes on the site');
});
test('only an owner may press Connect', async () => {
  let role = 'editor'; globalThis.fetch = async (u) => { assert.match(String(u), /nr_whoami/); return reply({ step: 'in', role }); };
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'k', GUARD: { idFromName: () => 1, get: () => ({ read: async () => ({ stage: 'in', access: 'A', email: 'e@x' }) }) } }, go = (p, h = { origin: 'https://panel.test', 'x-newsroom': '1' }) => worker.fetch(new Request('https://panel.test/api/seo' + p, { method: 'POST', headers: { cookie: '__Host-nr=' + 'a'.repeat(43), ...h } }), env, { waitUntil() {} });
  assert.equal((await go('/connect')).status, 403); role = 'owner'; assert.equal((await go('/connect', {})).status, 403); const r = await go('/connect'); assert.equal(r.status, 502); assert.match((await r.json()).error, /no Google key/); assert.equal((await go('/live')).status, 404);
});
