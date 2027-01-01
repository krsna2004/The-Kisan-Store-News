import fs from 'node:fs';
const f = JSON.parse(fs.readFileSync('uicheck/feed.json')), S = 'https://news.thekisanstore.in';
const get = async (u) => { const r = await fetch(S + u); if (!r.ok) throw new Error(u + ' ' + r.status); return Buffer.from(await r.arrayBuffer()); };
const q = f.media.flatMap((m) => [800, 1600].map((n) => [m.id, n]));
await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) { const [id, n] = q.pop(); fs.mkdirSync('/tmp/media/' + id, { recursive: true }); try { fs.writeFileSync(`/tmp/media/${id}/${n}.jpg`, await get(`/media/${id}/${n}.jpg`)); } catch (e) { console.log(e.message); } } }));
try { fs.writeFileSync('/tmp/weather.json', await get('/weather.json')); } catch (e) { console.log(e.message); }
