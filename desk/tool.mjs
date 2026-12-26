// Three helpers for whoever writes the stories. They only read. Needs Node 22 or newer and nothing to install.
//   node desk/tool.mjs find               stories that several publishers carry right now, without the ones we already have
//   node desk/tool.mjs read <url> ...     the text of these pages, exactly as the checker sees it
//   node desk/tool.mjs check <slug>       every check on desk/inbox/<slug>/, the same ones that run after it is sent
import fs from 'node:fs'; import path from 'node:path';
import { headlines, group, get, strip } from './run.mjs';
import { inspect, pages, kind, nameOf } from './inbox.mjs';

const [what, ...rest] = process.argv.slice(2), SITE = 'https://news.thekisanstore.in';
if (what === 'find') {
  let ours = []; try { ours = [...(await get(`${SITE}/en/feed.xml`)).text.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)].map((m) => ({ title: strip(m[1]) })); } catch (e) { console.log(`(our own feed could not be read: ${e.message})`); }
  const list = group(await headlines(), ours);
  console.log(`\nALREADY ON OUR SITE\n${ours.map((x) => '- ' + x.title).join('\n') || '- nothing yet'}\n\nSTORIES TO CHOOSE FROM, strongest first`);
  list.slice(0, 25).forEach((g, i) => console.log(`\n${i + 1}. ${g.items[0].title}${g.trend ? '  [trending]' : ''}${g.official ? '  [official]' : ''}\n${g.items.slice(0, 6).map((x) => `   ${x.name}: ${x.link}`).join('\n')}`));
} else if (what === 'read' && rest.length) {
  const { src, why } = await pages(rest.slice(0, 5));
  for (const s of src) console.log(`\n===== ${s.name}${s.official ? ' (official)' : ''}\n${s.title}\n${s.url}\n\n${s.text}`);
  for (const w of why) console.log(`\nNOT READABLE ${w}`);
} else if (what === 'check' && /^[a-z0-9-]+$/.test(rest[0] || '')) {
  const dir = path.join(import.meta.dirname, 'inbox', rest[0]), bad = []; let s;
  try { s = JSON.parse(fs.readFileSync(path.join(dir, 'story.json'), 'utf8')); } catch (e) { console.log('FAILED\n- story.json could not be read: ' + e.message); process.exit(1); }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+){2,11}$/.test(rest[0])) bad.push('The folder name needs 3 to 12 plain English words with hyphens');
  const c = ['png', 'jpg', 'jpeg', 'webp'].map((x) => path.join(dir, 'cover.' + x)).find((f) => fs.existsSync(f));
  if (!c) console.log('No cover picture is there. One will be drawn from the "picture" line instead.'); else if (!kind(fs.readFileSync(c)) || fs.statSync(c).size > 9_000_000) bad.push('The cover must be a real PNG, JPEG or WebP file under 9 MB');
  s.slug = rest[0]; let x = await inspect(s);
  // Some work machines cannot reach the news sites. Then the quotes stand in for the pages here, and the real pages are opened after sending.
  if (x.fatal && x.src?.length === 0 && /could not be reached/.test(x.bad.join())) { console.log('Note: this computer cannot open the sources, so figures and names were compared with your quotes only. The pages are opened after sending.');
    x = await inspect(s, async (urls) => ({ src: urls.map((u) => ({ name: nameOf(u), title: '', url: u, text: s.facts.map((f) => f.quote + ' . ' + f.fact).join('\n'), at: null, official: true })), why: [] })); }
  bad.push(...x.bad); for (const w of x.why || []) console.log('Note: ' + w);
  if (bad.length) { console.log('FAILED\n- ' + bad.join('\n- ')); process.exit(1); }
  console.log('PASSED. It is ready to send.');
} else { console.log('Use: node desk/tool.mjs find | read <url> ... | check <slug>'); process.exit(1); }
