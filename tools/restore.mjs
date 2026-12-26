// Puts a backup from the admin panel into a new, empty newsroom.
//   node tools/restore.mjs newsroom-2026-12-26.backup.json
// 1. It writes restore.sql. Run that in the Supabase SQL editor of the new project, after the files in supabase/migrations.
// 2. If the backup holds pictures and SUPABASE_URL and SUPABASE_SERVICE_KEY are set in your terminal, it uploads them.
import fs from 'node:fs'; import crypto from 'node:crypto';
const b = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), { files = {}, ...data } = b;
if (b.format !== 'kisan-store-news-backup/1') throw new Error('This is not a newsroom backup');
const tag = '$b' + crypto.randomBytes(8).toString('hex') + '$', json = JSON.stringify(data); if (json.includes(tag)) throw new Error('try again');
fs.writeFileSync('restore.sql', `select news.backup_restore(${tag}${json}${tag}::jsonb);\n`, { mode: 0o600 });
console.log(`restore.sql written: ${data.articles.length} stories, ${data.media.length} pictures listed.`);
const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: key } = process.env; let n = 0;
if (url && key) for (const [id, sizes] of Object.entries(files)) for (const [size, b64] of Object.entries(sizes)) {
  if (!/^[0-9a-f-]{36}$/.test(id) || !['1600', '800'].includes(size)) continue;
  const r = await fetch(`${url}/storage/v1/object/news-media/${id}/${size}.jpg`, { method: 'POST', headers: { apikey: key, ...(key.startsWith('ey') ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'image/jpeg' }, body: Buffer.from(b64, 'base64') });
  if (r.ok) n++; else console.warn(`${id}/${size}: ${r.status}`);
}
console.log(`${n} picture files uploaded.${Object.keys(files).length && !(url && key) ? ' Set SUPABASE_URL and SUPABASE_SERVICE_KEY to upload the pictures.' : ''}`);
