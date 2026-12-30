// Desde la raíz, node pruebas/muestras.mjs --medir para añadir el muestreo V8.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { trajectories } from '../herramientas/trazadas.mjs';
import { Downhill, Skiers, SkiParty } from '../fuentes/bajadas.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Survey, mix, wrap } from '../fuentes/dem.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Resort } from '../fuentes/estacion.js';
import { Wake } from '../fuentes/estela.js';
import { LIGHTS } from '../fuentes/luz.js';
import { Batches } from '../fuentes/mallas.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiLifts } from '../fuentes/remontes.js';

// Referencia A. El interpolador anterior crea su propio punto en cada llamada.
// B usa los mismos consumidores y ofrece un destino en las consultas internas.
function interpolate(line, q, j) {
  const a = line[Math.max(0, q.i - 1)][j],
    b = line[q.i][j],
    c = line[q.i + 1][j],
    d = line[Math.min(line.length - 1, q.i + 2)][j];
  const t = q.t;
  const v0 = (c - a) * 0.5,
    v1 = (d - b) * 0.5;
  return (b + t * (v0 + t * (3 * (c - b) - 2 * v0 - v1 + t * (2 * (b - c) + v0 + v1)))) * 0.01;
}
class Original extends Downhill {
  sampleInto = undefined;
  sample(seconds, index) {
    const f = (seconds + this.delay) / this.period + index / this.count;
    const time = (f - Math.floor(f)) * this.period;
    return time >= this.duration ? null : this.at(time, index);
  }
  at(time, index) {
    const line = this.lines[index % 2];
    const p = ((line.length - 1) * time) / this.duration;
    const i = Math.min(Math.floor(p), line.length - 2),
      t = p - i;
    const a = line[i],
      b = line[i + 1];
    const read = (j) => mix(a[j], b[j], t) * 0.001;
    const q = { i, t };
    const yaw = a[2] * 0.001 + wrap((b[2] - a[2]) * 0.001) * t;
    return {
      x: interpolate(line, q, 0),
      z: interpolate(line, q, 1),
      yaw,
      skiAngle: read(3),
      bank: read(4),
      crouch: read(5),
      brake: read(6),
      flex: read(7),
      pressure: read(8),
      edge: read(9),
      stance: read(10),
      lead: read(11),
      wedge: read(12),
      pole: read(13),
      fore: read(14),
      impact: read(15),
      height: read(16),
      speed: read(17) * 10,
      slipL: read(18) * 10,
      slipR: read(19) * 10,
      forceL: read(20) * 10,
      forceR: read(21) * 10,
      d: interpolate(line, q, 22),
      offset: interpolate(line, q, 23),
    };
  }
}

const before = { Downhill: Original, Skiers, SkiParty, Wake };
const after = { Downhill, Skiers, SkiParty, Wake };
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  snow = get('circuitos'),
  dem = new Survey(get('ligero'));
// PreparedSnow consume la cadena comprimida de cada recorrido al abrirlo.
const packed = trajectories(paths, structuredClone(snow));
const resort = get('estacion');
const world = {
  lifts: new SkiLifts(resort.lifts, resort.houses),
  trails: new TrailSigns({ paths, resort }),
};

function game(api, count) {
  const skiers = new api.Skiers(packed);
  skiers.routes = skiers.routes.map((r) => new api.Downhill(r));
  // Medir identidades entregadas por at(), incluidas las que descarta la cámara.
  // Sin este contador en las pasadas cronometradas.
  if (count) {
    const seen = new WeakSet();
    for (const trail of skiers.routes) {
      const read = trail.at;
      trail.at = function (t, i, out) {
        const p = read.call(this, t, i, out);
        count.calls++;
        if (!seen.has(p)) {
          seen.add(p);
          count.points++;
        }
        return p;
      };
    }
  }
  const camera = new PerspectiveCamera(60, 1.7, 0.1, 1000);
  const tanY = Math.tan(Math.PI / 6),
    tanX = tanY * camera.aspect;
  const w = {
    camera,
    dem,
    near: true,
    quality: 2,
    stats: {},
    view: camera.matrixWorldInverse.elements,
    state: { style: 1, exploring: true, seconds: 0, surface: 'pista' },
    renderer: { gpu: false, lighting: LIGHTS[1], slow: 0 },
    distance: Resort.prototype.distance,
    hidden: Resort.prototype.hidden,
    tanX,
    tanY,
    padX: Math.hypot(1, tanX),
    padY: Math.hypot(1, tanY),
    batches: new Batches({
      gpu: false,
      api: { memory: { buffer: new ArrayBuffer(12 * 2048 * 4) }, transforms: () => 0 },
    }),
  };
  function start(r, near = false) {
    const route = skiers.routes[r],
      t = route.duration * 0.38,
      p = route.at(t, 0);
    const h = dem.get(p.x, p.z);
    camera.position.set(p.x - 4 * Math.sin(p.yaw), h + (near ? 1.8 : 58), p.z + 4 * Math.cos(p.yaw));
    camera.lookAt(p.x, h + 0.85, p.z);
    camera.updateMatrixWorld(true);
    w.state.seconds = route.period + t - route.delay;
    w.batches.clear(true);
    skiers.place(w);
    return w.state.seconds;
  }
  function step(seconds) {
    w.state.seconds = seconds;
    w.batches.clear(true);
    skiers.move(w);
    return w.stats.skiers;
  }
  return { w, skiers, start, step, api };
}

function sameWake(a, b) {
  assert.equal(a.clock, b.clock);
  assert.equal(a.index, b.index);
  assert.equal(a.route?.id, b.route?.id);
  assert.equal(a.scene.visible, b.scene.visible);
  assert.equal(b.lastPoint, b.painted);
  assert.deepEqual(a.lastPoint, b.lastPoint);
  assert.deepEqual(a.tracks.samples, b.tracks.samples);
  assert.deepEqual(a.spray.flakes, b.spray.flakes);
  assert.deepEqual(a.body.tails, b.body.tails);
  for (const key of ['tracks', 'powder']) {
    const u = a[key],
      v = b[key];
    assert.deepEqual(u.data.subarray(0, u.n * 7), v.data.subarray(0, v.n * 7));
    assert.deepEqual(u.index.subarray(0, u.j), v.index.subarray(0, v.j));
  }
}

const A = game(before),
  B = game(after);
const save = [];
function keep(p) {
  if (p) save.push([p, structuredClone(p)]);
}
const view = (g) => g.skiers.people.map(({ trail, i, p, slot, d }) => [trail.id, i, p, slot, d]);
let checked = 0,
  events = 0;
for (let r = 0; r < CIRCUITS.length; r++) {
  const a = A.skiers.routes[r],
    b = B.skiers.routes[r];
  for (let i = 0; i < b.count; i++) {
    keep(b.at(0, i));
    keep(b.sample(2.789, i));
    for (const f of [0, 0.001, 0.12, 0.333333, 0.513, 1]) {
      assert.deepEqual(a.at(f * a.duration, i), b.at(f * b.duration, i));
      assert.deepEqual(a.sample(f * a.period, i), b.sample(f * b.period, i));
    }
  }
  const start = A.start(r, true);
  assert.equal(start, B.start(r, true));
  // Adelantar, pausar, cambiar la luz y volver atrás con huellas activas.
  for (const [j, dt] of [0, 0.017, 0.041, 0.09, 0.09, 0.12, 0.42, 0.45, 0.03, 0.07, 0.07].entries()) {
    A.w.renderer.lighting = B.w.renderer.lighting = LIGHTS[j % 4];
    A.step(start + dt);
    B.step(start + dt);
    assert.deepEqual(view(A), view(B));
    assert.equal(A.skiers.wakes.length, B.skiers.wakes.length);
    for (const [k, wake] of B.skiers.wakes.entries()) {
      sameWake(A.skiers.wakes[k], wake);
      keep(wake.lastPoint);
      checked++;
    }
  }
  const reference = new before.Wake(dem, false),
    live = new after.Wake(dem, false);
  for (const t of [0.2, 0.22, 0.35, 0.35, 5.4, 5.55, 3.8, 3.8, 14.2]) {
    reference.update(a, t, A.w.camera);
    live.update(b, t, B.w.camera);
    sameWake(reference, live);
    keep(live.lastPoint);
    checked++;
  }
  // Resolver cada cruce en el mismo paso físico, conservando las maniobras.
  const def = CIRCUITS.find((c) => c.id === b.id);
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const run = new SkiRun(course, 'guia', undefined, 'pista', true);
  const sa = new before.SkiParty(a, run, world),
    sb = new after.SkiParty(b, run, world);
  run.collision = () => {
    const got = sb.nearPlayer();
    assert.equal(sa.nearPlayer(), got);
    assert.deepEqual(sa.yieldSide, sb.yieldSide);
    assert.deepEqual(sa.retired, sb.retired);
    events++;
    if (got) return 'person';
  };
  while (!run.completed && run.clock < 300) {
    run.step();
    if (run.ticks % 120 === 0)
      for (let i = 0; i < sb.count; i++) {
        const p = sb.sample(run.clock, i);
        assert.deepEqual(sa.sample(run.clock, i), p);
        if (run.ticks % 1200 === 0) keep(p);
      }
  }
  assert.ok(run.completed);
  // Provocar el encuentro a la llegada también debe decidir la misma colisión.
  run.reset();
  run.ticks = Math.floor(b.duration * 1.1 * 120);
  run.clock = run.ticks / 120;
  const parked = sb.sample(run.clock, 0);
  run.place(parked.d, 5);
  run.x = parked.x;
  run.z = parked.z;
  run.p = course.locate(run.x, run.z, parked.d);
  run.step();
  assert.equal(run.obstacle, 'person');
}

// Dos viajeros recorren la misma línea con una separación de 600 ms.
// La cámara alterna entre ellos sin reiniciar ninguna huella.
function pair(g) {
  const lead = new g.api.Downhill(g.skiers.routes[1]),
    other = new g.api.Downhill(lead);
  lead.count = other.count = 1;
  other.id++;
  other.delay += 0.6;
  g.skiers.visible = [lead, other];
  const start = lead.period + 0.53 * lead.duration - lead.delay;
  g.w.state.company = { run: { speed: 6, height: 0 } };
  return (j) => {
    const route = j % 2 ? other : lead;
    const t = start + j / 60;
    const { x, z, yaw } = route.sample(t, 0);
    Object.assign(g.w.state.company.run, { x, z, yaw });
    g.w.camera.position.set(x, dem.get(x, z) + 2.4, z);
    g.w.camera.updateMatrixWorld(true);
    g.step(t);
    assert.equal(g.skiers.wakes.length, 2);
    assert.equal(g.skiers.wakes[0].route, route);
    assert.equal(g.skiers.wakes[1].scene.visible, true);
    const { left, right, rate } = g.skiers.traffic;
    return [left, right, rate];
  };
}
const pairA = pair(A),
  pairB = pair(B),
  trails = new Map();
for (let j = 0; j < 12; j++) {
  assert.deepEqual(pairA(j), pairB(j));
  for (const [k, wake] of B.skiers.wakes.entries()) {
    sameWake(A.skiers.wakes[k], wake);
    if (trails.has(wake.route)) assert.equal(wake.spray, trails.get(wake.route));
    trails.set(wake.route, wake.spray);
    keep(wake.lastPoint);
    checked++;
  }
}
delete A.w.state.company;
delete B.w.state.company;
for (const [p, values] of save) assert.deepEqual(p, values, 'Una muestra retenida cambió');
assert.ok(checked > 40 && events > 10000);
console.log('Igualdad ·', events, 'decisiones,', checked, 'estelas y', save.length, 'muestras conservadas');

// Vista elevada fija sobre cada pista durante tres segundos a 60 Hz. Se ejecuta
// el movimiento del juego, con su relieve y sus lotes reales, sin dibujar.
const frames = 180;
function traffic(g) {
  let visible = 0;
  for (let r = 0; r < CIRCUITS.length; r++) {
    const start = g.start(r);
    for (let j = 1; j <= frames; j++) visible += g.step(start + j / 60);
  }
  return visible;
}
const countA = { calls: 0, points: 0 },
  countB = { calls: 0, points: 0 };
const total = traffic(game(before, countA));
assert.equal(total, traffic(game(after, countB)));
assert.ok(total > 0 && countA.calls === countB.calls);
assert.equal(countA.points, countA.calls);
assert.ok(countB.points < countA.points * 0.7);
console.log('Consultas ·', countA.calls, 'en', frames * CIRCUITS.length, 'cuadros,', total, 'visibles');
console.log('Objetos de posición distintos ·', countA.points, '→', countB.points);

function median(v) {
  return v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
}
function measure(a, b, run, label) {
  const times = [[], []];
  for (let round = 0; round < 14; round++) {
    for (const k of round % 2 ? [1, 0] : [0, 1]) {
      const start = process.cpuUsage();
      const sum = run(k ? b : a);
      const cpu = process.cpuUsage(start);
      assert.equal(sum, total);
      if (round >= 5) times[k].push((cpu.user + cpu.system) / 1000);
    }
  }
  console.log(label, '· mediana de CPU en ms', ...times.map((v) => median(v).toFixed(2)));
}

// Muestreo adicional de V8. Incluye asignaciones liberadas por el recolector.
// Es una estimación de todo el recorrido, separada del cronómetro y del
// recuento exacto de las posiciones. No mide memoria residente ni vídeo.
async function heap(g) {
  const { Session } = await import('node:inspector/promises');
  const session = new Session();
  session.connect();
  try {
    await session.post('HeapProfiler.startSampling', {
      samplingInterval: 4096,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    for (let n = 0; n < 3; n++) traffic(g);
    const { profile } = await session.post('HeapProfiler.stopSampling');
    return Math.round(profile.samples.reduce((sum, s) => sum + s.size, 0) / (3 * frames * CIRCUITS.length));
  } finally {
    session.disconnect();
  }
}
if (process.argv.includes('--medir')) {
  measure(A, B, traffic, 'Skiers.place y move');
  console.log('Estimación de V8 en bytes asignados por cuadro ·', await heap(A), '→', await heap(B));
}
