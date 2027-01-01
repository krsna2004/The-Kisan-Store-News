// Listen: how a story is cut into pieces and which voice is picked.
import test from 'node:test'; import assert from 'node:assert/strict';
import { pieces, pickVoice } from '../../site/listen.js';

const same = (a, b) => assert.equal(a.join(' ').replace(/\s+/g, ''), b.replace(/\s+/g, ''), 'nothing is lost or repeated');
test('a long paragraph is read in short pieces that end with sentences', () => {
  const s = 'The minister said the scheme opens on Monday. Farmers can apply online, at the block office, or through an e-Mitra centre near them. '.repeat(8), p = pieces(s);
  assert.ok(p.length > 5 && p.every((x) => x.length <= 160), String(p.map((x) => x.length))); same(p, s); assert.ok(p.every((x) => /[.,]$/.test(x)), p.join(' | '));
});
test('Hindi ends its sentences at the danda, and decimals are not split', () => {
  const s = 'सरकार ने सोमवार को नई योजना का एलान किया। किसानों को 2.5 लाख रुपये तक की मदद मिलेगी। '.repeat(6), p = pieces(s);
  assert.ok(p.every((x) => x.length <= 160 && x.endsWith('।')), p.join(' | ')); same(p, s); assert.ok(p.join(' ').includes('2.5 लाख'));
});
test('text with no stops, or one endless word, still gets through', () => {
  for (const s of ['word '.repeat(100), 'x'.repeat(500)]) { const p = pieces(s); assert.ok(p.every((x) => x.length <= 160)); same(p, s); }
  assert.deepEqual(pieces('  '), []); assert.deepEqual(pieces('Short one.'), ['Short one.']);
});
test('the voice matches the language: on the device first, then Indian', () => {
  const v = (lang, localService, name = lang) => ({ lang, localService, name, default: false });
  const all = [v('en-US', true), v('en-IN', false), v('en_IN', true, 'phone'), v('hi-IN', false, 'net')];
  assert.equal(pickVoice(all, 'en').name, 'phone'); assert.equal(pickVoice(all, 'hi').name, 'net'); assert.equal(pickVoice([v('en-US', true)], 'hi'), null);
});
