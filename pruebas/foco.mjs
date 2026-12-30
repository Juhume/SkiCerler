import assert from 'node:assert/strict';
import { neighbour } from '../fuentes/foco.js';

const box = (left, top, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h });
const up = [0, -1],
  down = [0, 1],
  left = [-1, 0],
  right = [1, 0];

// Pausa en vertical: cierre arriba a la derecha y una lista a todo el ancho.
const pause = [box(240, 0, 50), box(300, 0, 44), box(0, 60, 344), box(0, 110, 344), box(0, 160, 344)];
assert.equal(neighbour(pause, 2, down), 3);
assert.equal(neighbour(pause, 3, down), 4);
assert.equal(neighbour(pause, 4, down), -1);
assert.equal(neighbour(pause, 3, up), 2);
assert.equal(neighbour(pause, 0, right), 1);
assert.equal(neighbour(pause, 1, left), 0);
assert.equal(neighbour(pause, 1, down), 2);

// Pausa en horizontal: dos columnas. Bajar conserva la columna.
const grid = [box(0, 0), box(110, 0), box(0, 50), box(110, 50), box(0, 100)];
assert.equal(neighbour(grid, 1, down), 3);
assert.equal(neighbour(grid, 0, right), 1);
assert.equal(neighbour(grid, 3, left), 2);
assert.equal(neighbour(grid, 3, up), 1);
// La fila corta acaba en la primera columna y sigue siendo alcanzable.
assert.equal(neighbour(grid, 3, down), 4);

// Segmentos pegados y con un píxel de solape por el redondeo.
const segments = [box(0, 0, 100.4), box(100, 0, 100), box(0, 47, 200)];
assert.equal(neighbour(segments, 0, right), 1);
assert.equal(neighbour(segments, 1, down), 2);
assert.equal(neighbour(segments, 0, down), 2);

// Ida y vuelta: desde cualquier control se llega a todos los demás.
for (const boxes of [pause, grid, segments]) {
  const seen = new Set([0]);
  for (const i of seen)
    for (const way of [up, down, left, right]) {
      const n = neighbour(boxes, i, way);
      if (n >= 0) seen.add(n);
    }
  assert.equal(seen.size, boxes.length);
}
console.log('Foco · listas, columnas y segmentos con flechas o mando.');
