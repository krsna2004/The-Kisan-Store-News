// One small private store for sign-in sessions and failed-login counting.
// The browser only ever holds a random session number. The real database keys stay here.
import { DurableObject } from 'cloudflare:workers';

const MIN = 60_000;
const IDLE = 60 * MIN;          // signed out after an hour without use
const HALF_IDLE = 10 * MIN;     // time allowed between password and second step
const MAX_AGE = 12 * 60 * MIN;  // signed out after 12 hours whatever happens
const DEVICE_AGE = 90 * 24 * 60 * MIN;

// Wrong tries allowed before a wait, and the window they are counted in.
const LIMITS = {
  pair: { max: 5, window: 15 * MIN },     // one address on one network
  net: { max: 20, window: 15 * MIN },     // one network, any address
  account: { max: 30, window: 60 * MIN }, // one address, from everywhere
  code: { max: 10, window: 60 * MIN },    // second-step codes for one address
};

export class Guard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.refreshing = new Map();
    this.sql.exec(`
      create table if not exists sessions (sid text primary key, email text not null, stage text not null, access text not null, refresh text not null,
        expires integer not null, created integer not null, seen integer not null, agent text not null, net text not null, wrong integer not null default 0);
      create table if not exists fails (k text not null, at integer not null);
      create index if not exists fails_k on fails (k, at);
      create table if not exists devices (id text primary key, email text not null, at integer not null);
      create table if not exists used (k text primary key, at integer not null);
      create table if not exists kept (k text primary key, v text not null, at integer not null);
      create table if not exists events (id integer primary key autoincrement, at integer not null, kind text not null, email text not null, net text not null, agent text not null);
    `);
  }

  // Returns the seconds to wait, or 0 to go ahead.
  gate({ email, net, device, code }) {
    const now = Date.now();
    const known = !!device && this.sql.exec('select 1 from devices where id = ? and email = ? and at > ?', device, email, now - DEVICE_AGE).toArray().length > 0;
    // A browser that has signed in before gets its own count, so a stranger's wrong tries cannot lock the owner out.
    const checks = known
      ? [[`device:${device}`, LIMITS.code]]
      : code ? [[`code:${email}`, LIMITS.code]]
      : [[`pair:${email}|${net}`, LIMITS.pair], [`net:${net}`, LIMITS.net], [`account:${email}`, LIMITS.account]];
    let wait = 0;
    for (const [k, l] of checks) {
      const rows = this.sql.exec('select at from fails where k = ? and at > ? order by at desc limit ?', k, now - l.window, l.max).toArray();
      if (rows.length >= l.max) wait = Math.max(wait, Math.ceil((rows[rows.length - 1].at + l.window - now) / 1000));
    }
    return { wait, known };
  }

  fail({ email, net, device, known, agent, code }) {
    const now = Date.now();
    const keys = known ? [`device:${device}`] : code ? [`code:${email}`] : [`pair:${email}|${net}`, `net:${net}`, `account:${email}`];
    for (const k of keys) this.sql.exec('insert into fails (k, at) values (?, ?)', k, now);
    this.event(code ? 'wrong code after a correct password' : 'wrong password', email, net, agent);
    this.sql.exec('delete from fails where at < ?', now - 60 * MIN);
  }

  // Each code works once, so one that was watched or phished cannot be replayed. True means it was fresh.
  useCode(k) {
    const now = Date.now();
    this.sql.exec('delete from used where at < ?', now - 5 * MIN);
    return this.sql.exec('insert or ignore into used (k, at) values (?, ?) returning k', k, now).toArray().length === 1;
  }

  event(kind, email, net, agent) {
    this.sql.exec('insert into events (at, kind, email, net, agent) values (?, ?, ?, ?, ?)', Date.now(), kind, email.slice(0, 120), net, agent.slice(0, 160));
    this.sql.exec('delete from events where id <= (select max(id) from events) - 500');
  }

  open({ sid, email, stage, access, refresh, expires, agent, net }) {
    const now = Date.now();
    this.sql.exec('delete from sessions where created < ? or seen < ?', now - MAX_AGE, now - IDLE);
    this.sql.exec('insert into sessions (sid, email, stage, access, refresh, expires, created, seen, agent, net) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      sid, email, stage, access, refresh, expires, now, now, agent.slice(0, 160), net);
  }

  // After the second step: a brand-new session number, so one seen earlier is worthless.
  promote({ oldSid, newSid, access, refresh, expires, device }) {
    const row = this.sql.exec('select * from sessions where sid = ?', oldSid).toArray()[0];
    if (!row) return false;
    const now = Date.now();
    this.sql.exec('delete from sessions where sid = ?', oldSid);
    this.sql.exec('insert into sessions (sid, email, stage, access, refresh, expires, created, seen, agent, net) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newSid, row.email, 'in', access, refresh, expires, row.stage === 'in' ? row.created : now, now, row.agent, row.net);
    if (device) this.sql.exec('insert or replace into devices (id, email, at) values (?, ?, ?)', device, row.email, now);
    if (row.stage !== 'in') this.event('signed in', row.email, row.net, row.agent);
    return true;
  }

  wrongCode(sid) {
    const row = this.sql.exec('update sessions set wrong = wrong + 1 where sid = ? returning wrong, stage', sid).toArray()[0];
    if (row && row.wrong >= 5) { this.sql.exec('delete from sessions where sid = ?', sid); return true; }
    return false;
  }

  async read(sid) {
    const now = Date.now();
    let row = this.sql.exec('select * from sessions where sid = ?', sid).toArray()[0];
    if (!row) return null;
    if (now - row.created > (row.stage === 'in' ? MAX_AGE : HALF_IDLE) || now - row.seen > IDLE) { this.close(sid); return null; }
    if (now - row.seen > MIN) this.sql.exec('update sessions set seen = ? where sid = ?', now, sid);
    if (row.expires - now < 90_000) {
      if (!this.refreshing.has(sid)) this.refreshing.set(sid, this.renew(row).finally(() => this.refreshing.delete(sid)));
      if (!(await this.refreshing.get(sid))) return null;
      row = this.sql.exec('select * from sessions where sid = ?', sid).toArray()[0];
      if (!row) return null;
    }
    return { email: row.email, stage: row.stage, access: row.access };
  }

  async renew(row) {
    let r;
    try {
      r = await fetch(`${this.env.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST', headers: { apikey: this.env.SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: row.refresh }) });
    } catch { return false; }
    if (r.status === 400 || r.status === 401 || r.status === 403) { this.close(row.sid); return false; }
    if (!r.ok) return false;
    const t = await r.json();
    this.sql.exec('update sessions set access = ?, refresh = ?, expires = ? where sid = ?', t.access_token, t.refresh_token, Date.now() + t.expires_in * 1000, row.sid);
    return true;
  }

  close(sid) { this.sql.exec('delete from sessions where sid = ?', sid); }
  closeAll(email) { this.sql.exec('delete from sessions where email = ?', email); this.sql.exec('delete from devices where email = ?', email); }

  // The AI desk's key. It exists only while the owner's switch is on, and never leaves the backend.
  setDesk(key) { if (key) this.sql.exec('insert or replace into kept (k, v, at) values (?, ?, ?)', 'desk', key, Date.now()); else this.sql.exec("delete from kept where k = 'desk'"); }
  desk() { return this.sql.exec("select v from kept where k = 'desk'").toArray()[0]?.v || null; }
  // Counts the desk's calls to the AI models. True means there is room for one more today.
  deskCall(max) {
    const day = 'calls:' + new Date().toISOString().slice(0, 10);
    this.sql.exec("delete from kept where k like 'calls:%' and k <> ?", day);
    return Number(this.sql.exec("insert into kept (k, v, at) values (?, '1', ?) on conflict (k) do update set v = cast(v as integer) + 1 returning v", day, Date.now()).toArray()[0].v) <= max;
  }

  report() {
    return {
      events: this.sql.exec('select at, kind, email, net, agent from events order by id desc limit 100').toArray(),
      sessions: this.sql.exec("select email, created, seen, agent, net from sessions where stage = 'in' and created > ? and seen > ? order by seen desc", Date.now() - MAX_AGE, Date.now() - IDLE).toArray(),
    };
  }
}
