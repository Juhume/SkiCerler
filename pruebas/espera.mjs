import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { RiderRig } from '../fuentes/articulacion.js';
import { Survey } from '../fuentes/dem.js';
import { crossing, landing, transfer } from '../fuentes/embarque.js';
import { waitingGesture } from '../fuentes/espera.js';
import { LIGHTS } from '../fuentes/luz.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { guest, jackets, SeatedRider } from '../fuentes/visitantes.js';
import { checkTurnstiles } from './torno.mjs';

const world = {
  state: { seconds: 0 },
  renderer: { lighting: LIGHTS[1] },
  camera: { position: new Vector3(3, 5, 6) },
};
const body = new SeatedRider();
body.enableMaterials();
const rig = (body.rigging = new RiderRig(body));
const plain = new SeatedRider();
const seated = new SeatedRider();
const outfit = body.outfit;
const { boot, sleeve, hand } = outfit;
let boards,
  shoulder,
  firstGlove,
  frames = 0,
  reviews = 0;
const elbows = new Map();
// Capturar los puntos resueltos antes de que las prendas los conviertan en matrices.
outfit.boot = function (b, side, transform) {
  boards = b.n;
  return boot.call(this, b, side, transform);
};
outfit.sleeve = function (b, side, root, elbow) {
  shoulder = root;
  return sleeve.call(this, b, side, root, elbow);
};
outfit.hand = function (b, side, elbow, palm, ...args) {
  assert.ok(Math.abs(shoulder.distanceTo(elbow) - 0.301) < 1e-8);
  assert.ok(Math.abs(elbow.distanceTo(palm) - 0.286) < 1e-8);
  assert.ok((elbow.x - b.gesture.shift) * side > 0.17, 'Codo dentro del anorak');
  if (elbows.has(side)) assert.ok(elbow.distanceTo(elbows.get(side)) < 0.052, 'Salto del codo');
  elbows.set(side, elbow);
  if (side < 0) firstGlove = palm;
  else if (b.gesture.reach > 0.98) {
    const gap = Math.abs(firstGlove.y - palm.y);
    assert.ok(gap > 0.14 && gap < 0.22, 'Los guantes se solapan o se separan demasiado');
    assert.ok(Math.hypot(firstGlove.x - palm.x, firstGlove.z - palm.z) < 0.08, 'Mano fuera del bastón');
  }
  return hand.call(this, b, side, elbow, palm, ...args);
};

for (let id = 0; id < jackets.length; id++) {
  const person = {
    x: 16.321,
    y: 1.482,
    z: -13.13,
    yaw: id * 0.75,
    grade: (id - 4) * 0.12,
    along: -14,
    index: 2,
    i: id % 4,
    id,
  };
  // Al apagar el gesto cada vértice vuelve a la misma instancia. Aplicar aquí
  // la colocación de mallas.js de manera independiente de la matriz del atleta.
  const still = guest('silla', id, 0).freeze();
  plain.wait(world, person, 0);
  assert.deepEqual(plain.index.subarray(0, plain.j), still.index);
  const c = Math.cos(person.yaw),
    s = Math.sin(person.yaw);
  for (let k = 0; k < still.data.length; k += 7) {
    const x = 0.91 * still.data[k],
      y = still.data[k + 1],
      z = 0.97 * still.data[k + 2];
    assert.ok(Math.abs(plain.data[k] - (person.x + c * x - s * z)) < 0.00001);
    assert.ok(Math.abs(plain.data[k + 1] - (person.y + y - person.grade * z)) < 0.00001);
    assert.ok(Math.abs(plain.data[k + 2] - (person.z + s * x + c * z)) < 0.00001);
  }
  elbows.clear();
  let boots,
    skis,
    first,
    left = 0,
    right = 0,
    pauses = 0,
    looks = 0,
    checks = 0;
  for (let frame = 0; frame < 540; frame++) {
    world.state.seconds = frame / 30;
    body.wait(world, person, 1);
    const g = body.waiting;
    assert.ok(Object.values(g).every(Number.isFinite));
    assert.equal(body.gesture, null, 'No dejar un gesto de espera en la siguiente silla');
    left = Math.min(left, g.shift);
    right = Math.max(right, g.shift);
    if (!g.turn && !g.shift && !g.reach) pauses++;
    if (Math.abs(g.turn) > 0.3) looks++;
    if (g.reach > 0.98) checks++;
    const active = body.data.subarray(0, 7 * boards);
    if (!frame) {
      first = rig.matrices.slice();
      skis = active.slice();
      boots = rig.parts.flatMap((part, i) => (part === outfit.kit.boot ? [i + 1] : []));
      assert.equal(boots.length, 2);
      assert.ok(body.index.subarray(0, body.j).every((i) => i < body.n));
      assert.ok(body.data.subarray(0, 7 * body.n).every(Number.isFinite));
    } else {
      assert.ok(rig.upload < body.n / 5, 'Se ha reenviado el cuerpo entero');
      assert.deepEqual(active, skis, 'Deslizamiento de las tablas');
      for (const i of boots) {
        const k = i * 16;
        assert.deepEqual(rig.matrices.subarray(k, k + 16), first.subarray(k, k + 16), 'Bota desplazada');
      }
    }
    assert.ok(rig.matrices.every(Number.isFinite));
    frames++;
  }
  assert.ok(left < -0.03 && right > 0.03 && pauses > 20 && looks > 10);
  if (checks) reviews++;
  elbows.clear();
  world.state.seconds = 0;
  body.wait(world, person, 1);
  assert.deepEqual(rig.matrices, first, 'Rebobinado');
  body.wait(world, person, 1);
  assert.deepEqual(rig.matrices, first, 'Pausa');
  const end = waitingGesture({}, { ...person, along: 1.92 }, 7.31);
  assert.ok(
    Object.values(end).every((v) => v === 0),
    'Gesto en la toma de asiento'
  );
  // El mismo lote puede pasar de una plaza de la cola a otra de la silla.
  // Comparar el relevo con quien nunca hizo el gesto, incluso al cerrar la barra.
  for (const seat of [0.01, 0.26, 0.82, 1]) {
    world.state.seconds = 5.37 + seat;
    plain.wait(world, person, 1);
    for (const rider of [plain, seated]) {
      rider.ride(world, (id + 1) % jackets.length, false, 1, 2, 3, 0.42, seat === 1 ? 0 : 2.606, seat);
    }
    assert.deepEqual(plain.data.subarray(0, 7 * plain.n), seated.data.subarray(0, 7 * seated.n));
    assert.deepEqual(plain.index.subarray(0, plain.j), seated.index.subarray(0, seated.j));
  }
}
assert.ok(reviews > 0 && reviews < jackets.length);
console.log('Espera ·', frames, 'posturas, botas y esquís fijos, ocho identidades, pausa y rebobinado');

// Recorrer los nueve embarques y llegadas. Comparar las llamadas a dibujo de
// transfer con el flujo de crossing, incluidos los cambios de ocupación.
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { lifts, houses } = get('estacion');
const network = new SkiLifts(lifts, houses);
const dem = new Survey(get('ligero'));
checkTurnstiles(network.lines, dem, get('accesos'));
let guests = 0,
  animated = 0,
  atGate = 0;
for (const line of network.lines.filter((l) => l.data.seats)) {
  for (const top of [false, true]) {
    const pass = landing(line, top, dem);
    const { r, s, c } = pass;
    const run = (k, budget, seconds, camera) => {
      const expected = new Set(),
        actors = new Set(),
        poses = [];
      const phase = line.phase(seconds);
      const [x, z] = camera ? [camera.position.x, camera.position.z] : r.local(0, k);
      const y = camera?.position.y ?? dem.get(x, z) + 1.55;
      const key = (o) => [o.x, o.y, o.z, o.id, o.yaw].join('/');
      crossing(pass, phase, (o) => {
        assert.ok(!expected.has(key(o)));
        expected.add(key(o));
      });
      const count = expected.size;
      const draw = (o) => {
        assert.ok(expected.delete(key(o)), 'Pasajero desplazado o repetido en ' + line.data.name);
        guests++;
      };
      const w = {
        state: { seconds, skiing: budget === 0 },
        camera: { position: new Vector3(x, y, z) },
        view: [0, 0, -s, 0, 0, 0, 0, 0, 0, 0, c],
        quality: budget === 1 ? 0 : 2,
        renderer: { lighting: LIGHTS[1], compact: budget === 2 },
        stats: { waiting: 0, leaving: 0, sitting: 0 },
        distance: (a, b, d) => Math.hypot(a - x, b - y, d - z),
        batches: {
          use(name, make, capacity, shade, moving) {
            assert.ok(shade && moving);
            if (name.startsWith('embarque')) {
              assert.equal(capacity, 1);
              assert.ok(!actors.has(name));
              actors.add(name);
              return {
                add() {},
                model: {
                  ride(w, id, eyes, x, y, z, yaw) {
                    draw({ x, y, z, id, yaw });
                  },
                  wait(w, person, strength) {
                    assert.ok(!top && person.seat === 0 && strength >= 0 && strength <= 1);
                    animated++;
                    if (Math.abs(person.along + 8.85) < 1.1) atGate++;
                    if (camera) poses.push({ w, person, strength });
                    draw(person);
                  },
                },
              };
            }
            const id = Number(name.match(/^(?:pasajero|fila[0-9.]+-|torno-persona)(\d+)/)[1]);
            return {
              add(x, y, z, yaw) {
                draw({ x, y, z, id, yaw });
              },
            };
          },
        },
      };
      if (camera) {
        w.camera = camera;
        w.view = camera.matrixWorldInverse.elements;
        w.tanX = 1 / camera.projectionMatrix.elements[0];
        w.tanY = 1 / camera.projectionMatrix.elements[5];
        w.padX = Math.hypot(1, w.tanX);
        w.padY = Math.hypot(1, w.tanY);
      }
      transfer(w, pass, phase);
      assert.equal(w.stats.waiting + w.stats.leaving, count);
      assert.equal(expected.size, 0);
      assert.equal(actors.size, w.stats.sitting + w.stats.waitPoses);
      assert.ok(w.stats.waitPoses <= (top ? 0 : Math.max(0, budget - w.stats.sitting)));
      return { poses, sitting: w.stats.sitting };
    };
    for (let k = 0; k < 18; k++) {
      for (const budget of [0, 1, 2, 3]) run(k % 2 ? 10 : 16, budget, 2.71 * k);
    }
    if (!top && line.data.name === 'Cogulla') {
      // Encuadres de visitantes.py. Al sentarse otro grupo detrás de la
      // cámara no debe desaparecer la mano que comprueba los bastones.
      const camera = new PerspectiveCamera(45, 900 / 564, 0.1, 1000);
      const base = (line.travel + line.mount - (line.data.id % 31)) / line.speed;
      const at = (u, v, h) => {
        const [x, z] = r.local(u, v);
        return new Vector3(x, dem.get(x, z) + h, z);
      };
      camera.position.copy(at(-3.13, 9.12, 2.1));
      camera.lookAt(at(-0.47, 10.72, 1.04));
      camera.updateMatrixWorld(true);
      const glove = plain.outfit.hand;
      let palm,
        previous,
        maxStep = 0;
      plain.outfit.hand = function (b, side, elbow, point, ...args) {
        if (side > 0) palm = point.clone().applyMatrix4(b.transform);
        return glove.call(this, b, side, elbow, point, ...args);
      };
      for (let i = 0; i <= 30; i++) {
        const { poses, sitting } = run(0, 2, base - 33 + i / 30, camera);
        assert.equal(sitting, 0);
        assert.deepEqual(
          poses.map((p) => p.person.id),
          [5, 6]
        );
        const { w, person, strength } = poses[1];
        plain.wait(w, person, strength);
        if (previous) maxStep = Math.max(maxStep, palm.distanceTo(previous));
        previous = palm;
      }
      plain.outfit.hand = glove;
      assert.ok(plain.waiting.reach > 0.99 && maxStep > 0 && maxStep < 0.02, 'Salto del guante');
      const { poses } = run(0, 2, base - 12, camera);
      assert.deepEqual(
        poses.map((p) => p.person.id),
        [1, 2],
        'Una plaza se ha ido fuera del encuadre'
      );
      camera.position.copy(at(3.3, -4.58, 2.1));
      camera.lookAt(at(0, -2.36, 0.98));
      camera.updateMatrixWorld(true);
      assert.equal(run(0, 2, base - 0.5, camera).sitting, 3, 'El embarque visible tiene prioridad');
      console.log(
        'Cogulla · guante hasta',
        (maxStep * 100).toFixed(2),
        'cm por paso y tres plazas al embarcar'
      );
    }
  }
}
assert.ok(animated > 0 && atGate > 0);
console.log(
  'Embarque ·',
  guests,
  'pasos,',
  animated,
  'gestos,',
  atGate,
  'junto al lector y ningún relevo alterado'
);
