import assert from 'node:assert/strict';
import { controls } from '../fuentes/control.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { RideInput } from '../fuentes/mando.js';
import { Course } from '../fuentes/pista.js';

// DOM mínimo para ejecutar los manejadores reales. Mientras hay captura,
// el destino del evento puede diferir del botón que queda bajo el dedo.
const captures = new Map();
function element(key, parentElement) {
  const handlers = new Map();
  const classes = new Set();
  return {
    parentElement,
    tagName: key ? 'BUTTON' : 'DIV',
    dataset: { key },
    style: {},
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    closest() {
      return key ? this : null;
    },
    focus() {},
    setPointerCapture(id) {
      captures.set(id, this);
    },
    addEventListener(type, fn) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(fn);
    },
    emit(type, data) {
      const event = { type, timeStamp: 1, target: this, preventDefault() {}, ...data };
      for (const fn of handlers.get(type) ?? []) fn(event);
    },
  };
}
const stage = element();
const canvas = element();
const arrows = element();
const left = element('ArrowLeft', arrows);
const right = element('ArrowRight', arrows);
const brake = element('ArrowDown', element());
const jump = element('Space', brake.parentElement);
let hit,
  reads = 0,
  shown = 0,
  taps = 0;
stage.classList.add('ready');
stage.getBoundingClientRect = () => {
  reads++;
  return { left: 20, top: 40 };
};
const actions = [];
const app = {
  stage,
  view: 'race',
  w: 390,
  keys: new Set(),
  pressed: new Map(),
  data: {},
  dialog: {},
  joy: {},
  render: {},
  day: {},
  photo: {},
  watch: {},
  mountain: { key: () => false },
  journey: { director: {}, ui: { show: () => shown++ } },
  action: (name) => actions.push(name),
  read: (p) => {
    assert.deepEqual(p, { x: 80, y: 120 });
    taps++;
  },
};
const input = (app.input = new RideInput(app));
const key = (type, code) => window.emit(type, { target: stage, code });
function pointer(type, id, over, timeStamp = 1, clientX = 100) {
  hit = over;
  const target = captures.get(id) ?? over;
  const event = {
    pointerId: id,
    pointerType: 'touch',
    button: 0,
    clientX,
    clientY: 160,
    target,
    timeStamp,
  };
  if (target === canvas) canvas.emit(type, event);
  stage.emit(type, event);
  if (type !== 'pointerdown' && type !== 'pointermove') captures.delete(id);
}
function current() {
  input.advance({ advance() {} }, 0.01, 11);
  return input.current();
}
function released() {
  assert.equal(app.keys.size + app.pressed.size + input.keyboard.size, 0);
  assert.ok(!input.drag && !input.events.length);
  const state = input.current();
  assert.ok(!state.steer && !state.brake && !state.tuck && !state.jump);
  for (const button of [left, right, brake, jump]) assert.ok(!button.classList.contains('down'));
}

globalThis.window = element();
globalThis.document = Object.assign(element(), {
  querySelector: (name) => (name === '#vista' ? canvas : element()),
  elementFromPoint: () => hit,
});
try {
  controls(app);
  const sweeps = ['suave', 'normal', 'rapida'].map((response) => {
    app.response = response;
    pointer('pointerdown', 1, canvas);
    const values = [];
    for (const x of [100, 102, 131, 162, 193, 69, 38, 7]) {
      pointer('pointermove', 1, canvas, 2, x);
      values.push(current().steer);
    }
    pointer('pointerup', 1, canvas);
    current();
    released();
    const [a, b, c, d, e, f, g, h] = values;
    assert.deepEqual([a, b, d, e, f, g, h], [0, 0, 1, 1, -c, -1, -1]);
    return c;
  });
  assert.ok(sweeps[0] < sweeps[1] && sweeps[1] < sweeps[2]);
  app.response = 'normal';
  for (const keyboardFirst of [true, false]) {
    if (keyboardFirst) key('keydown', 'ArrowRight');
    pointer('pointerdown', 1, right);
    if (!keyboardFirst) key('keydown', 'ArrowRight');
    assert.equal(current().steer, 1);
    if (keyboardFirst) key('keyup', 'ArrowRight');
    else pointer('pointerup', 1, right);
    assert.equal(current().steer, 1);
    if (keyboardFirst) pointer('pointerup', 1, right);
    else key('keyup', 'ArrowRight');
    assert.equal(current().steer, 0);
    released();
  }

  // El cambio directo cuenta una sola vez, con la hora del movimiento.
  pointer('pointerdown', 1, left);
  pointer('pointermove', 1, null);
  pointer('pointermove', 1, right, 2);
  assert.ok(!left.classList.contains('down') && right.classList.contains('down'));
  pointer('pointermove', 1, brake, 2);
  pointer('pointerup', 1, right, 3);
  pointer('lostpointercapture', 1, left, 3);
  assert.deepEqual(
    input.events.map(({ time, state }) => [time, state.steer]),
    [
      [1, -1],
      [2, 1],
      [3, 0],
    ]
  );
  assert.equal(current().brake, 0);
  released();

  key('keydown', 'ShiftLeft');
  key('keydown', 'ArrowLeft');
  pointer('pointerdown', 1, left);
  pointer('pointermove', 1, right);
  assert.equal(current().steer, 0);
  key('keyup', 'ArrowLeft');
  const fine = current().steer;
  assert.ok(fine > 0 && fine < 1);
  pointer('pointermove', 1, left);
  assert.equal(current().steer, -fine);
  pointer('pointercancel', 1, left);
  key('keyup', 'ShiftLeft');
  assert.equal(current().steer, 0);
  released();

  // Soltar dispara el salto. Si el navegador cancela el último dedo,
  // la carga desaparece sin despegar, incluso después de una pausa.
  const height = () => 2000;
  const line = [
    [0, 0],
    [0, -500],
  ];
  const flat = new Course(
    [{ id: 0, line }],
    { height, contactHeight: height, grade: () => 0 },
    { id: 0, gates: [], splits: [] }
  );
  for (const end of [
    'pointerup',
    'pointercancel',
    'lostpointercapture',
    'reset',
    'blur',
    'teclado',
    'mando',
  ]) {
    const run = (app.run = new SkiRun(flat, 'libre'));
    run.place(30, 18);
    pointer('pointerdown', 1, jump);
    input.advance(run, 0.35, 351);
    assert.ok(run.charge > 0);
    if (end === 'reset') input.reset();
    if (end === 'blur') window.emit('blur');
    if (end === 'teclado') key('keydown', 'Space');
    if (end === 'mando') input.pad = { ...input.pad, jump: true };
    pointer(end === 'pointerup' || end === 'lostpointercapture' ? end : 'pointercancel', 1, jump);
    input.advance(run, STEP, 351 + 1000 * STEP);
    assert.equal(run.airborne, end === 'pointerup', end);
    if (end === 'teclado' || end === 'mando') {
      assert.ok(run.wasHeld && run.charge > 0);
      if (end === 'teclado') key('keyup', 'Space');
      else input.pad.jump = false;
      input.advance(run, STEP, 351 + 2000 * STEP);
      assert.ok(run.airborne, end);
    }
    assert.equal(run.charge, 0, end);
    input.reset();
    released();
  }
  assert.deepEqual(actions.splice(0), ['pause']);

  pointer('pointerdown', 1, left);
  pointer('pointerdown', 2, left);
  pointer('pointerdown', 3, brake);
  pointer('pointermove', 1, right);
  assert.equal(current().steer, 0);
  assert.ok(left.classList.contains('down') && right.classList.contains('down'));
  pointer('pointercancel', 2, left);
  assert.equal(current().steer, 1);
  assert.equal(current().brake, 1);
  pointer('lostpointercapture', 1, left);
  pointer('pointerup', 3, brake);
  assert.equal(current().steer, 0);
  released();

  for (const stop of [() => input.reset(), () => window.emit('blur')]) {
    key('keydown', 'ArrowLeft');
    pointer('pointerdown', 1, left);
    pointer('pointerdown', 2, brake);
    pointer('pointerdown', 3, canvas);
    assert.equal(current().steer, -1);
    stop();
    pointer('pointermove', 1, right);
    pointer('pointercancel', 1, left);
    pointer('pointerup', 2, brake);
    pointer('pointerup', 3, canvas);
    released();
  }
  assert.deepEqual(actions, ['pause']);

  // Mover el ratón sin arrastrar conserva la interfaz de Travesía y la
  // lectura del terreno en Explorar. Solo esta última requiere coordenadas.
  reads = 0;
  const hover = () => canvas.emit('pointermove', { pointerId: 7, clientX: 100, clientY: 160 });
  for (const view of ['home', 'race', 'day']) {
    app.view = view;
    hover();
  }
  app.view = 'cine';
  app.journey.active = true;
  hover();
  assert.equal(shown, 1);
  app.journey.active = false;
  app.view = 'explore';
  app.watch.active = true;
  hover();
  app.watch.active = false;
  app.day.ride = {};
  hover();
  app.day.ride = null;
  assert.equal(reads, 0);
  hover();
  assert.equal(taps, 1);
  assert.equal(reads, 1);
  app.view = 'race';
  pointer('pointerdown', 1, canvas);
  const downReads = reads;
  hover();
  assert.equal(reads, downReads);
  pointer('pointermove', 1, canvas, 2, 135);
  assert.ok(current().steer > 0);
  pointer('pointercancel', 1, canvas);
  assert.equal(current().steer, 0);
  released();

  // El teléfono y el mando no producen un doble aviso. Los pulsos están
  // desactivados de partida y sólo se emiten con la página visible.
  const pulses = [];
  navigator.vibrate = (ms) => pulses.push(ms);
  app.touch = true;
  input.buzz(0.7, true);
  app.haptic = true;
  input.buzz(0.7, false);
  document.hidden = true;
  input.pulse(25);
  document.hidden = false;
  input.active = true;
  input.pulse(20);
  input.active = false;
  input.buzz(0.7, true);
  input.pulse(10);
  assert.deepEqual(pulses, [28]);
  input.nextPulse = 0;
  navigator.vibrate = () => {
    throw Error('Vista sin vibración');
  };
  input.pulse(10);
  assert.equal(input.nextPulse, Infinity);
} finally {
  delete navigator.vibrate;
  delete globalThis.window;
  delete globalThis.document;
}
console.log(
  'Mandos · teclado y dedos simultáneos, deslizamiento, cancelación, foco y lectura del escenario.'
);
