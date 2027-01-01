// Makes one self-contained file that shows the public site and a demo of the admin panel, for a private look before going live.
//   node site/build.mjs --feed samples/feed.json --media samples/media --out dist --samples && node tools/preview.mjs preview/index.html
import fs from 'node:fs'; import path from 'node:path';
const R = path.join(import.meta.dirname, '..'), D = R + '/dist', rd = (f) => fs.readFileSync(path.join(R, f), 'utf8'), b64 = (f) => fs.readFileSync(f).toString('base64');
const feed = JSON.parse(rd('samples/feed.json')), pics = Object.fromEntries(feed.media.map((m) => [m.id, `data:image/jpeg;base64,${b64(`${R}/samples/media/${m.id}/800.jpg`)}`])), pages = {};
const MARK = `data:image/svg+xml;base64,${b64(R + '/site/static/icon.svg')}`; // the logo
for (const f of fs.readdirSync(D, { recursive: true }).filter((x) => x.endsWith('index.html'))) { const t = fs.readFileSync(`${D}/${f}`, 'utf8'); pages['/' + f.slice(0, -10)] = { l: t.match(/<html lang="(\w+)"/)[1], c: t.match(/<body class="([^"]*)"/)[1], b: t.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].replace(/<p class="samplebar">.*?<\/p>/, '').replace(/ srcset="[^"]*"| sizes="[^"]*"/g, '').replace(/src="\/media\/([0-9a-f-]+)\/800\.jpg"/g, 'data-pic="$1"').replace(/src="\/static\/icon\.svg[^"]*"/g, `src="${MARK}"`) }; }
const find = { hi: JSON.parse(fs.readFileSync(D + '/search.json')), en: JSON.parse(fs.readFileSync(D + '/en/search.json')) };
const css = rd('site/style.css').replace(/url\(\/static\/fonts\/([\w-]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(`${R}/site/static/fonts/${f}`)})`);
const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export /gm, ''), j = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const search = rd('site/search.js').replace(/\(await \(await fetch\(out\.dataset\.index\)\)\.json\(\)\)/, 'FIND').replace('location.search', 'QUERY');
const site = (strip(rd('site/rank.js')) + strip(rd('site/listen.js')) + rd('site/site.js')).replace('await (await fetch(box.dataset.src)).json()', 'WX').replace(/\nstart\(document\);\s*$/, '\n');
// The demo always gives For you, never the comparison group.
const demoSite = site.replace("Math.random() < 0.1 ? 'hold' : 'on'", "'on'").replace('const leave = (url) => location.replace(url);', 'const leave = () => {};'); // the preview follows links itself
if (!demoSite.includes("const leave = () => {};") || demoSite.includes('0.1 ?')) throw new Error('a script changed: update this file');
if (!search.includes('FIND') || !search.includes('QUERY') || !site.includes('w = WX') || site.includes('start(document)')) throw new Error('a script changed: update this file');
const wx = fs.existsSync(D + '/weather.json') ? JSON.parse(fs.readFileSync(D + '/weather.json')) : null;
const out = process.argv[2]; fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `<!DOCTYPE html>
<html lang="hi"><head><meta charset="utf-8"><title>TKS News preview</title>
<meta name="claude:search" content="Preview of a Hindi and English news website and its admin panel. Switch between the public site, with sections, stories and search, and a working demo of the newsroom where stories are written and published. A portal layout with moving top stories, a numbered trending list, a feed, weather and sections. All stories are samples.">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<script>${rd('site/theme.js')}</script><style id="css-site">${css}</style><style id="css-panel" media="not all">${rd('admin/public/app.css')}</style>
<style>#pv{position:sticky;top:0;z-index:30;display:flex;gap:6px;align-items:center;background:#17181c;color:#fff;padding:6px 10px;font:600 15px/1.3 system-ui,sans-serif}#pv span{flex:1;min-width:0;font-weight:400}#pv button{font:inherit;min-height:40px;padding:0 14px;border:0;background:#3b3d45;color:#fff;cursor:pointer}#pv button[aria-pressed=true]{background:#ffd23f;color:#17181c}#pv{min-height:52px}#site .bar{top:52px}@media(min-width:68rem){#site .mast{top:52px}}#panel header.top{position:static}</style></head>
<body><div id="pv"><span id="pvt">नमूना ख़बरें। Sample stories only.</span><button id="go-site" aria-pressed="true">Public site</button><button id="go-panel" aria-pressed="false">Admin panel</button></div>
<div id="site"></div><div id="panel" hidden><div id="app"></div></div>
<script>window.DEMO=${j(feed)};window.DEMO_PICS=${j(pics)};window.PAGES=${j(pages)};window.FINDS=${j(find)};window.WX=${j(wx)};</script>
<script>{
const site=document.getElementById('site'),names=Object.keys(PAGES);let q='';
const draw=()=>{const n=names[+(location.hash.match(/^#page-(\\d+)$/)||[])[1]]||'/',p=PAGES[n];document.documentElement.lang=p.l;site.className=p.c;const view=document.createElement('div');view.innerHTML=p.b;site.replaceChildren(view);site.querySelectorAll('[data-pic]').forEach(i=>{i.src=DEMO_PICS[i.dataset.pic]});start(view);if(n.endsWith('/search/'))runSearch(FINDS[p.l],q);scrollTo(0,0)};
const go=u=>{const [p,s]=u.split('?');if(!PAGES[p])return false;q=s?'?'+s:'';const h='#page-'+names.indexOf(p);if(location.hash===h)draw();else location.hash=h;return true};
site.addEventListener('click',e=>{const a=e.target.closest('a');if(!a)return;const u=a.getAttribute('href');if(!u)return;if(u.startsWith('/')){e.preventDefault();go(u)}else if(u[0]==='#')e.preventDefault()});
site.addEventListener('submit',e=>{e.preventDefault();const f=e.target;if(f.matches('.pill')&&!f.q.id)go(f.getAttribute('action')+'?q='+encodeURIComponent(f.q.value))});addEventListener('hashchange',draw);
${demoSite}
function runSearch(FIND,QUERY){${search}}
const swap=p=>{document.getElementById('css-site').media=p?'not all':'all';document.getElementById('css-panel').media=p?'all':'not all';site.hidden=p;document.getElementById('panel').hidden=!p;document.getElementById('go-site').setAttribute('aria-pressed',!p);document.getElementById('go-panel').setAttribute('aria-pressed',p);document.getElementById('pvt').textContent=p?'Demo. Numbers are made up, nothing is saved.':'नमूना ख़बरें। Sample stories only.';document.documentElement.lang=p?'en':'hi';scrollTo(0,0)};
document.getElementById('go-site').onclick=()=>swap(false);document.getElementById('go-panel').onclick=()=>swap(true);draw();
}</script>
<script type="module">
${rd('tools/demo-api.js')}
${strip(rd('admin/public/story.js'))}
const seo = (() => {${strip(rd('admin/public/seo.js'))}
return { ${[...rd('admin/public/seo.js').matchAll(/^export (?:const|function) (\w+)/gm)].map((m) => m[1]).join(', ')} }; })();
${strip(rd('admin/public/report.js'))}
${strip(rd('admin/public/app.js')).replace("'/logo.svg'", `'${MARK}'`)}
</script></body></html>`);
console.log(out, (fs.statSync(out).size / 1e6).toFixed(2) + ' MB', Object.keys(pages).length + ' pages');
