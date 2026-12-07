import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from '../node_modules/jsqr/dist/jsQR.js';
import { entryToken, qrModules } from '../apps/web/src/entry-code.ts';
import { explain } from '../apps/web/src/reception-utils.ts';

const token = `${'0123456789abcdef'.repeat(4)}.${'fedcba9876543210'.repeat(4)}`;

test('the QR drawn for a member is the one reception reads', () => {
  const modules = qrModules(token), scale = 4, quiet = 4;
  const side = (modules.length + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  modules.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const at = (((y + quiet) * scale + dy) * side + (x + quiet) * scale + dx) * 4;
      pixels.fill(0, at, at + 3);
    }
  }));
  assert.equal(entryToken((jsQR.default ?? jsQR)(pixels, side, side).data), token);
});

test('only gym entry codes are sent to the server', () => {
  for (const text of ['', 'https://example.test/', token.toUpperCase(), token.slice(1), `${token} `, token.replace('.', '')]) {
    assert.equal(entryToken(text), null, text);
  }
});

test('a refused entry tells reception what to do next', () => {
  const refused = explain('enter', { status: 409, code: 'rejected' });
  assert.match(refused, /plan/i);
  assert.match(refused, /ya entró hoy/i);
  assert.match(explain('enter', { status: 409, code: 'use_original_dni' }), /DNI original/);
  assert.match(explain('enter', { status: 404, code: 'use_original_dni' }), /DNI original/);
  assert.match(explain('scan', { status: 409, code: 'rejected' }), /QR nuevo/i);
  assert.match(explain('scan', { status: 503, code: 'qr_unavailable' }), /DNI original/);
  assert.match(explain('enter', null), /pudo quedar registrado/i);
});

test('a member can recover from a refused access code', () => {
  assert.match(explain('useCode', { status: 401, code: 'invalid_activation' }), /código/i);
  assert.match(explain('useCode', { status: 429, code: 'locked' }), /código nuevo/i);
  assert.match(explain('entryQr', { status: 503, code: 'qr_unavailable' }), /DNI/);
});

test('photo problems are explained', () => {
  assert.match(explain('photo', { status: 503, code: 'photo_storage_unavailable' }), /no está disponible/i);
  assert.match(explain('photo', { status: 409, code: 'conflict' }), /cambiaron/i);
});
