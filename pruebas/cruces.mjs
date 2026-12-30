import assert from 'node:assert/strict';
import { PassingSound } from '../fuentes/cruces.js';
import { ridingGesture, chairGlance } from '../fuentes/gestos.js';
const source = {
  x: 4,
  z: 0,
  speed: 14,
  slipL: 2,
  slipR: 2,
  edge: 0.3,
  height: 0,
  yaw: 0,
  bank: 0.2,
  crouch: 0.3,
  pole: 0,
  pitch: -0.21,
};
const s = { x: 0, z: 0, yaw: 0, height: 0, speed: 0 };
const t = new PassingSound();
function mix(points, listener = s, right = null) {
  t.reset(listener, right);
  for (const p of points) t.add(p);
  t.finish();
  assert.ok(Number.isFinite(t.rate));
  return { left: t.left, right: t.right, rate: t.rate };
}
const a = mix([source]);
const b = mix([{ ...source, x: -4 }]);
assert.ok(a.left < a.right * 0.1 && a.right === b.left && a.left === b.right);
assert.equal(a.rate, b.rate);
assert.deepEqual(mix([source], s, [-1, 0, 0]), b);
const gliding = mix([source, { ...source, x: -4 }]);
assert.equal(gliding.left, gliding.right);
assert.ok(a.right > mix([{ ...source, height: 1 }]).right);
assert.ok(a.right > mix([source], { ...s, height: 5 }).right);
assert.equal(mix([{ ...source, speed: 0 }]).right, 0);
assert.equal(mix([{ ...source, x: 28 }]).right, 0);
assert.ok(mix([{ ...source, z: 4 }]).rate > mix([{ ...source, z: -4 }]).rate);
assert.ok(mix([{ ...source, slipL: 9 }]).rate > a.rate);
const crowd = mix(new Array(40).fill(source));
assert.equal(crowd.right, 1);
assert.ok(Math.abs(a.rate - crowd.rate) < 1e-8);
const body = Object.freeze({ ...source, x: 0, speed: 0 });
const glance = (x, z) => ridingGesture({}, body, 12, 11, { x, z });
assert.ok(glance(4, -2).turn > glance(-4, -2).turn);
assert.deepEqual(glance(4, 12), glance(-4, 12));
assert.notDeepEqual(glance(2, 0), ridingGesture({}, body, 15, 12, { x: 2, z: 0 }));
for (let i = 0; i < 2000; i++) {
  const p = ridingGesture({}, source, i / 30, 8, s);
  assert.ok(Math.abs(p.turn) < 0.8 && Object.values(p).every(Number.isFinite));
  assert.ok(Math.abs(chairGlance(i / 30, 2, 1, 1)) < 0.8);
}
console.log(
  'Cruces · dirección, distancia, vuelo, derrape, maniobra, cámara y gestos sobre el mismo reloj.'
);
