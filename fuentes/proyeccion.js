import grid from '../datos/proyeccion.json' with { type: 'json' };
import { BOUNDS, clamp, inflate, mix } from './dem.js';

const [east, south] = BOUNDS;
export const width = 800,
  height = 650;
const { cols, rows, scale } = grid;
const dx = (2 * east) / (cols - 1),
  dz = (2 * south) / (rows - 1);
const step = width / (cols - 1);
let mesh;

// Primero se abre el circo en horizontal. Después se da profundidad al
// relieve en las columnas resultantes. Ambas funciones son monótonas en
// su eje. La misma rejilla de herramientas/panoramica.py pinta el fondo.
function sample(data, x, y) {
  const i = Math.min(cols - 2, Math.floor(x));
  const j = Math.min(rows - 2, Math.floor(y));
  const a = i + j * cols,
    b = a + cols;
  return mix(mix(data[a], data[a + 1], x - i), mix(data[b], data[b + 1], x - i), y - j);
}

function panorama(x, z) {
  const i = clamp((east - x) / dx, 0, cols - 1);
  const j = clamp((south - z) / dz, 0, rows - 1);
  const u = sample(mesh.u, i, j);
  return [u, sample(mesh.v, u / step, j)];
}

// En la celda que contiene el toque la inversa es lineal. La búsqueda
// binaria sólo localiza esa celda, no aproxima la posición del esquiador.
function inverse(target, end, at) {
  let lo = 0,
    hi = end;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (at(mid) < target) lo = mid;
    else hi = mid;
  }
  const start = at(lo);
  return lo + (target - start) / (at(hi) - start);
}

function terrain(u, v) {
  const col = u / step;
  if (v < sample(mesh.v, col, 0)) return null; // Cielo y sierras lejanas
  const row = inverse(v, rows - 1, (j) => sample(mesh.v, col, j));
  const i = inverse(u, cols - 1, (k) => sample(mesh.u, k, row));
  return [east - i * dx, south - row * dz];
}

const northUp = (x, z) => [width / 2 + x / 10, height / 2 + z / 10];
const topLines = new WeakMap(),
  panoramaLines = new WeakMap();

export function projection(north, focus) {
  if (!north && !mesh) {
    const unpack = (data) => inflate(data, cols, 0, scale, rows);
    mesh = { u: unpack(grid.u), v: unpack(grid.v) };
  }
  const base = north ? northUp : panorama;
  const cache = north ? topLines : panoramaLines;
  // Los tramos largos cambian de dirección en la panorámica. Pintura y
  // selección comparten el mismo trazo. La huella mutable se trata aparte.
  function points(line) {
    if (cache.has(line)) return cache.get(line);
    const out = [];
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i];
      if (!north && i) {
        const [a, b] = line[i - 1];
        const steps = Math.ceil(Math.hypot(x - a, z - b) / 20);
        for (let j = 1; j < steps; j++) out.push(base(mix(a, x, j / steps), mix(b, z, j / steps)));
      }
      out.push(base(x, z));
    }
    cache.set(line, out);
    return out;
  }

  let zoom = 1,
    left = 0,
    top = 0;
  if (focus) {
    // Una zona se centra sobre la parada, el punto libre o la posición en
    // pausa. Para una pista completa hay que incluir todas sus curvas.
    const line = focus.line ? points(focus.line) : [base(focus.x, focus.z)];
    const xs = line.map((p) => p[0]),
      ys = line.map((p) => p[1]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    zoom = Math.max(1, Math.min(5, 520 / (x1 - x0), 335 / (y1 - y0)));
    left = clamp((width - (x0 + x1) * zoom) / 2, width * (1 - zoom), 0);
    top = clamp((height - (y0 + y1) * zoom) / 2, height * (1 - zoom), 0);
  }
  const screen = ([u, v]) => [left + zoom * u, top + zoom * v];
  const project = (x, z) => screen(base(x, z));
  const polyline = (line) => (zoom === 1 ? points(line) : points(line).map(screen));
  function unproject(x, y) {
    const u = (x - left) / zoom,
      v = (y - top) / zoom;
    if (u < 0 || u > width || v < 0 || v > height) return null;
    return north ? [(u - width / 2) * 10, (v - height / 2) * 10] : terrain(u, v);
  }
  function heading(x, z, yaw) {
    if (north) return yaw;
    const a = 2 * Math.sin(yaw),
      b = 2 * Math.cos(yaw);
    const [u, v] = base(x - a, z + b),
      [p, q] = base(x + a, z - b);
    return Math.atan2(p - u, v - q);
  }
  return { zoom, left, top, project, polyline, unproject, heading };
}
