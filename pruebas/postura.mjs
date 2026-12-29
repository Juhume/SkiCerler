import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Athlete, Tracks, Powder } from '../fuentes/esquiador.js';
import { SnowSpray } from '../fuentes/polvo.js';
import { RideInput } from '../fuentes/mando.js';
import { SkiRun, ghostAt } from '../fuentes/esqui.js';
import { Rig } from '../fuentes/camara.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';

const pack = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = pack('referencias').paths,
  snow = pack('circuitos');
const athlete = new Athlete(),
  rival = new Athlete(true);
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} frente a ${b}`);
const metric = (mesh) => {
  assert.ok(mesh.mesh.visible && mesh.n > 100 && mesh.j > 600);
  assert.ok(mesh.data.subarray(0, mesh.n * 7).every(Number.isFinite));
  assert.ok(mesh.index.subarray(0, mesh.j).every((i) => i < mesh.n));
};
let count = 0,
  minTip = 2,
  maxError = 0;
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const rig = new Rig({ get: (x, z) => course.snow.height(x, z) });
  const s = new SkiRun(course, 'libre');
  const tracks = new Tracks(course.snow);
  rig.resize(1360, 800);
  const scenes = [
    [8, 3, { tuck: true }],
    [course.length * 0.18, 15, { steer: 0.83 }],
    [course.length * 0.4, 19, { steer: -0.76, brake: true }],
    [course.length * 0.65, 24, { brake: true }],
    [def.jumpAt, 16, { jump: true }],
    [course.length * 0.81, 18, { tuck: true }],
  ];
  for (const [d, v, keys] of scenes) {
    s.reset();
    s.place(d, v);
    s.next = course.gates.filter((g) => g.d < d).length;
    tracks.clear();
    for (let i = 0; i < 18; i++) {
      s.advance(0.1, i > 5 ? {} : keys);
      if (s.completed) break;
      rig.ski(s, 0.1, false, !i);
      assert.ok(rig.p.y - course.snow.height(rig.p.x, rig.p.z) > 0.8);
      assert.ok(Math.abs(rig.cam.rotation.z) < 0.14);
      if (i % 3 === 0) {
        athlete.pose(s, false, rig.cam);
        metric(athlete);
        const ghost = ghostAt(s.history, s.clock - 0.05);
        assert.ok(ghost);
        rival.pose(ghost, true);
        metric(rival);
      }
      athlete.pose(s, true);
      metric(athlete);
      if (i === 3 && !s.airborne) {
        const { data, width } = athlete.photoShadow(s);
        assert.equal(width, 512);
        assert.equal(data.length, width * width * 4);
        assert.ok(data.includes(255) && data.includes(0), 'La foto necesita una silueta recortada');
      }
      tracks.update(s, athlete);
      const p = athlete.joints;
      near(p[0].distanceTo(p[1]), 0.505);
      for (const k of [3, 10]) {
        near(p[k].distanceTo(p[k + 1]), 0.447);
        near(p[k + 2].distanceTo(p[k + 3]), 0.3);
        near(p[k + 3].distanceTo(p[k + 4]), 1.24);
      }
      minTip = Math.min(minTip, p[9].distanceTo(p[16]));
      assert.ok(p[9].distanceTo(p[16]) > 0.115, 'Las espátulas se cruzan');
      if (!s.airborne) {
        for (const tail of athlete.tails)
          maxError = Math.max(maxError, Math.abs(tail.y - course.snow.height(tail.x, tail.z)));
      } else assert.ok(tracks.samples.at(-1).broken);
      count++;
    }
    rig.ski(s, 1 / 60, false, true, true);
    near(rig.cam.rotation.z, 0);
    rig.ski(s, 1 / 60, true, true);
    assert.ok(rig.p.y - course.snow.height(rig.p.x, rig.p.z) > 1.4);
    const pos = rig.project(s.x, s.y + 0.8, s.z);
    assert.ok(pos && pos.x > 0 && pos.x < rig.w && pos.y > 0 && pos.y < rig.h);
  }
  rig.home(); // Volver a la órbita tras utilizar ambas cámaras de descenso.
  assert.ok(Number.isFinite(rig.pitch));
}
console.log(
  'Poses 3D',
  count,
  'separación mínima entre centros de espátulas (m)',
  minTip.toFixed(3),
  'distancia máxima entre cola y nieve (m)',
  maxError.toFixed(3)
);
assert.ok(maxError < 0.095);

// Hacer una foto desde la cámara a ras de nieve conserva los dos surcos,
// incluso al agotar el historial. No deben unirse al descartar una muestra.
const tracks = new Tracks({ height: () => 0 });
const skier = {
  x: 0,
  z: 0,
  brake: 0,
  clock: 0,
  condition: { spray: 1 },
  airborne: false,
  left: { side: -1, yaw: 0, edge: 0, weight: 0.7, slip: 0 },
  right: { side: 1, yaw: 0, edge: 0, weight: 0.3, slip: 0 },
};
const legs = {
  tails: [
    { x: -0.25, z: 0 },
    { x: 0.25, z: 0 },
  ],
};
for (let i = 0; i < 220; i++) {
  skier.z = -i * 0.22;
  for (const tail of legs.tails) tail.z = skier.z;
  skier.clock = i * 0.01;
  tracks.update(skier, legs, false);
}
assert.ok(!tracks.mesh.visible);
tracks.paint(skier, legs);
metric(tracks);
for (let i = 0; i < tracks.j; i += 3) {
  const xs = tracks.index.slice(i, i + 3);
  assert.ok(xs.every((k) => tracks.data[k * 7] < 0) || xs.every((k) => tracks.data[k * 7] > 0));
}
const powder = new Powder(),
  camera = new Rig({}).cam;
powder.update(
  Array.from({ length: 216 }, () => ({
    x: 0,
    y: 0,
    z: -2,
    vx: 1,
    vy: 1,
    vz: -1,
    cloud: true,
    radius: 0.1,
    age: 0.05,
    duration: 0.32,
  })),
  camera
);
metric(powder);
assert.equal(powder.n, 2376);
powder.update([], camera);
assert.ok(!powder.mesh.visible);

// En recta y a igual distancia la cantidad de nieve cambia con la
// velocidad y el tipo de nieve. Al despegar no nacen partículas nuevas.
function wake(speed, spray, hz = 60) {
  const field = new SnowSpray({ height: () => 0 }, true, 25);
  const state = { ...skier, speed, condition: { spray }, grade: 0, cross: 0, yaw: 0, impact: 0 };
  const tails = legs.tails.map((pt) => camera.position.clone().set(pt.x, 0.02, 0));
  state.left.force = state.right.force = 0;
  let emitted = 0;
  for (let i = 0; i < Math.round((20 / speed) * hz); i++) {
    for (const tail of tails) tail.z -= speed / hz;
    field.step(state, 1 / hz, tails);
    emitted += field.flakes.filter((p) => p.age === 0).length;
    assert.ok(field.flakes.length <= field.capacity);
  }
  state.airborne = true;
  for (let i = 0; i < hz; i++) {
    field.step(state, 1 / hz, tails);
    assert.ok(field.flakes.every((p) => p.age > 0));
  }
  assert.equal(field.flakes.length, 0);
  return emitted;
}
assert.ok(wake(20, 1) > wake(10, 1));
assert.ok(wake(20, 1.8) > wake(20, 1) && wake(20, 1) > wake(20, 0.46));
assert.equal(wake(20, 1, 30), wake(20, 1, 90));

// Las espátulas comparten presupuesto con las colas. En recta no lanzan
// nieve al visor. En derrape cada partícula nace junto al esquí que la emite.
for (const gpu of [false, true]) {
  const field = new SnowSpray({ height: () => 0 }, gpu, 37);
  const state = { ...skier, speed: 17, yaw: 0, grade: 0, cross: 0, impact: 0, load: 1 };
  const tips = legs.tails.map((pt) => camera.position.clone().set(pt.x, 0.14, -0.91));
  const tails = legs.tails.map((pt) => camera.position.clone().set(pt.x, 0.04, 0.83));
  let front = 0;
  for (let i = 0; i < 120; i++) {
    if (i === 30) state.brake = 1;
    for (const pt of [...tips, ...tails]) pt.z -= state.speed / 60;
    field.step(state, 1 / 60, tails, tips);
    assert.ok(field.flakes.length <= field.capacity);
    assert.equal(
      field.hasTips,
      field.flakes.some((a) => a.tip)
    );
    if (i < 30) assert.ok(!field.hasTips);
    for (const p of field.flakes.filter((a) => a.tip && !a.age)) {
      assert.ok(Math.abs(p.z - tips[0].z) <= state.speed / 60 + 1e-8);
      assert.ok(p.y > 0 && p.y < 0.14 && p.radius < 0.1);
      front++;
    }
  }
  assert.ok(front > 0);
  state.airborne = true;
  field.step(state, 0.6, tails, tips);
  assert.ok(!field.hasTips && !field.flakes.length);
}
console.log('OK · Silueta, surcos independientes y nieve levantada en 3D.');

// Dos pulsaciones enteras entre cuadros se deben aplicar en sus intervalos,
// sin perder el viraje al leer sólo el último estado del teclado.
const app = { keys: new Set(), pressed: new Map(), view: 'race', dialog: { opened: null } };
const reader = new RideInput(app);
const end = performance.now(),
  start = end - 100;
app.keys.add('ArrowLeft');
reader.capture({ timeStamp: start + 20 });
app.keys.delete('ArrowLeft');
reader.capture({ timeStamp: start + 40 });
app.keys.add('Space');
reader.capture({ timeStamp: start + 60 });
app.keys.delete('Space');
reader.capture({ timeStamp: start + 90 });
const durations = { left: 0, jump: 0, idle: 0 };
reader.advance(
  {
    advance(dt, k) {
      durations[k.steer < 0 ? 'left' : k.jump ? 'jump' : 'idle'] += dt;
    },
  },
  0.1,
  end
);
near(durations.left, 0.02);
near(durations.jump, 0.03);
near(durations.idle, 0.05);
console.log('OK · Gestos de 20 y 30 ms dentro de un cuadro de 100 ms.');

// El ensayo usa un actuador simulado, sin exigir un mando al ejecutar Node.
const pulses = [];
reader.active = true;
reader.actuator = {
  playEffect(mode, params) {
    pulses.push([mode, params.duration]);
    return Promise.resolve('complete');
  },
};
const surface = {
  speed: 70 / 3.6,
  load: 1.75,
  skid: 0,
  condition: { tone: 1 },
  left: { bump: 0.01 },
  right: { bump: 0.01 },
  advance() {},
};
const drive = () => reader.advance(surface, 1 / 60, end);
drive();
app.vibration = true;
surface.load = 1;
drive();
surface.load = 1.75;
surface.airborne = true;
drive();
surface.airborne = false;
surface.speed = 8;
drive();
assert.equal(pulses.length, 0);
surface.speed = 70 / 3.6;
drive();
drive();
assert.deepEqual(pulses, [['dual-rumble', 36]]);
reader.nextBuzz = 0;
surface.skid = 0.8;
drive();
reader.buzz(0.94, true);
assert.deepEqual(
  pulses.map((p) => p[1]),
  [36, 62, 115]
);
console.log('OK · Vibración opcional diferenciada para compresión, derrape y aterrizaje.');

// Una misma curva con ambas cámaras. El brazo que inicia el giro se adelanta,
// el otro sigue en su sitio y el codo sigue alcanzando la empuñadura.
const model = new Athlete();
model.anticipate = true;
const practice = new SkiRun(
  new Course(paths, new PreparedSnow(pack('circuitos')[CIRCUITS[2].id]), CIRCUITS[2]),
  'libre'
);
for (const steer of [-1, 1]) {
  practice.reset();
  practice.place(42, 14);
  let forward = 0;
  for (let i = 0; i < 32; ++i) {
    practice.advance(1 / 90, { steer });
    const p = practice.visiblePose();
    assert.ok(Number.isFinite(p.steer) && Math.abs(p.steer) <= 1);
    athlete.pose(p, true);
    model.pose(p, true);
    for (const k of [3, 10]) {
      near(model.joints[k + 2].distanceTo(model.joints[k + 3]), 0.3);
      near(model.joints[k + 3].distanceTo(model.joints[k + 4]), 1.24);
    }
    const ahead = steer < 0 ? 6 : 13,
      same = 19 - ahead;
    forward = Math.max(forward, athlete.joints[ahead].z - model.joints[ahead].z);
    near(athlete.joints[same].distanceTo(model.joints[same]), 0);
    near(athlete.joints[2].distanceTo(model.joints[2]), 0);
  }
  assert.ok(forward > 0.05 && forward <= 0.11, forward);
}

skier.left.weight = 0.5;
const trackAt = (load) => tracks.section(skier.left, legs.tails[0], 0, 1, load);
const marks = [0, 0.3, 1, 1.8].map(trackAt);
assert.equal(marks[0].opacity, 0);
for (let i = 1; i < marks.length; i++) {
  const p = marks[i - 1],
    q = marks[i];
  assert.ok(q.opacity > p.opacity);
  assert.ok(Math.abs(q.points[0] - legs.tails[0].x) > Math.abs(p.points[0] - legs.tails[0].x));
}
console.log('Esquiador · dos cambios de apoyo, alcance de los dos bastones y cuatro cargas por huella');
