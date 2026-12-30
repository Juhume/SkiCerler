import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { LIGHTS } from '../fuentes/luz.js';
import { markers, markerShadows } from '../fuentes/esquiador.js';
import { GateWind } from '../fuentes/lonas.js';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = read('referencias').paths,
  snow = read('circuitos');
const timings = [];
let largest = 0,
  sampled = 0,
  triangles = 0,
  bytes = 0;

function fabric(b, f, base) {
  const { edges, ink, nx, nz } = f;
  const a = b.data;
  const equal = (u, v, other = a) => {
    for (let c = 0; c < 3; c++) assert.equal(a[u * 7 + c], other[v * 7 + c]);
  };
  let mark = 0;
  for (let j = 0; j < edges.length - 1; j++) {
    const first = edges[j],
      end = edges[j + 1];
    for (let row = 0; row < 3; row++) {
      const i = first + 4 * row;
      if (j === 0) {
        equal(i, i, base);
        equal(i + 3, i + 3, base);
      }
      if (j === edges.length - 2) {
        equal(i + 1, i + 1, base);
        equal(i + 2, i + 2, base);
      } else {
        equal(i + 1, end + row * 4);
        equal(i + 2, end + row * 4 + 3);
      }
      if (row < 2) {
        equal(i + 3, i + 4);
        equal(i + 2, i + 5);
      }
    }
    // Los triángulos blancos se mantienen a 6 mm de su cara, incluso
    // en coordenadas mundiales alejadas del origen y con cámara rasante.
    for (let i = first + 12; i < end; i++) {
      const t = ink[mark++];
      const error = (c, n) =>
        a[7 * i + c] - 0.006 * n - ((1 - t) * a[7 * first + c] + t * a[7 * (first + 1) + c]);
      assert.ok(Math.hypot(error(0, nx), error(2, nz)) < 0.00055);
    }
    for (let i = first * 7; i < end * 7; i += 7) {
      const dx = a[i] - base[i],
        dz = a[i + 2] - base[i + 2];
      assert.equal(a[i + 1], base[i + 1]);
      assert.ok(Math.abs(dx * nz - dz * nx) < 0.0003);
      largest = Math.max(largest, Math.hypot(dx, dz));
    }
  }
  assert.equal(mark, ink.length);
  sampled++;
}

function shade(b, s, terrain) {
  const a = b.data;
  const area = (i, j, k) =>
    (a[j * 7] - a[i * 7]) * (a[k * 7 + 2] - a[i * 7 + 2]) -
    (a[k * 7] - a[i * 7]) * (a[j * 7 + 2] - a[i * 7 + 2]);
  for (let row = 0; row < s.rows; row++) {
    const v = s.start + 2 * row,
      e = s.extra + 6 * row;
    for (let j = e * 7; j < (e + 6) * 7; j += 7) {
      assert.ok(Math.abs(a[j + 1] - terrain.height(a[j], a[j + 2]) - 0.022) < 0.0004);
      assert.equal(a[j + 6], a[v * 7 + 6]);
    }
    if (row + 1 === s.rows) continue;
    const k = s.first + 6 * row;
    assert.deepEqual([...b.index.subarray(k, k + 6)], [v, e, e + 6, v, e + 6, v + 2]);
    // No se admite invertir caras con el sol rasante. Dos caras
    // superpuestas oscurecerían dos veces la misma porción de nieve.
    const sign = Math.sign(area(v, v + 1, v + 3));
    for (let j = 0; j < 7; j++) {
      const x = j === 0 ? v : e + j - 1,
        y = j === 6 ? v + 1 : e + j;
      const z = j === 6 ? v + 3 : e + j + 6,
        w = j === 0 ? v + 2 : e + j + 5;
      assert.ok(sign * area(x, y, z) >= -0.0002);
      assert.ok(sign * area(x, z, w) >= -0.0002);
    }
  }
}

for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const gates = markers(course),
    shadows = markerShadows(course);
  const effect = new GateWind(gates, shadows, course.snow);
  const camera = { position: course.gates[0] };
  const buffers = [gates.stream, shadows.stream, shadows.geo.index];
  const original = gates.data.slice();
  const still = shadows.index.slice(0, shadows.j);
  const frame = (seconds, state = {}, limits = {}) => {
    for (const b of buffers) b.clearUpdateRanges();
    effect.update(camera, { seconds, ...state }, { quality: 'alta', ...limits });
    assert.ok(gates.mesh.visible && shadows.mesh.visible);
    assert.equal(shadows.geo.drawRange.count, shadows.j);
    assert.ok(shadows.n * 7 <= shadows.data.length && shadows.j <= shadows.index.length);
  };
  const snapshot = () => [
    gates.data.slice(0, 7 * gates.n),
    shadows.data.slice(0, 7 * shadows.n),
    shadows.index.slice(0, shadows.j),
  ];
  const versions = () => buffers.map((b) => b.version);
  for (const [state, limits] of [
    [{ stable: true }],
    [{}, { quality: 'baja' }],
    [{}, { slow: 1 }],
    [{}, { constrained: true }],
    [{}, { windEnabled: false }],
    ...['low', 'stalled', 'slowStart'].map((k) => [{}, { budget: { [k]: 1 } }]),
  ]) {
    frame(1);
    assert.notDeepEqual(gates.data, original);
    frame(1, state, limits);
    assert.deepEqual(gates.data, original);
    assert.deepEqual(shadows.index.subarray(0, shadows.j), still);
    const before = versions();
    frame(2, state, limits);
    assert.deepEqual(versions(), before);
  }
  frame(2);
  const saved = snapshot(),
    frozen = versions();
  camera.position = { x: 8000, z: 8000 };
  frame(2, { photo: true });
  assert.deepEqual(versions(), frozen);
  assert.deepEqual(snapshot(), saved);
  frame(5);
  assert.deepEqual(gates.data, original);
  camera.position = course.gates[0];
  frame(2);
  assert.deepEqual(snapshot(), saved);
  frame(2.07);
  assert.notDeepEqual(snapshot()[0], saved[0]);
  assert.notDeepEqual(snapshot()[1], saved[1]);
  assert.deepEqual(snapshot()[2], saved[2]);
  assert.equal(shadows.geo.index.updateRanges.length, 0);

  for (const light of LIGHTS) {
    markerShadows(course, light, shadows);
    const base = shadows.j;
    for (const gate of course.gates) {
      effect.focus = gate;
      frame(0.5 + gate.i);
      triangles = Math.max(triangles, (shadows.j - base) / 3);
      assert.ok(shadows.index.subarray(0, shadows.j).every((i) => i < shadows.n));
      for (let i = 0; i < gates.panels.length; i++) {
        const f = gates.panels[i];
        if (f.fade) {
          fabric(gates, f, original);
          shade(shadows, shadows.panels[i], course.snow);
        } else {
          const a = f.edges[0] * 7,
            b = f.edges.at(-1) * 7;
          assert.deepEqual(gates.data.subarray(a, b), original.subarray(a, b));
        }
      }
    }
  }
  if (process.argv.includes('--medir')) {
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 180; i++) {
        effect.focus = course.at((i / 180) * course.length);
        const state = { seconds: i / 18 },
          renderer = { quality: 'media' };
        for (const b of buffers) b.clearUpdateRanges();
        const start = performance.now();
        effect.update(camera, state, renderer);
        const ms = performance.now() - start;
        if (k && gates.stream.updateRanges.length) {
          timings.push(ms);
          const total = buffers.reduce(
            (sum, b) =>
              sum + b.updateRanges.reduce((n, range) => n + range.count * b.array.BYTES_PER_ELEMENT, 0),
            0
          );
          bytes = Math.max(bytes, total);
        }
      }
  }
}
assert.ok(largest > 0.01 && largest < 0.037);
console.log(
  'Lonas ·',
  sampled,
  'proyecciones · máximo',
  (100 * largest).toFixed(2),
  'cm y',
  triangles,
  'triángulos extra · costuras, tinta, sombras, cámara, ahorro y rebobinado'
);
if (timings.length) {
  timings.sort((x, y) => x - y);
  const ms = (p) => timings[Math.floor(p * timings.length)].toFixed(4);
  console.log(
    timings.length,
    'cuadros con cambios · CPU p50/p95 en ms',
    ms(0.5),
    ms(0.95),
    '· máximo',
    bytes,
    'bytes marcados'
  );
}
