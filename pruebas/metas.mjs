import assert from 'node:assert/strict';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { metas } from '../fuentes/metas.js';

for (const def of CIRCUITS) {
  const course = { def, gates: def.gates };
  const run = (extra) => ({ recovered: 0, pass: def.gates.length, time: def.target - 0.01, ...extra });
  const done = (...runs) =>
    metas(course, runs)
      .filter((m) => m.done)
      .map((m) => m.id);
  assert.deepEqual(done(), []);
  assert.deepEqual(done(null, undefined), []);
  assert.deepEqual(done(run()), ['pista', 'puertas', 'tiempo']);
  assert.deepEqual(done(run({ recovered: 1 })), ['puertas', 'tiempo']);
  assert.deepEqual(done(run({ pass: def.gates.length - 1 })), ['pista', 'tiempo']);
  // Igualar el tiempo objetivo todavía no lo baja.
  assert.deepEqual(done(run({ time: def.target })), ['pista', 'puertas']);
  // Las metas se suman entre la bajada y la marca guardada.
  assert.deepEqual(done(run({ recovered: 2, time: 999 }), run({ pass: 0 })), [
    'pista',
    'puertas',
    'tiempo',
  ]);
  // Una marca antigua, sin recuento de rescates, no regala la meta.
  assert.deepEqual(done({ pass: 0, time: 999 }), []);
  for (const m of metas(course, [])) assert.doesNotMatch(m.text, /undefined|NaN/);
}
console.log('Metas ·', CIRCUITS.length, 'pistas con sus tres metas a partir de la marca.');
