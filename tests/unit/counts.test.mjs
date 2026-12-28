import test from 'node:test'; import assert from 'node:assert/strict'; import { DatabaseSync } from 'node:sqlite'; import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){return s==='cloudflare:workers'?{url:'data:text/javascript,export class DurableObject{constructor(c,e){this.ctx=c;this.env=e}}',shortCircuit:true}:n(s,c)}`));
const { Counts } = await import('../../admin/src/counts.js');
const { parseHit, indiaDay } = await import('../../admin/src/hit.js');
const make = () => { const db = new DatabaseSync(':memory:'); return new Counts({ storage: { sql: { exec(q, ...a) { if (!a.length && /create table/.test(q)) { db.exec(q); return { toArray: () => [] }; } const r = db.prepare(q).all(...a); return { toArray: () => r }; } } } }, {}); };

test('only the few fixed messages are accepted', () => {
  for (const ok of [{ e: 'visit', a: 'off', b: 'new' }, { e: 'open', a: 'on', f: 1 }, { e: 'read', a: 'hold' }]) assert.deepEqual(parseHit(JSON.stringify(ok)), ok);
  for (const bad of ['', 'x', 'null', '[]', '{}', '{"e":"visit","a":"off"}', '{"e":"visit","a":"off","b":"yesterday"}', '{"e":"open","a":"on","f":2}', '{"e":"read","a":"on","b":"new"}', '{"e":"read","a":"me@x.in"}', '{"e":"read","a":"on","id":"7"}', '{"e":"read","a":"on"' + ' '.repeat(100) + '}']) assert.equal(parseHit(bad), null, bad);
});

test('messages add up to daily totals, and nothing else is stored', () => {
  const c = make(), day = indiaDay(Date.now());
  for (const h of [{ e: 'visit', a: 'off', b: 'new' }, { e: 'visit', a: 'off', b: 'week' }, { e: 'open', a: 'on', f: 1 }, { e: 'open', a: 'on', f: 0 }, { e: 'read', a: 'on' }]) c.add(h);
  const got = Object.fromEntries(c.report().map((r) => [`${r.day} ${r.arm} ${r.k}`, r.n]));
  assert.deepEqual(got, { [`${day} off visits`]: 2, [`${day} off back_new`]: 1, [`${day} off back_week`]: 1, [`${day} on opens`]: 2, [`${day} on from_list`]: 1, [`${day} on reads`]: 1 });
});

test('a day runs by India’s clock', () => { assert.equal(indiaDay(Date.parse('2026-12-28T18:29:00Z')), '2026-12-28'); assert.equal(indiaDay(Date.parse('2026-12-28T18:31:00Z')), '2026-12-29'); });

const worker = (await import('../../admin/src/index.js')).default;
const send = async (body, headers = {}, { limited = false, method = 'POST' } = {}) => {
  const got = [], env = { SUPABASE_URL: 'http://x', SUPABASE_KEY: 'k', API_LIMIT: { limit: async () => ({ success: !limited }) }, COUNTS: { idFromName: () => 'i', get: () => ({ add: (h) => got.push(h) }) } };
  const r = await worker.fetch(new Request('https://admin.example/count', { method, body: method === 'POST' ? body : undefined, headers: { origin: 'https://news.thekisanstore.in', 'user-agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', ...headers } }), env, {});
  return { status: r.status, got };
};
test('the counter counts only our own site’s readers, and answers the same either way', async () => {
  const B = '{"e":"read","a":"off"}';
  assert.deepEqual(await send(B), { status: 204, got: [{ e: 'read', a: 'off' }] });
  for (const [h, o] of [[{ origin: 'https://evil.example' }], [{ origin: '' }], [{ 'sec-gpc': '1' }], [{ dnt: '1' }], [{ 'user-agent': 'Googlebot/2.1' }], [{}, { limited: true }], [{}, { method: 'GET' }]]) assert.deepEqual(await send(B, h, o), { status: 204, got: [] }, JSON.stringify([h, o]));
  for (const bad of ['x', 'y'.repeat(5000)]) assert.deepEqual((await send(bad)).got, []);
});
