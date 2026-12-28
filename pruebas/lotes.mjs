import assert from 'node:assert/strict';
import { MeshBasicMaterial, Scene } from 'three';
import { TerrainBatches } from '../fuentes/lotes.js';
import { gridIndices } from '../fuentes/relieve.js';
import { DistantTrees } from '../fuentes/mallas.js';

// Las caras de cada bloque deben conservar la misma topología después de
// cambiar de cámara, cargar un recorte más fino o reutilizar un grupo.
const scene = new Scene();
const batches = new TerrainBatches(scene, new MeshBasicMaterial());
let id = 0;
function block(cells) {
  const size = (cells + 1) ** 2 * 7;
  const out = new Float32Array(size);
  const a = ++id;
  for (let j = 0; j < size; j += 7) {
    out[j] = a;
    out[j + 1] = 1700.5 + a / 4;
    out[j + 2] = j;
    out[j + 3] = 0.006;
    out[j + 4] = -0.07;
    out[j + 5] = 0.27;
    out[j + 6] = 2;
  }
  return { out };
}
function check(cells, visible, expected) {
  const report = batches.update(cells, visible);
  if (expected !== undefined) assert.equal(report.changed, expected);
  assert.equal(new Set(batches.slots).size, visible.length);
  assert.equal(batches.slots.length, visible.length);
  for (const p of visible) assert.equal(batches.slots[p.slot], p);
  const { capacity, floats } = batches.pattern;
  const index = gridIndices(cells);
  const drawn = scene.children.filter((m) => m.visible);
  assert.equal(drawn.length, report.draws);
  assert.equal(drawn.length, Math.ceil(visible.length / capacity));
  let i = 0;
  for (const mesh of drawn) {
    const { index: indices, drawRange: range, attributes } = mesh.geometry;
    const stream = attributes.position.data;
    const count = Math.min(capacity, visible.length - i);
    assert.equal(range.count, index.length * count);
    assert.equal(attributes.relief.data, stream);
    for (let n = 0; n < count; n++, i++) {
      const start = n * floats;
      assert.deepEqual(stream.array.subarray(start, start + floats), batches.slots[i].out);
      for (let j = 0; j < index.length; j++) {
        const actual = indices.array[n * index.length + j];
        if (actual === 65535 || actual !== index[j] + start / 7) assert.fail('Cambia una cara del terreno');
      }
    }
    stream.onUploadCallback();
    assert.equal(stream.updateRanges.length, 0);
  }
  assert.equal(i, visible.length);
}
for (const cells of [16, 32, 64, 16]) {
  const n = Math.floor(65535 / (cells + 1) ** 2);
  const blocks = Array.from({ length: 2 * n + 3 }, () => block(cells));
  check(cells, blocks, blocks.length);
  blocks.reverse();
  check(cells, blocks, 0);
  blocks.splice(3, 1, block(cells));
  check(cells, blocks, 1);
  check(cells, blocks.slice(2, n + 2));
  check(cells, blocks.slice(2, n + 2), 0);
  check(cells, []);
  check(cells, blocks, blocks.length);
}
for (let i = 0; i < 48; i++) batches.update(16, []);
assert.ok(scene.children.length <= 1);
console.log('WebGL · topología, invalidación, orden y reutilización de lotes de terreno');

const trees = new DistantTrees({ scene: new Scene(), print: { uniforms: {} } }, 32);
const sector = (n, v) => new Float32Array(n * 8).fill(v);
const a = sector(3, 3),
  b = sector(6, 5),
  c = sector(7, 8),
  d = sector(7, 11);
function frame(revision, arrays, range) {
  const { stream } = trees,
    before = stream.version;
  trees.start(85, 555, 1200, revision);
  for (const block of arrays) trees.add(block);
  trees.finish();
  assert.equal(stream.version - before, range ? 1 : 0);
  assert.equal(trees.mesh.visible, !!arrays.length);
  if (range) {
    assert.deepEqual(
      stream.updateRanges.map(({ start, count }) => [start, count]),
      [range]
    );
  }
  const all = arrays.flatMap((s) => Array.from(s));
  assert.deepEqual(Array.from(stream.array.subarray(0, trees.used * 8)), all);
  if (arrays.length) assert.equal(trees.mesh.geometry.instanceCount, all.length / 8);
  stream.onUploadCallback();
}
frame(1, [a, b, c], [0, 128]);
frame(1, [a, b, c], null);
frame(1, [a, b, d], [72, 56]);
frame(1, [a, b], null);
frame(1, [a, c, b], [24, 104]);
a[1] = 2122;
frame(2, [a, c, b], [0, 128]);
frame(2, [], null);
frame(2, [b], [0, 48]);
console.log('WebGL · sectores estables del bosque, cambios de orden y recarga de las cotas');
