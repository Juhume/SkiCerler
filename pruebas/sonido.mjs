import assert from 'node:assert/strict';
import { MountainAudio } from '../fuentes/sonido.js';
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
const signs = { poles: [{ x: -3.5, z: -20 }], badges: [], boards: [], guns: [], nets: [] };
audio.update(free, signs);
assert.ok(gain(audio.passL) > 0);
audio.update(null);
assert.ok(silent());
audio.update(s);
assert.ok(!silent());
audio.set(false);
assert.ok(silent());
audio.update(s);
assert.ok(silent());
console.log('Nieve, mezcla estéreo, contacto, paso de balizas y puertas, vuelo y silencio verificados');
