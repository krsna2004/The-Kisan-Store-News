import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { shapeProblems, inspect, kind, cover, arrivals, nameOf } from '../../desk/inbox.mjs';
const good = () => JSON.parse(fs.readFileSync(new URL('../../.agents/skills/tks-story/example-story.json', import.meta.url), 'utf8'));
const page = (s) => async (urls) => ({ why: [], src: urls.map((url, i) => ({ url, name: nameOf(url), title: 'Test page ' + i, text: s.facts.map((f) => `He said this. ${f.quote}. More words follow here.`).join('\n'), at: Date.now(), official: false })) });
const run = (f) => { const s = good(); s.slug = 'example-railway-station-gets-new-lifts'; f?.(s); return inspect(s, page(good())); };

test('the example in the guide passes every check', async () => { assert.deepEqual(shapeProblems(good()), []); const x = await run(); assert.deepEqual(x.bad, []); assert.ok(x.story.body_hi.startsWith('## मुख्य बातें') && x.story.body_en.startsWith('## Key points')); });
test('a broken shape is refused before anything is opened', async () => {
  for (const f of [(s) => { s.section = 'politics'; }, (s) => { s.sources = ['http://a.in/x']; }, (s) => { s.sources = ['https://10.0.0.1/x']; }, (s) => { s.sources = ['https://user:x@a.in/']; }, (s) => { s.sources = ['https://a.in:8080/']; }, (s) => { s.facts.length = 3; }, (s) => { delete s.hi; }, (s) => { s.hi.parts.pop(); }, (s) => { s.en.parts[0].table = { head: ['a', 'b'], rows: [['1'], ['2']] }; }, (s) => { s.en.title = { toString: 1 }; }])
    { const s = good(); f(s); let opened = false; const x = await inspect(s, async () => { opened = true; return { src: [], why: [] }; }); assert.ok(x.fatal && x.bad.length, f.toString()); assert.equal(opened, false); }
  for (const s of [null, [], 'x', 5]) assert.ok(shapeProblems(s).length);
});
test('invented facts, figures, names and links are caught', async () => {
  let x = await run((s) => { s.facts.forEach((f) => { f.quote = 'words that are on no page at all here'; }); }); assert.ok(x.bad.some((b) => /facts have a quote/.test(b)));
  x = await run((s) => { s.en.intro = 'It cost ₹987 crore. ' + [s.en.intro].flat().join(' '); }); assert.ok(x.bad.some((b) => /987/.test(b)));
  x = await run((s) => { s.en.intro = 'The work was praised by Ramesh Kumar. ' + [s.en.intro].flat().join(' '); }); assert.ok(x.bad.some((b) => /ramesh/.test(b)));
  x = await run((s) => { s.en.parts[0].text = ['Visit https://evil.example now for more about it.']; }); assert.ok(x.bad.some((b) => /web addresses/.test(b)));
  x = await run((s) => { s.en.title = 'Party wins the assembly election with a large majority'; }); assert.ok(x.fatal);
  const one = await inspect(good(), async (u) => { const p = await page(good())(u); p.src.length = 1; return p; }); assert.ok(one.fatal);
});
test('only real pictures of a fair size are taken as covers', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cover-')); execFileSync('convert', ['-size', '1376x768', 'gradient:red-yellow', path.join(d, 'a.png')]); execFileSync('convert', ['-size', '300x200', 'xc:red', path.join(d, 'b.png')]);
  cover(fs.readFileSync(path.join(d, 'a.png')), path.join(d, 'o')); assert.equal(kind(fs.readFileSync(path.join(d, 'o/1600.jpg'))), 'jpeg');
  assert.throws(() => cover(fs.readFileSync(path.join(d, 'b.png')), path.join(d, 'p')), /at least/); assert.throws(() => cover(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="/etc/passwd"/></svg>'), path.join(d, 'q')), /not a JPEG/);
});
test('stories are found on their own branches, as data only', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'arrive-')), up = path.join(d, 'up'), me = path.join(d, 'me'), g = (c, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: c, stdio: ['ignore', 'pipe', 'ignore'] });
  fs.mkdirSync(up); g(up, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(up, 'a'), 'a'); g(up, 'add', '.'); g(up, 'commit', '-qm', 'a'); execFileSync('git', ['clone', '-q', up, me], { stdio: 'ignore' });
  const send = (branch, dir, files) => { g(up, 'checkout', '-q', '-b', branch, 'main'); for (const [n, t] of files) { fs.mkdirSync(path.join(up, dir), { recursive: true }); if (t === 'LINK') fs.symlinkSync('/etc/passwd', path.join(up, dir, n)); else fs.writeFileSync(path.join(up, dir, n), t); } g(up, 'add', '-A'); g(up, 'commit', '-qm', 'x'); };
  send('bot/news-one', 'desk/inbox/a-good-story', [['story.json', '{}'], ['cover.png', 'x'], ['run.mjs', 'evil']]); send('bot/other', 'desk/inbox/not-this-one', [['story.json', '{}']]); send('bot/news-two', 'desk/inbox/Bad Name', [['story.json', '{}']]); send('bot/news-three', 'desk/inbox/a-linked-story', [['story.json', 'LINK']]);
  const was = process.cwd(); process.chdir(me); try { const r = arrivals(); assert.deepEqual(r.map((x) => [x.branch, x.slug, !!x.cover]), [['bot/news-one', 'a-good-story', true]]); assert.deepEqual(arrivals(Date.now() + 3 * 864e5), []); } finally { process.chdir(was); }
});
test('publishers are named from the address', () => { assert.equal(nameOf('https://www.thehindu.com/x'), 'The Hindu'); assert.equal(nameOf('https://www.bbc.com/news/x'), 'BBC News'); assert.equal(nameOf('https://sports.ndtv.com/x'), 'NDTV'); assert.equal(nameOf('https://notthehindu.com/x'), 'notthehindu.com'); });
