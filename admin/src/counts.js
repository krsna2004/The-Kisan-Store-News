// Daily totals of what readers do on the public site: numbers only. No name, ID or address reaches this store.
import { DurableObject } from 'cloudflare:workers';
import { totalsFor, indiaDay } from './hit.js';

const KEEP_DAYS = 400;

export class Counts extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('create table if not exists totals (day text not null, arm text not null, k text not null, n integer not null, primary key (day, arm, k)) without rowid');
  }

  add(hit) {
    const day = indiaDay(Date.now());
    if (this.cleared !== day) { this.sql.exec('delete from totals where day < ?', indiaDay(Date.now() - KEEP_DAYS * 864e5)); this.cleared = day; }
    for (const k of totalsFor(hit)) this.sql.exec('insert into totals (day, arm, k, n) values (?, ?, ?, 1) on conflict (day, arm, k) do update set n = n + 1', day, hit.a, k);
  }

  report() {
    return this.sql.exec('select day, arm, k, n from totals where day >= ? order by day desc', indiaDay(Date.now() - 29 * 864e5)).toArray();
  }
}
