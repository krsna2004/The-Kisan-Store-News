// Everything that moves on the public pages. The site works without it: links, sections and older pages are plain HTML.
// What a reader chooses or reads stays in their own browser. The only thing sent out is a nameless count (see count below).
// The builder puts rank.js in front of this file.
const stored = (() => { try { localStorage.setItem('tks-x', '1'); localStorage.removeItem('tks-x'); return true; } catch { return false; } })();
const memory = {}; // for a browser that stores nothing: kept until the page is left
const keep = {
  get: (k) => (stored ? localStorage.getItem('tks-' + k) : memory[k] ?? null),
  set: (k, v) => { memory[k] = String(v); try { localStorage.setItem('tks-' + k, v); } catch { /* private window */ } },
  drop: (k) => { delete memory[k]; try { localStorage.removeItem('tks-' + k); } catch { /* private window */ } },
};
const save = (p) => keep.set('foryou', JSON.stringify(p));
const optedOut = () => !!navigator.globalPrivacyControl || navigator.doNotTrack === '1';
// For you is on unless the reader switched it off. A browser that asks not to be tracked starts with it off.
const fyOn = () => { const v = keep.get('fy'); return v ? v === 'on' : !optedOut(); };
// What For you keeps, started on first use. 1 in 10 keeps seeing the newest first, so that there is something to compare with.
const profile = () => {
  if (!fyOn()) return null;
  const day = today(Date.now()), raw = keep.get('foryou');
  let p = raw ? readProfile(raw, day) : null;
  if (!p) { p = blank(Math.random() < 0.1 ? 'hold' : 'on', day); save(p); }
  return p;
};
const chosen = () => new Set((keep.get('topics') || '').split(',').filter(Boolean));
// Turning For you off deletes everything it kept.
const forget = () => { keep.drop('foryou'); keep.drop('topics'); };

// ---------------------------------------------------------------- counting
// A count carries no name, ID or address: only what happened and whether For you is on. The server keeps daily totals.
// Nothing is sent for readers who ask not to be tracked, who switched it off, or from anywhere but the real site.
const counter = () => { const url = document.body.dataset.count; return url && stored && location.hostname === 'news.thekisanstore.in' && !navigator.webdriver && !optedOut() && keep.get('nocount') !== '1' ? url : ''; };
function count(e, more) { const url = counter(); if (url) try { navigator.sendBeacon(url, JSON.stringify({ e, a: profile()?.arm || 'off', ...more })); } catch { /* not counted */ } }
// A visit ends after 30 quiet minutes. The time of the last one stays on the device; only "new" or "back after about this long" is sent.
function visit() {
  if (!counter()) return keep.drop('seen');
  const now = Date.now(), last = +keep.get('seen'), gap = now - last;
  if (!last || gap > 18e5) count('visit', { b: !last ? 'new' : gap < 864e5 ? 'day' : gap < 7 * 864e5 ? 'week' : 'later' });
  keep.set('seen', now);
}

// ---------------------------------------------------------------- reading a story
// Time counts only while the page is visible, and "read" time only if it was touched in the last 30 seconds.
function watch(article) {
  const list = (x) => (x || '').split('|').filter(Boolean), d = article.dataset, story = { id: d.id, s: d.s, t: list(d.t), g: list(d.g) };
  const text = article.querySelector('.text'), need = Math.max(20, d.words / 3), events = ['scroll', 'pointerdown', 'pointermove', 'keydown', 'touchstart'];
  let seen = 0, read = 0, far = 0, level = 0, touched = Date.now();
  const touch = () => { touched = Date.now(); };
  for (const e of events) addEventListener(e, touch, { passive: true });
  const from = () => { try { const u = new URL(document.referrer); return u.origin === location.origin && u.pathname.endsWith('/for-you/') ? 1 : 0; } catch { return 0; } };
  const reach = (l) => { if (l <= level) return; level = l; const p = profile(); if (p) save(note(p, story, l, today(Date.now()))); if (l === 1) count('open', { f: from() }); if (l === 3) count('read'); };
  const timer = setInterval(() => {
    if (!article.isConnected) { clearInterval(timer); for (const e of events) removeEventListener(e, touch); return; }
    if (document.hidden) return;
    seen++; if (Date.now() - touched < 3e4) read++;
    if (text) { const r = text.getBoundingClientRect(); if (r.height) far = Math.max(far, Math.min(1, (innerHeight - r.top) / r.height)); }
    if (seen >= 10) reach(1);
    if (level && read >= need * 0.5 && far >= 0.6) reach(3); else if (level && read >= need * 0.2) reach(2);
  }, 1000);
  for (const b of article.querySelectorAll('.act button:not(.listen), .act a')) b.addEventListener('click', () => { const p = profile(); if (p) save(noteShare(p, story, today(Date.now()))); });
}

// ---------------------------------------------------------------- listening to a story
// Pause stops the voice and remembers the piece; Resume reads that piece again. The browsers' own pause fails on many phones.
function listen(article) {
  const button = article.querySelector('.listen'), player = article.querySelector('.player'), note = article.querySelector('.listen-note');
  if (!button || !player || !note) return;
  const words = button.dataset, lang = document.documentElement.lang, synth = window.speechSynthesis, Utterance = window.SpeechSynthesisUtterance;
  const tell = (m) => { note.textContent = m || ''; note.hidden = !m; };
  button.hidden = false;
  if (!synth || !Utterance) { button.onclick = () => tell(words.none); return; }
  const toggle = player.querySelector('.toggle'), stopper = player.querySelector('.stop');
  synth.getVoices(); // the list fills in some time after it is first asked for
  // current keeps the utterance alive: a browser that drops it never says it has ended.
  let list = [], at = 0, state = 'off', turn = 0, current = null, voice = null, late = 0, ticking = 0, quiet = 0, way = 0;
  // The headline, the summary, a correction and the story itself. Not captions, the contents list or "Read also" lines.
  const text = () => [...article.querySelectorAll('header h1, header .sum, .fix, .text h2, .text h3, .text p, .text li, .text blockquote, .text tr')]
    .filter((e) => !e.closest('figure, .toc'))
    .map((e) => (e.cells ? [...e.cells].map((c) => c.textContent.trim()).filter(Boolean).join(', ') : e.innerText || e.textContent).trim())
    .filter((s) => !/^(Read also:|यह भी पढ़ें:)/.test(s))
    .flatMap((s) => pieces(s));
  const show = (s) => {
    state = s;
    button.querySelector('span').textContent = s === 'off' ? words.listen : s === 'on' ? words.pause : words.resume;
    toggle.querySelector('span').textContent = s === 'paused' ? words.resume : words.pause;
    player.classList.toggle('held', s === 'paused'); player.hidden = s === 'off'; document.body.classList.toggle('listening', s !== 'off');
    if (s !== 'on') { clearInterval(ticking); clearTimeout(late); }
  };
  // Every callback belongs to one turn, so what a cancelled utterance still reports is ignored.
  // cancel() only when there is something to cancel: some phones drop the speak() that follows an empty one.
  const halt = () => { turn++; clearTimeout(late); if (synth.speaking || synth.pending || synth.paused) synth.cancel(); };
  const stop = () => { halt(); at = 0; show('off'); };
  const pause = () => { halt(); show('paused'); };
  // The reason is shown with the message, so that a reader's screenshot says what the phone did.
  const fail = (why) => { halt(); show(at ? 'paused' : 'off'); way = 0; tell(`${words.fail} (${why})`); note.scrollIntoView?.({ block: 'nearest' }); };
  // Ways to ask for a voice, tried in turn: phones differ in which one they accept.
  const ways = () => [...(voice ? [{ voice, lang: voice.lang.replace('_', '-') }] : []), { lang: lang + '-IN' }, ...(lang === 'en' ? [{ lang: 'en-US' }, {}] : [{ lang: 'hi' }])];
  const next = (mine) => {
    if (mine !== turn) return;
    if (at >= list.length) return stop();
    const u = new Utterance(list[at]), use = ways()[way] || {}, asked = Date.now();
    if (use.voice) u.voice = use.voice;
    if (use.lang) u.lang = use.lang;
    const lost = (why) => {
      if (mine !== turn) return;
      if (way + 1 >= ways().length) return fail(why);
      way++; halt(); const again = turn; setTimeout(() => next(again), 150);
    };
    u.onstart = () => clearTimeout(late);
    u.onend = () => {
      if (mine !== turn) return;
      clearTimeout(late);
      // A broken voice can report the end the moment it is asked, with nothing said.
      if (Date.now() - asked < Math.min(400, list[at].length * 10)) return lost('ended at once');
      at++; next(mine);
    };
    u.onerror = (e) => lost(e?.error || 'error');
    current = u;
    clearTimeout(late); late = setTimeout(() => lost('no start'), 8000); // "speaking" with no start is a stuck engine too
    synth.speak(u);
  };
  const play = () => {
    const voices = synth.getVoices(); voice = pickVoice(voices, lang);
    if (voices.length && !voice) { stop(); tell(words.voice); return; }
    if (!at) list = text();
    halt(); if (synth.paused) synth.resume(); tell(''); quiet = 0; show('on');
    // A locked screen or another app can end the voice without a word. Then show Resume, not a Pause that does nothing.
    clearInterval(ticking); ticking = setInterval(() => { if (!article.isConnected) return stop(); quiet = synth.speaking || synth.pending ? 0 : quiet + 1; if (quiet >= 5) pause(); }, 1000);
    next(turn);
  };
  button.onclick = toggle.onclick = () => (state === 'on' ? pause() : play());
  stopper.onclick = () => { stop(); tell(''); button.focus({ preventScroll: true }); };
  addEventListener('pagehide', () => { if (state !== 'off') stop(); }); // some browsers read on after the page is left
}

// ---------------------------------------------------------------- the For you page
function forYou(box) {
  const q = (s) => box.querySelector(s), feed = q('#feed'), list = (x) => (x || '').split('|').filter(Boolean);
  if (!feed) return;
  const rows = [...feed.children], byId = new Map(rows.map((r) => [r.dataset.id, r]));
  const stories = rows.map((r) => ({ id: r.dataset.id, s: r.dataset.s, t: list(r.dataset.t), g: list(r.dataset.g), at: +r.dataset.at, e: +r.dataset.e }));
  const draw = () => {
    const p = profile(), ids = order(stories, p, chosen(), Date.now()), day = today(Date.now());
    if (p && p.used !== day) { p.used = day; save(p); } // opening this page counts as using it
    for (const r of rows) r.hidden = true;
    for (const id of ids) { const r = byId.get(id); r.hidden = false; feed.append(r); }
    q('#fy-mine').hidden = p?.arm !== 'on'; q('#fy-new').hidden = p?.arm === 'on'; q('#fy-done').hidden = ids.length > 0 || !rows.length;
  };
  addEventListener('pageshow', () => { if (box.isConnected) draw(); });
  document.addEventListener('tks-changed', () => { if (box.isConnected) draw(); });
  draw();
}

// ---------------------------------------------------------------- settings
function settings(box) {
  const all = (s) => [...box.querySelectorAll(s)], one = (s) => box.querySelector(s);
  const theme = (v) => {
    if (v) { keep.set('theme', v); document.documentElement.dataset.theme = v; } else { keep.drop('theme'); delete document.documentElement.dataset.theme; }
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = (v || (m.getAttribute('media').includes('dark') ? 'dark' : 'light')) === 'dark' ? '#000000' : '#f5f5f7';
  };
  const now = {
    theme: () => keep.get('theme') || '', view: () => (keep.get('view') === 'large' ? 'large' : 'small'),
    auto: () => keep.get('auto') !== 'off', fy: fyOn, count: () => !optedOut() && keep.get('nocount') !== '1',
  };
  const set = {
    theme, view: (v) => keep.set('view', v), auto: (on) => keep.set('auto', on ? 'on' : 'off'),
    fy: (on) => { keep.set('fy', on ? 'on' : 'off'); if (on) profile(); else forget(); },
    count: (on) => { if (on) keep.drop('nocount'); else { keep.set('nocount', '1'); keep.drop('seen'); } },
  };
  const paint = () => {
    const mine = chosen();
    for (const g of all('.seg[data-set]')) for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === now[g.dataset.set]()));
    for (const b of all('.switch[data-set]')) b.setAttribute('aria-checked', String(now[b.dataset.set]()));
    for (const b of all('[data-topic]')) b.setAttribute('aria-pressed', String(mine.has(b.dataset.topic)));
  };
  // A change shows on the page behind the panel at once.
  const changed = () => { paint(); document.getElementById('feed')?.classList.toggle('big', now.view() === 'large'); document.dispatchEvent(new CustomEvent('tks-changed')); };
  for (const g of all('.seg[data-set]')) for (const b of g.children) b.onclick = () => { set[g.dataset.set](b.dataset.v); changed(); };
  for (const b of all('.switch[data-set]')) b.onclick = () => { set[b.dataset.set](b.getAttribute('aria-checked') !== 'true'); changed(); };
  for (const b of all('[data-topic]')) b.onclick = () => { const mine = chosen(), k = b.dataset.topic; if (!mine.delete(k)) mine.add(k); if (mine.size) keep.set('topics', [...mine].join(',')); else keep.drop('topics'); changed(); };
  if (optedOut()) { if (one('[data-note="fy"]')) one('[data-note="fy"]').hidden = !!keep.get('fy'); const c = one('[data-set="count"]'); if (c) { c.disabled = true; one('[data-note="count"]').hidden = false; } }
  box.classList.add('ready');
  box.parentElement.addEventListener('toggle', paint);
  paint();
}

// ---------------------------------------------------------------- panels that grow out of their icons
// Menu, search, Settings and More. A second tap on the icon, a tap outside, Escape or the phone's Back button closes them.
const leave = (url) => location.replace(url);
function panels(root) {
  const pops = [...root.querySelectorAll('details.pop')], prefs = root.querySelector('details.prefs');
  let open = null, going = false;
  const push = () => { if (!history.state?.pop) try { history.pushState({ pop: 1 }, ''); } catch { /* a frame that may not */ } };
  // A circle that opens from the middle of the icon until it covers the panel, and back again to close.
  const grow = (d, back) => {
    const panel = d.lastElementChild;
    if (!panel.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const i = d.firstElementChild.getBoundingClientRect(), p = panel.getBoundingClientRect(), x = i.left + i.width / 2 - p.left, y = i.top + i.height / 2 - p.top;
    const at = `at ${x}px ${y}px`, far = Math.ceil(Math.hypot(Math.max(x, p.width - x), Math.max(p.height - y, y)));
    const frames = [{ clipPath: `circle(${i.width / 2}px ${at})`, opacity: 0.3 }, { clipPath: `circle(${far}px ${at})`, opacity: 1 }];
    return panel.animate(back ? frames.reverse() : frames, { duration: back ? 240 : 360, easing: 'cubic-bezier(.3,0,.2,1)', fill: back ? 'forwards' : 'none' });
  };
  const still = (d) => { d.lastElementChild.getAnimations?.().forEach((a) => a.cancel()); d.classList.remove('closing'); };
  const shut = (d, now) => {
    still(d); if (!d.open) return;
    const done = () => { d.open = false; still(d); };
    const a = now ? null : grow(d, true);
    if (a) { d.classList.add('closing'); a.onfinish = done; } else done();
  };
  const show = (d) => {
    if (open && open !== d) shut(open, true);
    still(d); d.open = true; open = d; grow(d, false); push();
    d.querySelector('input[type="search"]')?.focus();
  };
  // back: also remove the history entry that was added when the panel opened
  const hide = (back = true) => {
    const d = open; if (!d) return; open = null; shut(d);
    if (back && history.state?.pop && !going) { going = true; history.back(); }
  };
  for (const d of pops) d.firstElementChild.addEventListener('click', (e) => { e.preventDefault(); if (open === d) hide(); else show(d); });
  root.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (a?.getAttribute('href') === '#settings') { e.preventDefault(); if (prefs) show(prefs); return; }
    if (!open || e.target.closest?.('details.pop > summary')) return;
    if (!open.contains(e.target)) { e.preventDefault(); hide(); return; } // the first tap outside only closes
    // Leaving the page from inside a panel takes the panel's place in history, so one Back returns to where the reader was.
    if (a && history.state?.pop && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); leave(a.href); }
  });
  for (const f of root.querySelectorAll('.find form')) f.addEventListener('submit', (e) => { if (history.state?.pop) { e.preventDefault(); leave(`${f.getAttribute('action')}?q=${encodeURIComponent(f.q.value)}`); } });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { const d = open; hide(); d.firstElementChild.focus(); } });
  addEventListener('popstate', () => { if (going) { going = false; if (open) push(); } else hide(false); });
  addEventListener('pageshow', (e) => { if (e.persisted && open) { shut(open, true); open = null; } });
  if (history.state?.pop) history.replaceState(null, '');
}

function start(root) {
  const $ = (s, r = root) => r.querySelector(s), $$ = (s, r = root) => [...r.querySelectorAll(s)], lang = document.documentElement.lang, still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // "2 hours ago" for the last day, and the New badge for the last six hours
  const ago = new Intl.RelativeTimeFormat(lang + '-IN-u-nu-latn', { numeric: 'always' });
  const times = (r) => { for (const t of $$('time', r)) { const m = Math.round((Date.now() - new Date(t.dateTime)) / 6e4); if (m >= 0 && m < 1440) { t.title ||= t.textContent; t.textContent = m < 60 ? ago.format(-Math.max(1, m), 'minute') : ago.format(-Math.round(m / 60), 'hour'); } } for (const n of $$('.new', r)) n.hidden = Date.now() - new Date(n.dataset.at) > 6 * 36e5; };
  times(root);

  panels(root);

  // top stories: swipe, arrows, and a slow change every 7 seconds that anyone can stop
  const show = $('.show');
  if (show) { const box = $('.slides', show), all = $$('.slide', box), count = $('.count', show), auto = $('.auto', show); let at = 0, on = !still && keep.get('auto') !== 'off', hold = false;
    const go = (i) => { at = (i + all.length) % all.length; box.scrollTo({ left: all[at].offsetLeft - all[0].offsetLeft, behavior: still ? 'auto' : 'smooth' }); mark(); }, mark = () => { count.textContent = lang === 'hi' ? `${all.length} ${show.dataset.of} ${at + 1}` : `${at + 1} ${show.dataset.of} ${all.length}`; };
    const paint = () => { auto.classList.toggle('off', !on); auto.setAttribute('aria-label', on ? auto.dataset.on : auto.dataset.off); };
    if (all.length > 1) { count.hidden = false; $('.ctl', show).hidden = false; mark(); paint(); $('.prev', show).onclick = () => go(at - 1); $('.next', show).onclick = () => go(at + 1); auto.onclick = () => { on = !on; keep.set('auto', on ? 'on' : 'off'); paint(); };
      let wait; box.addEventListener('scroll', () => { clearTimeout(wait); wait = setTimeout(() => { const x = box.scrollLeft + all[0].offsetLeft; at = all.reduce((b, s, i) => (Math.abs(s.offsetLeft - x) < Math.abs(all[b].offsetLeft - x) ? i : b), 0); mark(); }, 120); }, { passive: true });
      document.addEventListener('tks-changed', () => { on = !still && keep.get('auto') !== 'off'; paint(); });
      for (const [a, b] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout'], ['touchstart', 'touchend']]) { show.addEventListener(a, () => { hold = true; }, { passive: true }); show.addEventListener(b, () => { hold = false; }, { passive: true }); }
      const timer = setInterval(() => { if (!show.isConnected) return clearInterval(timer); if (on && !hold && !document.hidden) go(at + 1); }, 7000); } }

  // feed: small or large cards as chosen in Settings, older stories loaded in place
  const feed = $('#feed');
  if (feed) feed.classList.toggle('big', keep.get('view') === 'large');
  let next = $('.older a'), loaded = 0;
  if (feed && next) { const have = new Set($$('h2 a, h3 a').map((a) => a.pathname));
    const load = async () => { const a = next; if (!a || a.dataset.busy) return; a.dataset.busy = '1'; try { const doc = new DOMParser().parseFromString(await (await fetch(a.href)).text(), 'text/html'); const rows = [...doc.querySelectorAll('.big, .mini, .fr')].filter((r) => r.matches('.fr')).filter((r) => !have.has(r.querySelector('h3 a').pathname)); rows.forEach((r) => have.add(r.querySelector('h3 a').pathname)); const add = rows.map((r) => document.importNode(r, true)); add.forEach(times); feed.append(...add); const more = doc.querySelector('.older a'); if (more) { a.href = new URL(more.getAttribute('href'), location.origin); delete a.dataset.busy; } else { a.parentElement.remove(); next = null; } } catch { location.href = a.href; } };
    next.onclick = (e) => { e.preventDefault(); load(); };
    // The first two extra pages load by themselves while scrolling. After that the reader asks, so the end of the page stays within reach.
    if ('IntersectionObserver' in window) new IntersectionObserver((v, o) => { if (!next || loaded > 1) return o.disconnect(); if (v[0].isIntersecting) { loaded++; load(); } }, { rootMargin: '600px' }).observe(next); }

  // the row of sections starts at the one that is open
  const row = $('.sub'), here = row && $('[aria-current]', row); if (here) row.scrollLeft = here.offsetLeft - (row.clientWidth - here.offsetWidth) / 2;

  // trending page: one section at a time
  const filter = $('.filter'); if (filter) for (const b of $$('button', filter)) b.onclick = () => { for (const x of $$('button', filter)) x.setAttribute('aria-pressed', String(x === b)); for (const li of $$('.ranks > li')) li.hidden = !!b.dataset.f && li.dataset.s !== b.dataset.f; };

  // share: the phone's own share sheet, or copy the link
  for (const b of $$('.share')) { b.hidden = false; b.onclick = async () => { const d = { title: b.dataset.title, url: b.dataset.url }; try { if (navigator.share) await navigator.share(d); else { await navigator.clipboard.writeText(d.url); const s = $('span', b), was = s.textContent; s.textContent = b.dataset.done; setTimeout(() => { s.textContent = was; }, 2500); } } catch { /* closed by the reader */ } }; }

  const story = $('article[data-id]'); if (story) { watch(story); listen(story); }
  const fy = $('#fy'); if (fy) forYou(fy);
  const prefs = $('.settings'); if (prefs) settings(prefs);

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
visit();
document.addEventListener('visibilitychange', () => { if (document.hidden && counter()) keep.set('seen', Date.now()); });
start(document);
