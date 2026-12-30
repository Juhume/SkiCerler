import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SkiRun } from '../fuentes/esqui.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Take } from '../fuentes/toma.js';
import { poseFields, footFields } from '../fuentes/movimiento.js';
import { snapshot } from '../fuentes/dinamica.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const def = CIRCUITS.find((c) => c.id === 1290234898);
const course = new Course(get('referencias').paths, new PreparedSnow(get('circuitos')[def.id]), def);
const record = (hz, on) => {
  const s = new SkiRun(course, 'guia', undefined, 'suelta');
  if (on) s.take = new Take(s);
  while (!s.completed && s.clock < 40) s.advance(1 / hz);
  assert.ok(s.completed);
  return s;
};
const base = record(60, false);
for (const hz of [20, 30, 48, 60, 90, 120, 144]) {
  const s = record(hz, true),
    film = s.take;
  assert.deepEqual(s.result(), base.result());
  assert.deepEqual(snapshot(s), snapshot(base));
  assert.equal(film.start, 0);
  assert.ok(Math.abs(film.end - s.clock) < 0.00001);
  assert.equal(film.gates.length, s.outcomes.length);
  let penalty = 0;
  for (let i = 0; i < film.gates.length; i++) {
    const gate = film.gate(i, s);
    const o = s.outcomes[i];
    assert.equal(gate.ok, o.ok);
    assert.ok(gate.time >= gate.from && gate.from >= film.start);
    assert.ok(o.time - penalty - gate.time >= -1e-8 && o.time - penalty - gate.time <= 1 / 120 + 1e-8);
    assert.ok(Math.abs(film.sample(gate.time).d - course.gates[i].d) < 0.04);
    if (!o.ok) penalty += 2;
  }
  assert.equal(film.gate(-1, s), null);
  const moment = film.moment();
  assert.ok(moment && moment.time >= moment.from && moment.time <= moment.to);
  assert.deepEqual(moment, film.moment());
  assert.ok(moment.from >= film.start && moment.to <= film.end);
  for (const t of [0, 0.001, 4, 6.12, 8.7, film.end, -1, 50, 2.1]) {
    const pose = film.sample(t);
    for (const k of poseFields) assert.ok(Number.isFinite(pose[k]), k);
    for (const k of footFields)
      assert.ok(Number.isFinite(pose.left[k]) && Number.isFinite(pose.right[k]), k);
    assert.ok(Math.abs(pose.clock - Math.max(0, Math.min(film.end, t))) < 0.00001);
  }
  const before = { ...film.sample(7.123) };
  film.sample(1);
  assert.deepEqual(film.sample(7.123), before);
  assert.deepEqual(s.result(), base.result());
}
const mock = new SkiRun(course, 'guia', undefined, 'pista', true);
const party = { yieldSide: Int8Array.of(1, -1), retired: new Uint8Array(2), count: 2 };
const film = new Take(mock, party, true);
const appendFrame = (tick) => {
  mock.ticks = tick;
  mock.clock = tick / 120;
  film.record(mock);
};
mock.yaw = Math.PI - 0.01;
appendFrame(6);
mock.yaw = -Math.PI + 0.01;
appendFrame(12);
assert.ok(Math.abs(film.sample(0.075).yaw) > 3);
mock.x += 45;
mock.recovered++;
party.retired[0] = 1;
film.company = false;
appendFrame(18);
assert.notEqual(film.sample(0.14).x, film.sample(film.end).x);
assert.equal(film.cast.retired[0], 1);
assert.ok(!film.pose.company);
film.sample(0.09);
assert.equal(film.cast.retired[0], 0);
assert.deepEqual([...film.cast.yieldSide], [1, -1]);
assert.equal(party.retired[0], 1);
assert.ok(film.pose.company);
for (let i = 4; i <= 5200; i++) appendFrame(i * 6);
assert.ok(film.start > 79 && film.end === 260);
assert.equal(film.sample(-1).clock, film.start);
assert.equal(film.sample(300).clock, film.end);
const bytes = film.frames.reduce((n, f) => n + f.values.byteLength + f.company.byteLength, 0);
assert.ok(bytes < 1024 * 1024);
// Recuperación a pocos metros de un salto. Nunca volver al tramo anterior
// al abrir la cámara lenta ni sobrescribir los fotogramas de la película.
mock.speed = 17;
mock.recovered++;
for (let i = 5201; i <= 5241; i++) {
  mock.height = Math.max(0, 1.3 - 0.045 * (i - 5210) ** 2);
  mock.airborne = mock.height > 0;
  appendFrame(i * 6);
}
const moment = film.moment();
assert.equal(moment.kind, 'Salto');
assert.equal(moment.time, 260.5);
assert.ok(moment.from >= 260.05 - 1e-4);
assert.equal(film.sample(moment.from).recovered, mock.recovered);
assert.equal(film.sample(moment.to).recovered, mock.recovered);
console.log(
  'Repetición · 20–144 Hz sin alterar resultados ni física. Cortes, vecinos, ángulos y límite de memoria de',
  bytes,
  'bytes para dos vecinos.'
);
