// Turns story text into a small fixed set of blocks. It never produces HTML from what was typed:
// the public site escapes every piece, and the panel builds page elements from it directly.
//
//   ## Heading   ### Small heading   > Quote   - List   1. Numbered   ---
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
      else blocks.push({ t: 'p', c: inline(b) });
    }
  }
  return blocks;
}

export const plain = (nodes) => nodes.map((n) => (typeof n === 'string' ? n : n.t === 'br' ? ' ' : plain(n.c || []))).join('');
export const words = (src) => parse(src).map((b) => (b.items ? b.items.map(plain).join(' ') : plain(b.c || []))).join(' ');

// ---- HTML for the public site. esc() is the only way text gets into a page.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => MAP[c]);
const inHtml = (nodes) => nodes.map((n) => {
  if (typeof n === 'string') return esc(n);
  if (n.t === 'br') return '<br>';
  if (n.t === 'a') return `<a href="${esc(n.href)}" rel="nofollow noopener noreferrer">${inHtml(n.c)}</a>`;
  return n.t === 'b' ? `<strong>${inHtml(n.c)}</strong>` : `<em>${inHtml(n.c)}</em>`;
}).join('');
export function toHtml(src, picture = () => '') {
  return parse(src).map((b) => {
    switch (b.t) {
      case 'hr': return '<hr>';
      case 'img': return picture(b.id, b.alt);
      case 'quote': return `<blockquote><p>${inHtml(b.c)}</p></blockquote>`;
      case 'ul': case 'ol': return `<${b.t}>${b.items.map((i) => `<li>${inHtml(i)}</li>`).join('')}</${b.t}>`;
      default: return `<${b.t}>${inHtml(b.c)}</${b.t}>`;
    }
  }).join('\n');
}
