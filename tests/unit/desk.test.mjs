import test from 'node:test'; import assert from 'node:assert/strict';
import { repeats, shorter, within, missingNumbers, quoted, copied, strangers, hindi, keys, alike, problems, offlineProblems } from '../../desk/checks.mjs';
import { allows, markdown, money, parse, article, cleanUrl, buildCoverSwapSql, releases } from '../../desk/run.mjs'; import { NEVER, OFFICIAL, TRUSTED, NOTICE_PAGE, usefulNotice } from '../../desk/sources.mjs'; import { answer } from '../../admin/src/desk.js';

test('figures must come from the sources', () => {
  const src = 'The bank paid Rs 1,02,300 crore on 24 December to three firms, up 8.5%.';
  assert.deepEqual(missingNumbers('₹1,02,300 crore on December 24 to 3 firms, 8.5%', src), []);
  assert.deepEqual(missingNumbers('२४ दिसंबर को ₹1,02,300 करोड़', src), []);
  assert.deepEqual(missingNumbers('₹1,20,300 crore, up 9%', src), ['120300', '9']);
});
test('quotes must really be in the source', () => { const s = 'The ministry said, “the next trials will go deeper”, on Friday.'; assert.ok(quoted('the next trials will go deeper', s)); assert.ok(!quoted('the next trials will be deeper', s)); assert.ok(!quoted('trials', s)); });
test('copied writing is found', () => { const s = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen'; assert.equal(copied('zero ' + s + ' end', 'start ' + s).words, 14); assert.ok(copied('completely different words here', s).words <= 1); });
test('invented names are found while common institutions and bold labels pass', () => {
  const s = 'Isro chairman V Narayanan spoke in Bengaluru.';
  assert.deepEqual(strangers('The chairman, V. Narayanan of ISRO, spoke in Bengaluru.', s), []);
  assert.deepEqual(strangers('He met Ramesh Kumar in Bengaluru.', s), ['ramesh', 'kumar']);
  assert.deepEqual(strangers('Earnings.\n\n| Type | Total Amount |\n| --- | --- |\n| Net | 5 |', 'net 5'), []);
  assert.deepEqual(strangers('Made.\n\n- **Producers**: Red Chillies', 'produced by Red Chillies'), []);
  assert.deepEqual(strangers('Across the Himalayan region, the Centre told Lok Sabha that Unified Payments Interface is a Full Member standard.\n\n- **Upgrades**: Faster rails.', ''), []);
});
test('language and headline helpers', () => { assert.ok(hindi('यह ISRO की ख़बर है') > 0.6); assert.equal(hindi('English'), 0); assert.ok(alike(keys('RBI announces new rule for online fraud refunds'), keys('Online fraud refunds: RBI rule announced')).n >= 3); });
test('sensitive subjects are left out without false positives on sports courts or photo mentions', () => {
  for (const t of ['Two killed in highway crash', 'BJP wins the vote', 'Court grants bail to actor', 'Best stocks to buy today', 'Temple reopens after repairs', 'In Photos: Parade begins', 'Photo gallery: Launch night']) assert.ok(NEVER.test(t), t);
  for (const t of ['ISRO launches weather satellite', 'India win the series in Pune', 'New rule for UPI payments from January', 'Player praised on the tennis court', 'Match moves to hard court', 'Team sharing photos of the launch']) assert.ok(!NEVER.test(t), t);
  assert.ok(OFFICIAL.test('www.pib.gov.in')); assert.ok(!OFFICIAL.test('pib.gov.in.evil.com'));
});
test('robots.txt is respected', () => {
  const r = 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf$\n'; assert.ok(allows(r, '/news/x')); assert.ok(!allows(r, '/private/a')); assert.ok(allows(r, '/private/ok/a')); assert.ok(!allows(r, '/a.pdf'));
  assert.ok(!allows('User-agent: TKSNewsDesk\nDisallow: /', '/x')); assert.ok(allows('', '/x')); assert.ok(!allows('User-agent: *\nDisallow: /', '/x'));
});
test('cleanUrl strips tracking parameters while keeping official PRID params', () => {
  assert.equal(cleanUrl('https://www.aljazeera.com/news/2026/12/31/story?traffic_source=rss&utm_source=x#top'), 'https://www.aljazeera.com/news/2026/12/31/story');
  assert.equal(cleanUrl('https://www.bbc.co.uk/news/articles/abc?at_medium=RSS&at_campaign=rss'), 'https://www.bbc.co.uk/news/articles/abc');
  assert.equal(cleanUrl('https://www.pib.gov.in/PressReleasePage.aspx?PRID=2355519#sec'), 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2355519');
});
test('the story text is built in one fixed shape', () => { const m = markdown({ key: ['- a', 'b', 'c'], intro: 'Hello', parts: [{ heading: '**One**:', text: ['p'], list: ['x', 'y'], table: { head: ['A', 'B'], rows: [['1|2', '3'], ['4', '5']] } }], next: { heading: 'Next', text: 'n' } }, 'en'); assert.equal(m, '## Key points\n\n- a\n- b\n- c\n\nHello\n\n## One\n\np\n\n- x\n- y\n\n| A | B |\n| --- | --- |\n| 1/2 | 3 |\n| 4 | 5 |\n\n## Next\n\nn'); });
test('headings, repeated lists and long paragraphs', () => { assert.deepEqual(strangers('## Complaints and Government Actions\n\nHe spoke.', 'he spoke'), []); assert.deepEqual(strangers('## What the minister told Ramesh\n\nHe spoke.', 'he spoke'), ['ramesh']); assert.equal(repeats('**Order**: state officer, central authority', 'In order: a state officer, then a central authority'), true); assert.equal(repeats('**Day 1**: ₹49 crore **Day 2**: ₹45 crore', 'The film did well'), false); const long = Array(8).fill('यह एक वाक्य है जिसमें कुल दस शब्द लिखे गए हैं।').join(' '); assert.equal(shorter(long).join(' '), long); assert.ok(shorter(long).length > 1); assert.deepEqual(shorter('Rs. 5 only.'), ['Rs. 5 only.']); });
test('model slips are repaired', () => { const p = parse('{"title":"t","parts":[{"heading":"A","text":["a"],"heading":"B","text":["b"]}],"next":{"heading":"N","text":"n"}}'); assert.deepEqual(p.parts.map((x) => x.heading), ['A', 'B']); assert.equal(p.next.heading, 'N');
  const ok = '{"title":"t","parts":[{"heading":"A","text":["a"]},{"heading":"B","text":["b"]}]}'; assert.deepEqual(parse(ok), JSON.parse(ok));
  const m = markdown({ key: ['a', 'b', 'c'], intro: 'i', parts: [{ heading: 'H', text: ['p'], list: ['**Step 1**: Officer.', '**Step 2**: Court.'], table: { head: ['Period', 'Items'], rows: [['Now', '5'], ['Before', 'About 131 times']] } }] }, 'en'); assert.ok(m.includes('1. Officer.\n2. Court.') && !m.includes('131'), m); });
test('a complaint must quote the story', () => { assert.ok(within('“Mandhana **leads** India”', 'Smriti Mandhana leads India today')); assert.ok(!within('Starc told the team', 'Mandhana leads India')); assert.ok(!within('', 'x')); assert.deepEqual(strangers('| Player | Status |\n| --- | --- |\n| Jansen | Left the league |', 'jansen quit the league'), []); });
test('money is written one way', () => { assert.equal(money('Rs 49.50 crore and Rs. 5', 'en'), '₹49.50 crore and ₹5'); assert.equal(money('Rs 49.50 crore, ₹188.30 करोड़ रुपये, 8 million', 'hi'), '₹49.50 करोड़, ₹188.30 करोड़, 8 मिलियन'); });
test('a bad story is stopped offline and online', () => {
  const bad = { title_en: 'Short', title_hi: 'x', summary_en: '', summary_hi: '', body_en: 'As an AI I say 999', body_hi: 'English' };
  assert.ok(offlineProblems(bad).length >= 5);
  const p = problems(bad, [{ name: 'A', title: 'T', text: 'nothing' }]);
  assert.ok(p.length >= 6);
});
test('model answers in any shape', () => { assert.equal(answer({ response: 'a' }), 'a'); assert.equal(answer({ choices: [{ message: { content: 'b' } }] }), 'b'); assert.equal(answer({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ text: 'c' }] }] }), 'c'); assert.equal(answer({ response: { x: 1 } }), '{"x":1}'); assert.equal(answer(null), ''); });
test('article preserves ASP.NET form releases, Next.js body JSON, and text past 6000 chars', () => {
  const pibHtml = '<html><body><form id="form1"><p>The President of India inaugurated the 25th national sports event at Bhubaneswar today with over 1200 athletes taking part.</p></form></body></html>';
  assert.match(article(pibHtml), /25th national sports event/);
  const longBody = '<p>' + 'Atal Pension Yojana crossed 10 crore enrolments in the current financial year as subscriber additions accelerated across states. '.repeat(8) + '</p>';
  const nextHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { body: longBody } })}</script></body></html>`;
  assert.match(article(nextHtml), /Atal Pension Yojana crossed 10 crore/);
  const longRelease = '<html><body>' + '<p>Indian Railways published detailed zone statistics covering passenger growth and locomotive output across workshops. </p>'.repeat(180) + '<p>Total workshop output reached 3,763 coaches in 2026 including 1,049 units at Chittaranjan.</p></body></html>';
  const extracted = article(longRelease);
  assert.ok(extracted.length > 15000 && extracted.length <= 30000, `length was ${extracted.length}`);
  assert.match(extracted, /3,763 coaches/);
});
test('buildCoverSwapSql emits atomic SQL and rejects invalid inputs', () => {
  const sql = buildCoverSwapSql([{ slug: 'sample-news-slug', hero: '12345678-1234-1234-1234-1234567890AB' }]);
  assert.match(sql, /^begin;/);
  assert.match(sql, /commit;$/);
  assert.match(sql, /update news\.articles/);
  assert.match(sql, /update news\.publications/);
  assert.match(sql, /jsonb_set\(snapshot, '\{hero\}'/);
  assert.match(sql, /12345678-1234-1234-1234-1234567890ab/);
  assert.throws(() => buildCoverSwapSql([]), /No cover rows/);
  assert.throws(() => buildCoverSwapSql([{ slug: 'bad slug!', hero: '12345678-1234-1234-1234-1234567890ab' }]), /Invalid slug/);
  assert.throws(() => buildCoverSwapSql([{ slug: 'good-slug', hero: 'not-a-uuid' }]), /Invalid hero UUID/);
});
test('TRUSTED list matches exactly the 24 approved authentic publishers plus official primary bodies', () => {
  const officialHosts = new Set(['pib.gov.in', 'rbi.org.in', 'isro.gov.in', 'bcci.tv', 'icc-cricket.com', 'nasa.gov']);
  const publishers = new Set(Object.entries(TRUSTED).filter(([h]) => !officialHosts.has(h)).map(([, n]) => n));
  assert.equal(publishers.size, 24, `expected 24 publishers, got ${publishers.size}: ${[...publishers].join(', ')}`);
});

test('only releases a reader can use are taken from the official list', () => {
  for (const t of ['Registrations open for the tenth edition of Pariksha Pe Charcha 2027', 'Cabinet approves MSP for rabi crops', 'Last date to apply for the National Scholarship Scheme extended']) assert.ok(usefulNotice(t), t);
  for (const t of ['Union Home Minister reviews dashboard for monitoring of various schemes', 'Year End Review 2026: schemes of the Ministry', 'Shri Kumar takes charge as Chairman of the pension board', 'Prime Minister greets farmers', 'Health for All in 2026']) assert.ok(!usefulNotice(t), t);
  assert.ok(OFFICIAL.test(new URL(NOTICE_PAGE).hostname));
  const got = releases('<ul><li><a href="/PressReleseDetail.aspx?PRID=2358094">Registrations open for the tenth edition of Pariksha Pe Charcha 2027</a></li><li><a href="/x.aspx?PRID=1">Short</a></li></ul>', NOTICE_PAGE);
  assert.equal(got.length, 1); assert.equal(got[0].link, 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2358094');
});
