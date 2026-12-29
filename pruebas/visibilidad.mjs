import assert from 'node:assert/strict';
import { Vector3, Matrix4, Frustum, PerspectiveCamera } from 'three';
import { ViewEnvelope } from '../fuentes/visibilidad.js';
import { Ground } from '../fuentes/relieve.js';

// Muestrear todas las esquinas de la vista, incluida la distancia lejana.
// Unas décimas de grado de cambio de focal también deben caber en el margen.
let corners = 0;
for (const aspect of [390 / 844, 1, 16 / 10, 844 / 390, 32 / 9]) {
  for (const fov of [31, 57, 78]) {
    const camera = new PerspectiveCamera(fov, aspect, 0.1, 31000);
    camera.position.set(-1060, 2488, 859);
    camera.rotation.set(-0.15, 2.1, 0.41);
    camera.updateMatrixWorld();
    const cache = new ViewEnvelope();
    cache.capture(camera, true);
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    cache.expand(frustum);
    const test = new Vector3();
    for (let i = 0; i < 80; i++) {
      const cam = camera.clone();
      const direction = new Vector3(Math.sin(i * 5), Math.cos(i * 7), Math.cos(i)).normalize();
      cam.position.addScaledVector(direction, 1.59);
      cam.rotateOnAxis(direction, 0.024);
      cam.fov += 0.015;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      assert.ok(cache.contains(cam));
      for (const z of [-1, 0, 0.99, 1])
        for (const x of [-1, 1])
          for (const y of [-1, 1]) {
            test.set(x, y, z).unproject(cam);
            assert.ok(frustum.containsPoint(test), 'Se ha omitido una esquina del encuadre');
            corners++;
          }
    }
    const cut = camera.clone();
    cut.rotateY(0.028);
    assert.ok(!cache.contains(cut));
    assert.ok(!cache.contains(camera, 1.61));
    cut.copy(camera);
    cut.setViewOffset(1200, 600, 0, 0, 600, 600);
    assert.ok(!cache.contains(cut));
    cache.capture(cut, true);
    assert.ok(!cache.active);
    cache.capture(camera, false);
    assert.ok(!cache.contains(camera));
  }
}

const dem = {
  tiles: new Map(),
  grid: () => ({ n: 1, extent: 0, step: 4, h: [2080] }),
  get: () => 2080,
  base: () => 2080,
  detailed: false,
  revision: 1,
};
const ground = new Ground(dem, 16, 71, 16);
const cam = new PerspectiveCamera(66, 16 / 9, 0.1, 31000);
cam.position.set(145, 2085, 6);
cam.rotateX(-0.3);
const frame = (reuse, live = true) => {
  cam.updateMatrixWorld();
  const blocks = ground.update(cam, live);
  assert.ok(blocks.length > 10);
  assert.equal(ground.reused, reuse);
  if (reuse) assert.equal(ground.generated, 0);
};
frame(false);
cam.position.x += 0.9;
frame(true);
cam.position.x += 1;
frame(false);
dem.revision++;
frame(false);
frame(true);
ground.range++;
frame(false);
dem.detailed = true;
frame(false);
dem.snow = { intersects: () => false };
frame(false);
frame(true);
// La caché no debe mantener viva la matriz de una bajada al salir de ella.
dem.snow = { tag: Symbol(), intersects: () => false };
frame(false);
assert.equal(ground.envelope.snow, dem.snow.tag);
frame(true);
dem.snow = { ...dem.snow, tag: Symbol() };
frame(false);
frame(true);
frame(false, false);
frame(false);
ground.dispose();
frame(false);
console.log(
  'Visibilidad ·',
  corners,
  'esquinas, desde móvil vertical hasta pantalla 32:9. Cambios de malla, nieve y cámara correctos.'
);
