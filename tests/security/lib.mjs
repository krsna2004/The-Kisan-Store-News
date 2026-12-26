// Helpers for the attack tests. They run only against a local copy, never the live site.
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
export const WORKER = process.env.WORKER || 'http://127.0.0.1:8787', DB = process.env.DB || 'http://127.0.0.1:54321', KEY = process.env.KEY, SECRET = process.env.JWT_SECRET;
if (![WORKER, DB].every((u) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u))) throw new Error('Local copy only');

export const sql = (q) => execFileSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=localtest', 'nk-db', 'psql', '-h', 'localhost', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: q, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
export const sqlFails = (q) => { try { sql(q); return false; } catch (e) { return String(e.stderr); } };

export function totp(secret, at = Date.now()) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret.replace(/=+$/, '')) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(m).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
let ipn = 1;
export const newIp = () => `10.${(ipn >> 8) & 255}.${ipn++ & 255}.7`;

// A browser: keeps cookies, sends the headers the panel sends.
export class Browser {
  constructor(ip = newIp()) { this.ip = ip; this.jar = {}; }
  async go(path, { method = 'GET', body, headers = {}, raw } = {}) {
    const r = await fetch(WORKER + path, { method, redirect: 'manual', body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      headers: { ...(method === 'GET' ? {} : { origin: WORKER, 'x-newsroom': '1' }), ...(body === undefined ? {} : { 'content-type': 'application/json' }), 'cf-connecting-ip': this.ip,
        cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } });
    this.setCookies = r.headers.getSetCookie();
    for (const c of this.setCookies) { const [kv] = c.split(';'), i = kv.indexOf('='); if (/Max-Age=0/.test(c)) delete this.jar[kv.slice(0, i)]; else this.jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
    return { status: r.status, data: d, headers: r.headers };
  }
  post(path, body = {}, headers) { return this.go('/api' + path, { method: 'POST', body, headers }); }
  call(name, body = {}) { return this.post('/call/' + name, body); }
  async join(invite, email, password) {
    let r = await this.post('/join', { invite, email, password }); if (r.status !== 200) return r;
    r = await this.post('/enroll'); if (r.status !== 200) return r; this.secret = r.data.secret;
    this.usedAt = Date.now(); return this.post('/code', { code: totp(this.secret, this.usedAt) });
  }
}
// The attacker who has found the database address and its public key, and skips the panel entirely.
export async function direct(path, { method = 'POST', token, body, headers = {}, raw } = {}) {
  const r = await fetch(DB + path, { method, headers: { apikey: KEY, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(raw ? {} : { 'content-type': 'application/json' }), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, data: d };
}
export async function directSignIn(email, password, secret) {
  const a = await direct('/auth/v1/token?grant_type=password', { body: { email, password } }); if (a.status !== 200) return a;
  if (!secret) return a.data;
  const f = a.data.user.factors.find((x) => x.status === 'verified');
  const c = await direct(`/auth/v1/factors/${f.id}/challenge`, { token: a.data.access_token, body: {} });
  return (await direct(`/auth/v1/factors/${f.id}/verify`, { token: a.data.access_token, body: { challenge_id: c.data.id, code: totp(secret) } })).data;
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
export const sign = (c, secret = SECRET, alg = 'HS256') => { const d = b64({ alg, typ: 'JWT' }) + '.' + b64(c); return d + '.' + (alg === 'none' ? '' : crypto.createHmac('sha256', secret).update(d).digest('base64url')); };

// A tiny real JPEG of the given size (grey), built by hand so tests need no image library.
export function jpeg(w = 800, h = 450, extra = Buffer.alloc(0)) {
  const u16 = (n) => [n >> 8, n & 255];
  const dqt = [0xff, 0xdb, 0, 67, 0, ...Array(64).fill(16)], sof = [0xff, 0xc0, 0, 11, 8, ...u16(h), ...u16(w), 1, 1, 0x11, 0];
  const dhtDC = [0xff, 0xc4, 0, 20, 0, 1, ...Array(15).fill(0), 0], dhtAC = [0xff, 0xc4, 0, 20, 0x10, 1, ...Array(15).fill(0), 0], sos = [0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0];
  const blocks = Math.ceil(w / 8) * Math.ceil(h / 8), data = Buffer.alloc(Math.ceil((blocks * 2) / 8), 0);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), extra, Buffer.from([...dqt, ...sof, ...dhtDC, ...dhtAC, ...sos]), data, Buffer.from([0xff, 0xd9])]);
}

// A stand-in for GitHub's signing service, so the pass check itself is tested.
import http from 'node:http';
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
export const ISSUER = 'http://127.0.0.1:54399', REPO_ID = process.env.REPO_ID;
export const startIssuer = () => new Promise((z) => { const s = http.createServer((q, r) => r.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] }))).listen(54399, '127.0.0.1', () => { s.unref(); z(); }); });
export const pass = (o = {}, { bad, alg = 'RS256', kid = 'k1' } = {}) => { const n = Math.floor(Date.now() / 1000), d = b64({ alg, kid, typ: 'JWT' }) + '.' + b64({ iss: ISSUER, aud: 'kisan-store-news', nbf: n - 5, exp: n + 300, repository_id: REPO_ID, ref: 'refs/heads/main', ...o }); return `Bearer ${d}.${crypto.sign('sha256', Buffer.from(d), bad ? other : privateKey).toString('base64url')}`; };
