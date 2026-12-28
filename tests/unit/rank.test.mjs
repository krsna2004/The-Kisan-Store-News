import test from 'node:test'; import assert from 'node:assert/strict';
import { blank, readProfile, note, noteShare, order, scorer, today, fade, IDLE_DAYS, KEEP_READ } from '../../site/rank.js';

const NOW = Date.parse('2026-12-28T12:00:00Z'), DAY = today(NOW), H = 36e5;
const story = (id, s, o = {}) => ({ id, s, t: o.t || [], g: o.g || [], at: NOW - (o.age ?? 1) * H, e: o.e || 0 });
const read = (p, list, level = 3) => { for (const x of list) note(p, x, level, DAY); return p; };

test('a new reader, or one who has not turned it on, sees newest first', () => {
  const list = [story('a', 'sports', { age: 1 }), story('b', 'business', { age: 2 }), story('c', 'sports', { age: 3, e: 1 })];
  assert.deepEqual(order(list, null, new Set(), NOW), ['a', 'b', 'c']);
  assert.deepEqual(order(list, blank('on', DAY), new Set(), NOW), ['a', 'b', 'c']);
  assert.deepEqual(order(list, null, new Set(['business']), NOW), ['b', 'a', 'c'], 'chosen sections come first');
});

test('the comparison group records nothing and keeps newest first', () => {
  const p = blank('hold', DAY); note(p, story('a', 'sports'), 3, DAY); noteShare(p, story('a', 'sports'), DAY);
  assert.deepEqual([p.read, p.f, p.sec], [[], {}, {}]);
});

test('each story earns its points once, more the more of it was read', () => {
  const p = blank('on', DAY), s = story('a', 'sports', { t: ['cricket'], g: ['kohli'] });
  note(p, s, 1, DAY); assert.equal(p.f['s:sports'][0], 1);
  note(p, s, 2, DAY); assert.equal(p.f['s:sports'][0], 2.5);
  note(p, s, 3, DAY); assert.equal(p.f['s:sports'][0], 4);
  note(p, s, 1, DAY); note(p, s, 3, DAY); assert.equal(p.f['s:sports'][0], 4);
  noteShare(p, s, DAY); noteShare(p, s, DAY); assert.equal(p.f['s:sports'][0], 8);
  assert.equal(p.f['t:cricket'][0], 8); assert.equal(p.f['g:kohli'][0], 4, 'a tag counts half');
});

test('points halve every 14 days', () => { assert.equal(fade(8, 14), 4); assert.equal(fade(8, 28), 2); });

test('stories already read leave the list, and interests pull their like upwards', () => {
  const seen = story('seen', 'sports', { t: ['cricket'] }), more = story('more', 'sports', { t: ['cricket'], age: 20 }), other = story('other', 'business', { age: 1 });
  const p = read(blank('on', DAY), [seen, ...Array.from({ length: 7 }, (_, i) => story('old' + i, 'sports', { t: ['cricket'] }))]);
  assert.deepEqual(order([other, seen, more], p, new Set(), NOW), ['more', 'other']);
  const score = scorer(p, new Set(), NOW); assert.ok(score(more) > score(other));
});

test('of ten places: trending and a section not opened lately get theirs', () => {
  const fans = Array.from({ length: 8 }, (_, i) => story('r' + i, 'sports')), p = read(blank('on', DAY), fans);
  const sports = Array.from({ length: 20 }, (_, i) => story('s' + i, 'sports', { t: ['t' + i], age: i + 1 }));
  const picks = [story('pick1', 'viral', { age: 100, e: 1 }), story('pick2', 'viral', { age: 101, e: 2 })], fresh = story('biz', 'business', { age: 90 });
  const out = order([...sports, fresh, ...picks], p, new Set(), NOW);
  assert.equal(out.length, 23); assert.equal(new Set(out).size, 23);
  assert.equal(out[2], 'pick1'); assert.equal(out[5], 'biz'); assert.equal(out[8], 'pick2');
});

test('no more than two stories on one subject in a row while others are left', () => {
  const p = read(blank('on', DAY), Array.from({ length: 8 }, (_, i) => story('r' + i, 'sports', { t: ['cricket'] })));
  const list = [...Array.from({ length: 6 }, (_, i) => story('c' + i, 'sports', { t: ['cricket'], age: i + 1 })), story('x', 'business', { age: 50 }), story('y', 'india', { age: 60 })];
  const out = order(list, p, new Set(), NOW), kind = out.map((id) => id[0]).join('');
  assert.ok(!kind.slice(0, 6).includes('ccc'), kind);
});

test('what is kept stays small, and is thrown away when damaged or long unused', () => {
  const p = blank('on', DAY);
  for (let i = 0; i < 300; i++) note(p, story('n' + i, 'sports', { g: ['tag' + i, 'other' + i] }), 1, DAY);
  assert.equal(p.read.length, KEEP_READ); assert.ok(Object.keys(p.f).length <= 300);
  const text = JSON.stringify(p);
  assert.ok(readProfile(text, DAY + IDLE_DAYS)); assert.equal(readProfile(text, DAY + IDLE_DAYS + 1), null);
  for (const bad of ['', 'x', '{}', '{"v":1,"arm":"on"}', 'null']) assert.equal(readProfile(bad, DAY), null, bad);
});
