// Feeds the site builder what a hacked database could send, and checks that readers stay safe.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { kind, rows } from '../../site/weather.mjs';
const ROOT = path.join(import.meta.dirname, '../..'), base = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples/feed.json')));
const build = (change, args = []) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'site-')), f = structuredClone(base); change(f); fs.writeFileSync(d + '/feed.json', JSON.stringify(f)); const r = spawnSync('node', [path.join(ROOT, 'site/build.mjs'), '--feed', d + '/feed.json', '--media', path.join(ROOT, 'samples/media'), '--out', d + '/out', ...args], { encoding: 'utf8' }); return { ok: r.status === 0, err: r.stderr, dir: d + '/out', read: (p) => fs.readFileSync(path.join(d, 'out', p), 'utf8') }; };
const files = (d) => fs.readdirSync(d, { recursive: true }).filter((f) => /\.(html|xml|json|txt)$/.test(f)).map((f) => path.join(d, f));
const real = (f) => f.articles.forEach((a) => (a.is_sample = false));
test('hostile words everywhere never become code', () => {
  const X = `"><img src=x onerror=alert(1)></script><script>alert(2)</script>'&]]>`;
  const r = build((f) => { real(f); for (const a of f.articles) for (const k of ['title_hi', 'title_en', 'summary_hi', 'summary_en', 'body_hi', 'body_en', 'author_hi', 'author_en', 'correction_hi', 'correction_en']) a[k] = X + a[k]; f.articles[0].tags = [X]; f.articles[0].sources = [{ title: X, url: 'https://a.b/?x=1' }, { title: 'x', url: 'javascript:alert(1)' }]; for (const k in f.settings) f.settings[k] = X; f.sections.forEach((s) => { s.name_hi = X; s.name_en = X; }); f.media.forEach((m) => { m.alt_hi = X; m.credit = X; m.source_url = 'javascript:alert(1)'; }); });
  assert.ok(r.ok, r.err);
  for (const f of files(r.dir)) { const t = fs.readFileSync(f, 'utf8'); if (/\.json$/.test(f)) { JSON.parse(t); continue; }
    assert.ok(!/<[^>]*\bonerror/i.test(t.replace(/"[^"]*"/g, '""')) && !/<script>/.test(t), f); assert.ok(!/href="javascript:/i.test(t), f);
    if (/html$/.test(f)) { for (const m of t.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) assert.ok(/^ src="\/static\/(search|site)\.[0-9a-f]+\.js" defer$/.test(m[1]) || /^ src="\/static\/theme\.[0-9a-f]+\.js"$/.test(m[1]) || (m[1] === ' type="application/ld+json"' && JSON.parse(m[2])), f + m[1]); assert.match(t, /default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'/); assert.ok(!/ on[a-z]+=/.test(t.replace(/"[^"]*"/g, '""').replace(/>[^<]*/g, '>')), f); } }
});
test('bad addresses stop the build instead of writing outside the site', () => { for (const c of [(f) => (f.articles[0].slug = '../../x'), (f) => (f.sections[0].slug = 'en'), (f) => (f.sections[0].slug = '../a'), (f) => (f.media[0].id = '../../etc'), (f) => (f.articles[0].published_at = 'x'), (f) => delete f.settings]) assert.equal(build((f) => { real(f); c(f); }).ok, false, String(c)); });
test('sample stories never reach a real build', () => { const r = build(() => {}); assert.ok(r.ok); for (const f of files(r.dir)) assert.ok(!/sample-story|नमूना/.test(fs.readFileSync(f, 'utf8')), f); assert.ok(!fs.existsSync(r.dir + '/news')); });
test('what search engines need is there', () => { const r = build((f) => { real(f); f.articles[1].title_en = ''; }); const s = r.read('news/sample-story-1/index.html'); assert.match(s, /"@type":"NewsArticle"/); assert.match(s, /rel="canonical" href="https:\/\/news\.thekisanstore\.in\/news\/sample-story-1\/"/); assert.match(s, /hreflang="en"/); assert.match(s, /og:image" content="https:\/\/news\.thekisanstore\.in\/media\//); assert.match(r.read('robots.txt'), /Sitemap/); assert.match(r.read('sitemap.xml'), /<loc>https:\/\/news\.thekisanstore\.in\/en\/news\/sample-story-1\/<\/loc>/); assert.ok(!fs.existsSync(r.dir + '/en/news/sample-story-2')); assert.ok(!r.read('news/sample-story-2/index.html').includes('hreflang="en" href="https://news.thekisanstore.in/en/news/')); });
test('every internal link leads somewhere', () => { const r = build(real); for (const f of files(r.dir).filter((x) => /html$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:href|src)="(\/[^"?#]*)/g)) { const p = path.join(r.dir, m[1].endsWith('/') ? m[1] + 'index.html' : m[1]); assert.ok(fs.existsSync(p), `${f} -> ${m[1]}`); } });
test('the front page follows the editor, and falls back when nothing is chosen', () => {
  const pick = build((f) => { real(f); f.front = { top: ['sample-story-9', 'sample-story-3', 'gone'], trending: ['sample-story-4', 'sample-story-4', '"><script>'] }; }), h = pick.read('index.html');
  assert.equal([...h.matchAll(/class="slide /g)].length, 2); assert.ok(h.indexOf('/news/sample-story-9/') < h.indexOf('/news/sample-story-3/')); assert.equal([...pick.read('trending/index.html').matchAll(/<b class="n">/g)].length, 1);
  const none = build((f) => { real(f); delete f.front; }); assert.ok(none.ok, none.err); assert.equal([...none.read('index.html').matchAll(/class="slide /g)].length, 5); assert.match(none.read('trending/index.html'), /<h1>ट्रेंडिंग<\/h1><p>जिन विषयों पर/); assert.match(pick.read('trending/index.html'), /संपादक की चुनी हुई सूची/);
});
test('weather lets only known cities and plain numbers through', () => {
  const w = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wx-')), 'w.json'), h = Math.floor(Date.now() / 36e5), go = (c) => { fs.writeFileSync(w, JSON.stringify({ at: Date.now(), c })); return build(real, ['--weather', w]); };
  const good = go({ delhi: [[h, 21, 0]], evil: [[h, 1, 0]], mumbai: [[h, '<b>', 0]], pune: [[h, 20, 99]] }); assert.deepEqual(Object.keys(JSON.parse(good.read('weather.json')).c), ['delhi']); assert.match(good.read('index.html'), /id="wx"/);
  const bad = go({ delhi: 'x' }); assert.ok(bad.ok); assert.ok(!fs.existsSync(bad.dir + '/weather.json')); assert.ok(!bad.read('index.html').includes('id="wx"'));
  assert.equal(kind('clearsky_night'), 'night'); assert.equal(kind('heavyrainandthunder'), 'storm'); assert.equal(kind('lightrainshowers_day'), 'rain'); assert.equal(kind('nonsense'), null);
  assert.deepEqual(rows({ properties: { timeseries: [{ time: '2026-12-26T01:00:00Z', data: { instant: { details: { air_temperature: 11.6 } }, next_1_hours: { summary: { symbol_code: 'fog' } } } }, { time: 'x' }] } }), [[Date.parse('2026-12-26T01:00:00Z') / 36e5, 12, 8]]);
});
test('many stories split into pages that link on', () => { const r = build((f) => { real(f); const a = f.articles[0]; for (let i = 0; i < 60; i++) f.articles.push({ ...a, slug: 'more-' + i, title_hi: 'ख़बर ' + i, published_at: new Date(Date.parse('2026-12-01') - i * 6e4).toISOString() }); }); assert.match(r.read('index.html'), /class="older"><a href="\/latest\/page\/2\/"/); assert.match(r.read('latest/page/3/index.html'), /class="older"><a href="\/latest\/page\/4\/"/); assert.ok(!r.read('latest/page/4/index.html').includes('class="older"')); });
test('with no live story the front pages say coming soon', () => { const r = build((f) => { f.articles = []; f.media = []; }); assert.ok(r.ok, r.err); for (const p of ['index.html', 'en/index.html']) assert.match(r.read(p), /Coming soon/); assert.ok(r.read('version.json')); assert.ok(!build(real).read('index.html').includes('Coming soon')); });
test('Google’s code shows on the front page only, and only if it is a plain code', () => {
  const C = 'abcDEF_123-456789012345678901234567890', good = build((f) => { real(f); f.google = C; }); assert.match(good.read('index.html'), new RegExp(`<meta name="google-site-verification" content="${C}">`)); assert.ok(!good.read('en/index.html').includes('google-site-verification'));
  for (const x of ['"><script>alert(1)</script>aaaaaaaaaaaaaa', null, { a: 1 }, 'short']) { const r = build((f) => { real(f); f.google = x; }); assert.ok(r.ok, r.err); assert.equal(r.read('index.html').match(/google-site-verification/g).length, JSON.parse(fs.readFileSync(path.join(ROOT, 'site/config.json'))).google.length, 'only the fixed codes are left'); }
});
test('a subject gets its page only with 3 stories, in each language by itself, and stories link to it', () => {
  const set = (n, more = () => {}) => build((f) => { real(f); f.articles.forEach((a, i) => { a.tags = i < n ? [['Pune T20I'], ['क्रिकेट'], ['Women’s Cricket']][i % 3] : ['Premier']; }); more(f); }), T = 'topic/cricket/index.html';
  const two = set(2); assert.ok(two.ok, two.err); assert.ok(!fs.existsSync(two.dir + '/topic')); assert.ok(!two.read('sitemap.xml').includes('/topic/')); assert.ok(!two.read('index.html').includes('class="box subj"'));
  const r = set(3), h = r.read(T); assert.match(h, /<h1 class="title">क्रिकेट: ताज़ा ख़बरें<\/h1>/); assert.match(h, /"@type":"BreadcrumbList"/); assert.match(h, /rel="canonical" href="https:\/\/news\.thekisanstore\.in\/topic\/cricket\/"/); assert.match(h, /hreflang="en" href="https:\/\/news\.thekisanstore\.in\/en\/topic\/cricket\/"/); assert.ok(!h.includes('noindex'));
  for (const i of [1, 2, 3]) assert.ok(h.includes(`/news/sample-story-${i}/`)); assert.match(r.read('sitemap.xml'), /<loc>https:\/\/news\.thekisanstore\.in\/en\/topic\/cricket\/<\/loc>/); assert.match(r.read('news/sample-story-1/index.html'), /<a href="\/topic\/cricket\/">क्रिकेट<\/a>/); assert.ok(!r.read('news/sample-story-5/index.html').includes('/topic/')); assert.match(r.read('index.html'), /class="box subj"/);
  const one = set(3, (f) => { f.articles[0].title_en = ''; }); assert.ok(one.ok, one.err); assert.ok(fs.existsSync(one.dir + '/topic/cricket') && !fs.existsSync(one.dir + '/en/topic')); assert.ok(!one.read(T).includes('hreflang="en" href="https://news.thekisanstore.in/en/topic'));
});
test('the subject list is well formed', () => { const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/topics.json'))); assert.equal(new Set(T.map((t) => t.slug)).size, T.length); for (const t of T) { assert.match(t.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/); for (const k of ['hi', 'en', 'about_hi', 'about_en']) assert.ok(t[k], t.slug + k); assert.ok(t.tags.length > 2); } });
test('each story says where it sits on the site, and offers the Google favourites link', () => { const h = build(real).read('news/sample-story-1/index.html'), ld = JSON.parse(h.match(/ld\+json">([\s\S]*?)<\/script>/)[1]); assert.deepEqual(ld.map((x) => x['@type']), ['BreadcrumbList', 'NewsArticle']); assert.deepEqual(ld[0].itemListElement.map((x) => x.position), [1, 2, 3]); assert.equal(ld[0].itemListElement[2].item, 'https://news.thekisanstore.in/news/sample-story-1/'); assert.ok(h.includes('https://www.google.com/preferences/favorites?q=news.thekisanstore.in')); });
test('For you is its own page, hidden from search engines, and the front page lists the latest', () => {
  const r = build(real), f = r.read('for-you/index.html');
  assert.match(f, /content="noindex"/); assert.ok(!/data-set=|data-topic|id="fy-(on|off|ask)"/.test(f.split('<main')[1]), 'the For you page itself has no switches');assert.match(f, /data-id="sample-story-1" data-t="[^"]*" data-g="[^"]*" data-at="\d+" data-e="\d+"/); assert.ok(!r.read('sitemap.xml').includes('for-you'));
  const home = r.read('index.html'); assert.ok(!home.split('<main')[1].includes('data-topic')); assert.match(home, /href="\/for-you\/"/);
  assert.match(r.read('news/sample-story-1/index.html'), /<article data-id="sample-story-1" data-t="[^"]*" data-g="[^"]*" data-s="[a-z]+" data-words="\d+">/);
});
test('the counter address is on real pages only, and the privacy page tells what is kept', () => {
  const r = build(real), h = r.read('index.html'), A = 'https://kisan-store-news-admin.krishnayadav422004.workers.dev';
  assert.ok(h.includes(`data-count="${A}/count"`)); assert.ok(h.includes(`connect-src 'self' ${A};`));
  const p = r.read('en/privacy/index.html'); for (const w of ['Do Not Track', 'For you', '18 or over', 'After 90 days', 'Data Protection Board']) assert.ok(p.includes(w), w); assert.ok(!p.includes('does not track you'));
  const s = build(() => {}, ['--samples']); assert.ok(!s.read('index.html').includes('data-count'));
});
test('every page carries Settings in the gear, and the theme is set before anything is drawn', () => {
  const r = build(real);
  for (const p of ['index.html', 'for-you/index.html', 'en/news/sample-story-1/index.html', 'search/index.html']) { const h = r.read(p), head = h.split('<main')[0];
    assert.match(head, /<details class="pop prefs"><summary aria-label="[^"]+"/, p); for (const k of ['theme', 'view', 'auto', 'fy', 'count']) assert.ok(head.includes(`data-set="${k}"`), p + k); assert.match(head, /data-topic="business"/); assert.match(head, /<details class="pop find">/); assert.ok(!h.split('<main')[1].includes('data-set='), p);
    assert.ok(h.indexOf('/static/theme.') < h.indexOf('rel="stylesheet"'), 'theme before styles'); assert.equal(h.match(/ id="q"/g)?.length || 0, p.startsWith('search') ? 1 : 0, p); }
  const css = fs.readdirSync(r.dir + '/static').find((f) => /^style\..*\.css$/.test(f)), c = r.read('static/' + css); assert.match(c, /prefers-color-scheme:dark/); assert.match(c, /:root\[data-theme=dark\]\{[^}]*--ground:#000;/);
});
test('real photo captions never emit double periods or double dandas', () => {
  const r = build((f) => {
    real(f);
    const a = f.articles[0];
    const m = f.media.find((x) => x.id === a.hero);
    m.rights = 'creative_commons';
    m.credit = 'Photographer / Wikimedia Commons (CC BY-SA 4.0)';
    m.source_url = 'https://commons.wikimedia.org/wiki/File:Example.jpg';
    m.alt_en = 'A train arriving at a platform.';
    m.alt_hi = 'प्लेटफ़ॉर्म पर आती हुई ट्रेन।';
  });
  assert.ok(r.ok, r.err);
  const enHtml = r.read('en/news/sample-story-1/index.html');
  const hiHtml = r.read('news/sample-story-1/index.html');
  assert.ok(enHtml.includes('A train arriving at a platform. Photo:'), 'expected single period in EN caption');
  assert.ok(!enHtml.includes('platform.. Photo:'), 'unexpected double period in EN caption');
  assert.ok(hiHtml.includes('प्लेटफ़ॉर्म पर आती हुई ट्रेन। फ़ोटो:'), 'expected single danda in HI caption');
  assert.ok(!hiHtml.includes('ट्रेन।। फ़ोटो:'), 'unexpected double danda in HI caption');
});
test('the complaints report shows only the months the owner typed, and never as code', () => {
  const none = build(real); assert.match(none.read('en/complaints-report/index.html'), /No monthly report has been published yet/); assert.ok(!none.read('index.html').includes('href="/complaints-report/"'));
  const r = build((f) => { real(f); f.settings.grievance_report = '2026-12, 0, 0\n2027-01, 2, 1, Corrected one story <script>\nnot a line\n2027-13, 1, 1'; }), h = r.read('en/complaints-report/index.html');
  assert.ok(r.ok, r.err); assert.ok(h.indexOf('January 2027') < h.indexOf('December 2026')); assert.equal([...h.matchAll(/<th scope="row">/g)].length, 2); assert.ok(h.includes('Corrected one story &lt;script&gt;')); assert.ok(r.read('index.html').includes('href="/complaints-report/"'));
});
test('one logo: the site, its icons and the panel use the same drawing', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'admin/public/logo.svg'), 'utf8'), fs.readFileSync(path.join(ROOT, 'site/static/icon.svg'), 'utf8'));
  const r = build(real), h = r.read('en/index.html'); assert.equal([...h.matchAll(/<a class="logo"[^>]*><img src="\/static\/icon\.svg\?v=[0-9a-f]{8}"[^>]*alt="TKS"><span>News<\/span><\/a>/g)].length, 2);
  for (const p of ['site.webmanifest', 'en/site.webmanifest']) for (const i of JSON.parse(r.read(p)).icons) assert.ok(fs.existsSync(path.join(r.dir, i.src.split('?')[0])), i.src);
  for (const f of ['favicon.ico', 'static/apple-touch-icon.png', 'static/share.png']) assert.ok(fs.existsSync(path.join(r.dir, f)), f);
  assert.match(build((f) => { real(f); f.settings.site_name = 'Other "Name"'; }).read('index.html'), /<a class="logo"[^>]*><b>Other<\/b><span>&quot;Name&quot;<\/span>/);
});
test('with nobody picking, Trending is a list of its own and does not repeat the big stories', () => {
  const r = build((f) => { real(f); delete f.front; const a = f.articles[0], t = Date.parse('2027-01-01'); f.articles = Array.from({ length: 30 }, (_, i) => ({ ...a, slug: 'n-' + i, title_en: 'Story ' + i, tags: i >= 10 && i < 16 ? ['Budget 2027'] : ['only ' + i], published_at: new Date(t - i * 36e5).toISOString() })); });
  const list = (h) => [...h.matchAll(/<h[23]><a href="\/en\/news\/(n-\d+)\/"/g)].map((m) => m[1]), page = list(r.read('en/trending/index.html')), home = r.read('en/index.html');
  assert.equal(page.length, 20); assert.ok(page.slice(0, 6).every((s) => +s.slice(2) >= 10 && +s.slice(2) < 16), page.join()); // the subject with six stories leads
  const box = list(home.match(/class="box trend"[\s\S]*?<\/section>/)[0]), big = list(home.match(/class="tops"[\s\S]*?<\/section>/)[0]); assert.ok(box.length === 5 && !box.some((s) => big.includes(s)));
});
test('a story offers Listen in its own language, hidden until the script can work it', () => {
  const r = build(real);
  for (const [p, word] of [['news/sample-story-1/index.html', 'सुनें'], ['en/news/sample-story-1/index.html', 'Listen']]) { const h = r.read(p); assert.match(h, new RegExp(`<button class="listen"[^>]* hidden><svg[\\s\\S]*?<span>${word}</span></button>`)); assert.match(h, /<div class="player" role="group"[^>]* hidden>/); assert.match(h, /<p class="listen-note" role="status" hidden>/); }
  assert.ok(!r.read('index.html').includes('class="listen"')); assert.match(r.read('en/privacy/index.html'), /Listening to a story/);
});
