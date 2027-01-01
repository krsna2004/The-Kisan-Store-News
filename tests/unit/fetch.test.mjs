// The site builder's download step: old pictures come from the live site, new ones from the newsroom.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { execFile } from 'node:child_process';
const ROOT = path.join(import.meta.dirname, '../..'), PICS = path.join(ROOT, 'samples/media'), ids = fs.readdirSync(PICS).slice(0, 3), file = (id, n) => fs.readFileSync(path.join(PICS, id, n + '.jpg'));
const serve = (fn) => new Promise((ok) => { const s = http.createServer(fn).listen(0, '127.0.0.1', () => ok({ at: `http://127.0.0.1:${s.address().port}`, stop: () => { s.closeAllConnections(); s.close(); } })); });
async function run(live) {
  const asked = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fetch-'));
  const room = await serve((q, r) => { asked.push(q.url); const m = q.url.match(/^\/export\/media\/(.+)\/(\d+)\.jpg$/);
    if (m) return r.end(file(m[1], m[2])); r.end(JSON.stringify(q.url === '/export/version' ? { version: '1' } : { articles: [], media: ids.map((id) => ({ id })) })); });
  const site = await serve(live);
  const out = await new Promise((ok) => execFile(process.execPath, [path.join(ROOT, 'site/fetch.mjs'), '--force'], { cwd: dir, env: { PATH: process.env.PATH, ADMIN: room.at, LIVE: site.at + '/version.json', NO_WEATHER: '1', TEST_PASS: 'x' } }, (e, so, se) => ok({ code: e ? e.code : 0, text: so + se })));
  room.stop(); site.stop(); assert.equal(out.code, 0, out.text);
  for (const id of ids) for (const n of [1600, 800]) assert.ok(fs.readFileSync(path.join(dir, 'media', id, n + '.jpg')).equals(file(id, n)), `${id} ${n}`);
  fs.rmSync(dir, { recursive: true }); return { asked: asked.filter((u) => u.includes('/media/')), text: out.text };
}
const pic = (u) => u.match(/^\/media\/(.+)\/(\d+)\.jpg$/);
test('pictures already on the live site are not downloaded from the newsroom again', async () => {
  const r = await run((q, s) => { const m = pic(q.url); if (!m || m[1] === ids[2]) { s.statusCode = 404; return s.end('no'); } s.end(file(m[1], m[2])); });
  assert.deepEqual(r.asked.sort(), [`/export/media/${ids[2]}/1600.jpg`, `/export/media/${ids[2]}/800.jpg`]);
});
test('a damaged or missing copy on the live site is replaced from the newsroom', async () => { assert.equal((await run((q, s) => s.end('<html>not a picture</html>'))).asked.length, 6); });
test('if the live site does not answer, every picture comes from the newsroom', async () => { const r = await run((q) => q.socket.destroy()); assert.equal(r.asked.length, 6); assert.match(r.text, /did not answer/); });
