import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { wrap, Survey } from '../fuentes/dem.js';
import { ContactBody, gatePanels, replayPanel, GATE, PARTS, TEAR, tearLoad } from '../fuentes/golpes.js';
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
  // Con keep la lona no se suelta nunca: es la bajada de antes del velcro.
  if (options.keep) TEAR.momentum = Infinity;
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
  TEAR.momentum = 70;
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
const torn = [];
// La lona, cosida o suelta, se mueve sin saltos. Muestreada cuatro veces más
// fino, su mayor paso se reparte; un salto mediría lo mismo.
const flat = { position: new Vector3(), matrixWorld: { elements: new Array(16).fill(0) } };
let smooth = 0;
function leaps(c, gates, shadows, list) {
  const out = [];
  for (const n of [1, 4]) {
    const hits = new GateHits(gates, shadows, c);
    let worst = 0,
      prev = null;
    for (let k = -n; k <= 150 * n; k++) {
      hits.update({ hits: list, clock: (list[0].tick + k / n) * STEP }, flat, STEP / n);
      const data = gates.data;
      if (prev)
        for (const key of hits.live.keys()) {
          const f = gates.panels[key];
          for (let i = 7 * f.edges[0]; i < 7 * f.edges.at(-1); i += 7)
            worst = Math.max(
              worst,
              Math.hypot(data[i] - prev[i], data[i + 1] - prev[i + 1], data[i + 2] - prev[i + 2])
            );
        }
      prev = data.slice();
    }
    hits.reset();
    out.push(worst);
  }
  return out;
}
for (const k of cases) {
  const c = course(k.slug),
    ghost = bare(c);
  const gates = markers(c),
    shadows = markerShadows(c);
  for (let e = -0.4; e <= 1.61; e += 0.1) {
    const a = pass(c, k.gi, k.side, e, k.speed),
      b = pass(ghost, k.gi, k.side, e, k.speed);
    // La misma pasada con la lona siempre cosida. Si no se suelta, ni una
    // cifra cambia: el velcro solo existe para los golpes de cuerpo entero.
    const kept = pass(c, k.gi, k.side, e, k.speed, { keep: true });
    const tear = a.run.hits.find((h) => h.loose);
    if (!tear) {
      assert.deepEqual(a.trace, kept.trace, k.slug + ' ' + e.toFixed(1) + ' sin soltar');
      assert.equal(JSON.stringify(a.run.hits), JSON.stringify(kept.run.hits));
    } else {
      torn.push({ ...k, e, tear });
      // Suelta ya no frena al cuerpo: cuesta lo mismo o menos que cosida.
      assert.ok(a.t <= kept.t + 0.001, k.slug + ' suelta ' + e.toFixed(1) + ' ' + a.t + ' ' + kept.t);
      assert.equal(a.run.hits.filter((h) => h.loose).length, 1);
      assert.ok(a.run.loose.has(tear.key));
    }
    // Solo cede al empujar la lona con algo que pese, nunca con el palo, la
    // mano o el brazo.
    for (const h of a.run.hits) {
      if (!h.loose) continue;
      assert.equal(h.piece, 2);
      assert.ok(h.part < 4, 'suelta con ' + PARTS[h.part]);
      assert.ok(tearLoad(h.part, h.approach, h.a) >= 70);
    }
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
    if (a.run.hits.length) {
      const [step, fine] = leaps(c, gates, shadows, a.run.hits);
      if (step > 0.05) {
        assert.ok(
          fine < 0.7 * step,
          k.slug + ' ' + e.toFixed(1) + ' la lona salta ' + fine.toFixed(3) + ' m'
        );
        smooth = Math.max(smooth, fine / step);
      }
    }
    checks++;
  }
}
assert.ok(costs.length >= 16, 'golpes medidos ' + costs.length);
// El cuerpo entero contra la lona la suelta a 54 y a 79 km/h; los pasos que
// solo rozan con el brazo, no.
assert.ok(torn.length >= 4, 'lonas sueltas ' + torn.length);
for (const k of cases)
  assert.ok(
    torn.some((t) => t.slug === k.slug && t.e > 0.7),
    k.slug + ' cuerpo entero'
  );
assert.ok(
  torn.every((t) => t.e > 0.3),
  'suelta al pasar junto al palo'
);
// Los ensayos de la norma: el péndulo de 30 kg a 8,4 km/h en el centro la
// suelta; la mano ni a 108 km/h, ni el brazo a 100 km/h.
assert.ok(tearLoad(2, 70 / 30, 0.5) >= 70);
assert.ok(tearLoad(5, 30, 0.5) < 70 && tearLoad(4, 27.7, 0.5) < 70);
assert.ok(tearLoad(2, 15, 0.05) < 70, 'junto al palo cede el tubo');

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

// 5 bis. La lona que se suelta: sale despedida, cae sin atravesar la nieve,
// resbala y se queda tendida. Lo mismo a cualquier cadencia y al saltar en
// el tiempo, sin saltos al soltarse, y en su sitio en la bajada siguiente.
{
  const c = course('cogulla');
  const base = pass(c, 8, -1, 1.2, 22, { record: true });
  const list = base.run.hits;
  const tear = list.find((h) => h.loose);
  assert.ok(tear, 'el golpe de cabeza suelta la lona');
  // La simulación es la misma a cualquier cadencia y la repetición la sigue.
  for (const advance of [() => 1 / 60, (i) => (i % 3 ? 1 / 50 : 1 / 33)]) {
    const other = pass(c, 8, -1, 1.2, 22, { advance });
    assert.equal(JSON.stringify(other.run.hits), JSON.stringify(list));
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
  }
  const gates = markers(c),
    shadows = markerShadows(c);
  const rest = gates.data.slice(),
    shade = shadows.data.slice();
  const camera = { position: new Vector3(), matrixWorld: { elements: new Array(16).fill(0) } };
  const f = gates.panels[tear.key];
  const cloth = (data) => data.slice(7 * f.edges[0], 7 * f.edges.at(-1));
  const T = tear.tick * STEP;
  // Sin saltos: en el paso del golpe la lona suelta coincide con la cosida.
  const sewn = new GateHits(gates, shadows, c);
  sewn.update({ hits: list.map(({ loose, ...h }) => h), clock: T }, camera, 0);
  const before = cloth(gates.data);
  sewn.reset();
  const loose = new GateHits(gates, shadows, c);
  loose.update({ hits: list, clock: T }, camera, 0);
  const after = cloth(gates.data);
  let gap = 0;
  for (let i = 0; i < before.length; i += 7)
    gap = Math.max(
      gap,
      Math.hypot(after[i] - before[i], after[i + 1] - before[i + 1], after[i + 2] - before[i + 2])
    );
  assert.ok(gap < 0.03, 'la lona salta ' + gap.toFixed(3) + ' m al soltarse');
  loose.reset();
  // Puntos de control: igual al avanzar a 60, a 144 Hz, a tirones o al saltar.
  const marks = [0.004, 0.137, 0.5, 0.93, 1.6, 4.2].map((a) => T + a);
  const run = (cadence) => {
    const hits = new GateHits(gates, shadows, c);
    const out = [];
    let t = T - 0.3,
      i = 0,
      n = 0;
    for (const m of marks) {
      while (t + cadence(n) < m) hits.update({ hits: list, clock: (t += cadence(n++)) }, camera, 1 / 60);
      hits.update({ hits: list, clock: (t = m) }, camera, 1 / 60);
      out.push([gates.data.slice(), shadows.data.slice()]);
      i++;
    }
    hits.reset();
    return out;
  };
  const steady = run(() => 1 / 60);
  for (const cadence of [() => 1 / 144, (n) => (n % 3 ? 1 / 50 : 1 / 33), () => 10]) {
    const other = run(cadence);
    for (let m = 0; m < marks.length; m++) {
      assert.deepEqual(other[m][0], steady[m][0], 'lona a ' + (marks[m] - T).toFixed(2) + ' s');
      assert.deepEqual(other[m][1], steady[m][1], 'sombra a ' + (marks[m] - T).toFixed(2) + ' s');
    }
    checks++;
  }
  // La caída: nunca bajo la nieve, nada rígida en el aire y tendida al final.
  const fall = new GateHits(gates, shadows, c);
  let folded = 0,
    flew = 0;
  const g = geo[tear.key];
  const cx = 0.5 * (g.x[0] + g.x[1]),
    cz = 0.5 * (g.z[0] + g.z[1]);
  for (let t = T; t < T + 5; t += 1 / 120) {
    fall.update({ hits: list, clock: t }, camera, 1 / 120);
    const data = cloth(gates.data);
    let mx = 0,
      mz = 0;
    for (let i = 0; i < data.length; i += 7) {
      const x = data[i],
        y = data[i + 1],
        z = data[i + 2];
      assert.ok(y >= c.snow.height(x, z) + 0.015, 'lona bajo la nieve a ' + (t - T).toFixed(2) + ' s');
      mx += (7 * x) / data.length;
      mz += (7 * z) / data.length;
    }
    flew = Math.max(flew, Math.hypot(mx - cx, mz - cz));
    // Lo que se dobla la tela: distancia entre esquinas opuestas de la rejilla.
    const grid = fall.cloths.get(tear.key).pos;
    const corner = (i) => [grid[3 * i], grid[3 * i + 1], grid[3 * i + 2]];
    const span =
      Math.hypot(...corner(0).map((v, a) => v - corner(62)[a])) /
      Math.hypot(GATE.width, GATE.high - GATE.low);
    folded = Math.max(folded, 1 - span);
    checks++;
  }
  const lying = fall.cloths.get(tear.key);
  assert.ok(
    (lying.asleep - lying.first) * STEP < 3,
    'tendida a los ' + (lying.asleep - lying.first) * STEP
  );
  assert.ok(folded > 0.15, 'la tela no se dobla ' + folded.toFixed(2));
  assert.ok(flew > 1.5 && flew < 6, 'vuela ' + flew.toFixed(2) + ' m');
  const ground = cloth(gates.data);
  for (let i = 0; i < ground.length; i += 7)
    assert.ok(ground[i + 1] - c.snow.height(ground[i], ground[i + 2]) < 0.07, 'tendida, no de pie');
  // Con viento la tela tendida se mueve un poco y sigue sobre la nieve.
  fall.ripple = true;
  let wave = 0;
  for (let t = T + 5; t < T + 7; t += 1 / 30) {
    fall.update({ hits: list, clock: t }, camera, 1 / 30);
    const data = cloth(gates.data);
    for (let i = 0; i < data.length; i += 7) {
      const lift = data[i + 1] - c.snow.height(data[i], data[i + 2]);
      assert.ok(lift >= 0.015 && lift < 0.12);
      wave = Math.max(wave, Math.abs(data[i + 1] - ground[i + 1]));
    }
  }
  assert.ok(wave > 0.005 && wave < 0.05, 'el viento mueve la lona ' + wave.toFixed(3));
  // Los palos se enderezan; la siguiente bajada encuentra la lona en su sitio.
  fall.update({ hits: [], clock: 0 }, camera, 0);
  assert.deepEqual(gates.data, rest);
  assert.deepEqual(shadows.data, shade);
  checks++;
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
    ' ms en 30 m · lona suelta en ' +
    torn.length +
    ' pasadas de cuerpo entero, nunca con roces · tela sin saltos (' +
    (100 * smooth).toFixed(0) +
    ' % del paso en un cuarto) · idéntico a cualquier cadencia y al repetir · cartel y pilona +3 s'
);
