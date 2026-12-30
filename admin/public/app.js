import { request, pictureUrl, ApiError } from './api.js';
import { parse } from './story.js';
import * as seo from './seo.js';

// ---------------------------------------------------------------- small tools
// Every element is made here with text nodes. Nothing in this panel turns text into HTML.
const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !['list', 'type', 'role'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
};
const app = document.getElementById('app');
const show = (...n) => app.replaceChildren(...n);
const when = (t) => (t ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) : '');
let toastTimer; const toast = (t) => { document.querySelector('.toast')?.remove(); const n = h('div', { class: 'toast', role: 'status' }, t); document.body.append(n); clearTimeout(toastTimer); toastTimer = setTimeout(() => n.remove(), 4000); };
const STATUS = { draft: 'Draft', review: 'Waiting for review', scheduled: 'Scheduled', published: 'Live', unpublished: 'Taken down' };
const RIGHTS = { own: 'I took or made it', permission: 'The owner gave permission', press_release: 'Official press picture', creative_commons: 'Creative Commons', public_domain: 'Public domain', ai_generated: 'Made with AI' };
let me = null, sections = [], leave = null;

const field = (label, input, hint) => h('label', { class: 'f' }, label, input, hint && h('small', {}, hint));
const errorBox = () => { const n = h('p', { class: 'msg', role: 'alert', hidden: true }); return { n, set: (t) => { n.textContent = t || ''; n.hidden = !t; } }; };
// Runs a step with the button switched off, and shows what went wrong next to it.
const busy = async (btn, err, fn) => { btn.disabled = true; err?.set(''); try { return await fn(); } catch (e) { if (err) err.set(e.message); else toast(e.message); } finally { btn.disabled = false; } };

function dialog(build, big) {
  return new Promise((done) => {
    const d = h('dialog', { class: big ? 'big' : '' }); const close = (v) => { d.close(); d.remove(); done(v); };
    d.append(build(close)); d.addEventListener('cancel', (e) => { e.preventDefault(); close(null); }); document.body.append(d); d.showModal();
  });
}
const ask = (title, text, yes, cls = 'main') => dialog((close) => h('div', { class: 'in' }, h('h2', {}, title), h('p', {}, text), h('div', { class: 'row' }, h('button', { class: 'btn ' + cls, onclick: () => close(true) }, yes), h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel'))));
const askText = (title, hint, yes, needed) => dialog((close) => { const t = h('textarea', { rows: 4, maxLength: 900 }), e = errorBox(); return h('div', { class: 'in' }, h('h2', {}, title), field(hint, t), e.n, h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => (needed && !t.value.trim() ? e.set('Write a few words first') : close(t.value.trim())) }, yes), h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel'))); });

// ---------------------------------------------------------------- talking to the backend
// If the session ended or a fresh code is needed, ask on top of the page and carry on, so no writing is lost.
async function call(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i > 2 || !['signin', 'fresh'].includes(e.code)) throw e;
      const ok = await dialog((close) => h('div', { class: 'in' }, e.code === 'fresh' ? codeForm(() => close(true), 'Confirm it is you', 'This step needs a new code from your authenticator app.') : signInForm(() => close(true), 'Sign in again', 'Your text is safe on this page.'),
        h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel')));
      if (!ok) throw new ApiError('Not done', 'cancelled', 0);
    }
  }
}
const rpc = (name, body) => call(() => request('POST', '/call/' + name, body));

// ---------------------------------------------------------------- signing in
const gate = (...k) => show(h('main', { class: 'gate stack' }, h('div', { class: 'mark' }), ...k));
function codeForm(done, title, text) {
  const code = h('input', { class: 'code', inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 7, required: true, 'aria-label': '6-digit code' }), e = errorBox(), b = h('button', { class: 'btn main wide' }, 'Confirm');
  setTimeout(() => code.focus(), 50);
  return h('form', { class: 'stack', onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => { try { await request('POST', '/code', { code: code.value }); } catch (x) { code.value = ''; if (x.code === 'signin') setTimeout(start, 1800); throw x; } done(); }); } },
    h('h1', {}, title), h('p', {}, text), code, e.n, b);
}
function signInForm(done, title, text) {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true, value: me?.email || '' }), pass = h('input', { type: 'password', autocomplete: 'current-password', required: true }), e = errorBox(), b = h('button', { class: 'btn main wide' }, 'Continue'), box = h('div', {});
  box.append(h('form', { class: 'stack', onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => {
    await request('POST', '/login', { email: email.value, password: pass.value }); pass.value = '';
    const s = await request('GET', '/state');
    if (s.step === 'enroll') { location.reload(); return; }
    box.replaceChildren(codeForm(done, 'Second step', 'Open your authenticator app and type the 6-digit code.'));
  }); } }, h('h1', {}, title), text && h('p', {}, text), field('Email', email), field('Password', pass), e.n, b));
  return box;
}
function joinScreen(invite) {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true }), p1 = h('input', { type: 'password', autocomplete: 'new-password', minLength: 12, required: true }), p2 = h('input', { type: 'password', autocomplete: 'new-password', required: true }), e = errorBox(), b = h('button', { class: 'btn main wide' }, 'Create my account');
  gate(h('form', { class: 'stack', onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => {
    if (p1.value !== p2.value) throw new Error('The two passwords are different');
    await request('POST', '/join', { invite, email: email.value, password: p1.value }); history.replaceState(null, '', '/'); await start();
  }); } }, h('h1', {}, 'Create your newsroom account'), h('p', {}, 'Use the email this invite was made for.'), field('Email', email), field('Password', p1, 'At least 12 characters. Four random words work well. Don’t reuse one from another site.'), field('Password again', p2), e.n, b));
}
async function enrollScreen() {
  gate(h('h1', {}, 'Set up your second step'), h('p', {}, 'Getting your key…'));
  let k; try { k = await request('POST', '/enroll'); } catch (e) { gate(h('p', { class: 'msg' }, e.message), h('button', { class: 'btn', onclick: start }, 'Try again')); return; }
  gate(h('h1', {}, 'Set up your second step'),
    h('p', {}, 'Install an authenticator app, such as Google Authenticator, on your phone. It makes a new code every 30 seconds, so a stolen password alone opens nothing.'),
    h('a', { class: 'btn main', href: k.uri }, 'Open my authenticator app'),
    h('p', { class: 'hint' }, 'If that does nothing, add a key by hand in the app and paste this:'), h('p', { class: 'secret' }, k.secret),
    h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(k.secret).then(() => toast('Key copied'), () => toast('Press and hold the key to copy it')) }, 'Copy the key'),
    h('details', {}, h('summary', {}, 'On a computer? Scan this with your phone'), h('img', { class: 'qr', alt: 'QR code for your authenticator app', src: 'data:image/svg+xml,' + encodeURIComponent(k.qr.replace(/^data:image\/svg\+xml;utf-8,/, '')) })),
    codeForm(start, 'Then type the code', 'Type the 6 digits that your app shows now.'));
}
export async function start() {
  let s; try { s = await request('GET', '/state'); } catch (e) { gate(h('p', { class: 'msg' }, e.message), h('button', { class: 'btn main', onclick: start }, 'Try again')); return; }
  const invite = location.hash.match(/^#join=([\w-]{40,50})$/)?.[1];
  if (s.step === 'enroll') return enrollScreen();
  if (s.step === 'code') return gate(codeForm(start, 'Second step', 'Open your authenticator app and type the 6-digit code.'), h('button', { class: 'btn', onclick: async () => { await request('POST', '/logout').catch(() => {}); start(); } }, 'Use another account'));
  if (s.step !== 'in') return invite ? joinScreen(invite) : gate(signInForm(start, 'Newsroom sign-in'));
  me = s; const c = await rpc('settings_get'); sections = c.sections; home(c);
}

// ---------------------------------------------------------------- frame
function frame(tab, ...body) {
  const tabs = [['stories', 'Stories'], ['pictures', 'Pictures'], ...(me.role !== 'writer' ? [['front', 'Front page'], ['seo', 'SEO'], ['readers', 'Readers']] : []), ...(me.role === 'owner' ? [['desk', 'AI desk'], ['site', 'Site'], ['people', 'People'], ['safety', 'Safety']] : []), ['account', 'My account']];
  const go = { stories: () => storiesScreen(), pictures: picturesScreen, front: frontScreen, seo: seoScreen, readers: readersScreen, desk: deskScreen, site: siteScreen, people: peopleScreen, safety: safetyScreen, account: accountScreen };
  show(h('header', { class: 'top' }, h('div', { class: 'in' }, h('strong', {}, 'TKS News'), h('button', { class: 'btn small', onclick: () => leaving(async () => { await request('POST', '/logout').catch(() => {}); me = null; start(); }) }, 'Sign out'))),
    h('nav', { class: 'main', 'aria-label': 'Newsroom' }, h('div', { class: 'in' }, tabs.map(([k, t]) => h('button', { 'aria-current': k === tab ? 'page' : null, onclick: () => leaving(go[k]) }, t)))),
    h('main', { class: 'stack' }, body)); app.querySelector('nav [aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); window.scrollTo(0, 0);
}
async function leaving(next) { if (leave && leave() && !(await ask('Leave without saving?', 'Your last changes to this story are not saved.', 'Leave', 'stop'))) return; leave = null; next(); }
window.addEventListener('beforeunload', (e) => { if (leave && leave()) e.preventDefault(); });
const loading = (tab, title) => frame(tab, h('h1', {}, title), h('p', { class: 'hint' }, 'Loading…'));
const guarded = (fn) => async (...a) => { try { await fn(...a); } catch (e) { if (e.code !== 'cancelled') toast(e.message); } };

// ---------------------------------------------------------------- stories
const home = guarded(async (c) => {
  await storiesScreen();
  if (me.role === 'owner' && (!c.last_backup || Date.now() - new Date(c.last_backup) > 7 * 864e5))
    app.querySelector('main').prepend(h('div', { class: 'msg warn row between' }, h('span', {}, c.last_backup ? `Your last backup was on ${when(c.last_backup)}.` : 'You have not downloaded a backup yet.'), h('button', { class: 'btn small', onclick: () => leaving(safetyScreen) }, 'Back up')));
});
const storiesScreen = guarded(async (status = 'all', query = '') => {
  loading('stories', 'Stories');
  const list = h('div', { class: 'list' }), more = h('button', { class: 'btn', hidden: true }, 'Show older'), q = h('input', { type: 'search', placeholder: 'Search headlines', value: query, 'aria-label': 'Search headlines' });
  let last = null;
  const load = async () => {
    const rows = await rpc('article_list', { p_status: status, p_query: query, p_before: last });
    list.append(...rows.map((a) => h('button', { class: 'item ' + a.status, onclick: () => (status === 'trash' ? unbin(a) : editScreen(a.id)) }, h('b', { lang: a.title_hi ? 'hi' : 'en' }, a.title_hi || a.title_en), h('span', { class: 'st' }, a.is_sample ? 'Sample' : STATUS[a.status]),
      h('span', {}, `${sections.find((s) => s.slug === a.section)?.name_en || a.section}, by ${a.author || 'unknown'}${a.changed_since_live ? ', has changes that are not live' : ''}`), h('span', {}, a.status === 'scheduled' ? 'Goes live ' + when(a.publish_at) : when(a.updated_at)))));
    if (!list.children.length) list.append(h('p', { class: 'hint' }, query ? 'No headline matches that.' : status === 'all' ? 'No stories yet. Start with New story.' : 'Nothing here.'));
    last = rows.at(-1)?.updated_at; more.hidden = rows.length < 50;
  };
  more.onclick = () => busy(more, null, load);
  const unbin = async (a) => { if (await ask('Bring this story back?', a.title_hi || a.title_en, 'Bring it back')) { await rpc('article_move', { p_id: a.id, p_version: a.version, p_to: 'untrash' }); storiesScreen(); } };
  await load();
  frame('stories', h('div', { class: 'row between' }, h('h1', {}, 'Stories'), h('button', { class: 'btn main', onclick: () => editScreen(null) }, 'New story')),
    h('div', { class: 'chips' }, [['all', 'All'], ...Object.entries(STATUS), ['trash', 'Bin']].map(([k, t]) => h('button', { 'aria-pressed': String(k === status), onclick: () => storiesScreen(k, query) }, t))),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); storiesScreen(status, q.value); } }, h('div', { class: 'grow' }, q), h('button', { class: 'btn' }, 'Search')), list, more);
});

// Hindi headline to a plain web address, close enough to read.
const TR = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l', 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h', 'ॉ': 'o', 'ऑ': 'o', 'ॅ': 'e' };
export function slugify(t) {
  let out = ''; const s = [...t.normalize('NFC').replace(/[\u200c\u200d\u093c]/g, '')];
  s.forEach((c, i) => { if (TR[c]) { out += TR[c]; if (/[क-ह]/.test(c) && s[i + 1] && /[क-हं]/.test(s[i + 1])) out += 'a'; } else if (/[०-९]/.test(c)) out += '०१२३४५६७८९'.indexOf(c); else if (c !== '्') out += c; });
  return out.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
}

// `change` edits the opened story on the page only. Nothing is saved until the person presses a button.
const editScreen = guarded(async (id, change) => {
  loading('stories', id ? 'Opening story' : 'New story');
  let a = id ? await rpc('article_get', { p_id: id }) : { slug: '', section: sections[0]?.slug, title_hi: '', title_en: '', summary_hi: '', summary_en: '', body_hi: '', body_en: '', hero: null, tags: [], sources: [], breaking: false, is_sample: false, status: 'draft', can_edit: true, revisions: [] };
  const locked = !a.can_edit, wasLive = !!a.publish_at, v = {}, e = errorBox();
  if (change && !locked) change(a);
  let dirty = !!change && !locked, lang = a.title_hi || !a.title_en ? 'hi' : 'en', slugTouched = !!id; leave = () => dirty;
  const touch = () => { dirty = true; state.textContent = 'Not saved'; };
  const inp = (k, tag, o) => (v[k] = h(tag, { value: a[k], disabled: locked, oninput: touch, ...o }));

  const pane = (l) => {
    const hi = l === 'hi', body = inp('body_' + l, 'textarea', { class: 'body', lang: l, maxLength: 60000 }), reading = !!a['body_' + l], prev = h('div', { class: 'card read', lang: l, hidden: !reading }); body.hidden = reading; if (reading) prev.append(...render(a['body_' + l]));
    const wrap = (b, z = b) => () => { const s = body.selectionStart, t = body.value.slice(s, body.selectionEnd) || (hi ? 'शब्द' : 'words'); body.setRangeText(b + t + z, s, body.selectionEnd, 'end'); body.focus(); touch(); };
    const line = (p) => () => { const s = body.value.lastIndexOf('\n', body.selectionStart - 1) + 1; body.setRangeText((s && body.value[s - 2] !== '\n' && !p.startsWith('-') ? '\n' : '') + p, s, s, 'end'); body.focus(); touch(); };
    const table = () => { const s = body.selectionStart; body.setRangeText(hi ? '\n\n| नाम | जानकारी |\n|---|---|\n| एक | दो |\n\n' : '\n\n| Name | Detail |\n|---|---|\n| One | Two |\n\n', s, s, 'end'); body.focus(); touch(); };
    const link = async () => { const u = await askText('Add a link', 'Paste the full address, starting with https://', 'Add', true); if (u) { const s = body.selectionStart, t = body.value.slice(s, body.selectionEnd) || (hi ? 'यहाँ पढ़ें' : 'read here'); body.setRangeText(`[${t}](${u.trim()})`, s, body.selectionEnd, 'end'); touch(); } };
    const pic = async () => { const m = await pickPicture(); if (m) { body.setRangeText(`\n\n![${(hi ? m.alt_hi || m.alt_en : m.alt_en || m.alt_hi).replace(/[\[\]\n]/g, ' ')}](media:${m.id})\n\n`, body.selectionStart, body.selectionEnd, 'end'); touch(); } };
    const flip = () => { prev.hidden = !prev.hidden; body.hidden = !prev.hidden; draw(); prev.replaceChildren(...render(body.value)); }, see = h('button', { type: 'button', class: 'see', onclick: flip }), tools = h('div', { class: 'tools' }), draw = () => { see.textContent = prev.hidden ? 'See how it looks' : 'Edit the text'; tools.classList.toggle('only', !prev.hidden); };
    const box = h('div', { class: 'stack', hidden: l !== lang }, field(hi ? 'शीर्षक (headline in Hindi)' : 'Headline in English', inp('title_' + l, 'input', { maxLength: 200, lang: l, oninput: () => { touch(); if (!slugTouched && (l === 'en' || !v.title_en.value)) v.slug.value = slugify(v['title_' + l].value); } })),
      field(hi ? 'सारांश (summary in Hindi)' : 'Summary in English', inp('summary_' + l, 'textarea', { rows: 3, maxLength: 400, lang: l }), 'One or two sentences. It shows on the front page and in search results.'),
      h('div', { class: 'tight' }, h('strong', {}, hi ? 'पूरी ख़बर (full story in Hindi)' : 'Full story in English'), !locked && (tools.append(see, h('button', { type: 'button', onclick: line('## ') }, 'Heading'), h('button', { type: 'button', onclick: wrap('**') }, 'Bold'), h('button', { type: 'button', onclick: line('- ') }, 'List'), h('button', { type: 'button', onclick: line('> ') }, 'Quote'), h('button', { type: 'button', onclick: link }, 'Link'), h('button', { type: 'button', onclick: table }, 'Table'), h('button', { type: 'button', onclick: pic }, 'Picture')), draw(), tools), body, prev, h('p', { class: 'hint' }, hi ? 'Leave an empty line between paragraphs. A heading “मुख्य बातें” followed by a list makes the yellow box at the top.' : 'Leave an empty line between paragraphs. A heading “Key points” followed by a list makes the yellow box at the top.')));
    box.redraw = () => prev.replaceChildren(...render(body.value)); return box;
  };
  const panes = { hi: pane('hi'), en: pane('en') };
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, ['hi', 'en'].map((l) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(l === lang), onclick: (ev) => { lang = l; for (const k of ['hi', 'en']) panes[k].hidden = k !== l; for (const b of tabs.children) b.setAttribute('aria-selected', String(b === ev.target)); } }, l === 'hi' ? 'हिन्दी' : 'English')));

  let hero = a.hero; const heroBox = h('div', { class: 'tight' });
  const drawHero = () => heroBox.replaceChildren(...[hero && h('img', { class: 'hero', src: pictureUrl(hero), alt: '' }), !locked && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: async () => { const m = await pickPicture(); if (m) { hero = m.id; touch(); drawHero(); } } }, hero ? 'Change' : 'Choose a picture'), hero && h('button', { type: 'button', class: 'btn small', onclick: () => { hero = null; touch(); drawHero(); } }, 'Remove'))].filter(Boolean)); drawHero();
  const srcBox = h('div', { class: 'tight' });
  const srcRow = (s = { title: '', url: '' }) => srcBox.append(h('div', { class: 'tight src' }, h('input', { placeholder: 'Who said it, e.g. PIB', value: s.title, maxLength: 160, disabled: locked, oninput: touch, 'aria-label': 'Source name' }), h('input', { placeholder: 'https://', type: 'url', value: s.url, maxLength: 490, disabled: locked, oninput: touch, 'aria-label': 'Source address' })));
  a.sources.forEach(srcRow); if (!locked && !a.sources.length) srcRow();
  const side = h('div', { class: 'stack' },
    a.review_note && h('div', { class: 'msg warn' }, h('strong', {}, 'Note from the editor: '), a.review_note),
    h('div', { class: 'card stack' }, field('Section', inp('section', 'select', { oninput: null, onchange: touch, value: undefined }), null), h('div', { class: 'tight' }, h('strong', {}, 'Main picture'), heroBox),
      h('div', { class: 'tight' }, h('strong', {}, 'Sources'), h('p', { class: 'hint' }, 'Where the facts come from. Readers see this list, and a story cannot go live without one.'), srcBox, !locked && h('button', { type: 'button', class: 'btn small', onclick: () => srcRow() }, 'Add a source'))),
    h('div', { class: 'card stack' }, field('Tags', inp('tags', 'input', { value: a.tags.join(', ') }), 'Up to 8, with commas between them'), field('Web address', inp('slug', 'input', { disabled: locked || wasLive, maxLength: 90, oninput: () => { slugTouched = true; touch(); } }), wasLive ? 'Fixed, because the story has been scheduled or published' : 'Small English letters, numbers and hyphens'),
      h('label', { class: 'c' }, inp('breaking', 'input', { type: 'checkbox', checked: a.breaking, value: 'on', onchange: touch }), h('span', {}, 'Breaking news')), h('label', { class: 'c' }, inp('is_sample', 'input', { type: 'checkbox', checked: a.is_sample, value: 'on', onchange: touch }), h('span', {}, 'Practice story ', h('small', { class: 'hint' }, 'It can never go live')))),
    me.role !== 'writer' && googleCheck(() => ({ ...a, ...collect() })),
    a.revisions.length > 0 && h('details', { class: 'card' }, h('summary', {}, 'Earlier versions'), h('div', { class: 'tight' }, a.revisions.map((r) => h('div', { class: 'row between' }, h('span', { class: 'hint' }, `${when(r.at)}, ${r.by || 'unknown'}, ${r.action === 'save' ? 'saved' : r.action}`), !locked && r.action === 'save' && h('button', { type: 'button', class: 'btn small', onclick: guarded(async () => { const s = await rpc('revision_get', { p_id: r.id }); if (await ask('Bring back this version?', 'It replaces the text on this page. Nothing changes on the site until you save and publish.', 'Bring it back')) { for (const k of ['title_hi', 'title_en', 'summary_hi', 'summary_en', 'body_hi', 'body_en']) v[k].value = s[k]; for (const k of ['hi', 'en']) panes[k].redraw(); hero = s.hero; drawHero(); touch(); } }) }, 'Use'))))));
  v.section.append(...sections.filter((s) => s.active || s.slug === a.section).map((s) => h('option', { value: s.slug, selected: s.slug === a.section }, `${s.name_hi} (${s.name_en})`)));

  const collect = () => ({ slug: v.slug.value.trim() || slugify(v.title_en.value || v.title_hi.value) || 'story-' + Date.now().toString(36), section: v.section.value, ...Object.fromEntries(['title_hi', 'title_en', 'summary_hi', 'summary_en', 'body_hi', 'body_en'].map((k) => [k, v[k].value])), hero,
    tags: v.tags.value.split(/[,،]/).map((t) => t.trim()).filter(Boolean), sources: [...srcBox.children].map((r) => ({ title: r.children[0].value.trim(), url: r.children[1].value.trim() })).filter((s) => s.title || s.url), breaking: v.breaking.checked, is_sample: v.is_sample.checked });
  const save = async () => { const r = await rpc('article_save', { p_id: a.id || null, p_version: a.version || null, p: collect() }); a = { ...a, ...r }; v.slug.value = r.slug; dirty = false; state.textContent = 'Saved ' + when(r.updated_at); return r; };
  const move = async (to, opts = {}) => { if (dirty || !a.id) await save(); await rpc('article_move', { p_id: a.id, p_version: a.version, p_to: to, p_opts: opts }); dirty = false; };
  const act = (label, cls, fn, said) => { const b = h('button', { class: 'btn ' + cls, onclick: () => busy(b, e, async () => { try { if ((await fn()) === false) return; if (said) { toast(said); editScreen(a.id); } } catch (x) { if (x.code !== 'cancelled') throw x; } }) }, label); return b; };
  const editor = me.role !== 'writer', state = h('span', { class: 'state', role: 'status' }, id ? `${a.is_sample ? 'Sample' : STATUS[a.status]}${a.status === 'scheduled' ? ' for ' + when(a.publish_at) : ''}${a.changed_since_live ? '. Your changes are not live yet' : ''}` : 'New'); if (dirty) state.textContent = 'Not saved';
  const goes = me.instant ? 'It should reach the site in a few minutes.' : 'It reaches the site at the next update, usually within half an hour.';
  const publish = async () => {
    if (dirty || !a.id) await save();
    const plan = await dialog((close) => { const t = h('input', { type: 'datetime-local' }), hi = h('input', { maxLength: 480, lang: 'hi' }), en = h('input', { maxLength: 480 }), er = errorBox(), live = a.live && a.status === 'published';
      const names = [a.title_hi && a.summary_hi && a.body_hi && 'Hindi', a.title_en && a.summary_en && a.body_en && 'English'].filter(Boolean);
      return h('div', { class: 'in' }, h('h2', {}, live ? 'Update the live story?' : 'Publish this story?'), h('p', {}, h('strong', {}, a.title_hi || a.title_en)), h('p', {}, names.length ? `Readers will see it in ${names.join(' and ')}. ${goes}` : 'Neither language is complete yet. Each needs a headline, a summary and the full story.'),
        live ? h('div', { class: 'stack' }, field('What was corrected, in Hindi', hi, 'Only if you fixed a mistake. Readers see this note.'), field('What was corrected, in English', en)) : field('Publish later (optional)', t, 'India time. Leave empty to publish now.'), er.n,
        h('div', { class: 'row' }, h('button', { class: 'btn go', disabled: !names.length, onclick: () => { if (t.value && new Date(t.value + ':00+05:30') < Date.now()) return er.set('That time has passed'); close({ ...(t.value ? { publish_at: new Date(t.value + ':00+05:30').toISOString() } : {}), correction_hi: hi.value, correction_en: en.value }); } }, live ? 'Update' : 'Publish'), h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel'))); });
    if (!plan) return false; await move('publish', plan);
  };
  const buttons = locked ? [] : [act('Save', a.id ? '' : 'main', save, null),
    !editor && a.status === 'draft' && act('Send for review', 'main', () => move('review'), 'Sent for review'),
    editor && a.status === 'review' && act('Send back', '', async () => { const n = await askText('Send back to the writer', 'What should they change?', 'Send back', true); if (n === null) return false; await move('draft', { note: n }); }, 'Sent back'),
    editor && act(a.live && a.status === 'published' ? 'Update live story' : 'Publish', 'go', publish, 'Done. ' + goes),
    editor && a.live && act('Take down', 'stop', async () => { const n = await askText('Take this story down?', 'Why? This stays in your records. Readers will no longer find the page.', 'Take down', true); if (n === null) return false; await move('unpublish', { note: n }); }, 'Taken down. ' + goes),
    a.id && !a.live && act('Bin', 'stop', async () => { if (!(await ask('Move to the bin?', 'You can bring it back from Stories, Bin.', 'Move to bin', 'stop'))) return false; await move('trash'); dirty = false; storiesScreen(); return false; })];
  frame('stories', h('div', { class: 'row between' }, h('h1', {}, id ? 'Edit story' : 'New story'), h('button', { class: 'btn small', onclick: () => leaving(() => storiesScreen()) }, 'All stories')), e.n,
    h('div', { class: 'edit' }, h('div', { class: 'stack' }, tabs, panes.hi, panes.en), side), h('div', { class: 'bar' }, h('div', { class: 'in' }, state, buttons)));
});
const nodes = (list) => list.map((n) => (typeof n === 'string' ? n : n.t === 'br' ? h('br') : n.t === 'a' ? h('a', { href: n.href, target: '_blank', rel: 'noopener noreferrer' }, nodes(n.c)) : h(n.t === 'b' ? 'strong' : 'em', {}, nodes(n.c))));
const render = (src) => parse(src).map((b) => (b.t === 'hr' ? h('hr') : b.t === 'img' ? h('img', { src: pictureUrl(b.id), alt: b.alt }) : b.t === 'quote' ? h('blockquote', {}, nodes(b.c)) : b.rows ? h('div', { class: 'scroll' }, h('table', {}, b.rows.map((row, i) => h('tr', {}, row.map((c) => h(i ? 'td' : 'th', {}, nodes(c))))))) : b.items ? h(b.t, {}, b.items.map((i) => h('li', {}, nodes(i)))) : h(b.t, {}, nodes(b.c))));

// ---------------------------------------------------------------- pictures
// Redraws the picture at two sizes. That drops the camera's location and other hidden data before it leaves the phone.
async function shrink(file, max) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, max / bmp.width, 4000 / bmp.height), c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); return { bytes: bare(new Uint8Array(await blob.arrayBuffer())), width: c.width, height: c.height };
}
export function bare(b) { // removes every note some browsers add to a JPEG
  const keep = [b.subarray(0, 2)]; let i = 2;
  while (b[i] === 0xff && b[i + 1] !== 0xda) { const n = 2 + ((b[i + 2] << 8) | b[i + 3]), t = b[i + 1]; if (!(t >= 0xe1 && t <= 0xef) && t !== 0xfe) keep.push(b.subarray(i, i + n)); i += n; }
  keep.push(b.subarray(i)); const out = new Uint8Array(keep.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of keep) { out.set(x, o); o += x.length; } return out;
}
const addPicture = () => dialog((close) => {
  const file = h('input', { type: 'file', accept: 'image/*', required: true }), hi = h('input', { lang: 'hi', maxLength: 300 }), en = h('input', { maxLength: 300 }), credit = h('input', { required: true, maxLength: 160 }), url = h('input', { type: 'url', maxLength: 490, placeholder: 'https://' }), e = errorBox(), b = h('button', { class: 'btn main' }, 'Add picture');
  const rights = h('select', { required: true }, h('option', { value: '' }, 'Choose one'), Object.entries(RIGHTS).filter(([k]) => k !== 'ai_generated').map(([k, t]) => h('option', { value: k }, t)));
  return h('form', { onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => {
    if (!hi.value.trim() && !en.value.trim()) throw new Error('Describe the picture in at least one language');
    if (['creative_commons', 'public_domain'].includes(rights.value) && !url.value) throw new Error('Paste the page where this free picture came from');
    let big, small; try { big = await shrink(file.files[0], 1600); small = await shrink(file.files[0], 800); } catch { throw new Error('This phone could not open that picture. Try a JPG or PNG'); }
    if (big.width < 200) throw new Error('That picture is too small'); const id = crypto.randomUUID();
    await call(() => request('PUT', `/media/${id}/1600.jpg`, null, big.bytes)); await call(() => request('PUT', `/media/${id}/800.jpg`, null, small.bytes));
    close(await rpc('media_add', { p: { id, width: big.width, height: big.height, bytes: big.bytes.length, alt_hi: hi.value, alt_en: en.value, credit: credit.value, rights: rights.value, source_url: url.value } }));
  }); } }, h('h2', {}, 'Add a picture'), field('Picture', file), field('What it shows, in Hindi', hi, 'Read aloud to people who cannot see it'), field('What it shows, in English', en), field('Credit', credit, 'The photographer or the office that released it'), field('Why may we use it?', rights, 'Pictures from other news sites or Google are not free to use.'), field('Page it came from', url), e.n, h('div', { class: 'row' }, b, h('button', { type: 'button', class: 'btn', onclick: () => close(null) }, 'Cancel')));
});
const caption = (m) => h('div', {}, h('span', {}, m.alt_en || m.alt_hi), h('span', { class: 'hint' }, `${m.credit}. ${RIGHTS[m.rights]}`));
const pickPicture = async () => { const rows = await rpc('media_list'); return dialog((close) => h('div', { class: 'in' }, h('div', { class: 'row between' }, h('h2', {}, 'Choose a picture'), h('button', { class: 'btn small', onclick: () => close(null) }, 'Close')), h('button', { class: 'btn main', onclick: async () => { const m = await addPicture(); if (m) close(m); } }, 'Add a new picture'), h('div', { class: 'pics' }, rows.map((m) => h('button', { class: 'pic', onclick: () => close(m) }, h('img', { src: pictureUrl(m.id), alt: '', loading: 'lazy' }), caption(m))))), true); };
const picturesScreen = guarded(async () => {
  loading('pictures', 'Pictures'); const rows = await rpc('media_list');
  frame('pictures', h('div', { class: 'row between' }, h('h1', {}, 'Pictures'), h('button', { class: 'btn main', onclick: guarded(async () => { if (await addPicture()) picturesScreen(); }) }, 'Add picture')), rows.length ? h('div', { class: 'pics' }, rows.map((m) => { const c = caption(m); c.append(h('button', { class: 'btn small stop', onclick: guarded(async () => { if (await ask('Remove this picture?', 'It leaves the library. Stories that are live keep theirs.', 'Remove', 'stop')) { await rpc('media_remove', { p_id: m.id }); picturesScreen(); } }) }, 'Remove')); return h('div', { class: 'pic' }, h('img', { src: pictureUrl(m.id), alt: m.alt_en || m.alt_hi, loading: 'lazy' }), c); })) : h('p', { class: 'hint' }, 'No pictures yet.'));
});

// ---------------------------------------------------------------- front page
const FRONT = [['top', 'Top stories', 8, 'The big moving pictures at the top. Stories with a picture look best.'], ['trending', 'Trending', 20, 'The numbered list. The first five show on the front page, all of them on the Trending page.']];
const frontScreen = guarded(async () => {
  loading('front', 'Front page'); const c = await rpc('front_get'), live = new Map(c.live.map((a) => [a.slug, a])), pick = { top: c.top.filter((s) => live.has(s)), trending: c.trending.filter((s) => live.has(s)) }, e = errorBox();
  let dirty = false; leave = () => dirty; const name = (s) => live.get(s).title_hi || live.get(s).title_en;
  const boxes = FRONT.map(([k, title, max, hint]) => {
    const list = h('ol', { class: 'order' }), n = h('span', { class: 'hint' }), add = h('button', { class: 'btn', onclick: async () => { const s = await choose(k); if (s) { pick[k].push(s); change(); } } }, 'Add a story');
    const change = () => { dirty = true; draw(); }, swap = (i, j) => { const a = pick[k]; [a[i], a[j]] = [a[j], a[i]]; change(); };
    const draw = () => { n.textContent = `${pick[k].length} of ${max}`; add.disabled = pick[k].length >= max;
      list.replaceChildren(...(pick[k].length ? pick[k].map((s, i) => h('li', {}, h('b', { lang: live.get(s).title_hi ? 'hi' : 'en' }, name(s)), h('div', { class: 'row' }, h('button', { class: 'btn small', disabled: i === 0, 'aria-label': 'Move up: ' + name(s), onclick: () => swap(i, i - 1) }, 'Up'), h('button', { class: 'btn small', disabled: i === pick[k].length - 1, 'aria-label': 'Move down: ' + name(s), onclick: () => swap(i, i + 1) }, 'Down'), h('button', { class: 'btn small stop', 'aria-label': 'Remove: ' + name(s), onclick: () => { pick[k].splice(i, 1); change(); } }, 'Remove')))) : [h('li', { class: 'none' }, k === 'top' ? 'Nothing chosen, so the site shows breaking and newest stories.' : 'Nothing chosen, so readers see “Latest” here in place of “Trending”.')])); };
    draw(); return h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, title), n), h('p', { class: 'hint' }, hint), list, add);
  });
  const choose = (k) => dialog((close) => { const q = h('input', { type: 'search', placeholder: 'Search headlines', 'aria-label': 'Search headlines' }), out = h('div', { class: 'list' });
    const draw = () => { const w = q.value.trim().toLowerCase(), rows = c.live.filter((a) => !pick[k].includes(a.slug) && (a.title_hi + ' ' + a.title_en).toLowerCase().includes(w)).slice(0, 40); out.replaceChildren(...(rows.length ? rows.map((a) => h('button', { class: 'item published', onclick: () => close(a.slug) }, h('b', { lang: a.title_hi ? 'hi' : 'en' }, a.title_hi || a.title_en), h('span', { class: 'st' }, a.hero ? '' : 'No picture'), h('span', {}, sections.find((s) => s.slug === a.section)?.name_en || a.section), h('span', {}, when(a.published_at)))) : [h('p', { class: 'hint' }, 'No live story matches.')])); };
    q.oninput = draw; draw(); return h('div', { class: 'in' }, h('div', { class: 'row between' }, h('h2', {}, 'Add a live story'), h('button', { class: 'btn small', onclick: () => close(null) }, 'Close')), q, out); }, true);
  const b = h('button', { class: 'btn main', onclick: () => busy(b, e, async () => { await rpc('front_save', { p: pick }); dirty = false; toast('Saved. Readers see it after the next update.'); }) }, 'Save front page');
  frame('front', h('div', { class: 'row between' }, h('h1', {}, 'Front page'), b), e.n, h('div', { class: 'two' }, boxes));
});

// ---------------------------------------------------------------- readers
const readersScreen = guarded(async () => {
  loading('readers', 'Readers');
  const { rows } = await call(() => request('GET', '/readers'));
  const sum = (k, arm, day) => rows.reduce((n, r) => n + (r.k === k && (!arm || r.arm === arm) && (!day || r.day === day) ? r.n : 0), 0);
  const share = (a, b) => (b ? Math.round((a * 100) / b) + '%' : '–'), per = (a, b) => (b ? (a / b).toFixed(1) : '–'), back = (arm, day) => sum('back_day', arm, day) + sum('back_week', arm, day);
  const table = (head, body) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, body.map((r) => h('tr', {}, r.map((x) => h('td', {}, String(x))))))));
  const line = (name, arm, day) => { const v = sum('visits', arm, day); return [name, v, share(back(arm, day), v), sum('opens', arm, day), sum('reads', arm, day), per(sum('opens', arm, day), v)]; };
  const COLS = ['Visits', 'Back within 7 days', 'Stories opened', 'Read through', 'Opened per visit'], days = [...new Set(rows.map((r) => r.day))];
  frame('readers', h('h1', {}, 'Readers'), h('p', { class: 'hint' }, 'The last 30 days. Totals only: nothing here says who anyone is.'),
    !rows.length ? h('p', { class: 'hint' }, 'No visits counted yet.') : [
      h('section', { class: 'stack' }, h('h2', {}, 'Is For you helping?'), table(['Readers', ...COLS], [line('For you on', 'on'), line('Turned on, shown newest (test)', 'hold'), line('Not turned on', 'off'), line('Everyone')]),
        h('p', { class: 'hint' }, 'Compare the first two rows. Wait until each has a few hundred visits.')),
      h('section', { class: 'stack' }, h('h2', {}, 'By day'), table(['Day', ...COLS], days.map((d) => line(d, null, d))))]);
});

// ---------------------------------------------------------------- SEO
// Reads the live stories and says what would help readers find them on Google. Nothing changes until someone presses a button.
const seoRead = new Map(); let seoLive = null, seoPics = new Map();
const allPublished = async () => { const out = []; for (let before = null; out.length < 2000; ) { const rows = await rpc('article_list', { p_status: 'published', p_before: before }); out.push(...rows); if (rows.length < 50) break; before = rows.at(-1).updated_at; } return out.sort((a, b) => String(b.publish_at).localeCompare(String(a.publish_at))); };
const liveStories = async () => { const [rows, pics] = await Promise.all([allPublished(), rpc('media_list')]); seoPics = new Map(pics.map((m) => [m.id, m])); return (seoLive = rows.filter((a) => a.live && !a.is_sample)); };
const readStory = async (a) => { const k = a.id + '|' + a.version; if (!seoRead.has(k)) seoRead.set(k, await rpc('article_get', { p_id: a.id })); return seoRead.get(k); };
const seoGet = (path) => call(() => request('GET', '/seo' + path));
const nice = (n) => new Intl.NumberFormat('en-IN').format(Math.round(n)), headline = (a) => h('b', { lang: a.title_hi ? 'hi' : 'en' }, a.title_hi || a.title_en);
const count = (f) => { const x = f.filter((y) => y.level === 'fix').length, t = f.length - x; return !f.length ? 'Good' : [x && `${x} to fix`, t && `${t} ${t === 1 ? 'tip' : 'tips'}`].filter(Boolean).join(', '); };
// A finding with the button that takes the person to the place where it can be put right.
const doIt = (a) => (a.id ? h('button', { type: 'button', class: 'btn small', onclick: () => editScreen(a.id) }, 'Open the story') : null);
const finding = (f, button) => h('li', { class: f.level }, h('div', {}, h('span', { class: 'lv' }, f.level === 'fix' ? 'Fix' : 'Tip'), h('strong', {}, f.text)), h('p', {}, f.how), button);
const snippet = (a, l) => h('div', { class: 'snip', lang: l }, h('small', {}, `TKS News, ${seo.address(a.slug || '…', l).replace('https://', '')}`), h('b', {}, seo.cut(a['title_' + l], 60)), h('span', {}, seo.cut(a['summary_' + l], 155)));
function googleCheck(now) {
  const box = h('div', { class: 'stack' }), run = guarded(async () => { box.replaceChildren(h('p', { class: 'hint' }, 'Checking…')); if (!seoLive) await liveStories(); const a = now(), f = seo.check(a, { all: seoLive, pics: seoPics });
    box.replaceChildren(...['hi', 'en'].filter((l) => a['title_' + l]).map((l) => snippet(a, l)), f.length ? h('ul', { class: 'finds' }, f.map((x) => finding(x))) : h('p', { class: 'msg ok' }, 'Nothing to improve.'), h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: run }, 'Check again'))); });
  const d = h('details', { class: 'card' }, h('summary', {}, 'Google check'), box); d.addEventListener('toggle', () => { if (d.open) run(); }); return d;
}

// One press: every tip that rewriting can mend (headline, summary, tags) is rewritten, checked and put live, one story
// at a time. It lists what changed, with a way to take each change back.
const FIELD = { title_hi: 'Hindi headline', title_en: 'English headline', summary_hi: 'Hindi summary', summary_en: 'English summary', tags: 'Tags' };
const shown = (v) => (Array.isArray(v) ? v.join(', ') : v);
async function undo(a, done) {
  const s = await rpc('article_get', { p_id: a.id });
  if (s.version !== done.version) throw new Error('This story has changed since. Open it and use Earlier versions');
  const p = Object.fromEntries(['slug', 'section', 'title_hi', 'title_en', 'summary_hi', 'summary_en', 'body_hi', 'body_en', 'hero', 'tags', 'sources', 'breaking', 'is_sample'].map((k) => [k, s[k]]));
  for (const c of done.changed) p[c.field] = c.was;
  const saved = await rpc('article_save', { p_id: a.id, p_version: s.version, p });
  await rpc('article_move', { p_id: a.id, p_version: saved.version, p_to: 'publish', p_opts: {} });
}
const keySteps = () => [h('p', {}, 'Auto fix needs a free Gemini key. You do this once:'), h('ol', {}, ['In Google AI Studio (aistudio.google.com/apikey), press Create API key and copy it.', 'In Cloudflare, open Workers & Pages, kisan-store-news-admin, Settings, Variables and Secrets.', 'Add a variable of the type Secret, name it GEMINI_KEY, paste the key and deploy.', 'Come back here and press Auto fix.'].map((t) => h('li', {}, t))), h('p', { class: 'hint' }, 'Never send the key in a chat or a mail.')];
// The person ticks the stories. Finding them only reads this site's own database; Gemini is asked for the ticked ones
// only, one story at a time, and each row then shows what happened.
const tipped = (a) => [...new Set(seo.check(a).filter((f) => f.field).map((f) => FIELD[f.field]))];
function autoFix() {
  const list = h('div', {}), say = h('p', { class: 'hint', role: 'status' }), e = errorBox(), wait = (ms) => new Promise((z) => setTimeout(z, ms));
  let rows = [], running = false, stop = false;
  const picked = () => rows.filter((r) => r.box.checked && !r.done);
  const go = h('button', { type: 'button', class: 'btn main' }, 'Fix ticked'), halt = h('button', { type: 'button', class: 'btn', hidden: true }, 'Stop');
  const every = h('button', { type: 'button', class: 'btn small' }, 'Tick all'), bar = h('div', { class: 'row', hidden: true }, go, halt, every);
  const tally = () => { const n = picked().length, open = rows.filter((r) => !r.done); go.textContent = n ? `Fix ${n} ticked` : 'Fix ticked'; go.disabled = running || !n; every.disabled = running || !open.length; every.textContent = open.length && n === open.length ? 'Untick all' : 'Tick all'; for (const r of rows) r.box.disabled = running || r.done; };
  const row = (a) => { const r = { a, done: false, box: h('input', { type: 'checkbox', onchange: () => tally() }), out: h('div', { class: 'tight' }) };
    r.el = h('div', { class: 'pickrow' }, h('label', { class: 'pick' }, r.box, h('span', {}, headline(a), h('span', { class: 'hint' }, `To fix: ${tipped(a).join(', ')}`))), r.out); return r; };
  const openIt = (a) => h('button', { type: 'button', class: 'btn small', onclick: () => editScreen(a.id) }, 'Open the story');

  const find = async () => {
    list.replaceChildren(); rows = []; bar.hidden = true; say.textContent = 'Reading your stories…';
    const all = await liveStories(), full = [];
    for (let i = 0; i < all.length; i += 5) { full.push(...(await Promise.all(all.slice(i, i + 5).map(readStory)))); if (!list.isConnected) return; say.textContent = `Reading your stories, ${full.length} of ${all.length}`; }
    const some = full.filter((a) => tipped(a).length), held = some.filter((a) => a.changed_since_live);
    rows = some.filter((a) => !a.changed_since_live).map(row);
    list.replaceChildren(...rows.map((r) => r.el), ...held.map((a) => h('div', { class: 'pickrow' }, headline(a), h('p', { class: 'hint' }, 'It has changes that are not live yet. Open it and press Update live story first.'), h('div', {}, openIt(a)))));
    bar.hidden = !rows.length;
    say.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'story' : 'stories'} can be fixed. Tick the ones you want.` : 'Nothing here can be fixed by rewriting. Any tip left below needs a new fact, a source, a photo or your choice.';
    tally();
  };

  const fix = async () => {
    const todo = picked(); let fixed = 0, left = 0, done = 0, ended = '';
    for (const r of todo) {
      if (stop || !list.isConnected) break;
      let res = null;
      for (let tries = 0; !res && !ended; tries++) {
        say.textContent = `Fixing ${done + 1} of ${todo.length}. Keep this page open`;
        r.out.replaceChildren(h('p', { class: 'hint' }, 'Asking Gemini…'));
        try { res = await call(() => request('POST', '/seo/fix', { id: r.a.id })); } catch (x) {
          if (x.code === 'nokey') { r.out.replaceChildren(...keySteps()); say.textContent = ''; return; }
          if ((x.code === 'limit' && tries < 2) || (x.code === 'busy' && tries < 1)) {
            say.textContent = x.code === 'limit' ? 'Waiting a minute for the free Gemini limit…' : 'Gemini is busy. Trying once more in half a minute…';
            await wait(x.code === 'limit' ? 65_000 : 30_000); if (!list.isConnected) return; if (stop) break; continue;
          }
          if (['limit', 'busy', 'key', 'cancelled'].includes(x.code)) ended = x.message; else res = { failed: x.message };
        }
      }
      if (!res) { r.out.replaceChildren(h('p', { class: 'hint' }, 'Not done. It stays ticked.')); break; }
      done++; r.box.checked = false;
      const why = res.failed || res.skipped, refused = res.refused || [], out = [];
      if (res.changed?.length) {
        fixed++; r.done = true;
        const b = h('button', { type: 'button', class: 'btn small', onclick: () => busy(b, e, async () => { await undo(r.a, res); b.textContent = 'Taken back'; b.onclick = null; }) }, 'Undo');
        out.push(...res.changed.map((c) => h('p', {}, h('strong', {}, FIELD[c.field] + ': '), h('s', { class: 'hint' }, shown(c.was)), ' ', shown(c.now))), h('div', {}, b));
      }
      if (why || refused.length) { left++; out.push(h('p', { class: 'hint' }, why ? `Left as it was: ${why}.` : `Left as it was: ${refused.map(([k, w]) => `${FIELD[k]} (${w})`).join(', ')}.`), h('div', {}, openIt(r.a))); }
      r.out.replaceChildren(...out);
    }
    if (!list.isConnected) return;
    const sum = `${fixed} ${fixed === 1 ? 'story' : 'stories'} fixed and updating on the site.${left ? ` ${left} had something left as it was.` : ''}`;
    say.textContent = ended ? `${sum} Stopped: ${ended}. The rest stay ticked, so press Fix again later.` : stop ? `${sum} You stopped it.` : sum;
  };

  const b = h('button', { type: 'button', class: 'btn', onclick: () => busy(b, e, async () => { await find(); b.textContent = 'Read again'; }) }, 'Show stories to fix');
  go.onclick = async () => { running = true; stop = false; halt.hidden = false; halt.disabled = false; b.disabled = true; tally(); await busy(go, e, fix); running = false; halt.hidden = true; b.disabled = false; tally(); };
  halt.onclick = () => { stop = true; halt.disabled = true; say.textContent = 'Stopping after this story…'; };
  every.onclick = () => { const on = every.textContent === 'Tick all'; for (const r of rows) if (!r.done) r.box.checked = on; tally(); };
  return h('section', { class: 'card stack' }, h('h2', {}, 'Auto fix'), h('p', { class: 'hint' }, 'Tick the stories you want. Gemini rewrites their headlines, summaries or tags, and they go live. You see every change and can undo it. Listing the stories does not use Gemini.'), h('div', {}, b), e.n, say, bar, list);
}
const seoScreen = guarded(async (many = 20) => {
  loading('seo', 'SEO'); const all = await liveStories(), part = all.slice(0, many), full = [], wait = app.querySelector('main .hint');
  for (let i = 0; i < part.length; i += 5) { full.push(...(await Promise.all(part.slice(i, i + 5).map(readStory)))); if (wait?.isConnected) wait.textContent = `Reading your stories, ${full.length} of ${part.length}`; }
  if (wait && !wait.isConnected) return;   // the person has moved on to another page
  const found = new Map(full.map((a) => [a.slug, seo.check(a, { all, pics: seoPics })])), todo = h('div', { class: 'stack' }), nums = h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'Asking Google…')), site = h('div', {}, h('p', { class: 'hint' }, 'Looking at your site…'));
  const drawJobs = (g) => { const js = seo.jobs(full, found, g); todo.replaceChildren(js.length ? h('ol', { class: 'order' }, js.map((j) => h('li', {}, headline(j.a), h('span', {}, j.text), h('p', { class: 'hint' }, j.how), h('div', { class: 'row' }, doIt(j.a), h('button', { class: 'btn small', onclick: () => seoStory(j.a, found.get(j.a.slug), g) }, 'See everything'))))) : h('p', { class: 'msg ok' }, full.length ? 'Nothing needs you today.' : 'Your live stories will be checked here.')); };
  let google = null; drawJobs(null);
  frame('seo', h('h1', {}, 'SEO'),
    autoFix(),
    h('section', { class: 'card stack' }, h('h2', {}, 'Do these first'), todo),
    h('section', { class: 'card stack' }, h('h2', {}, 'Fixed by itself'), h('ul', { class: 'ticks' }, ['A story page links to another story on the same subject, when there is a clear one.', 'A new AI story is sent back to its writer to fix the headline, summary or tags before it goes out.', 'The sitemaps, topic pages and labels for Google are rebuilt with the site.'].map((t) => h('li', { class: 'ok' }, t)))),
    h('section', { class: 'card stack' }, h('h2', {}, 'Your numbers on Google'), nums),
    h('section', { class: 'card stack' }, h('h2', {}, 'Can Google find your site?'), site),
    h('section', { class: 'stack' }, h('div', { class: 'row between' }, h('h2', {}, 'Your live stories'), h('span', { class: 'hint' }, `${full.length} checked`)), h('div', { class: 'list' }, full.map((a) => { const f = found.get(a.slug); return h('button', { class: 'item ' + (!f.length ? 'published' : f[0].level === 'fix' ? 'unpublished' : 'review'), onclick: () => seoStory(a, f, google) }, headline(a), h('span', { class: 'st' }, count(f)), h('span', {}, sections.find((s) => s.slug === a.section)?.name_en || a.section), h('span', {}, when(a.publish_at))); })), all.length > part.length && h('div', {}, h('button', { class: 'btn', onclick: () => seoScreen(many + 20) }, 'Check older stories'))));
  seoGet('/live').then((s) => site.replaceChildren(!s.reached ? h('p', { class: 'msg warn' }, 'Your site did not answer just now. Try again in a minute.') : h('ul', { class: 'ticks' }, siteLines(s, full).map(([ok, t]) => h('li', { class: ok ? 'ok' : 'bad' }, t)))), (e) => site.replaceChildren(h('p', { class: 'msg' }, e.message)));
  seoGet('/google').then((g) => { if (g.connected) { google = g; drawJobs(g); } nums.replaceChildren(...numbers(g, all)); }, (e) => nums.replaceChildren(...(e.code === 'connect' ? joinGoogle(e.message) : [h('p', { class: 'msg' }, e.message)])));
});
function joinGoogle(why) {
  const said = h('p', { class: 'hint', role: 'status' }), e = errorBox(), b = h('button', { class: 'btn main', onclick: () => busy(b, e, async () => {
    said.textContent = ''; const r = await call(() => request('POST', '/seo/connect'));
    if (r.done) { toast('Connected to Google'); seoScreen(); } else said.textContent = 'Google’s code is on its way to your site. That can take half an hour. Come back then and press Connect once more.';
  }) }, 'Connect');
  return [h('p', {}, why + '.'), me.role === 'owner' ? h('div', {}, b) : h('p', { class: 'hint' }, 'An owner can connect it here.'), e.n, said];
}
const siteLines = (s, full) => { const old = (a) => Date.now() - new Date(a.publish_at) > 36e5, day2 = (a) => Date.now() - new Date(a.publish_at) < 47 * 36e5, out = full.filter((a) => old(a) && !s.listed.includes(a.slug)), late = full.filter((a) => old(a) && day2(a) && !s.fresh.includes(a.slug));
  return [[s.robots, s.robots ? 'Google may read the whole site' : 'The site tells Google to stay out'], [s.sitemap && !out.length, !s.sitemap ? 'The list of pages for Google is missing' : out.length ? `${out.length} live ${out.length === 1 ? 'story is' : 'stories are'} missing from the list of pages for Google` : `The list of pages for Google has all ${full.length} checked stories`],
    [s.news && !late.length, !s.news ? 'The list for Google News is missing' : late.length ? `${late.length} new ${late.length === 1 ? 'story is' : 'stories are'} missing from the list for Google News` : 'The list for Google News is up to date']]; };
const numbers = (g, all) => {
  if (!g.connected) return [h('p', {}, 'Not connected yet. Once Google Search Console is connected, this shows what people searched for, how often Google showed your stories and how many people opened them.'), h('p', { class: 'hint' }, 'The checks on this page work without it.')];
  const t = seo.totals(g.days, g.from), disc = g.discover.reduce((n, r) => n + r.impressions, 0), was = (n) => (t.before.shown ? `${n} in the 28 days before` : ''), tile = (n, name, more) => h('div', {}, h('b', {}, n), h('span', {}, name), more && h('small', {}, more)), title = (u) => { const a = all.find((x) => x.slug === seo.slugOf(u)); return a ? a.title_hi || a.title_en : u.replace('https://news.thekisanstore.in', ''); };
  const table = (name, head, rows) => h('div', { class: 'tight' }, h('h3', {}, name), rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, head.map((x) => h('th', {}, x))), rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, x)))))) : h('p', { class: 'hint' }, 'Nothing yet.')), words = new Map();
  for (const r of g.queries) { const w = words.get(r.keys[1]) || { shown: 0, clicks: 0, p: 0 }; w.shown += r.impressions; w.clicks += r.clicks; w.p += r.position * r.impressions; words.set(r.keys[1], w); }
  return [h('p', { class: 'hint' }, 'The last 28 days that Google has counted. It runs about three days behind.'), h('div', { class: 'nums' }, tile(nice(t.now.shown), 'times shown in search', was(nice(t.before.shown))), tile(nice(t.now.clicks), 'opened from search', was(nice(t.before.clicks))), tile(t.now.place ? t.now.place.toFixed(1) : '–', 'average place, 1 is the top', t.before.place && was(t.before.place.toFixed(1))), tile(nice(disc), 'times shown in Discover')),
    table('What people searched for', ['Search', 'Shown', 'Opened', 'Place'], [...words].sort((a, b) => b[1].shown - a[1].shown).slice(0, 10).map(([k, w]) => [k, nice(w.shown), nice(w.clicks), (w.p / Math.max(1, w.shown)).toFixed(0)])),
    table('Pages Google shows most', ['Page', 'Shown', 'Opened'], [...g.pages].sort((a, b) => b.impressions - a.impressions).slice(0, 10).map((r) => [title(r.keys[0]), nice(r.impressions), nice(r.clicks)]))];
};
const seoStory = guarded(async (a, f, google) => {
  const page = h('div', {}, h('p', { class: 'hint' }, 'Opening the live page…')), said = (google?.queries || []).filter((r) => seo.slugOf(r.keys[0]) === a.slug).sort((x, y) => y.impressions - x.impressions).slice(0, 8);
  frame('seo', h('div', { class: 'row between' }, h('h1', {}, 'Story check'), h('button', { class: 'btn small', onclick: () => seoScreen() }, 'Back to SEO')), h('h2', { lang: a.title_hi ? 'hi' : 'en' }, a.title_hi || a.title_en), a.changed_since_live && h('p', { class: 'msg warn' }, 'This story has changes that are not live yet. The check reads the changed text.'),
    h('section', { class: 'card stack' }, h('h2', {}, 'What to improve'), f.length ? h('ul', { class: 'finds' }, f.map((x) => finding(x, x === f[0] ? doIt(a) : null))) : h('p', { class: 'msg ok' }, 'Nothing to improve. This story has what Google and readers need.')),
    h('section', { class: 'card stack' }, h('h2', {}, 'About how it looks on Google'), ['hi', 'en'].filter((l) => a['title_' + l]).map((l) => snippet(a, l)), h('p', { class: 'hint' }, 'Google chooses the final words itself and may use others.')),
    h('section', { class: 'card stack' }, h('h2', {}, 'The live page'), page),
    google && h('section', { class: 'card stack' }, h('h2', {}, 'Searches that show this story'), said.length ? h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['Search', 'Shown', 'Opened', 'Place'].map((t) => h('th', {}, t))), said.map((r) => h('tr', {}, [r.keys[1], nice(r.impressions), nice(r.clicks), r.position.toFixed(0)].map((t) => h('td', {}, t)))))) : h('p', { class: 'hint' }, 'None yet.')));
  const lines = (await seoGet('/page/' + a.slug)).data.filter((p) => a['title_' + p.l] && a['summary_' + p.l] && a['body_' + p.l]).map((p) => { const L = seo.LANG[p.l], bad = !p.status ? 'did not answer just now' : p.status !== 200 ? 'is not on the site yet' : p.hidden ? 'tells Google to stay out' : !p.address ? 'does not name its own address' : !p.label ? 'has no news label for Google' : null; return [!bad, bad ? `The ${L} page ${bad}` : `The ${L} page opens and is ready for Google`]; });
  const list = h('ul', { class: 'ticks' }, lines.map(([ok, t]) => h('li', { class: ok ? 'ok' : 'bad' }, t))); page.replaceChildren(list);
  if (google) for (const r of (await seoGet('/inspect/' + a.slug)).data || []) list.append(h('li', { class: r.in ? 'ok' : 'wait' }, r.in ? `${seo.LANG[r.l]}: in Google${r.seen ? `, last read ${when(r.seen)}` : ''}` : `${seo.LANG[r.l]}: not in Google yet${r.says ? ` (Google says: ${r.says})` : ''}`));
});

// ---------------------------------------------------------------- the AI desk
const KIND = { published: 'Published', held: 'Kept for you', skipped: 'Skipped', error: 'Stopped', idle: 'Nothing new' };
const deskScreen = guarded(async () => {
  loading('desk', 'AI desk'); const d = await call(() => request('GET', '/desk')), e = errorBox();
  const set = async (x, said) => { await call(() => request('POST', '/desk', x)); toast(said); deskScreen(); }, waiting = d.ready.length;
  const flip = h('button', { class: 'btn ' + (d.on ? 'stop' : 'go') }, d.on ? 'Turn off' : 'Turn on');
  flip.onclick = () => busy(flip, e, async () => { try {
    if (d.on) return await set({ on: false }, 'The AI desk is off. Nothing more goes out.');
    if (!(await ask('Turn on the AI desk?', `AI will write stories and publish them on your site without asking you first.${waiting ? ` The ${waiting} finished ${waiting === 1 ? 'story' : 'stories'} listed on this page ${waiting === 1 ? 'goes' : 'go'} out at the next run.` : ''} You can turn it off here at any time.`, 'Turn on', 'go'))) return;
    await set({ on: true, publish: true }, 'The AI desk is on.');
  } catch (x) { if (x.code !== 'cancelled') throw x; } });
  const n = h('select', { onchange: guarded(async () => set({ per_day: Number(n.value) }, 'Saved')) }, [1, 2, 3, 4, 5, 6].map((i) => h('option', { value: i, selected: i === d.per_day }, `Up to ${i} a day`)));
  const auto = h('input', { type: 'checkbox', checked: d.publish, onchange: guarded(async () => { try { await call(() => request('POST', '/desk', { publish: auto.checked })); toast(auto.checked ? 'Stories go out by themselves' : 'Stories wait for you as drafts'); } catch (x) { auto.checked = !auto.checked; throw x; } }) });
  frame('desk', h('h1', {}, 'AI desk'),
    h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, d.on ? 'It is on' : 'It is off'), flip), e.n,
      h('p', {}, 'While it is on, stories that Gemini writes in Google Antigravity are checked against their sources and published. A story that fails a check stays in your drafts with a note.'),
      h('p', { class: 'hint' }, 'It leaves out elections, religion, crime, deaths, health advice and share tips. The last check uses the free daily allowance of your Cloudflare account.')),
    h('div', { class: 'card stack' }, field('New stories', n, 'The most the daily run may publish. It writes as many as its message asks for. Stories you ask Antigravity for yourself go out at once, with no number a day'), h('label', { class: 'c' }, auto, h('span', {}, 'Publish without asking me ', h('small', { class: 'hint' }, 'Untick to keep them as drafts')))),
    waiting > 0 && h('div', { class: 'card stack' }, h('h2', {}, d.on ? 'Going out at the next run' : 'Finished and waiting'), h('div', { class: 'list' }, d.ready.map((a) => h('button', { class: 'item draft', onclick: () => editScreen(a.id) }, h('b', { lang: 'hi' }, a.title_hi || a.title_en))))),
    h('div', { class: 'card stack' }, h('h2', {}, 'What it did'), d.log.length ? h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['When', 'Result', 'Story', 'Why'].map((t) => h('th', {}, t))), d.log.map((x) => h('tr', {}, [when(x.at), KIND[x.kind] || x.kind, x.title, x.reason].map((t) => h('td', {}, t)))))) : h('p', { class: 'hint' }, 'Nothing yet.')));
});

// ---------------------------------------------------------------- owner screens
const siteScreen = guarded(async () => {
  loading('site', 'Site'); const c = await rpc('settings_get'), s = c.settings, v = {}, e = errorBox();
  const L = [['site_name', 'Site name'], ['tagline_hi', 'Line under the name, in Hindi'], ['tagline_en', 'Line under the name, in English'], ['publisher_name', 'Publisher', 'The person or business that runs this site. Every story shows this name as its writer'], ['contact_email', 'Contact email'], ['postal_address', 'Postal address', 'Shown on the contact page'], ['grievance_officer', 'Grievance officer', 'India’s IT Rules, 2021 ask news publishers to name a person in India who answers complaints'], ['grievance_email', 'Email for complaints'], ['about_hi', 'About us, in Hindi'], ['about_en', 'About us, in English']];
  const b = h('button', { class: 'btn main' }, 'Save'), secs = h('div', { class: 'list' }, c.sections.map((x) => { const hi = h('input', { value: x.name_hi, 'aria-label': 'Hindi name' }), en = h('input', { value: x.name_en, 'aria-label': 'English name' }), on = h('input', { type: 'checkbox', checked: x.active }), sv = h('button', { class: 'btn small' }, 'Save'); sv.onclick = () => busy(sv, null, async () => { await rpc('section_save', { p_slug: x.slug, p: { name_hi: hi.value, name_en: en.value, position: x.position, active: on.checked } }); sections = (await rpc('settings_get')).sections; toast('Section saved'); }); return h('div', { class: 'card row' }, h('div', { class: 'grow' }, hi), h('div', { class: 'grow' }, en), h('label', { class: 'c' }, on, 'Show'), sv); }));
  frame('site', h('h1', {}, 'Site'), h('form', { class: 'card stack', onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => { await rpc('settings_save', { p: Object.fromEntries(L.map(([k]) => [k, v[k].value])) }); toast('Saved. Readers see it after the next update.'); }); } }, L.map(([k, t, hint]) => field(t, (v[k] = h(/about|address/.test(k) ? 'textarea' : 'input', { value: s[k] || '', maxLength: 3000 })), hint)), e.n, b), h('h2', {}, 'Sections'), secs);
});
const peopleScreen = guarded(async () => {
  loading('people', 'People'); const rows = await rpc('staff_list'), ROLE = { writer: 'Writer', editor: 'Editor', owner: 'Owner' };
  const roles = (r) => h('select', {}, Object.entries(ROLE).map(([k, t]) => h('option', { value: k, selected: k === r }, t)));
  const invite = guarded(async (pre) => { const r = await dialog((close) => { const em = h('input', { type: 'email', required: true, value: pre?.email || '', readOnly: !!pre }), n = h('input', { required: true, maxLength: 80, value: pre?.name_en || '' }), ro = roles(pre?.role || 'writer'), e = errorBox(), b = h('button', { class: 'btn main' }, 'Make invite link'); return h('form', { onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => close(await rpc('staff_invite', { p_email: em.value, p_name: n.value, p_role: ro.value }))); } }, h('h2', {}, 'Invite a person'), field('Email', em), field('Name', n, 'Shown in this panel only. Stories carry the publisher’s name'), field('Role', ro, 'Writers draft and send for review. Editors also publish. Owners control everything.'), e.n, h('div', { class: 'row' }, b, h('button', { type: 'button', class: 'btn', onclick: () => close(null) }, 'Cancel'))); });
    if (!r) return; const link = `${location.origin}/#join=${r.token}`; await dialog((close) => h('div', { class: 'in' }, h('h2', {}, 'Invite link'), h('p', {}, `Send this to ${r.email} yourself. It works once, only for that email, for 48 hours. It is not shown again.`), h('p', { class: 'secret' }, link), h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => navigator.clipboard.writeText(link).then(() => toast('Copied')) }, 'Copy'), h('button', { class: 'btn', onclick: () => close(true) }, 'Done')))); peopleScreen(); });
  frame('people', h('div', { class: 'row between' }, h('h1', {}, 'People'), h('button', { class: 'btn main', onclick: () => invite() }, 'Invite')), h('div', { class: 'list' }, rows.map((p) => { const ro = roles(p.role), set = (x) => rpc('staff_set', { p_id: p.id, p: x }); ro.onchange = guarded(async () => { try { await set({ role: ro.value }); toast('Role changed'); } finally { peopleScreen(); } });
    return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('strong', {}, p.name_en), h('span', { class: 'hint' }, !p.active ? 'Switched off' : !p.joined ? 'Invited, not joined' : p.second_step ? 'Second step on' : 'Second step not set up')), h('p', { class: 'hint' }, `${p.email}. ${p.last_sign_in ? 'Last sign-in ' + when(p.last_sign_in) : 'Never signed in'}`), h('div', { class: 'row' }, h('div', { class: 'grow' }, ro),
      h('button', { class: 'btn small', onclick: guarded(async () => { if (p.active && !(await ask('Switch this person off?', 'They are signed out at once and cannot come back until you switch them on.', 'Switch off', 'stop'))) return; await set({ active: !p.active }); peopleScreen(); }) }, p.active ? 'Switch off' : 'Switch on'), p.email !== me.email && h('button', { class: 'btn small', onclick: guarded(async () => { if (p.joined) { if (!(await ask('Reset this account?', 'For a lost phone or password. Their old sign-in stops working and you make a new invite.', 'Reset', 'stop'))) return; await set({ reset: true }); } await invite(p); }) }, p.joined ? 'Reset sign-in' : 'New invite link'))); })));
});
const b64 = (u) => { let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
const save = (name, text) => { const a = h('a', { download: name, href: URL.createObjectURL(new Blob([text], { type: 'application/json' })) }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const safetyScreen = guarded(async () => {
  loading('safety', 'Safety'); const [log, sec, chk] = await Promise.all([rpc('audit_list'), call(() => request('GET', '/security')), rpc('audit_check')]), back = h('button', { class: 'btn main' }, 'Download a backup');
  const withPics = h('input', { type: 'checkbox', checked: true });
  back.onclick = () => busy(back, null, guarded(async () => {
    const d = await rpc('backup_make'); d.files = {};
    if (withPics.checked) for (const [i, m] of d.media.entries()) { back.textContent = `Picture ${i + 1} of ${d.media.length}`; d.files[m.id] = {}; for (const n of [1600, 800]) { const r = await fetch(pictureUrl(m.id, n)); if (r.ok) d.files[m.id][n] = b64(new Uint8Array(await r.arrayBuffer())); } }
    save(`newsroom-${new Date().toISOString().slice(0, 10)}.backup.json`, JSON.stringify(d)); back.textContent = 'Download a backup'; toast('Backup downloaded. Keep a copy off this phone, such as in your Drive.'); }));
  const agent = (u) => (/Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Other');
  const bad = sec.events.filter((x) => x.kind !== 'signed in');
  frame('safety', h('h1', {}, 'Safety'), bad.some((x) => /correct password/.test(x.kind)) && h('p', { class: 'msg' }, 'Someone typed a correct password and then a wrong code. If it was not you or your staff, change that password now.'),
    h('div', { class: 'card stack' }, h('h2', {}, 'Backup'), h('p', {}, 'The free database keeps no backups. This file holds every story, version, setting and record, so download one each week. It holds staff emails and unpublished stories, so keep it private.'), h('label', { class: 'c' }, withPics, 'Include the pictures'), h('div', {}, back)),
    h('div', { class: 'card stack' }, h('h2', {}, 'Signed in now'), h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['Who', 'Device', 'Network', 'Last used'].map((t) => h('th', {}, t))), sec.sessions.map((s) => h('tr', {}, [s.email, agent(s.agent), s.net, when(s.seen)].map((t) => h('td', {}, t)))))), h('div', {}, h('button', { class: 'btn stop', onclick: guarded(async () => { if (await ask('Sign out everywhere?', 'This ends your own sign-in on every device, this one too.', 'Sign out everywhere', 'stop')) { await request('POST', '/logout?everywhere'); start(); } }) }, 'Sign me out everywhere'))),
    h('div', { class: 'card stack' }, h('h2', {}, 'Failed sign-ins'), bad.length ? h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['When', 'What', 'Email typed', 'Network'].map((t) => h('th', {}, t))), bad.slice(0, 40).map((x) => h('tr', {}, [when(x.at), x.kind, x.email, x.net].map((t) => h('td', {}, t)))))) : h('p', { class: 'hint' }, 'None recorded.')),
    h('div', { class: 'card stack' }, h('h2', {}, 'Record of actions'), h('p', { class: chk.first_bad ? 'msg' : 'msg ok' }, chk.first_bad ? `Entry ${chk.first_bad} was changed outside the newsroom. Someone may have your database password.` : `All ${chk.entries} entries are intact.`), h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, ['When', 'Who', 'What', 'On'].map((t) => h('th', {}, t))), log.map((x) => h('tr', {}, [when(x.at), x.actor_name, x.action.replace('.', ' '), x.target].map((t) => h('td', {}, t))))))));
});
const accountScreen = guarded(async () => {
  const now = h('input', { type: 'password', autocomplete: 'current-password', required: true }), n1 = h('input', { type: 'password', autocomplete: 'new-password', required: true, minLength: 12 }), n2 = h('input', { type: 'password', autocomplete: 'new-password', required: true }), e = errorBox(), b = h('button', { class: 'btn main' }, 'Change password');
  frame('account', h('h1', {}, 'My account'), h('p', {}, `${me.name}, ${me.email}. Role: ${me.role}.`), h('form', { class: 'card stack', onsubmit: (ev) => { ev.preventDefault(); busy(b, e, async () => { if (n1.value !== n2.value) throw new Error('The two new passwords are different'); await call(() => request('POST', '/password', { now: now.value, next: n1.value })); now.value = n1.value = n2.value = ''; toast('Password changed. Other devices are signed out.'); }); } }, h('h2', {}, 'Change password'), field('Current password', now), field('New password', n1, 'At least 12 characters'), field('New password again', n2), e.n, h('div', {}, b)));
});

if (!window.__noStart) start();
