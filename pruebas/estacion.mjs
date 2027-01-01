import { checkTransfer } from './embarque.mjs';
import { checkDistantChairs, checkSigns } from './instalaciones.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Survey, wrap, inflate } from '../fuentes/dem.js';
import { Grooming } from '../fuentes/pisado.js';
import { anchor } from '../fuentes/suspension.js';
import { edgeAt } from '../fuentes/lindes.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { Forest, pine } from '../fuentes/bosque.js';
import { Resort } from '../fuentes/estacion.js';
import { SkiLifts, vehicle, terminal, fixedTerminal } from '../fuentes/remontes.js';
import { stored } from '../fuentes/telesquis.js';
import { visitor, clearOfBuildings, layout, flatY } from '../fuentes/accesos.js';
import { Walkways } from '../fuentes/paseo.js';
import { SPOTS } from '../fuentes/camara.js';
import { Vector3 } from 'three';
import { markers, markerShadows } from '../fuentes/esquiador.js';
import { guest } from '../fuentes/visitantes.js';
import { houseModel, Lodges } from '../fuentes/refugios.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { Labels, paintLabels } from '../fuentes/rotulos.js';
import { checkVisitors } from './visitantes.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  snow = get('circuitos');
const { houses, lifts } = resort;
const courses = CIRCUITS.map((def) => new Course(paths, new PreparedSnow(snow[def.id]), def));
const network = new SkiLifts(lifts, houses),
  lodges = new Lodges(houses),
  signs = new TrailSigns({ paths, resort });
const survey = new Survey(get('ligero'));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const delta = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mockCanvas = new Proxy({}, { get: () => () => {} });
const labels = paintLabels(mockCanvas, { paths, resort });
const atlas = [...labels.values()];
for (const l of lifts) assert.ok(labels.has('lift' + l.id));
for (const [i, [x, y, w, h]] of atlas.entries()) {
  assert.ok(x >= 0 && y >= 0 && x + w < 2048 && y + h < 1024);
  for (const [u, v, a, b] of atlas.slice(0, i)) assert.ok(u + a < x || x + w < u || y + h < v || v + b < y);
}
let meshes = 0;
function check(model) {
  const { data, index, n, j, printed } = model.freeze();
  assert.ok(j % 3 === 0 && n >= 3 && n <= 16384 && data.every(Number.isFinite));
  assert.ok(index.every((i) => i < n));
  if (printed)
    for (let k = 0; k < data.length; k += 7) {
      assert.ok(
        data[k + 3] >= 0 && data[k + 3] < 2048 && data[k + 4] >= 0 && data[k + 4] < 2048 && data[k + 6] < 0
      );
    }
  meshes++;
}
for (let id = 0; id < 8; id++) {
  for (const pose of ['cola', 'pista', 'silla']) check(guest(pose, id));
  for (const seated of [true, false])
    for (const detail of [true, false]) {
      check(visitor(id, detail, seated));
      if (!seated) check(visitor(id, detail, false, false, false, true));
    }
  for (const level of [0, 1, 2, 3]) check(pine(level, level < 2 ? id % 4 : id));
}
for (const level of [0, 1, 2]) {
  for (const h of houses) check(houseModel(h, level));
  for (const seats of [4, 6]) {
    const r = seats === 4 ? 2.44 : 2.76;
    check(terminal(r, 0x123456, level));
    check(fixedTerminal(r, 0x123456, level));
    for (let load = 0; load <= 2; load++) check(vehicle(seats, level, load));
  }
}
assert.equal(houses.length, 55);
assert.equal(lifts.length, 19);
assert.equal(network.lines.filter((l) => l.belt).length, 6);
assert.equal(network.lines.filter((l) => l.freeGrip).length, 6);
assert.equal(network.lines.filter((l) => l.data.drive === 'fixed').length, 3);
const controlPoints = network.lines.flatMap((l) => l.supports.filter((a) => a.mapped)).length;
assert.equal(controlPoints, 123);
assert.equal(controlPoints + network.lines.flatMap((l) => l.data.tied ?? []).length, 124);
let carriers = 0;
for (const l of network.lines) {
  const trace = paths.find((p) => p.id === l.data.id && p.lift);
  assert.ok(trace);
  if (l.data.name === 'Castanesa') {
    assert.equal(l.supports.length - 2, 13);
    for (const [x, z] of l.data.tied) {
      assert.ok(trace.line.some(([u, v]) => Math.hypot(u - x, v - z) < 0.015));
      assert.ok(l.data.osm.some(([u, v]) => Math.hypot(u - x, v - z) < 3));
    }
  }
  if (l.data.name === 'Sarrau') {
    assert.equal(l.supports.length - 2, 10);
    assert.ok(Math.abs((l.length - 2 * Math.PI * l.r) * 0.5 - 824) < 0.21);
    assert.ok(Math.abs(l.supports.at(-1).y - l.supports[0].y - 327) < 0.02);
  }
  for (const node of l.supports) {
    if (node.mapped || node.terminal) {
      const [u, v] = l.data.osm?.[node.index] ?? [node.x, node.z];
      assert.ok(
        trace.line.some(([x, z]) => Math.hypot(u - x, v - z) < 0.015),
        l.data.name
      );
      const shift = Math.hypot(u - node.x, v - node.z);
      if (l.data.name === 'Sarrau' && !node.index) assert.ok(Math.abs(shift - 29.5) < 0.02);
      else assert.ok(shift < 3.5, l.data.name + ' pierde la línea de referencia');
    }
    if (node.booth) assert.ok(clearOfBuildings(houses, node.booth.x, node.booth.z, 2.2));
  }
  if (l.belt) continue;
  assert.ok(l.speed > 0 && l.amount > 0);
  let span = 0;
  for (const section of l.sections)
    for (const b of section.spans) {
      assert.equal(b, l.spans[span++], 'Cambió el orden del cable');
      assert.equal(b.cx, b.p.x + b.dx * 0.5);
      assert.equal(b.cy, b.p.y + b.dy * 0.5);
      assert.equal(b.cz, b.p.z + b.dz * 0.5);
      assert.equal(b.radius, 4.5 + b.len * 0.5);
      const gap = Math.hypot(section.x - b.cx, section.y - b.cy, section.z - b.cz);
      assert.ok(gap + b.radius < section.radius);
    }
  assert.equal(span, l.spans.length);
  carriers += l.amount;
  const period = l.travel / l.speed;
  assert.ok(delta(l.position(0), l.position(l.travel)) < 1e-5);
  assert.ok(delta(l.position(l.phase(12)), l.position(l.phase(12 + period))) < 1e-5);
  if (l.data.capacity)
    assert.ok(Math.abs((l.amount * l.data.seats * 3600) / period / l.data.capacity - 1) < 0.01);
  for (const [i, b] of l.spans.entries()) {
    const c = l.spans[(i + 1) % l.spans.length];
    assert.ok(b.interval > 0 && b.interval < l.spacing);
    const p = l.point(b, 1),
      q = l.point(c, 0);
    assert.ok(
      delta(p, q) < 1e-4 && Math.abs(wrap(p.yaw - q.yaw)) < 1e-4,
      'Salto al cambiar de vano en ' + l.data.name
    );
    if (!l.freeGrip) assert.equal(b.guide, false);
    if (l.freeGrip && b.turn) assert.ok(b.guide && b.interval > b.len * 3);
  }
}
function verticalGap(dem) {
  let nearest = Infinity;
  for (const l of network.lines) {
    if (l.belt) continue;
    const half = l.data.seats ? l.data.seats * 0.2675 + 0.115 : 0.18;
    for (let t = 0; t < l.travel; t += 0.65) {
      const p = l.position(t);
      for (const dx of [-half, 0, half]) {
        const [x, y, z] = anchor(p, dx, l.data.seats ? -3.23 : -3, 0);
        const baseline = dem.get(x, z);
        let h = baseline;
        for (const course of courses)
          if (course.snow.inside(x, z)) h = Math.max(h, course.snow.surface(x, z, baseline));
        const clearance = y - h;
        if (clearance < nearest) nearest = clearance;
        assert.ok(clearance > 0, l.data.name + ' roza el terreno en ' + [x, z] + ', margen ' + clearance);
      }
    }
  }
  return nearest;
}
const detailed = new Survey(get('niveles'));
const gaps = [verticalGap(survey), verticalGap(detailed)];
// Cargar sólo las teselas de 50 cm que se cruzan en el recorrido. Leer
// el argumento base64 sin ejecutar los scripts de la edición completa.
class Tiles extends Survey {
  get(x, z) {
    const i = Math.floor((x - 0.25) / 512),
      j = Math.floor((z - 0.25) / 512),
      key = i + j * 32;
    if (!this.tiles.has(key)) {
      const script = readFileSync(new URL('../terreno/' + i + '_' + j + '.js', import.meta.url), 'utf8');
      const values = inflate(script.split('"')[1], 1025, 1024, 32);
      if (this.tiles.size >= 8) this.tiles.delete(this.tiles.keys().next().value);
      this.tiles.set(key, values);
      this.visited.add(key);
    }
    return super.get(x, z);
  }
}
let tiles;
if (process.argv.includes('--detalle')) {
  tiles = new Tiles(get('niveles'));
  tiles.detailed = true;
  tiles.visited = new Set();
  gaps.push(verticalGap(tiles));
  console.log('Relieve de 0,5 m ·', tiles.visited.size, 'teselas bajo los remontes');
}
const groom = new Grooming(paths);
assert.equal(groom.tracks.length, 131);
for (const course of courses) {
  const { x, z } = course.at(course.length * 0.5);
  const read = () => {
    const idx = Math.floor(x - groom.x) + Math.floor(z - groom.z) * groom.size;
    return groom.data.slice(idx * 4, idx * 4 + 4);
  };
  groom.update(x, z);
  const a = read(),
    version = groom.version;
  assert.ok(a[2] > 200, course.def.slug + ' sin nieve preparada en el eje');
  groom.update(x, z);
  assert.equal(groom.version, version);
  groom.update(x + 32, z - 32);
  assert.deepEqual(read(), a, 'Las marcas deben permanecer fijas entre ventanas');
}

// Recorrer la línea en ambos sentidos, con vistas oblicuas y a ambos lados
// del recorte de distancia. Contrastar cada sector con las pruebas originales.
let checked = 0,
  skipped = 0;
for (const cpu of [false, true])
  for (const line of network.lines.filter((l) => !l.belt))
    for (let k = 0; k < 18; k++) {
      const { x, y, z, yaw } = line.position((line.travel * k) / 18);
      const sin = Math.sin(yaw + k),
        cos = Math.cos(yaw + k);
      const far = cpu ? 224.4 : 1455.51;
      const view = {
        camera: { position: { x: x + k * 41, y: y - 11, z: z - 90 } },
        view: [cos, 0, sin, 0, 0, 1, 0, 0, -sin, 0, cos],
        tanX: 1.2,
        tanY: 0.75,
        padX: Math.hypot(1, 1.2),
        padY: 1.25,
        state: { skiing: true },
        cpu,
        distance: Resort.prototype.distance,
      };
      for (const section of line.sections) {
        const { x, y, z, radius, spans } = section;
        checked += spans.length;
        if (view.distance(x, y, z, radius, far + radius) >= 0) continue;
        skipped += spans.length;
        for (const b of spans) assert.equal(view.distance(b.cx, b.cy, b.cz, b.radius, far), -1);
      }
    }
assert.ok(skipped > checked / 4);
console.log('Remontes · se omiten', skipped, 'de', checked, 'pruebas sin ocultar tramos visibles');

// Probar también los constructores que sólo intervienen cerca del embarque.
const groups = new Set();
let placed = 0;
const w = {
  cpu: false,
  dem: survey,
  quality: 2,
  near: true,
  stats: {},
  revision: 1,
  distance: () => 5,
  distanceAtGround: () => 5,
  hidden: () => false,
  state: { skiing: true, track: courses[1], seconds: 5 },
  cards: {
    tiles: labels,
    panel: Labels.prototype.panel,
    add(key, ...args) {
      assert.ok(labels.has(key), key);
      assert.ok(args.every(Number.isFinite));
    },
  },
  batches: {
    use(key, make) {
      if (!groups.has(key)) {
        check(make());
        groups.add(key);
      }
      return {
        hinge(...args) {
          this.add(...args);
        },
        // Cuatro enteros exactos en un flotante, con el dos que los distingue.
        legs(feet) {
          assert.equal(feet.length, 4);
          assert.ok(
            feet.every((v) => Number.isInteger(v) && v >= 0 && v + 2 <= 2 ** 24),
            key
          );
        },
        add(...args) {
          assert.ok(args.every(Number.isFinite), key);
          placed++;
        },
      };
    },
  },
};
network.place(w);
lodges.place(w);
signs.place(w);
assert.equal(w.stats.platforms, 18);
assert.equal(w.stats.entries, 10);
assert.equal(w.stats.terraces, 1);
assert.ok(w.stats.visitors > 50);
assert.equal(
  w.stats.students,
  network.lines.filter((l) => l.belt).reduce((n, l) => n + l.school.count, 0)
);
// Las perchas que esperan en el almacén ya están dibujadas con él.
let waiting = 0;
for (const l of network.lines.filter((l) => l.tow))
  for (let i = 0; i < l.amount; i++) if (stored((l.phase(5) + i * l.spacing) % l.travel)) waiting++;
assert.equal(w.stats.carriers, carriers - waiting);
checkDistantChairs(network);
checkSigns(signs, courses, survey);
assert.ok(signs.poles.length > 2000);
assert.equal(w.stats.edgePoles, signs.poles.length);
for (const route of courses) {
  const poles = signs.poles.filter((p) => p.id === route.def.id);
  assert.ok(poles.length >= route.length / 32);
  for (let i = 0; i < poles.length; i++) {
    const p = poles[i],
      side = Math.sign(p.off);
    const ref = route.at(p.d, p.off);
    assert.ok(distance(p, ref) < 0.02);
    assert.ok(Math.abs(p.off) >= edgeAt(route.def.id, p.d, side) - 0.28);
    assert.ok(route.gates.every((g) => Math.hypot(g.x - p.x, g.z - p.z) >= g.r + 2.5));
    if (!i) continue;
    const q = poles[i - 1];
    assert.ok(p.d - q.d >= 10.5, 'Balizas demasiado próximas');
    if (p.d - q.d < 21) assert.equal(Math.sign(q.off), -side, 'Alternar los márgenes');
  }
}
assert.equal(w.stats.lances, 126);
assert.equal(w.stats.guns, 131);
assert.ok(w.stats.nets > 290 && w.stats.signs > 45);
for (const c of courses) {
  for (const b of [markers(c), markerShadows(c)]) {
    assert.ok(b.data.subarray(0, b.n * 7).every(Number.isFinite));
    assert.ok(b.index.subarray(0, b.j).every((i) => i < b.n));
  }
  const ideal = c.nodes.map((n) => c.at(n.d, c.racingLine(n.d)));
  const safe = (p, r) =>
    assert.ok(
      !ideal.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < r * r),
      c.def.slug + ' ' + JSON.stringify(p)
    );
  for (const p of [...signs.guns, ...signs.boards, ...signs.nets.flat()]) safe(p, 8);
  for (const p of signs.poles) safe(p, 5.7);
  for (const l of network.lines) if (!l.belt) for (const p of l.supports) safe(p, 2.31);
}
const forest = new Forest(get('copas'));
assert.equal(forest.count, 131908);
assert.equal(forest.flight, 89064);
const labert = courses.find((c) => c.def.slug === 'labert');
assert.ok(edgeAt(labert.def.id, 1060, -1) > 16);
assert.ok(edgeAt(labert.def.id, 1060, 1) < 8.7);
assert.ok(edgeAt(labert.def.id, 1120, 1) > 16);
let treeCount = 0,
  minGap = Infinity;
for (const cell of forest.cells) {
  const route = courses.flatMap((c) =>
    c.nodes.filter((p) => Math.abs(p.x - cell.x - 64) < 92 && Math.abs(p.z - cell.z - 64) < 92)
  );
  for (let k = cell.start; k < cell.end; k++) {
    const x = cell.x + forest.points[k],
      z = cell.z + forest.points[k + forest.count],
      h = forest.points[k + forest.count * 2];
    assert.ok(Math.abs(x) < 4000 && Math.abs(z) < 3250 && h >= 4 && h <= 30);
    for (const p of route) minGap = Math.min(minGap, (x - p.x) ** 2 + (z - p.z) ** 2);
    treeCount++;
  }
}
assert.equal(treeCount, forest.count);
assert.ok(Math.sqrt(minGap) > 10 && Math.sqrt(minGap) < 11);
for (const p of labert.nodes) {
  const half = edgeAt(labert.def.id, p.d, 1);
  assert.ok(half >= 7.7 && half - labert.racingLine(p.d) > 4.4);
}
checkVisitors(
  { dem: survey, forest, data: resort, lifts: network, lodges, trails: signs, revision: 1 },
  paths,
  get('circuitos'),
  courses
);
const contacts = new Grooming(paths, { data: resort, lifts: network, forest, trails: signs });
const foot = network.lines.find((l) => l.data.seats).supports[3];
contacts.update(foot.x, foot.z);
const tx = Math.floor(2 * (foot.x - contacts.x) - contacts.size / 2);
const tz = Math.floor(2 * (foot.z - contacts.z) - contacts.size / 2);
assert.ok(contacts.data[(tx + tz * contacts.size) * 4 + 3] > 90, 'Falta sombra local de la pilona');
const moving = new Grooming(paths, { data: resort, lifts: network, forest, trails: signs });
const alpha = (field) => field.data.filter((_, i) => i % 4 === 3);
for (const { x, z } of [foot, ...courses.flatMap((c) => [c.at(0), c.at(c.length * 0.5), c.at(c.length)])]) {
  contacts.update(x, z);
  moving.update(x, z, true);
  const revision = moving.version;
  assert.deepEqual(alpha(moving), alpha(contacts), 'Sombras de contacto durante la bajada');
  moving.update(x, z, true);
  assert.equal(moving.version, revision);
  moving.update(x, z);
  assert.deepEqual(moving.data, contacts.data, 'Pisado y sombras al volver al mapa sin desplazarse');
  moving.update(x, z, true);
  assert.equal(moving.version, revision + 1, 'Reutilizar la ventana de exploración al empezar');
}
for (const dem of [survey, detailed, ...(tiles ? [tiles] : [])]) {
  const walk = new Walkways({
    dem,
    forest,
    data: resort,
    lifts: network,
    lodges,
    trails: signs,
    revision: dem === survey ? 2 : 3,
  });
  for (const { foot, name } of SPOTS.filter((p) => p.near)) {
    const [x, z] = foot,
      p = new Vector3(x, 0, z);
    assert.ok(walk.free(x, z), name + ' empieza dentro de un obstáculo');
    walk.enter(p);
    assert.ok(Math.abs(p.y - walk.floor(x, z) - 1.68) < 1e-5);
  }
  for (const deck of walk.decks) {
    const { l, a, yaw } = deck,
      plan = layout(dem, l, a, yaw);
    checkTransfer(l, a.end, walk);
    const { x, z, deck: y } = plan;
    assert.ok(walk.floor(x, z) >= y - 0.001);
    const sections = plan.joint
      ? [
          [plan.start, y, plan.joint.v, plan.joint.h],
          [plan.joint.v, plan.joint.h, plan.length, plan.base],
        ]
      : [[plan.start, y, plan.length, plan.base]];
    for (const [v0, h0, v1, h1] of sections)
      for (const u of [-0.7, 0, 0.7]) {
        for (const t of [0.08, 0.32, 0.5, 0.89]) {
          const dist = v0 + (v1 - v0) * t;
          const ground = h0 * (1 - t) + h1 * t;
          assert.ok(walk.floor(...plan.local(u, dist)) >= ground - 0.002);
        }
      }
    // Puntos interiores a los faldones laterales y al extremo de la U.
    for (const [j, mesh] of deck.slopes.entries()) {
      for (let k = 0; k < mesh.i.length; k += 51) {
        let u = 0,
          v = 0,
          h = 0;
        for (let i = 0; i < 3; i++) {
          const index = mesh.i[k + i] * 7;
          u += mesh.v[index] / 3;
          h += mesh.v[index + 1] / 3;
          v += mesh.v[index + 2] / 3;
        }
        // La malla de falda se coloca una vez por cada cambio de pendiente.
        for (const [v0, h0, v1, h1] of j ? sections : [[0, y, 1, y]]) {
          const elevation = h + h1 + (h1 - h0) * v;
          const along = j ? v1 + (v1 - v0) * v : v;
          assert.ok(
            walk.floor(...plan.local(u, along)) >= elevation - 0.002,
            l.data.name + ' sin apoyo en el talud ' + [u, along, elevation]
          );
        }
      }
    }
    if (a.apron) assert.ok(Math.abs(walk.floor(...plan.local(0, 12)) - flatY(a)) < 0.005);
    assert.ok(!walk.free(a.x, a.z));
    if (a.booth) assert.ok(!walk.free(a.booth.x, a.booth.z));
  }
  for (const l of network.lines) {
    if (!l.belt) continue;
    const school = l.school;
    school.prepare(dem, walk.world.revision);
    const p = school.position(0, 0),
      q = school.position(school.period, 0);
    assert.ok(delta(p, q) < 1e-5 && Math.abs(wrap(p.yaw - q.yaw)) < 1e-5);
    let prev = p;
    for (let t = 0.1; t < school.period; t += 0.1) {
      const next = school.position(t, 0);
      assert.ok(
        delta(prev, next) < 0.53 && Math.abs(wrap(prev.yaw - next.yaw)) < 0.13,
        l.data.name + ' salto en ' + t
      );
      assert.ok(next.y - dem.get(next.x, next.z) > -0.14, l.data.name + ' queda debajo de la nieve');
      prev = next;
    }
  }
  for (const cell of forest.cells) {
    const x = cell.x + forest.points[cell.start],
      z = cell.z + forest.points[forest.count + cell.start];
    assert.ok(!walk.free(x, z));
  }
  const start = new Vector3(-2099, 0, -64),
    route = network.lines.find((l) => l.data.name === 'Cogulla'),
    index = route.data.osm.findIndex(([x, z]) => Math.abs(x + 2094) < 1 && Math.abs(z + 65) < 1),
    goal = route.supports[index];
  assert.ok(goal.mapped && route.data.matched.includes(index));
  assert.ok(Math.hypot(goal.x + 2092.19, goal.z + 65.09) < 0.03);
  walk.enter(start);
  walk.move(start, goal.x, goal.z);
  assert.ok(walk.free(start.x, start.z) && distance(start, goal) > 1 && distance(start, goal) < 1.9);
}
console.log('Paseo · accesos a pie, obstáculos, rampas y', w.stats.students, 'esquiadores en las cintas');
console.log('Estación ·', treeCount, 'copas, distancia mínima al eje', Math.sqrt(minGap).toFixed(2), 'm');
console.log(
  'Remontes ·',
  lifts.length,
  'líneas,',
  carriers,
  'vehículos, holgura mínima estimada en m',
  gaps.map((g) => g.toFixed(2))
);
console.log(
  'Escenas ·',
  meshes,
  'mallas,',
  placed,
  'instancias,',
  w.stats.signs,
  'señales,',
  w.stats.guns,
  'cañones,',
  w.stats.nets,
  'tramos de red'
);
