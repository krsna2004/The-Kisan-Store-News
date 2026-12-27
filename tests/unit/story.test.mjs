import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto';
import { toHtml, heads, parse, safeUrl, esc, words } from '../../admin/public/story.js';
import { checkJpeg } from '../../admin/src/jpeg.js';

const ALLOWED = /^(?:[^<>]|<\/?(?:p|h2|h3|strong|em|ul|ol|li|blockquote|section|div|table|thead|tbody|tr|td|th)>|<h2 id="p\d+">|<section class="key">|<div class="table" tabindex="0">|<th scope="(?:col|row)">|<br>|<hr>|<a href="https:\/\/news\.thekisanstore\.in\/[^"<>\s]*">|<a href="https?:\/\/[^"<>\s]*" rel="nofollow noopener noreferrer">|<\/a>)*$/;
test('story text cannot produce unexpected HTML', () => {
  const nasty = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[x](javascript:alert(1))', '[x](https://a.b/"onmouseover="x)', '[<b>](https://a.b)', '![x](javascript:1)', '![" onerror=x](media:00000000-0000-4000-8000-000000000000)',
    '[x](data:text/html,<script>)', '[x]( https://a.b)', '**<svg/onload=1>**', '&lt;script&gt;', "[x](https://user:pw@bank.example)", '[x](HTTPS://a.b/\u202e)', '## <iframe>', '> <b>', '- <i>', '[a](https://a.b/`x`)'];
  for (const s of nasty) { const h = toHtml(s); assert.match(h, ALLOWED, s + ' => ' + h); assert.ok(!/javascript:/i.test(h.replace(/>[^<]*/g, '>')), h); }
});
test('ten thousand random mixes of dangerous pieces', () => {
  const bits = ['<', '>', '"', "'", '*', '**', '[', '](', ')', 'https://a.b/', 'javascript:', '\n', '\n\n', '## ', '- ', '1. ', '> ', '![', 'media:', 'script', '&', ' ', 'क', 'onerror=', '\\', '`', '---', '| ', ' |\n', '## Key points', '\u0000', '\u2028'];
  for (let i = 0; i < 10_000; i++) { const s = Array.from({ length: 24 }, () => bits[crypto.randomInt(bits.length)]).join(''); const h = toHtml(s); assert.match(h, ALLOWED, JSON.stringify(s)); }
});
test('huge hostile text stays fast', () => { for (const c of ['*', '**', '[', '](', '[a](', '*a', '> ', '\n', '![', '* ', '[a](https://a.b']) { const t = performance.now(); toHtml(c.repeat(30_000)); assert.ok(performance.now() - t < 1500, `${c} ${performance.now() - t}`); } });
test('normal writing works', () => {
  assert.equal(toHtml('पहला **पैरा** है।\nदूसरी लाइन\n\n## शीर्षक\n\n- एक\n- दो\n\n[स्रोत](https://example.com/a?b=1&c=2)'),
    '<p>पहला <strong>पैरा</strong> है।<br>दूसरी लाइन</p>\n<h2 id="p1">शीर्षक</h2>\n<ul><li>एक</li><li>दो</li></ul>\n<p><a href="https://example.com/a?b=1&amp;c=2" rel="nofollow noopener noreferrer">स्रोत</a></p>');
  assert.equal(parse('![खेत](media:00000000-0000-4000-8000-000000000000)')[0].t, 'img'); assert.equal(toHtml('5 * 3 * 2 = 30'), '<p>5 * 3 * 2 = 30</p>'); assert.equal(words('**a** b'), 'a b');
});
test('key points box, links to the parts, and tables', () => {
  const s = '## Key points\n\n- one\n- two\n\nIntro\n\n## First\n\n| A | B |\n|---|---|\n| x | <b> |\n\n## Second';
  assert.deepEqual(heads(s), [{ id: 'p2', text: 'First' }, { id: 'p3', text: 'Second' }]);
  assert.equal(toHtml(s, undefined, '<nav></nav>'), '<section class="key"><h2>Key points</h2><ul><li>one</li><li>two</li></ul></section>\n<nav></nav>\n<p>Intro</p>\n<h2 id="p2">First</h2>\n<div class="table" tabindex="0"><table><thead><tr><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody><tr><th scope="row">x</th><td>&lt;b&gt;</td></tr></tbody></table></div>\n<h2 id="p3">Second</h2>');
});
test('addresses', () => { assert.equal(safeUrl('https://a.b/x'), 'https://a.b/x'); for (const u of ['javascript:1', 'ftp://a', '//a.b', 'https://a b', 'https://a:b@c.d', null, {}]) assert.equal(safeUrl(u), null); assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;'); });
test('picture checker survives random damage', () => { for (let i = 0; i < 3000; i++) { const b = crypto.randomBytes(300); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; checkJpeg(b, 800); } });
