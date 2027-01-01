// The parts of Listen that need no page: how a story is cut up and which voice reads it.
// The voice is the reader's own phone or browser (Web Speech). No audio file is made or kept anywhere.

// Some browsers stop a long utterance after about 15 seconds, so a paragraph is read in short pieces.
// A piece ends at the end of a sentence where it can, else at a comma, else between words.
export function pieces(text, max = 160) {
  const out = [], last = (s, re) => [...s.matchAll(re)].reduce((n, m) => m.index + m[0].length, 0);
  let rest = String(text ?? '').replace(/\s+/g, ' ').trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1), full = last(head, /[.!?।॥…]["'”’)]*(?= )/g), part = last(head, /[,;:—–](?= )/g), gap = head.lastIndexOf(' ');
    const cut = full >= max * 0.4 ? full : part >= max * 0.4 ? part : gap > 0 ? gap : max;
    out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

// A voice on the device comes before an online one, then an Indian accent, then the reader's default.
export function pickVoice(voices, lang) {
  const code = (v) => String(v.lang).toLowerCase().replace(/_/g, '-'), names = lang === 'hi' ? ['hi', 'hin'] : ['en', 'eng'];
  const score = (v) => (v.localService ? 4 : 0) + (/-in(d)?\b/.test(code(v)) ? 2 : 0) + (v.default ? 1 : 0);
  return voices.filter((v) => names.includes(code(v).split('-')[0])).sort((a, b) => score(b) - score(a))[0] || null;
}
