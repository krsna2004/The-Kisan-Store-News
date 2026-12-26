// Everything that moves on the public pages. The site works without it: links, sections and older pages are plain HTML.
// It sends nothing anywhere. What a reader chooses stays in their own browser.
const keep = { get: (k) => { try { return localStorage.getItem('tks-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('tks-' + k, v); } catch { /* private window */ } } };

function start(root) {
  const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)], lang = document.documentElement.lang, still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // "2 hours ago" for the last day, and the New badge for the last six hours
  const ago = new Intl.RelativeTimeFormat(lang + '-IN-u-nu-latn', { numeric: 'always' });
  const times = (r) => { for (const t of $$('time', r)) { const m = Math.round((Date.now() - new Date(t.dateTime)) / 6e4); if (m >= 0 && m < 1440) { t.title ||= t.textContent; t.textContent = m < 60 ? ago.format(-Math.max(1, m), 'minute') : ago.format(-Math.round(m / 60), 'hour'); } } for (const n of $$('.new', r)) n.hidden = Date.now() - new Date(n.dataset.at) > 6 * 36e5; };
  times(root);

  // menus close on Escape or a tap elsewhere
  const pops = $$('.menu, .more, .topics'); root.addEventListener('click', (e) => { for (const p of pops) if (p.open && !p.contains(e.target)) p.open = false; }); root.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const p of pops) if (p.open) { p.open = false; $('summary', p).focus(); } });

  // top stories: swipe, arrows, and a slow change every 7 seconds that anyone can stop
  const show = $('.show');
  if (show) { const box = $('.slides', show), all = $$('.slide', box), count = $('.count', show), auto = $('.auto', show); let at = 0, on = !still && keep.get('auto') !== 'off', hold = false;
    const go = (i) => { at = (i + all.length) % all.length; box.scrollTo({ left: all[at].offsetLeft - all[0].offsetLeft, behavior: still ? 'auto' : 'smooth' }); mark(); }, mark = () => { count.textContent = lang === 'hi' ? `${all.length} ${show.dataset.of} ${at + 1}` : `${at + 1} ${show.dataset.of} ${all.length}`; };
    const paint = () => { auto.classList.toggle('off', !on); auto.setAttribute('aria-label', on ? auto.dataset.on : auto.dataset.off); };
    if (all.length > 1) { count.hidden = false; $('.ctl', show).hidden = false; mark(); paint(); $('.prev', show).onclick = () => go(at - 1); $('.next', show).onclick = () => go(at + 1); auto.onclick = () => { on = !on; keep.set('auto', on ? 'on' : 'off'); paint(); };
      let wait; box.addEventListener('scroll', () => { clearTimeout(wait); wait = setTimeout(() => { const x = box.scrollLeft + all[0].offsetLeft; at = all.reduce((b, s, i) => (Math.abs(s.offsetLeft - x) < Math.abs(all[b].offsetLeft - x) ? i : b), 0); mark(); }, 120); }, { passive: true });
      for (const [a, b] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout'], ['touchstart', 'touchend']]) { show.addEventListener(a, () => { hold = true; }, { passive: true }); show.addEventListener(b, () => { hold = false; }, { passive: true }); }
      const timer = setInterval(() => { if (!show.isConnected) return clearInterval(timer); if (on && !hold && !document.hidden) go(at + 1); }, 7000); } }

  // feed: small or large cards, chosen topics first, older stories loaded in place
  const feed = $('#feed'), views = $('.views'), topics = $('.topics');
  if (feed && views) { const set = (v) => { feed.classList.toggle('big', v === 'large'); for (const b of $$('button', views)) b.setAttribute('aria-pressed', String(b.dataset.view === v)); }; views.hidden = false; set(keep.get('view') === 'large' ? 'large' : 'small'); for (const b of $$('button', views)) b.onclick = () => { keep.set('view', b.dataset.view); set(b.dataset.view); }; }
  let mine = new Set((keep.get('topics') || '').split(',').filter(Boolean)), n = 0; const order = () => { const rows = [...feed.children]; for (const r of rows) r.dataset.n ??= n++; rows.sort((a, b) => mine.has(b.dataset.s) - mine.has(a.dataset.s) || a.dataset.n - b.dataset.n); feed.append(...rows); };
  if (feed && topics) { topics.hidden = false; const chips = $$('[data-topic]', topics), paint = () => chips.forEach((c) => c.setAttribute('aria-pressed', String(mine.has(c.dataset.topic)))); paint(); order(); for (const c of chips) c.onclick = () => { const k = c.dataset.topic; if (!mine.delete(k)) mine.add(k); keep.set('topics', [...mine].join(',')); paint(); order(); }; }
  let next = $('.older a'), loaded = 0;
  if (feed && next) { const have = new Set($$('h2 a, h3 a').map((a) => a.pathname));
    const load = async () => { const a = next; if (!a || a.dataset.busy) return; a.dataset.busy = '1'; try { const doc = new DOMParser().parseFromString(await (await fetch(a.href)).text(), 'text/html'); const rows = [...doc.querySelectorAll('.big, .mini, .fr')].filter((r) => r.matches('.fr')).filter((r) => !have.has(r.querySelector('h3 a').pathname)); rows.forEach((r) => have.add(r.querySelector('h3 a').pathname)); const add = rows.map((r) => document.importNode(r, true)); add.forEach((r) => { r.dataset.n = n++; times(r); }); feed.append(...add); const more = doc.querySelector('.older a'); if (more) { a.href = new URL(more.getAttribute('href'), location.origin); delete a.dataset.busy; } else { a.parentElement.remove(); next = null; } } catch { location.href = a.href; } };
    next.onclick = (e) => { e.preventDefault(); load(); };
    // The first two extra pages load by themselves while scrolling. After that the reader asks, so the end of the page stays within reach.
    if ('IntersectionObserver' in window) new IntersectionObserver((v, o) => { if (!next || loaded > 1) return o.disconnect(); if (v[0].isIntersecting) { loaded++; load(); } }, { rootMargin: '600px' }).observe(next); }

  // trending page: one section at a time
  const filter = $('.filter'); if (filter) for (const b of $$('button', filter)) b.onclick = () => { for (const x of $$('button', filter)) x.setAttribute('aria-pressed', String(x === b)); for (const li of $$('.ranks > li')) li.hidden = !!b.dataset.f && li.dataset.s !== b.dataset.f; };

  // share: the phone's own share sheet, or copy the link
  for (const b of $$('.share')) { b.hidden = false; b.onclick = async () => { const d = { title: b.dataset.title, url: b.dataset.url }; try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(d.url); const s = $('span', b), was = s.textContent; s.textContent = b.dataset.done; setTimeout(() => { s.textContent = was; }, 2500); } } catch { /* closed by the reader */ } }; }

  weather($('#wx'), lang);
}

async function weather(box, lang) {
  if (!box) return; const q = (s) => box.querySelector(s), kinds = box.dataset.kinds.split(' '), words = box.dataset.words.split('|');
  try { const w = await (await fetch(box.dataset.src)).json(), pick = q('select'), nf = (x) => `${x}°`;
    const draw = () => { const rows = w.c[pick.value], h = Math.floor(Date.now() / 36e5), now = rows.find((r) => r[0] === h); if (!now) { box.hidden = true; return; }
      const day = (x) => Math.floor((x + 5.5) / 24), t = rows.filter((r) => day(r[0]) === day(h)).map((r) => r[1]); box.dataset.k = kinds[now[2]]; q('.now b').textContent = nf(now[1]); q('.word').textContent = words[now[2]]; q('.range').textContent = `${box.dataset.low} ${nf(Math.min(...t))}   ${box.dataset.high} ${nf(Math.max(...t))}`; box.hidden = false; };
    const c = keep.get('city'); if (c && w.c[c]) pick.value = c; pick.onchange = () => { keep.set('city', pick.value); draw(); }; draw();
  } catch { box.hidden = true; }
}
start(document);
