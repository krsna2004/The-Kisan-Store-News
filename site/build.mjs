// Builds the whole public site as plain files from the stories that are live.
//   node site/build.mjs --feed feed.json --media media --out dist [--samples]
// Everything that came from the database is treated as untrusted text and escaped on the way in.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { esc, toHtml, words, safeUrl, heads } from '../admin/public/story.js';
import { readReport } from '../admin/public/report.js'; import { autoLink } from '../admin/public/seo.js'; import { checkJpeg } from '../admin/src/jpeg.js'; import { icon, ICONS } from './icons.mjs'; import { CITIES, KINDS, okRows } from './weather.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const HERE = import.meta.dirname, OUT = path.resolve(arg('out', 'dist')), MEDIA = path.resolve(arg('media', 'media')), SAMPLES = process.argv.includes('--samples');
const SITE = 'https://news.thekisanstore.in', REPO = 'krsna2004/The-Kisan-Store-News', PER = 24;
const feed = JSON.parse(fs.readFileSync(arg('feed', 'feed.json'), 'utf8'));
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVED = new Set(['en', 'news', 'search', 'about', 'contact', 'corrections', 'complaints-report', 'privacy', 'media', 'static', 'page', 'latest', 'trending', 'weather', 'topic', 'for-you', 'settings']);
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
const bySlug = new Map(stories.map((a) => [a.slug, a])), chosen = (k) => [...new Set(Array.isArray(feed.front?.[k]) ? feed.front[k] : [])].map((x) => bySlug.get(x)).filter(Boolean);
const TOP = chosen('top'), TREND = chosen('trending'), fresh24 = (a) => a.breaking && Date.now() - a.at < 864e5;
const has = (a, l) => !!(a['title_' + l] && a['summary_' + l] && a['body_' + l]);
// Subjects with a page of their own, from topics.json. A story belongs to one when a tag of it is, or has in it, one of the listed words.
// A page exists only while 3 or more live stories in that language belong to it: thinner pages help no reader and count against a site.
const flat = (x) => ' ' + str(x).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' ';
const TOPICS = JSON.parse(fs.readFileSync(path.join(HERE, 'topics.json'), 'utf8')).map((t) => { must(SLUG.test(t.slug) && t.hi && t.en, 'bad topic ' + t.slug); const w = t.tags.map(flat); return { ...t, all: stories.filter((a) => (Array.isArray(a.tags) ? a.tags : []).some((g) => { const f = flat(g); return w.some((x) => f.includes(x)); })) }; });
const topicsOf = (a) => TOPICS.filter((t) => t.all.includes(a)).map((t) => t.slug);
const tagsOf = (a) => [...new Set((Array.isArray(a.tags) ? a.tags : []).map((g) => flat(g).trim()).filter(Boolean))].slice(0, 8);
const known = (a) => ` data-id="${a.slug}" data-t="${topicsOf(a).join('|')}" data-g="${esc(tagsOf(a).join('|'))}"`;
const topicsIn = (l) => TOPICS.map((t) => ({ slug: t.slug, name: t[l], about: t['about_' + l], list: t.all.filter((a) => has(a, l)) })).filter((t) => t.list.length >= 3);

// Google's codes that prove this site is ours: the fixed ones from config.json, and the one for the panel's key. Not secret.
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8')), ADMIN = /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(CONFIG.admin) ? CONFIG.admin : '', COUNTED = CONFIG.count !== false && !!ADMIN, COUNT = !SAMPLES && COUNTED ? ADMIN + '/count' : '', GOOGLE = [...new Set([...(CONFIG.google || []), feed.google])].filter((c) => typeof c === 'string' && /^[\w-]{20,100}$/.test(c));

const REPORT = readReport(S.grievance_report).months;

// ---------------------------------------------------------------- words on the page
const T = {
  hi: { home: 'होम', search: 'खोजें', other: 'English', latest: 'ताज़ा ख़बरें', breaking: 'ब्रेकिंग', updated: 'अपडेट', by: 'लेखक', sources: 'इस ख़बर के स्रोत', fix: 'सुधार', share: 'WhatsApp पर भेजें', more: 'और पढ़ें', photo: 'फ़ोटो', next: 'पुरानी ख़बरें', prev: 'नई ख़बरें', about: 'हमारे बारे में', contact: 'संपर्क और शिकायत', corrections: 'सुधार', report: 'शिकायत रिपोर्ट', privacy: 'निजता', skip: 'सीधे ख़बर पर जाएँ', none: 'यहाँ अभी कोई ख़बर नहीं है। जल्द ही यहाँ ख़बरें मिलेंगी।', lost: 'यह पेज नहीं मिला', lostText: 'हो सकता है पता ग़लत हो या ख़बर हटा दी गई हो।', find: 'शीर्षक या शब्द लिखें', nothing: 'कुछ नहीं मिला। दूसरे शब्द लिखकर देखें।', read: (n) => `${n} मिनट में पढ़ें`, sample: 'नमूना', sampleBar: 'नमूना पेज। यहाँ की कोई भी ख़बर असली नहीं है।', sections: 'ख़बरों के विभाग', trending: 'ट्रेंडिंग', trendSub: 'आज देश में जिन ख़बरों की चर्चा है, हमारे संपादक की चुनी हुई सूची।', trendAuto: 'जिन विषयों पर अभी सबसे ज़्यादा ख़बरें आ रही हैं, उनकी ताज़ा ख़बरें।', allTrend: 'पूरी सूची देखें', all: 'सभी', forYou: 'आपके लिए', fy: { list: 'ख़बरें', mine: 'आपके पढ़ने के हिसाब से, इसी फ़ोन या कंप्यूटर पर चुनी गई ख़बरें।', fresh: 'नई ख़बरें पहले।', done: 'आपने यहाँ की सारी ख़बरें खोल ली हैं। नई ख़बरें आते ही यहाँ दिखेंगी।', counted: '“आपके लिए” की जानकारी आपके ही फ़ोन में रहती है। हम बिना नाम या पहचान के विज़िट गिनते हैं।' }, set: { title: 'सेटिंग', look: 'रूप', theme: 'थीम', themeHint: 'डार्क थीम पूरी काली है।', device: 'फ़ोन जैसा', light: 'लाइट', dark: 'डार्क', card: 'ख़बरों के कार्ड', small: 'छोटे', large: 'बड़े', auto: 'बड़ी ख़बरें अपने आप बदलें', lang: 'भाषा', fyHint: 'आप जो पढ़ते हैं उसके हिसाब से ख़बरें। जानकारी इसी फ़ोन में रहती है; बंद करने पर मिट जाती है।', fyBrowser: 'आपका ब्राउज़र ट्रैक न करने को कहता है, इसलिए यह बंद से शुरू होता है।', topics: 'आपके विषय', privacy: 'निजता', count: 'मेरी विज़िट गिनें', countHint: 'कोई नाम या पहचान नहीं भेजी जाती।', countBrowser: 'आपका ब्राउज़र ट्रैक न करने को कहता है, इसलिए आपको गिना नहीं जाता।', note: 'निजता की पूरी जानकारी', noJs: 'सेटिंग के लिए JavaScript चालू होना ज़रूरी है।' }, more2: 'और ख़बरें दिखाएँ', subjects: 'विषय', moreOn: 'इस विषय की सभी ख़बरें', fav: 'Google पर पसंदीदा बनाएँ', menu: 'मेन्यू', moreNav: 'और', tops: 'बड़ी ख़बरें', prevS: 'पिछली ख़बर', nextS: 'अगली ख़बर', pause: 'अपने आप बदलना रोकें', play: 'अपने आप बदलें', strip: 'बड़ी ख़बरें:', close: 'होम पेज पर लौटें', shareIt: 'शेयर करें', copied: 'लिंक कॉपी हो गया', fresh: 'नई', city: 'शहर चुनें', wx: { clear: 'साफ़', night: 'साफ़', partly: 'हल्के बादल', partlynight: 'हल्के बादल', cloudy: 'बादल', rain: 'बारिश', storm: 'गरज के साथ बारिश', snow: 'बर्फ़बारी', fog: 'कोहरा' }, low: 'न्यूनतम', high: 'अधिकतम', wxBy: 'मौसम के आँकड़े', related: 'इससे जुड़ी ख़बरें', inside: 'इस ख़बर में', drawn: 'AI से बनाई गई सांकेतिक तस्वीर', ai: 'यह ख़बर नीचे दिए स्रोतों के आधार पर AI की मदद से लिखी गई है। कोई ग़लती दिखे तो', aiTell: 'हमें बताएँ', bigger: 'तस्वीर बड़ी देखें', store: 'यह समाचार साइट The Kisan Store की दुकान की साइट से अलग है।' },
  en: { home: 'Home', search: 'Search', other: 'हिन्दी', latest: 'Latest', breaking: 'Breaking', updated: 'Updated', by: 'By', sources: 'Sources for this story', fix: 'Correction', share: 'Share on WhatsApp', more: 'Read next', photo: 'Photo', next: 'Older stories', prev: 'Newer stories', about: 'About us', contact: 'Contact and complaints', corrections: 'Corrections', report: 'Complaints report', privacy: 'Privacy', skip: 'Skip to the story', none: 'No stories here yet. They will appear as we publish them.', lost: 'We could not find that page', lostText: 'The address may be wrong, or the story may have been taken down.', find: 'Type a headline or a word', nothing: 'Nothing matched. Try other words.', read: (n) => `${n} min read`, sample: 'Sample', sampleBar: 'Sample page. No story here is real news.', sections: 'News sections', trending: 'Trending', trendSub: 'The stories India is talking about today, picked by our editor.', trendAuto: 'The newest stories on the subjects with the most news right now.', allTrend: 'See the full list', all: 'All stories', forYou: 'For you', fy: { list: 'Stories', mine: 'Picked on this device from what you read.', fresh: 'Newest stories first.', done: 'You have opened every story here. New ones appear as we publish them.', counted: 'What For you learns stays on your device. We count visits without names or IDs.' }, set: { title: 'Settings', look: 'Appearance', theme: 'Theme', themeHint: 'Dark is pure black.', device: 'Device', light: 'Light', dark: 'Dark', card: 'Story cards', small: 'Small', large: 'Large', auto: 'Top stories change by themselves', lang: 'Language', fyHint: 'Stories picked from what you read. Kept on this device; turning it off deletes it.', fyBrowser: 'Your browser asks not to be tracked, so this starts switched off.', topics: 'Your topics', privacy: 'Privacy', count: 'Count my visits', countHint: 'No name or ID is sent.', countBrowser: 'Your browser asks not to be tracked, so you are not counted.', note: 'Read the privacy notice', noJs: 'Settings need JavaScript.' }, more2: 'Show more stories', subjects: 'Topics', moreOn: 'All stories on this topic', fav: 'Add to favorites on Google', menu: 'Menu', moreNav: 'More', tops: 'Top stories', prevS: 'Previous story', nextS: 'Next story', pause: 'Stop changing by itself', play: 'Change by itself', strip: 'Top stories:', close: 'Back to the front page', shareIt: 'Share', copied: 'Link copied', fresh: 'New', city: 'Choose a city', wx: { clear: 'Clear', night: 'Clear', partly: 'Partly cloudy', partlynight: 'Partly cloudy', cloudy: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', fog: 'Fog' }, low: 'Low', high: 'High', wxBy: 'Weather data', related: 'Related stories', inside: 'In this story', drawn: 'Illustration made with AI', ai: 'This story was written with the help of AI from the sources listed below. If you see a mistake,', aiTell: 'tell us', bigger: 'See the picture larger', store: 'This news site is separate from The Kisan Store’s shop site.' },
};
const LOC = { hi: 'hi-IN', en: 'en-IN' };
const date = (d, l) => new Intl.DateTimeFormat(LOC[l], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(d);
const clock = (d, l) => new Intl.DateTimeFormat(LOC[l], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', ...(l === 'hi' ? { dayPeriod: 'short' } : {}), numberingSystem: 'latn' }).format(d); // Hindi says सुबह and शाम, not am and pm
const base = (l) => (l === 'en' ? '/en' : '');
const link = (a, l) => `${base(l)}/news/${a.slug}/`;
const time = (d, l) => `<time datetime="${d.toISOString()}">${esc(clock(d, l))}</time>`;

// ---------------------------------------------------------------- writing files
fs.rmSync(OUT, { recursive: true, force: true });
const put = (p, data) => { const f = path.join(OUT, p); must(f.startsWith(OUT + path.sep), 'path'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const asset = {};
const source = (f) => fs.readFileSync(path.join(HERE, f));
for (const f of ['style.css', 'theme.js', 'site.js', 'search.js']) { const b = f === 'site.js' ? Buffer.from(source('rank.js').toString().replace(/^export /gm, '') + source(f)) : source(f); const n = f.replace('.', `.${crypto.createHash('sha256').update(b).digest('hex').slice(0, 10)}.`); asset[f] = '/static/' + n; put('static/' + n, b); }
const fixed = (f) => fs.readFileSync(path.join(HERE, 'static', f));
for (const f of ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png', 'share.png', 'fonts/inter-var.woff2', 'fonts/OFL-inter.txt']) put('static/' + f, fixed(f));
put('favicon.ico', fixed('favicon.ico'));
// Browsers and chat apps keep these for a long time, so the address changes whenever the drawing does.
const mark = (f) => `/static/${f}?v=${crypto.createHash('sha256').update(fixed(f)).digest('hex').slice(0, 8)}`;
for (const id of pics.keys()) for (const n of [1600, 800]) put(`media/${id}/${n}.jpg`, fs.readFileSync(path.join(MEDIA, id, n + '.jpg')));
const urls = [];
// Weather is optional. Only known cities and plain numbers get through.
let WX = null; try { const w = JSON.parse(fs.readFileSync(arg('weather', 'weather.json'), 'utf8')), c = Object.fromEntries(CITIES.filter((x) => okRows(w.c?.[x.id])).map((x) => [x.id, w.c[x.id]])); if (Number.isFinite(w.at) && Object.keys(c).length) { WX = { at: w.at, c }; put('weather.json', JSON.stringify(WX)); } } catch { /* no weather this time */ }

const CSP = `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'${COUNT ? ' ' + ADMIN : ''}; manifest-src 'self'; form-action 'self'; base-uri 'none'`;
const jsonLd = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')}</script>`;
const secIcon = (slug) => icon(slug && ICONS[slug] && !slug.startsWith('w-') ? slug : 'doc');
// The logo: the red box from static/icon.svg, the same file as every icon, with the rest of the name beside it.
const logo = (() => { const [a, ...r] = str(S.site_name).trim().split(/\s+/), rest = r.length ? `<span>${esc(r.join(' '))}</span>` : ''; return (a === 'TKS' ? `<img src="${mark('icon.svg')}" width="38" height="38" alt="TKS">` : `<b>${esc(a)}</b>`) + rest; })();
const navLink = (s, l, current) => `<a href="${base(l)}/${s.slug}/"${current === s.slug ? ' aria-current="page"' : ''}>${esc(s['name_' + l])}</a>`;
const explore = (l) => `<li><a href="${base(l)}/">${icon('home')}${T[l].home}</a></li><li><a href="${base(l)}/for-you/">${icon('star')}${T[l].forYou}</a></li><li><a href="${base(l)}/trending/">${icon('bolt')}${T[l].trending}</a></li>` + feed.sections.map((s) => `<li class="t${secOf.get(s.slug).tone}"><a href="${base(l)}/${s.slug}/">${secIcon(s.slug)}${esc(s['name_' + l])}</a></li>`).join('');
const standing = (l) => `<li><a href="#settings">${T[l].set.title}</a></li>` + [['about', T[l].about], ['contact', T[l].contact], ['corrections', T[l].corrections], ...(REPORT.length ? [['complaints-report', T[l].report]] : []), ['privacy', T[l].privacy]].map(([k, n]) => `<li><a href="${base(l)}/${k}/">${n}</a></li>`).join('') + `<li><a href="${base(l)}/feed.xml">RSS</a></li>`;
// Everything a reader can change, in one panel that grows out of the gear. Each choice stays in their own browser.
function prefs(l, otherUrl) {
  const t = T[l], w = t.set, other = l === 'hi' ? 'en' : 'hi', name = { hi: 'हिन्दी', en: 'English' };
  const row = (title, hint, control, extra = '') => `<div class="row"><p><b>${title}</b>${hint ? `<span>${hint}</span>` : ''}${extra}</p>${control}</div>`;
  const seg = (key, title, options) => `<div class="seg" role="group" aria-label="${title}" data-set="${key}">${options.map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="false">${n}</button>`).join('')}</div>`;
  const sw = (key, title) => `<button type="button" class="switch" role="switch" aria-checked="false" aria-label="${title}" data-set="${key}"></button>`;
  const group = (title, rows) => `<section><p class="cap">${title}</p><div class="group">${rows}</div></section>`;
  return `<div class="panel settings" data-nosnippet><p class="ptitle">${w.title}</p><noscript><p>${w.noJs}</p></noscript>
${group(w.look, row(w.theme, w.themeHint, seg('theme', w.theme, [['', w.device], ['light', w.light], ['dark', w.dark]])) + row(w.card, '', seg('view', w.card, [['small', w.small], ['large', w.large]])) + row(w.auto, '', sw('auto', w.auto)))}
${group(w.lang, row(w.lang, '', `<div class="seg"><span aria-current="page">${name[l]}</span><a href="${otherUrl}" lang="${other}" hreflang="${other}">${name[other]}</a></div>`))}
${group(t.forYou, row(t.forYou, w.fyHint, sw('fy', t.forYou), `<span data-note="fy" hidden>${w.fyBrowser}</span>`) + `<div class="row wide"><p><b>${w.topics}</b></p><p class="chips">${feed.sections.map((s) => `<button type="button" data-topic="${s.slug}" aria-pressed="false">${esc(s['name_' + l])}</button>`).join('')}</p></div>`)}
${group(w.privacy, (COUNTED ? row(w.count, w.countHint, sw('count', w.count), `<span data-note="count" hidden>${w.countBrowser}</span>`) : '') + `<div class="row"><p><a href="${base(l)}/privacy/">${w.note}</a></p></div>`)}</div>`;
}
const searchForm = (l, id) => `<form class="pill" action="${base(l)}/search/" method="get" role="search"><input type="search" name="q"${id ? ' id="q"' : ''} aria-label="${T[l].find}" placeholder="${T[l].find}" maxlength="80" autocomplete="off"><button aria-label="${T[l].search}">${icon('search')}</button></form>`;
function page({ l, at, title, desc, body, alt, image, ld, type = 'website', noindex, script, cls = '', current, subnav = true }) {
  const b = base(l), t = T[l], o = l === 'hi' ? 'en' : 'hi', full = title ? `${title} | ${S.site_name}` : `${S.site_name}: ${S['tagline_' + l]}`, img = SITE + (image || mark('share.png'));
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
<meta name="referrer" content="strict-origin-when-cross-origin">${at === '/' ? GOOGLE.map((c) => `\n<meta name="google-site-verification" content="${c}">`).join('') : ''}
${noindex || SAMPLES ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${at}">\n<meta name="robots" content="max-image-preview:large">`}
${pair !== null && !noindex ? `<link rel="alternate" hreflang="${l}" href="${SITE}${at}">\n<link rel="alternate" hreflang="${o}" href="${SITE}${otherUrl}">` : ''}
<meta property="og:site_name" content="${esc(S.site_name)}"><meta property="og:type" content="${type}"><meta property="og:title" content="${esc(title || S.site_name)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}${at}"><meta property="og:image" content="${esc(img)}"><meta property="og:locale" content="${l}_IN"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="${mark('icon.svg')}" type="image/svg+xml" sizes="any">
<link rel="apple-touch-icon" href="${mark('apple-touch-icon.png')}">
<link rel="manifest" href="${b}/site.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${esc(S.site_name)}" href="${base(l)}/feed.xml">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f5f5f7">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000">
<script src="${asset['theme.js']}"></script>
<link rel="stylesheet" href="${asset['style.css']}">
<script src="${asset['site.js']}" defer></script>${script ? `<script src="${asset['search.js']}" defer></script>` : ''}${ld ? jsonLd(ld) : ''}
</head>
<body class="${cls}"${COUNT ? ` data-count="${COUNT}"` : ''}>
<a class="skip" href="#main">${t.skip}</a>
${SAMPLES ? `<p class="samplebar">${t.sampleBar}</p>` : ''}
<header class="mast">
<div class="bar"><details class="pop menu"><summary aria-label="${t.menu}">${icon('menu', 'open')}${icon('close', 'shut')}</summary><nav class="panel drawer" aria-label="${t.menu}"><ul>${explore(l)}</ul><ul class="stand">${standing(l)}</ul></nav></details>
<a class="logo" href="${b}/" aria-label="${esc(S.site_name)}">${logo}</a>
<nav class="top" aria-label="${t.sections}"><a href="${b}/"${at === b + '/' ? ' aria-current="page"' : ''}>${t.home}</a><a href="${b}/for-you/"${current === 'for-you' ? ' aria-current="page"' : ''}>${t.forYou}</a><a href="${b}/trending/"${current === 'trending' ? ' aria-current="page"' : ''}>${t.trending}</a>${feed.sections.slice(0, 3).map((s) => navLink(s, l, current)).join('')}${feed.sections.length > 3 ? `<span class="wide">${feed.sections.slice(3).map((s) => navLink(s, l, current)).join('')}</span><details class="pop more"><summary>${t.moreNav}${icon('down')}</summary><div>${feed.sections.slice(3).map((s) => navLink(s, l, current)).join('')}</div></details>` : ''}</nav>
<div class="tools"><details class="pop find"><summary aria-label="${t.search}" title="${t.search}">${icon('search', 'open')}${icon('close', 'shut')}</summary><div class="panel">${searchForm(l)}<p class="chips">${feed.sections.map((s) => navLink(s, l, current)).join('')}</p></div></details><a class="lang" href="${otherUrl}" lang="${o}" hreflang="${o}">${t.other}</a><details class="pop prefs"><summary aria-label="${t.set.title}" title="${t.set.title}">${icon('gear')}</summary>${prefs(l, otherUrl)}</details></div></div>
</header>
${subnav ? `<nav class="sub" aria-label="${t.sections}"><ul><li><a href="${b}/for-you/"${current === 'for-you' ? ' aria-current="page"' : ''}>${t.forYou}</a></li><li><a href="${b}/trending/"${current === 'trending' ? ' aria-current="page"' : ''}>${t.trending}</a></li>${feed.sections.map((s) => `<li>${navLink(s, l, current)}</li>`).join('')}</ul></nav>` : ''}
<main id="main">
${body}
</main>
<footer><div class="foot"><a class="logo" href="${b}/">${logo}</a><p>${esc(S['tagline_' + l])}</p><ul>${standing(l)}</ul><p class="small">${t.store}</p>${COUNTED ? `<p class="small"><a href="${b}/privacy/">${t.fy.counted}</a></p>` : ''}</div></footer>
</body>
</html>
`);
  if (!noindex) urls.push({ at, alt: pair === null ? null : otherUrl, l, o });
}

// ---------------------------------------------------------------- pieces
const pic = (id, l, { size = '100vw', eager, alt } = {}) => { const m = pics.get(id); if (!m) return ''; const small = Math.min(800, m.width), hs = Math.round((m.height * small) / m.width);
  return `<img src="/media/${id}/800.jpg" srcset="/media/${id}/800.jpg ${small}w${m.width > 800 ? `, /media/${id}/1600.jpg ${m.width}w` : ''}" sizes="${size}" width="${small}" height="${hs}" alt="${esc(alt || m['alt_' + l] || m.alt_hi || m.alt_en)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`; };
const credit = (id, l) => { const m = pics.get(id), u = safeUrl(m.source_url); if (m.rights === 'ai_generated') return T[l].drawn; return `${T[l].photo}: ${u ? `<a href="${esc(u)}" rel="nofollow noopener noreferrer">${esc(m.credit)}</a>` : esc(m.credit)}`; };
const flag = (a, l) => (a.is_sample ? `<span class="flag">${T[l].sample}</span> ` : a.breaking && Date.now() - a.at < 864e5 ? `<span class="flag">${T[l].breaking}</span> ` : '');
const mins = (a, l) => Math.max(1, Math.round(words(a['body_' + l]).split(/\s+/).length / 180));
// Every story carries the publisher's name from the Site tab, not the name of whoever typed it.
const writer = () => str(S.publisher_name).trim() || S.site_name;
const isNew = (a, l) => `<span class="new" data-at="${a.at.toISOString()}" hidden>${T[l].fresh}</span>`;
const meta = (a, l) => `<p class="meta"><span>${esc(writer())}</span> <span>${time(a.at, l)}</span> <span>${T[l].read(mins(a, l))}</span></p>`;
const label = (a, l) => `<p class="sec">${flag(a, l)}${esc(a.sec['name_' + l])}</p>`;
// The picture, or the section's colour and symbol when a story has none. The headline beside it is the real link.
const thumb = (a, l, size, eager) => (pics.has(a.hero) ? `<span class="ph">${pic(a.hero, l, { size, eager }).replace(/alt="[^"]*"/, 'alt=""')}</span>` : `<span class="ph none">${secIcon(a.section)}</span>`);
// A score such as 3-0 stays on one line.
const title = (a, l) => esc(a['title_' + l]).replace(/(?<![\w&#;-])\d{1,3}-\d{1,3}(?![\w-])/g, '<span class="nb">$&</span>');
const head = (a, l, h) => `<${h}><a href="${link(a, l)}">${title(a, l)}</a></${h}>`;
const card = (a, l, h = 'h3', data = '') => `<li class="fr t${a.sec.tone}" data-s="${esc(a.section)}"${data}>${thumb(a, l, '(min-width:48rem) 17rem, 9rem')}<div>${label(a, l)}${head(a, l, h)}<p class="sum">${esc(a['summary_' + l])}</p>${meta(a, l)}</div></li>`;
const mini = (a, l) => `<li class="mini t${a.sec.tone}">${thumb(a, l, '(min-width:48rem) 14rem, 9rem')}<div>${label(a, l)}${head(a, l, 'h3')}${meta(a, l)}</div></li>`;
const rank = (a, l) => `<li class="t${a.sec.tone}">${thumb(a, l, '5rem')}${head(a, l, 'h3')}${isNew(a, l)}</li>`;
const slide = (a, l, i) => `<li class="slide t${a.sec.tone}">${thumb(a, l, '(min-width:68rem) 37rem, 94vw', i === 0)}<div><p class="sec">${flag(a, l)}${esc(a.sec['name_' + l])}</p>${head(a, l, 'h2')}${meta(a, l)}</div></li>`;
// Trending is the editor's list. When nobody has picked one, it is worked out: recent stories whose subjects and tags many other recent stories share, newest first among equals, no more than two on one subject in a row of ten.
const HOT = {}, hot = (l) => (HOT[l] ??= (() => {
  const mine = stories.filter((a) => has(a, l)), last = mine[0]?.at ?? 0, recent = mine.filter((a) => last - a.at < 3 * 864e5), pool = recent.length < 20 ? mine.slice(0, 20) : recent;
  const marks = new Map(pool.map((a) => [a, new Set([...topicsOf(a).map((x) => 't:' + x), ...tagsOf(a)])])), many = new Map();
  for (const s of marks.values()) for (const k of s) many.set(k, (many.get(k) || 0) + 1);
  const score = (a) => (Math.min(8, Math.max(0, ...[...marks.get(a)].map((k) => many.get(k) - 1))) + 1 + (fresh24(a) ? 4 : 0)) * 2 ** (-(last - a.at) / 864e5), sorted = pool.map((a) => [a, score(a)]).sort((p, q) => q[1] - p[1] || q[0].at - p[0].at).map((r) => r[0]), out = [];
  while (sorted.length && out.length < 20) { const near10 = out.slice(-9), i = sorted.findIndex((a) => { const t = topicsOf(a)[0]; return !t || near10.filter((x) => topicsOf(x).includes(t)).length < 2; }); out.push(...sorted.splice(Math.max(0, i), 1)); }
  return out;
})());
const trending = (l) => { const picked = TREND.filter((a) => has(a, l)); return { list: picked.length ? picked : hot(l), about: picked.length ? T[l].trendSub : T[l].trendAuto, byHand: picked.length > 0 }; };
// seen: what the same page already shows in large; only a list picked by hand may repeat it.
const trendBox = (seen, l) => { const t = T[l], r = trending(l), rest = r.byHand ? r.list : r.list.filter((a) => !seen.includes(a)), list = rest.slice(0, 5);
  return list.length ? `<section class="box trend"><h2><a href="${base(l)}/trending/">${icon('bolt')}${t.trending}</a></h2><ol>${list.map((a) => rank(a, l)).join('')}</ol><p class="go"><a href="${base(l)}/trending/">${t.allTrend}${icon('right')}</a></p></section>` : ''; };
const wxBox = (l) => { const t = T[l], first = WX && CITIES.find((c) => WX.c[c.id]); if (!first) return '';
  return `<section class="box wx" id="wx" data-src="/weather.json" data-kinds="${KINDS.join(' ')}" data-words="${esc(KINDS.map((k) => t.wx[k]).join('|'))}" data-low="${t.low}" data-high="${t.high}" hidden><p class="city">${icon('pin')}<select aria-label="${t.city}">${CITIES.filter((c) => WX.c[c.id]).map((c) => `<option value="${c.id}">${esc(c[l])}</option>`).join('')}</select></p><p class="now">${KINDS.map((k) => icon('w-' + k, 'k-' + k)).join('')}<b></b><span class="word"></span></p><p class="range"></p><p class="by">${SAMPLES ? `<b>${t.sample}.</b> ` : ""}${t.wxBy}: <a href="https://www.met.no/en" rel="noopener noreferrer">MET Norway</a>, <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer">CC BY 4.0</a></p></section>`; };
const feedHead = (title, hide) => (hide ? `<h2 class="hide">${title}</h2>` : `<div class="fhead"><h2>${title}</h2></div>`);
const older = (href, l) => (href ? `<p class="older"><a href="${href}">${T[l].more2}</a></p>` : '');
const near = (a, mine, n) => mine.filter((x) => x !== a).map((x, i) => ({ x, n: (x.section === a.section ? 2 : 0) + (x.tags || []).filter((g) => (a.tags || []).includes(g)).length * 3 - i / 1e4 })).sort((p, q) => q.n - p.n).slice(0, n).map((r) => r.x);

// Links to the parts of a longer story.
const toc = (body, l) => { const hs = heads(body); return hs.length < 3 ? '' : `<nav class="toc" aria-label="${T[l].inside}"><b>${T[l].inside}</b><ol>${hs.map((x) => `<li><a href="#${x.id}">${esc(x.text)}</a></li>`).join('')}</ol></nav>`; };

// ---------------------------------------------------------------- pages in both languages
for (const l of ['hi', 'en']) {
  const t = T[l], mine = stories.filter((a) => has(a, l)), b = base(l), topics = topicsIn(l), topicOf = (a) => topics.filter((x) => x.list.includes(a)), topicLinks = (ts) => ts.map((x) => `<a href="${b}/topic/${x.slug}/">${esc(x.name)}</a>`).join(''), crumbs = (...c) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [[t.home, b + '/'], ...c].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + u })) }), withPic = (a) => pics.has(a.hero);
  // Front page. The editor's choice comes first; breaking and newest stories fill whatever is left empty.
  const picked = TOP.filter((a) => has(a, l)), auto = [...mine.filter((a) => fresh24(a) && withPic(a)), ...mine.filter(withPic), ...mine];
  const tops = [...new Set(picked.length ? picked : auto)].slice(0, picked.length ? 8 : mine.length < 10 ? 2 : 5), side = mine.filter((a) => !tops.includes(a) && withPic(a)).slice(0, 3), minis = side.length === 3 ? side : [], stream = mine.filter((a) => !tops.includes(a) && !minis.includes(a)).slice(0, PER);
  const spotSec = secOf.get('viral') || [...secOf.values()].at(-1), spot = spotSec ? mine.filter((a) => a.section === spotSec.slug).slice(0, 2) : [];
  page({ l, at: b + '/', title: '', desc: S['tagline_' + l], cls: 'home', subnav: false, ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: S.site_name, url: SITE + b + '/', inLanguage: l },
    body: `<h1 class="hide">${esc(S.site_name)}</h1><div class="cols">${tops.length ? `<section class="tops" aria-label="${t.tops}"><div class="show" data-of="${l === 'hi' ? 'में से' : 'of'}"><ul class="slides" tabindex="0">${tops.map((a, i) => slide(a, l, i)).join('')}</ul><p class="count" hidden></p><div class="ctl" hidden><button class="auto" data-on="${t.pause}" data-off="${t.play}" aria-label="${t.pause}">${icon('pause', 'a')}${icon('play', 'b')}</button><button class="prev" aria-label="${t.prevS}">${icon('left')}</button><button class="next" aria-label="${t.nextS}">${icon('right')}</button></div></div>${minis.length ? `<ul class="minis">${minis.map((a) => mini(a, l)).join('')}</ul>` : ''}</section>` : `<p class="tops empty">${t.none}</p>`}
<div class="left">${trendBox([...tops, ...minis], l)}</div>
<div class="right">${wxBox(l)}${spot.length === 2 ? `<section class="box spot"><h2><a href="${b}/${spotSec.slug}/">${esc(spotSec['name_' + l])}${icon('right', 'end')}</a></h2><ul>${spot.map((a) => `<li class="t${a.sec.tone}">${thumb(a, l, '9rem')}${head(a, l, 'h3')}</li>`).join('')}</ul></section>` : ''}${topics.length ? `<nav class="box subj" aria-label="${t.subjects}"><h2>${t.subjects}</h2><p class="tags">${topicLinks(topics)}</p></nav>` : ''}</div>
${stream.length ? `<section class="stream">${feedHead(t.latest)}<ul class="feed" id="feed">${stream.map((a) => card(a, l)).join('')}</ul>${older(mine.length > PER ? `${b}/latest/page/2/` : '', l)}</section>` : ''}</div>` });
  // Numbered lists of stories: every section, and /latest/ with all of them. The next page is a plain link; the script loads it in place.
  const listing = (list, name, root, desc, current, { alt, about, ld } = {}) => { const pages = Math.max(1, Math.ceil(list.length / PER));
    for (let i = 0; i < pages; i++) { const part = list.slice(i * PER, (i + 1) * PER), big = i === 0 && part.find(withPic), five = big ? part.filter((a) => a !== big && withPic(a)).slice(0, 5) : [], show5 = five.length >= 3 ? five : [], rest = part.filter((a) => a !== big && !show5.includes(a));
      page({ l, at: i ? `${root}page/${i + 1}/` : root, alt: i ? null : alt, title: i ? `${name} (${i + 1})` : name, desc, current, noindex: !list.length, ld: i ? undefined : ld,
        body: `<div class="cols two"><div class="mid"><h1 class="title">${esc(name)}</h1>${about ? `<p class="about">${esc(about)}</p>` : ''}${big ? `<section class="box hero1"><div class="big t${big.sec.tone}">${thumb(big, l, '(min-width:68rem) 36rem, 94vw', true)}<div>${label(big, l)}${head(big, l, 'h2')}<p class="sum">${esc(big['summary_' + l])}</p>${meta(big, l)}</div></div>${show5.length ? `<ul class="minis">${show5.map((a) => mini(a, l)).join('')}</ul>` : ''}</section>` : ''}${rest.length ? `<section class="stream">${feedHead(t.latest, current === 'latest')}<ul class="feed sums" id="feed">${rest.map((a) => card(a, l)).join('')}</ul></section>` : big ? '' : `<p class="empty">${t.none}</p>`}${older(i < pages - 1 ? `${root}page/${i + 2}/` : '', l)}</div><div class="right">${trendBox(big ? [big, ...show5] : [], l)}${wxBox(l)}</div></div>` }); } };
  listing(mine, t.latest, `${b}/latest/`, l === 'hi' ? 'सभी विभागों की ताज़ा ख़बरें, आसान भाषा में।' : 'The latest news from every section, in simple words.', 'latest');
  for (const s of feed.sections) listing(mine.filter((a) => a.section === s.slug), s['name_' + l], `${b}/${s.slug}/`, l === 'hi' ? `${s.name_hi} की ताज़ा ख़बरें, आसान भाषा में।` : `The latest ${s.name_en} news in simple words.`, s.slug);
  { const twin = new Set(topicsIn(l === 'hi' ? 'en' : 'hi').map((x) => x.slug));
    for (const x of topics) { const root = `${b}/topic/${x.slug}/`, name = l === 'hi' ? `${x.name}: ताज़ा ख़बरें` : `${x.name}: latest news`;
      listing(x.list, name, root, x.about, '', { alt: twin.has(x.slug) ? undefined : null, about: x.about, ld: crumbs([x.name, root]) }); } }
  // For you: the newest stories of the last two weeks (at least 30, at most 96). The reader's own browser puts them in order.
  { const recent = mine.filter((a) => Date.now() - a.at < 14 * 864e5), pool = (recent.length < 30 ? mine.slice(0, 30) : recent).slice(0, 96), picks = TREND.filter((a) => has(a, l)), f = t.fy;
    page({ l, at: b + '/for-you/', title: t.forYou, desc: f.mine, current: 'for-you', noindex: true, body: `<div class="cols two" id="fy"><div class="mid"><h1 class="title">${t.forYou}</h1><p class="about" id="fy-mine" hidden>${f.mine}</p><p class="about" id="fy-new">${f.fresh}</p>
<section class="stream">${feedHead(f.list, true)}<ul class="feed sums" id="feed">${pool.map((a) => card(a, l, 'h3', `${known(a)} data-at="${a.at.getTime()}" data-e="${picks.indexOf(a) + 1}"`)).join('')}</ul><p class="empty" id="fy-done" hidden>${f.done}</p>${pool.length ? '' : `<p class="empty">${t.none}</p>`}</section></div><div class="right">${trendBox([], l)}${wxBox(l)}</div></div>` }); }
  { const { list: show, about } = trending(l), name = t.trending, secs = feed.sections.filter((s) => show.some((a) => a.section === s.slug));
    page({ l, at: b + '/trending/', title: name, desc: about, current: 'trending', noindex: !show.length,
      body: `<div class="cols one"><div class="band"><h1>${name}</h1><p>${about}</p></div>${show.length ? `<div class="side box"><div class="filter" role="group" aria-label="${t.sections}"><button data-f="" aria-pressed="true">${t.all}</button>${secs.map((s) => `<button class="t${secOf.get(s.slug).tone}" data-f="${s.slug}" aria-pressed="false">${secIcon(s.slug)}${esc(s['name_' + l])}</button>`).join('')}</div></div><ol class="box ranks">${show.map((a, i) => { const r = near(a, mine, 3); return `<li class="t${a.sec.tone}" data-s="${esc(a.section)}"><b class="n">${i + 1}</b><div><p class="sec">${flag(a, l)}${secIcon(a.section)}${esc(a.sec['name_' + l])}${isNew(a, l)}</p>${head(a, l, 'h2')}<p class="sum">${esc(a['summary_' + l])}</p>${r.length ? `<details class="rel"><summary>${icon('doc')}${t.related}${icon('down')}</summary><ul>${r.map((x) => `<li><a href="${link(x, l)}">${esc(x['title_' + l])}</a></li>`).join('')}</ul></details>` : ''}</div>${thumb(a, l, '(min-width:48rem) 17rem, 8rem', i === 0)}</li>`; }).join('')}</ol>` : `<p class="empty">${t.none}</p>`}</div>` }); }
  for (const [i, a] of mine.entries()) {
    const url = SITE + link(a, l), changed = a.up - a.at > 6e5, more = near(a, mine, 6), strip = [...new Set([...tops, ...mine])].filter((x) => x !== a).slice(0, 8), fix = str(a['correction_' + l]);
    const src = (Array.isArray(a.sources) ? a.sources : []).map((s) => ({ u: safeUrl(s.url), t: str(s.title) })).filter((s) => s.u);
    page({ l, at: link(a, l), alt: has(a, l === 'hi' ? 'en' : 'hi') ? undefined : null, title: a['title_' + l], desc: a['summary_' + l], type: 'article', image: pics.has(a.hero) ? `/media/${a.hero}/1600.jpg` : null, current: a.section, cls: 'story', noindex: a.is_sample,
      ld: [crumbs(...(a.sec.slug ? [[a.sec['name_' + l], `${b}/${a.sec.slug}/`]] : []), [a['title_' + l], link(a, l)]), { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a['title_' + l], description: a['summary_' + l], datePublished: a.at.toISOString(), dateModified: a.up.toISOString(), inLanguage: l, mainEntityOfPage: url, articleSection: a.sec['name_' + l], image: pics.has(a.hero) ? [`${SITE}/media/${a.hero}/1600.jpg`] : undefined, author: { '@type': 'Organization', name: writer(), url: SITE + '/about/' }, publisher: { '@type': 'Organization', name: S.site_name, url: SITE + '/', logo: { '@type': 'ImageObject', url: SITE + '/static/icon-512.png', width: 512, height: 512 } } }],
      body: `<div class="sheet">${strip.length ? `<nav class="strip" aria-label="${t.tops}"><b>${t.strip}</b><ul>${strip.map((x) => `<li><a href="${link(x, l)}">${esc(x['title_' + l])}</a></li>`).join('')}</ul></nav>` : ''}<a class="shut" href="${b}/" aria-label="${t.close}">${icon('close')}</a>
<div class="read"><article${known(a)} data-s="${esc(a.section || '')}" data-words="${words(a['body_' + l]).split(/\s+/).length}">
<header class="t${a.sec.tone}"><p class="sec">${flag(a, l)}<a href="${a.sec.slug ? `${b}/${a.sec.slug}/` : b + '/'}">${esc(a.sec['name_' + l])}</a></p><h1>${title(a, l)}</h1><p class="sum">${esc(a['summary_' + l])}</p>
<div class="who"><img src="${mark('icon.svg')}" width="44" height="44" alt=""><p><b>${esc(writer())}</b><br>${time(a.at, l)}${changed ? `, ${t.updated} ${time(a.up, l)}` : ''}, <span>${t.read(mins(a, l))}</span></p><p class="act"><button class="share" data-title="${esc(a['title_' + l])}" data-url="${url}" data-done="${t.copied}" hidden>${icon('share')}<span>${t.shareIt}</span></button><a href="https://wa.me/?text=${encodeURIComponent(a['title_' + l] + ' ' + url)}" rel="noopener noreferrer">${t.share}</a></p></div></header>
${pics.has(a.hero) ? `<figure class="hero"><a href="/media/${a.hero}/1600.jpg" aria-label="${t.bigger}">${pic(a.hero, l, { size: '(min-width:68rem) 47rem, 100vw', eager: true })}</a><figcaption>${pics.get(a.hero).rights !== 'ai_generated' && pics.get(a.hero)['alt_' + l] ? esc(pics.get(a.hero)['alt_' + l].replace(/[.।]+$/, '')) + (l === 'hi' ? '। ' : '. ') : ''}${credit(a.hero, l)}</figcaption></figure>` : ''}
${fix ? `<p class="fix"><strong>${t.fix}:</strong> ${esc(fix)}</p>` : ''}
<div class="text">
${toHtml(autoLink(a, l, mine.slice(Math.max(0, i - 150), i + 150)), (id, alt) => (pics.has(id) ? `<figure>${pic(id, l, { size: '(min-width:68rem) 47rem, 100vw', alt })}<figcaption>${credit(id, l)}</figcaption></figure>` : ''), toc(a['body_' + l], l))}
</div>
${a.ai ? `<p class="ai">${t.ai} <a href="${b}/contact/">${t.aiTell}</a>${l === 'hi' ? '।' : '.'}</p>` : ''}
${src.length ? `<section class="src"><h2>${t.sources}</h2><ul>${src.map((s) => `<li><a href="${esc(s.u)}" rel="nofollow noopener noreferrer">${esc(s.t || new URL(s.u).hostname)}</a> <span>${esc(new URL(s.u).hostname.replace(/^www\./, ''))}</span></li>`).join('')}</ul></section>` : ''}
${topicOf(a).length ? `<p class="tags subj"><b>${t.moreOn}:</b> ${topicLinks(topicOf(a))}</p>` : ''}
${CONFIG.favorites ? `<p class="fav"><a href="https://www.google.com/preferences/favorites?q=${new URL(SITE).hostname}" rel="noopener noreferrer">${icon('star')}${t.fav}</a></p>` : ''}
${a.tags?.length ? `<p class="tags">${a.tags.map((x) => `<a href="${b}/search/?q=${encodeURIComponent(x)}" rel="nofollow">${esc(x)}</a>`).join('')}</p>` : ''}
</article><div class="right">${trendBox([a], l)}</div></div>
${more.length ? `<section class="stream after">${feedHead(t.more)}<ul class="feed" id="feed">${more.map((x) => card(x, l)).join('')}</ul></section>` : ''}</div>` });
  }
  page({ l, at: b + '/search/', title: t.search, desc: t.search, noindex: true, script: true, body: `<div class="prose"><h1>${t.search}</h1>${searchForm(l, true)}<p id="none" hidden>${t.nothing}</p><ul class="found" id="found" data-index="${b}/search.json"></ul></div>` });
  put(`${b}/search.json`.slice(1), JSON.stringify(mine.slice(0, 3000).map((a) => [link(a, l), a['title_' + l], a['summary_' + l], a.sec['name_' + l], clock(a.at, l), (a.tags || []).join(' '), a.sec.tone])));

  // Standing pages. They say only what is true of this site.
  const paras = (s) => str(s).split(/\n\s*\n/).filter((x) => x.trim()).map((x) => `<p>${esc(x.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const mail = (m) => (m ? `<a href="mailto:${esc(m)}">${esc(m)}</a>` : `<em>${l === 'hi' ? 'जल्द जोड़ा जाएगा' : 'to be added'}</em>`), or = (v) => (v ? esc(v).replace(/\n/g, '<br>') : `<em>${l === 'hi' ? 'जल्द जोड़ा जाएगा' : 'to be added'}</em>`);
  const flat = (at, title, desc, body) => page({ l, at: b + at, title, desc, body: `<div class="prose"><h1>${title}</h1>${body}</div>` });
  flat('/about/', t.about, l === 'hi' ? `${S.site_name} के बारे में` : `About ${S.site_name}`, (paras(S['about_' + l]) || (l === 'hi' ? '<p>हम भारत, कारोबार, टेक्नोलॉजी, खेल, मनोरंजन और इंटरनेट पर चर्चित ख़बरें आसान हिन्दी और अंग्रेज़ी में देते हैं।</p>' : '<p>We cover India, business, technology, sports, entertainment and what is trending online, in simple Hindi and English.</p>')) +
    (l === 'hi' ? `<h2>हम ख़बर कैसे लिखते हैं</h2><ul><li>हर ख़बर के नीचे उसके स्रोत दिए जाते हैं।</li><li>हमारी कई ख़बरें और तस्वीरें AI की मदद से बनती हैं। ऐसी हर ख़बर और तस्वीर पर यह साफ़ लिखा होता है।</li><li>वायरल दावे को बिना जाँच सच नहीं लिखते।</li><li>ग़लती हो तो सुधारते हैं और ख़बर में साफ़ बताते हैं।</li></ul><h2>प्रकाशक</h2><p>${or(S.publisher_name)}</p>` : `<h2>How we write</h2><ul><li>Every story lists its sources at the end.</li><li>Many of our stories and pictures are made with the help of AI. Each of them says so.</li><li>We do not present a viral claim as true without checking it.</li><li>When we get something wrong, we fix it and say so on the story.</li></ul><h2>Publisher</h2><p>${or(S.publisher_name)}</p>`));
  flat('/contact/', t.contact, t.contact, l === 'hi' ? `<h2>संपर्क</h2><p>ईमेल: ${mail(S.contact_email)}</p><p>पता: ${or(S.postal_address)}</p><h2>शिकायत अधिकारी</h2><p>${or(S.grievance_officer)}<br>${mail(S.grievance_email)}</p><p>किसी ख़बर से शिकायत है तो ख़बर का लिंक, आपत्ति और अपना नाम लिखकर भेजें। हम 24 घंटे में रसीद देंगे और 15 दिन में फ़ैसला बताएँगे।</p>` : `<h2>Contact</h2><p>Email: ${mail(S.contact_email)}</p><p>Address: ${or(S.postal_address)}</p><h2>Grievance officer</h2><p>${or(S.grievance_officer)}<br>${mail(S.grievance_email)}</p><p>To complain about a story, send its link, what is wrong and your name. We acknowledge within 24 hours and decide within 15 days.</p>`);
  // Only months the owner has typed in are shown: a month is never filled in with zeros by the builder.
  { const monthName = (m) => new Intl.DateTimeFormat(LOC[l], { month: 'long', year: 'numeric', timeZone: 'UTC', numberingSystem: 'latn' }).format(new Date(m + '-01T00:00:00Z')), head = l === 'hi' ? ['महीना', 'मिली शिकायतें', 'निपटाई गईं', 'की गई कार्रवाई'] : ['Month', 'Complaints received', 'Decided', 'Action taken'];
    flat('/complaints-report/', t.report, t.report, `<p>${l === 'hi' ? 'IT नियम, 2021 के तहत हर महीने मिली शिकायतें और उन पर की गई कार्रवाई।' : 'Complaints received each month and what was done about them, under the IT Rules, 2021.'} <a href="${base(l)}/contact/">${t.contact}</a></p>` +
      (REPORT.length ? `<div class="table" tabindex="0"><table><thead><tr>${head.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${REPORT.map((r) => `<tr><th scope="row">${monthName(r.month)}</th><td>${r.received}</td><td>${r.decided}</td><td>${r.action ? esc(r.action) : '—'}</td></tr>`).join('')}</tbody></table></div>` : `<p>${l === 'hi' ? 'अभी कोई मासिक रिपोर्ट प्रकाशित नहीं हुई है।' : 'No monthly report has been published yet.'}</p>`)); }
  const fixed = mine.filter((a) => str(a['correction_' + l]));
  flat('/corrections/', t.corrections, t.corrections, `<p>${l === 'hi' ? 'जिन ख़बरों में हमने ग़लती सुधारी है, वे यहाँ हैं।' : 'Stories where we corrected a mistake.'}</p>` + (fixed.length ? `<ul class="plain">${fixed.map((a) => `<li><a href="${link(a, l)}">${esc(a['title_' + l])}</a><br>${esc(a['correction_' + l])}</li>`).join('')}</ul>` : `<p>${l === 'hi' ? 'अभी कोई सुधार नहीं है।' : 'No corrections so far.'}</p>`));
  // It says what the site really does: change it in the same commit as anything that keeps or sends more.
  { const officer = str(S.grievance_officer).trim(), m = str(S.grievance_email).trim() || str(S.contact_email).trim(), who = `${officer ? esc(officer) + ', ' : ''}${mail(m)}`;
    const go = `<p class="more-set"><a href="#settings">${t.set.title}</a></p>`;
    const counting = COUNTED ? (l === 'hi' ? `<h2>विज़िट की गिनती</h2><p>हम गिनते हैं कि साइट पर कितनी विज़िट हुईं, कितने पाठक लौटकर आए और कितनी ख़बरें खोली और पढ़ी गईं। हर गिनती बिना नाम और बिना किसी पहचान के भेजी जाती है, और सिर्फ़ दिन भर का जोड़ रखा जाता है। लौटकर आने वाली विज़िट पहचानने के लिए आपका ब्राउज़र पिछली विज़िट का समय अपने पास रखता है; वह समय भेजा नहीं जाता।</p><p>अगर आपका ब्राउज़र Do Not Track या Global Privacy Control भेजता है, तो आपको गिना नहीं जाता। आप सेटिंग में भी गिनती बंद कर सकते हैं।</p>` : `<h2>Counting visits</h2><p>We count how many visits the site gets, how many are someone coming back, and how many stories are opened and read. Each count is sent with no name and no ID, and only daily totals are kept. To tell a returning visit, your browser keeps the time of your last one; that time is not sent.</p><p>If your browser sends Do Not Track or Global Privacy Control, you are not counted. You can also stop it in Settings.</p>`) : '';
    flat('/privacy/', t.privacy, t.privacy, (l === 'hi' ? '<p>यह साइट कुकी नहीं लगाती, विज्ञापन नहीं दिखाती और कोई खाता नहीं माँगती।</p>' : '<p>This site sets no cookies, shows no ads and asks for no account.</p>') + counting +
      (l === 'hi' ? `<h2>आपके लिए</h2><p>यह पहली विज़िट से चालू रहता है। आपके अपने फ़ोन या कंप्यूटर में रहता है: आप कौन-सी ख़बरें खोलते हैं, कितनी पढ़ते हैं, किन्हें शेयर करते हैं, कौन-से विषय चुनते हैं, उनसे बना रुचि का हिसाब, और तारीख़। इसका इस्तेमाल सिर्फ़ “आपके लिए” पेज की ख़बरों का क्रम तय करने में होता है, और यह हमें या किसी और को नहीं भेजा जाता।</p><p>लगभग 10 में से 1 पाठक को इसकी जगह नई ख़बरें पहले दिखती हैं, ताकि हम जाँच सकें कि इससे फ़ायदा है। आप इसे कभी भी सेटिंग में बंद कर सकते हैं; यह जानकारी तुरंत मिट जाती है। अगर आपका ब्राउज़र Do Not Track या Global Privacy Control भेजता है, तो यह बंद से शुरू होता है। 90 दिन इस्तेमाल न होने पर यह जानकारी अगली विज़िट पर मिट जाती है। यह सुविधा 18 साल या ज़्यादा उम्र के पाठकों के लिए है; आपकी उम्र कम है तो इसे सेटिंग में बंद करें।</p><p>थीम, शहर और कार्ड का आकार, जो आप चुनते हैं, आपके ही फ़ोन या कंप्यूटर में रहते हैं। “आपके लिए” बंद करने पर चुने हुए विषय भी मिट जाते हैं।</p>${go}<h2>और कौन आपका पता देखता है</h2><p>साइट GitHub Pages पर चलती है और गिनती Cloudflare पर। किसी भी वेबसाइट होस्ट की तरह उन्हें पेज पहुँचाने के लिए आपका IP पता मिलता है और वे सुरक्षा के लिए उसे दर्ज कर सकते हैं। हम पाठकों का IP पता नहीं रखते। खोज आपके अपने फ़ोन में होती है और आपके शब्द हमें नहीं मिलते। मौसम के आँकड़े हम ख़ुद लाकर साइट पर रखते हैं।</p><h2>आपके अधिकार और शिकायत</h2><p>हमारे पास आपकी क्या जानकारी है यह जानने, उसे सुधारवाने या मिटवाने, या शिकायत करने के लिए लिखें: ${who}। हमें ईमेल भेजने पर हम आपका पता सिर्फ़ जवाब देने और शिकायत का रिकॉर्ड रखने के लिए रखते हैं। हमारे जवाब से संतुष्ट न हों तो आप Data Protection Board of India में शिकायत कर सकते हैं।</p>` : `<h2>For you</h2><p>It is on from your first visit. It keeps on your own phone or computer: which stories you open, how far you read them, which you share, the topics you choose, an interest score worked out from these, and the date. It is used only to order the stories on the For you page, and is not sent to us or to anyone else.</p><p>About 1 in 10 readers see the newest first instead, so that we can check that it helps. You can turn it off in Settings at any time, and what it kept is deleted at once. If your browser sends Do Not Track or Global Privacy Control, it starts switched off. After 90 days without use what it kept is deleted on your next visit. It is meant for readers aged 18 or over; if you are younger, turn it off in Settings.</p><p>The theme, city and card size you choose stay on your own phone or computer. Turning For you off also deletes your chosen topics.</p>${go}<h2>Who else sees your address</h2><p>The site is on GitHub Pages and the counting runs on Cloudflare. Like any website host, they receive your IP address to deliver a page, and may log it for security. We do not keep readers’ IP addresses. Search runs on your own phone, and we never receive the words you type. We fetch the weather ourselves and keep it on this site.</p><h2>Your rights and complaints</h2><p>To ask what we hold about you, to have it corrected or erased, or to complain, write to ${who}. If you email us, we keep your address only to reply and to keep a record of complaints. If you are not satisfied with our answer, you can complain to the Data Protection Board of India.</p>`)); }

  // What a phone uses when a reader adds the site to the home screen.
  put(`${b}/site.webmanifest`.slice(1), JSON.stringify({ name: S.site_name, short_name: S.site_name, description: S['tagline_' + l], lang: l, start_url: b + '/', scope: '/', display: 'minimal-ui', background_color: '#f5f5f7', theme_color: '#f5f5f7', icons: [{ src: mark('icon-192.png'), sizes: '192x192', type: 'image/png' }, { src: mark('icon-512.png'), sizes: '512x512', type: 'image/png' }, { src: mark('icon-maskable.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }));
  const rss = mine.slice(0, 30).map((a) => `<item><title>${esc(a['title_' + l])}</title><link>${SITE}${link(a, l)}</link><guid isPermaLink="true">${SITE}${link(a, l)}</guid><pubDate>${a.at.toUTCString()}</pubDate><category>${esc(a.sec['name_' + l])}</category><description>${esc(a['summary_' + l])}</description></item>`).join('\n');
  put(`${b}/feed.xml`.slice(1), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(S.site_name)}</title><link>${SITE}${b}/</link><atom:link href="${SITE}${b}/feed.xml" rel="self" type="application/rss+xml"/><description>${esc(S['tagline_' + l])}</description><language>${l}-IN</language>\n${rss}\n</channel></rss>\n`);
}
page({ l: 'hi', at: '/404.html', alt: null, title: T.hi.lost, desc: T.hi.lost, noindex: true, body: `<div class="prose"><h1>${T.hi.lost}</h1><p>${T.hi.lostText}</p>${searchForm('hi')}<p class="more-set"><a href="/">${T.hi.home}</a> <a href="/latest/">${T.hi.latest}</a></p><h2 lang="en">${T.en.lost}</h2><p lang="en">${T.en.lostText}</p><div lang="en">${searchForm('en')}</div><p class="more-set" lang="en"><a href="/en/">${T.en.home}</a> <a href="/en/latest/">${T.en.latest}</a></p></div>` });

const mod = new Map(stories.flatMap((a) => ['hi', 'en'].map((l) => [link(a, l), a.up])));
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map((u) => `<url><loc>${SITE}${u.at}</loc>${mod.has(u.at) ? `<lastmod>${mod.get(u.at).toISOString()}</lastmod>` : ''}${u.alt ? `<xhtml:link rel="alternate" hreflang="${u.l}" href="${SITE}${u.at}"/><xhtml:link rel="alternate" hreflang="${u.o}" href="${SITE}${u.alt}"/>` : ''}</url>`).join('\n')}\n</urlset>\n`);
const fresh = stories.filter((a) => !a.is_sample && Date.now() - a.at < 2 * 864e5).flatMap((a) => ['hi', 'en'].filter((l) => has(a, l)).map((l) => `<url><loc>${SITE}${link(a, l)}</loc><news:news><news:publication><news:name>${esc(S.site_name)}</news:name><news:language>${l}</news:language></news:publication><news:publication_date>${a.at.toISOString()}</news:publication_date><news:title>${esc(a['title_' + l])}</news:title></news:news></url>`));
put('news-sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${fresh.slice(0, 1000).join('\n')}\n</urlset>\n`);
put('robots.txt', SAMPLES ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/news-sitemap.xml\n`);
put('version.json', JSON.stringify({ version: str(feed.version), built: new Date().toISOString(), code: process.env.GITHUB_SHA || 'local' })); put('CNAME', 'news.thekisanstore.in\n'); put('.nojekyll', '');
put('.well-known/security.txt', `Contact: ${/^[^\s<>"]+@[^\s<>"]+$/.test(S.contact_email) ? 'mailto:' + S.contact_email : `https://github.com/${REPO}/security/advisories/new`}\nExpires: ${new Date(Date.now() + 180 * 864e5).toISOString()}\nPreferred-Languages: hi, en\n`);
// Until the first story is live, both front pages keep saying "Coming soon".
if (!stories.length) for (const p of ['index.html', 'en/index.html']) put(p, fs.readFileSync(path.join(import.meta.dirname, '../index.html')));
console.log(`Built ${stories.length} stories, ${pics.size} pictures, ${urls.length} listed pages into ${OUT}`);
