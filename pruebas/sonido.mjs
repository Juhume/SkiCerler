import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { HaulRope } from '../fuentes/remontes.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { clamp, smooth } from '../fuentes/dem.js';
import { MountainAudio, rollerContacts, footrestContacts } from '../fuentes/sonido.js';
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
// Un arco largo cae en cualquier dirección y se repite cada 16 metros: parecía
// la rodada de un neumático. Medir lo que ocupa cada mancha oscura seguida.
const dark = Uint8Array.from({ length: 65536 }, (_, i) => pixels[4 * i + 3] < 128 - 22);
let longest = 0;
for (let i = 0; i < dark.length; i++) {
  if (!dark[i]) continue;
  dark[i] = 0;
  let [left, right, top, low] = [0, 0, 0, 0];
  for (const stack = [[i & 255, i >> 8, 0, 0]]; stack.length;) {
    const [x, y, dx, dy] = stack.pop();
    [left, right, top, low] = [
      Math.min(left, dx),
      Math.max(right, dx),
      Math.min(top, dy),
      Math.max(low, dy),
    ];
    for (let k = 0; k < 9; k++) {
      const [u, v] = [(k % 3) - 1, ((k / 3) | 0) - 1];
      const [nx, ny] = [(x + u) & 255, (y + v) & 255];
      if (!dark[nx + 256 * ny]) continue;
      dark[nx + 256 * ny] = 0;
      stack.push([nx, ny, dx + u, dy + v]);
    }
  }
  longest = Math.max(longest, Math.hypot(right - left, low - top) / 16);
}
assert.ok(longest > 0.5 && longest < 4, `una marca de la nieve mide ${longest.toFixed(1)} m`);
console.log(`Marcas de otros esquís: la más larga ocupa ${longest.toFixed(1)} m`);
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
  changes: 0,
  setTargetAtTime(v, t, decay) {
    assert.ok(Number.isFinite(v) && v >= 0 && t >= 0 && decay > 0);
    this.value = v;
    this.decay = decay;
    this.changes++;
  },
});
const node = () => ({
  gain: param(),
  pan: param(),
  frequency: param(),
  Q: param(),
  connect(next) {
    this.next = next;
  },
  start() {},
});
class Context {
  currentTime = 1;
  sampleRate = 48000;
  state = 'running';
  loops = 0;
  createBuffer(channels, length) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createGain = node;
  createBufferSource() {
    this.loops++;
    return node();
  }
  createBiquadFilter = node;
  createStereoPanner = node;
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
}
mock.timers.enable({ apis: ['setTimeout'] });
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
audio.update(free, signs);

// Dos fuentes de ruido independientes. La energía se reparte sin un salto
// al cruzar el centro, sin apagar las balizas ni alterar los propios cantos.
const { skiersL, skiersR } = audio;
const own = () => audio.layers.filter((l) => l !== skiersL && l !== skiersR).map(gain);
const original = own();
const loops = audio.ctx.loops;
assert.ok(skiersL.v.next.pan.value < 0 && skiersR.v.next.pan.value > 0);
let power;
for (let i = 0; i <= 20; i++) {
  const u = i / 20;
  audio.update(free, signs, { left: 1 - u, right: u, rate: 1100 + 2000 * u });
  const a = gain(skiersL),
    b = gain(skiersR);
  assert.equal(Math.sign(b - a), Math.sign(u - 0.5));
  power ??= a * a;
  assert.ok(power > 0 && Math.abs(a * a + b * b - power) < 1e-12);
  assert.equal(skiersL.f.frequency.value, 1100 + 2000 * u);
  assert.deepEqual(own(), original);
}
assert.equal(audio.ctx.loops, loops);
const attack = skiersR.v.gain.decay;
assert.ok(attack >= 0.02 && skiersR.f.frequency.decay > attack);
const near = gain(skiersR);
free.speed = 0;
const distant = { left: 0, right: 0.09, rate: 3100 };
audio.update(free, signs, distant);
assert.ok(own().every((v) => v === 0));
assert.ok(gain(skiersR) > 0 && gain(skiersR) < near && skiersR.f.frequency.value < 3100);
const pisteHz = skiersR.f.frequency.value;
free.condition = SNOWS.suelta;
audio.update(free, signs, distant);
assert.ok(skiersR.f.frequency.value < pisteHz);
free.condition = SNOWS.dura;
audio.update(free, signs, distant);
assert.ok(skiersR.f.frequency.value > pisteHz);
const lastHz = skiersR.f.frequency.value;
audio.update(free, signs);
assert.ok(silent() && skiersR.v.gain.decay > attack);
assert.equal(skiersR.f.frequency.value, lastHz);
const changes = skiersR.v.gain.changes;
audio.update(free, signs, { left: 0, right: 0, rate: 0 });
assert.equal(skiersR.v.gain.changes, changes, 'No reprogramar el silencio sin tráfico');
audio.update(free, signs, distant);
audio.update(null);
assert.ok(silent());
audio.update(s);
assert.ok(!silent());
audio.set(false);
assert.ok(silent());
audio.update(s, signs, {
  get left() {
    assert.fail('El sonido apagado no consulta el tráfico');
  },
});
assert.ok(silent());
mock.timers.tick(100);
assert.equal(audio.ctx.state, 'running', 'Los roces se apagan antes de suspender el contexto');
audio.set(true);
mock.timers.tick(500);
assert.equal(audio.ctx.state, 'running', 'La reactivación cancela la suspensión pendiente');
audio.set(false);
mock.timers.tick(500);
assert.equal(audio.ctx.state, 'suspended');
audio.set(true);
assert.equal(audio.ctx.state, 'running');
assert.equal(audio.ctx.loops, loops);
console.log('Nieve, mezcla estéreo, contacto, cruces, vuelo y silencio verificados');

// Comparar con el barrido completo anterior a la cuadrícula, también para
// solapes de red, cambios de celda, esquí libre y pasos por encima de un poste.
const station = JSON.parse(readFileSync(new URL('../datos/estacion.json', import.meta.url)));
const { paths } = JSON.parse(readFileSync(new URL('../datos/referencias.json', import.meta.url)));
const trails = new TrailSigns();
const posts = [];
for (const [list, radius, level] of [
  [trails.poles, 2.9, 0.45],
  [trails.boards, 6.7, 0.96],
  [trails.guns, 4.6, 0.68],
  [trails.nets.flat(), 5.6, 0.54],
])
  for (const p of list) posts.push({ ...p, radius, level });
const snow = JSON.parse(readFileSync(new URL('../datos/circuitos.json', import.meta.url)));
const def = CIRCUITS[0];
const run = { ...s, course: new Course(paths, new PreparedSnow(snow[def.id]), def), speed: 21 };
const gates = run.course.gates.flatMap((g) =>
  [-1, 1].map((side) => ({
    ...run.course.at(g.d, g.offset + side * (g.r + 0.5)),
    radius: 5.2,
    level: 1,
  }))
);
const samples = posts.concat(gates);
let probes = 0,
  busiest = 0;
for (const freeSki of [false, true]) {
  run.freeSki = freeSki;
  const reference = freeSki ? posts : samples;
  for (const [i, p] of samples.entries()) {
    run.yaw = 0.13 * i;
    run.height = i % 11 ? 0 : 4;
    run.x = p.x + 0.67 * p.radius * Math.cos(i);
    run.z = p.z + 0.67 * p.radius * Math.sin(i);
    let left = 0,
      right = 0;
    for (const q of reference) {
      const dx = q.x - run.x,
        dz = q.z - run.z,
        dy = Math.max(0, run.height - 0.65);
      const distance = Math.sqrt(dx * dx + dz * dz + dy * dy);
      if (distance >= q.radius) continue;
      const volume = q.level * smooth(1 - distance / q.radius);
      const pan = clamp(0.5 + 0.47 * (Math.cos(run.yaw) * dx + Math.sin(run.yaw) * dz), 0, 1);
      left = Math.max(left, volume * (1 - pan));
      right = Math.max(right, volume * pan);
    }
    audio.update(run, trails);
    const pass = 0.26 * smooth((run.speed - 4) / 23);
    assert.equal(gain(audio.passL), pass * left);
    assert.equal(gain(audio.passR), pass * right);
    assert.equal(audio.passL.f.frequency.value, 510 + 540 * (run.speed / 31) + 792 * left);
    assert.equal(audio.passR.f.frequency.value, 510 + 540 * (run.speed / 31) + 792 * right);
    probes++;
  }
  for (const list of audio.sources.cells.values()) busiest = Math.max(busiest, list.length);
}
assert.ok(busiest < posts.length / 10);
const grid = audio.sources;
audio.update(null);
audio.update(run, trails, distant);
assert.equal(audio.sources, grid, 'Pausar no reconstruye las señales');
console.log(
  probes,
  'posiciones con volumen y tono idénticos al barrido completo · máximo de',
  busiest,
  'fuentes por celda'
);

// La pinza pasa sobre tres pares de rodillos por pilona. Los ejes están a
// 222 mm de la línea del cable, también en las pilonas de compresión.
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
  assert.equal(gain(skiersL) + gain(skiersR), 0);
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
  // Cada tabla del jugador suena al apoyarse en el reposapiés, más floja que
  // un rodillo, igual al rebobinar y amortiguada al acelerar.
  const touches = footrestContacts(line);
  assert.equal(touches.length, 2);
  // Lo que añade el apoyo a ese mismo instante sin él.
  const added = (phase, rate = 1) => {
    const heard = () => (audio.chair(ride, (phase - ride.start) / line.speed, rate), gain(audio.left));
    const all = heard(),
      landings = audio.landings;
    audio.landings = [];
    const bare = heard();
    audio.landings = landings;
    return all - bare;
  };
  for (const phase of touches) {
    assert.ok(phase > line.mount && phase - line.mount < 40);
    assert.ok(added(phase) > 0.16 && added(phase) < 0.21);
    assert.equal(added(phase), added(phase));
    assert.ok(added(phase, 12) < 0.06);
  }
  assert.equal(added(line.mount + 60), 0);
  audio.update(null);
  assert.ok(silent());
  audio.set(false);
  audio.chair(ride, t);
  assert.ok(silent());
}
mock.timers.reset();
console.log('Nueve remontes ·', count, 'rodillos del ramal de subida · avance rápido, pausa y silencio');
