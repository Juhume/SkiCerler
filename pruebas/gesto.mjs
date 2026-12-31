import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Ray, Vector3 } from 'three';
import { RiderRig } from '../fuentes/articulacion.js';
import { Athlete } from '../fuentes/esquiador.js';
import { Rig } from '../fuentes/camara.js';
import { bodyFields, bootLift } from '../fuentes/cuerpo.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { snapshot, SNOWS } from '../fuentes/dinamica.js';
import { ghostAt, SkiRun, STEP } from '../fuentes/esqui.js';
import { plane } from './plano.mjs';

const rider = new Athlete();
rider.enableMaterials();
rider.anticipate = true;
rider.rigging = new RiderRig(rider);
const near = (a, b, eps = 1e-8) => assert.ok(Math.abs(a - b) < eps, a + ' frente a ' + b);

// Quitar solo el avance del esquiador. Un giro espurio de todo el modelo
// sigue apareciendo en el desplazamiento del casco, las manos y los esquís.
function joints(s) {
  rider.pose(s, true);
  // Al tocar primero la cola, la bota se frena a esa altura y no en la nieve.
  const base = new Vector3(s.x, s.y + Math.max(0, s.heel ?? 0), s.z);
  const p = rider.joints.map((k) => k.clone().applyMatrix4(rider.transform).sub(base));
  near(p[0].distanceTo(p[1]), 0.505);
  for (const k of [3, 10]) {
    near(p[k].distanceTo(p[k + 1]), 0.447);
    near(p[k + 2].distanceTo(p[k + 3]), 0.3);
    near(p[k + 3].distanceTo(p[k + 4]), 1.24);
  }
  assert.ok(p[9].distanceTo(p[16]) > 0.115);
  return p;
}

function sequence(s, input) {
  const frames = [];
  let previous,
    peak = 0,
    impact,
    hits = 0,
    launches = 0;
  let head = 0,
    hand = 0,
    knee = 0,
    pole = 0;
  s.event = (event, info) => {
    if (event === 'jump') launches++;
    if (event === 'land') {
      hits++;
      impact = { ...info, tick: s.ticks - 1 };
    }
  };
  for (let i = 0; i < 288; i++) {
    s.step(input(i));
    peak = Math.max(peak, s.height);
    const p = joints(s);
    if (previous) {
      const gap = (k) => p[k].distanceTo(previous[k]);
      head = Math.max(head, gap(2));
      hand = Math.max(hand, gap(6), gap(13));
      knee = Math.max(knee, gap(4), gap(11));
      pole = Math.max(pole, gap(7), gap(14));
    }
    frames.push({
      seat: s.seat,
      hip: rider.joints[0].y,
      lift: bootLift(s),
      gap: s.height + bootLift(s),
      fold: s.fold,
      shift: s.balance,
      edge: s.edge,
      weight: s.pressure,
      gaze: s.gaze,
      yaw: s.yaw,
      air: s.airborne,
    });
    previous = p;
  }
  assert.ok(
    head < 0.045 && hand < 0.06 && knee < 0.048 && pole < 0.08,
    JSON.stringify({ head, hand, knee, pole })
  );
  return { frames, impact, peak, head, hand, hits, launches };
}

const pole = sequence(plane(0, 1), (i) => ({ tuck: i < 142, brake: i >= 142 && i < 167 }));
const change = sequence(plane(17, 12), (i) => ({
  steer: i < 10 ? 0 : i < 102 ? 1 : i < 209 ? -1 : 0,
  digital: true,
}));
const after = change.frames.slice(102);
const eyes = after.findIndex((s) => s.gaze < 0);
const skis = after.findIndex((s) => s.edge < 0);
const weight = after.findIndex((s) => s.weight < 0.5);
const hips = after.findIndex((s) => s.shift < 0);
assert.ok(eyes > 0 && eyes < skis && skis < weight && weight < hips && hips * STEP < 0.43);
sequence(plane(21, 15), (i) => ({ steer: i < 70 ? 0.43 : i < 174 ? 1 : 0, brake: i >= 70 && i < 174 }));
const jump = (ticks, extra = () => ({}), s = plane(15, 12)) => {
  const result = sequence(s, (i) => ({ jump: i >= 102 - ticks && i < 102, ...extra(i) }));
  assert.equal(result.launches, 1);
  assert.equal(result.hits, 1);
  assert.ok(result.frames[102].air && !result.frames[101].air);
  return result;
};
const short = jump(9),
  medium = jump(30),
  full = jump(66),
  held = jump(95);
assert.ok(short.peak < medium.peak && medium.peak < full.peak);
near(held.peak, full.peak);
assert.ok(short.impact.time > 0.29 && full.impact.time < 0.8);
const crossed = jump(66, (i) => ({ steer: i >= 102 && i < 175 ? 1 : 0 }), plane(18, 13, 9));
const tucked = jump(66, (i) => ({ tuck: i >= 102 }));
assert.ok(tucked.impact.loss < full.impact.loss && crossed.impact.loss > full.impact.loss);
const f = full.frames,
  t = full.impact.tick;
assert.ok(f[101].seat > f[116].seat + 0.5 && f[140].seat > f[116].seat + 0.4);
assert.ok(f[t - 1].hip > f[146].hip + 0.075);
assert.ok(Math.min(...f.slice(t, t + 26).map((p) => p.hip)) < f[t].hip - 0.085);
// Al despegar se extienden las piernas antes de que los pies suban.
// En la recepción se flexionan las rodillas antes de que el tronco ceda.
assert.ok(f[111].lift < -0.07 && f[142].lift > 0.095 && f.every((p) => p.gap >= 0));
const settle = f.slice(t, t + 48);
const lowest = settle.reduce((index, p, i) => (p.hip < settle[index].hip ? i : index), 0);
const bent = settle.reduce((index, p, i) => (p.fold > settle[index].fold ? i : index), 0);
assert.ok(lowest > 5 && lowest < 24 && bent > lowest && bent < 36);
assert.ok(settle[bent].fold > f[t].fold + 0.04 && f[t + 72].hip > settle[lowest].hip + 0.09);

// El recogido y el giro se encadenan sin que un bastón cruce al otro lado ni
// salte de un fotograma a otro. La muñeca tampoco se dobla más de la cuenta.
for (const [v, slope, input] of [
  [15, 14, (i) => ({ tuck: i > 40 && i < 220 })],
  [20, 16, (i) => ({ tuck: i % 90 < 45, steer: Math.sin(i / 30) })],
  [22, 18, (i) => ({ tuck: i % 200 < 100, steer: i % 120 < 60 ? 1 : -1 })],
]) {
  const s = plane(v, slope);
  let last;
  for (let i = 0; i < 432; i++) {
    s.step(input(i));
    joints(s);
    const p = rider.joints.map((k) => k.clone());
    assert.ok(p[14].x - p[7].x > 0.4, 'Los bastones se cruzan');
    for (const k of [3, 10]) {
      const arm = p[k + 2].clone().sub(p[k + 3]).normalize();
      const shaft = p[k + 4].clone().sub(p[k + 3]).normalize();
      // En recogido la mano afloja el puño y el bastón se tiende bajo la axila.
      const wrist = Math.abs(arm.dot(shaft));
      assert.ok(s.tuck < 0.02 ? wrist < 0.57 : s.tuck < 0.95 || wrist < 0.92, 'La muñeca se dobla demasiado');
      if (last) assert.ok(p[k + 4].distanceTo(last[k + 4]) < 0.085, 'El bastón salta');
    }
    last = p;
  }
}
// Bajada recta, comparada con fotografías de corredores en schuss. De pie,
// cadera baja y tronco adelantado. En recogido, muslos casi horizontales,
// espalda tendida y manos juntas bajo la barbilla.
const deg = 180 / Math.PI;
for (const [tuck, speed] of [
  [false, 5],
  [false, 15],
  [true, 15],
]) {
  const s = plane(speed, speed > 9 ? 14 : 3);
  for (let i = 0; i < 160; i++) s.step({ tuck });
  joints(s);
  const p = rider.joints;
  const bend = 180 - p[0].clone().sub(p[4]).angleTo(p[3].clone().sub(p[4])) * deg;
  const trunk = Math.atan2(p[0].z - p[1].z, p[1].y - p[0].y) * deg;
  const [knee, back] = tuck ? [[90, 108], [64, 78]] : speed > 9 ? [[70, 88], [36, 50]] : [[62, 82], [24, 42]];
  assert.ok(bend > knee[0] && bend < knee[1], 'Rodilla: ' + bend);
  assert.ok(trunk > back[0] && trunk < back[1], 'Tronco: ' + trunk);
  // El peso queda sobre los pies: la cabeza delante y la cadera detrás.
  assert.ok(p[2].z < p[3].z - 0.15 && p[0].z > p[3].z + 0.05);
  // Con las puntas atrás, lejos de la nieve, o bajo la axila en recogido.
  assert.ok(tuck ? p[14].y > 0.42 && p[14].y < p[1].y : p[14].y > 0.05 && p[14].y < 0.45, 'Punta: ' + p[14].y);
  assert.ok(tuck ? p[13].x - p[6].x < 0.26 : p[13].x - p[6].x > 0.7, 'Manos: ' + (p[13].x - p[6].x));
  assert.ok(!tuck || (p[12].y < p[13].y - 0.1 && p[12].z < p[11].z + 0.05), 'Los codos van delante de la rodilla');
}

// Un bastón es rígido y el cuerpo es macizo. Entre el puño y la cesta su eje
// no puede cortar la chaqueta, el pantalón ni el casco, tampoco al entrar y
// salir del recogido. Se comprueba con los mismos triángulos que se dibujan.
const solid = new Athlete(),
  solids = [];
solid.anticipate = true;
for (const name of ['jacket', 'trousers', 'head']) {
  const sew = solid.outfit[name];
  solid.outfit[name] = function (...args) {
    const from = solid.j,
      result = sew.apply(this, args);
    solids.push([from, solid.j]);
    return result;
  };
}
function pierced(s) {
  solids.length = 0;
  solid.pose(s, true);
  const { data, index, joints: p, transform } = solid;
  const at = (i) => new Vector3().fromArray(data, 7 * index[i]);
  let cuts = 0;
  for (const k of [6, 13]) {
    const hand = p[k].clone().applyMatrix4(transform);
    const shaft = new Ray(hand, p[k + 1].clone().applyMatrix4(transform).sub(hand).normalize());
    for (const [from, to] of solids)
      for (let i = from; i < to; i += 3) {
        const hit = shaft.intersectTriangle(at(i), at(i + 1), at(i + 2), false, new Vector3());
        const along = hit?.distanceTo(hand);
        if (along > 0.12 && along < 1.12) cuts++;
      }
  }
  return cuts;
}
for (const [v, slope, input] of [
  [15, 14, (i) => ({ tuck: i > 20 && i < 130 })],
  [18, 17, (i) => ({ tuck: true, steer: i < 60 ? 0 : i < 130 ? 0.8 : -0.5 })],
  [26, 25, () => ({ tuck: true })],
]) {
  const s = plane(v, slope);
  for (let i = 0; i < 200; i++) {
    s.step(input(i));
    if (i % 4 === 0) assert.equal(pierced(s), 0, 'Un bastón atraviesa el cuerpo en el paso ' + i);
  }
}
// El primer fotograma de un segundo salto no hereda los metros ni los
// segundos de la recepción anterior, aunque caiga entre pasos de física.
const twice = plane(15, 12);
twice.advance(0.55, { jump: true });
twice.advance(1.3, {});
assert.equal(twice.jumps, 1);
twice.advance(0.5, { jump: true });
assert.ok(twice.airDistance > 8);
twice.advance(1.5 * STEP, {});
const start = twice.visiblePose();
assert.ok(start.airborne && start.airDistance > 0 && start.airDistance < 0.1);
near(start.airTime, 0.5 * STEP);
twice.advance(1.2, {});
assert.equal(twice.jumps, 2);
const braking = jump(66, () => ({ brake: true }), plane(18, 16));
assert.ok(braking.peak < full.peak);
jump(66, (i) => ({ steer: i > 10 && i < 144 ? -0.85 : 0 }), plane(16, 13, -6));
for (const [pitch, roll] of [
  [0, 7],
  [-12, -1],
]) {
  const still = jump(66, () => ({}), plane(0, pitch, roll));
  near(still.impact.distance, 0);
  assert.ok(still.frames.every((p) => Math.abs(p.yaw) < 1e-8));
}
const crest = sequence(
  plane(22, 0, 0, 'pista', (_, z) => -1.6 * (1 + Math.tanh((-z - 16) / 2.8))),
  (i) => ({ jump: i < 92 })
);
assert.equal(crest.launches, 0);
assert.equal(crest.hits, 1);

// Desde atrás debe distinguirse el vuelo sobre el terreno, incluso con
// el formato vertical. Una cámara rígida anclada a los pies lo ocultaría.
for (const [width, height] of [
  [1280, 720],
  [390, 800],
]) {
  const s = plane(15, 12);
  const camera = new Rig({});
  camera.resize(width, height);
  let launch, high, last;
  for (let i = 0; i < 230; i++) {
    s.advance(STEP, { jump: i >= 36 && i < 102 });
    const p = s.visiblePose();
    camera.ski(p, STEP, true, i === 0);
    const y = p.y + bootLift(p);
    const foot = camera.project(p.x, y, p.z),
      head = camera.project(p.x, y + 1.75, p.z);
    assert.ok(foot && foot.y < height - 34 && head && head.y > 65);
    if (i === 98) launch = foot.y;
    if (i === 142) high = foot.y;
    if (last !== undefined) assert.ok(Math.abs(foot.y - last) < 10);
    last = foot.y;
  }
  assert.ok(launch - high > height * 0.06);
}

// Una recepción diagonal debe disipar energía. Un toque breve con poco
// agarre también dispara una única recepción aunque apenas haya vuelo.
const weak = jump(5, () => ({ brake: true }), plane(9, 8, 2, 'dura'));
assert.ok(weak.impact.time < 0.29);
for (const v of [0.2, 2, 6, 16]) {
  const skier = plane(v, -7, 11);
  let checked = false;
  skier.event = (event, info) => {
    if (event !== 'land') return;
    const flight = skier.flight;
    const before = Math.hypot(
      flight.forward + flight.until * flight.df,
      flight.up + flight.until * flight.du
    );
    assert.ok(skier.speed ** 2 + info.normal ** 2 <= before ** 2 + 1e-7);
    checked = true;
  };
  skier.advance(0.5, { jump: true });
  skier.advance(1.3, { steer: 1 });
  assert.ok(checked);
}

// Los cuadros de 144 Hz pueden contener menos de un paso de física.
// Repetir las mismas pulsaciones con límites temporales idénticos.
function play(hz) {
  const s = plane(15, 12);
  for (const [duration, cmd] of [
    [0.5, { jump: true }],
    [0.25, { steer: 1 }],
    [0.5, { tuck: true }],
    [0.5, { steer: -1 }],
  ]) {
    for (let i = 0; i < hz * duration; i++) {
      s.advance(Math.min(1 / hz, duration - i / hz), cmd);
      const frame = s.visiblePose();
      for (const field of bodyFields) assert.ok(Number.isFinite(frame[field]), field);
      joints(frame);
    }
  }
  assert.equal(s.ticks, 210);
  return s;
}
const reference = play(120);
for (const hz of [10, 30, 48, 60, 90, 144]) assert.deepEqual(snapshot(play(hz)), snapshot(reference));
for (let i = 0; i < reference.history.length - 1; i++) {
  const pose = ghostAt(reference.history, (i + 0.5) / 10);
  for (const field of bodyFields) assert.ok(Number.isFinite(pose[field]));
  joints(pose);
}
console.log('Gesto · cambio de canto, bastones, siete frecuencias, salto, freno, rasante y fantasma');
console.log(
  'Desplazamiento máximo por paso en mm · mano al frenar, casco en salto recto y cruzado',
  [pole.hand, full.head, crossed.head].map((n) => +(1000 * n).toFixed(1))
);

// gesto.mjs --pistas [nombres]: saltos en las pistas de verdad, diez salidas por
// velocidad y nieve. Con nombres se reparten entre procesos. De cada medida se
// guarda el peor caso, para poder ir a él sin buscarlo.
const LIMITS = { casco: 0.045, mano: 0.05, rodilla: 0.045, espátula: 0.04, cola: 0.04, malla: 0.04 };
const at = process.argv.indexOf('--pistas');
if (at >= 0) {
  const names = process.argv.slice(at + 1).flatMap((name) => name.split(',')).filter(Boolean);
  const unknown = names.filter((name) => !CIRCUITS.some((def) => def.slug === name));
  assert.deepEqual(unknown, [], 'pistas: ' + CIRCUITS.map((def) => def.slug).join(', '));
  const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
  const paths = get('referencias').paths,
    snow = get('circuitos');
  const failed = [];
  for (const def of CIRCUITS) {
    if (names.length && !names.includes(def.slug)) continue;
    const c = new Course(paths, new PreparedSnow(snow[def.id]), def);
    const ground = (p) => c.snow.height(p.x, p.z) - p.y;
    const worst = Object.fromEntries(Object.keys(LIMITS).map((name) => [name, { value: 0 }]));
    let landed = 0,
      natural = 0;
    for (const v of [8, 16, 24])
      for (const surface of Object.keys(SNOWS))
        for (let pos = 1; pos <= 10; pos++) {
          const s = new SkiRun(c, 'libre', undefined, surface, true);
          s.place(((c.length - 78) * pos) / 11, v);
          let last, landing;
          const steer = (pos % 2 ? 1 : -1) * [0, 0.62, 1][pos % 3];
          for (let i = 0; i < 320; i++) {
            const was = s.airborne;
            s.step({ jump: i < 66, steer: i >= 66 && i < 118 ? steer : 0, tuck: pos % 4 === 0 });
            assert.equal(s.recovered, 0);
            if (was && !s.airborne) {
              assert.equal(landing, undefined);
              landing = i;
              landed++;
              if (!s.wasJump) natural++;
            }
            // Inspeccionar todas las poses junto al suelo, también las
            // rasantes que han despegado antes de que se suelte el botón.
            if (s.height > 0.3) {
              last = null;
              continue;
            }
            const note = (name, value) => {
              if (value <= worst[name].value) return;
              const phase = s.airborne ? 'en el aire' : landing === undefined ? 'antes de volar' : 'tras caer';
              worst[name] = {
                value: +value.toFixed(4),
                phase,
                v,
                surface,
                pos,
                step: i,
                d: +s.d.toFixed(1),
                kmh: Math.round(s.speed * 3.6),
                slope: +s.slope.toFixed(3),
                pitch: +s.pitch.toFixed(3),
                boot: +s.bootRise.toFixed(3),
              };
            };
            const p = joints(s);
            if (last) {
              const gap = (k) => p[k].distanceTo(last[k]);
              note('casco', gap(2));
              note('mano', Math.max(gap(6), gap(13)));
              note('rodilla', Math.max(gap(4), gap(11)));
            }
            last = p;
            note('espátula', Math.max(...rider.tips.map(ground)));
            note('cola', Math.max(...rider.tails.map(ground)));
            // La malla de las tablas contra los triángulos de nieve que se ven.
            // En ladera lisa el canto ya entra un par de centímetros.
            const { data, index } = rider;
            for (let k = 0; k < rider.skiFaces; k++) {
              const q = index[k] * 7;
              const depth = c.snow.height(data[q], data[q + 2]) - data[q + 1];
              if (depth > worst.malla.value) note('malla', depth);
            }
            if (landing !== undefined && i >= landing + 24) break;
          }
        }
    const values = Object.entries(worst).map(([name, w]) => name + ' ' + (100 * w.value).toFixed(1));
    console.log(def.name + ' · ' + landed + ' caídas, ' + natural + ' sin saltar · en cm: ' + values.join(', '));
    if (landed !== 90) failed.push(def.name + ': ' + landed + ' caídas de 90');
    for (const [name, limit] of Object.entries(LIMITS))
      if (worst[name].value >= limit)
        failed.push(def.name + ': ' + name + ' por encima de ' + limit + ' m · ' + JSON.stringify(worst[name]));
  }
  // Se miran todas antes de fallar: una pista rota no esconde las demás.
  assert.equal(failed.length, 0, '\n' + failed.join('\n'));
}
