// The SEO tab's side of the backend. It reads our own public pages and, once the owner has added a key,
// our own numbers in Google Search Console. The one thing it ever does at Google is connect(): the key proves that this site is ours.
const SITE = 'https://news.thekisanstore.in', PROPERTY = SITE + '/';
const TOKEN = 'https://oauth2.googleapis.com/token', AUTH = 'https://www.googleapis.com/auth/', LOOK = 'webmasters.readonly';
export class SeoError extends Error { constructor(message, code) { super(message); this.code = code; } }

const get = async (path, max) => {
  try { const r = await fetch(SITE + path, { redirect: 'manual', headers: { 'user-agent': 'TKS-News-panel' }, signal: AbortSignal.timeout(8000) }); return { status: r.status, text: r.ok ? (await r.text()).slice(0, max) : '' }; }
  catch { return { status: 0, text: '' }; }
};
const slugs = (xml) => [...new Set([...xml.matchAll(/<loc>https:\/\/news\.thekisanstore\.in\/(?:en\/)?news\/([a-z0-9-]+)\/<\/loc>/g)].map((m) => m[1]))];

// Can Google find the site and its stories?
export async function live() {
  const [robots, map, news] = await Promise.all([get('/robots.txt', 5000), get('/sitemap.xml', 8_000_000), get('/news-sitemap.xml', 2_000_000)]);
  return { reached: [robots, map, news].some((r) => r.status), robots: robots.status === 200 && !/^disallow:\s*\/\s*$/im.test(robots.text), sitemap: map.status === 200, listed: slugs(map.text), news: news.status === 200, fresh: slugs(news.text) };
}

// What Google sees when it opens one story, in both languages.
export async function page(slug) {
  const one = async (l) => {
    const at = `${l === 'en' ? '/en' : ''}/news/${slug}/`, { status, text } = await get(at, 600_000), head = text.slice(0, text.indexOf('</head>') + 1);
    return { l, status, address: head.includes(`<link rel="canonical" href="${SITE}${at}">`), hidden: /<meta name="robots" content="[^"]*noindex/.test(head), pair: /hreflang="hi"/.test(head) && /hreflang="en"/.test(head), label: /"@type":"NewsArticle"/.test(head) };
  };
  return Promise.all(['hi', 'en'].map(one));
}

// ---------------------------------------------------------------- Google Search Console
const b64u = (b) => btoa(typeof b === 'string' ? unescape(encodeURIComponent(b)) : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
let passes = { key: null };

export const connected = (env) => !!env.GOOGLE_KEY;
async function token(env, scope) {
  if (passes.key !== env.GOOGLE_KEY) passes = { key: env.GOOGLE_KEY };
  if (passes[scope]?.until > Date.now()) return passes[scope].token;
  let k, key;
  try {
    k = JSON.parse(env.GOOGLE_KEY); if (k.type !== 'service_account' || !k.client_email) throw 0;
    key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(k.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch { throw new SeoError('The Google key in Cloudflare is not complete. Paste the whole file again'); }
  const now = Math.floor(Date.now() / 1000), d = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify({ iss: k.client_email, scope: AUTH + scope, aud: TOKEN, iat: now - 30, exp: now + 3000 }))}`;
  const sig = b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(d)));
  let r, t; try { r = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${d}.${sig}` }), signal: AbortSignal.timeout(8000) }); t = await r.json(); } catch { throw new SeoError('Google did not answer. Try again in a minute'); }
  if (!r.ok || !t.access_token) throw new SeoError('Google refused the key. It may have been deleted. Make a new one and paste it in Cloudflare');
  passes[scope] = { token: t.access_token, until: Date.now() + (Math.min(Number(t.expires_in) || 0, 3600) - 300) * 1000 };
  return t.access_token;
}
async function ask(env, url, body, { scope = LOOK, method = 'POST' } = {}) {
  const t = await token(env, scope); let r, d;
  try { r = await fetch(url, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) }); const x = await r.text(); d = x ? JSON.parse(x) : {}; } catch { throw new SeoError('Google did not answer. Try again in a minute'); }
  if (r.ok) return d;
  console.error('search console', r.status, String(d?.error?.message || '').slice(0, 200));
  if (r.status === 403 && /has not been used|disabled/i.test(d?.error?.message || '')) throw new SeoError(`Switch on the ${/verification/i.test(d.error.message) ? 'Google Site Verification API' : 'Google Search Console API'} in your Google Cloud project, wait five minutes and try again`);
  if (scope === LOOK && (r.status === 403 || r.status === 404)) throw new SeoError('The key works, but Google does not know yet that it belongs to this site', 'connect');
  throw new SeoError('Google did not answer properly. Try again in a minute');
}
const day = (n, now) => new Date(now - n * 864e5).toISOString().slice(0, 10);

// Four short questions about the last 28 full days. Google keeps the history, so nothing is stored here.
export async function google(env, now = Date.now()) {
  if (!connected(env)) return { connected: false };
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(PROPERTY)}/searchAnalytics/query`, end = day(3, now), from = day(30, now);
  const q = async (o) => ((await ask(env, url, { startDate: from, endDate: end, ...o })).rows || []).map(({ keys, clicks, impressions, ctr, position }) => ({ keys, clicks, impressions, ctr, position }));
  const days = await q({ startDate: day(58, now), dimensions: ['date'] });
  const [pages, queries, discover] = await Promise.all([q({ dimensions: ['page'], rowLimit: 200 }), q({ dimensions: ['page', 'query'], rowLimit: 500 }), q({ dimensions: ['page'], type: 'discover', rowLimit: 100 }).catch(() => [])]);
  return { connected: true, from, end, days, pages, queries, discover };
}

// Is this story in Google? Asked for one story at a time, when somebody opens it.
export async function inspect(env, slug) {
  if (!connected(env)) return null;
  return Promise.all(['hi', 'en'].map(async (l) => {
    const r = (await ask(env, 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: `${SITE}${l === 'en' ? '/en' : ''}/news/${slug}/`, siteUrl: PROPERTY })).inspectionResult?.indexStatusResult || {};
    return { l, in: r.verdict === 'PASS', says: String(r.coverageState || '').slice(0, 200), seen: r.lastCrawlTime || null };
  }));
}

// ---------------------------------------------------------------- joining the key to this site
// Search Console refuses to add new service accounts as users ("email not found", a fault at Google since April 2026),
// so the key proves by itself that the site is ours: Google gives it a code, the site shows the code, Google looks.
const PROVE = 'siteverification.verify_only', VERIFY = 'https://www.googleapis.com/siteVerification/v1/', US = { type: 'SITE', identifier: PROPERTY };
export async function code(env) {
  if (!connected(env)) return null;
  const { token: t } = await ask(env, VERIFY + 'token', { verificationMethod: 'META', site: US }, { scope: PROVE });
  return String(t || '').match(/^(?:<meta[^>]*\scontent=")?([\w-]{20,100})(?:"\s*\/?>)?$/)?.[1] || null;
}
export async function connect(env) {
  const c = await code(env); if (!c) throw new SeoError(connected(env) ? 'Google gave no code. Try again in a minute' : 'There is no Google key in Cloudflare yet');
  if (!(await get('/?t=' + Date.now(), 100_000)).text.includes(`<meta name="google-site-verification" content="${c}">`)) return { waiting: true };
  await ask(env, VERIFY + 'webResource?verificationMethod=META', { site: US }, { scope: PROVE });
  await ask(env, 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(PROPERTY), undefined, { scope: 'webmasters', method: 'PUT' }).catch(() => {});   // puts the site on the key's own list, where it may be already
  return { done: true };
}
