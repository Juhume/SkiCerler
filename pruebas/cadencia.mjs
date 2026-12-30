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
