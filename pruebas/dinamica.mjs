import assert from 'node:assert/strict';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { DEG } from '../fuentes/dem.js';
import { SNOWS } from '../fuentes/dinamica.js';
import { RideInput } from '../fuentes/mando.js';
import { Rig } from '../fuentes/camara.js';
import { supportLabel } from '../fuentes/reto.js';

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

// La maniobra es de postura. Con igual posición baja, soltar a tiempo
// reduce el ángulo de recepción sin poder dirigir el vuelo.
function receive(side, relax) {
  const r = plane(15, 12);
  let impact;
  r.event = (event, info) => {
    if (event === 'land') impact = info;
  };
  r.advance(0.55, { jump: true });
  do {
    r.step({ steer: relax && r.airTime > 0.22 ? 0 : side, tuck: 1 });
  } while (r.airborne && r.clock < 3);
  assert.ok(impact);
  return impact;
}
for (const side of [-1, 1]) {
  const cross = receive(side, false),
    straight = receive(side, true);
  near(cross.distance, straight.distance);
  near(cross.time, straight.time);
  near(cross.normal, straight.normal);
  assert.ok(Math.abs(straight.alignment) < 9 * DEG && Math.abs(cross.alignment) > 30 * DEG);
  assert.ok(straight.loss < cross.loss);
}

// Una pulsación de 11 pasos a 70 km/h, también si termina dentro de
// la primera imagen. Cronometrar la duración, no contar fotogramas.
function tap(hz, side, ticks = 11) {
  const r = plane(70 / 3.6, 12);
  const app = { keys: new Set(), pressed: new Map(), view: 'race', dialog: {} };
  const controls = new RideInput(app);
  app.keys.add(side < 0 ? 'KeyA' : 'KeyD');
  controls.capture({ timeStamp: 1 });
  app.keys.clear();
  controls.capture({ timeStamp: 1 });
  controls.events[1].time = 1 + 1000 * ticks * STEP;
  for (let frame = 1, elapsed = 0; elapsed < 1.2; frame++) {
    const time = Math.min(1.2, frame / hz);
    controls.advance(r, time - elapsed, 1 + time * 1000);
    elapsed = time;
  }
  assert.equal(r.ticks, 144);
  return r;
}
const fine = tap(60, 1);
assert.ok(fine.x > 0.55 && fine.x < 0.95 && fine.yaw > 0);
for (const hz of [10, 30, 48, 60, 90, 144]) {
  for (const side of [-1, 1]) {
    const r = tap(hz, side);
    near(side * r.x, fine.x);
    near(side * r.yaw, fine.yaw);
    near(r.speed, fine.speed);
  }
}
assert.ok(tap(60, 1, 3).x > 0 && tap(60, 1, 42).x > 3 * fine.x);
const analog = plane(70 / 3.6, 12);
analog.advance(11 * STEP, { steer: 1 });
analog.advance(1.2 - 11 * STEP, {});
assert.ok(analog.x > fine.x * 2);
const key = plane(70 / 3.6, 12);
key.advance(0.6, { steer: 1, digital: true });
assert.ok(key.edge > 0.9 && key.left.weight > key.right.weight);
key.step({ steer: -1, digital: true });
assert.ok(key.keyTime < -0.2);
key.recover();
assert.equal(key.keyTime, 0);
assert.equal(key.edging.active, 0);
console.log('Toque de 92 ms a 70 km/h, desviación a 1,2 s (m)', +fine.x.toFixed(3));

// Las indicaciones deben distinguir un arco limpio de un apoyo que patina,
// la frenada en cuña y la frenada en paralelo en el mismo descenso.
for (const side of [-1, 1]) {
  for (const [controls, expected] of [
    [{ steer: 0.42 * side }, 'Conducido'],
    [{ steer: side, digital: true }, 'Derrape'],
    [{ brake: 1 }, 'En cuña'],
    [{ steer: side, brake: 1, digital: true }, 'Freno paralelo'],
  ]) {
    const r = plane(70 / 3.6, 12);
    r.advance(0.6, controls);
    assert.equal(supportLabel(r.visiblePose(), r.edging), expected);
  }
}

// A la entrada de un giro la mirada precede a la cadera. En cámara
// estable o en el aire el mando por sí solo no gira la vista.
for (const chase of [false, true]) {
  const gaze = (steer, stable, airborne) => {
    const r = plane(16, 12);
    r.steer = steer;
    r.airborne = airborne;
    const camera = new Rig({});
    camera.resize(1280, 720);
    camera.ski(r, 1 / 60, chase, true, stable);
    return camera.yaw;
  };
  const lead = gaze(1, false, false);
  assert.ok(lead > 2 * DEG && lead < 6 * DEG);
  near(lead, -gaze(-1, false, false));
  near(gaze(1, true, false), 0);
  near(gaze(1, false, true), 0);
}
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
