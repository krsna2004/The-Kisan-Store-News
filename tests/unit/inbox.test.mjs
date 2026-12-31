import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { execFileSync, execFile } from 'node:child_process';
import { shapeProblems, inspect, kind, cover, arrivals, nameOf, trusted, pages, altOf } from '../../desk/inbox.mjs';
import { dimensions, classifyLicense, filterCommonsPages } from '../../desk/photo.mjs';
const ROOT = path.join(import.meta.dirname, '../..');
const REAL_COVER = fs.readFileSync(path.join(ROOT, 'samples/media/08ef9c36-1ae9-4bdf-a969-8abf63309575/1600.jpg'));
const good = () => JSON.parse(fs.readFileSync(new URL('../../.agents/skills/tks-story/example-story.json', import.meta.url), 'utf8'));
const FACTS = ['six new lifts were opened at the station on 12 March 2026', 'the lifts link all 4 platforms with the main footbridge', 'the project was completed at a cost of ₹18 crore', 'every lift has room for 20 people at a time', 'work went on for 14 months while trains kept running', 'around 1.2 lakh passengers use the station every day', 'the railway said 2 escalators are planned at the same station', 'they will work from 4 AM to midnight each day'].join('. ');
const page = (more = {}) => async (urls) => ({ why: [], src: urls.map((url, i) => ({ url, name: nameOf(url), title: 'Railway station gets new lifts ' + 'AB'[i], text: FACTS, at: Date.now(), official: false, ...more[i] })) });
const run = (f, more) => { const s = good(); s.slug = 'example-railway-station-gets-new-lifts'; f?.(s); return inspect(s, page(more)); };

// Tiny pure-Node PNG generator so tests run cleanly without depending on ImageMagick or Pillow.
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pngChunk = (type, data) => { const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length, 0); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0); return Buffer.concat([len, t, data, crc]); };
const makePng = (w, h, pixelFn) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { const off = y * (w * 3 + 1); raw[off] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixelFn(x, y, w, h); raw[off + 1 + x * 3] = r; raw[off + 2 + x * 3] = g; raw[off + 3 + x * 3] = b; } }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
};

test('the example in the guide passes every check', async () => { assert.deepEqual(shapeProblems(good()), []); const x = await run(); assert.deepEqual(x.bad, []); assert.ok(x.story.body_hi.startsWith('## मुख्य बातें') && x.story.body_en.startsWith('## Key points')); });
test('a broken shape is refused before anything is opened', async () => {
  for (const f of [(s) => { s.section = 'politics'; }, (s) => { s.sources = ['http://a.in/x']; }, (s) => { s.sources = ['https://10.0.0.1/x']; }, (s) => { s.sources = ['https://user:x@a.in/']; }, (s) => { s.sources = ['https://a.in:8080/']; }, (s) => { s.picture_hi = 5; }, (s) => { s.picture_rights = 'stolen'; }, (s) => { s.picture_rights = 'creative_commons'; delete s.picture_credit; }, (s) => { s.picture_rights = 'public_domain'; delete s.picture_source_url; }, (s) => { s.picture_rights = 'press_release'; s.picture_source_url = 'http://pib.gov.in/x'; }, (s) => { delete s.hi; }, (s) => { s.hi.parts.pop(); }, (s) => { s.en.parts[0].table = { head: ['a', 'b'], rows: [['1'], ['2']] }; }, (s) => { s.en.title = { toString: 1 }; }])
    { const s = good(); f(s); let opened = false; const x = await inspect(s, async () => { opened = true; return { src: [], why: [] }; }); assert.ok(x.fatal && x.bad.length, f.toString()); assert.equal(opened, false); }
  for (const s of [null, [], 'x', 5]) assert.ok(shapeProblems(s).length);
});
test('picture attribution metadata is passed through altOf', () => {
  const real = altOf(good());
  assert.equal(real.rights, 'creative_commons');
  assert.equal(real.credit, good().picture_credit);
  assert.equal(real.source_url, good().picture_source_url);
  const ai = good();
  ai.picture_rights = 'ai_generated';
  delete ai.picture_credit;
  delete ai.picture_source_url;
  delete ai.picture_hi;
  const aiAlt = altOf(ai);
  assert.equal(aiAlt.rights, 'ai_generated');
  assert.equal(aiAlt.credit, 'TKS News');
  assert.equal(aiAlt.source_url, '');
  assert.ok(aiAlt.alt_hi.startsWith('सांकेतिक तस्वीर'));
});
test('invented facts, figures, names and links are caught', async () => {
  let x = await run((s) => { s.en.intro = 'It cost ₹987 crore. ' + [s.en.intro].flat().join(' '); }); assert.ok(x.bad.some((b) => /987/.test(b)));
  x = await run((s) => { s.en.intro = 'The work was praised by Ramesh Kumar. ' + [s.en.intro].flat().join(' '); }); assert.ok(x.bad.some((b) => /ramesh/.test(b)));
  x = await run((s) => { s.en.parts[0].text = ['Visit https://evil.example now for more about it.']; }); assert.ok(x.bad.some((b) => /web addresses/.test(b)));
  x = await run((s) => { s.en.title = 'Party wins the assembly election with a large majority'; }); assert.ok(x.fatal);
  const one = await inspect(good(), async (u) => { const p = await page()(u); p.src.length = 1; return p; }); assert.ok(one.fatal);
});
test('only real pictures of a fair size are taken as covers', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cover-'));
  const smallPng = makePng(300, 200, () => [255, 0, 0]);
  const solidPng = makePng(1376, 768, () => [20, 60, 140]);
  const gradPng = makePng(1376, 768, (x, y, w, h) => [Math.round(255 * x / w), Math.round(200 * y / h), 60]);
  cover(REAL_COVER, path.join(d, 'o'));
  assert.equal(kind(fs.readFileSync(path.join(d, 'o/1600.jpg'))), 'jpeg');
  assert.equal(kind(fs.readFileSync(path.join(d, 'o/800.jpg'))), 'jpeg');
  assert.throws(() => cover(smallPng, path.join(d, 'p')), /at least/);
  assert.throws(() => cover(solidPng, path.join(d, 's')), /blank|gradient/i);
  assert.throws(() => cover(gradPng, path.join(d, 'g')), /blank|gradient/i);
  assert.throws(() => cover(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="/etc/passwd"/></svg>'), path.join(d, 'q')), /not a JPEG/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('photo dimension parser and Commons license filter work cleanly', () => {
  const realDim = dimensions(REAL_COVER);
  assert.equal(realDim.kind, 'jpeg');
  assert.ok(realDim.width >= 1000 && realDim.height >= 560);
  const pngDim = dimensions(makePng(1200, 675, () => [1, 2, 3]));
  assert.deepEqual(pngDim, { kind: 'png', width: 1200, height: 675 });
  assert.equal(classifyLicense('CC BY-SA 4.0'), 'creative_commons');
  assert.equal(classifyLicense('GODL-India'), 'creative_commons');
  assert.equal(classifyLicense('Public domain'), 'public_domain');
  assert.equal(classifyLicense('CC0'), 'public_domain');
  assert.equal(classifyLicense('CC BY-NC 4.0'), null);
  assert.equal(classifyLicense('CC BY-ND 2.0'), null);
  assert.equal(classifyLicense('Fair use'), null);
  const mkPage = (title, w, h, mime, lic, artist = 'Photog') => ({ title, imageinfo: [{ width: w, height: h, mime, url: 'https://upload.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/' + title, extmetadata: { LicenseShortName: { value: lic }, Artist: { value: `<a>${artist}</a>` } } }] });
  const filtered = filterCommonsPages([
    mkPage('File:ISRO_rocket.jpg', 1600, 900, 'image/jpeg', 'GODL-India', 'ISRO'),
    mkPage('File:Public_view.jpg', 1400, 900, 'image/jpeg', 'Public domain', 'NASA'),
    mkPage('File:NC_photo.jpg', 1600, 900, 'image/jpeg', 'CC BY-NC 4.0'),
    mkPage('File:ND_photo.jpg', 1600, 900, 'image/jpeg', 'CC BY-ND 4.0'),
    mkPage('File:Portrait.jpg', 600, 900, 'image/jpeg', 'CC BY 4.0'),
    mkPage('File:Tiny.jpg', 500, 300, 'image/jpeg', 'CC BY 4.0'),
    mkPage('File:Vector.svg', 1600, 900, 'image/svg+xml', 'CC BY 4.0'),
    mkPage('File:Company_logo.png', 1600, 900, 'image/png', 'CC BY 4.0'),
  ]);
  assert.deepEqual(filtered.map((x) => [x.title, x.rights]), [['File:ISRO_rocket.jpg', 'creative_commons'], ['File:Public_view.jpg', 'public_domain']]);
  assert.equal(filtered[0].credit, 'ISRO / Wikimedia Commons (GODL-India)');
});
test('stories are found on their own branches, as data only', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'arrive-')), up = path.join(d, 'up'), me = path.join(d, 'me'), g = (c, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: c, stdio: ['ignore', 'pipe', 'ignore'] });
  fs.mkdirSync(up); g(up, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(up, 'a'), 'a'); g(up, 'add', '.'); g(up, 'commit', '-qm', 'a'); execFileSync('git', ['clone', '-q', up, me], { stdio: 'ignore' });
  const send = (branch, dir, files) => { g(up, 'checkout', '-q', '-b', branch, 'main'); for (const [n, t] of files) { fs.mkdirSync(path.join(up, dir), { recursive: true }); if (t === 'LINK') fs.symlinkSync('/etc/passwd', path.join(up, dir, n)); else fs.writeFileSync(path.join(up, dir, n), t); } g(up, 'add', '-A'); g(up, 'commit', '-qm', 'x'); };
  send('bot/news-one', 'desk/inbox/a-good-story', [['story.json', '{}'], ['cover.png', 'x'], ['run.mjs', 'evil']]); send('bot/other', 'desk/inbox/not-this-one', [['story.json', '{}']]); send('bot/news-two', 'desk/inbox/Bad Name', [['story.json', '{}']]); send('bot/news-three', 'desk/inbox/a-linked-story', [['story.json', 'LINK']]);
  send('bot/extra-mine', 'desk/inbox/my-own-extra-story', [['story.json', '{}']]); send('bot/draft-later', 'desk/inbox/my-own-draft-story', [['story.json', '{}']]); send('bot/extras-no', 'desk/inbox/not-this-either', [['story.json', '{}']]);
  const was = process.cwd(); process.chdir(me); try { const r = arrivals(); assert.deepEqual(r.map((x) => [x.branch, x.kind, x.slug, !!x.cover]).sort(), [['bot/draft-later', 'draft', 'my-own-draft-story', false], ['bot/extra-mine', 'extra', 'my-own-extra-story', false], ['bot/news-one', 'daily', 'a-good-story', true]]); assert.deepEqual(arrivals(Date.now() + 3 * 864e5), []); } finally { process.chdir(was); }
});
test('the headline is held to more than the text', async () => {
  let x = await run(null, { 1: { text: FACTS.replace('six new', 'several') + ' word'.repeat(9) } }); assert.ok(x.bad.some((b) => /only one source gives the figure 6/.test(b)), x.bad.join());
  x = await run((s) => { s.hi.title = 'रेलवे स्टेशन पर 20 करोड़ की 14 नई लिफ़्ट शुरू हुईं'; s.en.parts.forEach((p) => { p.text = p.text.map((t) => t.replace('20 people', 'many people')); if (p.list) p.list = p.list.map((t) => t.replace('20 people', 'many people')); }); }); assert.ok(x.bad.some((b) => /Hindi title or summary: figures/.test(b)), x.bad.join());
  const plan = { 0: { title: 'Railway proposes new lifts' }, 1: { title: 'Railway plans 6 lifts at station' } }; x = await run((s) => { s.en.title = 'Railway station gets 6 new lifts on all its platforms'; s.en.summary = 'The ₹18 crore project took 14 months and helps older passengers with heavy bags.'; }, plan); assert.ok(x.bad.some((b) => /plan or a claim/.test(b)), x.bad.join());
  x = await run((s) => { s.en.title = 'Railway plans 6 new lifts to link all its platforms'; }, plan); assert.deepEqual(x.bad, []);
});
test('a table that differs between the languages is caught', async () => { const x = await run((s) => { s.en.parts[1].table.rows[1][1] = '12 months'; }); assert.ok(x.bad.some((b) => /row 2: English says 12 and Hindi says 14/.test(b)), x.bad.join()); });
test('only trusted publishers count, and only the real ones', async () => {
  for (const u of ['https://www.thehindu.com/x', 'https://sports.ndtv.com/x', 'https://www.pib.gov.in/x', 'https://newsable.asianetnews.com/x']) assert.ok(trusted(u), u); for (const u of ['https://notthehindu.com/x', 'https://thehindu.com.evil.example/x', 'https://blog.example/x']) assert.ok(!trusted(u), u);
  const r = await pages(['https://blog.example/x']); assert.deepEqual(r.src, []); assert.match(r.why[0], /not on the list/);
  assert.equal(altOf(good()).alt_en, good().picture);
  const realNoHi = good(); delete realNoHi.picture_hi; assert.equal(altOf(realNoHi).alt_hi, realNoHi.hi.title);
  const aiNoHi = good(); aiNoHi.picture_rights = 'ai_generated'; delete aiNoHi.picture_hi; assert.ok(altOf(aiNoHi).alt_hi.startsWith('सांकेतिक तस्वीर'));
});
test('several stories are sent at the same moment without touching the working folder', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'send-')), up = path.join(d, 'up.git'), me = path.join(d, 'me'), g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: me, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  execFileSync('git', ['init', '-q', '--bare', up]); fs.mkdirSync(me); g('init', '-q', '-b', 'main'); for (const x of ['desk', 'admin/src', 'admin/public', 'site']) fs.cpSync(path.join(ROOT, x), path.join(me, x), { recursive: true, filter: (f) => !/\/(?:covers|fonts|today|inbox)(?:\/|$)/.test(f) }); fs.writeFileSync(path.join(me, 'package.json'), '{"type":"module"}'); fs.writeFileSync(path.join(me, '.gitignore'), 'desk/today/\n');
  g('add', '.'); g('commit', '-qm', 'a'); g('remote', 'add', 'origin', up); g('push', '-q', 'origin', 'main'); g('fetch', '-q'); const head = g('rev-parse', 'HEAD');
  // A stand-in for the news sites, so that the real command runs from start to end.
  fs.writeFileSync(path.join(d, 'web.mjs'), `globalThis.fetch = async (u) => { const t = String(u).endsWith('robots.txt') ? '' : '<title>Railway station gets new lifts</title>' + ${JSON.stringify(FACTS)}.split('. ').map((x) => '<p>' + x + ' and that is all we know about this part of it today</p>').join(''); return { ok: true, status: 200, url: String(u), text: async () => t }; };`);
  const runTool = (...args) => new Promise((z) => execFile('node', ['--import', path.join(d, 'web.mjs'), 'desk/tool.mjs', ...args], { cwd: me }, (e, out, err) => z({ code: e?.code || 0, out: out + err })));
  const send = async (slug) => (await runTool('send', slug)).out;
  const slugs = ['first-example-lift-story', 'second-example-lift-story', 'third-example-lift-story'];
  for (const x of slugs) { fs.mkdirSync(path.join(me, 'desk/inbox', x), { recursive: true }); fs.writeFileSync(path.join(me, 'desk/inbox', x, 'story.json'), JSON.stringify(good())); fs.writeFileSync(path.join(me, 'desk/inbox', x, 'cover.jpg'), REAL_COVER); }
  const said = await Promise.all(slugs.map(send)); for (const [i, t] of said.entries()) assert.match(t, new RegExp('SENT ' + slugs[i]), t);
  for (const x of slugs) assert.equal(g('ls-tree', '-r', '--name-only', `refs/remotes/origin/bot/news-${x}`, 'desk/inbox/').trim(), `desk/inbox/${x}/cover.jpg\ndesk/inbox/${x}/story.json`);
  assert.equal(g('rev-parse', 'HEAD'), head); assert.equal(g('diff', '--cached', '--name-only'), '');

  // verify succeeds for pushed valid stories (with distinct titles — tweak titles so batch dedupe passes)
  const vOk = await runTool('verify', slugs[0]);
  assert.equal(vOk.code, 0, vOk.out);
  assert.match(vOk.out, new RegExp(`OK ${slugs[0]} \\| bot/news-${slugs[0]} \\| creative_commons:`));

  // send rejects missing cover
  const noCovSlug = 'no-cover-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', noCovSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', noCovSlug, 'story.json'), JSON.stringify(good()));
  assert.match(await send(noCovSlug), /Missing cover image/);
  const vFail = await runTool('verify', noCovSlug);
  assert.notEqual(vFail.code, 0);
  assert.match(vFail.out, /FAIL no-cover-lift-story/);

  // send rejects synthetic gradient cover
  const gradSlug = 'gradient-cover-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', gradSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', gradSlug, 'story.json'), JSON.stringify(good()));
  fs.writeFileSync(path.join(me, 'desk/inbox', gradSlug, 'cover.png'), makePng(1376, 768, (x, y, w, h) => [Math.round(255 * x / w), Math.round(200 * y / h), 60]));
  assert.match(await send(gradSlug), /blank|gradient/i);

  // send rejects missing picture_rights
  const noRightsSlug = 'no-rights-lift-story';
  const noRights = good(); delete noRights.picture_rights;
  fs.mkdirSync(path.join(me, 'desk/inbox', noRightsSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', noRightsSlug, 'story.json'), JSON.stringify(noRights));
  fs.writeFileSync(path.join(me, 'desk/inbox', noRightsSlug, 'cover.jpg'), REAL_COVER);
  assert.match(await send(noRightsSlug), /picture_rights is required/);

  // The owner's own stories go on branches of their own, and nothing else may follow the name.
  const own = async (slug, ...f) => (await runTool('send', slug, ...f)).out;
  for (const [x, f, b] of [['fourth-example-lift-story', '--extra', 'extra'], ['fifth-example-lift-story', '--draft', 'draft']]) {
    fs.mkdirSync(path.join(me, 'desk/inbox', x), { recursive: true });
    fs.writeFileSync(path.join(me, 'desk/inbox', x, 'story.json'), JSON.stringify(good()));
    fs.writeFileSync(path.join(me, 'desk/inbox', x, 'cover.jpg'), REAL_COVER);
    assert.match(await own(x, f), new RegExp('SENT ' + x)); g('fetch', '-q');
    assert.equal(g('ls-tree', '-r', '--name-only', `refs/remotes/origin/bot/${b}-${x}`, 'desk/inbox/').trim(), `desk/inbox/${x}/cover.jpg\ndesk/inbox/${x}/story.json`);
  }
  assert.match(await own('fourth-example-lift-story', '--publish'), /^Use:/m); assert.match(await own('fourth-example-lift-story', '--extra', '--draft'), /^Use:/m);
  const s = good(); s.en.intro = 'It cost ₹987 crore. ' + s.en.intro;
  fs.mkdirSync(path.join(me, 'desk/inbox/a-wrong-lift-story'));
  fs.writeFileSync(path.join(me, 'desk/inbox/a-wrong-lift-story/story.json'), JSON.stringify(s));
  fs.writeFileSync(path.join(me, 'desk/inbox/a-wrong-lift-story/cover.jpg'), REAL_COVER);
  assert.match(await send('a-wrong-lift-story'), /NOT SENT[\s\S]*987/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('publishers are named from the address', () => { assert.equal(nameOf('https://www.thehindu.com/x'), 'The Hindu'); assert.equal(nameOf('https://www.bbc.com/news/x'), 'BBC News'); assert.equal(nameOf('https://sports.ndtv.com/x'), 'NDTV'); assert.equal(nameOf('https://notthehindu.com/x'), 'notthehindu.com'); });
