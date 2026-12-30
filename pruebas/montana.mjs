import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TrailNetwork } from '../fuentes/red.js';
import { Survey } from '../fuentes/dem.js';
import { openGrid, gridFor } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';
import {
  MountainRun,
  MountainCourse,
  boardingOptions,
  canBoard,
  BOARD_RADIUS,
  BOARD_SPEED,
  onMap,
} from '../fuentes/libre.js';
import { departures } from '../fuentes/montana.js';
import { PreparedSnow } from '../fuentes/pista.js';
import { DayParty, mountainTraffic } from '../fuentes/grupo.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { SNOWS } from '../fuentes/dinamica.js';
import { checkValley } from './valle.mjs';
import { ejes, perfiles } from '../fuentes/catalogo.js';
import { classify } from '../herramientas/inventario.mjs';

const get = (f) => JSON.parse(readFileSync(new URL('../datos/' + f + '.json', import.meta.url)));
const paths = ejes(classify(get('referencias').paths)),
  profiles = perfiles(get('perfiles')),
  resort = get('estacion');
const data = { paths, profiles, resort },
  network = new TrailNetwork(data);
const dem = new Survey(get('niveles')),
  blocks = get('nieve_jornada');
const grid = await openGrid(blocks);
const snow = new MountainSnow(grid, dem),
  c = new MountainCourse(data, snow);
const lifts = new SkiLifts(resort.lifts, resort.houses);
const space = new Walkways({
  data: resort,
  trails: new TrailSigns(data),
  forest: new Forest(get('copas')),
  lifts,
  lodges: new Lodges(resort.houses),
});
const traffic = await mountainTraffic(network, snow);
const stops = departures(network);
assert.equal(stops.size, 15);
assert.equal(c.family.size, paths.filter(p=>!p.lift && p.type!=='itinerary').length);
for(const p of paths.filter(p=>p.type==='itinerary')){
  assert.ok(!c.family.has(p.id));
  const sample=c.locate(...p.line[Math.floor(p.line.length/2)]);
  assert.equal(sample.path.id,p.id);
  assert.ok(sample.onPiste && sample.mix===1);
}
assert.ok(c.family.size >= 158);
assert.ok(grid.values.byteLength + grid.index.byteLength + grid.bases.byteLength < 32 * 1024 * 1024);
await assert.rejects(openGrid({ '123,0': [0, ''] }), /Tesela/);
assert.equal(
  (await openGrid({ '0,0': blocks['0,0'] ?? Object.values(blocks)[0] }, true)).values.length,
  129 * 129
);

// Nodos existentes con la precisión de origen, juntas físicas continuas,
// transiciones al relieve base y normales idénticas a la nieve de Jornada.
let internal = 0,
  transitions = 0,
  contacts = 0;
for (const key of Object.keys(blocks)) {
  const [x, z] = key.split(',').map(Number);
  const patch = new PreparedSnow(gridFor([x, z, x + 128, z + 128], 128, blocks));
  for (let j = 25; j < 104; j += 8)
    for (let i = 25; i < 104; i += 8) {
      assert.equal(snow.sample(x + i, z + j), patch.h[j * 129 + i]);
      internal++;
    }
  for (let i = 26; i < 100; i += 12) {
    assert.equal(
      snow.contactHeight(x + i + 0.7, z + i + 0.13),
      patch.contactHeight(x + i + 0.7, z + i + 0.13)
    );
    contacts++;
  }
  for (const [dx, dz] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]) {
    const rim = !blocks[[x + dx * 128, z + dz * 128]];
    for (let j = 7; j < 128; j += 16) {
      const u = x + (dx ? 64 + 64 * dx : j) + 0.25,
        v = z + (dz ? 64 + 64 * dz : j) + 0.25;
      if (rim) {
        assert.equal(snow.height(u, v), dem.base(u, v));
        transitions++;
      }
      const a = snow.contactHeight(u - dx * 0.001, v - dz * 0.001);
      const b = snow.contactHeight(u + dx * 0.001, v + dz * 0.001);
      assert.ok(Math.abs(a - b) < 0.035, 'Salto al cruzar ' + key);
    }
  }
}
assert.ok(transitions > 0);
// Comparar cada vértice de las mallas con la lectura independiente.
// Incluir orígenes sobre la cuadrícula de 4 m y los bordes de los anillos
// de 8 y 32 m, también al cambiar de tesela dentro de una misma fila.
let vertices = 0;
const out = new Float32Array(35 * 35);
for (const [left, top] of [
  [-1050, 933],
  [-2304, 768],
  [-4224, -4224],
  [3968, -4096],
  [3968, 3968],
  [-4096, 3840],
]) {
  for (const step of [1, 2, 4, 8, 16, 32, 64, 128]) {
    out.fill(NaN);
    snow.readPatch(out, left, top, step, 35);
    for (let i = 0; i < out.length; i++) {
      const x = left + 0.25 + (i % 35) * step,
        z = top + 0.25 + Math.floor(i / 35) * step;
      assert.equal(out[i], Math.fround(snow.surface(x, z)));
      vertices++;
    }
  }
}
console.log(
  'Montaña ·',
  internal,
  'cotas,',
  contacts,
  'contactos,',
  transitions,
  'bordes con MDT base y',
  vertices,
  'vértices'
);

const start = (p, surface = 'pista', emit = () => {}) => {
  c.spawn = c.start(p.x, p.z, space, p.yaw);
  assert.ok(c.spawn, 'Falta salida en ' + p.stop);
  const s = new MountainRun(c, emit, surface);
  if (p.base) s.startPush = 0;
  return s;
};
for (const [id, p] of stops) {
  const s = start(p);
  assert.ok(space.free(s.x, s.z));
  assert.equal(s.mode, 'libre');
  assert.ok(s.freeSki);
  if (p.base) {
    const available = boardingOptions(network, s).filter((o) => canBoard(s, o.distance));
    assert.deepEqual(
      new Set(available.map((o) => o.lift.key)),
      new Set(
        network
          .exits(id)
          .filter((o) => o.lift)
          .map((o) => o.key)
      )
    );
  }
  const party = new DayParty(s, space, traffic);
  s.collision = () => (!space.free(s.x, s.z, s.height) ? 'fixed' : party.nearPlayer() ? 'person' : null);
  for (let j = 0; j < 480; j++) s.step();
  assert.ok(Number.isFinite(s.y + s.yaw + s.speed + s.meters));
  assert.ok(!s.completed && s.history.length === 0);
  assert.equal(s.recovered, 0, id + ' recuperado en la salida');
  if (!p.base) assert.ok(s.meters > 2, id);
}
assert.equal(canBoard({ airborne: true, speed: 0 }, 1), false);
assert.equal(canBoard({ speed: BOARD_SPEED + 0.01 }, 1), false);
assert.equal(canBoard({ speed: 1 }, BOARD_RADIUS + 0.01), false);
for (const lift of network.lifts) {
  const [x, z] = lift.line[0];
  const s = start({ x, z });
  const option = boardingOptions(network, s).find((p) => p.lift.id === lift.id);
  assert.ok(canBoard(s, option.distance), lift.name);
  const end = stops.get(lift.to);
  assert.ok(end && !end.base);
  assert.ok(Math.hypot(end.x - lift.line.at(-1)[0], end.z - lift.line.at(-1)[1]) < 75);
}

// Cruzar entre pistas con los esquís a su aire. No debe rescatar al
// superar los 35 m respecto a la polilínea original ni registrar un tiempo.
for (const surface of Object.keys(SNOWS)) {
  const simulate = (hz) => {
    const s = start({ x: -2241.01, z: 851.86, yaw: 1.6645826941906818 }, surface);
    const names = new Set();
    for (let j = 0; j < 38 * hz; j++) {
      s.advance(1 / hz, { steer: 0, brake: false, tuck: true, jump: false });
      if (s.p.onPiste) names.add(s.p.path.id);
    }
    assert.ok(names.size >= 2 && s.meters > 100);
    assert.equal(s.recovered, 0);
    assert.equal(s.completed, false);
    assert.equal(s.history.length, 0);
    assert.ok(Number.isFinite(s.speed + s.y + s.grade + s.pitch));
    return [s.ticks, s.speed, s.meters, s.x, s.y, s.z, s.yaw];
  };
  const reference = simulate(60);
  for (const hz of [20, 48, 90, 144]) assert.deepEqual(simulate(hz), reference);
}
for (const [x, z] of [
  [3500, 3000],
  [-3550, -2760],
  [0, -2990],
]) {
  const s = start({ x, z });
  assert.equal(s.p.path, null);
  assert.equal(s.offTrail, 1);
  assert.equal(s.condition.mu, SNOWS.suelta.mu);
  for (let j = 0; j < 1200; j++) s.step();
  assert.ok(!s.completed && s.recovered === 0 && Number.isFinite(s.y));
}
const events = [];
const rider = start(stops.get('pico'), 'pista', (e) => events.push(e));
for (let j = 0; j < 720; j++) rider.step();
const oldMeters = rider.meters,
  oldPos = { x: rider.x, z: rider.z };
rider.collision = () => 'fixed';
rider.step();
assert.equal(rider.meters, oldMeters);
assert.ok(Math.hypot(rider.x - oldPos.x, rider.z - oldPos.z) >= 8);
rider.collision = null;
rider.x = 4000;
rider.step();
assert.equal(rider.obstacle, 'edge');
assert.ok(onMap(rider.x, rider.z));
assert.equal(rider.recovered, 2);
assert.equal(events.filter((x) => x === 'recover').length, 2);
assert.equal(rider.meters, oldMeters);
assert.equal(rider.penalty, 0);

const s = start(stops.get('pico'));
const visitors = new DayParty(s, space, traffic);
// El índice por segundo encierra la misma pareja de nodos que una
// búsqueda completa, también en el último intervalo de cada ruta.
const lines = new Set(traffic.map((p) => p.line));
assert.equal(lines.size, network.sectors.size);
for (const line of lines) {
  const { course, time, first, duration, minX, maxX, minZ, maxZ } = line;
  assert.equal(first.length, Math.ceil(duration) + 1);
  for (const { x, z } of course.nodes) {
    assert.ok(x >= minX && x <= maxX && z >= minZ && z <= maxZ);
  }
  for (let k = 1; k < first.length; k++) {
    const i = first[k];
    assert.ok(i >= first[k - 1] && i < course.n);
    assert.ok(time[i] < k && (time[i + 1] >= k || i + 1 === course.n));
  }
}
let samples = 0;
assert.ok(visitors.count >= 100);
for (let i = 0; i < visitors.count; i++) {
  const p = visitors.people[i];
  const { course } = p.line;
  const at = course.at(course.length / 2);
  s.x = at.x;
  s.z = at.z;
  const now = (p.cycle - p.lead + p.line.duration * 0.5) / p.pace;
  const half = visitors.position(now, i, Infinity);
  assert.deepEqual(visitors.position(now, i), half);
  for (const [x, z] of [
    [p.line.minX - 490, at.z],
    [at.x, p.line.maxZ + 490],
  ]) {
    s.x = x;
    s.z = z;
    assert.equal(visitors.position(now, i), null);
    assert.deepEqual(visitors.position(now, i, Infinity), half);
  }
  s.x = at.x;
  s.z = at.z;
  const v = visitors.sample(now, i);
  if (v) {
    assert.ok(space.free(v.x, v.z));
    assert.ok(Number.isFinite(v.speed + v.yaw + v.bank));
    const repeat = visitors.sample(now + p.cycle / p.pace, i);
    assert.ok(Math.hypot(repeat.x - v.x, repeat.z - v.z) < 1e-6);
    samples++;
  }
  // Al llegar se espera aparcado hasta el siguiente relevo.
  const resting = visitors.sample((p.cycle - 1 - p.lead) / p.pace, i);
  assert.ok(!resting || resting.speed === 0);
}
assert.ok(samples > traffic.length / 2);
console.log(
  'Montaña · 15 salidas, 9 embarques, tres nieves, 20–144 Hz y',
  samples,
  'visitantes en movimiento'
);
checkValley({ data, snow, stops, start, traffic, space, full: process.argv.includes('--valle') });
