import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Dominio, retos } from '../fuentes/dominio.js';
import { snapshot, SNOWS } from '../fuentes/dinamica.js';
import { SkiRun, defaultInput } from '../fuentes/esqui.js';
import { DayRun } from '../fuentes/forfait.js';
import { MountainCourse, MountainRun } from '../fuentes/libre.js';
import { RideInput } from '../fuentes/mando.js';
import { pares } from '../fuentes/patines.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { TrailNetwork } from '../fuentes/red.js';
import { plane } from './plano.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = get('referencias').paths;
const green = CIRCUITS.find((def) => def.slug === 'ampriu');
const ampriu = new Course(paths, new PreparedSnow(get('circuitos')[green.id]), green);
const network = new TrailNetwork({ paths, profiles: get('perfiles'), resort: get('estacion') });
const mirador = network.prepare('mirador', get('nieve_jornada')).get('mirador');

assert.equal(retos.length, 6);
assert.deepEqual(retos.map((r) => r.id).sort(), pares.map((p) => p.id).sort());
for (const r of retos) {
  assert.ok(Number.isInteger(r.goal) && r.goal > 0 && r.title && r.unit && r.description);
  assert.ok(!r.description.includes(':') && !r.title.includes(':'));
}

// El observador se llama después de cada paso real, también al pasar varias
// veces por el integrador entre dos imágenes. Ninguna prueba fabrica apoyos.
function watch(s, id) {
  s.setSkis(id);
  const challenge = new Dominio(id);
  const step = s.step.bind(s);
  s.step = (input = defaultInput) => {
    step(input);
    const previous = challenge.value;
    challenge.step(s, input);
    const { current, value, goal } = challenge;
    assert.ok(Number.isInteger(current) && Number.isInteger(value));
    assert.ok(current >= 0 && current <= value && previous <= value && value <= goal);
  };
  return challenge;
}

function keyboard(s, hz) {
  const input = new RideInput({ keys: new Set(), pressed: new Map(), view: 'race', dialog: {} });
  return (duration, ...codes) => {
    input.app.keys = new Set(codes);
    input.capture({ timeStamp: 1 });
    for (let frame = 1, elapsed = 0; elapsed < duration; frame++) {
      const t = Math.min(duration, frame / hz);
      input.advance(s, t - elapsed, 1 + 1000 * t);
      elapsed = t;
    }
  };
}

const free = (snow) => new SkiRun(ampriu, 'guia', undefined, snow, true);
const day = (snow) => new DayRun(mirador, 'guia', undefined, snow);
const surface = (id) => (id === 'arista' ? 'suelta' : 'pista');

// Recetas de teclado desde parado. Alternar también el lado de salida y la
// frecuencia de imagen. Los gestos se completan sin salirse ni buscar velocidad.
function practice(create, { id, goal }, first, hz) {
  const s = create(surface(id));
  const d = watch(s, id);
  const keys = keyboard(s, hz);
  const side = (i) => ((i % 2 ? -first : first) < 0 ? 'ArrowLeft' : 'ArrowRight');
  if (id === 'arista') {
    keys(3);
    for (let i = 0; i < 12 && d.value < goal; i++) keys(1, 'ShiftLeft', side(i));
  } else if (id === 'bruma') {
    keys(3);
    for (let i = 0; i < 3; i++) {
      keys(0.5, side(i));
      assert.equal(d.value, i);
      keys(0.5);
      assert.equal(d.value, i + 1);
    }
  } else if (id === 'umbra') {
    while (!s.completed && s.clock < 12 && d.value < goal) keys(0.25, 'ArrowUp');
  } else if (id === 'ritmo') {
    keys(3);
    for (let i = 0; i < 5; i++) {
      keys(0.5, side(i));
      assert.equal(d.value, i);
    }
  } else if (id === 'duna') {
    for (let i = 0; i < 2; i++) {
      while (!s.completed && s.speed * 3.6 < 30 && s.clock < 20) keys(0.1);
      keys(0.4, 'ArrowDown', side(i));
      assert.ok(s.edging.parallel > 0.48 && s.skid > 0.54);
      assert.equal(d.value, i);
      keys(0.8);
      assert.equal(d.value, i + 1);
    }
  } else if (id === 'orbita') {
    keys(4);
    for (let i = 0; i < 2; i++) {
      keys(0.3, 'Space');
      keys(0.2, 'ArrowUp');
      assert.ok(s.airborne);
      assert.equal(d.value, i);
      keys(1.5, 'ArrowUp');
      assert.equal(d.value, i + 1);
    }
  }
  assert.equal(d.value, goal, id);
  assert.ok(!s.recovered && s.maxSpeed * 3.6 < 55 && s.p.error < 7, id);
  return s;
}

for (const r of retos) {
  const s = free(surface(r.id));
  const d = watch(s, r.id);
  s.advance(60);
  assert.ok(s.completed && s.meters > 200);
  assert.equal(d.value, 0, 'Guía sola · ' + r.id);
  const slow = practice(free, r, -1, 20);
  const fast = practice(free, r, -1, 144);
  assert.deepEqual(snapshot(slow), snapshot(fast));
  assert.deepEqual(slow.turns, fast.turns);
  practice(day, r, 1, 60);
}

// Un arrastre parcial en móvil. Con Bruma se vuelve al centro, con Ritmo
// se pasa directamente al lado opuesto. La guía no sustituye al dedo.
for (const id of ['bruma', 'ritmo']) {
  const s = free('pista');
  const d = watch(s, id);
  const input = new RideInput({ keys: new Set(), pressed: new Map(), view: 'race', dialog: {}, w: 420 });
  const pointer = { pointerId: 1, button: 0, timeStamp: 1 };
  input.begin({ setPointerCapture() {} }, pointer, { x: 0, y: 0 });
  s.advance(3);
  const drag = (x) => {
    input.move(pointer, { x, y: 0 });
    input.advance(s, 0.5, 501);
    assert.ok(Math.abs(input.current().steer) < 1);
  };
  for (let i = 0; i < (id === 'ritmo' ? 5 : 3); i++) {
    drag(i % 2 ? 50 : -50);
    if (id === 'bruma') drag(0);
  }
  assert.equal(d.value, d.goal);
}

// Montaña cambia de condición al alejarse de la pista. La salida en suelta
// también se puede elegir en la pista verde, como en la receta anterior.
function mountain(x) {
  const snow = plane(0, 9).snow;
  const line = [
    [0, 0],
    [0, -500],
  ];
  const course = new MountainCourse({ paths: [{ id: 0, line }], profiles: {} }, snow);
  course.spawn = course.start(x, -10, { free: () => true }, 0);
  return new MountainRun(course, undefined, 'pista');
}
for (const x of [0, 35]) {
  const s = mountain(x);
  const d = watch(s, 'arista');
  s.advance(3);
  assert.equal(d.value, 0);
  assert.equal(s.condition.name, x ? SNOWS.suelta.name : SNOWS.pista.name);
  s.advance(1, { steer: 0.6 });
  assert.equal(d.value > 0, x !== 0);
  const best = d.value;
  s.advance(1, { steer: -1, brake: 1 });
  s.advance(1);
  assert.equal(d.value, best);
}

const left = { steer: -1 },
  right = { steer: 1 },
  tuck = { tuck: 1 },
  jump = { jump: true };
for (const [speed, time, change] of [
  [7, 0.1],
  [7, 1.5],
  [7, 0.5, true],
  [14, 0.5],
]) {
  const s = plane(speed, 8);
  const d = watch(s, 'bruma');
  s.advance(time, right);
  if (change) s.advance(time, left);
  s.advance(0.5);
  assert.equal(d.value, 0, 'Toque, giro largo, inversión directa o exceso de velocidad');
}

// En la curva inicial de Ampriu se puede repetir un giro corto a la
// izquierda. Bruma reconoce tres gestos aunque solo haya un viraje enlazado.
const repeat = free('pista');
const brief = watch(repeat, 'bruma');
repeat.advance(3);
for (let i = 0; i < 3; i++) {
  repeat.advance(0.4, { steer: -1, digital: true });
  repeat.advance(0.6);
}
assert.equal(brief.value, 3);
assert.equal(repeat.turns.best, 1);

// Una bajada de contrarreloj carece de odómetro. La distancia 3D coincide
// con la posición real y la recolocación no regala metros.
const glide = plane(8, 8);
const line = watch(glide, 'umbra');
glide.advance(0.5, tuck);
const start = { y: glide.y, z: glide.z, meters: line.value };
glide.advance(1.5, tuck);
assert.equal(glide.meters, 0);
assert.ok(Math.abs(line.value - start.meters - Math.hypot(glide.y - start.y, glide.z - start.z)) < 1);
const peak = line.value;
assert.ok(peak > 0 && peak < line.goal);
glide.advance(0.1);
assert.deepEqual([line.current, line.value], [0, peak]);
glide.advance(0.5, tuck);
assert.ok(line.current > 0 && line.current < peak);
glide.recover();
glide.advance(0.1, tuck);
assert.deepEqual([line.current, line.value], [0, peak]);
for (const snow of ['dura', 'suelta']) {
  const s = plane(8, 8, 0, snow);
  const d = watch(s, 'umbra');
  s.advance(7, tuck);
  assert.equal(d.value, 0);
}

// Los virajes se pueden enlazar despacio. Para Ritmo, el apoyo siguiente
// tiene que llegar en menos de un segundo. Esperar no repite un cambio.
const rhythm = free('pista');
const beat = watch(rhythm, 'ritmo');
rhythm.advance(3);
rhythm.advance(0.5, left);
rhythm.advance(0.5, right);
rhythm.advance(0.5, left);
assert.deepEqual([beat.current, beat.value], [2, 2]);
rhythm.advance(1.1);
assert.deepEqual([beat.current, beat.value], [0, 2]);
// También se puede reanudar por el último lado utilizado.
rhythm.advance(0.5, left);
rhythm.advance(0.5, right);
assert.deepEqual([beat.current, beat.value], [1, 2]);
const reference = free('pista');
reference.setSkis('ritmo');
reference.advance(3);
for (const input of [left, right, left]) reference.advance(0.5, input);
reference.advance(1.1);
reference.advance(0.5, left);
reference.advance(0.5, right);
assert.deepEqual(snapshot(rhythm), snapshot(reference));
assert.deepEqual(rhythm.turns, reference.turns);

const slow = day('pista');
const missed = watch(slow, 'ritmo');
slow.advance(3);
for (const input of [right, left, right, left]) {
  slow.advance(0.6, input);
  slow.advance(1);
}
assert.ok(slow.turns.best >= 3);
assert.equal(missed.value, 0);

// Ni la cuña ni un derrape hasta pararse enseñan a soltar a tiempo.
for (const steer of [0, 1]) {
  const s = plane(12, 4);
  const d = watch(s, 'duna');
  s.advance(3, { brake: 1, steer });
  assert.equal(s.speed, 0);
  s.advance(3, tuck);
  assert.ok(s.speed > 3);
  assert.equal(d.value, 0);
}
const wedge = plane(12, 4);
const skid = watch(wedge, 'duna');
wedge.advance(0.45, { brake: 1 });
wedge.advance(1);
assert.ok(wedge.speed > 3 && !skid.value);

// El cambio de rasante despega por sí solo. Un salto de parado o recibir
// de lado tampoco sirve, aunque el integrador registre una recepción.
const crest = plane(22, 0, 0, 'pista', (_, z) => -1.6 * (1 + Math.tanh((-z - 16) / 2.8)));
const bump = watch(crest, 'orbita');
crest.advance(2, tuck);
assert.ok(crest.jumps && !crest.wasJump);
assert.equal(bump.value, 0);
for (const speed of [0, 10]) {
  const s = plane(speed);
  const d = watch(s, 'orbita');
  s.advance(0.5, jump);
  s.advance(1.5, speed ? right : {});
  assert.equal(s.jumps, 1);
  assert.equal(d.value, 0);
}

// Incluso con las tablas alineadas, una caída brusca del terreno eleva la
// pérdida de velocidad por encima del criterio de recepción limpia del HUD.
const hard = plane(10, 0, 0, 'pista', (_, z) => -0.5 * (1 + Math.tanh((-z - 8) / 0.5)));
const landing = watch(hard, 'orbita');
hard.advance(0.5, jump);
do hard.step();
while (hard.airborne && hard.clock < 3);
assert.ok(hard.wasJump && hard.skiAngle === 0 && hard.flight.loss > 0.035);
assert.equal(landing.value, 0);

console.log('Dominio · 6 recetas en Ampriu y Mirador, controles, series, nieve local y recepciones');
