// Turns story text into a small fixed set of blocks. It never produces HTML from what was typed:
// the public site escapes every piece, and the panel builds page elements from it directly.
//
//   ## Heading   ### Small heading   > Quote   - List   1. Numbered   ---   | Table | row |
//   **bold**   *italic*   [words](https://address)   ![description](media:picture-id) on its own line

const MEDIA = /^!\[([^\]\n]{0,300})\]\(media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)$/;

export function safeUrl(u) {
  if (typeof u !== 'string' || u.length > 1000 || /[\s"'<>\\`]/.test(u) || !/^https?:\/\//i.test(u)) return null;
  try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password ? x.href : null; } catch { return null; }
}

function inline(s, depth = 0) {
  const out = []; let text = '', i = 0;
  const flush = () => { if (text) { out.push(text); text = ''; } };
  while (i < s.length) {
    if (depth < 3) {
      if (s.startsWith('**', i)) {
        const j = s.indexOf('**', i + 2);
        if (j > i + 2) { flush(); out.push({ t: 'b', c: inline(s.slice(i + 2, j), depth + 1) }); i = j + 2; continue; }
      } else if (s[i] === '*' && s[i + 1] !== ' ' && s[i + 1] !== '*') {
        const j = s.indexOf('*', i + 1);
        if (j > i + 1 && s[j - 1] !== ' ') { flush(); out.push({ t: 'i', c: inline(s.slice(i + 1, j), depth + 1) }); i = j + 1; continue; }
      } else if (s[i] === '[') {
        const j = s.indexOf('](', i), k = j > 0 && j - i < 300 ? s.indexOf(')', j + 2) : -1, url = k > 0 && k - j < 1000 ? safeUrl(s.slice(j + 2, k)) : null;
        if (url) { flush(); out.push({ t: 'a', href: url, c: inline(s.slice(i + 1, j), 3) }); i = k + 1; continue; }
      }
    }
    if (s[i] === '\n') { flush(); out.push({ t: 'br' }); i++; continue; }
    // Unmatched marks: once no closing mark exists, copy ahead to the next possible mark in one go.
    const start = i; i++;
    while (i < s.length && s[i] !== '*' && s[i] !== '[' && s[i] !== '\n') i++;
    text += s.slice(start, i);
  }
  flush(); return out;
}

export function parse(src) {
  const blocks = [];
  for (const raw of String(src || '').replace(/\r/g, '').slice(0, 60_000).split(/\n[ \t]*\n/)) {
    const b = raw.trim(); if (!b) continue;
    let m;
    if (/^-{3,}$/.test(b)) blocks.push({ t: 'hr' });
    else if ((m = b.match(MEDIA))) blocks.push({ t: 'img', id: m[2], alt: m[1] });
    else if (b.startsWith('### ')) blocks.push({ t: 'h3', c: inline(b.slice(4).replace(/\n/g, ' ')) });
    else if (b.startsWith('## ')) blocks.push({ t: 'h2', c: inline(b.slice(3).replace(/\n/g, ' ')) });
    else {
      const lines = b.split('\n');
      if (lines.every((l) => l.startsWith('>'))) blocks.push({ t: 'quote', c: inline(lines.map((l) => l.replace(/^> ?/, '')).join('\n')) });
      else if (lines.every((l) => /^- /.test(l))) blocks.push({ t: 'ul', items: lines.map((l) => inline(l.slice(2))) });
      else if (lines.every((l) => /^\d{1,3}\. /.test(l))) blocks.push({ t: 'ol', items: lines.map((l) => inline(l.replace(/^\d+\. /, ''))) });
      else if (lines.length > 1 && lines.every((l) => /^\|.*\|\s*$/.test(l))) blocks.push({ t: 'table', rows: lines.filter((l) => !/^\|[\s:|-]+\|\s*$/.test(l)).slice(0, 40).map((l) => l.trim().slice(1, -1).split('|').slice(0, 6).map((c) => inline(c.trim()))) });
      else blocks.push({ t: 'p', c: inline(b) });
    }
  }
  return blocks;
}
// The box at the top of a story: a heading with one of these names, followed by a list.
const KEY = new Set(['मुख्य बातें', 'key points']);
const isKey = (b, next) => b.t === 'h2' && next?.t === 'ul' && KEY.has(plain(b.c).trim().toLowerCase());
// The other headings, for the "in this story" links. The number matches the id that toHtml gives.
export const heads = (src) => { const bs = parse(src); let n = 0; return bs.flatMap((b, i) => (b.t !== 'h2' ? [] : isKey(b, bs[i + 1]) ? (n++, []) : [{ id: 'p' + ++n, text: plain(b.c) }])); };

export const plain = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : n.t === 'br' ? ' ' : plain(n.c || []))).join('');
export const words = (src) => parse(src).map((b) => (b.items ? b.items.map(plain).join(' ') : b.rows ? b.rows.flat().map(plain).join(' ') : plain(b.c || []))).join(' ');

// ---- HTML for the public site. esc() is the only way text gets into a page.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => MAP[c]);
const inHtml = (nodes) => nodes.map((n) => {
  if (typeof n === 'string') return esc(n);
  if (n.t === 'br') return '<br>';
  if (n.t === 'a' && n.href.startsWith('https://news.thekisanstore.in/')) return `<a href="${esc(n.href)}">${inHtml(n.c)}</a>`;   // our own pages: let Google follow
  if (n.t === 'a') return `<a href="${esc(n.href)}" rel="nofollow noopener noreferrer">${inHtml(n.c)}</a>`;
  return n.t === 'b' ? `<strong>${inHtml(n.c)}</strong>` : `<em>${inHtml(n.c)}</em>`;
}).join('');
// `links` goes right after the key points when a story opens with them, and otherwise first.
export function toHtml(src, picture = () => '', links = '') {
  const bs = parse(src), out = []; let n = 0;
  const list = (b) => `<${b.t}>${b.items.map((i) => `<li>${inHtml(i)}</li>`).join('')}</${b.t}>`;
  if (links && !(bs[0] && isKey(bs[0], bs[1]))) out.push(links);
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (isKey(b, bs[i + 1])) { n++; out.push(`<section class="key"><h2>${inHtml(b.c)}</h2>${list(bs[++i])}</section>`); if (links && i === 1) out.push(links); continue; }
    switch (b.t) {
      case 'hr': out.push('<hr>'); break;
      case 'img': out.push(picture(b.id, b.alt)); break;
      case 'quote': out.push(`<blockquote><p>${inHtml(b.c)}</p></blockquote>`); break;
      case 'ul': case 'ol': out.push(list(b)); break;
      case 'h2': out.push(`<h2 id="p${++n}">${inHtml(b.c)}</h2>`); break;
      case 'table': out.push(`<div class="table" tabindex="0"><table><thead><tr>${b.rows[0].map((c) => `<th scope="col">${inHtml(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.slice(1).map((r) => `<tr>${r.map((c, k) => (k ? `<td>${inHtml(c)}</td>` : `<th scope="row">${inHtml(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>`); break;
      default: out.push(`<${b.t}>${inHtml(b.c)}</${b.t}>`);
    }
  }
  return out.join('\n');
}
