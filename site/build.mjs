// Builds the whole public site as plain files from the stories that are live.
//   node site/build.mjs --feed feed.json --media media --out dist [--samples]
// Everything that came from the database is treated as untrusted text and escaped on the way in.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { esc, toHtml, words, safeUrl } from '../admin/public/story.js';
import { checkJpeg } from '../admin/src/jpeg.js';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const HERE = import.meta.dirname, OUT = path.resolve(arg('out', 'dist')), MEDIA = path.resolve(arg('media', 'media')), SAMPLES = process.argv.includes('--samples');
const SITE = 'https://news.thekisanstore.in', REPO = 'krsna2004/The-Kisan-Store-News', PER = 24;
const feed = JSON.parse(fs.readFileSync(arg('feed', 'feed.json'), 'utf8'));
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVED = new Set(['en', 'news', 'search', 'about', 'contact', 'corrections', 'privacy', 'media', 'static', 'page']);
const must = (ok, m) => { if (!ok) throw new Error('Refusing to build: ' + m); };

// ---------------------------------------------------------------- check what came in
must(Array.isArray(feed.articles) && Array.isArray(feed.sections) && Array.isArray(feed.media) && feed.settings, 'the feed is incomplete');
const S = feed.settings, str = (v) => (typeof v === 'string' ? v : '');
for (const s of feed.sections) must(SLUG.test(s.slug) && !RESERVED.has(s.slug), `bad section address ${s.slug}`);
const pics = new Map();
for (const m of feed.media) {
  must(UUID.test(m.id), 'bad picture id'); let ok = true;
  for (const n of [1600, 800]) { const f = path.join(MEDIA, m.id, n + '.jpg'); if (!fs.existsSync(f) || checkJpeg(fs.readFileSync(f), n)) ok = false; }
  if (ok) pics.set(m.id, m); else console.warn('Picture left out:', m.id);
}
const secOf = new Map(feed.sections.map((s, i) => [s.slug, { ...s, tone: (i % 6) + 1 }]));
const stories = feed.articles.filter((a) => SAMPLES || !a.is_sample).map((a) => { must(SLUG.test(a.slug), 'bad story address'); const at = new Date(a.published_at), up = new Date(a.updated_at); must(!isNaN(at) && !isNaN(up), 'bad date'); return { ...a, at, up, sec: secOf.get(a.section) || { slug: null, name_hi: 'ख़बर', name_en: 'News', tone: 1 } }; }).sort((a, b) => b.at - a.at);
const has = (a, l) => !!(a['title_' + l] && a['summary_' + l] && a['body_' + l]);

// ---------------------------------------------------------------- words on the page
const T = {
  hi: { home: 'होम', search: 'खोजें', other: 'English', latest: 'ताज़ा ख़बरें', breaking: 'ब्रेकिंग', updated: 'अपडेट', by: 'लेखक', sources: 'इस ख़बर के स्रोत', fix: 'सुधार', share: 'WhatsApp पर भेजें', more: 'और पढ़ें', photo: 'फ़ोटो', next: 'पुरानी ख़बरें', prev: 'नई ख़बरें', about: 'हमारे बारे में', contact: 'संपर्क और शिकायत', corrections: 'सुधार', privacy: 'निजता', skip: 'सीधे ख़बर पर जाएँ', none: 'यहाँ अभी कोई ख़बर नहीं है। जल्द ही यहाँ ख़बरें मिलेंगी।', lost: 'यह पेज नहीं मिला', lostText: 'हो सकता है पता ग़लत हो या ख़बर हटा दी गई हो।', find: 'शीर्षक या शब्द लिखें', nothing: 'कुछ नहीं मिला। दूसरे शब्द लिखकर देखें।', read: (n) => `${n} मिनट में पढ़ें`, sample: 'नमूना', sampleBar: 'नमूना पेज। यहाँ की कोई भी ख़बर असली नहीं है।', sections: 'ख़बरों के विभाग', store: 'यह समाचार साइट The Kisan Store की दुकान की साइट से अलग है।' },
  en: { home: 'Home', search: 'Search', other: 'हिन्दी', latest: 'Latest', breaking: 'Breaking', updated: 'Updated', by: 'By', sources: 'Sources for this story', fix: 'Correction', share: 'Share on WhatsApp', more: 'Read next', photo: 'Photo', next: 'Older stories', prev: 'Newer stories', about: 'About us', contact: 'Contact and complaints', corrections: 'Corrections', privacy: 'Privacy', skip: 'Skip to the story', none: 'No stories here yet. They will appear as we publish them.', lost: 'We could not find that page', lostText: 'The address may be wrong, or the story may have been taken down.', find: 'Type a headline or a word', nothing: 'Nothing matched. Try other words.', read: (n) => `${n} min read`, sample: 'Sample', sampleBar: 'Sample page. No story here is real news.', sections: 'News sections', store: 'This news site is separate from The Kisan Store’s shop site.' },
};
const LOC = { hi: 'hi-IN', en: 'en-IN' };
const date = (d, l) => new Intl.DateTimeFormat(LOC[l], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(d);
const clock = (d, l) => new Intl.DateTimeFormat(LOC[l], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' }).format(d);
const base = (l) => (l === 'en' ? '/en' : '');
const link = (a, l) => `${base(l)}/news/${a.slug}/`;
const time = (d, l) => `<time datetime="${d.toISOString()}">${esc(clock(d, l))}</time>`;

// ---------------------------------------------------------------- writing files
fs.rmSync(OUT, { recursive: true, force: true });
const put = (p, data) => { const f = path.join(OUT, p); must(f.startsWith(OUT + path.sep), 'path'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const asset = {};
for (const f of ['style.css', 'search.js']) { const b = fs.readFileSync(path.join(HERE, f)); const n = f.replace('.', `.${crypto.createHash('sha256').update(b).digest('hex').slice(0, 10)}.`); asset[f] = '/static/' + n; put('static/' + n, b); }
fs.cpSync(path.join(HERE, 'static'), path.join(OUT, 'static'), { recursive: true });
for (const id of pics.keys()) for (const n of [1600, 800]) put(`media/${id}/${n}.jpg`, fs.readFileSync(path.join(MEDIA, id, n + '.jpg')));
const urls = [];

const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'";
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')}</script>`;
function page({ l, at, title, desc, body, alt, image, ld, type = 'website', noindex, script, cls = '', current }) {
  const t = T[l], o = l === 'hi' ? 'en' : 'hi', full = title ? `${title} | ${S.site_name}` : `${S.site_name}: ${S['tagline_' + l]}`, img = SITE + (image || '/static/share.png');
  const pair = alt === undefined ? at.replace(/^\/en/, '') : alt;   // the same page in the other language, or null
  const otherUrl = pair === null ? `${base(o)}/` : l === 'hi' ? '/en' + at : pair;
  put((at === '/404.html' ? at : at + 'index.html').slice(1), `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="referrer" content="strict-origin-when-cross-origin">
${noindex || SAMPLES ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${at}">\n<meta name="robots" content="max-image-preview:large">`}
${pair !== null && !noindex ? `<link rel="alternate" hreflang="${l}" href="${SITE}${at}">\n<link rel="alternate" hreflang="${o}" href="${SITE}${otherUrl}">` : ''}
<meta property="og:site_name" content="${esc(S.site_name)}"><meta property="og:type" content="${type}"><meta property="og:title" content="${esc(title || S.site_name)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}${at}"><meta property="og:image" content="${esc(img)}"><meta property="og:locale" content="${l}_IN"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${esc(S.site_name)}" href="${base(l)}/feed.xml">
<link rel="preload" href="/static/fonts/khand-${l === 'hi' ? 'devanagari' : 'latin'}-700-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset['style.css']}">
${script ? `<script src="${asset['search.js']}" defer></script>` : ''}${ld ? jsonLd(ld) : ''}
</head>
<body class="${cls}">
<a class="skip" href="#main">${t.skip}</a>
${SAMPLES ? `<p class="samplebar">${t.sampleBar}</p>` : ''}
<header class="mast">
<div class="wrap"><a class="name" href="${base(l)}/">${esc(S.site_name)}</a>
<div class="tools"><a href="${base(l)}/search/">${t.search}</a><a href="${otherUrl}" lang="${o}" hreflang="${o}">${t.other}</a></div></div>
<nav aria-label="${t.sections}"><ul class="wrap">${feed.sections.map((s) => `<li class="t${secOf.get(s.slug).tone}"><a href="${base(l)}/${s.slug}/"${current === s.slug ? ' aria-current="page"' : ''}>${esc(s['name_' + l])}</a></li>`).join('')}</ul></nav>
</header>
<main id="main">
${body}
</main>
<footer><div class="wrap">
<p class="name">${esc(S.site_name)}</p><p>${esc(S['tagline_' + l])}</p>
<ul><li><a href="${base(l)}/about/">${t.about}</a></li><li><a href="${base(l)}/contact/">${t.contact}</a></li><li><a href="${base(l)}/corrections/">${t.corrections}</a></li><li><a href="${base(l)}/privacy/">${t.privacy}</a></li><li><a href="${base(l)}/feed.xml">RSS</a></li></ul>
<p class="small">${t.store}</p></div></footer>
</body>
</html>
`);
  if (!noindex) urls.push({ at, alt: pair === null ? null : otherUrl, l, o });
}

// ---------------------------------------------------------------- pieces
const pic = (id, l, { size = '100vw', eager, alt } = {}) => { const m = pics.get(id); if (!m) return ''; const small = Math.min(800, m.width), hs = Math.round((m.height * small) / m.width);
  return `<img src="/media/${id}/800.jpg" srcset="/media/${id}/800.jpg ${small}w${m.width > 800 ? `, /media/${id}/1600.jpg ${m.width}w` : ''}" sizes="${size}" width="${small}" height="${hs}" alt="${esc(alt || m['alt_' + l] || m.alt_hi || m.alt_en)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`; };
const credit = (id, l) => { const m = pics.get(id), u = safeUrl(m.source_url); return `${T[l].photo}: ${u ? `<a href="${esc(u)}" rel="nofollow noopener noreferrer">${esc(m.credit)}</a>` : esc(m.credit)}`; };
const flag = (a, l) => (a.is_sample ? `<span class="flag">${T[l].sample}</span> ` : a.breaking && Date.now() - a.at < 864e5 ? `<span class="flag">${T[l].breaking}</span> ` : '');
// A plot: one story on its own field of colour. The colour is the section.
const plot = (a, l, kind = '', h = 'h2') => { const p = kind.includes('photo') && pics.has(a.hero);
  return `<article class="plot t${a.sec.tone} ${kind}">${p ? pic(a.hero, l, { size: kind.includes('lead') ? '(min-width:64rem) 50rem, 100vw' : '(min-width:48rem) 24rem, 100vw', eager: kind.includes('lead') }) : ''}<div><p class="sec">${flag(a, l)}${esc(a.sec['name_' + l])}</p><${h}><a href="${link(a, l)}">${esc(a['title_' + l])}</a></${h}>${kind.includes('lead') || kind.includes('tall') ? `<p class="sum">${esc(a['summary_' + l])}</p>` : ''}<p class="when">${time(a.at, l)}</p></div></article>`; };
const row = (a, l) => `<li class="t${a.sec.tone}"><a href="${link(a, l)}">${pics.has(a.hero) ? pic(a.hero, l, { size: '9rem', alt: ' ' }).replace(/alt="[^"]*"/, 'alt=""') : ''}<span><strong>${flag(a, l)}${esc(a['title_' + l])}</strong><span class="when">${esc(a.sec['name_' + l])}, ${time(a.at, l)}</span></span></a></li>`;

// ---------------------------------------------------------------- pages in both languages
for (const l of ['hi', 'en']) {
  const t = T[l], mine = stories.filter((a) => has(a, l)), b = base(l);
  // Front page: a breaking story from the last day leads, otherwise the newest with a picture among the last six.
  const leadStory = mine.find((a) => a.breaking && Date.now() - a.at < 864e5) || mine.slice(0, 6).find((a) => pics.has(a.hero)) || mine[0];
  const rest = mine.filter((a) => a !== leadStory), k = [7, 5, 3, 2, 1, 0].find((n) => rest.length >= n), field = rest.slice(0, k), latest = rest.slice(k, k + PER);   // counts that leave no hole in the field
  const shapes = k < 3 ? ['photo', 'photo'] : ['tall', 'photo', '', '', '', 'photo wide', 'last'];
  page({ l, at: b + '/', title: '', desc: S['tagline_' + l], cls: 'home', ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: S.site_name, url: SITE + b + '/', inLanguage: l },
    body: `<h1 class="hide">${esc(S.site_name)}</h1>${leadStory ? `<div class="field wrap n${k}">${plot(leadStory, l, 'lead photo')}${field.map((a, i) => plot(a, l, shapes[i])).join('')}</div>` : `<p class="wrap empty">${t.none}</p>`}${latest.length ? `<section class="wrap latest"><h2>${t.latest}</h2><ul class="rows">${latest.map((a) => row(a, l)).join('')}</ul></section>` : ''}` });
  for (const s of feed.sections) {
    const list = mine.filter((a) => a.section === s.slug), pages = Math.max(1, Math.ceil(list.length / PER)), name = s['name_' + l], root = `${b}/${s.slug}/`;
    for (let i = 0; i < pages; i++) { const part = list.slice(i * PER, (i + 1) * PER), top = i === 0 && part.find((a) => pics.has(a.hero));
      page({ l, at: i ? `${root}page/${i + 1}/` : root, alt: i ? null : undefined, title: i ? `${name} (${i + 1})` : name, desc: l === 'hi' ? `${name} की ताज़ा ख़बरें, आसान भाषा में।` : `The latest ${name} news in simple words.`, current: s.slug, noindex: !list.length,
        body: `<div class="wrap sechead t${secOf.get(s.slug).tone}"><h1>${esc(name)}</h1></div><div class="wrap latest">${top ? plot(top, l, 'lead photo single') : ''}${part.length ? `<ul class="rows">${part.filter((a) => a !== top).map((a) => row(a, l)).join('')}</ul>` : `<p class="empty">${t.none}</p>`}<nav class="pages">${i > 0 ? `<a href="${i === 1 ? root : `${root}page/${i}/`}">${t.prev}</a>` : ''}${i < pages - 1 ? `<a href="${root}page/${i + 2}/">${t.next}</a>` : ''}</nav></div>` }); }
  }
  for (const a of mine) {
    const url = SITE + link(a, l), changed = a.up - a.at > 6e5, more = mine.filter((x) => x !== a && x.section === a.section).concat(mine.filter((x) => x !== a && x.section !== a.section)).slice(0, 4), n = Math.max(1, Math.round(words(a['body_' + l]).split(/\s+/).length / 180)), fix = str(a['correction_' + l]);
    const src = (Array.isArray(a.sources) ? a.sources : []).map((s) => ({ u: safeUrl(s.url), t: str(s.title) })).filter((s) => s.u);
    page({ l, at: link(a, l), alt: has(a, l === 'hi' ? 'en' : 'hi') ? undefined : null, title: a['title_' + l], desc: a['summary_' + l], type: 'article', image: pics.has(a.hero) ? `/media/${a.hero}/1600.jpg` : null, current: a.section, cls: 'story', noindex: a.is_sample,
      ld: { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a['title_' + l], description: a['summary_' + l], datePublished: a.at.toISOString(), dateModified: a.up.toISOString(), inLanguage: l, mainEntityOfPage: url, articleSection: a.sec['name_' + l], image: pics.has(a.hero) ? [`${SITE}/media/${a.hero}/1600.jpg`] : undefined, author: { '@type': 'Person', name: a['author_' + l] || a.author_en || S.site_name }, publisher: { '@type': 'Organization', name: S.site_name, url: SITE + '/' } },
      body: `<article>
<header class="t${a.sec.tone}"><div class="wrap narrow"><p class="sec">${flag(a, l)}<a href="${a.sec.slug ? `${b}/${a.sec.slug}/` : b + '/'}">${esc(a.sec['name_' + l])}</a></p><h1>${esc(a['title_' + l])}</h1><p class="sum">${esc(a['summary_' + l])}</p>
<p class="by">${t.by} ${esc(a['author_' + l] || a.author_en || S.site_name)}<br>${time(a.at, l)}${changed ? `, ${t.updated} ${time(a.up, l)}` : ''}, ${t.read(n)}</p></div></header>
<div class="wrap narrow">
${pics.has(a.hero) ? `<figure class="hero">${pic(a.hero, l, { size: '(min-width:48rem) 46rem, 100vw', eager: true })}<figcaption>${credit(a.hero, l)}</figcaption></figure>` : ''}
${fix ? `<aside class="fix"><strong>${t.fix}:</strong> ${esc(fix)}</aside>` : ''}
<div class="text">
${toHtml(a['body_' + l], (id, alt) => (pics.has(id) ? `<figure>${pic(id, l, { size: '(min-width:48rem) 46rem, 100vw', alt })}<figcaption>${credit(id, l)}</figcaption></figure>` : ''))}
</div>
${src.length ? `<section class="src"><h2>${t.sources}</h2><ul>${src.map((s) => `<li><a href="${esc(s.u)}" rel="nofollow noopener noreferrer">${esc(s.t || new URL(s.u).hostname)}</a> <span>${esc(new URL(s.u).hostname.replace(/^www\./, ''))}</span></li>`).join('')}</ul></section>` : ''}
<p class="share"><a href="https://wa.me/?text=${encodeURIComponent(a['title_' + l] + ' ' + url)}" rel="noopener noreferrer">${t.share}</a></p>
${a.tags?.length ? `<p class="tags">${a.tags.map((x) => `<a href="${b}/search/?q=${encodeURIComponent(x)}" rel="nofollow">${esc(x)}</a>`).join('')}</p>` : ''}
</div></article>
${more.length ? `<section class="wrap latest"><h2>${t.more}</h2><ul class="rows">${more.map((x) => row(x, l)).join('')}</ul></section>` : ''}` });
  }
  page({ l, at: b + '/search/', title: t.search, desc: t.search, noindex: true, script: true, body: `<div class="wrap narrow prose"><h1>${t.search}</h1><form action="${b}/search/" method="get" role="search" class="find"><input type="search" name="q" id="q" aria-label="${t.find}" placeholder="${t.find}" maxlength="80"><button>${t.search}</button></form><p id="none" hidden>${t.nothing}</p><ul class="rows" id="found" data-index="${b}/search.json"></ul></div>` });
  put(`${b}/search.json`.slice(1), JSON.stringify(mine.slice(0, 3000).map((a) => [link(a, l), a['title_' + l], a['summary_' + l], a.sec['name_' + l], clock(a.at, l), (a.tags || []).join(' '), a.sec.tone])));

  // Standing pages. They say only what is true of this site.
  const paras = (s) => str(s).split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const mail = (m) => (m ? `<a href="mailto:${esc(m)}">${esc(m)}</a>` : `<em>${l === 'hi' ? 'जल्द जोड़ा जाएगा' : 'to be added'}</em>`), or = (v) => (v ? esc(v).replace(/\n/g, '<br>') : `<em>${l === 'hi' ? 'जल्द जोड़ा जाएगा' : 'to be added'}</em>`);
  const flat = (at, title, desc, body) => page({ l, at: b + at, title, desc, body: `<div class="wrap narrow prose"><h1>${title}</h1>${body}</div>` });
  flat('/about/', t.about, l === 'hi' ? `${S.site_name} के बारे में` : `About ${S.site_name}`, (paras(S['about_' + l]) || (l === 'hi' ? '<p>हम भारत, कारोबार, टेक्नोलॉजी, खेल, मनोरंजन और इंटरनेट पर चर्चित ख़बरें आसान हिन्दी और अंग्रेज़ी में देते हैं।</p>' : '<p>We cover India, business, technology, sports, entertainment and what is trending online, in simple Hindi and English.</p>')) +
    (l === 'hi' ? `<h2>हम ख़बर कैसे लिखते हैं</h2><ul><li>हर ख़बर के नीचे उसके स्रोत दिए जाते हैं।</li><li>वायरल दावे को बिना जाँच सच नहीं लिखते।</li><li>ग़लती हो तो सुधारते हैं और ख़बर में साफ़ बताते हैं।</li></ul><h2>प्रकाशक</h2><p>${or(S.publisher_name)}</p>` : `<h2>How we write</h2><ul><li>Every story lists its sources at the end.</li><li>We do not present a viral claim as true without checking it.</li><li>When we get something wrong, we fix it and say so on the story.</li></ul><h2>Publisher</h2><p>${or(S.publisher_name)}</p>`));
  flat('/contact/', t.contact, t.contact, l === 'hi' ? `<h2>संपर्क</h2><p>ईमेल: ${mail(S.contact_email)}</p><p>पता: ${or(S.postal_address)}</p><h2>शिकायत अधिकारी</h2><p>${or(S.grievance_officer)}<br>${mail(S.grievance_email)}</p><p>किसी ख़बर से शिकायत है तो ख़बर का लिंक, आपत्ति और अपना नाम लिखकर भेजें। हम 24 घंटे में रसीद देंगे और 15 दिन में फ़ैसला बताएँगे।</p>` : `<h2>Contact</h2><p>Email: ${mail(S.contact_email)}</p><p>Address: ${or(S.postal_address)}</p><h2>Grievance officer</h2><p>${or(S.grievance_officer)}<br>${mail(S.grievance_email)}</p><p>To complain about a story, send its link, what is wrong and your name. We acknowledge within 24 hours and decide within 15 days.</p>`);
  const fixed = mine.filter((a) => str(a['correction_' + l]));
  flat('/corrections/', t.corrections, t.corrections, `<p>${l === 'hi' ? 'जिन ख़बरों में हमने ग़लती सुधारी है, वे यहाँ हैं।' : 'Stories where we corrected a mistake.'}</p>` + (fixed.length ? `<ul class="plain">${fixed.map((a) => `<li><a href="${link(a, l)}">${esc(a['title_' + l])}</a><br>${esc(a['correction_' + l])}</li>`).join('')}</ul>` : `<p>${l === 'hi' ? 'अभी कोई सुधार नहीं है।' : 'No corrections so far.'}</p>`));
  flat('/privacy/', t.privacy, t.privacy, l === 'hi' ? '<p>यह साइट कुकी नहीं लगाती, आपको ट्रैक नहीं करती, विज्ञापन नहीं दिखाती और कोई खाता नहीं माँगती।</p><p>साइट GitHub Pages पर चलती है। GitHub सुरक्षा के लिए पाठकों का IP पता दर्ज कर सकता है। खोज आपके अपने फ़ोन में होती है और आपके शब्द हमें नहीं मिलते।</p><p>हमें ईमेल भेजने पर हम आपका पता सिर्फ़ जवाब देने और शिकायत का रिकॉर्ड रखने के लिए रखते हैं।</p>' : '<p>This site sets no cookies, does not track you, shows no ads and asks for no account.</p><p>It is hosted on GitHub Pages. GitHub may log visitors’ IP addresses for security. Search runs on your own phone, and we never receive the words you type.</p><p>If you email us, we keep your address only to reply and to keep a record of complaints.</p>');

  const rss = mine.slice(0, 30).map((a) => `<item><title>${esc(a['title_' + l])}</title><link>${SITE}${link(a, l)}</link><guid isPermaLink="true">${SITE}${link(a, l)}</guid><pubDate>${a.at.toUTCString()}</pubDate><category>${esc(a.sec['name_' + l])}</category><description>${esc(a['summary_' + l])}</description></item>`).join('\n');
  put(`${b}/feed.xml`.slice(1), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(S.site_name)}</title><link>${SITE}${b}/</link><atom:link href="${SITE}${b}/feed.xml" rel="self" type="application/rss+xml"/><description>${esc(S['tagline_' + l])}</description><language>${l}-IN</language>\n${rss}\n</channel></rss>\n`);
}
page({ l: 'hi', at: '/404.html', alt: null, title: T.hi.lost, desc: T.hi.lost, noindex: true, body: `<div class="wrap narrow prose"><h1>${T.hi.lost}</h1><p>${T.hi.lostText}</p><p><a href="/">${T.hi.home}</a></p><h2 lang="en">${T.en.lost}</h2><p lang="en">${T.en.lostText}</p><p lang="en"><a href="/en/">${T.en.home}</a></p></div>` });

const mod = new Map(stories.flatMap((a) => ['hi', 'en'].map((l) => [link(a, l), a.up])));
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map((u) => `<url><loc>${SITE}${u.at}</loc>${mod.has(u.at) ? `<lastmod>${mod.get(u.at).toISOString()}</lastmod>` : ''}${u.alt ? `<xhtml:link rel="alternate" hreflang="${u.l}" href="${SITE}${u.at}"/><xhtml:link rel="alternate" hreflang="${u.o}" href="${SITE}${u.alt}"/>` : ''}</url>`).join('\n')}\n</urlset>\n`);
const fresh = stories.filter((a) => !a.is_sample && Date.now() - a.at < 2 * 864e5).flatMap((a) => ['hi', 'en'].filter((l) => has(a, l)).map((l) => `<url><loc>${SITE}${link(a, l)}</loc><news:news><news:publication><news:name>${esc(S.site_name)}</news:name><news:language>${l}</news:language></news:publication><news:publication_date>${a.at.toISOString()}</news:publication_date><news:title>${esc(a['title_' + l])}</news:title></news:news></url>`));
put('news-sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${fresh.slice(0, 1000).join('\n')}\n</urlset>\n`);
put('robots.txt', SAMPLES ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/news-sitemap.xml\n`);
put('version.json', JSON.stringify({ version: str(feed.version), built: new Date().toISOString(), code: process.env.GITHUB_SHA || 'local' })); put('CNAME', 'news.thekisanstore.in\n'); put('.nojekyll', '');
put('.well-known/security.txt', `Contact: ${/^[^\s<>"]+@[^\s<>"]+$/.test(S.contact_email) ? 'mailto:' + S.contact_email : `https://github.com/${REPO}/security/advisories/new`}\nExpires: ${new Date(Date.now() + 180 * 864e5).toISOString()}\nPreferred-Languages: hi, en\n`);
console.log(`Built ${stories.length} stories, ${pics.size} pictures, ${urls.length} listed pages into ${OUT}`);
