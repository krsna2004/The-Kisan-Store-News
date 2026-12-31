// Real-photo search, download, pure-JS image checks, and anti-blank/gradient detection. Zero npm dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AGENT, OFFICIAL, TRUSTED } from './sources.mjs';

export const MAX_COVER_BYTES = 9_000_000;
export const MIN_WIDTH = 1000;
export const MIN_HEIGHT = 560;
export const MAX_DIM = 8000;
export const MIN_JPG800_BYTES = 15_000;
export const MIN_EDGE_MEAN = 4.0;

const SPACE_RE = /\b(space|science|earth|weather|isro|nasa|rocket|satellite|moon|lunar|mars|planet|orbit|solar|eclipse|atmosphere|galaxy|telescope|asteroid|comet|astronaut|gaganyaan|chandrayaan|aditya|pslv|gslv|lvm3|hlvm3|launch|climate|cyclone|monsoon|fog|cloud|astronomy|aviation|aircraft|storm|hurricane|flood|glacier|wildfire|ocean)\b/i;
const SKIP_FILE_RE = /(logo|icon|flag|map|emblem|seal|coat[_\s-]?of[_\s-]?arms|wikisource|commons-logo|oojs|edit-ltr|ambox|question[_\s-]?book|symbol|stub|disambig|wikimedia|wikipedia|signature|stamp|chart|diagram|graph|kit[_\s-]|trousers|jersey|cartoon|drawing|painting|sketch|poster|screenshot|locator|\.svg$|\.gif$)/i;
const OFFICIAL_PHOTO_RE = /(^|\.)(gov\.in|nic\.in|rbi\.org\.in|isro\.gov\.in|bcci\.tv|icc-cricket\.com|nasa\.gov|esa\.int|un\.org|who\.int|imf\.org|worldbank\.org|whitehouse\.gov|gov\.uk|europa\.eu)$/i;
const EXT_OF = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const BROWSER_IMG_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  'accept-language': 'en-IN,en-US;q=0.9,en;q=0.8',
};
const BROWSER_HTML_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'en-IN,en-US;q=0.9,en;q=0.8',
};

const hostOf = (u) => new URL(u).hostname.replace(/^www\./, '').toLowerCase();
const pubName = (u) => {
  const h = hostOf(u);
  const k = Object.keys(TRUSTED).filter((x) => h === x || h.endsWith('.' + x)).sort((a, b) => b.length - a.length)[0];
  return TRUSTED[k] || h;
};
const cleanText = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const safeHttpsUrl = (u) => {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' && !x.username && !x.password && !x.port && x.href.length <= 1000 ? x.href : null;
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- format & dimensions (pure JS)
export function kind(b) {
  const buf = Buffer.isBuffer(b) ? b : Buffer.from(b);
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))) return 'png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

export function dimensions(b) {
  const buf = Buffer.isBuffer(b) ? b : Buffer.from(b);
  const k = kind(buf);
  if (!k) return null;
  if (k === 'png') {
    if (buf.length < 24 || buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return width > 0 && height > 0 ? { kind: k, width, height } : null;
  }
  if (k === 'jpeg') {
    let i = 2;
    while (i + 1 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      while (i < buf.length && buf[i] === 0xff) i++;
      if (i >= buf.length) break;
      const m = buf[i++];
      if (m === 0xd8 || m === 0xd9 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue;
      if (m === 0xda) break;
      if (i + 1 >= buf.length) break;
      const len = buf.readUInt16BE(i);
      if (len < 2 || i + len > buf.length) break;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        if (i + 7 > buf.length) return null;
        const height = buf.readUInt16BE(i + 3);
        const width = buf.readUInt16BE(i + 5);
        return width > 0 && height > 0 ? { kind: k, width, height } : null;
      }
      i += len;
    }
    return null;
  }
  if (k === 'webp') {
    if (buf.length < 30) return null;
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return width > 0 && height > 0 ? { kind: k, width, height } : null;
    }
    if (chunk === 'VP8 ') {
      if (buf.length < 30 || buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return width > 0 && height > 0 ? { kind: k, width, height } : null;
    }
    if (chunk === 'VP8L') {
      if (buf.length < 25 || buf[20] !== 0x2f) return null;
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? { kind: k, width, height } : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- blank / gradient detection
// Exact 3x3 FIND_EDGES kernel [-1,-1,-1, -1,8,-1, -1,-1,-1] clamped to [0, 255] over 400x225 grayscale bytes.
export function edgeMeanFromGray400x225(px) {
  const w = 400;
  const h = 225;
  if (!px || px.length < w * h) return 0;
  let sum = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const v =
        8 * px[i] -
        px[i - w - 1] - px[i - w] - px[i - w + 1] -
        px[i - 1] - px[i + 1] -
        px[i + w - 1] - px[i + w] - px[i + w + 1];
      sum += v < 0 ? 0 : v > 255 ? 255 : v;
      count++;
    }
  }
  return count ? sum / count : 0;
}

export function inspectImageDetail(filePath) {
  const raw = String(filePath).replace(/^(?:jpeg|png|webp):/, '').replace(/\[0\]$/, '');
  const k = kind(fs.readFileSync(raw).subarray(0, 16));
  const imInput = k ? `${k}:${raw}[0]` : `${raw}[0]`;
  try {
    const gray = execFileSync('convert', [imInput, '-resize', '400x225!', '-colorspace', 'Gray', '-depth', '8', 'gray:-'], { timeout: 20_000, maxBuffer: 2_000_000, stdio: ['ignore', 'pipe', 'pipe'] });
    const jpg800 = execFileSync('convert', [imInput, '-resize', '800x450^', '-gravity', 'center', '-extent', '800x450', '-strip', '-interlace', 'none', '-sampling-factor', '4:2:0', '-quality', '80', 'jpeg:-'], { timeout: 20_000, maxBuffer: 5_000_000, stdio: ['ignore', 'pipe', 'pipe'] });
    const edgeMean = edgeMeanFromGray400x225(gray);
    const jpg800Bytes = jpg800.length;
    return { checked: true, tool: 'imagemagick', edgeMean, jpg800Bytes, blank: jpg800Bytes < MIN_JPG800_BYTES || edgeMean < MIN_EDGE_MEAN };
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const py = `
import io, json, sys
from PIL import Image, ImageFilter, ImageOps, ImageStat
with Image.open(sys.argv[1]) as im:
    rgb = ImageOps.exif_transpose(im).convert("RGB")
    edges = rgb.resize((400, 225)).convert("L").filter(ImageFilter.FIND_EDGES)
    edge_mean = ImageStat.Stat(edges).mean[0]
    buf = io.BytesIO()
    ImageOps.fit(rgb, (800, 450), Image.Resampling.LANCZOS).save(buf, "JPEG", quality=80, subsampling=2, progressive=False)
    print(json.dumps({"edgeMean": edge_mean, "jpg800Bytes": len(buf.getvalue())}))
`;
  try {
    const out = execFileSync('python3', ['-c', py, raw], { timeout: 20_000, maxBuffer: 1_000_000, stdio: ['ignore', 'pipe', 'pipe'] }).toString('utf8').trim();
    const { edgeMean, jpg800Bytes } = JSON.parse(out);
    return { checked: true, tool: 'pillow', edgeMean, jpg800Bytes, blank: jpg800Bytes < MIN_JPG800_BYTES || edgeMean < MIN_EDGE_MEAN };
  } catch (e) {
    if (e.code === 'ENOENT' || /No module named ['"]?PIL/.test(String(e.stderr || e.message))) return { checked: false, blank: false };
    throw e;
  }
}

export function validateCoverFile(filePath) {
  if (!fs.existsSync(filePath)) return { ok: false, error: 'Cover file does not exist' };
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_COVER_BYTES) return { ok: false, error: 'The cover must be under 9 MB' };
  const bytes = fs.readFileSync(filePath);
  const dim = dimensions(bytes);
  if (!dim) return { ok: false, error: 'The cover must be a real PNG, JPEG or WebP file' };
  if (dim.width < MIN_WIDTH || dim.height < MIN_HEIGHT || dim.width > MAX_DIM || dim.height > MAX_DIM) {
    return { ok: false, error: `The cover is ${dim.width} by ${dim.height}. It must be at least ${MIN_WIDTH} by ${MIN_HEIGHT} and at most ${MAX_DIM} by ${MAX_DIM}` };
  }
  const detail = inspectImageDetail(filePath);
  if (detail.checked && detail.blank) {
    return {
      ok: false,
      error: `The cover looks blank or like a plain color gradient (edgeMean=${detail.edgeMean.toFixed(2)}, jpg800=${detail.jpg800Bytes} bytes). Use a real photograph or proper illustration`,
      ...dim,
      bytes: stat.size,
      detail,
    };
  }
  return { ok: true, error: null, ...dim, bytes: stat.size, detail };
}

// ---------------------------------------------------------------- license filtering
export function classifyLicense(lic) {
  const s = cleanText(lic);
  if (!s) return null;
  if (/\b(nc|nd|non[\s-]?commercial|noderiv\w*|fair\s+use|all\s+rights\s+reserved|copyrighted)\b/i.test(s)) return null;
  if (/\b(cc0|public\s+domain|pd[-\s]|pd$|nasa)\b/i.test(s)) return 'public_domain';
  if (/\b(cc[\s-]?by|godl[\s-]?india|ogl|attribution|gfdl)\b/i.test(s)) return 'creative_commons';
  return null;
}

export function filterCommonsPages(pages, { leadFiles = new Set() } = {}) {
  const list = Array.isArray(pages) ? pages : Object.values(pages || {});
  const out = [];
  for (const p of list) {
    const title = String(p?.title || '');
    if (SKIP_FILE_RE.test(title)) continue;
    const ii = p?.imageinfo?.[0];
    if (!ii) continue;
    if (!/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
    const w = Number(ii.width) || 0;
    const h = Number(ii.height) || 0;
    const tw = Number(ii.thumbwidth) || 0;
    const th = Number(ii.thumbheight) || 0;
    const useThumb = ii.thumburl && tw >= MIN_WIDTH && th >= MIN_HEIGHT && tw <= MAX_DIM && th <= MAX_DIM;
    const finalW = useThumb ? tw : w;
    const finalH = useThumb ? th : h;
    if (finalW < MIN_WIDTH || finalH < MIN_HEIGHT || finalW > MAX_DIM || finalH > MAX_DIM) continue;
    const ratio = finalW / finalH;
    if (ratio < 1.0 || ratio > 2.6) continue;
    const m = ii.extmetadata || {};
    const licRaw = cleanText(m.LicenseShortName?.value || '');
    const rights = classifyLicense(licRaw);
    if (!rights) continue;
    const imageUrl = safeHttpsUrl(useThumb ? ii.thumburl : ii.url);
    const sourceUrl = safeHttpsUrl(ii.descriptionurl);
    if (!imageUrl || !sourceUrl) continue;
    const rawArtist = cleanText(m.Artist?.value || m.Credit?.value || 'Wikimedia Commons');
    const artist = (rawArtist || 'Wikimedia Commons').slice(0, 100);
    const credit = `${artist} / Wikimedia Commons (${licRaw})`.slice(0, 160);
    const description = cleanText(m.ImageDescription?.value || m.ObjectName?.value || '').slice(0, 200);
    const date = cleanText(m.DateTimeOriginal?.value || '');
    out.push({ title, width: finalW, height: finalH, rights, license: licRaw, credit, source_url: sourceUrl, image_url: imageUrl, description, date, isLead: leadFiles.has(title), priority: 2 });
  }
  return out;
}

const PHOTO_STOP = new Set('the a an of in on at to for and or by with from photo image picture view'.split(' '));
const photoTokens = (s) => cleanText(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !PHOTO_STOP.has(w));

export function scorePhotoCandidate(item, query) {
  let score = 0;
  if (item.priority === 1) score += 100;
  if (item.isLead) score += 35;
  const hay = `${item.title || ''} ${item.description || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const qToks = [...new Set(photoTokens(query))];
  let overlap = 0;
  for (const t of qToks) {
    if (hay.includes(t)) overlap += 12;
  }
  score += Math.min(overlap, 60);
  const ratio = (Number(item.width) || 0) / Math.max(1, Number(item.height) || 1);
  if (ratio >= 1.25 && ratio <= 2.1) score += 15;
  else if (ratio >= 1.0 && ratio < 1.25) score += 5;
  const queryHasYear = /\b(18\d\d|19\d\d|20\d\d)\b/.test(String(query || ''));
  const vintageHay = `${item.title || ''} ${item.description || ''} ${item.date || ''}`;
  if (!queryHasYear && /\b(18\d\d|19[0-8]\d)\b/.test(vintageHay)) score -= 45;
  return score;
}

// ---------------------------------------------------------------- real photo discovery
async function fetchJson(url, ms = 12_000) {
  const r = await fetch(url, { headers: { 'user-agent': AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function fetchWithFallback(url, headers, ms = 12_000) {
  let r = null, timedOut = false, err = null;
  try {
    r = await fetch(url, { headers: { 'user-agent': AGENT, accept: headers.accept }, signal: AbortSignal.timeout(Math.min(ms, 7000)) });
  } catch (e) {
    err = e;
    timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
  }
  if (timedOut || !r || [401, 403, 406, 429].includes(r.status)) {
    try {
      const r2 = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
      if (r2.ok || !r) { r = r2; err = null; }
    } catch (e2) {
      if (!r) err = e2;
    }
  }
  if (!r) throw err || new Error('fetch failed');
  return r;
}

async function fetchImageDims(url, ms = 10_000) {
  const r = await fetchWithFallback(url, BROWSER_IMG_HEADERS, ms);
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_COVER_BYTES) return null;
  const dim = dimensions(buf);
  if (!dim || dim.width < MIN_WIDTH || dim.height < MIN_HEIGHT || dim.width > MAX_DIM || dim.height > MAX_DIM) return null;
  const ratio = dim.width / dim.height;
  if (ratio < 1.0 || ratio > 2.6) return null;
  return { ...dim, bytes: buf.length };
}

const sameSiteRoot = (a, b) => {
  const pa = a.split('.').slice(-2).join('.'), pb = b.split('.').slice(-2).join('.');
  return pa === pb;
};

async function searchOfficialImages(officialUrls) {
  const out = [];
  for (const rawUrl of officialUrls || []) {
    const pageUrl = safeHttpsUrl(rawUrl);
    if (!pageUrl || !OFFICIAL_PHOTO_RE.test(hostOf(pageUrl))) continue;
    try {
      const r = await fetchWithFallback(pageUrl, BROWSER_HTML_HEADERS, 12_000);
      if (!r.ok) continue;
      const html = await r.text();
      const pageHost = hostOf(pageUrl);
      const cands = new Set();
      for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/gi)) cands.add(m[1]);
      for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/gi)) cands.add(m[1]);
      for (const m of html.matchAll(/"image"\s*:\s*(?:"([^"]+)"|\{\s*"@type"\s*:\s*"ImageObject"[^}]*"url"\s*:\s*"([^"]+)")/gi)) {
        if (m[1]) cands.add(m[1]);
        if (m[2]) cands.add(m[2]);
      }
      let imgCount = 0;
      for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
        if (imgCount >= 10) break;
        cands.add(m[1]);
        imgCount++;
      }
      let checked = 0;
      for (const raw of cands) {
        if (checked >= 6) break;
        if (/logo|icon|emblem|flag|twitter|fb|youtube|avatar|banner|sprite|\.gif($|\?)|\.svg($|\?)/i.test(raw)) continue;
        let abs;
        try { abs = new URL(raw, pageUrl).href; } catch { continue; }
        const imgUrl = safeHttpsUrl(abs);
        if (!imgUrl) continue;
        const imgHost = hostOf(imgUrl);
        if (!OFFICIAL.test(imgHost) && !OFFICIAL_PHOTO_RE.test(imgHost) && !sameSiteRoot(imgHost, pageHost)) continue;
        checked++;
        const dim = await fetchImageDims(imgUrl).catch(() => null);
        if (!dim) continue;
        const isNasa = /(^|\.)nasa\.gov$/i.test(pageHost);
        out.push({
          title: `Official press photo (${pubName(pageUrl)})`,
          width: dim.width,
          height: dim.height,
          rights: isNasa ? 'public_domain' : 'press_release',
          license: isNasa ? 'Public domain (NASA)' : 'Official press release',
          credit: pubName(pageUrl).slice(0, 160),
          source_url: pageUrl.slice(0, 490),
          image_url: imgUrl,
          description: '',
          date: '',
          isLead: false,
          priority: 1,
        });
      }
    } catch { /* official page unreachable or blocked */ }
  }
  return out;
}

async function searchWikipediaToCommons(query) {
  const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6&prop=pageimages|images&piprop=original|name&imlimit=15&format=json`;
  const d = await fetchJson(wpUrl);
  const files = new Set();
  const leadFiles = new Set();
  for (const p of Object.values(d?.query?.pages || {})) {
    if (p.pageimage && /\.(jpe?g|png|webp)$/i.test(p.pageimage) && !SKIP_FILE_RE.test(p.pageimage)) {
      const f = `File:${p.pageimage.replace(/_/g, ' ')}`;
      files.add(`File:${p.pageimage}`);
      leadFiles.add(`File:${p.pageimage}`);
      leadFiles.add(f);
    }
    for (const im of p.images || []) {
      if (/\.(jpe?g|png|webp)$/i.test(im.title || '') && !SKIP_FILE_RE.test(im.title || '')) {
        files.add(im.title);
      }
    }
  }
  if (!files.size) return [];
  const titles = [...files].slice(0, 25).join('|');
  const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(titles)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&format=json`;
  const cd = await fetchJson(cmUrl);
  return filterCommonsPages(cd?.query?.pages, { leadFiles });
}

async function searchCommonsDirect(query) {
  const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=15&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&format=json`;
  const cd = await fetchJson(cmUrl);
  if (cd?.error) return [];
  return filterCommonsPages(cd?.query?.pages);
}

async function searchNasaImages(query) {
  const d = await fetchJson(`https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image&page_size=5`);
  const items = d?.collection?.items || [];
  const out = [];
  for (const it of items) {
    const meta = it?.data?.[0];
    const nasaId = meta?.nasa_id;
    if (!nasaId) continue;
    let imgUrl = null;
    if (it.href && safeHttpsUrl(it.href)) {
      try {
        const list = await fetchJson(it.href, 8000);
        if (Array.isArray(list)) {
          imgUrl = list.find((u) => /~large\.jpe?g$/i.test(u)) || list.find((u) => /~orig\.jpe?g$/i.test(u)) || null;
        }
      } catch { /* fall back to preview link */ }
    }
    if (!imgUrl) imgUrl = it?.links?.find((l) => l.render === 'image' && l.href)?.href || null;
    const safeImg = safeHttpsUrl(imgUrl);
    if (!safeImg) continue;
    const dim = await fetchImageDims(safeImg, 8000).catch(() => null);
    if (!dim) continue;
    out.push({
      title: cleanText(meta.title || nasaId).slice(0, 120),
      width: dim.width,
      height: dim.height,
      rights: 'public_domain',
      license: 'Public domain (NASA)',
      credit: 'NASA',
      source_url: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`.slice(0, 490),
      image_url: safeImg,
      description: cleanText(meta.description || '').slice(0, 200),
      date: cleanText(meta.date_created || ''),
      isLead: false,
      priority: 2,
    });
  }
  return out;
}

export async function searchPhotos(query, { officialUrls = [], limit = 8 } = {}) {
  const q = cleanText(query);
  const tasks = [
    searchOfficialImages(officialUrls).catch(() => []),
    q ? searchWikipediaToCommons(q).catch(() => []) : Promise.resolve([]),
    q ? searchCommonsDirect(q).catch(() => []) : Promise.resolve([]),
    q && SPACE_RE.test(q) ? searchNasaImages(q).catch(() => []) : Promise.resolve([]),
  ];
  const results = (await Promise.all(tasks)).flat();
  const seen = new Set();
  const unique = [];
  for (const x of results) {
    const key = x.source_url + '|' + x.image_url;
    if (seen.has(key) || seen.has(x.image_url)) continue;
    seen.add(key);
    seen.add(x.image_url);
    unique.push({ ...x, score: scorePhotoCandidate(x, q) });
  }
  return unique.sort((a, b) => b.score - a.score || a.priority - b.priority || b.width - a.width).slice(0, limit);
}

// ---------------------------------------------------------------- download
export async function downloadPhoto(imageUrl, destDir) {
  const safe = safeHttpsUrl(imageUrl);
  if (!safe) throw new Error('Image URL must be a valid https address without credentials or custom port');
  const r = await fetchWithFallback(safe, BROWSER_IMG_HEADERS, 20_000);
  if (!r.ok) throw new Error(`Could not download image (HTTP ${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_COVER_BYTES) throw new Error('Downloaded image exceeds 9 MB limit');
  const k = kind(buf);
  if (!k) throw new Error('Downloaded file is not a real JPEG, PNG, or WebP image');
  fs.mkdirSync(destDir, { recursive: true });
  for (const old of ['cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp']) {
    const p = path.join(destDir, old);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  const dest = path.join(destDir, `cover.${EXT_OF[k]}`);
  fs.writeFileSync(dest, buf);
  const v = validateCoverFile(dest);
  if (!v.ok) {
    fs.unlinkSync(dest);
    throw new Error(v.error);
  }
  return { file: dest, kind: v.kind, width: v.width, height: v.height, bytes: v.bytes };
}
