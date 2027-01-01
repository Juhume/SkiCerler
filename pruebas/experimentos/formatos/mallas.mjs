import assert from 'node:assert/strict';
import { deflateSync, inflateSync } from 'node:zlib';
import { bytes } from '../../../fuentes/codec.js';
import { Part } from '../../../fuentes/taller.js';
import { packDelta, restore } from './delta.mjs';
import { benchmark, resource, root, sha256, sum } from './comun.mjs';

export const pack = (value) => deflateSync(JSON.stringify(value));
export const unpack = (data) => JSON.parse(new TextDecoder().decode(inflateSync(data)));
const sources = ['sillas', 'terminales', 'telesquis', 'accesos', 'canones', 'pinos'];
const files = sources.map((name) => JSON.parse(root('datos/' + name + '.json')));
export const models = Object.assign({}, ...files);
const input = resource('modelos.bin');
const deployed = unpack(input);
export const passengers = deployed.passengers;
assert.equal(Object.keys(models).length, 58);
assert.equal(typeof passengers, 'string');
const same = JSON.stringify(deployed.models) === JSON.stringify(models);
// Después de integrar un filtro en la web se puede recrear el paquete anterior
// con los cinco JSON originales, conservando el worker real de esta compilación.
const baseline = same ? input : pack({ models, passengers });
export const reference = Object.fromEntries(
  Object.entries(models).map(([name, part]) => [name, new Part(part)])
);

export function verify({ models: decoded, passengers: code }) {
  assert.equal(code === passengers, true, 'Worker de pasajeros modificado');
  assert.deepEqual(Object.keys(decoded).sort(), Object.keys(reference).sort());
  for (const [name, expected] of Object.entries(reference)) {
    const actual = decoded[name];
    for (const channel of ['n', 'j', 'data', 'normals', 'index', 'foliage']) {
      assert.deepEqual(actual[channel], expected[channel], name + ' · ' + channel);
    }
    assert.ok(
      actual.index.every((v) => v < actual.n),
      name + ' · índice fuera de la malla'
    );
  }
  // Bytes mantenidos por las vistas que salen al renderer. No incluye el heap ni los temporales.
  const buffers = new Set();
  for (const part of Object.values(decoded)) {
    for (const key of ['data', 'normals', 'index', 'foliage']) {
      if (part[key]) buffers.add(part[key].buffer);
    }
  }
  return {
    exactParts: Object.keys(decoded).length,
    retainedArrayBuffers: sum([...buffers], (b) => b.byteLength),
  };
}

// La misma reconstrucción que Part, incluidas las coordenadas del tronco.
// Se compara la salida completa contra Part de producción antes de medirla.
export function assemble(n, index, pos, attrs, normals, foliage) {
  const data = new Float32Array(7 * n);
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let d = 0; d < 3; d++) {
      data[7 * i + d] = pos[i + d * n] * 0.001;
      data[7 * i + 3 + d] = attrs[i + d * n] / 255;
      out[3 * i + d] = normals[i + d * n] / 127;
    }
    data[7 * i + 6] = 2 * attrs[i + 3 * n] + attrs[i + 4 * n] / 255;
    if (foliage && data[7 * i + 1] < -0.081) data[7 * i + 1] -= 1.07;
  }
  return { n, j: index.length, data, normals: out, index, foliage };
}

export function axes(foliage) {
  if (!foliage) return;
  const f = bytes(foliage.axes);
  assert.equal(f.length, 28 * foliage.count);
  return new Int16Array(f.buffer, f.byteOffset, f.length / 2);
}

function decodeDelta({ n, j, mesh, delta, foliage }) {
  const a = bytes(mesh);
  assert.equal(a.length, 14 * n + 2 * j);
  const { pos, index } = restore(a, n, j, delta);
  const normals = new Int8Array(a.buffer, a.byteOffset + 11 * n, 3 * n);
  return assemble(n, index, pos, a.subarray(6 * n, 11 * n), normals, axes(foliage));
}

function decode(packed, mode) {
  const { models: parts, passengers } = unpack(packed);
  for (const [name, part] of Object.entries(parts))
    parts[name] = mode === 1 || mode === 2 ? decodeDelta(part) : new Part(part);
  return { models: parts, passengers };
}

export async function measureDelta() {
  const variants = {};
  const cases = {};
  const names = ['original', 'indices', 'positionsIndices', 'split'];
  for (let mode = 0; mode <= 3; mode++) {
    const id = names[mode];
    const parts = {};
    for (const [name, part] of Object.entries(models)) {
      parts[name] = mode ? packDelta(part, mode) : part;
      if (mode) {
        const { n, j } = part;
        const raw = bytes(parts[name].mesh);
        const { pos, index } = restore(raw, n, j, mode);
        raw.set(new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength), 0);
        raw.set(new Uint8Array(index.buffer, index.byteOffset, index.byteLength), 14 * n);
        assert.deepEqual(raw, bytes(part.mesh), name + ' · datos enteros');
      }
    }
    const packed = mode ? pack({ models: parts, passengers }) : baseline;
    cases[id] = () => decode(packed, mode);
    variants[id] = { packedBytes: packed.length, ...verify(cases[id]()) };
  }
  const times = await benchmark(cases);
  for (const id of names) variants[id].decodeMs = times[id];
  const parts = Object.values(models);
  return {
    input: { bytes: input.length, sha256: sha256(input), original: same, ...verify(decode(input, 0)) },
    sources: files.map((file, i) => ({ name: sources[i], parts: Object.keys(file).length })),
    vertices: sum(parts, (p) => p.n),
    indices: sum(parts, (p) => p.j),
    branches: sum(parts, (p) => p.foliage?.count || 0),
    variants,
  };
}
