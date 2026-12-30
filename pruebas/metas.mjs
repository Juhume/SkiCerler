import assert from 'node:assert/strict';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { metas } from '../fuentes/metas.js';
import { STEP, raceTime, deltaTime, hundredths, timeGap } from '../fuentes/esqui.js';

// El reloj avanza en pasos de 1/120 s, así que uno de cada seis cae en media
// centésima. En pista más la penalización debe dar siempre el total escrito:
// la hoja ponía «00:19.02 en pista + 2 s» bajo un 00:21.03.
const read = (text) => {
  const [m, s] = text.split(':');
  return Math.round(Number(m) * 6000 + Number(s) * 100);
};
for (let ticks = 1; ticks <= 3 * 60 * 120; ticks++) {
  const clock = ticks * STEP;
  for (const penalty of [2, 4, 6, 10]) {
    const time = clock + penalty;
    assert.equal(hundredths(time), hundredths(clock) + 100 * penalty, ticks + ' pasos + ' + penalty + ' s');
    assert.equal(read(raceTime(time)), read(raceTime(clock)) + 100 * penalty, raceTime(clock));
  }
}
assert.equal(raceTime(19.025), '00:19.03');
assert.equal(raceTime(21.025), '00:21.03');
// La diferencia frente a la marca es la resta de lo escrito.
assert.equal(deltaTime(timeGap(21.025, 19.08)), '+1,95 s');
assert.equal(deltaTime(timeGap(19.081, 19.084)), '0,00 s');
assert.equal(deltaTime(0.004), '0,00 s');
assert.equal(deltaTime(-0.006), '−0,01 s');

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
  // Con 19,995 s la hoja escribe 00:20.00, así que todavía no baja de 00:20.00.
  assert.deepEqual(done(run({ time: def.target - 0.005 })), ['pista', 'puertas']);
  assert.deepEqual(done(run({ time: def.target - 0.006 })), ['pista', 'puertas', 'tiempo']);
  // La primera marca es la bajada de ahora. Tras una mala, las metas de la
  // marca guardada siguen hechas, pero no se presentan como de esta bajada.
  const state = (...runs) => metas(course, runs).map((m) => (m.now ? 'ahora' : m.done ? 'antes' : 'no'));
  assert.deepEqual(state(run({ recovered: 1, pass: 0, time: 999 }), run()), ['antes', 'antes', 'antes']);
  assert.deepEqual(state(run(), run()), ['ahora', 'ahora', 'ahora']);
  assert.deepEqual(state(run({ time: 999 }), null), ['ahora', 'ahora', 'no']);
  assert.deepEqual(state(null, run()), ['antes', 'antes', 'antes']);
}
console.log('Metas ·', CIRCUITS.length, 'pistas con sus tres metas a partir de la marca, separando las de esta bajada. Reloj, penalización y diferencias cuadran a la centésima durante tres minutos de reloj.');
