import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { LIGHTS } from '../fuentes/luz.js';
import { markers, markerShadows } from '../fuentes/esquiador.js';
import { GateWind } from '../fuentes/lonas.js';
import { COUNT, RELIEF } from '../fuentes/banderas.js';
import { NU, NV } from '../fuentes/tela.js';

// Columnas interiores que ganan la lona y su sombra con el viento.
const INNER = NU - 2;

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = read('referencias').paths,
  snow = read('circuitos');
const timings = [];
let largest = 0,
  sampled = 0,
  triangles = 0,
  bytes = 0;

// Cada nudo se separa de su reposo sólo hacia la cara de la lona, y los cosidos
// a los palos no se mueven. Las normales siguen a la forma que acaba de tomar.
function fabric(b, f, base) {
  const { nx, nz } = f,
    [start, end] = f.edges;
  const a = b.data;
  assert.equal(end - start, COUNT);
  const at = (j, k) => 7 * (start + j * NU + k);
  for (let j = 0; j < NV; j++)
    for (let k = 0; k < NU; k++) {
      const i = at(j, k);
      const dx = a[i] - base[i],
        dz = a[i + 2] - base[i + 2];
      if (k === 0 || k === NU - 1) assert.ok(dx === 0 && dz === 0);
      assert.equal(a[i + 1], base[i + 1]);
      assert.ok(Math.abs(dx * nz - dz * nx) < 0.0003);
      largest = Math.max(largest, Math.hypot(dx, dz));
      const [l, r, d, u] = [
        at(j, Math.max(0, k - 1)),
        at(j, Math.min(NU - 1, k + 1)),
        at(Math.max(0, j - 1), k),
        at(Math.min(NV - 1, j + 1), k),
      ];
      const across = [0, 1, 2].map((c) => a[r + c] - a[l + c]),
        up = [0, 1, 2].map((c) => a[u + c] - a[d + c]);
      const n = b.relief.subarray((RELIEF * i) / 7, (RELIEF * i) / 7 + 3);
      const dot = (v) => (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / Math.hypot(...v);
      assert.ok(
        Math.abs(Math.hypot(...n) - 1) < 1e-5 && Math.abs(dot(across)) < 1e-4 && Math.abs(dot(up)) < 1e-4
      );
      assert.ok(n[0] * nx + n[2] * nz > 0.5, 'normal hacia quien llega');
    }
  sampled++;
}

function shade(b, s, terrain) {
  const a = b.data;
  const area = (i, j, k) =>
    (a[j * 7] - a[i * 7]) * (a[k * 7 + 2] - a[i * 7 + 2]) -
    (a[k * 7] - a[i * 7]) * (a[j * 7 + 2] - a[i * 7 + 2]);
  for (let row = 0; row < s.rows; row++) {
    const v = s.start + 2 * row,
      e = s.extra + INNER * row;
    for (let j = e * 7; j < (e + INNER) * 7; j += 7) {
      assert.ok(Math.abs(a[j + 1] - terrain.height(a[j], a[j + 2]) - 0.022) < 0.0004);
      assert.equal(a[j + 6], a[v * 7 + 6]);
    }
    if (row + 1 === s.rows) continue;
    const k = s.first + 6 * row;
    assert.deepEqual([...b.index.subarray(k, k + 6)], [v, e, e + INNER, v, e + INNER, v + 2]);
    // No se admite invertir caras con el sol rasante. Dos caras
    // superpuestas oscurecerían dos veces la misma porción de nieve.
    const sign = Math.sign(area(v, v + 1, v + 3));
    for (let j = 0; j <= INNER; j++) {
      const x = j === 0 ? v : e + j - 1,
        y = j === INNER ? v + 1 : e + j;
      const z = j === INNER ? v + 3 : e + j + INNER,
        w = j === 0 ? v + 2 : e + j + INNER - 1;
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
  const buffers = [gates.stream, gates.reliefStream, shadows.stream, shadows.geo.index];
  const original = gates.data.slice(),
    facing = gates.relief.slice();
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
    assert.deepEqual(gates.relief, facing);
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
  assert.deepEqual(gates.relief, facing);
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
  'triángulos extra · costuras, normales, sombras, cámara, ahorro y rebobinado'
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
