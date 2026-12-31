import { CIRCUITS } from '../fuentes/circuitos.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { PreparedSnow, Course } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { wrap, Survey } from '../fuentes/dem.js';
import { Walkways } from '../fuentes/paseo.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Lodges } from '../fuentes/refugios.js';
const get = (name) => JSON.parse(fs.readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = get('referencias').paths;
const snow = get('circuitos');
const study = {};
const profiles = get('perfiles');
// Puertas que pasa la guía sola en nieve pisada. Cada pista nueva necesita
// su cifra: si cambia, han cambiado el terreno, las puertas o la física.
const predictable = { ampriu: 4, labert: 8, cogulla: 6, tempestades: 6, marmotas: 3, quebrantahuesos: 1 };
const courses = new Map();
// Como en el juego, la contrarreloj choca con lo construido: pilonas,
// casetas, carteles, cañones y redes. Ninguna bajada de prueba debe tocarlo.
const resort = get('estacion');
const space = new Walkways({
  dem: new Survey(get('ligero')),
  data: resort,
  forest: new Forest(get('copas')),
  trails: new TrailSigns({ paths, resort }),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});

function command(course, s, options = {}) {
  const d = s.d,
    speed = s.speed;
  const look = 7 + speed * (options.late ? 0.21 : 0.87);
  const target = course.at(d + look, course.racingLine(d + look));
  const aim = Math.atan2(target.x - s.x, s.z - target.z);
  const err = wrap(aim - s.yaw);
  const arc = wrap(course.at(d + look + 12).yaw - s.yaw);
  const turn = err * 3.1 - s.turn * 0.26;
  const brake = !options.fast && (speed > 20.3 || Math.abs(arc) * speed > 11);
  const steer = turn < -0.067 ? -1 : turn > 0.067 ? 1 : 0;
  const jumpAt = course.def.jumpAt;
  return { steer, digital: true, brake, tuck: !brake, jump: d > jumpAt && d < jumpAt + 10 };
}
function raceTest(course, mode, kind, surface = 'pista') {
  const run = new SkiRun(course, mode, undefined, surface);
  run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
  const inputs = [];
  const passed = [];
  let keys = {};
  while (!run.completed && run.clock < 190) {
    // La persona de prueba acciona el teclado a 30 Hz sobre la simulación a 120 Hz.
    if (run.ticks % 4 === 0)
      keys = kind === 'coast' ? {} : command(course, run, { late: kind === 'late', fast: kind === 'late' });
    inputs.push(keys);
    run.step(keys);
    if (run.next > passed.length) passed.push(run.ticks);
    assert.ok(Number.isFinite(run.y) && run.y > 1750 && run.speed < 51);
  }
  assert.equal(run.completed, true, course.def.name + ' ' + kind);
  if (kind === 'coast') {
    assert.equal(run.recovered, 0);
    assert.ok(run.pass < course.gates.length);
    if (surface === 'pista') assert.equal(run.pass, predictable[course.def.slug]);
  }
  if (kind === 'pilot') {
    assert.equal(run.pass, course.gates.length);
    assert.equal(run.penalty, 0);
    assert.equal(run.recovered, 0);
    assert.ok(run.jumps >= 1);
    assert.equal(run.entries.length, course.gates.length);
    assert.equal(run.splitTimes.length, 3);
    // La práctica conserva la posición y la velocidad. Los mismos controles
    // deben cruzar el plano de cada puerta en el mismo paso y a la misma distancia.
    for (const entry of run.entries) {
      let practice = null;
      const retry = new SkiRun(
        course,
        mode,
        (kind, data) => {
          assert.notEqual(kind, 'finish');
          if (kind === 'practiceEnd') practice = data;
        },
        surface
      );
      retry.collision = () => (space.fixed(retry.x, retry.z, retry.height) ? null : 'fixed');
      retry.startDrill(entry);
      assert.notEqual(retry.left, entry.motion.left);
      assert.notEqual(retry.right, entry.motion.right);
      assert.notEqual(retry.edging, entry.motion.edging);
      assert.deepEqual(retry.edging, entry.motion.edging);
      const start = Math.round(entry.clock / STEP);
      const stop = passed[entry.index];
      assert.ok(stop > start);
      for (let k = start; k < stop; k++) retry.step(inputs[k]);
      assert.equal(retry.ticks, stop - start);
      assert.equal(practice.success, true);
      assert.ok(Math.abs(practice.gap - run.outcomes[entry.index].gap) < 1e-8);
      assert.equal(practice.speed, run.outcomes[entry.index].speed);
    }
  }
  return {
    doors: run.pass,
    seconds: +run.clock.toFixed(2),
    penalty: run.penalty,
    jump_m: +run.maxJump.toFixed(1),
    rescues: run.recovered,
  };
}

for (const def of CIRCUITS) {
  assert.ok(Number.isInteger(predictable[def.slug]), 'Falta la guía sola de ' + def.slug + ' en predictable');
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  courses.set(def.slug, course);
  const prof = profiles[def.id];
  assert.ok(!prof.reverse);
  assert.ok(Math.abs(prof.run - course.length) < 0.06);
  for (let i = 0; i < course.gates.length; i++) {
    const gate = course.gates[i];
    assert.ok(gate.d > (course.gates[i - 1]?.d || 0) && gate.d < course.length);
    assert.ok(Math.abs(gate.offset) + gate.r < 20);
    for (const offset of [-36, 0, 36]) {
      const p = course.at(gate.d, offset);
      assert.ok(course.snow.inside(p.x, p.z));
      assert.equal(p.y, course.snow.surface(p.x, p.z, 0));
    }
  }
  const results = (study[def.slug] = {
    gates: course.gates.length,
    guideAlone: raceTest(course, 'guia', 'coast'),
    assisted: raceTest(course, 'guia', 'pilot'),
    manual: raceTest(course, 'libre', 'pilot'),
    lateWithoutBraking: raceTest(course, 'libre', 'late'),
    conditions: Object.fromEntries(
      ['dura', 'suelta'].map((surface) => [
        surface,
        {
          guideAlone: raceTest(course, 'guia', 'coast', surface),
          assisted: raceTest(course, 'guia', 'pilot', surface),
          manual: raceTest(course, 'libre', 'pilot', surface),
          lateWithoutBraking: raceTest(course, 'libre', 'late', surface),
        },
      ])
    ),
  });
  console.log(
    def.name,
    results.gates,
    'puertas, guía sola',
    results.guideAlone.doors,
    'con piloto',
    results.assisted.doors,
    'manual',
    results.manual.doors,
    'giro tardío a fondo',
    results.lateWithoutBraking.doors
  );
}
if (process.argv.includes('--informe'))
  fs.writeFileSync(
    new URL('../datos/simulaciones.json', import.meta.url),
    JSON.stringify(study, null, 2) + '\n'
  );
const race = courses.get('cogulla');
assert.ok(Math.abs(race.length - 1282.93) < 0.01);
assert.ok(Math.abs(race.at(0).y - race.finish.y - 372.29) < 0.15);
assert.equal(race.gates.length, 14);
assert.equal(paths.filter((p) => p.lift).length, 19);
assert.equal(paths.filter((p) => !p.lift).length, 131);
assert.equal(Object.keys(profiles).length, 150);
assert.equal(profiles[27160513].peak, 22.3);
assert.equal(profiles[27160513].where, 973);
function play(hz) {
  const r = new SkiRun(race, 'guia');
  for (let i = 0; i < hz * 15; i++)
    r.advance(1 / hz, {
      steer: i >= 8 * hz && i < 9 * hz ? -0.42 : 0,
      jump: i >= 5 * hz && i < 6 * hz,
      brake: false,
      tuck: false,
    });
  return [r.ticks, r.x, r.z, r.speed, r.y, r.maxJump, r.pass];
}
const fixed = play(120);
assert.equal(fixed[0], 1800);
for (const hz of [10, 15, 20, 24, 30, 60, 90, 144]) assert.deepEqual(play(hz), fixed);
const coast = new SkiRun(race),
  tuck = new SkiRun(race),
  brake = new SkiRun(race);
for (const r of [coast, tuck, brake]) r.place(1050, 18);
for (let n = 0; n < 240; n++) {
  coast.step();
  brake.step({ brake: true });
  tuck.step({ tuck: true });
}
assert.ok(coast.speed > brake.speed && tuck.speed > coast.speed);
const b = new SkiRun(race);
b.place(140, 12);
const plain = new SkiRun(race);
plain.place(140, 12);
for (let i = 0; i < 220; i++) {
  b.step({ jump: i < 64 });
  plain.step({ jump: i < 6 });
}
assert.ok(b.maxJump > plain.maxJump && plain.maxJump > 0);
const e = new SkiRun(race);
e.place(370, 18);
e.recover();
assert.equal(e.penalty, 3);
assert.equal(e.d, 360);
console.log(
  'OK · tres tipos de nieve, 294 entradas de práctica, 10–144 Hz, frenada, posición aerodinámica, salto y recuperación.'
);
