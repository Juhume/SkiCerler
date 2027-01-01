// La clasificación vuelve a simular cada bajada para medir su tiempo. Aquí se
// graban bajadas completas y se comprueba que la repetición dé lo mismo que el
// juego, aunque se grabaran en otro navegador, y que una prueba alterada no
// sirva. `node pruebas/validar_carrera.mjs labert marmotas` sólo baja esas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TrailSigns } from '../fuentes/balizas.js';
import { Forest } from '../fuentes/bosque.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Survey, clamp, wrap } from '../fuentes/dem.js';
import { SNOWS, STEP, snapshot } from '../fuentes/dinamica.js';
import { PENALTY, SkiRun } from '../fuentes/esqui.js';
import { RideInput } from '../fuentes/mando.js';
import { Walkways } from '../fuentes/paseo.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { Lodges } from '../fuentes/refugios.js';
import { MAX_PROOF_BYTES, recordRace, replayRace } from '../fuentes/registro_carrera.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { startRace, verifyRace } from '../herramientas/clasificacion/verificar.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  snow = get('circuitos'),
  resort = get('estacion');
// Como en el juego: la estación entera, con su relieve y su bosque.
const space = new Walkways({
  dem: new Survey(get('ligero')),
  data: resort,
  forest: new Forest(get('copas')),
  trails: new TrailSigns({ paths, resort }),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});
const open = (def) => new Course(paths, new PreparedSnow({ ...snow[def.id] }), def);
function start(course) {
  const run = new SkiRun(course, 'libre');
  run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
  return run;
}

// Pasos simulados, para vigilar lo que cuesta una verificación.
let steps = 0;
const { step } = SkiRun.prototype;
SkiRun.prototype.step = function (input) {
  steps++;
  assert.ok(this.ticks < 360 / STEP, 'La bajada no acaba en ' + this.course.def.slug);
  return step.call(this, input);
};

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// Otro navegador, diez mil veces peor que los de verdad: una de cada ocho
// funciones de Math se equivoca un poco, siempre igual para los mismos datos.
const native = Object.fromEntries(
  ['sin', 'cos', 'atan', 'atan2', 'exp', 'tanh', 'hypot', 'acos', 'asin'].map((name) => [name, Math[name]])
);
const number = new Float64Array(1),
  word = new Uint32Array(number.buffer);
function foreign(salt) {
  for (const [name, fn] of Object.entries(native))
    Math[name] = (...args) => {
      const value = fn(...args);
      number[0] = args[0] + (args[1] ?? 0);
      const dice = Math.imul(word[0] ^ salt, 0x9e3779b1) >>> 28;
      if (dice > 1) return value;
      const near = value * (1 + (dice ? 1e4 : -1e4) * Number.EPSILON);
      return Math.abs(value) > 1 ? near : clamp(near, -1, 1);
    };
}

// Giro para acercarse a una distancia del eje, o a la trazada si no se da.
function aim(run, offset) {
  const d = run.d + 7 + 0.87 * run.speed;
  const target = run.course.at(d, offset ?? run.course.racingLine(d));
  return wrap(Math.atan2(target.x - run.x, run.z - target.z) - run.yaw) * 3.1 - run.turn * 0.26;
}
// Baja hasta la meta. `meddle` toca la bajada después de cada paso.
function drive(run, { goal = () => {}, random = () => 1, meddle = () => {} } = {}) {
  let keys = {};
  while (!run.completed) {
    if (run.ticks % 4 === 0) {
      const brake = run.speed > 20.3;
      const jump = random() < (keys.jump ? 0.94 : 0.01);
      keys = { steer: aim(run, goal(run)), brake, tuck: !brake, jump };
    }
    run.step(keys);
    meddle(run);
  }
}
// Busca en cada puerta el palo del lado del eje. Con los golpes crece lo que
// separa a dos navegadores.
function brush(run, seed) {
  const random = rng(seed);
  const goal = ({ course, next }) => {
    const g = course.gates[next];
    return g && g.offset - Math.sign(g.offset) * (g.r + 0.3 * (random() - 0.5));
  };
  drive(run, { goal, random });
}

// Una partida con los mandos del juego: teclado, dedo y mando por turnos,
// eventos a cualquier hora entre imágenes de distinta duración, pausas con el
// salto cargado y vueltas a la pista.
let clock;
performance.now = () => clock;
function play(run, seed) {
  const random = rng(seed),
    pads = [],
    keys = new Set();
  const app = { run, keys, view: 'race', w: 390, dialog: {}, pressed: new Map(), response: 'rapida' };
  app.action = (name) => {
    assert.equal(name, 'pause');
    run.wasHeld = false;
    run.charge = 0;
  };
  const input = (app.input = new RideInput(app));
  navigator.getGamepads = () => pads;
  const hold = (key, down) => (down ? keys.add(key) : keys.delete(key));
  const button = (value) => ({ value, pressed: value > 0 });
  clock = 1000;
  let device = 0,
    release = 0;
  // Se puede pedir la vuelta a la pista durante la cuenta atrás.
  run.recover();
  while (!run.completed) {
    const before = clock;
    clock += 4 + 30 * random();
    const event = {
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      timeStamp: before + random() * (clock - before),
    };
    const turn = aim(run) + 0.3 * (random() - 0.5),
      brake = run.speed > 20.3;
    if (random() < 0.02) release = clock + 600 * random();
    const jump = clock < release;
    if (run.charge > 0.2 && random() < 0.05) {
      app.action('pause');
      input.reset();
    }
    if (random() < 0.0006) for (let n = random() < 0.5 ? 1 : 2; n; n--) run.recover();
    if (device !== Math.floor(run.d / 70) % 3) {
      // Perder el dedo descarta el salto. Perder el mando, además, pausa.
      device = Math.floor(run.d / 70) % 3;
      keys.clear();
      pads.length = 0;
      input.end({ ...event, type: 'pointercancel' });
      input.capture(event, true);
    }
    if (device < 2) hold('Space', jump);
    if (device === 0) {
      hold('ArrowLeft', turn < -0.05);
      hold('ArrowRight', turn > 0.05);
      hold('ShiftLeft', Math.abs(turn) < 0.3);
      hold('ArrowDown', brake);
      hold('ArrowUp', !brake);
      input.capture(event);
    } else if (device === 1) {
      if (!input.drag) input.begin({ setPointerCapture() {} }, event, { x: 200, y: 400 });
      input.move(event, { x: 200 + 80 * turn, y: 400 + (brake ? 70 : -70 * random()) });
    } else {
      const buttons = [button(+jump)];
      buttons[brake ? 6 : 7] = button(random());
      pads[0] = { mapping: 'standard', axes: [clamp(turn, -1, 1)], buttons };
    }
    input.poll();
    input.advance(run, (clock - before) / 1000, clock);
  }
}

// La prueba tal como llega por la red, pedida desde el propio aviso de meta.
function race(run, ride, ...args) {
  const recording = recordRace(run);
  let proof;
  run.event = (kind) => {
    if (kind === 'finish') proof = recording.finish();
  };
  ride(run, ...args);
  assert.ok(proof, 'Sin prueba en ' + run.course.def.slug);
  assert.ok(JSON.stringify(proof).length < MAX_PROOF_BYTES);
  return JSON.parse(JSON.stringify(proof));
}
// Como se guarda: en JSON no hay −0.
const plain = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b, message) => assert.deepEqual(plain(a), plain(b), message);
// Lo que debe coincidir entre navegadores, incluida la parte del cuerpo que da
// cada golpe. Las velocidades y las filas pueden diferir en el último decimal.
function brief(run) {
  const { speeds, maxSpeed, maxJump, gates, frames, ...rest } = run.result();
  const hits = run.hits.map((h) => [h.tick, h.key, h.piece, h.part, h.first, h.loose].join());
  return { ...rest, gates: gates.map(([t, , ok]) => [t, ok]), frames: frames.length, hits };
}

// 1. El servidor choca con lo mismo que el juego, a cualquier altura.
const probe = startRace('ampriu');
for (const { x, z, r = 12 } of [...[...space.blocks.values()].flat(), ...space.houses])
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      Object.assign(probe, { x: x + (i * r) / 2, z: z + (j * r) / 2, height: (i + 2) / 2 });
      if (!probe.collision() !== space.fixed(probe.x, probe.z, probe.height))
        assert.fail('El servidor no choca igual en ' + probe.x + ', ' + probe.z);
    }

// 2. Cada pista, con los mandos del juego y desde otro navegador.
const chosen = process.argv.slice(2);
const study = {};
for (const def of CIRCUITS.filter((c) => !chosen.length || chosen.includes(c.slug))) {
  const { slug, id } = def;
  const run = start(open(def));
  const proof = race(run, play, id);
  same(verifyRace(slug, proof), run.result(), slug);

  foreign(id);
  const away = start(open(def));
  const other = race(away, brush, id);
  Object.assign(Math, native);
  assert.ok(away.hits.length > 3, 'Faltan golpes en ' + slug);
  const clean = startRace(slug);
  assert.ok(replayRace(clean, other), 'Otro navegador en ' + slug);
  same(brief(clean), brief(away), 'Otro navegador en ' + slug);

  // Si varias partes del cuerpo tocan a la vez una lona, el último bit decide
  // cuál cuenta. Aquí tres de cada cuatro veces cuenta la que no era. Repetirlo
  // no deja rastro del intento fallido y cuesta sólo el paso del golpe.
  const again = startRace(slug);
  again.step = (input) => {
    number[0] = again.x;
    const wrong = Math.imul(word[0], 0x9e3779b1) >>> 30;
    SkiRun.prototype.step.call(again, input);
    const hit = again.hits.at(-1);
    if (!wrong || hit?.tick !== again.ticks) return;
    hit.h += 0.1;
    again.counterRate += 0.5;
  };
  steps = 0;
  assert.ok(replayRace(again, other), 'Empates en ' + slug);
  same(brief(again), brief(away), 'Empates en ' + slug);
  const repeated = steps - away.ticks;
  assert.ok(repeated > 0 && repeated < 30 + 6 * away.hits.length, slug + ' repite ' + repeated + ' pasos');
  study[slug] = {
    segundos: [run.time, away.time].map((t) => +t.toFixed(2)),
    golpes: away.hits.length,
    repetidos: repeated,
    saltos: run.jumps,
    rescates: run.recovered,
    bytes: [proof, other].map((p) => JSON.stringify(p).length),
  };
}

// 3. Grabar sólo mira: la bajada es la misma, bit a bit.
const ampriu = open(CIRCUITS.find((c) => c.slug === 'ampriu'));
const filmed = start(ampriu),
  alone = start(ampriu);
race(filmed, play, 7);
play(alone, 7);
same([filmed.result(), snapshot(filmed)], [alone.result(), snapshot(alone)], 'Grabar cambia la bajada');

// 4. Los rescates que decide la simulación: chocar con lo construido más cerca
// del eje, salirse de la pista y llegar a la meta por fuera.
const wall = (() => {
  for (let offset = 0; ; offset += 0.25)
    for (let d = 40; d < ampriu.length - 40; d++)
      for (const side of [-offset, offset]) {
        const { x, z } = ampriu.at(d, side);
        if (!space.fixed(x, z)) return { d, side };
      }
})();
const crash = (run) => (run.d < wall.d + 4 && !run.recovered ? wall.side : undefined);
for (const [name, goal, obstacle] of [
  ['Choca', crash, 'fixed'],
  ['Se sale', (run) => (run.recovered ? undefined : 45)],
  ['Meta por fuera', (run) => (run.d > ampriu.length - 60 && !run.recovered ? 25 : undefined)],
]) {
  const run = start(ampriu);
  const proof = race(run, drive, { goal });
  assert.equal(run.recovered, 1, name);
  assert.equal(run.obstacle, obstacle, name);
  same(verifyRace('ampriu', proof), run.result(), name);
}

// 5. Trampas. Quien cambie su copia del juego puede grabar lo que quiera, pero
// la repetición no le sigue.
const cheat = (meddle, change) =>
  race(Object.assign(start(ampriu), change), drive, { goal: crash, meddle });
const ahead = start(ampriu);
ahead.place(40, 20);
for (const [name, proof] of Object.entries({
  'Atraviesa lo construido': cheat(undefined, { collision: () => null }),
  'Otra nieve': cheat(undefined, { condition: SNOWS.dura }),
  'Sale más abajo': race(ahead, drive),
  'Corre un poco más': cheat((run) => (run.speed *= 1.00001)),
  // Cada tramo se aparta una micra. Entre todos pasan de lo que se perdona.
  'Diez nanómetros por paso': cheat((run) => (run.x += 1e-8)),
  'Esconde un rescate': cheat((run) => {
    if (run.ticks !== 600) return;
    run.recover();
    run.recovered = run.penalty = 0;
  }),
  'Meta a media pista': cheat((run) => {
    if (run.ticks !== 1200) return;
    run.completed = true;
    run.event('finish');
  }),
}))
  assert.equal(verifyRace('ampriu', proof), null, name);
// Lo que no es física no se discute: sale el tiempo de verdad.
const sly = start(ampriu);
const wide = { goal: () => 12, meddle: (run) => (run.penalty = 0) };
const truth = verifyRace('ampriu', race(sly, drive, wide));
assert.ok(sly.pass < ampriu.gates.length);
assert.equal(truth.time, sly.clock + PENALTY * (ampriu.gates.length - sly.pass));

// 6. Pruebas rotas. Las mal formadas se descartan sin simular ni un paso.
const honest = start(ampriu);
const good = race(honest, drive);
same(verifyRace('ampriu', good), honest.result());
const head = (ticks, kind) => {
  const bytes = [];
  let n = ticks * 4 + kind;
  for (; n > 127; n >>= 7) bytes.push((n & 127) | 128);
  return [...bytes, n];
};
const float = (value) => [...new Uint8Array(new Float64Array([value]).buffer)];
const pin = (ticks) => [head(ticks, 3), Array(40).fill(0)].flat();
const tape = (...parts) => ({ v: 1, tape: Buffer.from(parts.flat()).toString('base64') });
const bytes = Buffer.from(good.tape, 'base64');
for (const proof of [
  ...[null, undefined, 7, '', good.tape, [], {}, { v: 1 }, { tape: good.tape }],
  ...[7, null, [good.tape], { length: 4 }, '', '%', 'A'.repeat(MAX_PROOF_BYTES + 4)].map((t) => ({
    v: 1,
    tape: t,
  })),
  ...[2, '1', null].map((v) => ({ ...good, v })),
  // Giro, freno y postura fuera de sus límites, o valores que no se han escrito.
  ...[1.5, -1.5, NaN, Infinity].map((v) => tape(0, 3, 0, float(v), pin(1))),
  ...[-0.1, 1.1].flatMap((v) => [tape(0, 12, 0, float(v), pin(1)), tape(0, 48, 0, float(v), pin(1))]),
  ...[tape(0, 8, pin(1)), tape(0, 32, pin(1)), tape(0, 3, 1, pin(1))],
  // Cinta cortada, entero sin fin, apuntes después de la meta.
  ...[tape(0), tape(...bytes.subarray(0, -1)), tape(255, 255, 255, 1), tape(...bytes, 0, 0)],
  // Un tramo de más de un segundo y más de seis minutos entre todos.
  ...[tape(pin(121)), tape(Array(361).fill(pin(120)).flat())],
  // Apuntes sin pasos para dar trabajo: órdenes, rescates, saltos y puntos.
  ...[tape(Array(43201).fill([0, 0]).flat(), pin(1)), tape(Array(201).fill(1), pin(1))],
  ...[tape(Array(43201).fill(2), pin(1)), tape(Array(4001).fill(pin(0)).flat())],
]) {
  steps = 0;
  assert.equal(verifyRace('ampriu', proof), null);
  assert.equal(steps, 0, JSON.stringify(proof)?.slice(0, 80));
}
for (const slug of ['quebrantahuesos', 'otra', '', 'toString', '__proto__', undefined, null, 3, {}])
  assert.equal(verifyRace(slug, good), null);
// Un bit cambiado en cualquier sitio no da otro tiempo.
const random = rng(3);
for (let n = 0; n < 12; n++) {
  const wrong = Buffer.from(bytes);
  wrong[Math.floor(random() * wrong.length)] ^= 1 << (8 * random());
  const result = verifyRace('ampriu', tape(...wrong));
  assert.ok(!result || result.time === honest.time);
}
// Lo que se puede repetir tiene un tope para toda la bajada, no por tramo: cada
// uno de éstos saldría bien al sexto intento.
const stubborn = startRace('ampriu'),
  visits = [];
stubborn.step = (input) => {
  SkiRun.prototype.step.call(stubborn, input);
  const { ticks } = stubborn;
  visits[ticks] = (visits[ticks] ?? 0) + 1;
  if (visits[ticks] < 6) stubborn.yaw += 0.001;
};
steps = 0;
assert.equal(replayRace(stubborn, good), false);
assert.ok(steps <= honest.ticks + 50 / STEP);
same(verifyRace('ampriu', good), honest.result(), 'Lo anterior deja rastro');

// 7. Qué puntúa. Para los topes basta una bajada de mentira que cuente pasos.
const still = { ticks: 0, recovered: 0, hits: [], wasHeld: false, x: 0, z: 0, yaw: 0, speed: 0 };
const scored = { mode: 'libre', surface: 'pista', ski: { id: '' }, completed: true };
function film(ticks, change, input = () => ({})) {
  const run = { ...still, ...scored, ...change },
    recording = recordRace(run);
  for (let n = 0; n < ticks; n++, run.ticks++) run.recorder.step(input(n));
  return recording.finish();
}
assert.ok(film(9));
for (const change of [
  { completed: false },
  { mode: 'guia' },
  { surface: 'dura' },
  { freeSki: true },
  { drill: {} },
  { ski: { id: 'arista' } },
  // Grabada a mitad de bajada, o con más rescates de los que caben.
  { ticks: 1 },
  { recovered: 201 },
])
  assert.equal(film(9, change), null, JSON.stringify(change));
// Seis minutos con un mando que cambia a 60 Hz y nunca repite un valor.
const limit = Math.round(360 / STEP);
const restless = (n) => {
  const k = 3 + (n >> 1);
  return { steer: 1 / k, brake: 1 / (k + 0.3), tuck: 1 / (k + 0.6) };
};
assert.ok(JSON.stringify(film(limit, {}, restless)).length < MAX_PROOF_BYTES);
assert.equal(film(limit + 1), null);
console.table(study);
