import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HaulRope } from '../fuentes/remontes.js';
import { MountainAudio, rollerContacts } from '../fuentes/sonido.js';
import { snowMarks, snowTextureSampler } from '../fuentes/huellas.js';
import { SNOWS } from '../fuentes/dinamica.js';

// Comprobar el campo métrico utilizado por el material y por ambos patines.
const pixels = snowMarks();
assert.equal(pixels.length, 4 * 256 * 256);
assert.equal(pixels, snowMarks());
let seed = 42736;
for (let i = 0; i < pixels.length; i += 4) {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  assert.equal(pixels[i], seed >>> 24, 'El ruido de la montaña debe conservarse');
}
const terrain = snowTextureSampler();
const values = Array.from({ length: 600 }, (_, j) => terrain(-2430.72 + j / 8, 635.41 - j / 13));
assert.ok(values.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
assert.ok(Math.max(...values) - Math.min(...values) > 0.55);
assert.ok(
  Math.abs(terrain(0, -16) - terrain(-0.0001, -16.0001)) < 0.001,
  'Continuidad en límites de la textura'
);

// Doble ligero del grafo. En el navegador se comprueban los nodos reales.
const param = () => ({
  value: 0,
  setTargetAtTime(v, t, decay) {
    assert.ok(Number.isFinite(v) && v >= 0 && t >= 0 && decay > 0);
    this.value = v;
  },
});
const node = () => ({
  gain: param(),
  pan: param(),
  frequency: param(),
  Q: param(),
  connect() {},
  start() {},
});
class Context {
  currentTime = 1;
  sampleRate = 48000;
  createBuffer(channels, length) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createGain = node;
  createBufferSource = node;
  createBiquadFilter = node;
  createStereoPanner = node;
  resume() {
    return Promise.resolve();
  }
}
globalThis.window = { AudioContext: Context };
const audio = new MountainAudio();
assert.equal(audio.enabled, false);
assert.ok(audio.set(true));
const gate = { d: 20, offset: 0, r: 3 };
const course = { gates: [gate], at: (d, off) => ({ x: off, z: -d }) };
const s = {
  x: 0,
  z: 0,
  speed: 0,
  height: 0,
  turn: 0,
  yaw: 0,
  skiAngle: 0,
  tuck: 0,
  brake: 0,
  skid: 0,
  load: 1,
  course,
  condition: SNOWS.pista,
};
const foot = (side) => ({ x: s.x + side * 0.18, z: s.z, edge: 0, slip: 0, bump: 0, weight: 0.5 });
s.left = foot(-1);
s.right = foot(1);
const gain = (node) => node.v.gain.value;
const contact = () => [audio.left, audio.right, audio.glide, audio.powder].map(gain);
const silent = () => audio.layers.every((l) => gain(l) === 0);
audio.update(s);
assert.ok(silent());
let prev = 0;
for (const speed of [15, 30, 50, 70, 95, 115]) {
  s.speed = speed / 3.6;
  audio.update(s);
  const v = gain(audio.wind) + gain(audio.airL) + gain(audio.airR);
  assert.ok(v > prev);
  prev = v;
}
s.speed = 70 / 3.6;
audio.update(s);
const upright = gain(audio.airL),
  hz = audio.airL.f.frequency.value;
s.tuck = 1;
audio.update(s);
assert.ok(gain(audio.airL) < upright && audio.airL.f.frequency.value < hz);
s.turn = 1;
audio.update(s);
assert.ok(gain(audio.airL) > gain(audio.airR));
s.turn = -1;
audio.update(s);
assert.ok(gain(audio.airR) > gain(audio.airL));
s.turn = 0;
s.left.weight = 0.79;
s.right.weight = 0.21;
audio.update(s);
assert.ok(gain(audio.left) > gain(audio.right));
// El esquí que entra en el surco deja de raspar. El otro oído y el viento no cambian.
s.left.edge = 0.62;
audio.update(s);
const hiss = gain(audio.left),
  treble = audio.left.f.frequency.value;
const other = gain(audio.right),
  wind = gain(audio.wind);
s.edging = { leftGrip: 0.95, rightGrip: 0 };
audio.update(s);
assert.ok(gain(audio.left) < hiss && audio.left.f.frequency.value < treble);
assert.equal(gain(audio.right), other);
assert.equal(gain(audio.wind), wind);
s.airborne = true;
audio.update(s);
assert.ok(contact().every((x) => x === 0) && gain(audio.wind) > 0);
s.airborne = false;
s.z = -20;
s.x = 2.5;
audio.update(s);
assert.ok(gain(audio.passR) > 0.09 && gain(audio.passL) < 0.05 * gain(audio.passR));
s.x = -2.5;
audio.update(s);
assert.ok(gain(audio.passL) > 0.09 && gain(audio.passR) < 0.05 * gain(audio.passL));
s.height = 7;
audio.update(s);
assert.equal(gain(audio.passL), 0);
s.height = 0;
const free = { ...s, freeSki: true };
audio.update(free);
assert.equal(gain(audio.passL), 0, 'Sin puertas durante el esquí libre');
const signs = { poles: [{ x: -3.5, z: -20 }], boards: [], guns: [], nets: [] };
audio.update(free, signs);
assert.ok(gain(audio.passL) > 0);
for (const x of [-128, 0, 64]) {
  const border = { ...signs, poles: [{ x: x - 0.6, z: x + 0.1 }] };
  audio.update({ ...free, x: x + 0.5, z: x - 0.1 }, border);
  assert.ok(gain(audio.passL) > 0, 'Se oye al cruzar dos bordes de celda');
  audio.update({ ...free, x: x + 3, z: x - 0.1 }, border);
  assert.equal(gain(audio.passL), 0);
}
audio.update(null);
assert.ok(silent());
audio.update(s);
assert.ok(!silent());
audio.set(false);
assert.ok(silent());
audio.update(s);
assert.ok(silent());
console.log('Nieve, mezcla estéreo, contacto, paso de balizas y puertas, vuelo y silencio verificados');

// La pinza pasa sobre tres pares de rodillos por pilona. Los ejes están a
// 222 mm de la línea del cable, también en las pilonas de compresión.
const station = JSON.parse(readFileSync(new URL('../datos/estacion.json', import.meta.url)));
let count = 0;
for (const def of station.lifts.filter((l) => l.seats)) {
  const line = new HaulRope(def);
  const ride = { line, start: line.mount, stop: line.release, onboard: true };
  const events = rollerContacts(line);
  assert.equal(events.length, (line.supports.length - 2) * 6);
  assert.ok(events.every((d, i) => d >= line.mount && d <= line.release && (!i || d > events[i - 1])));
  const wheels = line.supports.flatMap(
    (p) => p.trains?.filter((t) => line.spans[t.k].up).flatMap((t) => t.wheels) ?? []
  );
  for (const d of events) {
    const p = line.position(d);
    assert.ok(wheels.some((w) => Math.abs(Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z) - 0.222) < 0.0001));
    count++;
  }
  audio.set(true);
  audio.chair(ride, 0);
  const stationGain = gain(audio.powder);
  const t = (events[6] - ride.start) / line.speed;
  audio.chair(ride, t);
  assert.ok(gain(audio.left) > 0.2);
  assert.equal(gain(audio.passL) + gain(audio.passR), 0);
  audio.chair(ride, t, 12);
  assert.ok(gain(audio.left) < 0.1);
  audio.chair(ride, (0.5 * (events[11] + events[12]) - ride.start) / line.speed);
  assert.ok(gain(audio.powder) < stationGain);
  assert.equal(gain(audio.left), 0);
  audio.update(null);
  assert.ok(silent());
  audio.set(false);
  audio.chair(ride, t);
  assert.ok(silent());
}
console.log('Nueve remontes ·', count, 'rodillos del ramal de subida · avance rápido, pausa y silencio');
