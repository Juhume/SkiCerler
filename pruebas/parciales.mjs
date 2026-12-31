import assert from 'node:assert/strict';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { SNOWS } from '../fuentes/dinamica.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Dialogs } from '../fuentes/dialogos.js';
import { SplitBests } from '../fuentes/parciales.js';

// Usar el formato real del resultado. Los tiempos de entrada son duraciones
// de tramo, el marcador y el fantasma usan tiempos acumulados.
function attempt([a, b, c], def = CIRCUITS[0], mode = 'guia', surface = 'pista') {
  const gates = def.gates.map(([d, , r]) => ({ d, r }));
  const course = { def, gates, splits: [...def.splits, gates.at(-1).d + 40] };
  const outcomes = gates.map(({ r }, i) => ({
    time: i + 1,
    speed: 15,
    gap: r * ([0.2, 0.3, 0.8, 0.95, 0.5][i] ?? 0.1),
    ok: true,
  }));
  const run = {
    course,
    mode,
    surface,
    ski: { id: '' },
    outcomes,
    completed: true,
    recovered: 0,
    get time() {
      return this.clock + this.penalty;
    },
    clock: a + b + c,
    penalty: 0,
    splitTimes: [a, a + b, a + b + c],
    splitSpeeds: [10, 15, 20],
    pass: gates.length,
    maxSpeed: 20,
    maxJump: 5,
    history: [[0, 0, 0, 0, 0, 0, 0, 0, 0]],
  };
  return run;
}
const key = (s) => ['ski5', s.course.def.slug, s.mode, s.surface].join('.');
const result = (s) => SkiRun.prototype.result.call(s);
const values = new Map();
let writes = 0;
const read = (k, fallback) => values.get(k) ?? fallback;
function store(k, v) {
  assert.match(k, /^parciales\.ski5\./);
  assert.equal(v.length, 3);
  assert.ok(v.every(Number.isSafeInteger));
  values.set(k, structuredClone(v));
  writes++;
  return true;
}
let book = new SplitBests(read, store);
const finish = (s, prev) => book.finish(key(s), s, result(s), prev);

// La primera bajada fija las referencias. Si no queda tiempo por recuperar,
// se propone repetir el tramo de la puerta más ajustada, sin exigir un récord.
const first = attempt([10, 8, 12]);
const previous = result(first);
const copy = structuredClone(previous);
const baseline = finish(first);
assert.deepEqual(baseline.best, [1000, 800, 1200]);
assert.deepEqual(baseline.goal, { index: 2, gate: 3, gain: 0, target: 1200 });
assert.equal(baseline.gains, null);
assert.equal(writes, 1);
assert.deepEqual(finish(first, previous).gains, [0, 0, 0]);
assert.equal(writes, 1);

// Aunque el total sea peor, la mejora del tramo central sobrevive a la recarga.
const slower = attempt([11.5, 7.7, 12.25]);
const mixed = finish(slower, previous);
assert.ok(slower.time > first.time);
assert.deepEqual(mixed.best, [1000, 770, 1200]);
assert.deepEqual(mixed.gains, [-150, 30, -25]);
assert.deepEqual(mixed.goal, { index: 0, gate: 0, gain: 50, target: 1100 });
assert.deepEqual(previous, copy);
assert.equal(writes, 2);
book = new SplitBests(read, store);
const afterReload = finish(attempt([10.15, 8, 12]), previous);
assert.deepEqual(afterReload.goal, { index: 1, gate: 2, gain: 30, target: 770 });
assert.equal(writes, 2);

// Cuando queda una centésima, no proponer medio segundo. Cuando se mejoran
// los tres tramos a la vez, la nueva referencia ya sirve como objetivo.
const close = finish(attempt([10.01, 7.7, 12]), previous);
assert.deepEqual(close.goal, { index: 0, gate: 0, gain: 1, target: 1000 });
const quicker = attempt([9.99, 7.69, 11.99]);
const sweep = new SplitBests(read, () => true).finish(key(quicker), quicker, result(quicker), previous);
assert.deepEqual(sweep.gains, [1, 1, 1]);
assert.deepEqual(sweep.goal, { index: 2, gate: 3, gain: 0, target: 1199 });

// Una puerta omitida puede mejorar el total, pero no da parciales limpios.
const skipped = attempt([8, 6, 9]);
skipped.pass--;
skipped.outcomes[3] = { ...skipped.outcomes[3], ok: false, gap: -6.68 };
skipped.penalty = 2;
skipped.splitTimes[2] += 2;
const missed = finish(skipped, previous);
assert.ok(skipped.time < previous.time);
assert.equal(missed.gains, null);
assert.deepEqual(missed.best, mixed.best);
assert.deepEqual(missed.goal, { index: 2, gate: 3 });
const rescued = attempt([9, 7, 11]);
rescued.recovered++;
rescued.penalty = 3;
rescued.splitTimes = [9, 19, 30];
rescued.history = Array.from({ length: 95 }, (_, i) => ({ 8: i >= 93 ? 3 : 0 }));
const recovery = finish(rescued, previous);
assert.equal(recovery.gains, null);
assert.deepEqual(recovery.goal, { index: 1, gate: 2 });
assert.deepEqual(recovery.best, mixed.best);
for (const state of [{ drill: { index: 1 } }, { completed: false }, { freeSki: true }, { outcomes: [] }])
  assert.equal(finish({ ...first, ...state }), null);
assert.equal(writes, 2);

// No mezclar pistas, superficies o ayudas. Tampoco heredar marcas sucias.
values.clear();
book = new SplitBests(read, store);
assert.equal(finish(skipped).best, null);
assert.equal(finish(rescued, result(skipped)).best, null);
for (const def of CIRCUITS)
  for (const mode of ['guia', 'libre'])
    for (const snow of Object.keys(SNOWS)) {
      const s = attempt([23, 24, 25], def, mode, snow);
      const report = finish(s);
      assert.equal(report.gains, null);
      assert.ok(s.course.gates[report.goal.gate].d <= s.course.splits[report.goal.index]);
    }
assert.equal(values.size, CIRCUITS.length * 2 * Object.keys(SNOWS).length);

// Importar solo la marca anterior de la misma categoría y validar la caché.
for (const damaged of [null, {}, '123', [900], [0, 1, 2], [900, 600, NaN], [900, '600', 1000]]) {
  book = new SplitBests(() => damaged, store);
  assert.deepEqual(finish(slower, previous).best, mixed.best);
}
for (const invalid of [{ mode: 'libre' }, { surface: 'dura' }, { recovered: 1 }, { splits: [9, 8, 30] }]) {
  book = new SplitBests(() => null, store);
  assert.equal(finish(slower, { ...previous, ...invalid }).gains, null);
}

// readData y storeData devuelven null y false con almacenamiento bloqueado.
book = new SplitBests(
  () => null,
  () => false
);
assert.equal(finish(first).saved, false);
const temporary = finish(slower);
assert.deepEqual(temporary.best, mixed.best);
assert.deepEqual(finish(first).goal, afterReload.goal);

// Volver al resumen tras practicar solo pinta el informe original.
function summary(run, report, prior = previous) {
  const panel = { classList: { toggle() {} } };
  globalThis.document = { getElementById: () => panel, hasFocus: () => false };
  try {
    const dialogs = new Dialogs({
      run,
      finishedRun: run,
      last: result(run),
      course: run.course,
      previous: prior,
      mode: run.mode,
      surface: run.surface,
      splitReport: report,
      data: { icons: new Proxy({}, { get: () => '' }) },
      input: { reset() {} },
    });
    dialogs.show('finish');
    const html = panel.innerHTML;
    dialogs.show('finish');
    assert.equal(panel.innerHTML, html);
    assert.doesNotMatch(html, /undefined|NaN|Infinity/);
    assert.match(html, /data-action="modes"/);
    assert.match(html, /aria-describedby="finishTime splitGoal"/);
    return html;
  } finally {
    delete globalThis.document;
  }
}
const html = summary(slower, mixed);
assert.match(summary(first, baseline, null), /Primera bajada limpia/);
assert.match(summary(first, baseline, result(skipped)), /Primera bajada limpia/);
const sweepHtml = summary(quicker, sweep);
assert.match(sweepHtml, /Nueva mejor marca/);
// Con los tres tramos en su mejor tiempo no se propone repetir lo ya hecho.
assert.doesNotMatch(sweepHtml, /Repite el tramo|Repetir tramo/);
// Si falta la meta de tiempo, se propone con lo que queda; si ya se tiene,
// no hay tarjeta. 29,67 s frente a 00:20.00: hay que llegar a 19,99.
assert.match(sweepHtml, /<b>Bajar de 00:20\.00<\/b><br>Te faltan 9,68 s\./);
assert.doesNotMatch(summary(quicker, sweep, { ...result(quicker), time: 19.5 }), /id="splitGoal"/);
assert.match(html, /«Giros amplios» en 0,30 s/);
assert.match(html, /Recorta 0,50 s para hacer 00:11\.00/);
assert.doesNotMatch(html, /Nueva mejor marca|00:29\.70/);
assert.match(summary(slower, temporary), /solo en esta ventana/);
const correction = summary(skipped, missed);
assert.match(correction, /Llegada · Puerta 4/);
assert.match(correction, /0,1 m más a la derecha/);
assert.match(correction, /value="3" selected/);
assert.doesNotMatch(correction, /Nueva mejor marca|Has mejorado/);
assert.match(summary(rescued, recovery), /sin salirte/);
console.log('OK · parciales limpios, 24 categorías, práctica, rescates, persistencia y objetivo de meta.');
