// El fantasma se ve en todas las distancias, no asoma como un gorro cuando va
// alineado delante y no tapa al esquiador cuando va detrás. Acercarlo a la
// cámara para dibujarlo delante no lo mueve en pantalla.
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { Athlete } from '../fuentes/esquiador.js';
import { ghostAt } from '../fuentes/esqui.js';
import { ghostLook, veil } from '../fuentes/fantasma.js';

// Baja hacia -Z. Seguimiento: 4,3 m detrás y 1,9 m por encima, mirando al pecho.
const player = { x: 0, y: 0, z: 0 };
function chase(w = 1280, h = 720) {
  const cam = new PerspectiveCamera(60, w / h, 0.05, 4000);
  cam.position.set(0, 1.9, 4.3);
  cam.lookAt(0, 0.9, 0);
  cam.updateMatrixWorld();
  return cam;
}
function eyes() {
  const cam = new PerspectiveCamera(81, 16 / 9, 0.05, 4000);
  cam.position.set(0, 1.55, 0.1);
  cam.lookAt(0, 1.2, -6);
  cam.updateMatrixWorld();
  return cam;
}
const at = (x, z) => ({ x, y: 0, z });
const cam = chase();

// Alineado 6 m por delante: entero y delante del esquiador, no detrás de él.
const ahead = ghostLook(at(0, -6), player, cam, true);
assert.ok(ahead.alpha >= 0.6, 'alineado delante se ve: ' + ahead.alpha);
assert.ok(ahead.pull < 1, 'alineado delante se dibuja por delante del esquiador');
// Antes no se dibujaba a menos de 2,1 m. Un poco por detrás y solapado se
// aclara algo, porque ya se interpone entre la cámara y el esquiador.
for (const [x, z, least] of [[0.9, -1.2, 0.7], [1.2, 0, 0.85], [0.7, 0.6, 0.6]]) {
  const look = ghostLook(at(x, z), player, cam, true);
  assert.ok(look.alpha > least, `codo con codo (${x}, ${z}) se ve: ${look.alpha}`);
}
const tied = ghostLook(at(0, -0.1), player, cam, true);
assert.ok(tied.alpha > 0.05 && tied.alpha <= 0.45, 'empatado se ve tenue: ' + tied.alpha);
const behind = ghostLook(at(0, 2.4), player, cam, true);
assert.ok(behind.alpha > 0 && behind.alpha <= 0.4, 'entre la cámara y el esquiador no lo tapa: ' + behind.alpha);
const aside = ghostLook(at(4, -6), player, cam, true);
assert.deepEqual(aside, { alpha: 1, pull: 1 }, 'apartado en pantalla no cambia');
// En primera persona no hay cuerpo propio delante: sólo se apaga dentro de la cámara.
assert.ok(ghostLook(at(0, 0), player, eyes(), false).alpha < 0.02, 'con la cámara dentro desaparece');
assert.deepEqual(ghostLook(at(0, -6), player, eyes(), false), { alpha: 1, pull: 1 });

// Sin saltos: de 3,5 m detrás a 15 m delante, centímetro a centímetro.
let jump = 0;
for (const x of [0, 0.4, 0.9]) {
  let last = null;
  for (let z = 3.5; z >= -15; z -= 0.01) {
    const { alpha } = ghostLook(at(x, z), player, cam, true);
    if (last !== null) jump = Math.max(jump, Math.abs(alpha - last));
    last = alpha;
  }
}
assert.ok(jump < 0.03, 'la opacidad cambia sin saltos: ' + jump);

// Con la malla real: mismo dibujo en pantalla y todo por delante del cuerpo.
const frame = (z) => {
  const f = new Array(28).fill(0);
  f[2] = z;
  f[7] = -z;
  return f;
};
const pose = (z) => ghostAt([frame(z + 0.5), frame(z - 0.5)], 0.05);
const ghost = new Athlete(true),
  rider = new Athlete();
ghost.pose(pose(-6), true);
rider.pose(pose(0), true, cam);
const before = ghost.data.slice(0, ghost.n * 7);
veil(ghost, ahead, cam.position);
const p = new Vector3(),
  q = new Vector3();
const depth = (v) => -v.applyMatrix4(cam.matrixWorldInverse).z;
let moved = 0,
  far = -Infinity,
  near = Infinity;
for (let i = 0; i < ghost.n * 7; i += 7) {
  p.set(before[i], before[i + 1], before[i + 2]).project(cam);
  q.set(ghost.data[i], ghost.data[i + 1], ghost.data[i + 2]);
  far = Math.max(far, depth(q.clone()));
  q.project(cam);
  moved = Math.max(moved, Math.hypot(p.x - q.x, p.y - q.y));
  assert.ok(Math.abs(ghost.data[i + 6] - before[i + 6] * ahead.alpha) < 1e-6);
}
for (let i = 0; i < rider.n * 7; i += 7) {
  if (rider.data[i + 1] < 0.3) continue;
  near = Math.min(near, depth(p.set(rider.data[i], rider.data[i + 1], rider.data[i + 2])));
}
assert.ok(moved < 1e-6, 'acercarlo no lo mueve en pantalla: ' + moved);
assert.ok(far < near - 0.15, `el fantasma queda delante del cuerpo: ${far.toFixed(2)} m frente a ${near.toFixed(2)} m`);

console.log(
  'Fantasma · alineado delante',
  ahead.alpha.toFixed(2),
  'y a',
  far.toFixed(2),
  'm de la cámara frente a',
  near.toFixed(2),
  '· empatado',
  tied.alpha.toFixed(2),
  '· detrás',
  behind.alpha.toFixed(2),
  '· mayor salto',
  jump.toFixed(4)
);
