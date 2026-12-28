import assert from 'node:assert/strict';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { DEG } from '../fuentes/dem.js';
import { SNOWS } from '../fuentes/dinamica.js';

// Pista analítica, con coordenadas en metros. Se aísla un efecto por ensayo
// sin modificar la cartografía ni aleatorizar las condiciones de la bajada.
function plane(v = 0, pitch = 0, roll = 0, surface = 'pista', feature = () => 0) {
  const height = (x, z) => 2000 + z * Math.tan(pitch * DEG) + x * Math.tan(roll * DEG) + feature(x, z);
  const snow = {
    height,
    contactHeight: height,
    grade(x, z, a, d = 1.65) {
      const l = Math.sin(a) * d,
        m = -Math.cos(a) * d;
      return (height(x + l, z + m) - height(x - l, z - m)) / (2 * d);
    },
  };
  const course = {
    length: 5000,
    snow,
    gates: [],
    at(d) {
      return { d, x: 0, z: -d, y: height(0, -d), yaw: 0 };
    },
    locate(x, z) {
      return { d: -z, x, z, offset: x, error: 0, yaw: 0 };
    },
    splits: [4890, 4970, 5000],
    finish: { r: 100 },
  };
  const r = new SkiRun(course, 'libre', () => {}, surface);
  r.place(0, v);
  return r;
}
function near(a, b, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, `${a} frente a ${b}`);
}
const still = plane();
still.advance(8, {});
near(still.speed, 0);
near(still.z, 0);
still.advance(2, { tuck: true });
assert.ok(still.speed > 2 && still.speed < 7);
const uphill = plane(8, -10);
uphill.advance(7, {});
near(uphill.speed, 0);
const stop = {};
for (const surface of Object.keys(SNOWS)) {
  for (const pitch of [0, 15, 32]) {
    const r = plane(20, pitch, 0, surface);
    while (r.speed > 0 && r.clock < 18) r.step({ brake: true });
    near(r.speed, 0);
    const d = -r.z;
    r.advance(2, { brake: true });
    near(-r.z, d);
    if (pitch === 15) stop[surface] = d;
  }
}
assert.ok(stop.dura > stop.pista && stop.pista > stop.suelta);
const massEnergy = (s) => 9.81 * s.y + 0.5 * s.speed * s.speed;
for (const pitch of [0, 12, 24]) {
  const r = plane(19, pitch, 8);
  for (let i = 0; i < 720; i++) {
    const old = massEnergy(r);
    r.step({ steer: 0.57 * Math.sin(i / 90), brake: i % 220 < 20 });
    assert.ok(massEnergy(r) <= old + 1e-6, 'Energía sin aportación muscular');
    let load = 0;
    for (const k of [r.left, r.right]) {
      assert.ok(k.frontLoad >= 0 && k.bootLoad >= 0 && k.rearLoad >= 0 && k.drag >= 0);
      load += k.frontLoad + k.bootLoad + k.rearLoad;
    }
    near(load, r.load);
  }
}
const left = plane(16),
  right = plane(16);
left.advance(0.72, { steer: -0.7 });
right.advance(0.72, { steer: 0.7 });
near(left.x, -right.x);
near(left.yaw, -right.yaw);
near(left.speed, right.speed);
near(left.pressure, 1 - right.pressure);
assert.ok(right.left.weight > 0.72 && right.left.force > right.right.force);
right.step({ steer: -0.7 });
assert.ok(right.edge > 0 && right.turn > 0, 'El peso no debe cambiar instantáneamente');
right.advance(0.5, { steer: -0.7 });
assert.ok(right.edge < 0 && right.turn < 0 && right.pressure < 0.36);
const crest = plane(22, 0, 0, 'pista', (_x, z) => -1.6 * (1 + Math.tanh((-z - 16) / 2.8)));
crest.advance(2, {});
assert.ok(crest.jumps > 0 && crest.maxJump > 5 && !crest.wasJump);
const carved = plane(15, 15),
  slid = plane(15, 15),
  fast = plane(28, 15);
for (const s of [carved, slid, fast]) s.advance(0.95, { steer: 0.59, brake: s === slid });
assert.ok(
  carved.skid < slid.skid &&
    carved.speed > slid.speed &&
    Math.abs(carved.skiAngle) < Math.abs(slid.skiAngle)
);
assert.ok(fast.speed / fast.turn > carved.speed / carved.turn && fast.skid > carved.skid);
// Resalte bajo una sola huella. La fuerza sobre cada pie debe cambiar y
// reflejarse en la dirección aunque los controles sean idénticos.
const ridge = (x, z) => 0.075 * Math.exp(-((x + 0.18) ** 2 / 0.049 + (z + 2) ** 2 / 0.72));
const a = plane(9, 0, 0, 'pista', ridge),
  b = plane(9);
let uneven = 0;
for (let i = 0; i < 45; i++) {
  a.step({ steer: 0.2 });
  b.step({ steer: 0.2 });
  uneven = Math.max(uneven, Math.abs(a.pressure - b.pressure));
}
assert.ok(uneven > 0.01 && Math.abs(a.yaw - b.yaw) > 0.001);
function leap(crouch, turn) {
  const r = plane(15, 12);
  let impact;
  r.event = (name, info) => {
    if (name === 'land') impact = info;
  };
  r.advance(0.55, { jump: true });
  r.step({ tuck: crouch });
  assert.ok(r.airborne);
  while (r.airborne && r.clock < 3) {
    near(r.left.weight + r.right.weight, 0);
    r.step({ steer: turn, tuck: crouch });
  }
  assert.ok(impact && impact.distance > 10 && r.flexRate > 0);
  return { r, impact };
}
const rigid = leap(false, 0),
  bent = leap(true, 0),
  angled = leap(false, 1);
near(rigid.impact.distance, angled.impact.distance);
near(rigid.r.x, angled.r.x);
assert.ok(bent.impact.loss < rigid.impact.loss && rigid.impact.loss < angled.impact.loss);
assert.ok(angled.r.speed < rigid.r.speed && rigid.r.speed < bent.r.speed);
console.log(
  'Frenada desde 72 km/h a 15° en planta (m)',
  Object.fromEntries(Object.entries(stop).map(([k, v]) => [k, +v.toFixed(2)]))
);
console.log(
  'Salto a 12°, km/h al aterrizar (erguido, flexionado, cruzado)',
  [rigid, bent, angled].map((p) => +(p.r.speed * 3.6).toFixed(2))
);
console.log(
  'OK · Dos apoyos, energía, cambio de canto, frenada, rasante y aterrizaje a ' + 1 / STEP + ' Hz.'
);
