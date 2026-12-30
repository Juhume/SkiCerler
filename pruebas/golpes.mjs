import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { wrap, Survey } from '../fuentes/dem.js';
import { ContactBody, gatePanels, replayPanel, GATE } from '../fuentes/golpes.js';
import { GateHits, armKnock } from '../fuentes/palos.js';
import { Athlete, markers, markerShadows } from '../fuentes/esquiador.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Lodges } from '../fuentes/refugios.js';
import { Walkways } from '../fuentes/paseo.js';

// Golpes contra las puertas de contrarreloj y choques con estructuras fijas.
// Un paso limpio no cambia ni una centésima, un roce casi nada y un golpe
// de verdad cuesta poco pero siempre lo mismo. El dibujo sale de los golpes.

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias');
const courses = new Map();
const course = (slug) => {
  if (!courses.has(slug)) {
    const def = CIRCUITS.find((c) => c.slug === slug);
    courses.set(slug, new Course(paths, new PreparedSnow(get('circuitos')[def.id]), def));
  }
  return courses.get(slug);
};
// La misma pista con las banderas a diez kilómetros: nada que golpear.
function bare(c) {
  const ghost = Object.create(c);
  ghost.panels = gatePanels(c).map((p) => ({ ...p, x: [p.x[0] + 1e4, p.x[1] + 1e4] }));
  return ghost;
}

function pilot(c, s) {
  const look = 7 + s.speed * 0.87;
  const target = c.at(s.d + look, c.racingLine(s.d + look));
  const err = wrap(Math.atan2(target.x - s.x, s.z - target.z) - s.yaw);
  const arc = wrap(c.at(s.d + look + 12).yaw - s.yaw);
  const turn = err * 3.1 - s.turn * 0.26;
  const brake = s.speed > 20.3 || Math.abs(arc) * s.speed > 11;
  const jumpAt = c.def.jumpAt;
  return {
    steer: turn < -0.067 ? -1 : turn > 0.067 ? 1 : 0,
    digital: true,
    brake,
    tuck: !brake,
    jump: s.d > jumpAt && s.d < jumpAt + 10,
  };
}

// Colocar al esquiador en (d, desplazamiento) con el rumbo de la pista.
function place(run, d, offset, speed, next) {
  run.place(d, speed);
  const p = run.course.at(d, offset);
  run.x = p.x;
  run.z = p.z;
  run.y = run.snow.contactHeight(p.x, p.z);
  run.p = { ...run.course.locate(p.x, p.z, d) };
  run.d = run.p.d;
  run.next = next;
  run.history = [];
}

// Pasar junto al palo interior de una puerta sin tocar los mandos.
// e es la distancia de salida al palo, positiva hacia la lona.
function pass(c, gi, side, e, speed, options = {}) {
  const g = c.gates[gi];
  const run = new SkiRun(c, 'guia', options.event);
  place(run, g.d - 7, g.offset + side * (g.r + e), speed, gi);
  const start = run.ticks,
    end = g.d + 30;
  let t = 0;
  const states = [],
    trace = [];
  // Seguir cada paso de 120 Hz, también los que encadena advance().
  run.step = (input) => {
    const d = run.d;
    SkiRun.prototype.step.call(run, input);
    trace.push(run.x, run.z, run.speed, run.yaw);
    if (run.d >= end && !t) t = (run.ticks - start - 1 + (end - d) / (run.d - d)) * STEP;
    if (options.record)
      for (const [key, st] of run.poles)
        states.push({ tick: run.ticks, key, poles: structuredClone(st.poles) });
  };
  while (run.d < end && run.ticks - start < 2400) {
    if (options.advance) run.advance(options.advance(run.ticks), {});
    else run.step({});
  }
  return { run, t, states, trace };
}

let checks = 0;

// 1. El cuerpo de contacto sigue al dibujado a pocos centímetros.
{
  const c = course('cogulla');
  const rider = new Athlete();
  rider.anticipate = true;
  const body = new ContactBody();
  const run = new SkiRun(c, 'guia');
  let keys = {},
    worst = 0;
  while (run.clock < 40) {
    if (run.ticks % 4 === 0) keys = pilot(c, run);
    run.step(keys);
    if (run.ticks % 15) continue;
    rider.pose(run, true);
    body.pose(run);
    const j = body.joints;
    const pairs = [
      [j.hip, 0],
      [j.shoulder, 1],
      [j.head, 2],
      [j.ankles[0], 3],
      [j.knees[0], 4],
      [j.hands[0], 6],
      [j.ankles[1], 10],
      [j.knees[1], 11],
      [j.hands[1], 13],
    ];
    for (const [p, i] of pairs) {
      const a = body.world({ ...p }, {});
      const drawn = rider.joints[i].clone().applyMatrix4(rider.transform);
      worst = Math.max(worst, drawn.distanceTo(new Vector3(a.x, a.y, a.z)));
      checks++;
    }
  }
  assert.ok(worst < 0.04, 'cuerpo de contacto a ' + worst.toFixed(3) + ' m del dibujo');
}

// 2. Bajadas limpias: sin contactos, la bajada es idéntica a una pista sin
// banderas. Las puertas de 10 a 16 m dejan sitio de sobra al piloto.
for (const slug of ['ampriu', 'cogulla']) {
  const c = course(slug);
  const runs = [c, bare(c)].map((k) => {
    const run = new SkiRun(k, 'guia');
    let keys = {};
    while (!run.completed && run.clock < (slug === 'ampriu' ? 60 : 30)) {
      if (run.ticks % 4 === 0) keys = pilot(k, run);
      run.step(keys);
    }
    return run;
  });
  assert.equal(runs[0].hits.length, 0, slug);
  for (const k of ['x', 'y', 'z', 'speed', 'yaw', 'clock', 'penalty', 'pass'])
    assert.equal(runs[0][k], runs[1][k], slug + ' ' + k);
  checks++;
}

// 3. Pasadas junto al palo a 54 y 79 km/h: limpia, roce y golpe.
const cases = [
  { slug: 'ampriu', gi: 3, side: 1, speed: 15 },
  { slug: 'cogulla', gi: 8, side: -1, speed: 22 },
];
const costs = [];
for (const k of cases) {
  const c = course(k.slug),
    ghost = bare(c);
  for (let e = -0.4; e <= 1.61; e += 0.1) {
    const a = pass(c, k.gi, k.side, e, k.speed),
      b = pass(ghost, k.gi, k.side, e, k.speed);
    const cost = a.t - b.t;
    const impulse = a.run.hits.reduce((sum, h) => sum + h.impulse, 0);
    if (!a.run.hits.length) {
      // Sin contacto no cambia nada, ni siquiera en la última cifra.
      assert.equal(cost, 0, k.slug + ' ' + e.toFixed(1));
      assert.equal(a.run.speed, b.run.speed);
      assert.equal(a.run.x, b.run.x);
    } else if (impulse < 3) {
      // Un roce con la mano o el brazo: menos de tres milésimas.
      assert.ok(Math.abs(cost) < 0.003, k.slug + ' roce ' + cost);
    } else {
      // Un golpe de verdad siempre frena, pero menos de seis centésimas en 30 m.
      assert.ok(cost > 0.002 && cost < 0.06, k.slug + ' golpe ' + e.toFixed(1) + ' cuesta ' + cost);
      assert.ok(a.run.speed < b.run.speed);
      // Cuerpo entero contra la lona a 80 km/h: el orden del impulso con el
      // que la norma FIS exige que el panel se suelte (70 N·s).
      assert.ok(impulse < 90, 'impulso ' + impulse);
      costs.push(cost);
    }
    // Ni la pasada más fuerte desvía el rumbo más de unos grados.
    assert.ok(Math.abs(wrap(a.run.yaw - b.run.yaw)) < 0.06);
    checks++;
  }
}
assert.ok(costs.length >= 16, 'golpes medidos ' + costs.length);

// 4. Mismo golpe a cualquier cadencia de pantalla, y la bandera que se
// reconstruye desde los golpes es idéntica a la de la simulación.
{
  const c = course('cogulla');
  const base = pass(c, 8, -1, 0.7, 22, { record: true });
  const list = base.run.hits;
  assert.ok(list.length >= 3 && list.some((h) => h.piece === 2) && list.some((h) => h.piece === 0));
  const plain = JSON.stringify(list);
  for (const advance of [() => 1 / 60, () => 1 / 144, (i) => (i % 3 ? 1 / 50 : 1 / 33), () => 1 / 23]) {
    const other = pass(c, 8, -1, 0.7, 22, { advance });
    assert.equal(JSON.stringify(other.run.hits), plain);
    const n = Math.min(other.trace.length, base.trace.length);
    assert.ok(n > 4 * 150);
    assert.deepEqual(other.trace.slice(0, n), base.trace.slice(0, n));
    checks++;
  }
  const geo = gatePanels(c);
  const cache = new Map();
  for (const s of base.states) {
    const own = list.filter((h) => h.key === s.key);
    const st = replayPanel(geo[s.key], own, s.tick, cache.get(s.key));
    cache.set(s.key, st);
    assert.deepEqual(
      st.poles.map(({ slap, ...p }) => p),
      s.poles.map(({ slap, ...p }) => p)
    );
    checks++;
  }
  // Saltar a cualquier instante da lo mismo que llegar paso a paso.
  for (const key of new Set(list.map((h) => h.key))) {
    const own = list.filter((h) => h.key === key);
    const tick = own[0].tick + 37;
    assert.deepEqual(
      replayPanel(geo[key], own, tick).poles,
      replayPanel(geo[key], own, tick, cache.get(key) && null).poles
    );
  }

  // 5. El dibujo: mismo resultado al avanzar a 60 Hz que al saltar.
  const gates = markers(c),
    shadows = markerShadows(c);
  const rest = gates.data.slice(),
    shade = shadows.data.slice();
  const camera = { position: new Vector3(0, 0, 0), matrixWorld: { elements: new Array(16).fill(0) } };
  const step = new GateHits(gates, shadows, c),
    t0 = list[0].t - 0.2;
  const pose = { hits: list, clock: t0 };
  let sounds = 0,
    slaps = 0;
  for (let t = t0; t < list[0].t + 0.42; t += 1 / 60) {
    pose.clock = t;
    for (const e of step.update(pose, camera, 1 / 60)) e.kind === 'golpe' ? sounds++ : slaps++;
  }
  assert.ok(sounds >= 1, 'golpes que suenan');
  const seen = gates.data.slice(),
    seenShade = shadows.data.slice();
  assert.notDeepEqual(seen, rest);
  step.reset();
  assert.deepEqual(gates.data, rest);
  assert.deepEqual(shadows.data, shade);
  const jump = new GateHits(gates, shadows, c);
  jump.update(pose, camera, 0);
  assert.deepEqual(gates.data, seen);
  assert.deepEqual(shadows.data, seenShade);
  // El palo nunca entra en la nieve y la lona sigue cosida a los dos palos.
  const key = list[0].key,
    flag = gates.flags[key],
    g = geo[key];
  for (let t = list[0].t; t < list[0].t + 2.4; t += 0.01) {
    pose.clock = t;
    jump.update(pose, camera, 0.01);
    for (let i = flag.inner[0]; i < flag.inner[1]; i++) {
      const x = gates.data[7 * i],
        y = gates.data[7 * i + 1],
        z = gates.data[7 * i + 2];
      if (rest[7 * i + 1] - g.y > 0.2) assert.ok(y > c.snow.height(x, z) - 0.06, 'palo bajo la nieve ' + t);
    }
    const f = gates.panels[key];
    if (f.struck) {
      // Eje del palo dibujado: centro de cada anillo de siete vértices.
      const ring = (data, j) => {
        const c = [0, 0, 0];
        for (let v = 0; v < 7; v++)
          for (let a = 0; a < 3; a++) c[a] += data[7 * (flag.inner[0] + 7 * j + v) + a] / 7;
        return c;
      };
      const rings = (flag.inner[1] - flag.inner[0]) / 7;
      for (let i = 0; i < f.across.length; i++) {
        if (f.across[i] > 0.001) continue;
        const h = f.height[i] + g.y;
        let j = 0;
        while (j < rings - 2 && ring(rest, j + 1)[1] < h) j++;
        const a0 = ring(rest, j)[1],
          a1 = ring(rest, j + 1)[1];
        const k = (h - a0) / (a1 - a0);
        const p = ring(gates.data, j),
          q = ring(gates.data, j + 1);
        const at = 7 * (f.edges[0] + i);
        const gap = Math.hypot(
          gates.data[at] - (p[0] + (q[0] - p[0]) * k),
          gates.data[at + 1] - (p[1] + (q[1] - p[1]) * k),
          gates.data[at + 2] - (p[2] + (q[2] - p[2]) * k)
        );
        assert.ok(
          gap < 0.05,
          'lona separada del palo ' + gap.toFixed(3) + ' a ' + (t - list[0].t).toFixed(2) + ' s'
        );
      }
    }
    checks++;
  }
  // Pasado el golpe la puerta vuelve exactamente a su geometría.
  pose.clock = list.at(-1).t + 5;
  jump.update(pose, camera, 0.2);
  assert.deepEqual(gates.data, rest);
  assert.deepEqual(shadows.data, shade);
  // El brazo golpeado se aparta y vuelve.
  const arm = list.find((h) => h.arm);
  if (arm) {
    assert.ok(armKnock({ hits: list, clock: arm.t + 0.03 }, arm.arm) > 0.1);
    assert.equal(armKnock({ hits: list, clock: arm.t + 0.8 }, arm.arm), 0);
  }
}

// 6. Estructuras fijas en contrarreloj: el cartel de Ampriu y la pilona de
// Cogulla devuelven a la pista con 3 s. Dos metros al lado, nada.
{
  const resort = get('estacion');
  const world = {
    dem: new Survey(get('ligero')),
    data: resort,
    forest: new Forest(get('copas')),
    trails: new TrailSigns({ paths, resort }),
    lifts: new SkiLifts(resort.lifts, resort.houses),
    lodges: new Lodges(resort.houses),
  };
  const space = new Walkways(world);
  const crash = (slug, d, offset, speed) => {
    const c = course(slug);
    const run = new SkiRun(c, 'guia');
    run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
    place(
      run,
      d - 9,
      offset,
      speed,
      c.gates.findIndex((g) => g.d > d - 9)
    );
    while (run.ticks < 240 && !run.recovered) run.step({});
    return run;
  };
  for (const [slug, d, offset, speed] of [
    ['ampriu', 32.2, -13.2, 8],
    ['cogulla', 1052.4, 6.4, 23.3],
  ]) {
    const hit = crash(slug, d, offset, speed);
    assert.equal(hit.recovered, 1, slug);
    assert.equal(hit.obstacle, 'fixed');
    assert.equal(hit.penalty, 3);
    const clear = crash(slug, d, offset + Math.sign(offset) * -2.6, speed);
    assert.equal(clear.recovered, 0, slug + ' al lado');
    checks++;
  }
  // Los árboles estimados no cuentan en contrarreloj.
  const { points: p, count: n, cells } = world.forest;
  let trees = 0;
  for (const cell of cells.filter((_, i) => i % 7 === 0)) {
    // Las copas se guardan respecto al origen de su celda.
    const x = cell.x + p[cell.start],
      z = cell.z + p[n + cell.start];
    if (cell.end > cell.start && !space.free(x, z) && space.fixed(x, z)) trees++;
    if (trees >= 50) break;
  }
  assert.ok(trees >= 20, 'copas que solo cuentan en esquí libre ' + trees);
}

console.log(
  'Golpes · ' +
    checks +
    ' comprobaciones · paso limpio sin coste, roce < 3 ms, golpe ' +
    (1000 * Math.min(...costs)).toFixed(0) +
    '–' +
    (1000 * Math.max(...costs)).toFixed(0) +
    ' ms en 30 m · idéntico a cualquier cadencia y al repetir · cartel y pilona +3 s'
);
