// Las posiciones se guardan al centímetro. Verificar los datos ya
// decodificados por el juego, no sólo los candidatos del generador.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MountainCourse } from '../fuentes/libre.js';
import { catalogo, ejes, perfiles } from '../fuentes/catalogo.js';
import { edgeAt } from '../fuentes/lindes.js';
import { edgePole, TrailSigns } from '../fuentes/balizas.js';
import { levels } from '../fuentes/rotulos.js';
import { classify } from '../herramientas/inventario.mjs';
import { situar } from '../herramientas/colocar_balizas.mjs';

const read = (file) => JSON.parse(readFileSync(new URL('../datos/' + file + '.json', import.meta.url)));
const paths = ejes(classify(read('referencias').paths));
const data = { paths, profiles: perfiles(read('perfiles')), resort: read('estacion') };
const trails = catalogo(paths);
const byId = new Map(paths.map((p) => [p.id, p]));
const course = new MountainCourse(data, null);
const signs = new TrailSigns();
const plan = read('balizas');
const geometry = await situar();
assert.equal(
  JSON.stringify(geometry),
  JSON.stringify(plan),
  'Volver a generar el mobiliario y las balizas'
);
const snapshot = JSON.stringify(plan);
const numeradas = new Map(),
  colores = new Map();
const color = (level) => parseInt(levels[level].slice(1), 16);
for (const [id, key, values] of plan.poles) {
  const route = byId.get(id);
  assert.ok(route && !route.lift && route.level, key);
  assert.ok(values.length && values.length % 6 === 0, key);
  const trail = trails.find((t) => t.key === key);
  assert.equal(trail?.level ?? key, route.level, route.name);
}
let minGap = Infinity,
  minAxis = Infinity;
for (const [i, p] of signs.poles.entries()) {
  const way = byId.get(p.id);
  assert.equal(p.color, color(way.level), p.key);
  colores.set(way.level, 1 + (colores.get(way.level) ?? 0));
  const located = course.locate(p.x, p.z);
  minAxis = Math.min(minAxis, located.error);
  assert.ok(located.error >= 7.49, p.key + ' · demasiado cerca de ' + located.path?.name);
  assert.ok(Math.abs(p.yaw) <= Math.PI + 0.001 && p.d >= 0 && Number.isFinite(p.off));
  const side = Math.sign(p.off) * (data.profiles[p.id]?.reverse ? -1 : 1);
  const edge = edgeAt(p.id, p.d, side);
  assert.ok(
    Math.abs(p.off) >= edge + 0.24 && Math.abs(p.off) <= edge + 1.68,
    p.key + ' · borde del pisado'
  );
  for (let j = 0; j < i; j++) {
    const q = signs.poles[j],
      dx = p.x - q.x;
    if (Math.abs(dx) > 12) continue;
    minGap = Math.min(minGap, Math.hypot(dx, p.z - q.z));
  }
  if (p.number) {
    if (!numeradas.has(p.key)) numeradas.set(p.key, []);
    numeradas.get(p.key).push(p.number);
  }
}
assert.ok(minGap > 10.58, 'Dos balizas se solapan');
assert.equal(colores.size, 5);
assert.equal(numeradas.size, trails.length);
for (const t of trails) {
  const numbers = numeradas.get(t.key);
  assert.ok(numbers?.length, t.name);
  assert.deepEqual(
    numbers,
    numbers.map((_, i) => numbers.length - i),
    t.name
  );
}
assert.equal(color('itinerary'), 0xffb918);
assert.equal(new Set(Object.values(levels)).size, 5);
for (const level of colores.keys()) {
  for (const lod of [0, 1, 2]) {
    const { v } = edgePole(color(level), lod);
    let radius = 0,
      top = 0,
      shaft = 0;
    for (let i = 0; i < v.length; i += 7) {
      const x = Math.abs(v[i]),
        y = v[i + 1];
      if (y < 1.6) shaft = Math.max(shaft, x);
      radius = Math.max(radius, x);
      top = Math.max(top, y);
    }
    assert.ok(shaft >= 0.022 && shaft < 0.04 && top > 2.23 && top < 2.27 && radius > 0.2 && radius < 0.23);
  }
}
const clear = (x, z, name) => {
  const p = course.locate(x, z);
  assert.ok(!p.onPiste && p.error > 7.48, name + ' en el corredor de ' + p.path?.name);
};
for (const [i, p] of signs.boards.entries()) {
  const [, , , , name, level, turn] = plan.boards[i];
  assert.equal(level, trails.find((t) => t.name === name)?.level, name);
  assert.ok(Number.isInteger(turn) && Math.abs(turn) <= 4);
  for (const off of [-1.52, 0, 1.52]) clear(p.x + off * Math.cos(p.yaw), p.z + off * Math.sin(p.yaw), name);
}
const nieve = new Map();
for (const [i, p] of signs.guns.entries()) {
  clear(p.x, p.z, 'Cañón');
  const id = plan.guns[i][4];
  if (!id) continue;
  assert.ok(p.lance);
  const key = trails.find((t) => !t.shared?.includes(id) && t.sections.some(([axis]) => axis === id))?.key;
  nieve.set(key, (nieve.get(key) ?? 0) + 1);
}
assert.deepEqual(Object.fromEntries(nieve), {
  'epic-trail': 24,
  'la-olla': 19,
  'perdiz-blanca': 14,
  'camino-del-sarrau': 23,
  abedules: 25,
});
let panels = 0;
for (const net of signs.nets) {
  for (let i = 1; i < net.length; i++) {
    const a = net[i - 1],
      b = net[i];
    assert.ok(a.span > 0 && a.span < 5.62);
    for (let j = 0; j <= 4; j++) clear(a.x + ((b.x - a.x) * j) / 4, a.z + ((b.z - a.z) * j) / 4, 'Red');
    panels++;
  }
}
assert.ok(snapshot.length < 125000);
console.log(
  'Señalización ·',
  trails.length,
  'fichas ·',
  signs.poles.length,
  'balizas',
  Object.fromEntries(colores),
  '·',
  signs.boards.length,
  'carteles ·',
  signs.guns.length,
  'cañones ·',
  panels,
  'paños de red · margen al eje',
  minAxis.toFixed(2),
  'm · separación mínima',
  minGap.toFixed(2),
  'm'
);
