// Corta el relieve de Cerler en láminas para la pantalla de carga.
// Uso: node herramientas/maqueta.mjs. Escribe fuentes/laminas.js.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Survey } from '../fuentes/dem.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { pack } from '../fuentes/maqueta.js';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const data = (name) => JSON.parse(fs.readFileSync('datos/' + name + '.json', 'utf8'));

// Disco que reúne las cuatro bajadas y las tres cumbres, en metros locales.
const center = [-1080, 60];
const radius = 2760;
// Una unidad del dibujo son cuatro metros, menos de un píxel en pantalla.
const unit = 4;
const cell = 20;
const sheets = 20;

const dem = new Survey(data('niveles'));
const n = 2 * Math.ceil((radius + 3 * cell) / cell) + 1;
const at = (i) => (i - (n - 1) / 2) * cell;

function blur(h, passes) {
  let a = h;
  for (let p = 0; p < passes; p++)
    for (const step of [1, n]) {
      const b = new Float32Array(a.length);
      for (let k = 0; k < a.length; k++) {
        const c = step === 1 ? k % n : (k / n) | 0;
        const prev = c > 0 ? a[k - step] : a[k];
        const next = c < n - 1 ? a[k + step] : a[k];
        b[k] = (prev + 2 * a[k] + next) / 4;
      }
      a = b;
    }
  return a;
}

const raw = new Float32Array(n * n);
for (let j = 0; j < n; j++)
  for (let i = 0; i < n; i++) raw[j * n + i] = dem.base(center[0] + at(i), center[1] + at(j));
const height = blur(raw, 3);

let low = Infinity,
  high = -Infinity;
for (let j = 0; j < n; j++)
  for (let i = 0; i < n; i++)
    if (Math.hypot(at(i), at(j)) < radius) {
      low = Math.min(low, height[j * n + i]);
      high = Math.max(high, height[j * n + i]);
    }
const floor = Math.floor(low / 10) * 10;
const step = Math.floor((high - floor) / sheets);

// Contorno cerrado de la zona que queda por encima de una cota y dentro del disco.
function outline(level) {
  const f = (i, j) => Math.min(height[j * n + i] - level, radius - Math.hypot(at(i), at(j))) || 1e-6;
  const next = new Map();
  const cross = (i, j, p, q) => {
    const a = f(i + p[0], j + p[1]),
      b = f(i + q[0], j + q[1]),
      t = a / (a - b);
    return [at(i + p[0] + (q[0] - p[0]) * t), at(j + p[1] + (q[1] - p[1]) * t)];
  };
  const key = (i, j, side) => {
    // Los lados izquierdo y superior bastan para nombrar cualquier arista.
    if (side === 0) return i + ',' + j + ',h';
    if (side === 1) return i + 1 + ',' + j + ',v';
    if (side === 2) return i + ',' + (j + 1) + ',h';
    return i + ',' + j + ',v';
  };
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const inside = corners.map(([a, b]) => f(i + a, j + b) > 0);
      const enter = [],
        leave = [];
      for (let s = 0; s < 4; s++) {
        const a = inside[s],
          b = inside[(s + 1) % 4];
        if (a && !b) enter.push(s);
        if (!a && b) leave.push(s);
      }
      enter.forEach((s, k) => {
        const e = leave[k] ?? leave[0];
        next.set(key(i, j, s), {
          to: key(i, j, e),
          point: cross(i, j, corners[s], corners[(s + 1) % 4]),
        });
      });
    }
  const loops = [];
  while (next.size) {
    const first = next.keys().next().value;
    const loop = [];
    for (let k = first; next.has(k);) {
      const { to, point } = next.get(k);
      next.delete(k);
      loop.push(point);
      k = to;
    }
    loops.push(loop);
  }
  return loops;
}

const area = (loop) =>
  loop.reduce((sum, [x, z], i) => {
    const [u, v] = loop[(i + 1) % loop.length];
    return sum + x * v - u * z;
  }, 0) / 2;

function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x0, z0] = points[a],
      [x1, z1] = points[b];
    const dx = x1 - x0,
      dz = z1 - z0,
      size = Math.hypot(dx, dz);
    let worst = tolerance,
      index = 0;
    for (let i = a + 1; i < b; i++) {
      const [x, z] = points[i];
      const d = size ? Math.abs((x - x0) * dz - (z - z0) * dx) / size : Math.hypot(x - x0, z - z0);
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (!index) continue;
    keep[index] = 1;
    stack.push([a, index], [index, b]);
  }
  return points.filter((_, i) => keep[i]);
}
const grid = ([x, z]) => [Math.round(x / unit), Math.round(z / unit)];

const cuts = [];
for (let i = 0; i < sheets; i++) {
  const loops = outline(floor + i * step)
    .filter((loop) => Math.abs(area(loop)) > 5200)
    .map((loop) =>
      pack(
        simplify([...loop, loop[0]], 5)
          .slice(0, -1)
          .map(grid)
      )
    );
  cuts.push(loops.join(' '));
}

// Las bajadas y los remontes van impresos en el papel.
const inside = (line) => {
  const runs = [[]];
  for (const [x, z] of line) {
    const p = [x - center[0], z - center[1]];
    if (Math.hypot(...p) < radius - 30) runs.at(-1).push(p);
    else if (runs.at(-1).length) runs.push([]);
  }
  return runs.filter((r) => r.length > 1);
};
const print = (paths, tolerance) =>
  paths
    .flatMap((p) => inside(p.line))
    .map((line) => pack(simplify(line, tolerance).map(grid)))
    .join(' ');
const { paths } = data('referencias');
const length = ({ line }) =>
  line.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
const courses = new Map(CIRCUITS.map((c) => [c.id, c]));
const pistes = paths.filter((p) => !p.lift && p.level && !courses.has(p.id) && length(p) > 260);
const lifts = paths.filter((p) => p.lift && length(p) > 420);

const out = {
  center,
  radius,
  unit,
  floor,
  step,
  top: Math.round(high),
  cuts,
  pistes: print(pistes, 7),
  lifts: print(lifts, 12),
  courses: CIRCUITS.map((c) => [c.color, print([paths.find((p) => p.id === c.id)], 4)]),
};
const text =
  '// Generado por herramientas/maqueta.mjs a partir del MDT del IGN y de OSM.\nexport default ' +
  JSON.stringify(out, null, 1).replaceAll('\n  ', '\n ') +
  ';\n';
fs.writeFileSync('fuentes/laminas.js', text);
console.log(
  { low, high, floor, step, kib: +(text.length / 1024).toFixed(1), points: cuts.join('').length / 2 },
  pistes.length + ' pistas',
  lifts.length + ' remontes'
);
