import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { packSnow } from '../herramientas/nieve.mjs';
import { gridFor, openGrid } from '../fuentes/nieve.js';
import { readSnow, snowHeights, edge, headerSize } from '../fuentes/teselas_nieve.js';
import { SnowDepot } from '../fuentes/red.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const original = get('nieve_jornada');
const layout = get('jornada');
const archive = packSnow(original);
const packed = readSnow(archive);
const oldLength = deflateSync(JSON.stringify(original)).length;
assert(archive.length < 0.88 * oldLength);
const same = (a, b) =>
  assert(
    Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(
      Buffer.from(b.buffer, b.byteOffset, b.byteLength)
    )
  );
const grid = await openGrid(packed),
  source = await openGrid(original);
for (const k of ['index', 'bases', 'values']) same(grid[k], source[k]);
let cells = 0;
const routes = Object.values(layout.bounds);
for (const bounds of routes) {
  const a = gridFor(bounds, layout.side, original),
    b = gridFor(bounds, layout.side, packed);
  same(a.values, b.values);
  cells += a.values.length;
}
// En la estación hay una sola copia de cada ArrayBuffer incluso al pasar al worker.
const clone = Object.values(structuredClone(packed));
assert.equal(new Set(clone.map((b) => b[1].buffer)).size, 1);
assert.equal(new Set(clone.map((b) => b[2])).size, 1);
const [first, second] = clone;
assert.notEqual(first[1].byteOffset, second[1].byteOffset);
assert.throws(() => readSnow(archive.subarray(1)), /Paquete/);
assert.throws(() => readSnow(archive.subarray(0, -1)), /Paquete/);
assert.throws(() => readSnow(archive.subarray(0, headerSize + 6)), /Paquete/);
const broken = Buffer.from(archive);
broken.writeUInt16LE(65535, 6);
assert.throws(() => readSnow(broken), /Paquete/);
assert.throws(() => snowHeights(first[1].subarray(0, 8), first[2]), /Paquete/);
const raw = Buffer.alloc(2 * edge * edge);
for (const val of [0, 1, 255]) {
  raw.fill(val);
  const a = { '0,0': [2048, deflateSync(raw).toString('base64')] };
  const b = readSnow(packSnow(a));
  same((await openGrid(a)).values, (await openGrid(b)).values);
}
const savedFetch = globalThis.fetch;
try {
  let requests = 0;
  globalThis.fetch = async () =>
    ++requests === 1 ? new Response('Error', { status: 503 }) : new Response(archive);
  const depot = new SnowDepot({ dayUrl: 'terreno/jornada.bin' });
  await assert.rejects(depot.load(), /503/);
  const [a, b] = await Promise.all([depot.load(), depot.load()]);
  assert.equal(requests, 2);
  assert.equal(a, b);
  const group = Object.keys(layout.bounds)[0];
  const local = await depot.warm(group);
  same(local.values, gridFor(layout.bounds[group], layout.side, original).values);
} finally {
  globalThis.fetch = savedFetch;
}
console.log(
  'Nieve idéntica en',
  grid.values.length,
  'cotas y',
  cells,
  'muestras de',
  routes.length,
  'grupos.',
  oldLength,
  '→',
  archive.length,
  'bytes.'
);
if (process.argv.includes('--medir')) {
  const timings = [[], []],
    modes = [original, packed];
  for (const index of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0]) {
    const start = performance.now();
    const result = await openGrid(modes[index]);
    const duration = performance.now() - start;
    same(result.values, grid.values);
    timings[index].push(+duration.toFixed(3));
  }
  console.log(
    JSON.stringify({
      version: process.version,
      zlib: timings[0],
      rans: timings[1],
      output: grid.values.byteLength,
      sizes: [oldLength, archive.length],
    })
  );
}
