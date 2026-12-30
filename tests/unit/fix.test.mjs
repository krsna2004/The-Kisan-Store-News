// Auto fix: what a rewritten line must pass, and what one press does to one story.
import test from 'node:test'; import assert from 'node:assert/strict'; import { register } from 'node:module';
import { refuse, newTags, propose, apply, wanted, MODELS } from '../../admin/src/fix.js';
import { check } from '../../admin/public/seo.js';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return s==='cloudflare:workers'?{url:'data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}',shortCircuit:true}:n(s,c)}`));
const worker = (await import('../../admin/src/index.js')).default;

const body = (w) => `## Key points\n\n- one\n- two\n\n${(w + ' ').repeat(130)}`;
const LONG = 'Kishan hits 82 as India win the Twenty20 series against Sri Lanka, with the last match still to be played in Pune on Sunday';
const SHORT = 'Kishan hits 82 as India win the series against Sri Lanka before Pune';
const story = (o = {}) => ({ id: '11111111-1111-1111-1111-111111111111', slug: 'a', section: 'sports', status: 'published', live: true, can_edit: true, is_sample: false, changed_since_live: false, version: 3, hero: 'p', breaking: false,
  title_en: LONG, title_hi: 'ईशान किशन के 82 रन से भारत ने श्रीलंका से सीरीज़ जीती', summary_en: 'India sealed the Twenty20 series with a match to spare after a quick 82 from Kishan.', summary_hi: 'सलामी बल्लेबाज़ के तेज़ 82 रनों से भारत ने एक मैच बाकी रहते सीरीज़ अपने नाम की।',
  body_en: body('Kishan India Sri Lanka series Pune Sunday before'), body_hi: body('ईशान किशन भारत श्रीलंका सीरीज़ क्रिकेट'), tags: ['Ishan Kishan', 'India', 'Sri Lanka'], sources: [{ url: 'https://a.b', title: 'A' }, { url: 'https://c.d', title: 'C' }], ...o });
const real = globalThis.fetch; test.afterEach(() => { globalThis.fetch = real; });
const says = (v) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: JSON.stringify(v) }] } }] }), { status: 200 });
const env = { GEMINI_KEY: 'test-key' };

test('the tips Auto fix answers are marked', () => assert.deepEqual(wanted(story()).map((f) => f.field), ['title_en', 'tags']));
test('a good new line passes, and a line that bends the story does not', () => {
  assert.equal(refuse(story(), 'title_en', SHORT), null);
  for (const [v, why] of [['Kishan hits 99 as India win the series against Sri Lanka before Pune', /figure 99/], ['Kishan hits 82 as India and Gambhir win the series against Sri Lanka', /does not name gambhir/],
    ['Kishan hits 82 as India do not win the series against Sri Lanka yet', /turns a/], ['Shocking 82 by Kishan as India win the series against Sri Lanka', /does not name shocking|many of its words|clickbait/i], ['See https://x.y for how India beat Sri Lanka in the series', /link/], [LONG, /did not change/], ['Kishan wins', /letters/],
    ['भारत ने श्रीलंका से सीरीज़ जीती, किशन के 82 रन', /wrong language/], ['A weather report about rain across the northern hills this week', /./]]) assert.match(String(refuse(story(), 'title_en', v)), why, v);
  assert.match(refuse(story({ title_en: 'India plans to host the series against Sri Lanka in Pune again, the board says in a long statement today' }), 'title_en', 'India hosts the series against Sri Lanka in Pune again'), /plan or a claim/);
});
test('new tags must be words of the story', () => {
  assert.deepEqual(newTags(story(), ['क्रिकेट', 'Gambhir', 'Pune', 'India', 'http://x', '<b>', 5]), ['क्रिकेट', 'Pune']);
  assert.deepEqual(newTags(story({ tags: ['1', '2', '3', '4', '5', '6', '7', '8'] }), ['क्रिकेट']), []);
});
test('a refused line is asked for once more, with the reason, and the key goes only to Google', async () => {
  const sent = []; globalThis.fetch = async (u, o) => { sent.push([String(u), o]); return sent.length === 1 ? says({ title_en: 'Kishan hits 99 as India win', tags: ['क्रिकेट'] }) : says({ title_en: SHORT }); };
  const r = await propose(env, story());
  assert.deepEqual(r, { values: { tags: ['Ishan Kishan', 'India', 'Sri Lanka', 'क्रिकेट'], title_en: SHORT }, refused: [] });
  assert.equal(sent.length, 2); assert.match(sent[1][1].body, /was refused/);
  for (const [u, o] of sent) { assert.equal(u, `https://generativelanguage.googleapis.com/v1beta/models/${MODELS[0]}:generateContent`); assert.equal(o.headers['x-goog-api-key'], 'test-key'); assert.equal(o.redirect, 'manual'); }
});
test('problems with Gemini are said in plain words', async () => {
  for (const [status, message, code] of [[429, 'quota', 'limit'], [400, 'API key not valid', 'key'], [403, 'x', 'key'], [500, 'x', 'busy']]) { globalThis.fetch = async () => new Response(JSON.stringify({ error: { message } }), { status }); await assert.rejects(propose(env, story()), (e) => e.code === code && !/test-key/.test(e.message)); }
  const tried = []; globalThis.fetch = async (u) => { tried.push(u); return new Response('{}', { status: 404 }); }; await assert.rejects(propose(env, story()), /no longer offers/); assert.equal(tried.length, MODELS.length);
});
test('a model that is used up or busy hands over to the next one', async () => {
  const tried = []; globalThis.fetch = async (u) => { tried.push(String(u).match(/models\/([^:]+)/)[1]); return tried.length < 3 ? new Response('{}', { status: tried.length === 1 ? 429 : 503 }) : says({ title_en: SHORT, tags: ['क्रिकेट'] }); };
  assert.deepEqual((await propose(env, story())).refused, []); assert.deepEqual(tried, MODELS);
});
test('a line that passed is kept when the limit ends the second try', async () => {
  let n = 0; globalThis.fetch = async () => (n++ ? new Response('{}', { status: 429 }) : says({ title_en: SHORT, tags: ['Gambhir'] }));
  const r = await propose(env, story()); assert.deepEqual(r.values, { title_en: SHORT }); assert.equal(r.refused[0][0], 'tags');
});
test('one press saves and publishes only the lines that passed, and leaves unfinished edits alone', async () => {
  globalThis.fetch = async () => says({ title_en: SHORT, tags: ['Gambhir'] });
  const calls = [], as = async (name, b) => { calls.push([name, b]); return { version: 4 }; };
  const r = await apply(env, story(), as);
  assert.deepEqual(r.changed, [{ field: 'title_en', was: LONG, now: SHORT }]); assert.equal(r.refused[0][0], 'tags'); assert.equal(r.version, 5);
  assert.deepEqual(calls.map((c) => c[0]), ['article_save', 'article_move']); assert.equal(calls[0][1].p_version, 3); assert.equal(calls[0][1].p.body_en, story().body_en); assert.deepEqual(calls[1][1], { p_id: story().id, p_version: 4, p_to: 'publish', p_opts: {} });
  assert.equal(check({ ...story(), title_en: SHORT }).some((f) => f.field === 'title_en'), false);
  for (const o of [{ changed_since_live: true }, { live: false }, { can_edit: false }, { is_sample: true }]) assert.ok((await apply(env, story(o), () => assert.fail('nothing may be saved'))).skipped);
  await assert.rejects(apply({}, story(), as), (e) => e.code === 'nokey');
  await assert.rejects(apply(env, story(), async (name) => { if (name === 'article_move') throw new Error('x'); return { version: 4 }; }), /did not go live/);
});
test('only a signed-in editor or owner, from the panel itself, may press it', async () => {
  let role = 'writer', asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return new Response(JSON.stringify(String(u).includes('nr_whoami') ? { step: 'in', role } : story()), { status: 200 }); };
  const e = (stage) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_KEY: 'k', GUARD: { idFromName: () => 1, get: () => ({ read: async () => stage && { stage, access: 'A', email: 'e@x' } }) } });
  const go = (stage, h = { origin: 'https://panel.test', 'x-newsroom': '1' }, id = story().id) => worker.fetch(new Request('https://panel.test/api/seo/fix', { method: 'POST', headers: { cookie: '__Host-nr=' + 'a'.repeat(43), 'content-type': 'application/json', ...h }, body: JSON.stringify({ id }) }), e(stage), { waitUntil() {} });
  assert.equal((await go(null)).status, 401); assert.equal((await go('password')).status, 401); assert.equal((await go('in', {})).status, 403); assert.equal((await go('in', undefined, 'x')).status, 400); assert.equal(asked.length, 0);
  assert.equal((await go('in')).status, 403); role = 'editor'; const r = await go('in'); assert.equal(r.status, 502); assert.equal((await r.json()).code, 'nokey');
});
