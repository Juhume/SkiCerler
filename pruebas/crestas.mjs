import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera } from 'three';
import { Ground } from '../fuentes/relieve.js';
import { RidgeHorizon } from '../fuentes/crestas.js';
import { Survey } from '../fuentes/dem.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';

const c = 16;
const synthetic = (x, z, alt) => {
  const out = new Float32Array(7 * (c + 1) ** 2);
  for (let i = 1; i < out.length; i += 7) out[i] = alt;
  return { x, z, lo: alt, hi: alt, out, step: 1 };
};
const ridge = new RidgeHorizon();
const eye = { x: 0, y: 100, z: 0 };
for (const sign of [-1, 1]) {
  const tile = (d, y) => synthetic(sign * d - 8, -8, y);
  const stack = [tile(136, 103), tile(48, 110)];
  assert.equal(ridge.select(stack, c, eye, 1.6), 1);
  assert.equal(stack[0].lo, 110);
  assert.equal(ridge.select([tile(136, 150), tile(48, 110)], c, eye, 1.6), 0);
  assert.equal(ridge.select([tile(136, 112), tile(278, 265)], c, eye, 1.6), 0);
  // El perfil del padre cae por debajo del observador en la cresta.
  const sink = tile(48, 110);
  sink.out[7 * ((c / 2) * (c + 1) + c / 2) + 5] = -20;
  assert.equal(ridge.select([tile(136, 103), sink], c, eye, 1.6), 0);
  // El recinto de reutilización da visibilidad al desplazarse 1,6 m.
  const thin = tile(48, 110);
  thin.z += 5;
  assert.equal(ridge.select([tile(136, 103), thin], c, eye, 1.6), 0);
}

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const survey = new Survey(get('ligero'));
const { paths } = get('referencias'),
  snow = get('circuitos');
const camera = new PerspectiveCamera(65, 1.778, 0.1, 54000);
let total = 0,
  hidden = 0,
  scenes = 0;
const times = [];
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  survey.snow = course.snow;
  for (const [cells, range] of [
    [16, 96],
    [32, 158],
  ]) {
    const ground = new Ground(survey, cells, range);
    ground.occlusion = false;
    for (const fraction of [0.14, 0.58, 0.84]) {
      const p = course.at(course.length * fraction);
      camera.position.set(p.x, survey.get(p.x, p.z) + 1.62, p.z);
      const ahead = course.at(course.length * fraction + 21);
      camera.lookAt(ahead.x, survey.get(ahead.x, ahead.z) + 0.9, ahead.z);
      camera.updateMatrixWorld(true);
      const all = ground.update(camera, true);
      total += all.length;
      const blocks = all.slice();
      const t = performance.now();
      const drop = ridge.select(blocks, cells, camera.position, ground.envelope.travel);
      times.push(performance.now() - t);
      hidden += drop;
      scenes++;
      const kept = new Set(blocks);
      for (const patch of all)
        if (!kept.has(patch)) {
          const r = (patch.step * cells) / 2;
          assert.ok(
            Math.max(Math.abs(patch.x + 0.25 + r - p.x), Math.abs(patch.z + 0.25 + r - p.z)) - r >= 64
          );
        }
      if (process.argv.includes('--medir'))
        console.log(def.slug, cells, fraction, all.length, drop, times.at(-1).toFixed(3));
    }
  }
}
assert.ok(hidden > 0);
console.log(
  'Crestas ·',
  scenes,
  'vistas,',
  hidden,
  'de',
  total,
  'bloques ocultos; coste p50',
  times.sort((a, b) => a - b)[times.length / 2].toFixed(3),
  'ms.'
);
