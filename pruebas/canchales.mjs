// Ningún bloque suelto puede enseñar la base ni quedar como una caja pegada a
// la ladera. Se recorren todos los que se dibujan, con las mallas de suelo de
// cerca y de lejos, en la montaña y con la nieve de cada contrarreloj.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { Scree, block } from '../fuentes/canchales.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { heights } from '../fuentes/codec.js';
import { Survey } from '../fuentes/dem.js';
import { PreparedSnow } from '../fuentes/pista.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const get = (name) => JSON.parse(read('../datos/' + name + '.json'));
const dem = new Survey(get('niveles'));
dem.detailed = true;
// Todas las teselas están a mano, pero sólo unas pocas a la vez en memoria.
const cache = new Map();
dem.tiles = {
  has: () => true,
  get(key) {
    if (!cache.has(key)) {
      const j = Math.round(key / 32),
        i = key - j * 32;
      let tile;
      if (i >= -8 && i < 8 && j >= -7 && j < 7) {
        const text = read(`../terreno/${i}_${j}.js`).match(/"([^"]+)"/)[1];
        tile = heights(inflateSync(Buffer.from(text, 'base64')), 1025, 1024, 32);
      }
      cache.set(key, tile);
      if (cache.size > 40) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  },
};

// La malla que se dibuja a un paso dado: los nodos del relieve y sus triángulos.
function ground(x, z, step) {
  if (step === 0.5) return dem.get(x, z);
  const u = (x - 0.25) / step,
    v = (z - 0.25) / step;
  const i = Math.floor(u),
    j = Math.floor(v),
    dx = u - i,
    dz = v - j;
  const node = (a, b) => dem.get((i + a) * step + 0.25, (j + b) * step + 0.25);
  return dx + dz <= 1
    ? node(0, 0) * (1 - dx - dz) + node(1, 0) * dx + node(0, 1) * dz
    : node(1, 1) * (dx + dz - 1) + node(0, 1) * (1 - dx) + node(1, 0) * (1 - dz);
}
// Pasos de la malla con los que se ve una piedra según su talla: los que
// quedan a menos de su alcance en la calidad que antes los cambia.
const reach = (size) => Math.min(1, 0.21 + 0.58 * size);
const steps = (size) =>
  [0.5, 1, 2, 4].filter(
    (step) => step === 0.5 || 219 * reach(size) > (step / 2) * 71 || 511 * reach(size) > (step / 2) * 232
  );

// Base y cima de cada variante, leídas de la malla que se dibuja.
const shapes = [0, 1, 2, 3].map((variant) => {
  const { v } = block(variant),
    points = [];
  for (let i = 0; i < v.length; i += 7) points.push([v[i], v[i + 1], v[i + 2]]);
  const floor = Math.min(...points.map((p) => p[1]));
  const base = [...new Map(points.filter((p) => p[1] === floor).map((p) => [p.join(), p])).values()];
  base.sort((a, b) => Math.atan2(a[0], a[2]) - Math.atan2(b[0], b[2]));
  return { base, top: points.filter((p) => p[1] > 0) };
});

// El mismo camino que al dibujar, con un lote que apunta cada piedra.
const scree = new Scree(get('canchales'));
let drawn = [];
const use = (key) => ({ add: (...place) => drawn.push([Number(key.at(-1)), ...place]) });
const view = {
  quality: 2,
  clearance: 0,
  camera: { position: {} },
  dem,
  revision: 0,
  stats: {},
  distanceAtGround: () => 0,
  distance: () => 0,
  batches: { use },
};
function check(name) {
  const total = { count: 0, worst: -Infinity, tall: 0 };
  view.revision++;
  // La vista alcanza 511 m: cada parada recorre un cuadro de 1 km sin repetir.
  for (let z = -3584; z < 4096; z += 1024)
    for (let x = -3584; x < 4096; x += 1024) {
      if (dem.snow && !dem.snow.intersects(x - 512, z - 512, 1024)) continue;
      Object.assign(view.camera.position, { x, z });
      drawn = [];
      scree.place(view);
      for (const stone of drawn) inspect(name, stone, total);
    }
  return total;
}
function inspect(name, [variant, x, y, z, yaw, width, height, depth, dy], total) {
  const c = Math.cos(yaw),
    n = Math.sin(yaw);
  // La misma cuenta que place() en mallas.js.
  const at = ([u, v, w]) => [
    x + c * width * u - n * depth * w,
    y + height * v - dy * w,
    z + n * width * u + c * depth * w,
  ];
  const { base, top } = shapes[variant];
  const foot = base.map(at);
  for (const step of steps(width)) {
    for (let i = 0; i < foot.length; i++) {
      const a = foot[i],
        b = foot[(i + 1) % foot.length];
      const cuts = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 0.4);
      for (let k = 0; k < cuts; k++) {
        const [px, py, pz] = a.map((v, j) => v + ((b[j] - v) * k) / cuts);
        const gap = py - ground(px, pz, step);
        total.worst = Math.max(total.worst, gap);
        assert.ok(
          gap < 0,
          `${name}: el bloque de (${x.toFixed(1)}, ${z.toFixed(1)}) enseña la base, ` +
            `${gap.toFixed(2)} m sobre el suelo con la malla de ${step} m`
        );
      }
    }
  }
  // Cuánto sobresale de la ladera, medido en alturas de la propia piedra.
  let jut = 0;
  for (const p of top) {
    const [px, py, pz] = at(p);
    jut = Math.max(jut, (py - dem.get(px, pz)) / height);
  }
  assert.ok(jut > 0, `${name}: el bloque de (${x.toFixed(1)}, ${z.toFixed(1)}) está enterrado entero`);
  if (jut > 2) total.tall++;
  total.count++;
}

// Una piedra nivelada en un talud sobresale por delante varias veces su altura.
function report(name, { count, worst, tall }, least) {
  const share = (100 * tall) / count;
  console.log(
    `${name}: ${count} bloques, la base a ${(-worst).toFixed(2)} m bajo el suelo como poco, ` +
      `${share.toFixed(2)} % sobresale más del doble de su altura`
  );
  assert.ok(count > least, `${name}: faltan bloques del canchal`);
  assert.ok(share < 0.5, `${name}: hay bloques como cajas pegadas a la ladera`);
}
report('Montaña', check('Montaña'), 75000);
const snow = get('circuitos');
for (const { id, slug } of CIRCUITS) {
  dem.snow = new PreparedSnow(snow[id]);
  report(slug, check(slug), 500);
}
