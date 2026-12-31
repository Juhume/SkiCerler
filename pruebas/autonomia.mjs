import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEG } from '../fuentes/dem.js';
import { SkiRun, STEP, kmh } from '../fuentes/esqui.js';
import { DayRun } from '../fuentes/forfait.js';
import { RideInput } from '../fuentes/mando.js';
import { Course } from '../fuentes/pista.js';
import { TrailNetwork } from '../fuentes/red.js';

// Misma pala de 16° sin peralte. Solo cambia el eje de referencia al llegar
// a 120 m. La puerta descentrada permite distinguir la carrera del paseo.
function slope(side) {
  const grade = Math.tan(16 * DEG);
  const height = (_, z) => 2200 + grade * z;
  const line = [
    [0, 0],
    [0, -120],
    [side * 360, -480],
  ];
  const course = new Course(
    [{ id: 0, line }],
    { height, contactHeight: height, grade: (x, z, yaw) => -grade * Math.cos(yaw) },
    { id: 0, splits: [], gates: [[110, 8, 4]] }
  );
  course.forks = [];
  return course;
}

const straight = slope(0);
const sessions = [
  ['Contrarreloj', (course, mode) => new SkiRun(course, mode)],
  ['Esquí libre', (course, mode) => new SkiRun(course, mode, undefined, 'pista', true)],
  ['Jornada', (course, mode) => new DayRun(course, mode)],
];
for (const [name, start] of sessions) {
  const manual = start(straight, 'libre');
  const guided = start(straight, 'guia');
  for (const run of [manual, guided]) {
    run.advance(14, { tuck: 1 });
    assert.equal(run.recovered, 0, name);
    assert.equal(run.next, Number(name === 'Contrarreloj'), name);
    assert.equal(run.penalty > 0, name === 'Contrarreloj', name);
  }
  assert.ok(kmh(manual.speed) > 82 && manual.speed > guided.speed, name);
  assert.equal(manual.brake, 0, name);
  assert.ok(guided.brake > 0 && guided.tuck < manual.tuck, name);
  const speed = manual.speed;
  manual.advance(0.5, { brake: 1 });
  assert.ok(manual.brake > 0 && manual.speed < speed, name);

  for (const side of [-1, 1]) {
    const bend = slope(side);
    const free = start(bend, 'libre');
    const guide = start(bend, 'guia');
    for (const run of [free, guide]) {
      run.place(90, 17);
      run.advance(1, { tuck: 1 });
    }
    assert.ok(guide.brake > 0 && side * guide.steer > 0, name);
    for (const run of [free, guide]) {
      run.advance(1.5, { tuck: 1 });
      assert.equal(run.recovered, 0, name);
    }
    assert.equal(free.brake, 0, name);
    assert.equal(free.steer, 0, name);
    assert.ok(Math.abs(free.yaw) < 1e-8 && Math.abs(free.x) < 1e-8, name);
    assert.ok(side * guide.yaw > 15 * DEG && guide.p.error < free.p.error, name);
    assert.ok(free.p.error > 5 && free.speed > guide.speed, name);
  }
}

// En la pala final real de Cogulla y en la aproximación a la llegada de
// Jornada, la velocidad de entrada está por debajo de 82 km/h.
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const network = new TrailNetwork({
  paths: get('referencias').paths,
  resort: get('estacion'),
  profiles: get('perfiles'),
});
const cogulla = network.prepare('cogulla', get('nieve_jornada')).get('cogulla');
const manual = new DayRun(cogulla, 'libre');
const guide = new DayRun(cogulla, 'guia');
for (const run of [manual, guide]) {
  run.place(1000, 15);
  run.advance(5, { tuck: 1 });
  assert.ok(!run.recovered && run.p.error < 5 && !run.airborne);
}
assert.ok(kmh(manual.speed) > 82 && manual.speed > guide.speed);
assert.ok(!manual.brake && guide.brake > 0);
console.log(
  'Cogulla · km/h a los 5 s · sin ayudas',
  kmh(manual.speed).toFixed(1),
  '· con guía',
  kmh(guide.speed).toFixed(1)
);
for (const run of [manual, guide]) {
  run.reset();
  run.place(cogulla.length - 20, 14);
  run.advance(0.5);
}
assert.ok(!manual.brake && guide.brake > 0 && manual.speed > guide.speed);

const controls = (action) =>
  new RideInput({ keys: new Set(), pressed: new Map(), view: 'race', dialog: {}, w: 390, action });
const pad = (axis) => ({ mapping: 'standard', connected: true, axes: [axis], buttons: [] });
const devices = [];
const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
try {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { getGamepads: () => devices },
  });
  // Desde 9 m a un lado del eje, pedir más giro hacia ese lado. La guía
  // debe respetar el gesto y empezar a recentrar solo al soltarlo. En la
  // contrarreloj, si el gesto va hacia la puerta, corrige lo justo para pasarla.
  for (const side of [-1, 1]) {
    for (const kind of ['toque', 'Mayús', 'arrastre', 'mando']) {
      for (const [mode, free] of [
        ['libre', false],
        ['guia', false],
        ['guia', true],
      ]) {
        const run = new SkiRun(straight, mode, undefined, 'pista', free);
        run.place(30, 20);
        run.x = side * 9;
        run.p = straight.locate(run.x, run.z, run.d);
        const input = controls();
        const event = { pointerId: 1, button: 0, timeStamp: 1 };
        if (kind === 'mando') {
          devices[0] = pad(side * 0.55);
          input.poll();
        } else if (kind === 'arrastre') {
          input.begin({ setPointerCapture() {} }, event, { x: 180, y: 350 });
          input.move(event, { x: 180 + side * 35, y: 350 });
        } else {
          input.app.keys.add(side < 0 ? 'ArrowLeft' : 'ArrowRight');
          if (kind === 'Mayús') input.app.keys.add('ShiftLeft');
          input.capture(event);
        }
        const drive = (dt) => input.advance(run, dt, 1 + 1000 * (run.clock + dt));
        const label = [kind, mode, side, free].join(' · ');
        const toGate = mode === 'guia' && !free && side > 0;
        drive(kind === 'toque' ? 11 * STEP : 0.35);
        assert.ok(side * run.steer > 0 && side * run.edge > 0 && side * run.yaw > 0, label);
        if (kind === 'mando') {
          devices[0].axes[0] = 0;
          input.poll();
        } else if (kind === 'arrastre') input.end(event);
        else {
          input.app.keys.clear();
          input.capture(event);
        }
        drive(STEP);
        assert.ok(side * run.edge > 0 && side * run.turn > 0, label);
        drive(2);
        assert.equal(run.recovered, 0, label);
        if (toGate) {
          drive(3);
          assert.ok(run.outcomes[0]?.ok, label);
        } else if (mode === 'guia') assert.ok(side * run.yaw < 0 && run.p.error < 9, label);
        else assert.ok(side * run.yaw > 0 && run.p.error > 9, label);
      }
    }
  }

  // Un mando ocioso o con deriva dentro de la zona muerta no debe tapar
  // al que juega. Desenchufar el elegido no transfiere el giro en marcha.
  const actions = [];
  const input = controls((action) => {
    actions.push(action);
    input.app.dialog.opened = action === 'pause' ? 'pause' : null;
    if (action === 'pause') input.reset();
  });
  devices[0] = pad(0.04);
  devices[1] = null;
  devices[2] = pad(-0.65);
  input.poll();
  assert.ok(input.current().steer < 0);
  devices[0].axes[0] = 1;
  devices[0].buttons[9] = { pressed: true };
  devices[2].axes[0] = 0;
  input.poll();
  assert.equal(input.current().steer, 0);
  devices[2].connected = false;
  input.poll();
  assert.deepEqual(actions, ['pause']);
  assert.equal(input.current().steer, 0);
  assert.equal(input.active, false);
  input.poll();
  assert.deepEqual(actions, ['pause']);
  devices[0].buttons[9].pressed = false;
  input.poll();
  devices[0].buttons[9].pressed = true;
  input.poll();
  assert.deepEqual(actions, ['pause', 'resume']);
  assert.equal(input.current().steer, 1);
  devices[0] = null;
  input.poll();
  input.poll();
  assert.deepEqual(actions, ['pause', 'resume', 'pause']);

  // También se puede tomar el control sin mover la palanca. Mantener
  // pulsados cámara o cruce no debe repetir la acción en cada sondeo.
  for (const button of [0, 2, 4, 5, 6, 7]) {
    const calls = [];
    const ride = controls((action) => calls.push(action));
    ride.app.day = { active: true, turn: (side) => calls.push(side) };
    devices[0] = pad(0);
    devices[2] = pad(0);
    devices[2].buttons[button] = { pressed: true, value: 0.6 };
    ride.poll();
    ride.poll();
    const state = ride.current();
    assert.ok(ride.active);
    assert.equal(state.jump, button === 0);
    assert.equal(state.brake > 0, button === 6);
    assert.equal(state.tuck > 0, button === 7);
    assert.deepEqual(calls, button === 2 ? ['camera'] : [4, 5].includes(button) ? [button - 4] : []);
  }

  // En Ampriu se puede elegir telesilla sin soltar el mando. El botón
  // que embarca en la segunda silla también cambia el ritmo una vez arriba
  // del asiento. Mantenerlo pulsado no debe adelantar el viaje por sorpresa.
  const chairs = [];
  const ride = controls((action) => chairs.push(action));
  ride.app.day = { active: false, ride: null, paused: false };
  ride.app.mountain = { active: true, boardOption: (choice) => chairs.push(choice) };
  devices.length = 1;
  devices[0] = pad(0);
  const press = (key, held) => {
    devices[0].buttons[key] = { pressed: held };
    ride.poll();
    ride.poll();
  };
  press(4, true);
  press(4, false);
  press(5, true);
  assert.deepEqual(chairs, [0, 1]);
  ride.app.view = 'day';
  ride.app.day.ride = {};
  ride.reset();
  press(5, true);
  press(5, false);
  assert.deepEqual(chairs, [0, 1]);
  for (const key of [5, 2, 9, 3, 1]) {
    press(key, true);
    press(key, false);
  }
  assert.deepEqual(chairs, [0, 1, 'chairSpeed', 'chairCamera', 'chairPause', 'chairEnd', 'chairBack']);
  devices[0].connected = false;
  ride.poll();
  ride.poll();
  assert.deepEqual(chairs.slice(6), ['chairBack', 'chairPause']);
} finally {
  if (previous) Object.defineProperty(globalThis, 'navigator', previous);
  else delete globalThis.navigator;
}
console.log('Autonomía · recta, curvas, llegada, cantos, teclado, arrastre y selección de mando.');
