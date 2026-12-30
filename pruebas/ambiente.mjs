import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Plume } from '../fuentes/rociada.js';
import { Snowfall } from '../fuentes/nevada.js';
import { Rig } from '../fuentes/camara.js';

// Nieve en suspensión y pulso de la cámara. Se comprueba sin GPU que el lote
// nunca desborda, que se vacía solo y que ninguna cifra deja de ser finita.
const render = (more) => ({ u: {}, quality: 'alta', slow: 0, compact: false, ...more });
const ground = { height: (x, z) => 0.3 * z };
const ski = (side) => ({ side, slip: 2.4, edge: 0.8, weight: 0.6, force: 5 });
const run = (more) => ({
  yaw: 0,
  speed: 22,
  grade: -0.3,
  cross: 0,
  load: 1.2,
  brake: 0,
  impact: 0,
  airborne: false,
  condition: { spray: 1.5 },
  left: ski(-1),
  right: ski(1),
  ...more,
});
const feet = (z) => [
  [-0.12, 0.12].map((x) => new Vector3(x, 0.3 * z, z)),
  [-0.12, 0.12].map((x) => new Vector3(x, 0.3 * (z - 1.7), z - 1.7)),
];

const plume = new Plume(render());
plume.reset(ground, 7);
let z = 0,
  peak = 0;
for (let i = 0; i < 600; i++) {
  z -= 22 / 60;
  plume.step(run({ impact: i % 97 ? 0 : 1.2 }), 1 / 60, ...feet(z));
  plume.draw();
  peak = Math.max(peak, plume.count);
}
assert.ok(peak > 600 && peak <= 3200, 'El giro cargado levanta nieve dentro del límite: ' + peak);
assert.ok(plume.geo.instanceCount * plume.stream.stride <= plume.data.length, 'Las sombras no desbordan el lote');
assert.ok(plume.data.every(Number.isFinite));
// La lámina sube a crestas desiguales, entre la rodilla y el pecho, y cada
// jirón conoce la altura de la suya para oscurecer la base.
const crests = [];
let top = 0;
for (let i = 0; i < plume.count; i++) {
  const [y, kind, floor, crest] = [1, 10, 12, 14].map((k) => plume.pool[15 * i + k]);
  if (kind !== 1) continue;
  crests.push(crest);
  top = Math.max(top, y - floor);
}
assert.ok(top > 0.55 && top < 1.7, 'Altura de la cortina: ' + top);
assert.ok(Math.max(...crests) > 1.6 * Math.min(...crests), 'La cortina sale lisa');
for (let i = 0; i < 240; i++) plume.step(run({ airborne: true }), 1 / 60, ...feet(z));
plume.draw();
assert.equal(plume.count, 0, 'La nube se disipa en el aire');
assert.equal(plume.mesh.visible, false);

// La misma bajada y la misma semilla dan la misma nube.
const again = [1, 2].map(() => {
  const p = new Plume(render());
  p.reset(ground, 11);
  for (let i = 0; i < 40; i++) p.step(run(), 1 / 60, ...feet((-i * 22) / 60));
  return p;
});
assert.equal(again[0].count, again[1].count);
assert.deepEqual(again[0].pool.slice(0, 700), again[1].pool.slice(0, 700));

for (const [more, active] of [
  [{}, true],
  [{ quality: 'media' }, true],
  [{ quality: 'baja' }, false],
  [{ compact: true }, false],
  [{ slow: 2 }, false],
])
  assert.equal(new Plume(render(more)).active, active, JSON.stringify(more));

// Una lámina que mira hacia atrás desaparece sin avisar. El eje transversal
// del grano y del copo debe conservar el giro antihorario del cuadrado.
const front = 'dir*corner.y*reach+vec2(dir.y,-dir.x)*corner.x*radius';
const snow = new Snowfall(render());
for (const { material } of [plume.mesh, snow.mesh]) assert.ok(material.vertexShader.includes(front));
// La sombra de la nube se tumba boca arriba. Con los ejes al revés no se ve.
assert.ok(plume.mesh.material.vertexShader.includes('along=cross(slope,side)'));
// Los copos ocupan la caja por igual también al dibujar sólo una parte.
const seed = snow.mesh.geometry.attributes.seed.array;
for (const part of [1200, 9000]) {
  const boxes = new Array(27).fill(0);
  for (let i = 0; i < part; i++) {
    const [a, b, c] = seed.slice(4 * i, 4 * i + 3);
    assert.ok(a >= 0 && a < 1 && b >= 0 && b < 1 && c >= 0 && c < 1);
    boxes[((3 * a) | 0) + 3 * ((3 * b) | 0) + 9 * ((3 * c) | 0)]++;
  }
  assert.ok(Math.min(...boxes) > (0.75 * part) / 27, 'Hay huecos en la nevada');
}

// La cámara acusa el golpe, vuelve a su sitio y no tiembla a gran velocidad.
const rig = new Rig({});
rig.resize(1600, 900);
const state = (clock, more) => ({ clock, speed: 30, impact: 0, skid: 0, airborne: false, ...more });
assert.equal(rig.knock(state(3, { impact: 1 }), 1 / 60, true, true, true), null);
let largest = 0;
for (let i = 0; i < 180; i++) {
  const t = rig.knock(state(i / 60, { impact: i < 6 ? 1.2 : 0 }), 1 / 60, true, false, i === 0);
  if (!t) continue;
  largest = Math.max(largest, Math.abs(t.pitch), Math.abs(t.yaw), Math.abs(t.roll));
}
assert.ok(largest > 0.004 && largest < 0.035, 'Golpe de la recepción: ' + largest);
assert.ok(rig.jolt < 0.001, 'El golpe se apaga');
assert.equal(rig.knock(state(9, { speed: 38, skid: 1 }), 1 / 60, true, false, false), null);
console.log(
  'Ambiente: %d partículas como máximo, golpe de %s°',
  peak,
  ((largest * 180) / Math.PI).toFixed(2)
);
