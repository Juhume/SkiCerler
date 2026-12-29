import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { wrap } from '../fuentes/dem.js';
import { snapshot } from '../fuentes/dinamica.js';
import { PENALTY, SkiRun, STEP } from '../fuentes/esqui.js';
import { SplitBests } from '../fuentes/parciales.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias');
const snow = get('circuitos');
const bests = new SplitBests(assert.fail, assert.fail);

// Teclado a 30 Hz. Soltar el salto justo antes del primer parcial para
// cruzarlo en pleno giro y tener que resolver la recepción en el segundo.
function pilot(s) {
  const { course, d, speed, yaw } = s;
  const ahead = d + 7 + speed * 0.87;
  const target = course.at(ahead, course.racingLine(ahead));
  const aim = Math.atan2(target.x - s.x, s.z - target.z);
  const turn = 3.1 * wrap(aim - yaw) - s.turn * 0.26;
  const brake = speed > 20.3 || Math.abs(wrap(course.at(ahead + 12).yaw - yaw)) * speed > 11;
  const remain = course.splits[0] - d;
  const steer = Math.abs(turn) > 0.067 ? Math.sign(turn) : 0;
  return { steer, digital: true, brake, tuck: !brake, jump: remain < 15 && remain > 3 };
}

function state(s) {
  return { ...snapshot(s), p: { ...s.p }, flight: s.flight && { ...s.flight } };
}

function race(course, mode, surface, command = pilot) {
  const run = new SkiRun(course, mode, undefined, surface);
  const states = [state(run)];
  const inputs = [];
  let input;
  while (!run.completed && run.clock < 190) {
    if (run.ticks % 4 === 0) input = command(run);
    inputs.push(input);
    run.step(input);
    if (run.splitTimes.length === states.length) states.push(state(run));
  }
  assert.ok(run.completed);
  assert.equal(run.sectors.length, 3);
  assert.equal(states.length, 4);
  return { run, inputs, states };
}

// Comparar también las referencias mutables tras reutilizar varias veces
// la misma entrada, incluido el vuelo que continúa después del parcial.
function saved(run) {
  const { gates, splits, finish } = run.course;
  return structuredClone({
    gates,
    splits,
    finish,
    result: run.result(),
    sectors: run.sectors,
    entries: run.entries,
  });
}

function repeat({ run, inputs, states }, sector, from = Infinity, steer = 0) {
  const { course, mode, surface } = run;
  const entry = run.sectors[sector];
  const passed = [];
  let info;
  const retry = new SkiRun(
    course,
    mode,
    (kind, data) => {
      assert.ok(!['split', 'finish', 'recover'].includes(kind), kind);
      if (kind === 'gate') passed.push(data.g.i);
      if (kind === 'practiceEnd') {
        assert.equal(info, undefined);
        info = data;
      }
    },
    surface
  );
  retry.startDrill(entry);
  assert.equal(retry.drill, entry);
  assert.equal(retry.clock, 0);
  assert.equal(retry.next, entry.index);
  assert.deepEqual(entry.motion, states[sector]);
  assert.deepEqual(state(retry), states[sector]);
  for (const key of ['p', 'left', 'right', 'edging', 'flight'])
    if (retry[key]) assert.notEqual(retry[key], entry.motion[key]);

  const start = Math.round(entry.clock / STEP);
  const previous = run.splitTimes[sector - 1] ?? 0;
  const ticks = Math.round((run.splitTimes[sector] - previous) / STEP);
  const limit = from === Infinity ? ticks : 20 / STEP;
  while (!retry.completed && retry.ticks < limit)
    retry.step(retry.d < from ? inputs[start + retry.ticks] : { steer, tuck: true });

  assert.ok(retry.completed && info);
  retry.step();
  assert.equal(info.clock, retry.clock);
  assert.equal(retry.penalty, 0);
  assert.equal(retry.recovered, 0);
  assert.deepEqual(retry.splitTimes, []);
  assert.deepEqual(retry.splitSpeeds, []);
  assert.deepEqual(retry.entries, []);
  assert.deepEqual(retry.sectors, []);
  assert.equal(bests.finish('práctica', retry, retry.result()), null);
  assert.deepEqual(
    passed,
    retry.outcomes.map((_, i) => entry.index + i)
  );
  if (from !== Infinity) {
    assert.equal(info.success, false);
    return { retry, info };
  }
  assert.equal(retry.ticks, ticks);
  assert.deepEqual(info, {
    success: true,
    missed: null,
    clock: ticks * STEP,
    speed: run.splitSpeeds[sector],
  });
  assert.deepEqual(state(retry), states[sector + 1]);
  assert.equal(retry.pass, entry.count);
  assert.equal(retry.next, entry.index + entry.count);
  retry.outcomes.forEach(({ gap, speed, time }, i) => {
    const ref = run.outcomes[entry.index + i];
    assert.equal(gap, ref.gap);
    assert.equal(speed, ref.speed);
    assert.ok(Math.abs(time + previous - ref.time) < 1e-10);
  });
}

// Reanudar el vuelo con otro par y volver al original sobre el mismo
// SkiRun. Un fotograma puede contener varios pasos o acabar tras el parcial.
function changeSkis({ run, inputs, states }) {
  const entry = run.sectors[1];
  const start = Math.round(entry.clock / STEP);
  const retry = new SkiRun(run.course, run.mode, undefined, run.surface);
  for (const id of ['orbita', run.ski.id]) {
    retry.setSkis(id);
    const { ski, friction, edgeGrip } = retry;
    retry.startDrill(entry);
    assert.equal(retry.ski.id, id);
    assert.equal(retry.ski, ski);
    assert.equal(retry.friction, friction);
    assert.equal(retry.edgeGrip, edgeGrip);
    assert.deepEqual(state(retry), states[1]);
    while (!retry.completed && retry.clock < 10) {
      const tick = start + retry.ticks;
      retry.advance((4 - (tick % 4)) * STEP, inputs[tick]);
    }
    assert.ok(retry.completed);
    assert.equal(retry.pass, entry.count);
    if (id === run.ski.id) assert.deepEqual(state(retry), states[2]);
    else assert.notEqual(retry.speed, states[2].speed);
  }
}

for (const [slug, mode, surface] of [
  ['ampriu', 'guia', 'pista'],
  ['labert', 'libre', 'dura'],
  ['cogulla', 'guia', 'suelta'],
  ['marmotas', 'libre', 'pista'],
]) {
  const def = CIRCUITS.find((c) => c.slug === slug);
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const reference = race(course, mode, surface);
  const { run } = reference;
  const original = saved(run);
  assert.equal(run.penalty, 0);
  assert.equal(run.sectors[0].motion.startPush, 4);
  const flight = run.sectors[1].motion;
  assert.ok(flight.airborne && flight.wasJump && flight.height > 0 && Math.abs(flight.airTurn) > 0.001);
  if (slug === 'labert') assert.ok(run.splitTimes[0] > 30);
  let index = 0;
  for (const [i, entry] of run.sectors.entries()) {
    assert.equal(entry.sector, i);
    assert.equal(entry.clock, run.splitTimes[i - 1] ?? 0);
    assert.equal(entry.index, index);
    index = course.gates.filter((g) => g.d <= course.splits[i]).length;
    assert.equal(entry.count, index - entry.index);
    repeat(reference, i);
  }
  assert.equal(index, course.gates.length);
  if (slug === 'ampriu') {
    // Variar los mandos sobre el mismo trazado, sin mover puertas ni meta.
    assert.equal(repeat(reference, 0, 20, 0.5).info.missed, 0);
    const missed = repeat(reference, 1, 100, 0.7);
    assert.equal(missed.retry.pass, 1);
    assert.equal(missed.info.missed, 2);
    assert.equal(missed.info.speed, missed.retry.outcomes.at(-1).speed);
    const out = repeat(reference, 0, 20, 0.25);
    assert.ok(out.retry.p.error > 35);
    assert.equal(out.info.missed, null);
    const wide = repeat(reference, 2, 202, -0.75);
    assert.equal(wide.retry.pass, run.sectors[2].count);
    assert.ok(wide.retry.d >= course.length - 0.001 && Math.abs(wide.retry.p.offset) > course.finish.r);
    assert.equal(wide.info.missed, null);
    changeSkis(reference);

    // Solo la práctica de una puerta caduca al cabo de 30 segundos.
    let timeout;
    const door = new SkiRun(course, mode, (kind, data) => {
      if (kind === 'practiceEnd') timeout = data;
    });
    door.startDrill(run.entries[0]);
    door.advance(30, { brake: true });
    assert.deepEqual(timeout, { success: false, gap: null, speed: 0, clock: 30 });

    // El reloj del fantasma excluye la penalización de la primera puerta.
    const dirty = race(course, mode, surface, (s) =>
      s.d >= 20 && s.next === 0 ? { steer: 0.5, tuck: true } : pilot(s)
    );
    assert.equal(dirty.run.penalty, PENALTY);
    assert.equal(dirty.run.sectors[1].clock + PENALTY, dirty.run.splitTimes[0]);
    repeat(dirty, 1);
    repeat(dirty, 2);
  }
  assert.deepEqual(saved(run), original);
}
console.log(
  'OK · doce tramos, vuelo en giro, cambio de esquís, parciales, puertas y límites de pista y meta.'
);
