import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEG, wrap } from '../fuentes/dem.js';
import { snapshot, SNOWS, STEP } from '../fuentes/dinamica.js';
import { SkiRun } from '../fuentes/esqui.js';
import { DayLog, DayRun } from '../fuentes/forfait.js';
import { RideInput } from '../fuentes/mando.js';
import { Course } from '../fuentes/pista.js';
import { TrailNetwork } from '../fuentes/red.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const network = new TrailNetwork({
  paths: get('referencias').paths,
  resort: get('estacion'),
  profiles: get('perfiles'),
});
const blocks = get('nieve_jornada');
const course = (key) => network.prepare(key, blocks).get(key);
const mirador = course('mirador');
const score = ({ turns: t }) => [t.current, t.best, t.total, t.next];
const controls = () =>
  new RideInput({ keys: new Set(), pressed: new Map(), view: 'race', dialog: {}, w: 600 });

// Cada pulsación empieza antes de la primera imagen del tramo. Pasar por
// RideInput para probar las flechas, A/D y la precisión de Mayús del juego.
function keyboard(s, hz) {
  const input = controls();
  return (duration, ...codes) => {
    input.app.keys = new Set(codes);
    input.capture({ timeStamp: 1 });
    for (let frame = 1; frame <= duration * hz; frame++) input.advance(s, 1 / hz, 1 + (1000 * frame) / hz);
  };
}

// Sin intervención, la Jornada conserva el movimiento de referencia.
for (const mode of ['guia', 'libre']) {
  const s = new DayRun(mirador, mode);
  const reference = new SkiRun(mirador, mode, undefined, 'pista', true);
  for (let i = 0; i < (mode === 'guia' ? 45 : 6); i++) {
    s.advance(1);
    reference.advance(1);
    assert.deepEqual(snapshot(s), snapshot(reference));
    assert.equal(s.turns.total, 0);
  }
}

// En una pendiente uniforme se puede aislar la transición entre dos
// cantos, sin que un cambio de rasante altere la carga. Distancias en metros.
function ramp(pitch) {
  const grade = Math.tan(pitch * DEG);
  const height = (_, z) => 2000 + z * grade;
  const line = [
    [0, 0],
    [0, -500],
  ];
  const course = new Course(
    [{ id: 0, line }],
    { height, contactHeight: height, grade: (x, z, yaw) => -grade * Math.cos(yaw) },
    { id: 0, gates: [], splits: [] }
  );
  course.forks = [];
  return course;
}
const slope = ramp(12);
function onSlope(speed, snow, course = slope) {
  const s = new DayRun(course, 'libre', undefined, snow);
  s.place(30, speed);
  return s;
}
const energy = (s) => 9.81 * s.y + 0.5 * s.speed ** 2;
// Al remontar, incluso la última fracción de paso tiene que disipar energía.
const uphill = onSlope(8, 'pista', ramp(-12));
while (uphill.speed && uphill.clock < 2) {
  const before = energy(uphill);
  uphill.step({ brake: true });
  assert.ok(energy(uphill) <= before + 1e-6);
}
assert.equal(uphill.speed, 0);

const braking = {};
for (const snow of Object.keys(SNOWS)) {
  const s = onSlope(16, snow);
  s.advance(0.8, { steer: 1 });
  assert.ok(s.edge > 0.8 && s.left.weight > 0.75 && s.fore < 0.5);
  let lightest = 1,
    heaviest = 1,
    tip = 0,
    flat,
    support;
  for (let i = 1; i <= 120; i++) {
    const before = energy(s),
      edge = s.edge;
    s.step({ steer: -1 });
    assert.ok(energy(s) <= before + 1e-6);
    assert.ok(Math.abs(s.edge - edge) <= 6 * STEP);
    assert.ok(Math.abs(s.left.weight + s.right.weight - 1) < 1e-10);
    if (s.edge < 0) flat ??= i * STEP;
    if (s.right.weight > 0.5) support ??= i * STEP;
    lightest = Math.min(lightest, s.load);
    heaviest = Math.max(heaviest, s.load);
    tip = Math.max(tip, s.fore);
  }
  assert.ok(flat > 0.16 && flat < support && support < 0.33);
  assert.ok(lightest < 0.8 && heaviest > 1.05 && tip > 0.6);
  assert.ok(s.right.weight > 0.75 && s.fore < 0.5 && !s.airborne);
  s.recover();
  assert.equal(s.edging.active, 0);

  // Lateral decidido y freno cierran la cuña. El movimiento de los dos
  // esquís es simétrico a izquierda y derecha y frena en menos recorrido.
  const wedge = onSlope(18, snow);
  const left = onSlope(18, snow);
  const right = onSlope(18, snow);
  const rightKeys = keyboard(right, 60);
  rightKeys(0.8, 'KeyD', 'KeyS');
  left.advance(0.8, { steer: -1, brake: true });
  wedge.advance(0.8, { brake: true });
  assert.ok(Math.abs(left.x + right.x) < 1e-7 && Math.abs(left.speed - right.speed) < 1e-7);
  assert.ok(right.wedge < DEG && right.skiAngle > 55 * DEG && right.skid > 0.9);
  assert.ok(wedge.wedge > 8 * DEG && Math.abs(wedge.skiAngle) < 1e-7);
  rightKeys(3.2, 'KeyD', 'KeyS');
  wedge.advance(3.2, { brake: true });
  assert.ok(!wedge.speed && !right.speed && right.meters < wedge.meters && !right.turns.total);
  braking[snow] = right.meters;
}
assert.ok(braking.dura > braking.pista);
const slow = onSlope(4);
slow.advance(0.25, { brake: true });
assert.ok(slow.wedge > 8 * DEG && !slow.turns.total);

// Salida desde reposo. En Mirador se puede encadenar media docena de giros
// soltando entre apoyos. El segundo esquiador lleva el contador desactivado.
function six(snow, first, hz) {
  const s = new DayRun(mirador, 'guia', undefined, snow);
  const reference = new DayRun(mirador, 'guia', undefined, snow);
  reference.turns.step = () => {};
  const play = keyboard(s, hz);
  play(3);
  reference.advance(3);
  for (let i = 1; i <= 6; i++) {
    const side = i % 2 ? first : -first;
    play(0.5, side < 0 ? 'ArrowLeft' : 'ArrowRight');
    reference.advance(0.5, { steer: side, digital: true });
    assert.deepEqual(score(s), [i, i, i, -side], [snow, first, hz, i].join(' · '));
    play(0.5);
    reference.advance(0.5);
    assert.deepEqual(snapshot(s), snapshot(reference));
    assert.equal(s.ticks, reference.ticks);
    assert.ok(s.p.error < 6);
  }
  s.advance(60);
  reference.advance(60);
  assert.ok(s.completed && !s.recovered);
  assert.deepEqual(s.result(), reference.result());
  assert.deepEqual(score(s), [0, 6, 6, 0]);
  const entry = s.entry();
  s.step({ steer: first });
  assert.deepEqual(s.entry(), entry);
  s.reset();
  assert.deepEqual(score(s), [0, 0, 0, 0]);
  assert.equal(s.meters, 0);
  return entry;
}
const first = six('pista', -1, 120);
for (const hz of [20, 60, 144]) assert.deepEqual(six('pista', -1, hz), first);
for (const snow of Object.keys(SNOWS)) {
  six(snow, 1, 60);
  if (snow !== 'pista') six(snow, -1, 60);
  // Arrastrar de un lado al otro sin pausa. La dirección pasa por el
  // centro y las colas deben recuperar apoyo en cada nuevo arco.
  const wave = new DayRun(mirador, 'guia', undefined, snow);
  wave.advance(3);
  const period = 0.8 / STEP;
  for (let i = 0; i < 6 * period; i++) wave.step({ steer: Math.sin((i * Math.PI) / period) });
  assert.deepEqual(score(wave), [6, 6, 6, 1]);
}

// Sin ayudas también se llega al primer objetivo con el giro fino de Mayús.
const manual = new DayRun(mirador, 'libre');
const play = keyboard(manual, 60);
play(3);
play(1, 'ShiftLeft', 'KeyD');
play(1, 'ShiftLeft', 'KeyA');
play(1, 'ShiftLeft', 'KeyD');
assert.deepEqual(score(manual), [3, 3, 3, -1]);
assert.ok(manual.p.error < 6 && !manual.recovered);

// Arrastre de puntero en Fontanals. El plazo para enlazar solo corre
// mientras avanza la simulación. Tras varios segundos sin girar empieza otra serie.
const fontanals = course('fontanals');
const touch = new DayRun(fontanals);
touch.advance(3);
const input = controls();
const event = { pointerId: 1, button: 0, timeStamp: 1 };
input.begin({ setPointerCapture() {} }, event, { x: 0, y: 0 });
function drag(side) {
  input.move(event, { x: 70 * side, y: 0 });
  input.advance(touch, 0.65, 651);
  assert.ok(Math.abs(input.current().steer) < 1);
  input.move(event, { x: 0, y: 0 });
  input.advance(touch, 0.35, 351);
}
for (const side of [-1, 1, -1, 1]) drag(side);
assert.deepEqual(score(touch), [4, 4, 4, -1]);
touch.advance(4.1);
assert.deepEqual(score(touch), [0, 4, 4, 0]);
drag(1);
drag(-1);
assert.deepEqual(score(touch), [2, 4, 6, 1]);
touch.advance(180);
assert.ok(touch.completed && !touch.recovered);

// El guía gira de verdad. Incluso reservar el otro ramal sin tocar la
// dirección debe dejar el contador a cero durante toda la bajada.
const auto = new DayRun(fontanals);
while (!auto.approaching && auto.clock < 30) auto.step();
assert.ok(auto.choose(auto.fork.choices.findIndex((c) => c.route.key === 'robellons')));
let angle = 0;
while (!auto.completed && auto.clock < 180) {
  auto.step();
  angle += Math.abs(auto.turn) * STEP;
}
assert.ok(auto.completed && angle > 2 * Math.PI && !auto.recovered);
assert.equal(auto.entry().key, 'robellons');
assert.deepEqual(score(auto), [0, 0, 0, 0]);

function started() {
  const s = new DayRun(mirador);
  s.advance(3);
  return s;
}
const taps = started();
for (let i = 0; i < 30; i++) taps.advance(0.15, { steer: i % 2 ? 1 : -1 });
taps.advance(2, { steer: 0.12 });
assert.equal(taps.turns.total, 0);
const released = started();
const initialYaw = released.yaw;
released.advance(0.15, { steer: 1 });
released.advance(1.75);
assert.ok(wrap(released.yaw - initialYaw) > 15 * DEG);
assert.equal(released.turns.total, 0, 'El guía no termina un viraje a medias');
// En la misma curva de Mirador el guía gira más de 15° por sí solo.
// Una orden débil en ese sentido no se lleva el mérito del arco entero.
for (const steer of [0, 0.28, 0.8]) {
  const s = new DayRun(mirador);
  s.advance(10);
  const yaw = s.yaw;
  s.advance(0.6, { steer });
  assert.ok(wrap(s.yaw - yaw) > 15 * DEG);
  assert.equal(s.turns.total, steer === 0.8 ? 1 : 0);
}
const slight = started();
const before = slight.yaw;
slight.advance(0.75, { steer: -0.41 });
assert.ok(Math.abs(wrap(slight.yaw - before)) < 10 * DEG);
assert.equal(slight.turns.total, 0);
const held = started();
held.advance(8, { steer: 1 });
assert.deepEqual(score(held), [0, 1, 1, 0]);

// La dirección cambia sin que se haya hecho un viraje controlado.
const stop = started();
stop.advance(0.7, { steer: -1, brake: true });
assert.ok(stop.skid > 0.7 && stop.turns.total === 0);
const walk = new DayRun(fontanals, 'libre');
walk.place(0, 0);
const startYaw = walk.yaw;
walk.advance(0.5, { steer: 1 });
assert.ok(Math.abs(wrap(walk.yaw - startYaw)) > 20 * DEG && walk.meters < 0.1);
assert.equal(walk.turns.total, 0);
const out = new DayRun(mirador, 'libre');
while (out.p.error < 18 && out.clock < 10) out.step();
out.advance(0.55, { steer: 1 });
assert.ok(out.p.error > 16 && !out.recovered && !out.turns.total);
const air = started();
air.advance(0.55, { jump: true });
air.step({ steer: 1 });
let rotation = 0;
while (air.airborne && air.clock < 6) {
  air.step({ steer: 1 });
  rotation = Math.max(rotation, air.airTurn);
}
assert.ok(air.jumps === 1 && rotation > 0.5 && air.turns.total === 0);

const labert = course('labert');
// A 61 km/h en el mismo tramo, aliviar la flecha con Mayús permite que
// las colas recuperen el surco. Medir salida y rumbo con los mandos de juego.
for (const mode of ['libre', 'guia']) {
  for (const snow of Object.keys(SNOWS)) {
    const firm = new DayRun(labert, mode, undefined, snow);
    const fine = new DayRun(labert, mode, undefined, snow);
    for (const r of [firm, fine]) r.place(410, 17);
    const start = fine.yaw;
    keyboard(firm, 60)(1.2, 'KeyD');
    const ease = keyboard(fine, 60);
    ease(0.4, 'KeyD');
    ease(0.8, 'KeyD', 'ShiftLeft');
    assert.ok(fine.speed > firm.speed + 0.9 && fine.p.error < 6);
    assert.ok(fine.skid < 0.12 && firm.skid > 0.6);
    assert.ok(wrap(fine.yaw - start) > 18 * DEG && fine.turns.total === 1);
    if (mode === 'libre') assert.ok(Math.abs(wrap(fine.yaw - firm.yaw)) < 5 * DEG);
  }
}

// Al entrar aún más rápido, la flecha a fondo no basta para puntuar.
const skid = new DayRun(labert, 'libre');
skid.place(410, 25);
const heading = skid.yaw;
skid.advance(1, { steer: 1 });
assert.ok(wrap(skid.yaw - heading) > 15 * DEG && skid.skid > 0.9 && !skid.brake && !skid.jumps);
assert.equal(skid.turns.total, 0);
// A 10 m del eje, la nieve pisada se estrecha solo por la derecha.
for (const side of [-1, 1]) {
  const s = new DayRun(labert, 'libre');
  s.place(1051, 10);
  const { x, z } = labert.at(s.d, side * 10);
  Object.assign(s, { x, z, y: s.snow.contactHeight(x, z), p: labert.locate(x, z, s.d) });
  const yaw = s.yaw;
  s.advance(0.6, { steer: -side });
  assert.ok(Math.abs(wrap(s.yaw - yaw)) > 20 * DEG && s.p.error > 8);
  assert.equal(s.turns.total, side < 0 ? 1 : 0);
}

// Un apoyo repetido o un toque fallido permiten rectificar. Tanto F como
// una colisión rompen la serie y cancelan el giro en curso en ese mismo paso.
const retry = started();
retry.advance(0.6, { steer: 1 });
retry.advance(0.3);
retry.advance(0.6, { steer: 1 });
retry.advance(0.15, { steer: -1 });
assert.deepEqual(score(retry), [1, 1, 1, -1]);
retry.advance(0.25);
retry.advance(0.65, { steer: -1 });
assert.deepEqual(score(retry), [2, 2, 2, 1]);
retry.advance(0.2, { steer: 1 });
const meters = retry.meters;
retry.recover();
assert.deepEqual(score(retry), [0, 2, 2, 0]);
assert.equal(retry.meters, meters);
retry.advance(0.15, { steer: 1 });
assert.equal(retry.turns.total, 2);
retry.advance(0.45, { steer: 1 });
assert.deepEqual(score(retry), [1, 2, 3, -1]);
// Otra ayuda en la misma bajada: la serie empieza de nuevo y el total sigue.
retry.turns.restart();
assert.deepEqual(score(retry), [0, 0, 3, 0]);
retry.turns.best = 2;
retry.collision = () => 'person';
retry.step({ steer: -1 });
assert.deepEqual(score(retry), [0, 2, 3, 0]);
assert.equal(retry.recovered, 2);
assert.equal(retry.penalty, 0);

// Dos bajadas reales seguidas. El récord no se suma y las sillas se
// conservan solo por clave. Un registro v1 antiguo puede mezclarse con otro nuevo.
const log = new DayLog(network);
assert.ok(log.add({ key: 'lift-19138503', turns: 42 }));
assert.ok(log.add(first) && log.add(touch.entry()));
assert.deepEqual([log.turns, log.bestTurns, log.descents, log.lifts], [12, 6, 2, 1]);
const data = JSON.parse(JSON.stringify(log.data()));
assert.deepEqual(data.entries[0], { key: 'lift-19138503' });
const restored = DayLog.load(network, data);
assert.deepEqual(restored.data(), data);
assert.deepEqual([restored.turns, restored.bestTurns], [12, 6]);
const old = data.entries[1];
delete old.turns;
delete old.bestTurns;
const mixed = DayLog.load(network, data);
assert.deepEqual(
  [mixed.turns, mixed.bestTurns, mixed.entries[1].turns, mixed.entries[1].bestTurns],
  [6, 4, 0, 0]
);
for (const [turns, bestTurns] of [
  [-1, 0],
  [1, -1],
  [1.2, 1],
  [2, 1.5],
  [1, 2],
  [3, 0],
  ['3', 1],
  [null, 0],
  [1e9, 1],
]) {
  Object.assign(old, { turns, bestTurns });
  assert.equal(DayLog.load(network, data), null);
}
console.log(
  'Virajes · tres nieves · 20–144 Hz · apoyos, frenada, teclado, puntero, cruce, recuperación y guardado'
);
