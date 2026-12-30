// Quien baja de la silla: deja el andén sin saltos, elige una pista que no es
// la del jugador, no atraviesa nada ni a nadie y se aparta de quien espera.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TrailSigns } from '../fuentes/balizas.js';
import { Forest } from '../fuentes/bosque.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Survey } from '../fuentes/dem.js';
import { RISEN, crossing, landing } from '../fuentes/embarque.js';
import { DayParty, schedule } from '../fuentes/grupo.js';
import { Arrivals, NEARBY } from '../fuentes/llegadas.js';
import { Walkways } from '../fuentes/paseo.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { TrailNetwork } from '../fuentes/red.js';
import { Lodges, terraceGuests, terracePlan } from '../fuentes/refugios.js';
import { SkiLifts } from '../fuentes/remontes.js';

const data = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = data('referencias'),
  station = data('estacion'),
  snow = data('circuitos');
const dem = new Survey(data('ligero'));
const resort = {
  dem,
  revision: 1,
  data: station,
  lifts: new SkiLifts(station.lifts, station.houses),
  lodges: new Lodges(station.houses),
  trails: new TrailSigns({ paths, resort: station }),
  forest: new Forest(data('copas')),
};
const walk = new Walkways(resort);
const network = new TrailNetwork({ paths, resort: station, profiles: data('perfiles') });
const courses = CIRCUITS.map((def) => new Course(paths, new PreparedSnow(snow[def.id]), def));
const arrivals = new Arrivals(
  resort,
  network,
  courses.map((c) => c.path),
  () => walk
);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const view = { state: { seconds: 0, skiing: false }, camera: { position: { x: 1e5, z: 1e5 } } };
const watch = (seconds) => {
  view.state.seconds = seconds;
  arrivals.watch(view);
};
const follow = (run) => {
  view.state.skiing = !!run;
  arrivals.begin(run);
  watch(view.state.seconds);
};

assert.equal(arrivals.summits.length, 9);
for (const step of arrivals.prepare({ x: 0, z: 0 }, Infinity)) void step;
assert.ok(arrivals.summits.every((s) => s.ready));

// Relevo con la silla: el último pasajero que dibuja el andén y el primero
// que esquía están en el mismo sitio, a la misma altura de rodillas.
for (const summit of arrivals.summits) {
  const { line } = summit;
  const pass = landing(line, true, dem);
  for (let t = 0; t < 40; t += 0.02) {
    const riders = new Map();
    crossing(pass, line.phase(t), (p) => riders.set(p.index * 8 + p.i, p));
    for (const person of summit.gather(t + 0.02)) {
      const before = riders.get(person.key);
      if (!before) continue;
      const p = summit.pose(person, t + 0.02);
      assert.ok(
        Math.hypot(p.x - before.footX, p.z - before.footZ) < 0.12,
        line.data.name + ' salta al andén'
      );
      assert.ok(Math.abs(before.along - RISEN) < 0.12 && Math.abs(p.yaw - before.yaw) < 0.05);
    }
  }
}

// Bajadas completas: velocidad acorde con el movimiento, sin obstáculos y con
// un cuerpo de distancia. La salida del jugador queda siempre libre.
function survey(summit, course, from, to) {
  const start = course?.nodes[0];
  const name = summit.line.data.name + (course ? ' desde ' + course.def.title : '');
  let last = new Map(),
    closest = Infinity,
    people = 0;
  const step = 0.2;
  for (let t = from; t < to; t += step) {
    watch(t);
    const now = new Map();
    for (const person of summit.gather(t)) {
      const p = summit.pose(person, t);
      assert.ok([p.x, p.z, p.yaw, p.speed, p.bank, p.crouch].every(Number.isFinite), name);
      if (p.d > 1) assert.ok(walk.free(p.x, p.z), name + ' choca a ' + p.d.toFixed(0) + ' m');
      const before = last.get(person.key);
      if (before) {
        const speed = gap(p, before) / step;
        const error = Math.abs(speed - (p.speed + before.speed) / 2);
        assert.ok(error < 2.3, name + ' patina a ' + p.d.toFixed(0) + ' m: ' + error.toFixed(2) + ' m/s');
      }
      for (const [key, other] of now)
        assert.ok(gap(p, other) > 0.4, name + ' se superponen ' + key + ' y ' + person.key);
      if (start) closest = Math.min(closest, gap(p, start));
      now.set(person.key, p);
    }
    // Nadie desaparece a la vista de quien está mirando.
    const eye = arrivals.runner ?? view.camera.position;
    for (const [key, p] of last)
      if (!now.has(key)) assert.ok(gap(p, eye) > (p.speed ? NEARBY : 60) - 5, name + ' se esfuma');
    people = Math.max(people, now.size);
    last = now;
  }
  assert.ok(people > 4, name + ' sin gente');
  return closest;
}
const at = ({ nodes }) => ({ x: nodes[0].x, z: nodes[0].z, speed: 0 });
for (const summit of arrivals.summits) {
  follow(null);
  survey(summit, null, 5, 125);
  // Cada camino empieza en el andén y acaba en su pista.
  for (const route of summit.routes) {
    const path = summit.paths.get(route);
    assert.ok(path.length > 300 && path.nodes[0].d === 0, route.name);
    for (let i = 1; i < Math.min(path.n, 200); i++) {
      const turn = path.nodes[i + 1].yaw - path.nodes[i].yaw;
      assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.8, route.name + ' da un quiebro');
    }
  }
}
for (const course of courses) {
  const start = at(course);
  for (const summit of arrivals.summits) {
    if (gap(summit, start) > 100) continue;
    follow({ course, ...start });
    const names = summit.options.map((r) => r.name);
    assert.ok(names.length > 1 && !names.includes(course.def.title), course.def.title + ' compartida');
    const closest = survey(summit, course, -3, 100);
    assert.ok(closest > 2.5, course.def.title + ': pasan a ' + closest.toFixed(1) + ' m de la salida');
  }
}

// Alguien parado en mitad del camino: le rodean. Sin apartarse, chocarían.
{
  const summit = arrivals.summits.find((s) => s.line.data.name === 'Cogulla');
  const q = summit.paths.get(summit.routes[0]).at(60);
  const run = { x: q.x, z: q.z, height: 0, speed: 0, ticks: 0, clock: 0 };
  follow(run);
  let closest = Infinity,
    contacts = 0;
  for (let t = 0; t < 90; t += 0.1) {
    watch(t);
    run.clock = t;
    contacts += arrivals.touch(run);
    for (const person of summit.gather(t)) closest = Math.min(closest, gap(summit.pose(person, t), run));
  }
  assert.ok(!contacts && closest > 1.6 && closest < 6, 'Paso a ' + closest.toFixed(2) + ' m');
  // Empujar a alguien hasta el borde de la pista sí es un choque.
  follow(run);
  run.clock = 30;
  const person = summit.gather(30).find((p) => p.time > summit.roll + 6);
  const path = summit.paths.get(summit.route(person.index));
  const { d } = summit.travel(person);
  const near = path.at(d);
  const move = (offset) =>
    Object.assign(run, {
      x: near.x + offset * Math.cos(near.yaw),
      z: near.z + offset * Math.sin(near.yaw),
      speed: 9,
    });
  move(-near.left);
  watch(30);
  assert.ok(!arrivals.touch(run));
  move(near.right + 1.2);
  watch(30.0001);
  assert.ok(arrivals.touch(run), 'Se atraviesa a quien baja del telesilla');
  run.height = 2.5;
  assert.ok(!arrivals.touch(run), 'Choque en pleno salto');
}

// Las colas y las terrazas también tienen cuerpo, salvo si ya vas parado.
{
  const line = resort.lifts.lines.find((l) => l.data.name === 'Gallinero' && l.data.seats);
  const queue = [];
  crossing(landing(line, false, dem), line.phase(20), (p) => queue.push(p));
  const run = { ...queue[0], height: 0, speed: 6, ticks: 0, clock: 20 };
  assert.ok(arrivals.touch(run));
  assert.ok(!arrivals.touch({ ...run, speed: 0.5 }));
  const item = resort.lodges.items.find((h) => h.front);
  const [guest] = terraceGuests(terracePlan(resort, item));
  assert.ok(arrivals.touch({ ...run, x: guest.x, z: guest.z }));
  assert.ok(!arrivals.touch({ ...run, x: guest.x + 3, z: guest.z + 3 }));
}

// En Montaña libre el tráfico vuelve a la cabecera sin que se vea: nadie
// aparece ni desaparece cerca, y el recién llegado no se esfuma.
{
  const course = courses.find((c) => c.def.title === 'Marmotas');
  course.aimAt = () => 0;
  const line = schedule(course);
  Object.assign(line, { minX: -1e4, maxX: 1e4, minZ: -1e4, maxZ: 1e4 });
  const { duration } = line;
  const source = {
    line,
    lead: 0.6 * duration,
    pace: 1,
    cycle: duration + 9,
    side: 1,
    seed: 1.2,
    tail: 8.6,
  };
  for (const place of [0, course.length]) {
    const q = course.at(place);
    const run = { x: q.x, z: q.z, course, p: q, d: place, height: 0, ticks: 0, clock: 0 };
    const party = new DayParty(run, { free: () => true }, [source]);
    let last = null,
      seen = 0;
    for (; run.ticks < 120 * 2.4 * duration; run.ticks++) {
      run.clock = run.ticks / 120;
      party.nearPlayer();
      if (run.ticks % 12) continue;
      const p = party.position(run.clock, 0)?.q ?? null;
      if (p) seen++;
      if (!!p !== !!last)
        if (run.ticks) assert.ok(gap(p ?? last, run) > 60, 'El tráfico cambia a la vista');
      last = p;
    }
    assert.ok(seen > 100);
  }
}
console.log(
  'Llegadas: 9 cimas,',
  arrivals.summits.reduce((n, s) => n + s.routes.length, 0),
  'caminos'
);
