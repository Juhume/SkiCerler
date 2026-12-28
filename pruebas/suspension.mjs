import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Euler, Vector3 } from 'three';
import { Model, Batches } from '../fuentes/mallas.js';
import { HaulRope } from '../fuentes/remontes.js';
import { Suspension, anchor } from '../fuentes/suspension.js';

const { lifts } = JSON.parse(readFileSync(new URL('../datos/estacion.json', import.meta.url)));
const batch = new Batches({
  api: { memory: { buffer: new ArrayBuffer(12 * 2048 * 4) }, transforms: () => 0 },
});
const group = batch.use('asiento', () => {
  const m = new Model();
  m.box(0, 0, 0, 1, 1, 1, 0xdddddd);
  return m;
});

// El cálculo de cámara y los búferes de WebGL y WebAssembly han de describir
// el mismo cuerpo rígido. Incluir pasajeros con escalas distintas en X y Z.
function rigid(p, offset, width, depth, bar = 0) {
  group.used = 0;
  const [a, b, c] = anchor(p, ...offset);
  group.hinge(a, b, c, p.yaw, p.pitch + bar, 2, width, depth);
  const k = group.arr;
  for (const [x, y, z] of [
    [0.2675, 0.59, -0.3],
    [-0.21, -0.35, 0.105],
    [0, 0, 0],
  ]) {
    const t = k[11] !== 0 ? y * k[11] + z * k[8] : z;
    const gpu = new Vector3(
      k[0] + x * k[4] + t * k[6],
      k[1] + y * k[8] + z * k[9],
      k[2] + x * k[5] + t * k[7]
    );
    const expected = new Vector3(x * width, y, z * depth)
      .applyEuler(new Euler(bar, 0, 0))
      .add(new Vector3(...offset))
      .applyEuler(new Euler(p.pitch, -p.yaw, 0, 'YXZ'))
      .add(p);
    assert.ok(gpu.distanceTo(expected) < 0.0003, 'Deslizamiento respecto a la suspensión');
  }
}
let count = 0;
let maxPitch = 0;
for (const data of lifts.filter((l) => l.seats)) {
  const line = new HaulRope(data);
  const { angle } = line.suspension;
  let peak = 0;
  assert.equal(line.position(line.mount).pitch, 0);
  assert.equal(line.position(line.release).pitch, 0);
  for (const [j, b] of line.spans.entries()) {
    if (b.turn) assert.equal(line.point(b, 0.5).pitch, 0);
    const next = line.spans[(j + 1) % line.spans.length];
    assert.ok(Math.abs(line.point(b, 1).pitch - line.point(next, 0).pitch) < 1e-9);
  }
  for (let i = 1; i < angle.length; i++) {
    peak = Math.max(peak, Math.abs(angle[i]));
    assert.ok(Math.abs(angle[i] - angle[i - 1]) < 0.0045);
    if (!(i % 27)) {
      const p = line.position(i / line.suspension.scale);
      rigid(p, [0, 0, 0], 1, 1);
      rigid(p, [0, -2.173, 0.245], 1, 1, 1.02);
      rigid(p, [0.8025, -3.151, -0.079], 0.91, 0.97);
      count++;
    }
  }
  assert.ok(peak > 0.005 && peak < 0.041, data.name);
  maxPitch = Math.max(peak, maxPitch);
}
// Sin variaciones de velocidad o pendiente no hay excitación. Acelerar
// desplaza la bancada hacia atrás. Después se disipa la oscilación.
const track = (run) =>
  new Suspension({
    travel: 110,
    speed: 2.5,
    spans: [
      { progress: 0, interval: 10, until: 10, run: 10, fromStation: 20, toStation: 20 },
      { progress: 10, interval: 100, until: 110, run, fromStation: 20, toStation: 20 },
    ],
  });
assert.ok(track(100).angle.every((x) => x === 0));
assert.ok(track(90).at(11) > 0.001 && track(110).at(11) < -0.001 && Math.abs(track(90).at(86)) < 1e-6);
console.log(
  'Suspensiones · ' + count + ' colocaciones en 9 líneas. Giro máximo en grados',
  ((maxPitch * 180) / Math.PI).toFixed(2)
);
