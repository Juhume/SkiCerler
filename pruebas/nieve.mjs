import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflate } from '../fuentes/codec.js';
import { PreparedSnow } from '../fuentes/pista.js';
import { SnowDepot } from '../fuentes/red.js';
import { Survey } from '../fuentes/dem.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { side, bounds, routes } = get('jornada');
const blocks = get('nieve_jornada');
const n = side + 1;
const tiles = new Map();
for (const [key, [base, text]] of Object.entries(blocks)) {
  const values = inflate(text, n, base, 64);
  tiles.set(key, values);
}
let edges = 0,
  samples = 0;
for (const [key, tile] of tiles) {
  const [x, z] = key.split(',').map(Number);
  const east = tiles.get([x + side, z].join(','));
  const south = tiles.get([x, z + side].join(','));
  if (east) {
    for (let i = 0; i < n; i++) assert.equal(tile[i * n + side], east[i * n]);
    edges++;
  }
  if (south) {
    assert.deepEqual(tile.subarray(side * n), south.subarray(0, n));
    edges++;
  }
}
// Mismo suelo en los dos modos, incluso si las extensiones del rectángulo
// de la contrarreloj y del grupo de pistas son diferentes.
for (const record of Object.values(get('circuitos'))) {
  const field = new PreparedSnow(record);
  assert.equal(field.step, 1);
  for (let j = 0; j < record.l; j++) {
    const z = record.z + j;
    const top = Math.floor(z / side) * side;
    for (let i = 0; i < record.w;) {
      const x = record.x + i;
      const left = Math.floor(x / side) * side;
      const tx = left === x && !tiles.has(left + ',' + top) ? left - side : left;
      const tz = top === z && !tiles.has(tx + ',' + top) ? top - side : top;
      const tile = tiles.get(tx + ',' + tz);
      assert.ok(tile, 'Sin datos en ' + x + ',' + z);
      const count = Math.min(tx + n - x, record.w - i);
      const off = (z - tz) * n + x - tx;
      for (let k = 0; k < count; k++) assert.equal(tile[off + k], field.h[j * field.w + i + k]);
      i += count;
      samples += count;
    }
  }
}
assert.ok(edges > 1800 && samples > 3e6);

// El depósito comparte trabajo con la opción ya elegida. Comprobar la
// alternativa local sin Worker, el cambio de opción y una descarga fallida.
const a = routes[0].group,
  b = routes.find((r) => r.group !== a).group;
const depot = new SnowDepot({});
let calls = 0;
depot.download = async () => {
  if (!calls++) throw Error('sin conexión');
  return blocks;
};
await assert.rejects(depot.warm(a), /sin conexión/);
const canceled = depot.warm(b);
const current = depot.warm(a);
assert.equal(depot.warm(a), current);
assert.equal(await canceled, null);
const grid = await current;
assert.equal(calls, 2);
assert.equal(grid.w, bounds[a][2] - bounds[a][0] + 1);
assert.ok(grid.values.every(Number.isFinite));
depot.clear();
assert.ok(!(depot.current || depot.ready));

// El usuario cambia de idea varias veces con una matriz grande en curso.
const requests = [];
depot.worker = { postMessage: ({ id }) => requests.push(id) };
const pause = () => new Promise((resolve) => setImmediate(resolve));
const opening = depot.warm(a);
await pause();
const other = depot.warm(b);
await pause();
const final = depot.warm(a);
await pause();
assert.equal(requests.length, 1);
const done = () => {
  const id = requests.at(-1);
  depot.jobs.get(id).resolve(grid);
  depot.jobs.delete(id);
};
done();
await pause();
assert.equal(await opening, grid);
assert.equal(await other, null);
assert.equal(requests.length, 2);
done();
assert.equal(await final, grid);
depot.clear();
// Cerrar y abrir el mapa antes de que responda el Worker no duplica
// los 32 MB del relieve. Tras un error se permite reintentar.
const one = depot.open();
assert.equal(depot.open(), one);
await pause();
assert.equal(requests.length, 3);
depot.jobs.get(requests[2]).reject(Error('descarga interrumpida'));
depot.jobs.delete(requests[2]);
await assert.rejects(one, /interrumpida/);
const retry = depot.open();
await pause();
assert.equal(requests.length, 4);
done();
assert.equal(await retry, grid);
assert.equal(depot.opening, null);
assert.equal(depot.jobs.size, 0);
// Dos teselas pueden llegar tras pasar desde la silla al descenso.
const dem = Object.assign(Object.create(Survey.prototype), {
  limit: 39,
  tiles: new Map(),
  revision: 0,
  onChange() {},
});
for (let i = 0; i < 30; i++) dem.put(i, 0, i);
dem.trimTiles(8);
dem.put(30, 0, 30);
dem.put(31, 0, 31);
assert.equal(dem.tiles.size, 8);
assert.deepEqual([...dem.tiles.keys()], [24, 25, 26, 27, 28, 29, 30, 31]);
console.log(
  'Nieve · ' +
    tiles.size +
    ' teselas · ' +
    edges +
    ' bordes contiguos · ' +
    samples +
    ' cotas iguales a las contrarrelojes · reintento sin Worker correcto'
);
