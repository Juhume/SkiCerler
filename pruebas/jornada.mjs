import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TrailNetwork } from '../fuentes/red.js';
import { DayLog, DayRun, ENTRANCES, transfer } from '../fuentes/forfait.js';
import { DayParty } from '../fuentes/grupo.js';
import { Course } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  profiles = get('perfiles');
const data = { paths, resort, profiles };
const network = new TrailNetwork(data);
const blocks = get('nieve_jornada');
const lifts = new SkiLifts(resort.lifts, resort.houses);
const world = {
  data: resort,
  trails: new TrailSigns(data),
  forest: new Forest(get('copas')),
  lifts,
  lodges: new Lodges(resort.houses),
};
const space = new Walkways(world);
const stops = Object.keys(network.stops);
assert.equal(network.routes.length, 76);
assert.equal(network.lifts.length, 9);
assert.equal(network.byKey.size, 85);
assert.equal(stops.length, 15);
assert.deepEqual(
  new Set(network.lifts.map((l) => l.id)),
  new Set(lifts.lines.filter((l) => l.data.seats).map((l) => l.data.id))
);
for (const stop of stops) {
  const reachable = new Set([stop]);
  for (const key of reachable) for (const route of network.exits(key)) reachable.add(route.to);
  assert.equal(reachable.size, stops.length, stop + ' no conecta con toda la estación');
}
for (const item of network.byKey.values()) {
  for (const next of network.exits(item.to))
    assert.ok(transfer(item, next) < 210, item.key + ' → ' + next.key);
  if (item.lift) continue;
  for (let i = 0; i < item.sections.length; i++) {
    const [id, first, last] = item.sections[i];
    const p = paths.find((p) => p.id === id);
    assert.ok(!p.lift && !profiles[id].reverse && first < last && last < p.line.length);
    if (i) {
      const [old, , end] = item.sections[i - 1];
      assert.deepEqual(paths.find((p) => p.id === old).line[end], p.line[first], item.key);
    }
  }
}
for (const start of ENTRANCES) {
  for (const from of stops) {
    const plan = network.backToBase(from, start);
    const visited = new Set([from]);
    let stop = from;
    for (const [index, route] of plan.entries()) {
      assert.equal(route.from, stop);
      assert.ok(!visited.has(route.to));
      assert.deepEqual(
        network.backToBase(stop, start).map((x) => x.key),
        plan.slice(index).map((x) => x.key)
      );
      stop = route.to;
      visited.add(stop);
    }
    assert.equal(stop, start);
  }
  const log = new DayLog(network, start);
  assert.equal(log.add({ key: 'cogulla' }), false);
  const routes =
    start === 'molino'
      ? ['lift-19138503', 'mirador', 'lift-19138392', 'barranco-sur']
      : ['lift-19138545', 'basibe-nou', 'lift-991503599', 'alto-azul'];
  for (const key of routes)
    assert.ok(log.add({ key, meters: 1100, drop: 200, seconds: 100, maxSpeed: 21 }));
  log.homeward = log.stop !== start;
  const record = JSON.parse(JSON.stringify(log.data()));
  const restored = DayLog.load(network, record);
  assert.equal(restored.stop, 'ampriu');
  assert.equal(restored.homeward, log.homeward);
  assert.deepEqual([restored.descents, restored.lifts, restored.drop, restored.meters], [2, 2, 400, 2200]);
  const back = network.backToBase(restored.stop, start);
  for (const r of back)
    assert.ok(restored.add({ key: r.key, meters: 1100, drop: 200, seconds: 100, maxSpeed: 21 }));
  assert.equal(restored.stop, start);
  assert.equal(restored.homeward, false);
  assert.equal(DayLog.load(network, { ...record, start: 'otra' }), null);
  record.entries[1].drop = -1;
  assert.equal(DayLog.load(network, record), null);
}
assert.deepEqual(
  network.backToBase('cota', 'molino').map((x) => x.key),
  ['fontanals', 'camino', 'pllanes']
);
assert.equal(Math.max(...network.backToBase('cota', 'molino').map((r) => r.level)), 1);
const snow = process.argv[2] || 'pista';
// Las dos horquillas del Sarrau acercan el ramal de vuelta al de entrada.
// Con Órbita se producía un choque en el metro 687. Con Arista y Duna el
// acompañante saltaba hacia un lado al cambiar la proyección del jugador.
function checkHairpins(course) {
  const skis = { pista: 'duna', dura: 'arista', suelta: 'orbita' }[snow];
  const s = new DayRun(course, 'guia', undefined, snow);
  s.setSkis(skis);
  const group = new DayParty(s, space);
  const previous = [];
  let gap = Infinity,
    motion = 0,
    samples = 0;
  s.collision = () => {
    if (!space.free(s.x, s.z, s.height)) return 'fixed';
    if (group.nearPlayer()) return 'person';
  };
  while (s.d < 805 && s.clock < 180 && !s.completed) {
    s.step();
    assert.equal(s.recovered, 0, 'Sarrau ' + skis + ' ' + s.d + ' ' + s.obstacle);
    if (s.d < 605) continue;
    for (let i = 0; i < group.count; i++) {
      const p = group.sample(s.clock, i);
      if (!p) continue;
      const distance = Math.hypot(s.x - p.x, s.z - p.z);
      if (distance < 22) {
        gap = Math.min(gap, distance);
        const last = previous[i];
        if (last && last.tick === s.ticks - 1) {
          motion = Math.max(motion, Math.hypot(p.x - last.x, p.z - last.z));
          samples++;
        }
      }
      previous[i] = { x: p.x, z: p.z, tick: s.ticks };
    }
  }
  assert.ok(s.d >= 805 && samples > 120 && gap > 1.5 && gap < 8, skis + ' distancia ' + gap);
  assert.ok(motion < 0.125, skis + ' desplazamiento en 1/120 s ' + motion);
  console.log(
    'Sarrau · ' +
      skis +
      ' · ' +
      snow +
      ' · ' +
      samples +
      ' pasos cercanos · mínimo ' +
      gap.toFixed(2) +
      ' m · máximo por paso ' +
      (motion * 100).toFixed(2) +
      ' cm'
  );
  // El contacto sigue activo. Acercarse al primer esquiador una vez parado
  // en la llegada permite aislar el radio real sin que cambie de trazada.
  const first = group.people[0];
  s.place(course.length - first.tail);
  s.clock = first.line.duration * 2;
  s.ticks = Math.ceil(s.clock * 120);
  group.nearPlayer();
  const p = group.sample(s.clock, 0);
  s.z = p.z;
  s.x = p.x + 0.74;
  s.ticks++;
  assert.equal(group.nearPlayer(), false);
  s.x = p.x + 0.72;
  s.ticks++;
  assert.equal(group.nearPlayer(), true);
}
let count = 0,
  controls = 0,
  manual = 0,
  nearest = Infinity,
  covered = 0,
  vertical = 0;
// Lo que la guía deja libre a cada lado, en m. Pasar más cerca es librar una
// pilona por suerte: un toque o un saltito de quien juega basta para chocar.
const ELBOW = 0.8;
for (const family of network.sectors.values()) {
  const courses = network.prepare(family[0].key, blocks);
  for (const c of courses.values()) {
    const key = c.route.key;
    if (key === 'camino-sarrau') checkHairpins(c);
    if (key === 'labert') {
      const original = new Course(
        paths,
        c.snow,
        CIRCUITS.find((t) => t.slug === 'labert')
      );
      assert.deepEqual(c.line, original.line);
      assert.ok(c.line.some((p) => p[3] < 10));
    }
    if (['rincon', 'royero'].includes(key))
      assert.ok(
        c.line.some((p) => p[3] < 10),
        key
      );
    // Modificar el recorrido solo en el tramo común. Comprobar ambos sentidos
    // sin avanzar el reloj ni integrar un paso artificial.
    for (const f of c.forks) {
      const idx = f.choices.indexOf(c),
        other = f.choices[1 - idx];
      assert.ok(idx >= 0 && other.snow === c.snow);
      assert.ok(f.d < Math.min(c.length, other.length) - 0.02, key + ' sin cruce tras la llegada');
      const s = new DayRun(c, 'guia', undefined, snow);
      s.fork = f;
      s.place(f.d - 105, 15);
      assert.equal(s.choose(1 - idx), true);
      s.place(f.d - 44, 15);
      const pos = () => [
        s.x,
        s.y,
        s.z,
        s.speed,
        s.yaw,
        s.ticks,
        s.clock,
        s.meters,
        s.bank,
        s.turn,
        s.edge,
        s.pitch,
        s.flex,
      ];
      const before = pos();
      s.branch();
      assert.deepEqual(before, pos());
      assert.equal(s.course, other);
      assert.ok(s.p.error < 0.1);
      assert.ok(!s.fork || s.fork.d > f.d);
      // En modo manual se puede elegir en los últimos metros de la horquilla.
      const skier = new DayRun(c, 'libre', undefined, snow);
      skier.fork = f;
      skier.place(f.d - 22, 14);
      skier.branch();
      assert.equal(skier.fork, f);
      skier.place(f.d - 5, 14);
      assert.ok(skier.choose(1 - idx));
      skier.branch();
      assert.equal(skier.course, other);
      assert.equal(skier.lastJunction.open, false);
      assert.ok(Number.isFinite(skier.turn));
      // Sin pulsar el selector, seguir una huella que ya se ha separado de la
      // primera opción. La velocidad, el ángulo de los esquís y la posición son suyos.
      const moc = new DayRun(c, 'libre', undefined, snow);
      moc.fork = f;
      moc.place(f.d - 5, 14);
      moc.branch();
      assert.equal(moc.course, c);
      const q = other.at(f.d + 24);
      moc.p = c.locate(q.x, q.z, f.d);
      if (moc.p.error > 4 && moc.p.d > f.d - 10) {
        Object.assign(moc, { x: q.x, z: q.z, y: q.y, d: moc.p.d, yaw: q.yaw });
        moc.branch();
        assert.equal(moc.course, other);
        assert.equal(moc.speed, 14);
        assert.equal(moc.x, q.x);
        assert.equal(moc.z, q.z);
        manual++;
      }
      controls++;
    }
    const s = new DayRun(c, 'guia', undefined, snow);
    const party = new DayParty(s, space);
    s.collision = () => {
      if (!space.free(s.x, s.z, s.height)) return 'fixed';
      if (party.nearPlayer()) return 'person';
    };
    let actual = 0,
      visible = 0;
    while (!s.completed && s.clock < 450) {
      const { x, y, z } = s;
      s.step();
      actual += Math.hypot(s.x - x, s.y - y, s.z - z);
      if (s.recovered) assert.fail(key + ' ' + snow + ' ' + s.d + ' ' + s.obstacle);
      if (s.ticks % 6 === 0)
        for (const side of [-ELBOW, ELBOW])
          assert.ok(
            space.free(s.x + side * Math.cos(s.yaw), s.z + side * Math.sin(s.yaw), s.height),
            key + ' ' + snow + ': la guía roza un obstáculo en el metro ' + s.d.toFixed(0)
          );
      if (s.ticks % 60 !== 0) continue;
      assert.ok(c.snow.inside(s.x, s.z, 60));
      for (let i = 0; i < party.count; i++) {
        const p = party.sample(s.clock, i);
        if (!p) continue;
        visible++;
        assert.ok(Object.values(p).every(Number.isFinite));
        assert.ok(space.free(p.x, p.z), key + ' acompañante sobre obstáculo');
        nearest = Math.min(nearest, Math.hypot(s.x - p.x, s.z - p.z));
      }
    }
    assert.equal(s.course, c);
    assert.ok(s.completed && s.speed < 5 && visible > 0, key);
    assert.ok(s.meters === actual && s.meters > c.length * 0.83 && s.drop > 0);
    assert.equal(s.history.length + s.penalty + s.pass, 0);
    assert.equal(s.entry().key, key);
    assert.equal(s.turns.total, 0, key + ' sin intervención del jugador');
    const before = s.meters;
    s.step();
    assert.equal(s.meters, before);
    covered += s.meters;
    vertical += s.drop;
    count++;
  }
}
assert.ok(nearest > 0.73 && controls === 156 && manual >= 25);
const run = new DayRun(network.prepare('pllanes', blocks).get('pllanes'), 'libre');
run.place(400);
run.step();
const first = run.meters;
run.recover();
run.step();
assert.ok(first > 0 && run.meters - first < 0.1);
console.log(
  'Jornada · ' +
    snow +
    ' · ' +
    count +
    ' bajadas con tráfico · ' +
    controls +
    ' cambios de ramal por modo · ' +
    manual +
    ' desvíos por trazada · ' +
    Math.round(covered) +
    ' m recorridos · ' +
    Math.round(vertical) +
    ' m de desnivel · distancia mínima muestreada ' +
    nearest.toFixed(2) +
    ' m'
);
