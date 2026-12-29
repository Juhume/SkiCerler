import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3, Matrix4, PerspectiveCamera, Frustum, Scene } from 'three';
import { SeatedRider } from '../fuentes/visitantes.js';
import { Batches, Model, intersectsInstance } from '../fuentes/mallas.js';
import { Resort } from '../fuentes/estacion.js';
import { Forest } from '../fuentes/bosque.js';
import { Survey } from '../fuentes/dem.js';
import { ForestShadows } from '../fuentes/sombras_bosque.js';
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const forest = new Forest(get('copas'));
const dem = new Survey(get('ligero'));
const sun = new Vector3(0.66, 0.65, 0.42).normalize();
const u = {
  sun: { value: sun },
  canopyDepth: { value: null },
  canopyPixel: { value: 0 },
  canopyVP: { value: new Matrix4() },
};
let target = null,
  passes = 0;
const gpu = {
  getRenderTarget: () => target,
  setRenderTarget: (t) => {
    target = t;
  },
  clear() {
    assert.ok(target?.isWebGLRenderTarget);
  },
  render(scene, light) {
    assert.ok(scene.children[0].geometry.instanceCount > 0);
    assert.ok(light.isOrthographicCamera);
    passes++;
  },
};
const resort = { forest, dem, batches: { print: { uniforms: { designs: { value: null } } } }, revision: 1 };
const shade = new ForestShadows({ resort, gpu, u });
shade.setup();
assert.equal(u.canopyDepth.value, null, 'El mapa sin inicializar no debe llegar al material');
const p = new Vector3(-2312, 1682, -1813),
  cam = { position: p };
shade.draw(cam, true);
assert.equal(u.canopyDepth.value, shade.target.depthTexture);
assert.equal(passes, 1);
assert.equal(target, null);
assert.ok(shade.count > 25000);
const count = shade.count;
const uniforms = u.canopyVP.value.clone();
assert.ok(p.clone().applyMatrix4(uniforms).length() < 0.003);
const buf = shade.stream.array;
for (let i = 0; i < 8 * count; i += 8) {
  const base = dem.get(buf[i], buf[i + 2]);
  assert.ok(Math.abs(buf[i + 1] - base) < 0.00025);
  assert.ok(buf[i + 3] > 0 && buf[i + 7] >= 0 && buf[i + 7] <= 7);
}
p.x += 94;
shade.draw(cam, true);
assert.equal(passes, 1);
assert.ok(uniforms.equals(u.canopyVP.value));
p.x += 4;
shade.draw(cam, true);
assert.equal(passes, 2);
assert.ok(!uniforms.equals(u.canopyVP.value));
sun.set(-0.86, 0.373, 0.273).normalize();
shade.draw(cam, true);
assert.equal(passes, 3);
resort.revision++;
dem.pending.add(7);
shade.draw(cam, false);
assert.equal(passes, 3);
dem.pending.clear();
shade.draw(cam, false);
assert.equal(passes, 4);
p.set(10000, 5000, 10000);
shade.draw(cam, false);
assert.equal(passes, 4);
assert.equal(u.canopyPixel.value, 0);
p.set(-2312, 1682, -1813);
shade.draw(cam, false);
assert.equal(passes, 5);
assert.equal(shade.count, count);
assert.ok(u.canopyPixel.value > 0);
assert.equal(target, null);
console.log(
  'Sombra de la arboleda · ' +
    count +
    ' árboles, avance, cambio de sol, carga de terreno y salida del bosque'
);

// El descarte de copas se limita a las siluetas de la vista. La cámara
// del sol debe seguir leyendo las mismas celdas que quedan a la espalda.
const deepShadow = shade.stream.array.slice(0, 8 * count);
const camera = new PerspectiveCamera(65, 1.6, 0.15, 52000);
const v = new Vector3();
const draw = {
  ...resort,
  near: true,
  cpu: false,
  state: { skiing: true },
  batches: { scene: new Scene(), print: { uniforms: {} }, use: () => ({ add() {} }) },
  camera,
  view: camera.matrixWorldInverse.elements,
  tanX: 1 / camera.projectionMatrix.elements[0],
  tanY: 1 / camera.projectionMatrix.elements[5],
  distance: Resort.prototype.distance,
  hidden: Resort.prototype.hidden,
  stats: {},
};
draw.padX = Math.hypot(1, draw.tanX);
draw.padY = Math.hypot(1, draw.tanY);
let saved = 0;
const visited = new Set();
for (const quality of [0, 1, 2]) {
  const cap = [1140, 1750, 4270][quality];
  draw.quality = quality;
  for (let k = 0; k < 8; k++) {
    camera.position.copy(p);
    camera.lookAt(p.x + Math.sin(k), p.y - 0.15, p.z + Math.cos(k));
    camera.updateMatrixWorld(true);
    forest.place(draw);
    const remaining = new Set(forest.far.buffers);
    let total = 0;
    for (const cell of forest.cells) {
      const x = cell.x + 64,
        z = cell.z + 64;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 > (cap + 112) ** 2) continue;
      const d = draw.distance(x, cell.y + 5, z, 141, cap + 125);
      if (d < 0 || (d > 500 && draw.hidden(x, cell.y + 72, z))) continue;
      total += cell.end - cell.start;
      const { bounds, buffer } = cell;
      if (!visited.has(cell)) {
        visited.add(cell);
        for (let i = 0; i < buffer.length; i += 8) {
          const h = buffer[i + 3];
          const radius = h * 0.256 * Math.hypot(buffer[i + 4], buffer[i + 5]);
          assert.ok(cell.maxFactor >= 0.58 + Math.min(1, h * 0.032));
          for (const sign of [-1, 1]) {
            v.fromArray(buffer, i);
            v.x += sign * radius;
            v.z += sign * radius;
            v.y += -0.52 + (h + 0.52) * (sign < 0 ? -0.017 : 1.011);
            assert.ok(bounds.containsPoint(v));
          }
        }
      }
      if (!remaining.has(buffer)) {
        saved += cell.end - cell.start;
        assert.ok(!forest.frustum.intersectsBox(bounds) || bounds.distanceToPoint(p) >= cap);
      }
    }
    assert.equal(total, draw.stats.trees);
    assert.equal(forest.far.used, draw.stats.forestBatch);
    assert.ok(draw.stats.forestBatch <= total);
  }
}
assert.ok(saved > 0);
resort.revision++;
shade.draw(cam, false);
assert.equal(shade.count, count);
assert.ok(deepShadow.every((value, i) => value === shade.stream.array[i]));
console.log('Bosque · se omiten', saved, 'siluetas fuera de vista en 24 giros sin alterar las sombras');

// El centro de una pieza puede quedar fuera aunque el extremo de un cable,
// una silla inclinada o un poste alto sí alcance el mapa de sombras.
const clipped = new Float32Array(2 * 12);
const bounds = new Vector3(1, 2, 1);
const { planes } = new Frustum().setFromProjectionMatrix(new Matrix4());
clipped.set([1.98, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0]);
clipped.set([35, 40, 50, 1, 1, 0, 0, 1, 1, 0, 0, 0], 12);
assert.ok(intersectsInstance(clipped, 0, bounds, planes));
assert.ok(!intersectsInstance(clipped, 12, bounds, planes));
clipped[0] = 2.5;
assert.ok(!intersectsInstance(clipped, 0, bounds, planes));
clipped[6] = 2;
assert.ok(intersectsInstance(clipped, 0, bounds, planes));
clipped.set([0, 0, 3.8, 1, 1, 0, 0, 1, 0.6, -0.8, 0, 1.2]);
assert.ok(intersectsInstance(clipped, 0, bounds, planes));
clipped.set([0, 5, 0, 1, 1, 0, 0, 1, 1, -3, 0, 0]);
assert.ok(intersectsInstance(clipped, 0, bounds, planes));

Object.assign(u, {
  hasShade: { value: false },
  shadeVP: { value: new Matrix4() },
  shadePixel: { value: 0 },
  sceneryDepth: { value: null },
});
const view = new PerspectiveCamera(65, 1.6, 0.15, 52000);
view.position.set(-1800, 1900, -700);
const batches = new Batches({ gpu, u });
const create = () => {
  const m = new Model();
  m.box(0, 2, 0, 0.5, 4, 0.5, 0xeeeeee);
  return m;
};
const chair = batches.use('pasajero', () => new SeatedRider(), 1, true, true);
const clothing = chair.mesh.material;
chair.add(0, 0, 0);
const posts = batches.use('postes', create);
const cables = batches.use('cables', create);
posts.add(-1800, 1900, -701);
posts.add(1400, 1800, -2300);
cables.add(1400, 1800, -2250);
batches.finish();
let fail = false;
gpu.render = () => {
  assert.equal(chair.mesh.material, chair.model.rigging.shadow);
  assert.equal(chair.mesh.material.allowOverride, false);
  assert.equal(chair.mesh.material.uniforms.joints, clothing.uniforms.joints);
  assert.equal(posts.mesh.geometry.instanceCount, 1);
  assert.equal(cables.mesh.visible, false);
  if (fail) throw new Error('Interrupción de prueba');
};
for (fail of [false, true]) {
  if (fail) assert.throws(() => batches.shadow(view, true, true), /Interrupción de prueba/);
  else batches.shadow(view, true, true);
  assert.equal(chair.mesh.material, clothing);
  assert.equal(posts.mesh.geometry.instanceCount, 2);
  assert.equal(cables.mesh.visible, true);
  assert.equal(batches.scene.overrideMaterial, null);
  assert.equal(target, null);
}
console.log('Mapas de sombra · límites de los objetos y restauración del dibujo de color verificados');

// Lote mixto con ejemplares detrás de la cámara, delante y a ambos lados.
// El orden de los que contribuyen a la imagen se mantiene en las dos pasadas.
const trees = batches.use(
  'abeto',
  () => {
    const m = new Model();
    for (let i = 0; i < 50; i++) m.box(0, i * 0.1, 0, 0.45, 0.125, 0.45, 0x156524);
    return m;
  },
  2
);
for (const z of [-680, -725, -690, -732]) trees.hinge(-1800, 1900, z, 0, 0.08, 12);
trees.finish();
view.updateMatrixWorld(true);
const original = trees.arr.slice();
const report = batches.clip(view);
assert.ok(report.skipped >= 1200);
assert.equal(trees.mesh.geometry.instanceCount, 2);
assert.notEqual(trees.stream.array, trees.arr);
assert.equal(trees.stream.array[2], -725);
assert.equal(trees.stream.array[14], -732);
batches.restore();
assert.equal(trees.mesh.geometry.instanceCount, 4);
assert.equal(trees.stream.array, trees.arr);
assert.deepEqual(trees.arr, original);
view.rotateY(Math.PI);
view.updateMatrixWorld(true);
batches.clip(view);
assert.equal(trees.stream.array[2], -680);
assert.equal(trees.stream.array[14], -690);
batches.restore();
assert.equal(trees.mesh.geometry.instanceCount, 4);
assert.deepEqual(trees.arr, original);
console.log('Selección de instancias en ambos sentidos, orden y contenido del lote verificados');
