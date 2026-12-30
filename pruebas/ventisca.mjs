import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { Spindrift } from '../fuentes/ventisca.js';

const height = (x, z) => 1690 + 0.14 * x + 0.21 * z;
let reads = 0;
const renderer = {
  ground: {
    dem: {
      get(x, z) {
        reads++;
        return height(x, z);
      },
    },
  },
  quality: 'alta',
};
const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 20000);
camera.position.set(-452, height(-452, 712) + 2.4, 712);
camera.lookAt(-456, height(-456, 695), 695);
camera.updateMatrixWorld();
const state = { style: 1, skiing: true, surface: 'suelta' };
const u = { windTime: { value: 0 }, cloudiness: { value: 1 } };
const effect = new Spindrift(u);
const { mesh, stream } = effect;
assert.ok(mesh.isPoints && !mesh.visible);
assert.ok(mesh.material.transparent && mesh.material.depthTest && !mesh.material.depthWrite);
assert.equal(mesh.material.uniforms, u);
assert.equal(mesh.geometry.getAttribute('position').data, stream);
assert.equal(mesh.geometry.getAttribute('grainInfo').data, stream);
assert.ok(stream.array.byteLength <= 17 * 1024);

function frame(t) {
  u.windTime.value = t;
  effect.update(camera, state, renderer);
  assert.equal(effect.mesh, mesh);
  assert.ok(mesh.visible);
  const a = stream.array;
  const particles = new Map();
  for (let i = 0; i < mesh.geometry.drawRange.count * 6; i += 6) {
    const [x, y, z, diameter, alpha, phase] = a.subarray(i, i + 6);
    const low = phase >= 0;
    const distance = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    assert.ok(distance >= 1.499 && distance <= (low ? 12.001 : 10.001));
    assert.ok(alpha >= 0 && alpha < 0.49);
    const h = y - height(x, z);
    if (low) assert.ok(h >= 0.024 && h <= 0.36);
    // El diámetro identifica cada partícula en esta secuencia determinista.
    particles.set(diameter, { x, y, z, low, h, alpha });
  }
  assert.equal(particles.size, mesh.geometry.drawRange.count);
  return particles;
}

// Verificar la trayectoria al volver atrás y al cambiar de cámara sin
// avanzar el reloj. El límite de cada volumen desaparece antes del salto.
const t = 7.253,
  dt = 0.035;
const center = frame(t),
  before = frame(t - dt),
  after = frame(t + dt);
assert.deepEqual(frame(t), center);
camera.position.x += 0.25;
camera.updateMatrixWorld();
const shifted = frame(t);
let moved = 0,
  gravity = 0,
  falling = 0;
for (const [id, p] of center) {
  const q = shifted.get(id);
  if (q && p.alpha > 0.05 && q.alpha > 0.05) {
    assert.deepEqual([p.x, p.y, p.z], [q.x, q.y, q.z]);
    moved++;
  }
  const a = before.get(id),
    b = after.get(id);
  if (!a || !b || p.alpha < 0.05) continue;
  const vx = (b.x - a.x) / (2 * dt),
    vz = (b.z - a.z) / (2 * dt);
  assert.ok(vx > 0 && vx < 4.7 && vz < 0 && vz > -1.7);
  if (p.low) {
    assert.ok(Math.abs(vx * 1.7 + vz * 4.7) < 0.01);
    if (p.h > 0.13) {
      assert.ok(Math.abs((b.h - 2 * p.h + a.h) / (dt * dt) + 9.81) < 0.3);
      gravity++;
    }
  } else {
    const vy = (b.y - a.y) / (2 * dt);
    assert.ok(vy < -0.72 && vy > -1.3);
    falling++;
  }
}
assert.ok(moved > 120 && gravity > 10 && falling > 60);
camera.position.x -= 0.25;
camera.updateMatrixWorld();
renderer.ground.dem.snow = { inside: () => true, height };
reads = 0;
assert.deepEqual(frame(t), center);
assert.equal(reads, 1, 'En el interior de la pista solo la cámara necesita consultar el MDT');
renderer.ground.dem.snow.inside = () => false;
assert.deepEqual(frame(t), center);
assert.ok(reads > 2, 'En el borde se respeta la transición del terreno');
renderer.ground.dem.snow = null;
renderer.compact = true;
const mobile = frame(t);
assert.ok(mobile.size <= 352 && mobile.size < center.size);
for (const [id, p] of mobile) assert.deepEqual(p, center.get(id));
renderer.compact = false;
u.cloudiness.value = 0;
assert.ok([...frame(t).values()].every((p) => p.low));
state.surface = 'dura';
u.cloudiness.value = 1;
assert.ok([...frame(t).values()].every((p) => !p.low));

for (const [options, limits] of [
  [{ stable: true }],
  [{ spindrift: false }],
  [{ style: 0 }],
  [{ style: 2 }],
  [{ air: {} }],
  [{}, { quality: 'baja' }],
  [{}, { constrained: true }],
  [{}, { slow: 1 }],
  [{}, { budget: { low: 1 } }],
  [{}, { budget: { stalled: 2 } }],
  [{}, { budget: { slowStart: 3 } }],
  [{ surface: 'pista' }],
]) {
  const version = stream.version;
  const prior = reads;
  if (options.surface) u.cloudiness.value = 0;
  effect.update(camera, { ...state, ...options }, { ...renderer, ...limits });
  assert.ok(!mesh.visible);
  assert.equal(stream.version, version);
  assert.equal(reads, prior);
}
console.log(
  'Ventisca ·',
  moved,
  'posiciones 3D fijas al mover la cámara ·',
  gravity,
  'arcos balísticos ·',
  falling,
  'copos · límites de carga y cámara estable'
);

// Coste de preparar los puntos, sin crear un contexto gráfico.
if (process.argv.includes('--medir')) {
  const { readFileSync } = await import('node:fs');
  const { Survey } = await import('../fuentes/dem.js');
  const { Course, PreparedSnow } = await import('../fuentes/pista.js');
  const { CIRCUITS } = await import('../fuentes/circuitos.js');
  const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
  const dem = new Survey(read('ligero'));
  const def = CIRCUITS[0];
  dem.snow = new PreparedSnow(read('circuitos')[def.id]);
  const course = new Course(read('referencias').paths, dem.snow, def);
  const route = Array.from({ length: 240 }, (_, i) => course.at((course.length * i) / 240));
  renderer.ground.dem = dem;
  u.cloudiness.value = 1;
  state.surface = 'suelta';
  for (const quality of ['alta', 'media', 'baja']) {
    renderer.quality = quality;
    const ms = [];
    for (let turn = 0; turn < 4; turn++) {
      for (const p of route) {
        camera.position.set(p.x, p.y + 2.6, p.z);
        camera.rotation.set(-0.25, -p.yaw, 0, 'YXZ');
        camera.updateMatrixWorld();
        u.windTime.value = p.d / 18;
        const t0 = performance.now();
        effect.update(camera, state, renderer);
        if (turn) ms.push(performance.now() - t0);
      }
    }
    ms.sort((a, b) => a - b);
    console.log(def.slug, quality, '· CPU p50/p95 en ms', ms[360].toFixed(4), ms[683].toFixed(4));
  }
}
