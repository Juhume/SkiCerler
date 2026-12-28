import fs from 'node:fs';
import { strict as assert } from 'node:assert';
import { Box3, Vector3, Raycaster } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { validateBytes } from 'gltf-validator';

const data = fs.readFileSync(new URL('../modelos/Cerler-terreno.glb', import.meta.url));
const report = await validateBytes(new Uint8Array(data));
assert.equal(report.issues.numErrors, 0, JSON.stringify(report.issues));
assert.equal(report.issues.numWarnings, 0, JSON.stringify(report.issues));
const info = await new GLTFLoader().parseAsync(
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  ''
);
const mesh = info.scene.children[0];
assert.ok(mesh.isMesh);
const dim = new Box3().setFromObject(mesh).getSize(new Vector3());
assert.equal(dim.x, 8000);
assert.equal(dim.z, 6500);
assert.ok(dim.y > 1640);
const samples = [
  [-2241.01, 851.86, 2367.8],
  [-2090.15, -294.28, 1995.5],
  [-1182, 2161, 2619],
  [-2333, -2635, 1503],
];
for (const [x, z, height] of samples) {
  const r = new Raycaster(new Vector3(x, 4000, z), new Vector3(0, -1, 0));
  const hits = r.intersectObject(mesh);
  assert.ok(hits.length > 0);
  const hit = hits[0];
  assert.ok(Math.abs(hit.point.y - height) < 2.5);
  assert.ok(hit.face.normal.y > 0);
}
console.log(
  'GLB conforme. Vuelo IGN, extensión 8000 × 6500 m, normales hacia arriba y 4 intersecciones reales con Three.js.'
);
console.log(
  mesh.geometry.attributes.position.count,
  'vértices,',
  mesh.geometry.index.count / 3,
  'triángulos.'
);
