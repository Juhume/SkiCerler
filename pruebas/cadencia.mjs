import assert from 'node:assert/strict';
import { FramePacer } from '../fuentes/cadencia.js';
import { FrameBudget } from '../fuentes/rendimiento.js';

const feed = (p, b, hz, seconds, live = true) => {
  const start = p.previous || 1;
  let frames = 0;
  let max = 0,
    min = Infinity,
    last = 0;
  for (let i = 1; i <= Math.round(seconds * hz); i++) {
    // Imprecisión permitida en la marca de rAF.
    const ms = start + (i * 1000) / hz + Math.sin(i * 1.77) * 0.017;
    if (p.draw(ms, live, b)) {
      if (last) {
        max = Math.max(max, ms - last);
        min = Math.min(min, ms - last);
      }
      last = ms;
      frames++;
    }
  }
  return { frames, max, min };
};
const b = new FrameBudget(true);
for (const [hz, mode, fps] of [
  [48, 'auto', 48],
  [60, 'auto', 60],
  [60, '30', 30],
  [90, 'auto', 45],
  [120, 'auto', 60],
  [90, '30', 30],
  [120, '30', 30],
  [144, '60', 48],
  [30, 'auto', 30],
  [90, 'nativa', 90],
  [120, 'nativa', 120],
  [144, 'nativa', 144],
]) {
  const pacer = new FramePacer(mode);
  feed(pacer, b, hz, 2, false);
  const { frames, max, min } = feed(pacer, b, hz, 5);
  assert.equal(pacer.refresh, hz);
  assert.equal(pacer.target, fps);
  assert.equal(b.target, fps);
  assert.equal(frames, fps * 5);
  assert.ok(max - min < 0.1);
}
const p = new FramePacer();
feed(p, b, 60, 1, false);
b.level = 6;
feed(p, b, 60, 2);
feed(p, b, 30, 1);
assert.equal(p.target, 60);
feed(p, b, 30, 4);
assert.equal(p.target, 30);
const capped = feed(p, b, 60, 12);
assert.equal(p.target, 30);
assert.equal(capped.frames, 360);
feed(p, b, 60, 10);
assert.equal(p.target, 60);
feed(p, b, 30, 5);
assert.equal(p.target, 30);
assert.equal(p.retry, 32);
p.set('nativa');
feed(p, b, 120, 1, false);
feed(p, b, 120, 3);
assert.equal(p.target, 120);
feed(p, b, 60, 4);
assert.equal(p.target, 60);
p.set('30');
feed(p, b, 60, 3);
assert.ok(p.draw(p.previous + 120000, true, b));
assert.equal(p.target, 30);
assert.equal(p.elapsed, 0);
console.log('Cadencia · 12 combinaciones de pantalla y tope, pausas, carga sostenida y recuperación.');

// En un ordenador con GPU, Automática toma la cadencia entera más baja que
// no baja de 60. Sin GPU dedicada (wide falso) se queda como arriba.
const wide = (mode = 'auto') => {
  const pacer = new FramePacer(mode);
  pacer.wide = true;
  pacer.set(mode);
  return pacer;
};
for (const [hz, fps] of [
  [48, 48],
  [60, 60],
  [75, 75],
  [90, 90],
  [100, 100],
  [120, 60],
  [144, 72],
  [165, 82.5],
  [240, 60],
]) {
  const pacer = wide();
  const budget = new FrameBudget(false);
  feed(pacer, budget, hz, 2, false);
  const { frames, max, min } = feed(pacer, budget, hz, 5);
  assert.equal(pacer.target, fps, hz + ' Hz');
  assert.equal(budget.target, fps);
  assert.ok(Math.abs(frames - fps * 5) <= 1, hz + ' Hz: ' + frames);
  assert.ok(max - min < 0.1);
}
// Si el presupuesto tiene que dejar Alta, más imágenes no compensan.
{
  const pacer = wide();
  const budget = new FrameBudget(false);
  feed(pacer, budget, 90, 1, false);
  feed(pacer, budget, 90, 2);
  assert.equal(pacer.target, 90);
  budget.level = 3;
  feed(pacer, budget, 90, 1.5);
  assert.equal(pacer.target, 45);
  // Con Alta recuperada, se vuelve a probar 90 tras la espera habitual.
  budget.level = 0;
  feed(pacer, budget, 90, 12);
  assert.equal(pacer.target, 45);
  feed(pacer, budget, 90, 8);
  assert.equal(pacer.target, 90);
  assert.ok(pacer.test);
}
// Nativa y Automática bajan un divisor cada vez: 144, 72 y después 48.
for (const mode of ['nativa', 'auto']) {
  const pacer = mode === 'auto' ? wide() : new FramePacer('nativa');
  const budget = new FrameBudget(false);
  feed(pacer, budget, 144, 1, false);
  feed(pacer, budget, 144, 2);
  assert.equal(pacer.target, mode === 'auto' ? 72 : 144);
  if (mode === 'nativa') {
    feed(pacer, budget, 40, 3);
    assert.equal(pacer.refresh, 144);
    assert.equal(pacer.target, 72);
  }
  feed(pacer, budget, 40, 3);
  assert.equal(pacer.target, 48);
  // Sin el último nivel del presupuesto, 48 se mantiene.
  feed(pacer, budget, 40, 4);
  assert.equal(pacer.target, 48);
  // Y se recupera paso a paso.
  feed(pacer, budget, 144, 20);
  assert.equal(pacer.target, 72);
  if (mode === 'nativa') {
    feed(pacer, budget, 144, 40);
    assert.equal(pacer.target, 144);
  }
}
// La calidad Baja y el teléfono no pasan de 60.
{
  const pacer = new FramePacer('auto');
  feed(pacer, new FrameBudget(true), 90, 2, false);
  assert.equal(pacer.target, 45);
}
console.log('Cadencia de escritorio · 9 pantallas, retirada sin Alta y descenso de un divisor.');

// El cambio de malla táctil se reserva para una nueva salida. El ajuste
// no puede activarse por pausar, hacer una foto o iniciar en 30 FPS.
for (const kind of ['short', 'steady', 'saving', '30', 'pause', 'slow', 'countdown']) {
  const b = new FrameBudget(true);
  b.paced = true;
  b.direct(1100000);
  b.begin();
  const fps = kind === '30' ? 30 : 60;
  b.target = fps;
  const sample = (seconds, hz, start = false) => {
    for (let i = 0; i < seconds * hz; i++) b.sample(1 / hz, 1100000, start);
  };
  sample(kind === 'short' ? 12 : 20, fps, kind === 'countdown');
  if (kind === 'pause') b.begin();
  assert.equal(b.level, 3);
  if (kind === 'slow') sample(1.2, 45);
  const allow = kind === 'steady' || kind === 'pause';
  assert.equal(b.nextRun(kind === 'saving'), allow, kind);
  if (!allow) continue;
  assert.equal(b.level, 2);
  b.begin();
  sample(3, 60, true);
  assert.equal(b.level, 2);
  sample(3, 28);
  assert.ok(b.level >= 3);
  sample(70, 60);
  assert.equal(b.level, 3);
  assert.equal(b.nextRun(), false);
}
console.log('Calidad táctil · alta sostenida sólo al salir otra vez, ahorro y retirada sin oscilación.');
