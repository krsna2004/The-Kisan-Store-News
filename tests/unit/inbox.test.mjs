import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib'; import { execFileSync, execFile } from 'node:child_process';
import { shapeProblems, inspect, offlineInspect, kind, cover, arrivals, nameOf, trusted, pages, altOf } from '../../desk/inbox.mjs';
import { dimensions, classifyLicense, filterCommonsPages, scorePhotoCandidate } from '../../desk/photo.mjs';
import { table, filler } from '../../desk/run.mjs'; import { photoFits } from '../../desk/checks.mjs';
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
  for (const f of [
    (s) => { s.section = 'politics'; },
    (s) => { s.sources = ['http://a.in/x']; },
    (s) => { s.sources = ['https://10.0.0.1/x']; },
    (s) => { s.sources = ['https://user:x@a.in/']; },
    (s) => { s.sources = ['https://a.in:8080/']; },
    (s) => { s.sources = ['https://www.hindustantimes.com/india-news/a-story', 'https://www.livemint.com/news/b-story']; },
    (s) => { s.sources = ['https://www.thehindu.com/story-one', 'https://www.thehindubusinessline.com/story-two']; },
    (s) => { s.sources = ['https://www.thehindu.com/story-one', 'https://www.ndtv.com/entertainment']; },
    (s) => { s.sources = ['https://www.thehindu.com/story-one', 'https://www.ndtv.com/videos/clip-123']; },
    (s) => { s.picture_hi = 5; },
    (s) => { s.picture_rights = 'stolen'; },
    (s) => { s.picture_rights = 'creative_commons'; delete s.picture_credit; },
    (s) => { s.picture_rights = 'public_domain'; delete s.picture_source_url; },
    (s) => { s.picture_rights = 'press_release'; s.picture_source_url = 'http://pib.gov.in/x'; },
    (s) => { delete s.hi; },
    (s) => { s.hi.parts.pop(); },
    (s) => { s.en.parts[0].table = { head: ['a', 'b'], rows: [['1'], ['2']] }; },
    (s) => { s.en.title = { toString: 1 }; },
  ]) { const s = good(); f(s); let opened = false; const x = await inspect(s, async () => { opened = true; return { src: [], why: [] }; }); assert.ok(x.fatal && x.bad.length, f.toString()); assert.equal(opened, false); }
  for (const s of [null, [], 'x', 5]) assert.ok(shapeProblems(s).length);
});
test('offlineInspect enforces CI-readability and NEVER rules without live fetches', () => {
  const blocked = good();
  blocked.sources = ['https://www.reuters.com/world/india/test-story', 'https://timesofindia.indiatimes.com/india/test-story/articleshow/123.cms'];
  assert.ok(offlineInspect(blocked).fatal);
  const badTopic = good();
  badTopic.en.title = 'Party wins the assembly election with a large majority';
  assert.ok(offlineInspect(badTopic).fatal);
  const ok = good(); ok.slug = 'example-railway-station-gets-new-lifts';
  assert.deepEqual(offlineInspect(ok).bad, []);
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
test('photo dimension parser, Commons license filter, and candidate scoring work cleanly', () => {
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
    mkPage('File:Kit_trousers_long.png', 1600, 1280, 'image/png', 'CC BY-SA 3.0'),
    mkPage('File:NC_photo.jpg', 1600, 900, 'image/jpeg', 'CC BY-NC 4.0'),
    mkPage('File:ND_photo.jpg', 1600, 900, 'image/jpeg', 'CC BY-ND 4.0'),
    mkPage('File:Portrait.jpg', 600, 900, 'image/jpeg', 'CC BY 4.0'),
    mkPage('File:Tiny.jpg', 500, 300, 'image/jpeg', 'CC BY 4.0'),
    mkPage('File:Vector.svg', 1600, 900, 'image/svg+xml', 'CC BY 4.0'),
    mkPage('File:Company_logo.png', 1600, 900, 'image/png', 'CC BY 4.0'),
  ]);
  assert.deepEqual(filtered.map((x) => [x.title, x.rights]), [['File:ISRO_rocket.jpg', 'creative_commons'], ['File:Public_view.jpg', 'public_domain']]);
  assert.equal(filtered[0].credit, 'ISRO / Wikimedia Commons (GODL-India)');

  const official = scorePhotoCandidate({ title: 'Official press photo', width: 1600, height: 900, priority: 1, isLead: false, description: '', date: '2026' }, 'Mumbai skyline');
  const leadModern = scorePhotoCandidate({ title: 'File:Mumbai_skyline.jpg', width: 1600, height: 900, priority: 2, isLead: true, description: 'Modern Mumbai skyline view', date: '2024' }, 'Mumbai skyline');
  const vintage = scorePhotoCandidate({ title: 'File:Gateway_of_India_1911.jpg', width: 1600, height: 1200, priority: 2, isLead: false, description: 'Mumbai 1911', date: '1911' }, 'Mumbai skyline');
  assert.ok(official > leadModern && leadModern > vintage, `scores: official=${official}, lead=${leadModern}, vintage=${vintage}`);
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
test('only the 24 authentic publishers and official bodies count', async () => {
  for (const u of [
    'https://www.reuters.com/x', 'https://www.bbc.com/news/x', 'https://apnews.com/x', 'https://www.nytimes.com/x',
    'https://www.wsj.com/x', 'https://www.ft.com/x', 'https://www.economist.com/x', 'https://www.pbs.org/x',
    'https://www.dw.com/x', 'https://www.csmonitor.com/x', 'https://www.theguardian.com/x', 'https://www.npr.org/x',
    'https://www.france24.com/x', 'https://www.aljazeera.com/x', 'https://english.elpais.com/x', 'https://www.nbcnews.com/x',
    'https://www.cnn.com/x', 'https://www.foxnews.com/x', 'https://www.bloomberg.com/x', 'https://sports.ndtv.com/x',
    'https://www.ptinews.com/x', 'https://www.thehindu.com/x', 'https://timesofindia.indiatimes.com/x',
    'https://www.bhaskar.com/x', 'https://www.pib.gov.in/x', 'https://www.nasa.gov/x',
  ]) assert.ok(trusted(u), u);
  for (const u of ['https://notthehindu.com/x', 'https://thehindu.com.evil.example/x', 'https://www.hindustantimes.com/x', 'https://www.livemint.com/x', 'https://newsable.asianetnews.com/x', 'https://blog.example/x']) assert.ok(!trusted(u), u);
  const r = await pages(['https://blog.example/x']); assert.deepEqual(r.src, []); assert.match(r.why[0], /not on the list/);
  assert.equal(altOf(good()).alt_en, good().picture);
  const realNoHi = good(); delete realNoHi.picture_hi; assert.equal(altOf(realNoHi).alt_hi, realNoHi.hi.title);
  const aiNoHi = good(); aiNoHi.picture_rights = 'ai_generated'; delete aiNoHi.picture_hi; assert.ok(altOf(aiNoHi).alt_hi.startsWith('सांकेतिक तस्वीर'));
});
test('several stories are sent concurrently and send/verify enforce cover, reuse, duplicate, and offline gates', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'send-')), up = path.join(d, 'up.git'), me = path.join(d, 'me'), g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: me, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  execFileSync('git', ['init', '-q', '--bare', up]); fs.mkdirSync(me); g('init', '-q', '-b', 'main'); for (const x of ['desk', 'admin/src', 'admin/public', 'site']) fs.cpSync(path.join(ROOT, x), path.join(me, x), { recursive: true, filter: (f) => !/\/(?:covers|fonts|today|inbox)(?:\/|$)/.test(f) }); fs.writeFileSync(path.join(me, 'package.json'), '{"type":"module"}'); fs.writeFileSync(path.join(me, '.gitignore'), 'desk/today/\n');
  fs.mkdirSync(path.join(me, 'desk/covers/old-story'), { recursive: true });
  const RECYCLED_COVER = makePng(1200, 675, (x, y) => [((x * 37) ^ (y * 17)) & 255, ((x * 13) + (y * 29)) & 255, ((x * 7) ^ (y * 53)) & 255]);
  fs.writeFileSync(path.join(me, 'desk/covers/old-story/1600.jpg'), RECYCLED_COVER);
  g('add', '.'); g('commit', '-qm', 'a'); g('remote', 'add', 'origin', up); g('push', '-q', 'origin', 'main'); g('fetch', '-q'); const head = g('rev-parse', 'HEAD');
  const storyWithTitle = (t) => { const x = good(); x.en.title = t; return x; };
  // A stand-in for the news sites, so that the real command runs from start to end.
  fs.writeFileSync(path.join(d, 'web.mjs'), `globalThis.fetch = async (u) => { const t = String(u).endsWith('robots.txt') ? '' : '<title>Railway station gets new lifts</title>' + ${JSON.stringify(FACTS)}.split('. ').map((x) => '<p>' + x + ' and that is all we know about this part of it today</p>').join(''); return { ok: true, status: 200, url: String(u), text: async () => t }; };`);
  const runTool = (...args) => new Promise((z) => execFile('node', ['--import', path.join(d, 'web.mjs'), 'desk/tool.mjs', ...args], { cwd: me }, (e, out, err) => z({ code: e?.code || 0, out: out + err })));
  const send = async (slug) => (await runTool('send', slug)).out;
  const batch = [
    ['first-example-lift-story', 'Chennai railway station gets 6 new lifts linking platforms'],
    ['second-example-lift-story', 'Jaipur junction installs 6 glass elevators across footbridge'],
    ['third-example-lift-story', 'Pune terminal opens 6 modern escalators and passenger lifts'],
  ];
  for (const [x, title] of batch) { fs.mkdirSync(path.join(me, 'desk/inbox', x), { recursive: true }); fs.writeFileSync(path.join(me, 'desk/inbox', x, 'story.json'), JSON.stringify(storyWithTitle(title))); fs.writeFileSync(path.join(me, 'desk/inbox', x, 'cover.jpg'), REAL_COVER); }
  const said = await Promise.all(batch.map(([x]) => send(x))); for (const [i, t] of said.entries()) assert.match(t, new RegExp('SENT ' + batch[i][0]), t);
  for (const [x] of batch) assert.equal(g('ls-tree', '-r', '--name-only', `refs/remotes/origin/bot/news-${x}`, 'desk/inbox/').trim(), `desk/inbox/${x}/cover.jpg\ndesk/inbox/${x}/story.json`);
  assert.equal(g('rev-parse', 'HEAD'), head); assert.equal(g('diff', '--cached', '--name-only'), '');

  // verify succeeds for a valid pushed story
  const vOk = await runTool('verify', batch[0][0]);
  assert.equal(vOk.code, 0, vOk.out);
  assert.match(vOk.out, new RegExp(`OK ${batch[0][0]} \\| bot/news-${batch[0][0]} \\| creative_commons:`));

  // send rejects duplicate remote bot/* story title
  const dupSlug = 'dup-example-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', dupSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', dupSlug, 'story.json'), JSON.stringify(storyWithTitle('Chennai railway station gets 6 new lifts linking platforms today')));
  fs.writeFileSync(path.join(me, 'desk/inbox', dupSlug, 'cover.jpg'), REAL_COVER);
  assert.match(await send(dupSlug), /Duplicate of an already covered story/);

  // send rejects recycled cover file from desk/covers/
  const recSlug = 'recycled-cover-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', recSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', recSlug, 'story.json'), JSON.stringify(storyWithTitle('Bhopal depot adds 6 passenger mobility lifts for commuters')));
  fs.writeFileSync(path.join(me, 'desk/inbox', recSlug, 'cover.jpg'), RECYCLED_COVER);
  assert.match(await send(recSlug), /desk\/covers\//);

  // send rejects missing cover
  const noCovSlug = 'no-cover-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', noCovSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', noCovSlug, 'story.json'), JSON.stringify(storyWithTitle('Surat station unveils 6 accessible footbridge lifts for riders')));
  assert.match(await send(noCovSlug), /Missing cover image/);
  const vFail = await runTool('verify', noCovSlug);
  assert.notEqual(vFail.code, 0);
  assert.match(vFail.out, /FAIL no-cover-lift-story/);

  // send rejects synthetic gradient cover
  const gradSlug = 'gradient-cover-lift-story';
  fs.mkdirSync(path.join(me, 'desk/inbox', gradSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', gradSlug, 'story.json'), JSON.stringify(storyWithTitle('Kochi rail hub builds 6 passenger lifts linking all platforms')));
  fs.writeFileSync(path.join(me, 'desk/inbox', gradSlug, 'cover.png'), makePng(1376, 768, (x, y, w, h) => [Math.round(255 * x / w), Math.round(200 * y / h), 60]));
  assert.match(await send(gradSlug), /blank|gradient/i);

  // send rejects missing picture_rights
  const noRightsSlug = 'no-rights-lift-story';
  const noRights = storyWithTitle('Nagpur station inaugurates 6 modern glass lifts for travelers'); delete noRights.picture_rights;
  fs.mkdirSync(path.join(me, 'desk/inbox', noRightsSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', noRightsSlug, 'story.json'), JSON.stringify(noRights));
  fs.writeFileSync(path.join(me, 'desk/inbox', noRightsSlug, 'cover.jpg'), REAL_COVER);
  assert.match(await send(noRightsSlug), /picture_rights is required/);

  // Offline/blind mode still rejects CI_BLOCKED-only sources, duplicates, and NEVER titles
  fs.writeFileSync(path.join(d, 'offline.mjs'), 'globalThis.fetch = async () => { throw new TypeError("fetch failed"); };');
  const sendOffline = async (slug) => new Promise((z) => execFile('node', ['--import', path.join(d, 'offline.mjs'), 'desk/tool.mjs', 'send', slug], { cwd: me }, (e, out, err) => z(out + err)));
  const offSlug = 'offline-blocked-lift-story';
  const offStory = storyWithTitle('Indore rail complex opens 6 lifts for senior citizens');
  offStory.sources = ['https://www.reuters.com/world/india/indore-lifts', 'https://timesofindia.indiatimes.com/india/indore-lifts/articleshow/999.cms'];
  fs.mkdirSync(path.join(me, 'desk/inbox', offSlug), { recursive: true });
  fs.writeFileSync(path.join(me, 'desk/inbox', offSlug, 'story.json'), JSON.stringify(offStory));
  fs.writeFileSync(path.join(me, 'desk/inbox', offSlug, 'cover.jpg'), REAL_COVER);
  assert.match(await sendOffline(offSlug), /CI-readable/);

  // The owner's own stories go on branches of their own, and nothing else may follow the name.
  const own = async (slug, ...f) => (await runTool('send', slug, ...f)).out;
  for (const [x, f, b, title] of [
    ['fourth-example-lift-story', '--extra', 'extra', 'Lucknow central deploys 6 lifts across four passenger bays'],
    ['fifth-example-lift-story', '--draft', 'draft', 'Patna terminus completes 6 footbridge lift installations'],
  ]) {
    fs.mkdirSync(path.join(me, 'desk/inbox', x), { recursive: true });
    fs.writeFileSync(path.join(me, 'desk/inbox', x, 'story.json'), JSON.stringify(storyWithTitle(title)));
    fs.writeFileSync(path.join(me, 'desk/inbox', x, 'cover.jpg'), REAL_COVER);
    assert.match(await own(x, f), new RegExp('SENT ' + x)); g('fetch', '-q');
    assert.equal(g('ls-tree', '-r', '--name-only', `refs/remotes/origin/bot/${b}-${x}`, 'desk/inbox/').trim(), `desk/inbox/${x}/cover.jpg\ndesk/inbox/${x}/story.json`);
  }
  assert.match(await own('fourth-example-lift-story', '--publish'), /^Use:/m); assert.match(await own('fourth-example-lift-story', '--extra', '--draft'), /^Use:/m);
  const s = storyWithTitle('Kanpur rail terminal builds 6 lifts on platforms'); s.en.intro = 'It cost ₹987 crore. ' + s.en.intro;
  fs.mkdirSync(path.join(me, 'desk/inbox/a-wrong-lift-story'));
  fs.writeFileSync(path.join(me, 'desk/inbox/a-wrong-lift-story/story.json'), JSON.stringify(s));
  fs.writeFileSync(path.join(me, 'desk/inbox/a-wrong-lift-story/cover.jpg'), REAL_COVER);
  assert.match(await send('a-wrong-lift-story'), /NOT SENT[\s\S]*987/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('a table is never lost: long entries become a list, and a row that cannot be used is reported', async () => {
  const head = ['Rule', 'Terms'], long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen';
  assert.match(table({ head, rows: [['A', '85% of net loss or ₹25,000 cap, once'], ['B', '₹100 daily']] }), /^\| Rule \| Terms \|/);
  assert.equal(table({ head, rows: [['A', long], ['B', '₹100']] }), `- A: ${long}\n- B: ₹100`);
  assert.equal(table({ head, rows: [['A', '₹100']] }), '- A: ₹100');
  const s = good(); s.en.parts[0].table = { head, rows: [['A', '3 times'], ['B', '6']] }; s.hi.parts[0].table = { head, rows: [['A', '3 गुना'], ['B', '6']] };
  const x = await inspect(s, page()); assert.ok(x.bad.some((b) => /would lose 1 row/.test(b)), x.bad.join());
});
test('a closing line with nothing new is left out, and a dated one is kept', () => {
  assert.ok(filler('The viral clip continues to circulate widely.'));
  assert.ok(filler('The weather bureau said conditions will be monitored continuously.'));
  assert.ok(!filler('Australia will face New Zealand in the final Test in Sydney from January 3.'));
  assert.ok(!filler('The transaction will now move to market regulators for approval.'));
});
test('a real photo has to show something the headline names', () => {
  assert.ok(!photoFits('NPCI extends UPI 30% cap deadline for PhonePe and Google Pay', 'The sandstone headquarters of the Reserve Bank of India in Mumbai.'));
  assert.ok(!photoFits('Anand Mahindra praises woman who learnt to drive a Thar Roxx', 'An open highway with a car driving through green hills.'));
  assert.ok(photoFits('RBI banking rules change from January 1', 'The Reserve Bank of India building facade in Mumbai.'));
  assert.ok(photoFits('US refined copper tariff starts', 'Terraced benches of an open-pit copper mine.'));
});
test('publishers are named canonically from the address', () => {
  assert.equal(nameOf('https://www.thehindu.com/x'), 'The Hindu');
  assert.equal(nameOf('https://www.thehindubusinessline.com/x'), 'The Hindu');
  assert.equal(nameOf('https://www.bbc.com/news/x'), 'BBC News');
  assert.equal(nameOf('https://sports.ndtv.com/x'), 'NDTV');
  assert.equal(nameOf('https://gadgets360.com/x'), 'NDTV');
  assert.equal(nameOf('https://notthehindu.com/x'), 'notthehindu.com');
});
