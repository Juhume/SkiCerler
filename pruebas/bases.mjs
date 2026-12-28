import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Survey, triangular, inflate } from '../fuentes/dem.js';
import { Ground } from '../fuentes/relieve.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const survey = new Survey(get('ligero'));
const main = survey.grids[0];
assert.equal(main.bases.length - 1, 13);
const reference = get('ligero');
delete reference[0].bases;
const old = new Survey(reference);
let edges = 0,
  matched = 0,
  compared = 0,
  squaredError = 0;
const cache = new Map();

// La comprobación de nodos abarca el interior completo, también las
// coordenadas negativas y los límites entre teselas de 512 metros.
function height(x, z) {
  const i = Math.floor(x / 512),
    j = Math.floor(z / 512),
    key = i + j * 32;
  if (!cache.has(key)) {
    const script = readFileSync(new URL('../terreno/' + i + '_' + j + '.js', import.meta.url), 'utf8');
    if (cache.size >= 6) cache.delete(cache.keys().next().value);
    cache.set(key, inflate(script.split('"')[1], 1025, 1024, 32));
  }
  return cache.get(key)[2 * (z - j * 512) * 1025 + 2 * (x - i * 512)];
}

for (const tile of main.bases.slice(1)) {
  const r = tile.extent;
  for (let i = 0; i < tile.n; i++) {
    const t = i - r;
    for (const [x, z] of [
      [t, -r],
      [t, r],
      [-r, t],
      [r, t],
    ]) {
      const px = tile.x + x + 0.25,
        pz = tile.z + z + 0.25;
      const a = tile.sample(x, z),
        b = old.get(px, pz);
      assert.equal(a, b, 'Cambio de altura en el borde de un recorte');
      assert.ok(Math.abs(survey.get(px, pz) - a) < 1e-5);
      edges++;
    }
    for (let j = 0; j < tile.n; j++) {
      const d = Math.min(i, j, tile.n - 1 - i, tile.n - 1 - j);
      const x = tile.x + t,
        z = tile.z + j - r;
      const a = tile.h[j * tile.n + i];
      if (d > 0) assert.equal(main.local(x, z), tile);
      if (!(x % 16 || z % 16)) {
        const u = (x + main.extent) / 16,
          v = (z + main.extent) / 16;
        assert.equal(a, triangular(main.h, main.n, u, v));
      }
      if (d < 16) continue;
      assert.equal(a, height(x, z));
      matched++;
    }
  }
}

const terrain = new Ground(survey, 16);
for (const l of get('estacion').lifts.filter((l) => l.seats)) {
  for (const [x, z] of [l.nodes[0], l.nodes.at(-1)]) {
    assert.equal(survey.stepAt(x, z), 1, l.name);
    for (const step of [0.5, 1, 2, 4, 8, 16]) {
      const side = step * terrain.cells;
      const mesh = terrain.create(Math.floor(x / side) * side, Math.floor(z / side) * side, step, 0);
      for (let j = 0; j < mesh.out.length; j += 7) {
        const [u, h, v] = mesh.out.subarray(j, j + 3);
        assert.ok(Math.abs(survey.get(u, v) - h) < 0.0002, l.name + ' · cota de vértice desalineada');
      }
    }
    for (let i = -22; i <= 22; i++)
      for (let j = -22; j <= 22; j++) {
        const a = Math.round(x) + i,
          b = Math.round(z) + j;
        const h = survey.get(a + 0.25, b + 0.25);
        assert.equal(h, height(a, b), 'Paso junto al telesilla ' + l.name);
        squaredError += (old.get(a + 0.25, b + 0.25) - h) ** 2;
        compared++;
      }
  }
}
assert.equal(compared, 18 * 45 ** 2);
console.log(
  'Bases · ' +
    matched +
    ' nodos de 1 m verificados, ' +
    edges +
    ' extremos, ' +
    compared +
    ' muestras en torno a 18 terminales. Diferencia RMS frente a la vista de 16 m en esas muestras, en m',
  Math.sqrt(squaredError / compared).toFixed(3)
);
