import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { trajectories } from '../herramientas/trazadas.mjs';
import { visitor } from '../fuentes/accesos.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { Skiers } from '../fuentes/bajadas.js';
import { Survey, clamp, smooth } from '../fuentes/dem.js';
import { Batches, intersectsInstance } from '../fuentes/mallas.js';
import { clothes } from '../fuentes/vestuario.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const skiers = new Skiers(trajectories(get('referencias').paths, get('circuitos')));
const batches = () =>
  new Batches({
    gpu: false,
    api: { memory: { buffer: new ArrayBuffer(12 * 2048 * 4) }, transforms: () => 0 },
  });
const w = {
  camera: new PerspectiveCamera(),
  batches: batches(),
  state: { seconds: 0 },
  quality: 2,
  stats: {},
  dem: new Survey(get('ligero')),
  distance() {
    return this.d;
  },
};
function move(d) {
  w.d = d;
  w.batches.clear(true);
  skiers.move(w);
}

// Evaluar las anclas de place() en CPU con los doce valores de la instancia
// real. La referencia de primer plano es el esqueleto resuelto por Athlete.
function point(a, x, y, z) {
  const knee = smooth((y - 0.34) / 0.28),
    hip = smooth((y - 0.58) / 0.37),
    chest = smooth((y - 0.94) / 0.62);
  const leg = Math.abs(x) < 0.26 ? Math.sign(x) * (1 - hip) : 0;
  const steps = Math.floor((-a[3] - 1) / 2);
  const lower = -a[3] - 1 - 2 * steps;
  const pole = Math.abs(x) >= 0.49 ? 1 - knee : 0;
  x += leg * (a[8] - 0.144 + a[9] * z) + (a[11] - 2) * (0.57 * knee + 0.43 * hip + 0.06 * chest + pole);
  y += (0.21 * pole * steps) / 32;
  z += (0.2 * pole * steps) / 32;
  z +=
    -leg * a[10] +
    (-0.09 - 0.16 * lower) * knee +
    (0.106 + 0.295 * lower) * hip +
    (-0.215 - 0.19 * lower) * chest;
  y -= lower * (0.085 * knee + 0.14 * hip + 0.17 * chest);
  return new Vector3(x, y, z)
    .applyQuaternion(new Quaternion().fromArray(a, 4))
    .add(new Vector3().fromArray(a));
}

// Referencia anterior. Cizalla sin peralte, distancia fija entre botas y
// talla determinada por el anorak. Se conserva para cuantificar el cambio.
function previous(p, body, color, x, y, z) {
  const rhythm = Math.sin(w.state.seconds * 1.76 + (color % 17));
  const turn = clamp(p.bank * 2.45 + 0.13 * rhythm, -1.07, 1.07);
  const lower = clamp(0.33 + 0.62 * p.crouch + 1.05 * p.flex + 0.09 * rhythm, 0.15, 1.12);
  const knee = smooth((y - 0.3) / 0.32),
    hip = smooth((y - 0.58) / 0.37),
    chest = smooth((y - 0.92) / 0.66);
  x += turn * (0.098 * knee + 0.127 * hip - 0.043 * chest);
  z -= lower * (0.12 * knee - 0.19 * hip + 0.25 * chest);
  y -= lower * (0.03 * knee + 0.134 * hip + 0.043 * chest);
  const c = Math.cos(p.yaw + p.skiAngle),
    s = Math.sin(p.yaw + p.skiAngle);
  return new Vector3(c * x - s * z, y - Math.tan(p.pitch) * z, s * x + c * z)
    .multiplyScalar(0.89 + 0.016 * color)
    .add(new Vector3().setFromMatrixPosition(body.transform));
}

// Medir la longitud real hasta los extremos del perfil en cada lado.
// Las cestas de los bastones quedan por fuera de las tablas.
function boards(model, side) {
  const points = [];
  for (let j = 0; j < model.data.length; j += 7) {
    const [x, y, z] = model.data.subarray(j, j + 3);
    if (x * side > 0 && Math.abs(x) < 0.26 && y < 0.17) points.push(z);
  }
  return [Math.min(...points), Math.max(...points)];
}

// Centros del guante y del extremo del bastón. Reutilizar los índices del
// visitante de pie para detectar también errores al adaptar sus vértices.
function equipment(old, model, color, side) {
  const glove = new Vector3(),
    pole = new Vector3();
  let gloves = 0,
    poles = 0,
    cuff = 0;
  for (let j = 0; j < old.data.length; j += 7) {
    const x = old.data[j] * side,
      y = old.data[j + 1];
    if (x <= 0) continue;
    const near = (a, b) => Math.abs(a - b) < 1e-5;
    if (near(Math.abs(y - 1.061), 0.062) && near(Math.abs(old.data[j + 2] + 0.249), 0.0645)) {
      glove.add(new Vector3().fromArray(model.data, j));
      gloves++;
    }
    if (y < 0.01 && x > 0.26) {
      pole.add(new Vector3().fromArray(model.data, j));
      poles++;
    }
    if (near(y, 0.3335) && near(Math.abs(x - 0.144), 0.073)) {
      const ski = clothes(color).ski;
      assert.ok(near(model.data[j + 3] * (ski & 255), model.data[j + 5] * (ski >> 16)));
      cuff++;
    }
  }
  assert.deepEqual([gloves, poles, cuff], [24, 8, 12]);
  return { glove: glove.divideScalar(gloves), pole: pole.divideScalar(poles) };
}

const errors = {};
function compare(part, reference, before, after) {
  const values = (errors[part] ??= []);
  values.push([reference.distanceTo(before), reference.distanceTo(after)]);
}

const cache = new Map();
let samples = 0;
const planes = [];
for (const axis of ['x', 'y', 'z'])
  for (const sign of [-1, 1]) {
    const normal = new Vector3();
    normal[axis] = sign;
    planes.push({ normal, constant: 0 });
  }
const line = { id: 0, count: 1, sample: () => ({ ...line.current }) };
skiers.visible = [line];
for (const trail of skiers.routes)
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 24; k++) {
      const color = (line.id = k % 8);
      const time = (w.state.seconds = (k * trail.duration) / 24);
      line.current = trail.at(time, i);
      move(33.999);
      const body = w.batches.groups.get('esquiando0').model;
      const p = skiers.people[0].p;
      const style = clothes(color);
      assert.equal(body.outfit.ski, style.ski);
      if (!cache.has(color)) cache.set(color, visitor(color, true, false, false, style.pack).freeze());
      const old = cache.get(color);
      move(34.001);
      const { arr, model, used } = w.batches.groups.get('viraje' + color + '-0true');
      assert.equal(used, 1);
      assert.equal(arr.length, 4 * 12);
      assert.ok(arr[3] < 0 && arr.every(Number.isFinite));
      assert.equal(model.n, old.n);
      assert.deepEqual(model.index, old.index);
      assert.deepEqual(skiers.people[0].p, line.current);
      const now = (...a) => point(arr, ...a),
        then = (...a) => previous(p, body, color, ...a);
      // Toda la silueta, incluidos los bastones, cabe en el radio conservador
      // de la pasada de sombras incluso con la cuña abierta y nieve inclinada.
      const center = new Vector3().fromArray(arr);
      for (let j = 0; j < model.data.length; j += 7) {
        const q = now(model.data[j], model.data[j + 1], model.data[j + 2]);
        assert.ok(q.distanceTo(center) < 2.4);
      }
      for (const plane of planes) plane.constant = -plane.normal.dot(center) + 2.4;
      planes[0].constant -= 4.8;
      assert.ok(intersectsInstance(arr, 0, new Vector3(0.7, 1.8, 1.1), planes));
      const joint = (j) => body.joints[j].clone().applyMatrix4(body.transform);
      compare('cadera', joint(0), then(0, 0.958, 0.069), now(0, 0.958, 0.069));
      compare('casco', joint(2), then(0, 1.64, -0.082), now(0, 1.64, -0.082));
      for (const side of [-1, 1]) {
        const n = side === 1 ? 1 : 0;
        const x = side * 0.144;
        const stagger = side * (color % 2 ? 0.052 : -0.064);
        compare('botas', joint(n ? 10 : 3), then(x, 0.17, stagger + 0.02), now(x, 0.17, 0.02));
        const hand = side * (0.275 + (color % 2) * 0.066);
        const { glove, pole } = equipment(old, model, color, side);
        compare('guantes', joint(n ? 13 : 6), then(hand, 1.061, -0.249), now(...glove.toArray()));
        compare('bastones', joint(n ? 14 : 7), then(hand * 1.25, 0, 0.197), now(...pole.toArray()));
        const [oldTip, oldTail] = boards(old, side),
          [tip, tail] = boards(model, side);
        assert.ok(Math.abs(tail - tip - 1.92) < 0.02);
        // tips y tails son referencias sobre la suela a +1,04 y -0,8 m.
        const along = (length) =>
          new Vector3().lerpVectors(body.tails[n], body.tips[n], (length + 0.8) / 1.84);
        compare('espátulas', along(1.1), then(x, 0, oldTip), now(x, 0, tip));
        compare('colas', along(-0.82), then(x, 0, oldTail), now(x, 0, tail));
      }
      samples++;
    }
  }
for (const [part, values] of Object.entries(errors)) {
  const rms = (j) => Math.sqrt(values.reduce((sum, v) => sum + v[j] ** 2, 0) / values.length);
  const before = rms(0),
    after = rms(1);
  console.log(
    part,
    '· raíz del error cuadrático medio en cm',
    (100 * before).toFixed(1),
    '→',
    (100 * after).toFixed(1)
  );
  assert.ok(after < before * 0.7);
}
console.log(samples, 'cambios de detalle en ocho trazadas');

// Frenar sobre nieve plana. El puño puede seguir el cuerpo, pero la punta
// del bastón vuelve al suelo y las botas permanecen apoyadas en la pausa.
w.dem = { get: () => 0 };
line.current = { ...line.current, x: 0, z: -35, yaw: 0, height: 0, speed: 0, bank: 0, skiAngle: 0 };
for (let color = 0; color < 8; color++) {
  line.id = color;
  move(34.001);
  const { arr, model } = w.batches.groups.get('viraje' + color + '-0true');
  const first = arr.slice();
  w.state.seconds += 1.2;
  move(34.001);
  assert.notEqual(arr[11], first[11]);
  move(91.001);
  const far = w.batches.groups.get('viraje' + color + '-0false').model;
  for (const side of [-1, 1]) {
    const { pole } = equipment(cache.get(color), model, color, side);
    assert.ok(Math.abs(point(arr, ...pole.toArray()).y - 0.017) < 1e-5);
    assert.deepEqual(point(arr, side * 0.144, 0.17, 0.02), point(first, side * 0.144, 0.17, 0.02));
    const edges = boards(model, side);
    boards(far, side).forEach((z, k) => assert.ok(Math.abs(z - edges[k]) < 0.015));
  }
}

// Adelantamientos, cambio de tercio cercano y paso por detrás de la cámara.
// La asignación debe ser independiente del orden de dibujo y del perfil.
const sample = skiers.routes[0].at(8, 0);
w.batches = batches();
w.distance = (x) => w.order[x];
skiers.visible = Array.from({ length: 5 }, (_, id) => ({
  id,
  count: 1,
  sample: () => ({ ...sample, x: id, z: id === 4 ? 1 : -1 }),
}));
function pass(order, expected, observer) {
  w.order = order;
  w.state.seconds += 1 / 60;
  w.state.observer = observer;
  move();
  assert.equal(w.stats.skiers, order.length);
  assert.deepEqual(
    skiers.close.map(({ trail }) => trail.id),
    expected
  );
  const slots = new Set();
  for (const person of skiers.close) {
    const { slot, trail } = person;
    assert.ok(!slots.has(slot) && slot >= 0 && slot < 3);
    slots.add(slot);
    const group = w.batches.groups.get('esquiando' + slot);
    assert.equal(group.used, 1);
    assert.equal(group.model.outfit.ski, clothes(trail.id).ski);
    if (person.focus) assert.equal(slot, 0);
  }
  return skiers.people.map((p) => p.slot);
}
const start = [4, 5, 6, 9, 2];
const original = pass(start, [0, 1, 2]);
const rigs = [];
for (let i = 0; i < 3; i++) {
  const { model } = w.batches.groups.get('esquiando' + i);
  model.enableMaterials();
  rigs.push((model.rigging = new RiderRig(model)));
}
pass(start, [0, 1, 2]);
assert.ok(rigs.every((r) => r.upload === r.total));
let uploaded = 0,
  previousUploads = 0;
for (const preserve of [true, false]) {
  for (let i = 0; i < 30; i++) {
    // Sin la identidad anterior, se asignan las plazas por rango de distancia.
    if (!preserve) for (const slot of skiers.slots) slot.trail = null;
    const order = i % 2 ? [6, 4, 5, 9, 2] : [5, 6, 4, 9, 2];
    const current = pass(order, i % 2 ? [1, 2, 0] : [2, 0, 1]);
    if (preserve) assert.deepEqual(current, original);
    for (const rig of rigs) {
      assert.equal(rig.upload, preserve ? rig.base : rig.total);
      if (preserve) uploaded += rig.upload;
      else previousUploads += rig.upload;
    }
  }
}
assert.ok(uploaded < previousUploads / 5);
for (const slot of skiers.slots) slot.trail = null;
pass(start, [0, 1, 2]);
const replacement = pass([4, 8, 6, 5, 2], [0, 3, 2]);
assert.equal(replacement[3], original[1]);
assert.equal(rigs.filter((r) => r.upload === r.total).length, 1);
pass([4, 8, 6, 5, 60], [4, 0, 3], 4);
pass([40, 41, 38, 10, 5], [3, 4]);
pass([40, 41, 38, 39, 39], []);
w.quality = 0;
pass([22, 21, 20, 19, 18], [3, 2, 4]);
w.cpu = true;
w.batches = batches();
pass([11, 10, 9, 8, 7], [3, 2, 4]);
const cpu = [...w.batches.groups].filter(([key]) => key.startsWith('viraje'));
assert.equal(cpu.length, 2);
for (const [key, group] of cpu) {
  const size = 0.89 + Number(key[6]) * 0.016;
  assert.equal(group.arr[3], 1);
  assert.ok(Math.abs(group.arr[8] - size) < 1e-6);
  assert.equal(group.arr[11], 0);
}
console.log(
  'Tres plazas · 30 adelantamientos sin reenviar prendas,',
  uploaded,
  'vértices actualizados frente a',
  previousUploads,
  'con cambio de traje en cada plaza'
);
