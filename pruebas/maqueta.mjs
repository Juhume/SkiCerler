import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import model from '../fuentes/laminas.js';
import { lens, pack, still, travel, unpack } from '../fuentes/maqueta.js';
import { Survey } from '../fuentes/dem.js';
import { CIRCUITS } from '../fuentes/circuitos.js';

// El trazo comprimido conserva cada vértice, también en saltos largos.
for (const line of [
  [[0, 0]],
  [
    [-690, 690],
    [-689, 650],
    [10, 12],
    [690, -690],
  ],
]) {
  const copy = unpack(pack(line));
  assert.deepEqual(copy[0], line[0]);
  assert.deepEqual(copy.at(-1), line.at(-1));
  for (const point of line) assert.ok(copy.some((p) => p[0] === point[0] && p[1] === point[1]));
}

const { cuts, center, radius, unit, floor, step } = model;
const sheets = cuts.map((text) => text.split(' ').map(unpack));
assert.equal(cuts.length, 20);
assert.equal(model.courses.length, CIRCUITS.length);
// La pantalla de carga se descarga antes que nada. No debe engordar sin querer.
assert.ok(fs.statSync(new URL('../fuentes/laminas.js', import.meta.url)).size < 14000);

// Cada recorte sigue su curva de nivel en el relieve del juego. En el borde
// del disco el contorno es la propia circunferencia.
const dem = new Survey(JSON.parse(fs.readFileSync(new URL('../datos/niveles.json', import.meta.url))));
const area = (loops) =>
  Math.abs(
    loops.reduce(
      (sum, loop) =>
        sum +
        loop.reduce((s, [x, z], i) => {
          const [u, v] = loop[(i + 1) % loop.length];
          return s + x * v - u * z;
        }, 0) /
          2,
      0
    )
  );
let previous = Infinity;
for (const [i, loops] of sheets.entries()) {
  const size = area(loops);
  assert.ok(size <= previous, 'la lámina ' + i + ' asoma por debajo de la anterior');
  previous = size;
  const level = floor + i * step;
  const errors = loops
    .flat()
    .filter(([x, z]) => Math.hypot(x, z) * unit < radius - 30)
    .map(([x, z]) => Math.abs(dem.base(center[0] + x * unit, center[1] + z * unit) - level))
    .sort((a, b) => a - b);
  if (errors.length) assert.ok(errors[Math.floor(errors.length * 0.9)] < 14, 'cota de la lámina ' + i);
}

// La matriz de CSS y la cámara de Three.js dejan cada punto en el mismo píxel.
for (const [w, h, fov, yaw, pitch, r] of [
  [1600, 900, 46, 2.14, -0.11, 2108],
  [390, 844, 68, -0.4, -0.5, 1450],
]) {
  const pivot = new Vector3(-1798, 2309, -156);
  const camera = new PerspectiveCamera(fov, w / h, 0.16, 52000);
  camera.rotation.set(pitch, -yaw, 0, 'YXZ');
  camera.position.set(
    pivot.x - r * Math.sin(yaw) * Math.cos(pitch),
    pivot.y - r * Math.sin(pitch),
    pivot.z + r * Math.cos(yaw) * Math.cos(pitch)
  );
  camera.updateMatrixWorld(true);
  const m = lens(model, {
    ...{ x: pivot.x, y: pivot.y, z: pivot.z, yaw, pitch, r },
    focal: h / 2 / Math.tan((fov * Math.PI) / 360),
    cx: w / 2,
    cy: h / 2,
  });
  for (const [x, y, z] of [
    [-1798, 2309, -156],
    [-1500, 2250, 300],
    [-2000, 2400, -600],
  ]) {
    const seen = new Vector3(x, y, z).project(camera);
    const p = [(x - center[0]) / unit, (z - center[1]) / unit, y / unit, 1];
    const [a, b, , d] = [0, 1, 2, 3].map((row) => p.reduce((s, n, col) => s + n * m[col * 4 + row], 0));
    assert.equal(Math.sign(d), seen.z < 1 ? 1 : -1);
    assert.ok(Math.abs(a / d - ((seen.x + 1) * w) / 2) < 1e-6);
    assert.ok(Math.abs(b / d - ((1 - seen.y) * h) / 2) < 1e-6);
  }
}

// El vuelo empieza y termina en las cámaras pedidas y gira por el lado corto.
const from = still(model, 1600, 900, 3);
const to = { ...from, yaw: -3, pitch: -0.1, r: 2000, focal: 1060 };
for (const key of Object.keys(to)) {
  assert.ok(Math.abs(travel(from, to, 0)[key] - from[key]) < 1e-9);
  const last = travel(from, to, 1)[key] - to[key];
  assert.ok(Math.abs(key === 'yaw' ? Math.sin(last) : last) < 1e-9);
}
let yaw = from.yaw;
for (let i = 1; i <= 100; i++) {
  const next = travel(from, to, i / 100).yaw;
  assert.ok(next >= yaw && next - yaw < 0.02);
  yaw = next;
}
console.log('OK · Veinte láminas sobre el relieve y la misma proyección que el juego.');
