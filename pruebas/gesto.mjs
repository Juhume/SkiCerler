import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Ray, Vector3 } from 'three';
import { RiderRig } from '../fuentes/articulacion.js';
import { Athlete } from '../fuentes/esquiador.js';
import { Rig } from '../fuentes/camara.js';
import { bodyFields, bootLift } from '../fuentes/cuerpo.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { snapshot, SNOWS } from '../fuentes/dinamica.js';
import { ghostAt, SkiRun, STEP } from '../fuentes/esqui.js';
import { plane } from './plano.mjs';
import { conjunto } from '../fuentes/coleccion.js';
import { shins } from './bota.mjs';

const rider = new Athlete();
rider.enableMaterials();
rider.anticipate = true;
rider.rigging = new RiderRig(rider);
const deg = 180 / Math.PI;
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
      // De pie quedan unos 45° entre el antebrazo y el bastón, que así sale del
      // guante sin tocar la manga. En recogido la vara va bajo el brazo, por
      // dentro del codo, y con la manga recogida bastan 28.
      const shut = Math.acos(arm.dot(shaft)) * deg;
      assert.ok(shut > (s.tuck > 0.02 ? 28 : 42.6), `El bastón se cierra a ${shut.toFixed(0)}° de la manga`);
      if (last) assert.ok(p[k + 4].distanceTo(last[k + 4]) < 0.085, 'El bastón salta');
    }
    last = p;
  }
}
// En primera persona el puño gira con la vara. Al pasar ésta por el eje del
// antebrazo cambiaba de lado en un solo fotograma, con el guante detrás.
{
  const s = plane(20, 16),
    eyes = new Rig({}),
    first = new Athlete();
  eyes.resize(1600, 900);
  first.anticipate = true;
  const view = new Matrix4();
  let shafts = [],
    last;
  first.outfit.hand = (_, side, elbow, hand, tip) => shafts.push(tip.clone().sub(hand));
  for (let i = 0; i < 432; i++) {
    s.step({ tuck: i % 90 < 45, steer: Math.sin(i / 30) });
    eyes.ski(s, STEP, false, i === 0);
    eyes.cam.updateMatrixWorld();
    shafts = [];
    first.pose(s, false, eyes.cam);
    view.copy(eyes.cam.matrixWorld).invert().multiply(first.transform);
    for (const shaft of shafts) shaft.transformDirection(view);
    if (last)
      shafts.forEach((shaft, i) => assert.ok(shaft.angleTo(last[i]) * deg < 6, 'La vara gira de golpe ante los ojos'));
    last = shafts;
  }
}

// Bajada recta, comparada con fotografías de corredores en schuss. De pie,
// cadera baja y tronco adelantado. En recogido, muslos casi horizontales,
// espalda tendida y manos juntas bajo la barbilla.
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
  // Con las puntas atrás, lejos de la nieve.
  assert.ok(tuck || (p[14].y > 0.05 && p[14].y < 0.45), 'Punta: ' + p[14].y);
  const hands = p[13].x - p[6].x,
    elbows = p[12].x - p[5].x,
    tips = p[14].x - p[7].x;
  assert.ok(tuck ? hands < 0.27 : hands > 0.7 && hands < 0.95, 'Manos: ' + hands);
  // En recogido las varas van bajo el brazo y pegadas al costado. Con los codos
  // caídos sólo cabían por fuera, abiertas 30° y con las rosetas por encima de
  // la espalda: por detrás parecían dos alas.
  if (tuck)
    for (const [k, side] of [
      [3, -1],
      [10, 1],
    ]) {
      const shaft = p[k + 4].clone().sub(p[k + 3]);
      const open = Math.atan2(side * shaft.x, shaft.z) * deg;
      assert.ok(open > 8 && open < 15, `Cada bastón se abre ${open.toFixed(1)}°`);
      const basket = p[k + 4].y - p[0].y;
      assert.ok(basket > -0.12 && basket < 0.01, `La roseta va a ${(100 * basket).toFixed(0)} cm de la cadera`);
      assert.ok(p[k + 2].y < p[1].y - 0.05, 'El codo sube hasta el hombro');
      assert.ok(side * (p[k + 2].x - p[1].x) < 0.36, 'El codo se abre');
    }
  // Vista por detrás, la silueta de quien esquía bien: las manos a la altura
  // de la cintura, los codos por dentro de ellas y los bastones casi paralelos.
  if (!tuck && speed > 9) {
    assert.ok(hands > elbows + 0.08, `Codos a ${elbows.toFixed(2)} m y manos a ${hands.toFixed(2)}`);
    assert.ok(p[13].y > p[0].y - 0.02 && p[13].y < p[0].y + 0.15, 'Las manos no van a la cintura');
    assert.ok(tips < hands + 0.25, 'Los bastones se abren en A');
  }
}

// Los codos cuelgan. Ni al girar, ni al agacharse para saltar, ni al recuperar
// los brazos en la remada suben hasta el hombro. Con las manos a la altura del
// pecho apuntaban hacia fuera y eran lo más ancho de la figura.
for (const [name, s, input] of [
  ['giro largo', plane(22, 18), (i) => ({ steer: i % 264 < 132 ? 1 : -1, digital: true })],
  ['giro corto', plane(11, 12), (i) => ({ steer: i % 120 < 60 ? 1 : -1, digital: true })],
  ['salto', plane(15, 12), (i) => ({ jump: i >= 36 && i < 102 })],
  ['remada', plane(0, 1), () => ({ tuck: true })],
]) {
  let highest = -1,
    widest = -1;
  for (let i = 0; i < 360; i++) {
    s.step(input(i));
    joints(s);
    const p = rider.joints;
    for (const [k, side] of [
      [5, -1],
      [12, 1],
    ]) {
      highest = Math.max(highest, p[k].y - p[1].y);
      if (s.swing < 0.05) widest = Math.max(widest, side * (p[k].x - p[k + 1].x));
    }
  }
  assert.ok(highest < -0.08, `${name}: el codo llega a ${(100 * highest).toFixed(0)} cm del hombro`);
  assert.ok(widest < 0, `${name}: el codo asoma ${(100 * widest).toFixed(0)} cm por fuera de la mano`);
}

// La clavada marca el cambio de canto. Toca el bastón del giro que empieza, por
// delante de la bota y con las tablas casi planas. Antes la punta pasaba a seis
// centímetros de la nieve, detrás del tobillo y con el giro ya empezado. A 80
// por hora queda en un gesto. El fantasma, con diez muestras por segundo, la
// hace igual.
for (const [v, slope, ticks, touches] of [
  [8, 9, 80, true],
  [11, 12, 110, true],
  [12.5, 13, 70, true],
  [26, 26, 150, false],
]) {
  const s = plane(v, slope);
  const look = (pose, side) => {
    joints(pose);
    const [near, far] = side > 0 ? [10, 3] : [3, 10],
      p = rider.joints;
    return { tip: p[near + 4].y, ahead: p[near].z - p[near + 4].z, other: p[far + 4].y, edge: side * pose.edge * deg };
  };
  const check = (name, seen) => {
    const low = Math.min(...seen.map((m) => m.tip));
    if (!touches) return assert.ok(low > 0.07, `${name} a ${v} m/s: la punta baja a ${(100 * low).toFixed(1)} cm`);
    const down = seen.filter((m) => m.tip < 0.012);
    assert.ok(down.length, `${name} a ${v} m/s: la punta se queda a ${(100 * low).toFixed(1)} cm de la nieve`);
    for (const m of down) {
      assert.ok(m.ahead > 0, `${name}: el bastón toca ${(-100 * m.ahead).toFixed(0)} cm por detrás del tobillo`);
      assert.ok(Math.abs(m.edge) < 32, `${name}: el toque llega con el canto a ${m.edge.toFixed(0)}°`);
    }
    assert.ok(Math.max(...down.map((m) => m.ahead)) > 0.22, `${name}: la punta no pasa de la puntera`);
    assert.ok(Math.min(...seen.map((m) => m.other)) > 0.05, `${name}: también toca el otro bastón`);
  };
  let seen = [];
  for (let i = 0; i < 6 * ticks; i++) {
    const side = Math.floor(i / ticks) % 2 ? 1 : -1;
    if (i % ticks === 0) seen = [];
    s.step({ steer: side, digital: true });
    seen.push(look(s, side));
    if (i >= 3 * ticks && i % ticks === ticks - 1) check('Clavada', seen);
  }
  for (let turn = 3; turn < 5; turn++) {
    const side = turn % 2 ? 1 : -1;
    seen = [];
    for (let i = 0; i < ticks; i++) seen.push(look(ghostAt(s.history, (turn * ticks + i) * STEP), side));
    check('Fantasma', seen);
  }
}

// Al frenar de lado las tablas se cruzan bajo el cuerpo. La inclinación se
// medía sobre la trayectoria y la figura acababa de rodillas sobre los
// esquís, con la tibia a 67° de la vertical de la bota.
for (const [v, slope, steer] of [
  [12, 14, 1],
  [17, 14, -1],
  [28, 18, 1],
]) {
  const s = plane(v, slope);
  let widest = 0;
  for (let i = 0; i < 330; i++) {
    s.step({ brake: i > 30, steer: i > 30 ? steer : 0, digital: true });
    joints(s);
    widest = Math.max(widest, Math.abs(s.skiAngle));
    for (const { forward, knee } of shins(rider)) {
      assert.ok(forward < 37, `La tibia se vence ${forward.toFixed(0)}° al frenar a ${v} m/s`);
      assert.ok(knee > 0.36, `Rodilla a ${(knee * 100).toFixed(0)} cm de la nieve al frenar`);
    }
  }
  assert.ok(widest > 1.05, 'La frenada no llega a cruzar las tablas');
}

// Al cambiar de canto la tabla pasa por plana cuando el cuerpo aún cae al
// giro anterior: la tibia quedaba a 35° de lado dentro de una bota que cede 7.
// La rodilla entra antes y el canto dibujado espera un poco, sin que se note
// al pulsar: se mueve desde el primer instante y nunca va lejos del simulado.
{
  const deg = 180 / Math.PI;
  const roll = (i) => {
    const up = rider.feet[i](0, 1, 0).sub(rider.feet[i](0, 0, 0));
    return Math.atan2(up.x, up.y) * deg;
  };
  for (const [v, slope] of [
    [6, 8],
    [14, 16],
    [27, 27],
  ])
    for (const ticks of [30, 72, 120]) {
      const s = plane(v, slope),
        label = `a ${v} m/s con giros de ${(ticks / 120).toFixed(2)} s`;
      const tilted = (what) => {
        const side = Math.max(...shins(rider).map((shin) => Math.abs(shin.side)));
        assert.ok(side < 11, `${what}: la tibia se vence ${side.toFixed(0)}° de lado ${label}`);
      };
      for (let i = 0; i < 6 * ticks; i++) {
        const before = [roll(0), roll(1)],
          edge = s.edge;
        s.step({ steer: Math.floor(i / ticks) % 2 ? 1 : -1, digital: true });
        joints(s);
        if (i < 2 * ticks) continue;
        tilted('En marcha');
        for (const [k, foot] of [
          [0, s.left],
          [1, s.right],
        ]) {
          const wait = Math.abs(roll(k) - foot.edge * deg);
          assert.ok(wait < 15, `El canto dibujado va a ${wait.toFixed(0)}° del simulado ${label}`);
          // En los primeros 50 ms ya se ha movido al menos la mitad.
          if (ticks > 40 && i % ticks < 6) {
            const asked = Math.abs(s.edge - edge) * deg,
              seen = Math.abs(roll(k) - before[k]);
            assert.ok(asked < 0.3 || seen > 0.4 * asked, `El canto dibujado no responde al pulsar ${label}`);
          }
        }
      }
      for (let i = 2 * ticks; i < 6 * ticks; i += 3) {
        rider.pose(ghostAt(s.history, i * STEP), true);
        tilted('Fantasma');
      }
    }
}

// Con la tecla mantenida la figura se quedaba clavada a media curva. La pierna
// interior se pliega hasta que las tablas miran al valle y se vuelve a abrir;
// las rodillas acusan la nieve y el pecho no se balancea con ellas.
{
  const s = plane(16, 16),
    ticks = 300;
  const inner = [],
    chest = [];
  let still = 0;
  const flexed = (side) => {
    const [ankle, knee] = (side > 0 ? [10, 11] : [3, 4]).map((k) => rider.joints[k]);
    const thigh = rider.joints[0].clone().sub(knee);
    return (thigh.angleTo(ankle.clone().sub(knee)) * 180) / Math.PI;
  };
  let last = null;
  for (let i = 0; i < 4 * ticks; i++) {
    const side = Math.floor(i / ticks) % 2 ? 1 : -1;
    s.step({ steer: side, digital: true });
    joints(s);
    // Con el giro ya asentado, del principio al final de la misma curva.
    if (i < 3 * ticks + 90) continue;
    const knee = rider.joints[side > 0 ? 11 : 4].clone();
    inner.push(flexed(side));
    chest.push(rider.joints[1].y);
    if (last) {
      const pace = knee.distanceTo(last) / STEP;
      assert.ok(pace < 0.6, `La rodilla tiembla a ${pace.toFixed(2)} m/s en el giro largo`);
      still += pace < 0.02;
    }
    last = knee;
  }
  const deep = Math.min(...inner),
    where = inner.indexOf(deep) / inner.length;
  assert.ok(where > 0.2 && where < 0.8, 'La pierna interior no se pliega a media curva');
  assert.ok(inner[0] - deep > 6 && inner.at(-1) - deep > 4, 'La pierna interior no se pliega y se abre en el giro largo');
  assert.ok(Math.max(...chest) - Math.min(...chest) < 0.045, 'El pecho se balancea en el giro largo');
  assert.ok(still < 0.2 * inner.length, 'La figura se queda quieta en el giro largo');
  rider.pose(ghostAt(s.history, (3 * ticks + 90 + where * inner.length) * STEP), true);
  assert.ok(Math.abs(flexed(1) - deep) < 1.5, 'El fantasma no hace el mismo gesto en el giro largo');
}

// En el aire la tabla la sujeta la bota. El canto del cuerpo cambiaba de golpe al
// despegar y la tibia llegaba a 27° de lado, con tirones de 8° por paso. Ahora
// la tabla espera a la rodilla en el salto y en la recepción, igual que al
// cambiar de canto.
for (const [name, v, slope, turned, from, to, steer] of [
  ['recto', 18, 13, 0, 36, 102, () => 0],
  ['girando en el aire', 18, 13, 9, 36, 102, (i) => (i >= 102 && i < 175 ? 1 : 0)],
  ['al salir de un giro', 18, 15, 0, 70, 130, (i) => (i < 130 ? 1 : 0)],
  ['al giro contrario', 18, 15, 0, 70, 130, (i) => (i < 130 ? 1 : -1)],
  ['corto', 15, 14, 0, 50, 70, (i) => (i < 70 ? -1 : 1)],
  ['a 24 m/s', 24, 20, 0, 70, 140, (i) => Math.sin(i / 25)],
]) {
  const s = plane(v, slope, turned);
  let flew = 0,
    last;
  for (let i = 0; i < 360; i++) {
    s.step({ jump: i >= from && i < to, steer: steer(i), digital: true });
    joints(s);
    flew += s.airborne;
    const sides = shins(rider).map((shin) => shin.side);
    const where = `${s.airborne ? 'en el aire' : 'en la nieve'}, salto ${name}, paso ${i}`;
    sides.forEach((side, k) => {
      assert.ok(Math.abs(side) < 11.5, `La tibia se vence ${side.toFixed(0)}° de lado ${where}`);
      if (last) assert.ok(Math.abs(side - last[k]) < 4.5, `La tibia da un tirón de ${Math.abs(side - last[k]).toFixed(1)}° ${where}`);
    });
    last = sides;
  }
  assert.ok(flew > 20, `El salto ${name} no despega`);
}

// Un bastón es rígido y el cuerpo es macizo. Entre el puño y la cesta su eje
// no puede cortar la ropa, las botas ni el casco: ni en marcha, ni con la
// pierna exterior estirada en el giro, ni al entrar y salir del recogido. Se
// comprueba con los mismos triángulos que se dibujan y con todas las prendas,
// cada una en sus propios instantes: en recogido la vara pasa bajo el brazo, a
// milímetros de la manga y del costado, y cada corte deja un hueco distinto.
const solid = new Athlete(),
  solids = [];
solid.anticipate = true;
// Cada prenda trae sus propias piezas de manga y de puño.
const watched = new Set();
function watch(kit, name) {
  const sew = kit[name];
  if (watched.has(sew)) return;
  kit[name] = function (...args) {
    const from = solid.j,
      result = sew.apply(this, args);
    solids.push([from, solid.j]);
    return result;
  };
  watched.add(kit[name]);
}
for (const name of ['jacket', 'trousers', 'head', 'boot', 'sleeve']) watch(solid.outfit, name);
const WARDROBE = ['', 'arista', 'bruma', 'umbra', 'ritmo', 'duna', 'orbita'].map((id) => ({
  ...conjunto(id),
  pack: true,
  name: id || 'la ropa de serie',
}));
const CORNERS = [0, 1, 2, 3].map(() => new Vector3());
function pierced(s) {
  solids.length = 0;
  for (const name of ['arm', 'cuff']) watch(solid.outfit.kit[name], 'apply');
  solid.pose(s, true);
  const { data, index, joints: p, transform } = solid;
  const at = (v, i) => v.fromArray(data, 7 * index[i]);
  let cuts = 0;
  for (const k of [6, 13]) {
    const hand = p[k].clone().applyMatrix4(transform);
    const shaft = new Ray(hand, p[k + 1].clone().applyMatrix4(transform).sub(hand).normalize());
    for (const [from, to] of solids)
      for (let i = from; i < to; i += 3) {
        const hit = shaft.intersectTriangle(at(CORNERS[0], i), at(CORNERS[1], i + 1), at(CORNERS[2], i + 2), false, CORNERS[3]);
        const along = hit?.distanceTo(hand);
        // La vara sale del guante a 12,5 cm del centro del puño.
        if (along > 0.125 && along < 1.12) cuts++;
      }
  }
  return cuts;
}
for (const [v, slope, input] of [
  [15, 14, (i) => ({ tuck: i > 20 && i < 130 })],
  [18, 17, (i) => ({ tuck: true, steer: i < 60 ? 0 : i < 130 ? 0.8 : -0.5 })],
  [26, 25, () => ({ tuck: true })],
  [22, 18, (i) => ({ steer: i % 200 < 100 ? 1 : -1, digital: true, tuck: i > 260 })],
  [14, 16, (i) => ({ steer: i % 120 < 60 ? 1 : -1, digital: true })],
  [17, 14, (i) => ({ brake: i > 30, steer: i > 60 ? 1 : 0, digital: true })],
  [15, 12, (i) => ({ jump: i >= 36 && i < 102, tuck: i > 150 })],
  [0, 1, () => ({ tuck: true })],
  [24, 20, (i) => ({ tuck: true, steer: i < 60 ? 0 : i < 150 ? -1 : 1 })],
  [20, 16, (i) => ({ tuck: i % 90 < 45, steer: Math.sin(i / 30) })],
  [18, 15, (i) => ({ tuck: true, jump: i >= 60 && i < 110 })],
  [20, 16, (i) => ({ tuck: i < 90, brake: i >= 90, steer: i > 120 ? 1 : 0 })],
]) {
  const s = plane(v, slope);
  for (let i = 0; i < 300; i++) {
    s.step(input(i));
    if (i % 3) continue;
    const look = WARDROBE[(i / 3) % WARDROBE.length];
    solid.equip(look);
    assert.equal(pierced(s), 0, `Un bastón atraviesa el cuerpo con ${look.name} a ${v} m/s en el paso ${i}`);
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
console.log('Gesto · cambio de canto, clavada, frenada, bastones, siete frecuencias, salto, freno, rasante y fantasma');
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
