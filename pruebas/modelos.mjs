import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3, Euler, BufferGeometry, BufferAttribute } from 'three';
import { Catalogue } from '../fuentes/taller.js';
import { Survey, ORIGIN } from '../fuentes/dem.js';
import { pine } from '../fuentes/bosque.js';
import { SkiLifts, armAngle, cabinType } from '../fuentes/remontes.js';
import { ChairTour, eyes } from '../fuentes/telesilla.js';
import { LIGHTS } from '../fuentes/luz.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { SeatedRider, chairGuest, guest, preparePassengers } from '../fuentes/visitantes.js';
import { jackets, clothes } from '../fuentes/vestuario.js';
import { accessGuest, visitor } from '../fuentes/accesos.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const packed = {};
for (const src of ['sillas', 'terminales', 'telesquis', 'accesos', 'pinos', 'canones']) {
  for (const [key, value] of Object.entries(get(src))) {
    assert.ok(!(key in packed), 'Pieza duplicada ' + key);
    packed[key] = value;
  }
}
const awaiting = new Catalogue({ ...packed });
const catalogue = new Catalogue(packed);
let branches = 0,
  triangles = 0,
  vertices = 0;
for (const name of Object.keys(packed)) {
  const model = catalogue.get(name);
  assert.equal(model, catalogue.get(name));
  assert.equal(model.freeze(), model);
  assert.ok(model.n > 0 && model.n <= 16384 && model.j > 0 && model.j % 3 === 0 && model.j <= 114688, name);
  assert.equal(model.data.length, model.n * 7);
  assert.equal(model.normals.length, model.n * 3);
  assert.equal(model.index.length, model.j);
  assert.ok(
    model.index.every((i) => i < model.n),
    name
  );
  assert.ok(model.data.every(Number.isFinite) && model.normals.every(Number.isFinite));
  for (let i = 0; i < model.n; i++) {
    const [x, y, z] = model.normals.subarray(3 * i, 3 * i + 3);
    const n = x * x + y * y + z * z;
    assert.ok(n >= 0.971 && n <= 1.03, name + ' tiene una normal no unitaria en ' + i);
    const k = 7 * i;
    assert.ok(model.data[k + 6] >= 0 && model.data[k + 6] <= 27);
  }
  triangles += model.j / 3;
  vertices += model.n;
  if (!name.startsWith('fuste-')) continue;
  const variant = Number(name.at(-1)),
    a = model.foliage,
    count = a.length / 14;
  assert.ok(Number.isInteger(count) && count > 120);
  for (let i = 0; i < count; i++) {
    assert.ok(a[i + 12 * count] >= 0 && a[i + 12 * count] <= 3);
    assert.ok(a[i + 13 * count] >= 300 && a[i + 13 * count] < 2000);
  }
  for (const lod of [0, 1, 2, 3]) {
    const crown = pine(lod, variant, model).freeze();
    assert.ok(crown.data.every(Number.isFinite) && crown.index.every((i) => i < crown.n), name);
    for (let i = 0; i < crown.n; i++) {
      const v = crown.data,
        k = i * 7;
      assert.ok(v[k + 3] >= 0 && v[k + 3] < 2048 && v[k + 4] >= 1024 && v[k + 4] < 2048);
      assert.equal(v[k + 6], -2);
    }
  }
  branches += count;
}
assert.equal(catalogue.loaded.size, 60);
// Simular la frontera entre hilos con transferencia de propiedad real.
// Dos mallas se solicitan antes de recibir la respuesta del segundo hilo.
const originalWorker = globalThis.Worker;
const originalSelf = globalThis.self;
let worker,
  request,
  closed = false;
try {
  const first = awaiting.get('ventilador');
  globalThis.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(data) {
      request = structuredClone(data);
    }
  };
  globalThis.self = {
    postMessage(message, transfer) {
      worker.onmessage({ data: structuredClone(message, { transfer }) });
      assert.ok(transfer.every((a) => !a.byteLength));
    },
    close() {
      closed = true;
    },
  };
  await import('../fuentes/decoder.js');
  awaiting.prepare('/* local */');
  const second = awaiting.get('fuste-1');
  self.onmessage({ data: request });
  assert.equal(awaiting.prepared, 58);
  assert.equal(awaiting.loaded.size, 60);
  assert.ok(closed);
  assert.equal(awaiting.get('ventilador'), first);
  assert.equal(awaiting.get('fuste-1'), second);
  for (const [name, part] of catalogue.loaded) assert.deepEqual(awaiting.get(name).freeze(), part, name);
  closed = false;
  await import('../fuentes/pasajeros.js');
  const station = { passengers: preparePassengers('/* pasajeros */') };
  const localRider = chairGuest(station, 1, 0.5).freeze();
  self.onmessage({ data: request });
  assert.ok(closed);
  assert.equal(station.passengers.size, 4 * jackets.length);
  assert.equal(station.passengers.get('1/0.5'), null);
  for (const pose of [1, 0.5, 0, 'acceso'])
    for (let id = 0; id < jackets.length; id++) {
      const sent = station.passengers.get(id + '/' + pose);
      const access = pose === 'acceso';
      const actual = access
        ? accessGuest(station, id, true, false)
        : id === 1 && pose === 0.5
          ? localRider
          : chairGuest(station, id, pose);
      if (sent) {
        if (access) assert.notEqual(actual, sent);
        else assert.equal(actual, sent);
        const { v, i } = sent;
        actual.freeze();
        assert.equal(actual.data, v);
        assert.equal(actual.index, i);
      }
      const expected = (access ? visitor(id) : guest('silla', id, pose)).freeze();
      assert.deepEqual(actual.data, expected.data);
      assert.deepEqual(actual.index, expected.index);
      if (access) {
        const second = accessGuest(station, id, true, false).freeze();
        assert.equal(actual.data, second.data);
        assert.equal(actual.index, second.index);
        for (const [detail, seated] of [
          [false, false],
          [true, true],
        ])
          assert.deepEqual(
            accessGuest(station, id, detail, seated).freeze(),
            visitor(id, detail, seated).freeze()
          );
      }
      if (sent) {
        const xyz = new Float32Array(expected.n * 3);
        for (let k = 0; k < expected.n; k++) xyz.set(expected.data.subarray(7 * k, 7 * k + 3), 3 * k);
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(xyz, 3));
        geometry.setIndex(new BufferAttribute(expected.index, 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        assert.deepEqual(actual.normals, geometry.getAttribute('normal').array);
        const { min, max } = geometry.boundingBox;
        assert.deepEqual(new Vector3().copy(actual.extent), min.clone().negate().max(max));
      }
    }
  assert.equal([...station.passengers.values()].filter(Boolean).length, jackets.length);
  globalThis.Worker = class {
    constructor() {
      throw new Error('Worker bloqueado');
    }
  };
  const local = new Catalogue(get('pinos'));
  const blocked = { passengers: preparePassengers('/* sin acceso a hilos */') };
  assert.equal(blocked.passengers, undefined);
  assert.deepEqual(chairGuest(blocked, 3).freeze(), guest('silla', 3).freeze());
  local.prepare('/* local */');
  assert.equal(local.prepared, 0);
  assert.deepEqual(local.get('fuste-1'), second);
} finally {
  globalThis.Worker = originalWorker;
  globalThis.self = originalSelf;
}
console.log('Blender · precarga, transferencia, acceso simultáneo y lector sin worker verificados');
console.log('Telesillas · tres posturas de cada pasajero idénticas con y sin precarga');
console.log(
  'Blender ·',
  catalogue.loaded.size,
  'piezas,',
  vertices,
  'vértices,',
  triangles,
  'triángulos,',
  branches,
  'ramilletes'
);

assert.deepEqual(
  LIGHTS.map((l) => l.channel),
  [0, 1, 2, 1]
);
for (const l of LIGHTS) {
  assert.ok(Math.abs(l.sun.length() - 1) < 1e-6 && l.sun.y > 0);
  assert.ok(Math.abs((Math.asin(l.sun.y) * 180) / Math.PI - l.elevation) < 0.01);
  assert.ok(Math.abs(l.sun.x + l.sun.y * l.projection.x) < 1e-6);
  assert.ok(Math.abs(l.sun.z + l.sun.y * l.projection.y) < 1e-6);
  assert.equal(l.channelMask.getComponent(l.channel), 1);
  assert.ok(
    [...l.key, ...l.haze, ...l.glow, ...l.sky, l.passages].every((x) => Number.isFinite(x) && x > 0)
  );
}
assert.ok(
  LIGHTS[0].sun.x > 0 && LIGHTS[2].sun.x < 0 && LIGHTS[1].sun.y > LIGHTS[0].sun.y && LIGHTS[3].cloudy === 1
);

const { paths } = get('referencias'),
  scene = get('estacion'),
  scan = get('vuelo'),
  flight = get('estructuras');
assert.equal(scan.tiles.length, 20);
assert.equal(scan.epsg, 25831);
assert.equal(scan.year, 2023);
assert.equal(new Set(scan.tiles.map((q) => q.id)).size, scan.tiles.length);
for (const k of ['points', 'bytes'])
  assert.equal(
    scan.tiles.reduce((n, t) => n + t[k], 0),
    scan[k]
  );
assert.equal(scan.points, 200471116);
assert.ok(scan.tiles.every((t) => /^[0-9a-f]{64}$/.test(t.sha256)));
const area = new Set(scan.tiles.map((t) => t.e / 1000 + ',' + t.n / 1000));
// Comprobar la continuidad de las hojas incluso donde la línea cruza su borde.
function covered(x, z, name) {
  const key = Math.floor((ORIGIN[0] + x) / 1000) + ',' + (Math.floor((ORIGIN[1] - z) / 1000) + 1);
  assert.ok(area.has(key), name + ' fuera del vuelo de 2023 en ' + key);
}
function trace(line, name) {
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [u, v] = line[i],
      steps = Math.ceil(Math.hypot(u - x, v - z) / 2);
    for (let j = 0; j <= steps; j++)
      for (const dx of [-20, 20])
        for (const dz of [-20, 20])
          covered(x + dx + ((u - x) * j) / steps, z + dz + ((v - z) * j) / steps, name);
  }
}
for (const c of CIRCUITS) trace(paths.find((p) => p.id === c.id).line, c.name);
const error = [],
  supports = [];
let sections = 0;
for (const l of scene.lifts.filter((l) => l.seats)) {
  trace(l.nodes, l.name);
  const f = flight.lines[l.id];
  if (!f) {
    assert.equal(l.name, 'Sarrau');
    continue;
  }
  for (const row of f.observations) supports.push(Math.abs(l.nodes[row.i][2] - row.height));
  for (const row of f.spans) {
    const k = row.span,
      a = l.nodes[k][2],
      b = l.nodes[k + 1][2];
    sections++;
    for (const [t, h] of row.reference) {
      assert.ok(t >= 0 && t <= 1);
      const y = a * (1 - t) + b * t - 4 * l.sag[k] * t * (1 - t);
      error.push(Math.abs(y - h));
    }
  }
}
// Ajuste a muestras de entrada. No estima el error externo del mapa.
const median = (a) => a.toSorted((x, y) => x - y)[Math.floor(a.length * 0.5)];
assert.equal(sections, 72);
assert.equal(error.length, 676);
assert.equal(supports.length, 79);
assert.ok(median(error) < 0.13 && Math.max(...error) < 4.4);
assert.ok(median(supports) < 0.2 && Math.max(...supports) < 3.8);
console.log(
  'LiDAR ·',
  scan.tiles.length,
  'hojas,',
  supports.length,
  'apoyos con cota y',
  sections,
  'vanos con',
  error.length,
  'muestras de ajuste'
);

const lifts = new SkiLifts(scene.lifts, scene.houses);
const dem = new Survey(get('ligero'));
const rig = {
  p: new Vector3(),
  pivot: new Vector3(),
  r: 1,
  orient(fov) {
    assert.ok([this.yaw, this.pitch, ...this.p.toArray(), fov].every(Number.isFinite));
    assert.ok(fov > 35 && fov < 90);
  },
};
const app = { data: { paths }, dem, resort: { lifts }, w: 1280, h: 720, rig };
const tour = new ChairTour(app);
const linked = [];
assert.equal(tour.lines.length, 9);
for (let i = 0; i < tour.lines.length; i++) {
  tour.begin(i);
  const line = tour.line;
  if (tour.course) linked.push(tour.course.slug);
  assert.ok(tour.duration > 95 && tour.duration < 760);
  assert.ok(catalogue.get('silla-' + line.data.seats + '-' + cabinType(line)));
  for (const span of line.spans) {
    for (const t of [0, 0.5, 1]) {
      const angle = armAngle(span, t, true);
      assert.ok(angle >= 0 && angle <= 2.606);
      if (!span.up || span.turn) assert.equal(angle, 2.606);
      assert.equal(armAngle(span, t, false), 2.606);
    }
  }
  for (let j = 0; j <= 96; j++) {
    const t = (j / 96) * tour.duration;
    const { seconds, point } = tour.place(t);
    const actual = line.position(line.phase(seconds));
    assert.ok(
      Math.hypot(point.x - actual.x, point.y - actual.y, point.z - actual.z) < 1e-5,
      line.data.name
    );
    for (const onboard of [true, false]) {
      tour.onboard = onboard;
      tour.view({ app, time: t, manual: false, reduced: false, state: {} });
      const p = rig.p;
      if (onboard) {
        const seat = (line.data.seats - 1) * 0.2675;
        const expected = (pitch) =>
          new Vector3(seat, ...eyes(line.restraint(line.phase(seconds))))
            .applyEuler(new Euler(pitch, -point.yaw, 0, 'YXZ'))
            .add(point);
        assert.ok(p.distanceTo(expected(point.pitch)) < 1e-6);
        const first = p.clone();
        tour.view({ app, time: Math.max(t - 0.7, 0), manual: false, reduced: false, state: {} });
        tour.view({ app, time: t, manual: false, reduced: true, state: {} });
        assert.ok(p.distanceTo(expected(0)) < 1e-6);
        tour.view({ app, time: t, manual: false, reduced: false, state: {} });
        assert.ok(p.equals(first), 'Rebobinado del telesilla ' + line.data.name);
      } else assert.ok(p.y >= dem.get(p.x, p.z) + 0.839);
    }
  }
}
assert.deepEqual(linked.sort(), ['cogulla', 'labert', 'marmotas']);
const passenger = new SeatedRider();
passenger.enableMaterials();
const mock = {
  state: { seconds: 4.29 },
  camera: { position: new Vector3(1, 2, 4) },
  renderer: { lighting: LIGHTS[1] },
};
const countColor = (subject, rgb) => {
  const c = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
  let total = 0;
  for (let i = 3; i < 7 * subject.n; i += 7) {
    if (c.every((value, k) => Math.abs(subject.data[i + k] * 255 - value) < 0.001)) total++;
  }
  return total;
};
assert.equal(new Set(jackets).size, 8);
for (let i = 0; i < jackets.length; i++) {
  const outfit = clothes(i);
  assert.equal(clothes(i + jackets.length), outfit);
  for (const seat of [1, 0.5, 0]) {
    passenger.ride(mock, i, false, 0, 0, 0, 0.68, 2.606, seat);
    for (const [part, tint] of Object.entries({
      abrigo: outfit.coat,
      pantalon: outfit.pants,
      casco: outfit.helmet,
      tabla: outfit.ski,
    })) {
      assert.ok(countColor(passenger, tint) >= 6, part + ' de pasajero ' + i + ' al sentarse ' + seat);
    }
    const jacket = passenger.outfit.jacketMesh;
    passenger.outfit.dress(i, true);
    assert.equal(passenger.outfit.jacketMesh !== jacket, outfit.pack);
  }
}
for (const eyes of [false, true])
  for (const angle of [0, 0.126, 0.31, 1.42, 2.606])
    for (let i = 0; i < 8; i++) {
      passenger.ride(mock, i, eyes, 0, 0, 0, 0.68, angle);
      const k = passenger.n * 7;
      assert.ok(k > 50000 && passenger.data.subarray(0, k).every(Number.isFinite));
      assert.ok(passenger.appearance.subarray(0, k).every(Number.isFinite));
      assert.ok(passenger.index.subarray(0, passenger.j).every((v) => v < passenger.n));
    }
console.log(
  'Viajes · 9 telesillas, dos cámaras y tres conexiones a pistas. Posturas y material verificados.'
);

// En la ruta de CPU la misma posición del búfer codifica, según el tipo
// de malla, opacidad (viajero) o nieve acumulada (elemento de la estación).
const raster = new WebAssembly.Instance(
  new WebAssembly.Module(readFileSync(new URL('../datos/raster.wasm', import.meta.url)))
).exports;
const mem = raster.memory.buffer;
new Float32Array(mem, raster.camera(), 16).set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
new Float32Array(mem, raster.transforms(), 12).set([0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0]);
const cloth = new Float32Array(mem, raster.buffer(), 21);
new Uint16Array(mem, raster.indices(), 3).set([0, 1, 2]);
for (const [i, [x, y]] of [
  [-1, -1],
  [1, -1],
  [0, 1],
].entries())
  cloth.set([x, y, -2, 0.25, 0.5, 0.75, 1], i * 7);
const pixels = new Uint8Array(mem, raster.pixels(), 32 * 32 * 4);
const at = 4 * (16 + 32 * 16);
for (const live of [0, 1])
  for (const snowy of [0, 1]) {
    raster.begin(32, 32, 14, 1, 0, 24, 1, 0, 0, 0, 8, live, 1);
    pixels.fill(0);
    raster.instances(3, 3, 1, snowy, 1);
    assert.deepEqual([...pixels.subarray(at, at + 4)], [63, 127, 191, 255]);
  }
console.log('Vestuario · 8 conjuntos en tres posturas y color del tejido en WebAssembly');
