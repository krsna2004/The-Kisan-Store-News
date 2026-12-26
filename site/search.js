// Search runs in the reader's own browser over a small list of headlines. Nothing typed is sent anywhere.
const box = document.getElementById('q'), out = document.getElementById('found'), none = document.getElementById('none');
const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[\u093c\u200c\u200d]/g, '').replace(/ँ/g, 'ं');
let rows = null;
const load = async () => (rows ??= (await (await fetch(out.dataset.index)).json()).map((r) => ({ r, title: norm(r[1]), rest: norm(`${r[2]} ${r[3]} ${r[5]}`) })));
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
async function run() {
  const w = norm(box.value).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!w.length) { out.replaceChildren(); none.hidden = true; return; }
  const hit = (await load()).map((x) => ({ x, n: w.every((k) => x.title.includes(k) || x.rest.includes(k)) ? 1 + w.filter((k) => x.title.includes(k)).length : 0 })).filter((h) => h.n).sort((a, b) => b.n - a.n).slice(0, 40);
  out.replaceChildren(...hit.map(({ x: { r } }) => { const li = el('li', 't' + Number(r[6])), a = el('a'), s = el('span'); a.href = r[0]; s.append(el('strong', '', r[1]), el('span', 'when', `${r[3]}, ${r[4]}`)); a.append(s); li.append(a); return li; }));
  none.hidden = hit.length > 0;
}
let timer; box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
box.form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
box.value = (new URLSearchParams(location.search).get('q') || '').slice(0, 80); run();
