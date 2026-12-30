import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Survey } from '../fuentes/dem.js';
import { Ground } from '../fuentes/relieve.js';
import { PreparedSnow, Course } from '../fuentes/pista.js';

// Comparar con un vaciado completo, incluida la franja de normales y la
// interpolación entre anillos. Son las mismas tres rejillas que en la web.
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const initial = get('ligero'),
  detail = get('niveles');
const light = new Survey(initial);
globalThis.window = {};
const core = new Survey(get('ligero'));
await core.upgrade(detail.slice(0, 1));
const valley = Object.assign(Object.create(core), { grids: core.grids.slice() });
await valley.upgrade(detail.slice(1));
delete globalThis.window;
const ski = get('circuitos'),
  { paths } = get('referencias');
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const stats = {};
const camera = new PerspectiveCamera(65, 1, 0.1, 54000);
function verify(label, a, b, cells, range) {
  const view = new Ground(a, cells, range);
  view.update(camera, true);
  view.dem = b;
  view.upgrade(a === light, b === valley);
  const expected = new Ground(b, cells, range);
  const before = expected.update(camera, true);
  const after = view.update(camera, true);
  assert.equal(after.length, before.length);
  for (const [k, v] of view.pool) {
    const expectedPatch = expected.pool.get(k);
    if (!expectedPatch) continue;
    assert.equal(v.mask, expectedPatch.mask);
    assert.ok(
      bytes(v.out).equals(bytes(expectedPatch.out)),
      label + ' bloque ' + k + ' en ' + [v.x, v.z, v.step]
    );
  }
  const keys = new Map();
  for (const [k, v] of expected.pool) keys.set(v, k);
  for (const [i, p] of after.entries()) assert.equal(p, view.pool.get(keys.get(before[i])));
  const row = (stats[label] ??= { created: 0, needed: 0, views: 0, reusedBytes: 0 });
  row.created += expected.generated;
  row.needed += view.generated;
  row.views++;
  row.reusedBytes += (expected.generated - view.generated) * (cells + 1) ** 2 * 7 * 4;
}
for (const def of CIRCUITS) {
  const snow = new PreparedSnow(ski[def.id]);
  const course = new Course(paths, snow, def);
  for (const dem of [light, core, valley]) dem.snow = snow;
  for (const [fraction, cells, range, aspect] of [
    [0.013, 16, 96, 390 / 844],
    [0.51, 32, 232, 16 / 9],
    [0.95, 16, 71, 16 / 9],
  ]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const p = course.at(fraction * course.length);
    const q = course.at(p.d + 10);
    camera.position.set(p.x, p.y + 1.65, p.z);
    camera.lookAt(q.x, q.y + 0.7, q.z);
    camera.updateMatrixWorld(true);
    verify('núcleo', light, core, cells, range);
    verify('periferia', core, valley, cells, range);
    verify('completo', light, valley, cells, range);
  }
}
for (const dem of [light, core, valley]) dem.snow = null;
for (const d of [4096, 4450, 8192, -4048, -6530]) {
  const h = core.get(d, 0);
  camera.position.set(d, h + 42, 0);
  camera.lookAt(d - 50, h, 32);
  camera.updateMatrixWorld(true);
  verify('núcleo', light, core, 16, 96);
  verify('periferia', core, valley, 16, 96);
}
for (const [label, row] of Object.entries(stats)) {
  assert.ok(row.created > row.needed && row.needed > 0);
  console.log('Actualización', label, row);
}
