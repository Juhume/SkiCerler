import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector4 } from 'three';
import { SeatedRider, jackets } from '../fuentes/visitantes.js';
import { Athlete, Silhouette } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { Sports } from '../fuentes/deporte.js';
import { CharacterShadows } from '../fuentes/sombras.js';
import { LIGHTS } from '../fuentes/luz.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Rig } from '../fuentes/camara.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { conjunto } from '../fuentes/coleccion.js';

// Referencia independiente de la GPU. El lote optimizado reúne al principio
// las piezas deformables y después cada pieza rígida. Reconstruimos el orden
// de la malla de CPU para contrastar todos sus índices, normales y materiales.
class CapturedRig extends RiderRig {
  begin() {
    super.begin();
    this.starts = [];
    this.rigid = 0;
    this.fixedIndices = 0;
  }
  place(body, part, ...transform) {
    this.starts.push([body.n + this.rigid, body.j + this.fixedIndices]);
    this.rigid += body.compact ? part.coarse[0] : part.count;
    this.fixedIndices += body.compact ? part.coarse[1] : part.index.length;
    return super.place(body, part, ...transform);
  }
  remap(length, base, field, offset) {
    const result = new Uint32Array(length);
    let at = 0,
      local = 0;
    for (let i = 0; i < this.parts.length; i++) {
      while (at < this.starts[i][offset]) result[local++] = at++;
      const amount = field(this.parts[i]);
      for (let j = 0; j < amount; j++) result[base++] = at++;
    }
    while (at < length) result[local++] = at++;
    return result;
  }
}
const pack = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const def = CIRCUITS[0];
const course = new Course(pack('referencias').paths, new PreparedSnow(pack('circuitos')[def.id]), def);
const snow = new Rig({ get: (x, z) => course.snow.height(x, z) });
snow.resize(1360, 800);
const run = new SkiRun(course, 'libre');
const cpu = new Athlete(),
  gpu = new Athlete();
cpu.enableMaterials();
gpu.enableMaterials();
gpu.rigging = new CapturedRig(gpu);
let error = 0,
  normal = 0,
  cached = 0,
  count = 0;
function verify(cpu, gpu) {
  const rig = gpu.rigging;
  assert.equal(cpu.n, gpu.n);
  assert.equal(cpu.j, gpu.j);
  assert.ok(rig.count > 0);
  if (rig.upload === rig.base) cached++;
  const vs = rig.remap(gpu.n, rig.base, (p) => (gpu.compact ? p.coarse[0] : p.count), 0);
  const idx = rig.remap(gpu.j, rig.start, (p) => (gpu.compact ? p.coarse[1] : p.index.length), 1);
  for (let j = 0; j < gpu.j; j++) {
    if (vs[gpu.index[j]] !== cpu.index[idx[j]]) assert.fail('Los triángulos del equipo han cambiado');
  }
  const a = rig.matrices,
    o = rig.origin.toArray();
  for (let j = 0; j < gpu.n; j++) {
    const m = 16 * rig.segment.array[j],
      from = j * 7,
      to = vs[j] * 7;
    const p = gpu.data,
      t = gpu.appearance;
    const offset = m && a[m+3]<0 ? Math.max(0, p[from+1]+a[m+3]) : 0;
    const x = p[from] + offset*a[m+7], z = p[from+2]+offset*a[m+11];
    const ny = t[from+1] - (offset ? (a[m+7]*t[from] + a[m+11]*t[from+2]) : 0);
    for (let k = 0; k < 3; k++) {
      const pos = !m
        ? p[from + k]
        : o[k] +
          a[m + k] * x +
          a[m + 4 + k] * p[from + 1] +
          a[m + 8 + k] * z +
          a[m + 12 + k];
      const n = !m
        ? t[from + k]
        : a[m + k] * t[from] + a[m + 4 + k] * ny * a[m + 15] + a[m + 8 + k] * t[from + 2];
      error = Math.max(error, Math.abs(cpu.data[to + k] - pos));
      // Las superficies con acabado -2 emplean la normal geométrica de la cara.
      if (cpu.appearance[to + 3] > -1.5) normal = Math.max(normal, Math.abs(cpu.appearance[to + k] - n));
    }
    for (let k = 3; k < 7; k++) {
      if (cpu.data[to + k] !== p[from + k] || cpu.appearance[to + k] !== t[from + k])
        assert.fail('El material o el patrón cambió al articular la malla');
    }
  }
  count += gpu.n;
}
for (const [d, travel, buttons] of [
  [8, 5, { tuck: true }],
  [course.length * 0.38, 19, { steer: 0.82 }],
  [def.jumpAt, 16, { jump: true }],
  [course.length * 0.65, 23, { brake: true, steer: -0.75 }],
]) {
  run.reset();
  run.place(d, travel);
  for (const [i, chase] of [true, true, false, false, true, true, true].entries()) {
    run.advance(0.07, buttons);
    snow.ski(run, 0.07, chase, !i);
    for (const rider of [cpu, gpu]) {
      rider.filter = i === 5 ? 1 : 0;
      rider.pose(run, chase, snow.cam);
    }
    verify(cpu, gpu);
  }
}
// Cambio de ropa, movimiento del cable, barra y punto de vista. La
// geometría compacta se usa al sentarse y la completa al quedar a bordo.
const passenger = new SeatedRider(),
  seated = new SeatedRider();
passenger.enableMaterials();
seated.enableMaterials();
seated.rigging = new CapturedRig(seated);
const scene = { state: { seconds: 0 }, camera: snow.cam, renderer: { lighting: cpu.lighting } };
for (let i = 0; i < jackets.length; i++) {
  for (const [j, amount] of [0, 0.5, 1, 1, 1, 1, 0.472].entries()) {
    scene.state.seconds = i * 6.3 + j * 0.063;
    for (const rider of [passenger, seated]) {
      rider.ride(
        scene,
        i,
        j === 4,
        -1821.24,
        1932.24 + j * 0.06,
        78.9 + j * 0.17,
        1.497,
        j > 3 ? 0.02 : 2.606,
        amount,
        0.12 * Math.cos(j)
      );
    }
    verify(passenger, seated);
    if (j === 3) assert.equal(seated.rigging.upload, seated.rigging.base);
  }
}
assert.ok(cached >= 8, 'La segunda postura de cada cámara debe reutilizar la ropa');
assert.ok(error < 0.00031, 'Desajuste en metros ' + error);
assert.ok(normal < 0.000003, 'Desajuste de normales ' + normal);
console.log(
  count + ' vértices articulados comprobados, desviación máxima ' + (error * 1000).toFixed(3) + ' mm'
);

// Hacer pasar el mismo instante por las dos cámaras de Sports. La malla de
// luz (incluidas las manos sin estabilizar) debe ser idéntica a la de foto.
const u = {
  sun: { value: LIGHTS[0].sun.clone() },
  detailLevel: { value: 1 },
  descent: { value: true },
  bootA: { value: new Vector4() },
  bootB: { value: new Vector4() },
};
let target = null,
  passes = 0,
  interrupt = false;
const render = {
  u,
  lighting: LIGHTS[0],
  raceLine() {},
  // La pancarta de meta toma su dibujo del atlas de rótulos de la estación.
  resort: {
    cards: { tiles: new Map([['meta', [0, 0, 1024, 128]]]) },
    batches: { material: { uniforms: { designs: { value: null } } } },
  },
  gpu: {
    getRenderTarget: () => target,
    setRenderTarget: (t) => {
      target = t;
    },
    clear(color, depth, stencil) {
      assert.deepEqual([color, depth, stencil], [false, true, false]);
    },
    render(scene, cam) {
      const mesh = scene.children[0];
      assert.ok(cam.isOrthographicCamera);
      assert.equal(mesh.geometry, player.geo);
      assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: player.j });
      assert.equal(mesh.material.uniforms.joints.value, rig.matrices);
      assert.equal(mesh.material.colorWrite, false);
      if (interrupt) throw Error('Sombra interrumpida');
      passes++;
    },
  },
  rider(s, body) {
    this.body = body;
  },
};
const shadows = new CharacterShadows(render);
globalThis.document = { getElementById: () => null };
const sports = new Sports(render, { getContext: () => null }, course, snow);
delete globalThis.document;
const { player } = sports,
  rig = player.rigging;
// Las dos cámaras de WebGL comparten guante anatómico y giro de muñeca.
// La vía ligera se comprueba por separado contra su silueta de WebAssembly.
const foreground = new Athlete(false, true);
foreground.anticipate = true;
foreground.enableMaterials();
foreground.rigging = new RiderRig(foreground);
const near = new Athlete(),
  whole = new Athlete();
near.anticipate = whole.anticipate = near.castShadow = true;
near.mask = new Silhouette();
const reference = new Silhouette();
const {instance}=await WebAssembly.instantiate(readFileSync(new URL('../datos/raster.wasm',import.meta.url)));
const nativeMask=Silhouette.fromWasm(instance.exports);
let divergence = 0;
for (const [i, light] of LIGHTS.entries()) {
  const choice = conjunto(['', 'bruma', 'duna', 'arista'][i]);
  player.equip(choice);
  foreground.equip(choice);
  run.reset();
  run.place(43, 16);
  run.advance(0.19, [{ steer: -1 }, { tuck: true }, { brake: true }, { steer: 0.9 }][i]);
  const pose = run.visiblePose();
  if (i === 3) Object.assign(pose, { airborne: true, airTurn: 0.31, height: 0.78, y: pose.y + 0.78 });
  const before = passes;
  u.sun.value.copy(light.sun);
  sports.setLighting(light);
  snow.ski(pose, 0, false, true);
  sports.render(pose, null, false, 0);
  assert.equal(render.body, player);
  const range = { ...player.geo.drawRange };
  assert.equal(range.start, player.j);
  assert.equal(player.mesh.material.uniforms.joints, rig.viewJoints);
  const visible = new Set();
  for (let k = range.start; k < range.start + range.count; k++) {
    const vertex = player.index[k],
      segment = rig.segment.array[vertex];
    if (segment) visible.add(rig.parts[segment - 1]);
    else assert.ok(k < range.start + player.skiFaces);
  }
  const { arm, cuff, pole, glove } = player.outfit.kit;
  assert.deepEqual(visible, new Set([arm, cuff, pole, glove]));
  // La estabilización conserva las dos manos originales y no desplaza
  // las matrices de su postura real, que se usarán en la pasada del sol.
  foreground.pose(pose, false, snow.cam);
  const hands = foreground.rigging;
  assert.deepEqual(rig.origin, hands.origin);
  let slot = 0;
  for (let j = 1; j <= rig.count; j++) {
    if (!(rig.visibleParts & (1 << j))) continue;
    assert.equal(rig.parts[j - 1], hands.parts[slot++]);
    assert.deepEqual(
      rig.viewJoints.value.subarray(16 * j, 16 * (j + 1)),
      hands.matrices.subarray(16 * slot, 16 * (slot + 1))
    );
  }
  assert.equal(slot, hands.count);
  const matrices = rig.matrices.slice(),
    faces = player.geo.index.version;
  const boards = player.data.slice(0, rig.base * 7);
  shadows.draw(render.body);
  assert.deepEqual(player.geo.drawRange, range);
  for (const [k, boot] of [u.bootA, u.bootB].entries()) {
    const a = player.tails[k],
      b = player.tips[k];
    assert.deepEqual(boot.value.toArray(), [a.x, a.z, b.x, b.z]);
  }
  const vp = u.bodyVP.value.clone();
  const depth = u.bodyDepth.value;
  for (const photo of [false, true, true]) {
    snow.ski(pose, 0, true, true);
    sports.render(pose, null, true, 0, photo);
    shadows.draw(render.body);
    assert.equal(player.mesh.material.uniforms.joints, rig.uniforms.joints);
    assert.equal(player.geo.drawRange.start, 0);
    assert.deepEqual(rig.matrices, matrices);
    assert.deepEqual(player.data.subarray(0, rig.base * 7), boards);
    assert.equal(player.geo.index.version, faces);
    assert.equal(rig.upload, rig.base);
    assert.equal(u.bodyDepth.value, depth);
    assert.ok(u.bodyVP.value.equals(vp));
  }
  assert.equal(passes - before, 3, 'Girar una foto inmóvil debe reutilizar la sombra');
  // WebAssembly recibe los mismos triángulos. La proyección directa de las
  // prendas evita el redondeo de sus posiciones mundiales a float32.
  near.lighting = whole.lighting = light;
  snow.ski(pose, 0, false, true);
  near.pose(pose, false, snow.cam);
  whole.pose(pose, true, snow.cam);
  reference.begin(pose, light);
  reference.project(whole);
  nativeMask.begin(pose,light);
  nativeMask.project(whole);
  assert.deepEqual(nativeMask.pixels.subarray(0,128**2),reference.pixels.subarray(0,128**2));
  const mask=near.mask;
  near.mask=nativeMask;
  near.pose(pose,false,snow.cam);
  assert.deepEqual(nativeMask.pixels.subarray(0,128**2),mask.pixels.subarray(0,128**2));
  near.mask=mask;
  nativeMask.begin(pose,light,true);
  nativeMask.project(whole);
  const photoMask=whole.photoShadow(pose);
  assert.deepEqual(nativeMask.pixels,photoMask.pixels);
  assert.ok(near.n < whole.n / 2);
  let total = 0,
    diff = 0;
  for (let k = 3; k < 4 * reference.width ** 2; k += 4) {
    total += reference.data[k];
    diff += Math.abs(near.mask.data[k] - reference.data[k]);
  }
  assert.ok(total > 10000);
  divergence = Math.max(divergence, diff / total);
}
assert.ok(divergence < 0.005);
u.detailLevel.value = 2;
shadows.draw(player);
assert.equal(shadows.target.width, 1024);
sports.render(run, null, false, 0);
const saved = { ...player.geo.drawRange };
interrupt = true;
assert.throws(() => shadows.draw(player), /Sombra interrumpida/);
assert.equal(shadows.lastBody, null);
assert.equal(target, null);
assert.deepEqual(player.geo.drawRange, saved);
shadows.draw(null);
assert.equal(u.hasBody.value, false);
console.log(
  'Sombra del jugador · cuatro luces, casco, seguimiento y foto. Diferencia máxima CPU',
  (100 * divergence).toFixed(3) + ' %'
);
