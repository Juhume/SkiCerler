import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3, Line3 } from 'three';
import { HaulRope } from '../fuentes/remontes.js';
import { Catalogue } from '../fuentes/taller.js';
import { Batches } from '../fuentes/mallas.js';
import { drawRollers, spinRollers } from '../fuentes/balancines.js';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const models = new Catalogue(read('sillas'));
const batches = new Batches({
  api: { memory: { buffer: new ArrayBuffer(12 * 2048 * 4) }, transforms: () => 0 },
});
const state = { seconds: 51.7823 },
  stats = {};
const w = { models, batches, state, stats };
const dt = 0.002;
const position = (key, i, x = 0, y = 0, z = 0) => {
  const t = batches.groups.get(key);
  assert.ok(t.used > i);
  const a = t.arr.subarray(i * 12);
  const depth = a[11] !== 0 ? y * a[11] + z * a[8] : z;
  return new Vector3(
    a[0] + a[4] * x + a[6] * depth,
    a[1] + a[8] * y + a[9] * z,
    a[2] + a[5] * x + a[7] * depth
  );
};

// Comprobar la banda de goma de la pieza exportada en lugar de suponer que
// una rueda nueva conserva el mismo radio o el ancho del canal anterior.
const mesh = models.get('rodillo'),
  radii = [];
for (let i = 0; i < mesh.data.length; i += 7) {
  const [x, y, z] = mesh.data.subarray(i, i + 3);
  if (Math.abs(Math.abs(x) - 0.034) < 0.0005) radii.push(Math.hypot(y, z));
}
assert.ok(radii.length >= 48);
assert.ok(radii.every((r) => Math.abs(r - 0.197) < 0.0006));
const radius = radii.reduce((s, n) => s + n, 0) / radii.length;
const near = (a, b) => assert.ok(a.distanceTo(b) < 0.0005, JSON.stringify([a, b]));
let count = 0,
  above = 0,
  worst = 0,
  fastest = 0;
for (const data of read('estacion').lifts.filter((l) => l.seats)) {
  const line = new HaulRope(data);
  for (const tower of line.supports.slice(1, -1)) {
    for (const g of batches.groups.values()) g.used = 0;
    const dynamic = [];
    drawRollers(w, tower, 4, dynamic, line.speed);
    spinRollers(w, dynamic);
    assert.equal(tower.trains.length, 2);
    assert.equal(batches.groups.get('rodillo').used, 12);
    const contact = [];
    for (const [j, t] of tower.trains.entries()) {
      const middle = line.spans[t.k];
      const side = middle.up ? 1 : -1;
      const base = position('balancines', j);
      near(
        base,
        new Vector3(
          tower.x + side * line.r * Math.cos(tower.yaw),
          tower.y,
          tower.z + side * line.r * Math.sin(tower.yaw)
        )
      );
      // El eje de unión apunta hacia el fuste, en subida y de vuelta.
      const pin = position('balancines', j, 0.33, -0.286);
      assert.ok(Math.abs(Math.hypot(pin.x - tower.x, pin.z - tower.z) - (line.r - 0.33)) < 0.021);
      for (const end of [0, 1]) {
        const index = j * 2 + end;
        near(position('biela-balancin', index), position('balancines', j, 0, -0.286));
        near(
          position('biela-balancin', index, 0, 0, 1.178),
          position('balancin-extremo', index, 0, -0.286)
        );
      }
      if (t.overhead) above++;
      const legs = line.spans.slice(t.k - 1, t.k + 2);
      assert.equal(t.overhead, legs[0].dy / legs[0].run < legs[2].dy / legs[2].run);
      for (const [pair, b] of legs.entries()) {
        const rope = new Line3(new Vector3().copy(b.p), new Vector3().copy(b));
        const forward = rope.delta(new Vector3()).normalize();
        const key = pair === 1 ? 'balancines' : 'balancin-extremo';
        const index = pair === 1 ? j : 2 * j + (pair === 2 ? 1 : 0);
        const axle = [position(key, index, 0, -0.222, -0.276), position(key, index, 0, -0.222, 0.276)];
        for (const n of [0, 1]) {
          const i = j * 6 + pair * 2 + n;
          const c = position('rodillo', i);
          const which = axle.length === 2 && axle[1].distanceTo(c) < axle[0].distanceTo(c) ? 1 : 0;
          near(c, axle.splice(which, 1)[0]);
          const u = rope.closestPointToPointParameter(c, false);
          assert.ok(u > 0 && u < 1);
          const radial = rope.at(u, new Vector3()).sub(c);
          const diff = Math.abs(radial.length() - radius - 0.025);
          worst = Math.max(worst, diff);
          assert.ok(diff < 0.00075);
          assert.equal(radial.y < 0, t.overhead);
          radial.normalize();
          contact.push({
            forward,
            y: radial.dot(position('rodillo', i, 0, 1).sub(c)),
            z: radial.dot(position('rodillo', i, 0, 0, 1).sub(c)),
          });
          count++;
        }
      }
    }
    const spinner = batches.groups.get('rodillo');
    const before = spinner.arr.slice(0, spinner.used * 12);
    spinner.used = 0;
    state.seconds += dt;
    spinRollers(w, dynamic);
    // El punto que tocaba el cable ha de desplazarse en su sentido y con
    // su velocidad lineal. Se incluye el retorno y el montaje invertido.
    for (const [i, p] of contact.entries()) {
      const displaced = position('rodillo', i, 0, radius * p.y, radius * p.z).sub(position('rodillo', i));
      const error = Math.abs(displaced.dot(p.forward) / dt - line.speed);
      fastest = Math.max(error, fastest);
      assert.ok(error < 0.012, data.name + ' · deslizamiento ' + error);
    }
    spinner.used = 0;
    state.seconds -= dt;
    spinRollers(w, dynamic);
    assert.deepEqual(spinner.arr.slice(0, spinner.used * 12), before);
  }
}
assert.equal(count, 1680);
assert.equal(above, 62);
assert.equal(stats.sheaves, count);
console.log(
  'Poleas ·',
  count,
  'rodillos,',
  above,
  'trenes invertidos. Desviación del radio nominal en mm',
  (worst * 1000).toFixed(3),
  'y de velocidad en m/s',
  fastest.toFixed(4)
);
