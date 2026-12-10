import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInput, looksPersonal, driveSide } from '../factory/fence.mjs';

test('a place name gets through, tidied', () => {
  assert.deepEqual(checkInput('  Short   North,  Columbus '), { ok: true, text: 'Short North, Columbus' });
});

test('links, code, emails and empty input are refused with a reason a person can act on', () => {
  for (const bad of ['', 'ab', 'https://evil.example', '<script>alert(1)</script>', 'me@example.com', '12345', 'x'.repeat(121)]) {
    const r = checkInput(bad);
    assert.equal(r.ok, false, bad);
    assert.match(r.reason, /^[A-Z].+\.$/, 'a full sentence');
  }
});

test('coordinates are accepted and marked', () => {
  assert.deepEqual(checkInput('39.9676, -83.0025'), { ok: true, text: '39.9676, -83.0025', coords: true });
});

test('a house number with a street is personal, whatever the geocoder says', () => {
  assert.equal(looksPersonal('42 Elm Street, Springfield', { addresstype: 'road' }), true);
  assert.equal(looksPersonal('Flat 3b Rose Lane', null), true);
});

test('a geocoder hit on a house is personal even without a number typed', () => {
  assert.equal(looksPersonal('the old mill house', { addresstype: 'house' }), true);
  assert.equal(looksPersonal('somewhere', { address: { house_number: '7' } }), true);
});

test('public places are not personal', () => {
  assert.equal(looksPersonal('Short North, Columbus', { addresstype: 'suburb' }), false);
  assert.equal(looksPersonal('Gion, Kyoto', { addresstype: 'quarter' }), false);
});

test('traffic side comes from the country', () => {
  assert.equal(driveSide('gb'), 'left'); assert.equal(driveSide('JP'), 'left');
  assert.equal(driveSide('us'), 'right'); assert.equal(driveSide(undefined), 'right');
});

test('a house number after the street name is personal too', () => {
  for (const t of ['Hauptstraße 12, Berlin', 'Via Roma 10, Milano', 'Main St 12', '12/3 Main St', 'Rue de Rivoli 99'])
    assert.equal(looksPersonal(t, { addresstype: 'road' }), true, t);
  assert.equal(looksPersonal('District 9, Paris', { addresstype: 'suburb' }), true, 'cautious: a number after a word counts');
});

test('typed coordinates are always treated as a home: they can point at one', () => {
  assert.equal(looksPersonal('39.9676, -83.0025', { addresstype: 'park' }, { coords: true }), true);
});

test('anything but text is refused', () => {
  assert.equal(checkInput({}).ok, false);
  assert.equal(checkInput(['Paris']).ok, false);
});
