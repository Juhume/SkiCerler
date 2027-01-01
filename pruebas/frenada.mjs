// Tras la meta y al terminar una práctica, quien baja frena de lado sin
// atravesar nada construido ni las puertas que quedan por delante. La cámara
// acaba delante de él, de frente, con el esquiador en la parte de la pantalla
// que deja libre la hoja. Sin saltos y, con la cámara estable, quieta. Ni la
// bajada ni la práctica cuentan otra cosa.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { SkiRun } from '../fuentes/esqui.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { Rig } from '../fuentes/camara.js';
import { Survey } from '../fuentes/dem.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Arrival } from '../fuentes/frenada.js';
import { bannerGap } from '../fuentes/arco.js';
import { snapshot } from '../fuentes/dinamica.js';
import { Athlete } from '../fuentes/esquiador.js';
import { shins } from './bota.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  snows = get('circuitos');
const dem = new Survey(get('ligero'));
const space = new Walkways({
  dem,
  data: resort,
  forest: new Forest(get('copas')),
  trails: new TrailSigns({ paths, resort }),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});
const built = (x, z, h) => space.fixed(x, z, h);
const rig = new Rig(dem);
const rider = new Athlete();
rider.anticipate = true;
// La línea de los hombros sólo la conoce la chaqueta.
const shoulders = new Vector3(),
  dress = rider.outfit.jacket;
rider.outfit.jacket = function (b, hip, along, cross, ...rest) {
  shoulders.copy(cross);
  return dress.call(this, b, hip, along, cross, ...rest);
};
// La hoja ocupa la izquierda en las pantallas anchas. En el teléfono, la de
// la meta deja una franja arriba y la de la práctica, la mitad. Sin hoja se
// encuadra al centro.
const wide = [
  { name: '16:9', w: 1280, h: 720, free: { left: 420, right: 1280, top: 0, bottom: 720 } },
  { name: '4:5', w: 1080, h: 1350, free: { left: 430, right: 1080, top: 0, bottom: 1350 } },
];
const finishScreens = [
  ...wide,
  { name: 'teléfono', w: 412, h: 915, free: { left: 0, right: 412, top: 0, bottom: 236 } },
  // La hoja sube 56 px en 0,3 s: al empezar la frenada aún no ha llegado.
  {
    name: 'teléfono con la hoja subiendo',
    w: 412,
    h: 915,
    free: { left: 0, right: 412, top: 0, bottom: 236 },
    slide: 56,
  },
  { name: 'teléfono sin hoja', w: 412, h: 915, free: null },
];
const practiceScreens = [
  ...wide,
  { name: 'teléfono', w: 412, h: 915, free: { left: 0, right: 412, top: 0, bottom: 453 } },
];
const dt = 1 / 60;
const turnOf = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
// Lo que deja libre la hoja a los t segundos de abrirse.
const sheet = (screen, t) =>
  screen.slide
    ? { ...screen.free, bottom: screen.free.bottom + screen.slide * (1 - Math.min(1, t / 0.3)) ** 3 }
    : screen.free;

// Distancia en planta a la lona más cercana de las puertas indicadas.
function nearestFlag(course, x, z, gates) {
  let best = Infinity;
  for (const g of gates)
    for (const side of [-1, 1]) {
      const inner = (g.offset || 0) + g.r * side;
      for (let k = 0; k <= 4; k++) {
        const p = course.at(g.d, inner + 0.2475 * k * side);
        best = Math.min(best, Math.hypot(p.x - x, p.z - z));
      }
    }
  return best;
}

// La figura: tablas cruzadas sin pasarse, pecho hacia donde bajaba y tibias
// dentro de la bota. Al parar se yergue y baja las manos una vez, y se queda.
function figure(run, label) {
  const arrival = new Arrival();
  rig.resize(1280, 720);
  rig.ski(run, dt, true, true, false);
  arrival.begin(run, rig, built, false);
  let stopped = null,
    last,
    late = 0;
  for (let i = 0; i < 7 / dt; i++) {
    const s = arrival.pose(dt);
    if (i % 6 && s.speed > 0.25) continue;
    rider.pose(s, true);
    const [hip, chest] = rider.joints,
      hands = (rider.joints[6].y + rider.joints[13].y) / 2;
    for (const { forward, knee } of shins(rider)) {
      assert.ok(forward < 37, `${label}: tibia a ${forward.toFixed(0)}° en la frenada`);
      assert.ok(knee > 0.36, `${label}: rodilla a ${(100 * knee).toFixed(0)} cm de la nieve`);
    }
    const skis = turnOf(s.yaw + s.skiAngle, run.yaw);
    assert.ok(skis < 1.62, `${label}: las tablas giran ${((skis * 180) / Math.PI).toFixed(0)}°`);
    // La cremallera, perpendicular a la línea de los hombros.
    const front = s.yaw + Math.atan2(shoulders.z, shoulders.x);
    if (i * dt > 0.4)
      assert.ok(
        turnOf(front, run.yaw) < 0.7,
        `${label}: el pecho se aparta de la bajada a ${(i * dt).toFixed(1)} s`
      );
    if (s.speed > 0.25) continue;
    stopped ??= { t: i * dt, hip: hip.y, hands: hands - chest.y };
    const now = rider.joints.map((k) => k.clone());
    if (last && i * dt > stopped.t + 2.6)
      late = Math.max(late, ...now.map((k, n) => k.distanceTo(last[n])));
    last = now;
  }
  const hands = (last[6].y + last[13].y) / 2 - last[1].y;
  assert.ok(last[0].y > stopped.hip + 0.03, `${label}: no se yergue al parar`);
  assert.ok(hands < stopped.hands - 0.06, `${label}: no baja las manos al parar`);
  assert.ok(late < 1e-6, `${label}: sigue moviéndose con la imagen quieta`);
}

// Ensaya la frenada en las tres pantallas y en la cámara estable.
function watch(run, label, finish) {
  const { course } = run;
  const state = () =>
    JSON.stringify([run.result(), snapshot(run), run.p, run.clock, run.ticks, run.outcomes]);
  const before = state();
  const pending = course.gates.filter((g) => g.d > run.d);
  const heading = course.at(run.d).yaw;
  const ahead = { x: Math.sin(heading), z: -Math.cos(heading) };
  const line = finish ?? { x: run.x, z: run.z };
  const along = (p) => (p.x - line.x) * ahead.x + (p.z - line.z) * ahead.z;
  let summary = '';
  const screens = finish ? finishScreens : practiceScreens;
  for (const screen of screens) {
    rig.resize(screen.w, screen.h);
    rig.ski(run, dt, true, true, false);
    const arrival = new Arrival();
    arrival.begin(run, rig, built, false, sheet(screen, 0));
    assert.equal(arrival.run, run, `${label}: no frena`);
    // También el paso desde la cámara de la bajada al primer plano de la llegada.
    let last = { p: rig.p.clone(), yaw: rig.yaw },
      step = 0,
      turn = 0,
      flag = Infinity,
      pose;
    for (let i = 0; i < 7 / dt; i++) {
      pose = arrival.pose(dt);
      arrival.shot(rig, pose, dt, sheet(screen, (i + 1) * dt));
      assert.ok(space.fixed(pose.x, pose.z, 0), `${label}: la frenada atraviesa algo construido`);
      flag = Math.min(flag, nearestFlag(course, pose.x, pose.z, pending));
      assert.ok(rig.p.y > course.snow.height(rig.p.x, rig.p.z) + 0.5, `${label}: cámara bajo la nieve`);
      // Al principio sigue la trayectoria de Seguimiento, que cruza la puerta
      // recién pasada como en cualquier bajada. Después, lejos de las lonas.
      if (i * dt > 0.5)
        assert.ok(
          nearestFlag(course, rig.p.x, rig.p.z, course.gates) > 0.5,
          `${label} ${screen.name}: cámara dentro de una lona a ${(i * dt).toFixed(2)} s`
        );
      if (finish)
        assert.ok(
          bannerGap(course, rig.p) > 0.5,
          `${label} ${screen.name}: la cámara roza la pancarta a ${(i * dt).toFixed(2)} s`
        );
      step = Math.max(step, rig.p.distanceTo(last.p));
      turn = Math.max(turn, turnOf(rig.yaw, last.yaw));
      last = { p: rig.p.clone(), yaw: rig.yaw };
      // Al segundo ya está en medio de la parte libre, aunque siga frenando.
      if (screen.free && i * dt > 1) {
        const c = rig.project(pose.x, pose.y + 0.9, pose.z),
          { left, right, top, bottom } = screen.free;
        assert.ok(
          c &&
            Math.abs(c.x - (left + right) / 2) < 0.12 * (right - left) &&
            Math.abs(c.y - (top + bottom) / 2) < 0.2 * (bottom - top),
          `${label} ${screen.name}: a ${(i * dt).toFixed(2)} s sigue junto a la hoja`
        );
      }
    }
    assert.ok(flag > 0.8, `${label}: la frenada pasa a ${flag.toFixed(2)} m de una lona`);
    const travel = Math.hypot(pose.x - run.x, pose.z - run.z);
    assert.ok(pose.speed < 0.3, `${label}: sigue moviéndose a ${pose.speed}`);
    assert.ok(travel > 3 && travel < (finish ? 30 : 45), `${label}: frena en ${travel} m`);
    assert.ok(arrival.settled, `${label} ${screen.name}: la imagen sigue cambiando`);
    // Delante del esquiador, con la meta o la puerta detrás.
    const camera = rig.p;
    assert.ok(along(camera) > along(pose) + 2, `${label} ${screen.name}: la cámara no queda delante`);
    if (finish) {
      assert.ok(along(pose) > 3, `${label}: se detiene bajo el arco`);
      assert.ok(
        along(camera) > 8,
        `${label} ${screen.name}: cámara a ${along(camera).toFixed(1)} m de la pancarta`
      );
    }
    // Encuadrado en la parte libre, con margen.
    const chest = rig.project(pose.x, pose.y + 0.9, pose.z);
    const free = screen.free ?? { left: 0, right: screen.w, top: 0, bottom: screen.h };
    const mx = 0.18 * (free.right - free.left),
      my = 0.18 * (free.bottom - free.top);
    assert.ok(
      chest &&
        chest.x > free.left + mx &&
        chest.x < free.right - mx &&
        chest.y > free.top + my &&
        chest.y < free.bottom - my,
      `${label} ${screen.name}: esquiador fuera de la parte libre ${JSON.stringify(chest)}`
    );
    // Entero y con aire: del casco a las botas dentro de la parte libre, sin
    // ocupar más del 70 % de su alto.
    const head = rig.project(pose.x, pose.y + 1.8, pose.z),
      feet = rig.project(pose.x, pose.y, pose.z);
    assert.ok(
      head &&
        feet &&
        head.y > free.top + 4 &&
        feet.y < free.bottom - 4 &&
        feet.y - head.y < 0.7 * (free.bottom - free.top),
      `${label} ${screen.name}: no cabe entero, casco a ${head?.y.toFixed(0)} y botas a ${feet?.y.toFixed(0)} px`
    );
    // Sin saltos de un fotograma a otro.
    assert.ok(
      step < 0.6 && turn < 0.12,
      `${label} ${screen.name}: salto de ${step.toFixed(2)} m y ${turn.toFixed(3)} rad`
    );
    if (screen.name === '16:9') summary = `${travel.toFixed(1)} m en ${(arrival.limit / 120).toFixed(1)} s`;
  }
  // Con la cámara estable no hay rodeo: el primer plano es el último.
  rig.resize(1280, 720);
  rig.ski(run, dt, true, true, true);
  const calm = new Arrival();
  calm.begin(run, rig, built, true);
  calm.shot(rig, calm.pose(dt), dt, wide[0].free);
  const first = rig.p.clone();
  for (let i = 0; i < 3 / dt; i++) calm.shot(rig, calm.pose(dt), dt, wide[0].free);
  assert.ok(rig.p.distanceTo(first) < 1e-9, label + ': la cámara estable se mueve');
  // Ni la bajada ni la práctica cambian: resultado, posición, hora y puertas.
  assert.equal(state(), before, label + ': la frenada cambia lo que se cuenta');
  return summary;
}

// La hora de la estación tras la meta: empalma con el crono, corre con la
// frenada y se detiene sin tirón con la hoja delante. Al cerrarla, sigue.
function clocks(run, label) {
  for (const covered of [true, false]) {
    const arrival = new Arrival();
    rig.resize(1280, 720);
    rig.ski(run, dt, true, true, false);
    arrival.begin(run, rig, built, false);
    let last = 0,
      step = dt;
    for (let i = 0; i < 7 / dt; i++) {
      const { still } = arrival;
      const s = arrival.pose(dt, covered);
      arrival.shot(rig, s, dt, null);
      assert.ok(
        Math.abs(s.scene - run.clock - arrival.scene) < 1e-9,
        `${label}: las banderas llevan otra hora`
      );
      const next = arrival.scene - last;
      assert.ok(next >= 0 && next <= dt + 1e-9, `${label}: la hora salta ${next} s en una imagen`);
      assert.ok(step - next < 0.0011, `${label}: la escena se detiene de golpe`);
      if (still === null || !covered)
        assert.ok(next > dt - 1e-9, `${label}: la escena se para tras la meta`);
      last = arrival.scene;
      step = next;
    }
    if (covered) assert.ok(arrival.settled && step === 0, `${label}: la escena sigue con la imagen quieta`);
  }
}

const report = [];
let drills = 0,
  longest = 0;
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snows[def.id]), def);
  dem.snow = course.snow;
  const run = new SkiRun(course, 'guia', undefined, 'pista');
  run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
  while (!run.completed && run.clock < 170) run.advance(dt, { tuck: true });
  assert.ok(run.completed, def.slug);
  report.push(def.slug + ' ' + watch(run, def.slug, course.finish));
  figure(run, def.slug);
  clocks(run, def.slug);
  // La práctica de cada puerta suelta y la de cada tramo, con su resultado.
  assert.ok(run.entries.filter(Boolean).length === course.gates.length, def.slug + ': faltan entradas');
  for (const entry of [...run.entries, ...run.sectors]) {
    const label =
      def.slug + (entry.sector == null ? ' puerta ' + (entry.index + 1) : ' tramo ' + (entry.sector + 1));
    let result = null;
    const drill = new SkiRun(
      course,
      'guia',
      (type, info) => type === 'practiceEnd' && (result = info),
      'pista'
    );
    drill.collision = () => (space.fixed(drill.x, drill.z, drill.height) ? null : 'fixed');
    drill.startDrill(entry);
    while (!drill.completed && drill.clock < 60) drill.advance(dt, { tuck: true });
    assert.ok(drill.completed && result, label + ': la práctica no termina');
    const counted = JSON.stringify(result);
    const seen = watch(drill, label, null);
    assert.equal(JSON.stringify(result), counted, label + ': la frenada cambia el resultado');
    longest = Math.max(longest, parseFloat(seen));
    drills++;
  }
  // Una puerta plantada donde iría la frenada: tiene que frenar hacia el otro lado.
  if (def === CIRCUITS[0]) {
    const drill = new SkiRun(course, 'guia', undefined, 'pista');
    drill.startDrill(run.entries[1]);
    while (!drill.completed && drill.clock < 60) drill.advance(dt, { tuck: true });
    rig.resize(1280, 720);
    rig.ski(drill, dt, true, true, false);
    const open = new Arrival();
    open.begin(drill, rig, built, false);
    let pose;
    for (let i = 0; i < 0.7 / dt; i++) pose = open.pose(dt);
    const at = course.locate(pose.x, pose.z, drill.d);
    const planted = Object.create(course);
    const gate = { i: course.gates.length, d: at.d, offset: at.offset - 4, r: 4 };
    planted.gates = [...course.gates, gate];
    const fenced = Object.assign({}, drill, { course: planted });
    const arrival = new Arrival();
    arrival.begin(fenced, rig, built, false);
    let flag = Infinity;
    for (let i = 0; i < 7 / dt; i++) {
      pose = arrival.pose(dt);
      arrival.shot(rig, pose, dt, wide[0].free);
      flag = Math.min(flag, nearestFlag(planted, pose.x, pose.z, [gate]));
    }
    assert.ok(arrival.side !== open.side, 'la puerta plantada no cambia el lado de la frenada');
    assert.ok(flag > 0.8 && pose.speed < 0.3, `con la puerta plantada pasa a ${flag.toFixed(2)} m`);
  }
}
console.log(
  'Llegada ·',
  report.join(' · '),
  `· ${drills} prácticas en ${CIRCUITS.length} pistas, frenada más larga ${longest.toFixed(1)} m`
);
