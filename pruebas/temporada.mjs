import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Temporada } from '../fuentes/temporada.js';
import { catalogo } from '../fuentes/catalogo.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { snapshot, SNOWS } from '../fuentes/dinamica.js';
import { SkiRun } from '../fuentes/esqui.js';
import { DayLog, DayRun } from '../fuentes/forfait.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { TrailNetwork } from '../fuentes/red.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = get('referencias').paths;
const network = new TrailNetwork({ paths, profiles: get('perfiles'), resort: get('estacion') });
const catalog = catalogo(paths);
const goal = (season, id) => season.goals.find((q) => q.id === id);

// Rectas separadas de 100 m. Con un metro por muestra, los metros de
// descenso únicos se distinguen de la distancia de ida y vuelta.
const trails = [
  ['labert', 'Cerler', 'easy'],
  ['debutante-ampriu', 'Ampriu', 'novice'],
  ['nou-fons', 'Castanesa', 'easy'],
  ['els-salineras', 'Castanesa', 'intermediate'],
  ['pala-dreta', 'Castanesa', 'advanced'],
].map(([key, sector, level], i) => ({
  key,
  name: key,
  sector,
  level,
  length: 100,
  line: [
    [80 * i, 0],
    [80 * i, -100],
  ],
}));
const create = (saved, save) => new Temporada(trails, network, saved, save);
function run(season = create(), key = 'labert', start = 0, extra = {}) {
  const trail = season.byKey.get(key);
  const s = {
    mode: 'libre',
    course: { open: true },
    ski: { id: '' },
    ticks: 0,
    recovered: 0,
    x: trail.line[0][0],
    y: 2000,
    z: -start,
    p: { onPiste: true, yaw: 0 },
    yaw: 0,
    speed: 10,
    brake: 0,
    skid: 0,
    pole: 0,
    tuck: 1,
    condition: SNOWS.pista,
    ...extra,
  };
  season.start(s);
  function step(d, ticks = 12, input = {}) {
    s.ticks += ticks;
    s.z = -d;
    s.season?.step(s, input);
  }
  function to(d) {
    while (Math.abs(d + s.z) > 1) step(-s.z + Math.sign(d + s.z));
    if (-s.z !== d) step(d);
  }
  return { s, season, step, to };
}

const first = run();
first.to(87);
assert.equal(first.season.done.size, 0);
first.to(100);
assert.deepEqual(first.season.data().done, ['labert']);
assert.deepEqual(first.s.season.changes, ['labert']);
assert.equal(goal(first.season, 'limpia').value, 1);

for (const [reason, initial, play] of [
  ['subir', 100, (r) => r.to(0)],
  ['incorporarse abajo', 35, (r) => r.to(100)],
  ['teletransporte directo', 0, (r) => r.step(100)],
  [
    'saltar a meta tras el 80 %',
    0,
    (r) => {
      r.to(80);
      r.step(100);
    },
  ],
  [
    'saltar justo antes de meta y esquiar el último metro',
    0,
    (r) => {
      r.to(80);
      r.step(99);
      r.to(100);
    },
  ],
  [
    'huecos de reloj',
    0,
    (r) => {
      for (let i = 1; i <= 100; i++) r.step(i, 24);
    },
  ],
  [
    'excursión fuera de pista',
    0,
    (r) => {
      r.to(30);
      r.s.p.onPiste = false;
      r.to(65);
      r.s.p.onPiste = true;
      r.to(100);
    },
  ],
  [
    'salir del trazado y volver',
    0,
    (r) => {
      r.to(30);
      r.s.x = 42;
      r.to(65);
      r.s.x = 0;
      r.to(100);
    },
  ],
  [
    'repetir los mismos 40 m',
    0,
    (r) => {
      r.to(40);
      r.to(0);
      r.to(40);
      r.s.p.onPiste = false;
      r.to(80);
      r.s.p.onPiste = true;
      r.to(100);
    },
  ],
]) {
  const r = run(create(), 'labert', initial);
  play(r);
  assert.equal(r.season.done.size, 0, reason);
  assert.equal(r.season.clean, false, reason);
}

// Ni la práctica ni un salto de posición de un solo paso de física
// pueden completar por sí solos el reto de 50 m de Umbra.
const practice = run(create(), 'labert', 0, { drill: { sector: 0 }, ski: { id: 'umbra' } });
practice.to(100);
assert.deepEqual(practice.season.data(), create().data());
const warp = run(create(), 'labert', 0, { ski: { id: 'umbra' } });
warp.step(0, 1, { tuck: 1 });
warp.step(55, 1, { tuck: 1 });
assert.equal(warp.season.skills.umbra, 0);

// El mejor deslizamiento parcial queda disponible aunque se cierre el
// juego antes del siguiente hito. Una nueva bajada no hereda la racha.
const records = [];
const progress = create(null, (data) => {
  records.push(data);
  return true;
});
const glide = (season, n) => {
  const stint = run(season, 'labert', 0, { ski: { id: 'umbra' } });
  for (let i = 0; i <= 12 * n; i++) stint.step(i / 12, 1, { tuck: 1 });
};
glide(progress, 30);
await Promise.resolve();
assert.equal(records.length, 0);
progress.flush();
assert.equal(records.length, 1);
const restart = create(records[0]);
assert.equal(restart.skills.umbra, 30);
glide(restart, 25);
assert.equal(restart.skills.umbra, 30);
glide(restart, 50);
assert.equal(restart.skills.umbra, 50);

const valley = create();
for (const [key, value] of [
  ['pala-dreta', 0],
  ['nou-fons', 1],
  ['nou-fons', 1],
  ['els-salineras', 2],
]) {
  run(valley, key).to(100);
  assert.equal(goal(valley, 'valle').value, value);
  assert.equal(goal(valley, 'limpia').value, 0);
}
assert.equal(valley.done.size, 3);
assert.equal(valley.last, 'els-salineras');

// Los virajes previos a entrar en una pista no cuentan como propios.
// Salir y volver al trazado tampoco conserva la serie de esa pista.
const turns = { total: 2, current: 2 };
const entering = run(create(), 'debutante-ampriu', 0, { turns });
entering.to(10);
turns.current = turns.total = 3;
entering.to(20);
assert.equal(entering.season.linked, 1);
entering.s.p.onPiste = false;
entering.to(25);
entering.s.p.onPiste = true;
entering.to(30);
turns.current = turns.total = 5;
entering.to(40);
assert.equal(entering.season.linked, 2);

// El lector recibe JSON ya decodificado o el valor alternativo de la
// aplicación si el navegador bloquea el acceso o encuentra JSON inválido.
for (const saved of [
  null,
  undefined,
  'roto',
  { v: 99, done: ['labert'] },
  { v: 1, done: 'labert', clean: true, linked: NaN, skills: { bruma: 1.9 } },
])
  assert.deepEqual(create(saved).data(), create().data());
const loaded = create({
  v: 1,
  done: ['nou-fons', null, 'nou-fons', 'desconocida', {}],
  last: 'inexistente',
  clean: true,
  linked: -1,
  skills: { umbra: -99, bruma: '3', ritmo: Infinity, arista: 2, duna: [], ajena: 99 },
});
assert.deepEqual(loaded.data(), {
  ...create().data(),
  done: ['nou-fons'],
  skills: { ...create().skills, arista: 2 },
});
const copy = loaded.data();
copy.done.push('labert');
copy.skills.arista = 30;
assert.equal(loaded.done.size, 1);
assert.equal(loaded.skills.arista, 2);

// El código de almacenamiento de la app devuelve false al fallar setItem.
// Una única escritura agrupa hitos del mismo turno. Recuperar el permiso
// permite volcar después todos los datos acumulados durante el fallo.
let attempts = 0,
  stored,
  blocked = true;
const localStorage = {
  setItem(name, value) {
    attempts++;
    if (blocked) throw new DOMException('Sin espacio', 'QuotaExceededError');
    stored = value;
  },
};
const persistent = create(null, (data) => {
  try {
    localStorage.setItem('cerler.v1.temporada', JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
});
const log = new DayLog(network, 'molino');
const ride = network.exits('molino').find((t) => t.lift);
const other = network.lifts.find((t) => t !== ride);
assert.ok(log.add({ key: ride.key }));
persistent.lift('labert');
persistent.lift('inexistente');
assert.equal(persistent.done.size, 0);
persistent.restoreLifts({ stamps: new Set([other.id]) }, log);
persistent.lift(other.key);
assert.deepEqual(persistent.done, new Set([other.key, ride.key]));
assert.equal(persistent.last, null);
await Promise.resolve();
assert.equal(attempts, 1);
assert.equal(persistent.durable, false);
blocked = false;
persistent.flush();
assert.equal(persistent.durable, true);
assert.equal(attempts, 2);
persistent.flush();
persistent.lift(ride.key);
await Promise.resolve();
assert.equal(attempts, 2);
run(persistent).to(100);
await Promise.resolve();
assert.equal(attempts, 3);
assert.deepEqual(create(JSON.parse(stored)).data(), persistent.data());

// Contrarreloj, prácticas, esquí libre con guía y Jornada usan sus
// observadores reales a 120 Hz, sin llamar a mark ni al contador de giros.
const definition = CIRCUITS.find((c) => c.slug === 'ampriu');
const ampriu = new Course(paths, new PreparedSnow(get('circuitos')[definition.id]), definition);
const real = () => new Temporada(catalog, network);
const race = new SkiRun(ampriu, 'guia');
race.setSkis('umbra');
const chrono = real();
chrono.start(race);
race.advance(80, { tuck: 1 });
assert.ok(race.completed && !race.recovered);
assert.deepEqual(chrono.data().done, ['debutante-ampriu']);
assert.equal(chrono.skills.umbra, 50);
assert.equal(chrono.linked, 0);

for (const entry of [race.sectors[0], race.entries[0]]) {
  const s = new SkiRun(ampriu, 'guia');
  s.setSkis('umbra');
  s.startDrill(entry);
  const ignored = real();
  ignored.start(s);
  s.advance(80, { tuck: 1 });
  assert.ok(s.completed);
  assert.deepEqual(ignored.data(), real().data());
}

const guide = real();
const auto = new SkiRun(ampriu, 'guia', undefined, 'pista', true);
auto.setSkis('bruma');
guide.start(auto);
auto.advance(80);
assert.ok(auto.completed);
assert.deepEqual(guide.data(), real().data());

const user = new SkiRun(ampriu, 'guia', undefined, 'pista', true);
user.setSkis('bruma');
const season = real();
season.start(user);
user.advance(3);
for (let i = 0; i < 5; i++) {
  if (i === 2) {
    user.advance(4.5);
    assert.equal(user.turns.current, 0);
  }
  user.advance(0.5, { steer: i % 2 ? 1 : -1, digital: true });
  user.advance(0.5);
  assert.equal(user.turns.total, i + 1);
  assert.equal(goal(season, 'virajes').value, [1, 2, 2, 2, 3][i]);
  assert.equal(season.skills.bruma, Math.min(3, i + 1));
}
user.advance(80);
assert.ok(user.completed && !user.recovered);
assert.deepEqual(season.data().done, ['debutante-ampriu']);

// Recuperarse y volver a esquiar los últimos diez metros no premia la
// bajada limpia. Una pasada posterior sin recuperación sí da el sello.
const blocks = get('nieve_jornada');
const mirador = network.prepare('mirador', blocks).get('mirador');
for (const reset of [true, false]) {
  const skier = new DayRun(mirador, 'guia', undefined, 'pista');
  const reference = new DayRun(mirador, 'guia', undefined, 'pista');
  season.start(skier);
  for (const s of [skier, reference]) {
    s.advance(6, { tuck: 1 });
    if (reset) s.recover();
    s.advance(120, { tuck: 1 });
  }
  assert.ok(skier.completed);
  assert.equal(skier.recovered, Number(reset));
  assert.deepEqual(snapshot(skier), snapshot(reference));
  assert.deepEqual(skier.entry(), reference.entry());
  assert.equal(season.last, 'mirador');
  assert.equal(goal(season, 'limpia').value, Number(!reset));
  assert.deepEqual(season.data().done, ['debutante-ampriu', 'mirador']);
}
const restored = new Temporada(catalog, network, JSON.parse(JSON.stringify(season.data())));
assert.deepEqual(restored.goals, season.goals);
assert.deepEqual(restored.skills, season.skills);
console.log('Temporada · seguimiento, tres sectores, esquís, remontes, prácticas y persistencia.');

// Barrido adicional de Jornada. Una ruta puede atravesar varias pistas
// completas o usar sólo una variante. Cruzar todos los tramos de la ficha
// sí debe registrarla, aunque el nombre de la ruta sea distinto.
if (process.argv.includes('--jornada')) {
  let total = 0,
    whole = 0;
  for (const family of network.sectors.values()) {
    const courses = network.prepare(family[0].key, blocks);
    for (const route of family) {
      const current = real();
      const s = new DayRun(courses.get(route.key), 'guia', undefined, 'pista');
      current.start(s);
      s.advance(480, { tuck: 1 });
      assert.ok(s.completed && !s.recovered, route.name);
      assert.equal(s.course.route.key, route.key);
      total++;
      for (const trail of catalog) {
        const all = trail.sections.every(([id, a, b]) =>
          route.sections.some(([axis, x, y]) => axis === id && x <= a && b <= y)
        );
        if (!all) continue;
        assert.ok(current.done.has(trail.key), route.name + ' → ' + trail.name);
        whole++;
      }
    }
  }
  assert.equal(total, network.routes.length);
  assert.ok(whole > 0);
  console.log('Jornada ·', total, 'rutas y', whole, 'pasos por pistas completas.');
}
