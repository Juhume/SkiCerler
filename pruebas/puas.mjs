// Nada de lo que el láser midió sobre el suelo puede volver a ser montaña:
// vallas, lanzas, tubos y cables salen en el MDT como agujas de hasta 20 m.
// Las quita herramientas/depurar_nieve.py con datos/instalaciones.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { heights } from '../fuentes/codec.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const get = (name) => JSON.parse(read('../datos/' + name + '.json'));
const inflate = (text, n, base, scale) => heights(inflateSync(Buffer.from(text, 'base64')), n, base, scale);
const installations = get('instalaciones');
const { paths } = get('referencias');

// Agujas naturales a menos de 150 m de una pista o un remonte, revisadas una
// a una con la ortofoto: bloques sueltos, tocones y pies de pino.
const NATURAL = [
  [-1776.75, -1613.25], [-2683.75, -379.75], [-2829.75, -45.75], [-1915.25, 51.25],
  [159.75, 510.25], [-1450.75, 641.75], [-1402.75, 695.75], [765.25, 1204.25],
  [742.75, 1209.25], [747.25, 1209.75], [-343.75, 1211.25], [766.25, 1211.25],
  [-449.25, 1567.25], [-445.75, 1621.25], [-489.75, 1664.25], [2632.25, 1700.25],
  [-426.25, 1702.75], [1880.25, 1748.25], [-1202.25, 1755.25], [1863.75, 1759.25],
  [-1232.25, 1795.75], [-1193.25, 1844.75], [-1108.25, 1957.25], [-994.25, 2035.25],
  [-936.75, 2094.25], [-1059.75, 2198.75], [-1048.75, 2211.25],
]; // prettier-ignore

const median = (list) => {
  const a = Float64Array.from(list).sort();
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};
// Distancia en planta a una línea de uno o más puntos.
function away(line, x, z) {
  let best = Infinity;
  for (let i = 0; i < Math.max(1, line.length - 1); i++) {
    const [ax, az] = line[i],
      [bx, bz] = line[i + 1] ?? line[i];
    const dx = bx - ax,
      dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

// Lo que alcanza la vista de quien baja o sube. Malla de 8 m.
const CELL = 8,
  SIDE = 1024,
  reach = new Uint8Array(SIDE * SIDE);
for (const { line } of paths) {
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1],
      [bx, bz] = line[i];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / CELL);
    for (let k = 0; k <= steps; k++) {
      const u = Math.floor((ax + ((bx - ax) * k) / steps + 4096) / CELL),
        v = Math.floor((az + ((bz - az) * k) / steps + 4096) / CELL);
      for (let q = Math.max(0, v - 18); q <= Math.min(SIDE - 1, v + 18); q++) {
        const w = Math.floor(Math.sqrt(18.7 ** 2 - (q - v) ** 2));
        reach.fill(1, q * SIDE + Math.max(0, u - w), q * SIDE + Math.min(SIDE, u + w + 1));
      }
    }
  }
}

// Las teselas se leen por filas: cada una necesita el borde de sus vecinas.
const N = 1025,
  PAD = 11,
  W = N + 2 * PAD;
const cache = new Map();
function tile(i, j) {
  if (i < -8 || i > 7 || j < -7 || j > 6) return null;
  const key = i + '_' + j;
  if (!cache.has(key)) {
    const text = read(`../terreno/${key}.js`).match(/"([^"]+)"/)[1];
    cache.set(key, inflate(text, N, 1024, 32));
    if (cache.size > 50) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}
// Rejilla de n nodos por lado con pad nodos de las vecinas. Fuera, NaN.
function padded(get, i, j, n, pad) {
  const w = n + 2 * pad,
    h = new Float32Array(w * w).fill(NaN);
  for (let b = -1; b <= 1; b++) {
    for (let a = -1; a <= 1; a++) {
      const t = get(i + a, j + b);
      if (!t) continue;
      const u = a * (n - 1) + pad,
        v = b * (n - 1) + pad;
      const from = Math.max(0, -u),
        to = Math.min(n, w - u);
      for (let z = Math.max(0, -v); z < Math.min(n, w - v); z++)
        h.set(t.subarray(z * n + from, z * n + to), (z + v) * w + u + from);
    }
  }
  return h;
}

// Una aguja: sobresale del plano que forman los 5 m de alrededor, se acaba en
// menos de tres celdas y ese plano es liso. La roca de verdad no está sola.
const PAIRS = [[5, 0], [5, 1], [4, 3], [3, 4], [1, 5], [0, 5], [-1, 5], [-3, 4], [-4, 3], [-5, 1]]; // prettier-ignore
const ACROSS = [-3, -1, 0, 1, 3];
const RING = [];
for (let v = -10; v <= 10; v++) {
  for (let u = -10; u <= 10; u++) if (Math.hypot(u, v) >= 4 && Math.hypot(u, v) <= 10.4) RING.push([u, v]);
}
function needle(h, w, k) {
  const at = (u, v) => h[k + v * w + u];
  const base = median(PAIRS.map(([u, v]) => (at(u, v) + at(-u, -v)) / 2));
  const gx = median(ACROSS.map((v) => (at(5, v) - at(-5, v)) / 10)),
    gz = median(ACROSS.map((u) => (at(u, 5) - at(u, -5)) / 10));
  const over = (u, v) => at(u, v) - base - gx * u - gz * v;
  const tall = over(0, 0);
  let wide = -Infinity;
  for (let b = -2; b <= 0; b++) {
    for (let a = -2; a <= 0; a++) {
      let low = Infinity;
      for (let v = b; v < b + 3; v++) for (let u = a; u < a + 3; u++) low = Math.min(low, over(u, v));
      wide = Math.max(wide, low);
    }
  }
  return { tall, thin: tall - wide, rough: () => median(RING.map(([u, v]) => Math.abs(over(u, v)))) };
}
// Cimas que superan medio metro la media de sus lados en los dos ejes.
function* peaks(h) {
  for (let z = PAD; z < PAD + N - 1; z++) {
    for (let k = z * W + PAD, end = k + N - 1; k < end; k++) {
      const y = h[k];
      if (!(2 * y - h[k - 5] - h[k + 5] > 1 && 2 * y - h[k - 5 * W] - h[k + 5 * W] > 1)) continue;
      if (y < h[k - 1] || y < h[k + 1] || y < h[k - W] || y < h[k + W]) continue;
      if (y < h[k - W - 1] || y < h[k - W + 1] || y < h[k + W - 1] || y < h[k + W + 1]) continue;
      yield k;
    }
  }
}

// Las capas gruesas son las mismas cotas que las teselas, no otro relieve.
const four = (([a]) => inflate(a.h, 2049, a.base, a.scale))(get('niveles'));
const sixteen = (([a]) => inflate(a.h, 513, a.base, a.scale))(get('ligero'));
function sameLayers(t, i, j) {
  for (let z = 0; z < N; z += 8) {
    for (let x = 0; x < N; x += 8) {
      const y = t[z * N + x],
        u = (i + 8) * 128 + x / 8,
        v = (j + 8) * 128 + z / 8;
      assert.equal(four[v * 2049 + u], y, `capa de 4 m en la tesela ${i}_${j}`);
      if (u % 4 || v % 4) continue;
      assert.ok(Math.abs(sixteen[(v / 4) * 513 + u / 4] - y) < 0.13, `capa de 16 m en la tesela ${i}_${j}`);
    }
  }
}

// La nieve preparada redondea una aguja en un cono. Se compara con el relieve
// ya limpio en el mismo nodo: un bulto que no está en él lo puso una máquina.
const snow = get('nieve_jornada'),
  { side } = get('jornada');
const blocks = new Map();
function block(i, j) {
  const key = i * side + ',' + j * side;
  if (!snow[key]) return null;
  if (!blocks.has(key)) blocks.set(key, inflate(snow[key][1], side + 1, snow[key][0], 64));
  return blocks.get(key);
}
// Altura sobre la media de sus lados a 4 m: la menor de las cuatro direcciones.
const bulge = (h, w, k, s) =>
  h[k] - Math.max(...[4, 4 * w, 3 * w + 3, 3 * w - 3].map((q) => (h[k + s * q] + h[k - s * q]) / 2));
const fills = Object.values(get('rellanos'));
const filled = (x, z) =>
  fills.some((f) => x >= f.x - 5 && x <= f.x + f.w + 4 && z >= f.z - 5 && z <= f.z + f.l + 4);
const kept = installations.filter((o) => o.nieve === false);
for (const o of kept) assert.ok(o.motivo, `Falta el motivo para conservar «${o.nombre}» en la nieve`);

const found = [],
  lumps = [],
  used = new Set(),
  reserved = new Set();
let nodes = 0;
for (let j = -7; j <= 6; j++) {
  for (let i = -8; i <= 7; i++) {
    sameLayers(tile(i, j), i, j);
    const x0 = i * 512 + 0.25,
      z0 = j * 512 + 0.25;
    const h = padded(tile, i, j, N, PAD);
    const close = installations.filter(({ linea }) =>
      linea.some(([x, z]) => x > x0 - 60 && x < x0 + 572 && z > z0 - 60 && z < z0 + 572)
    );
    for (const k of peaks(h)) {
      const x = x0 + ((k % W) - PAD) / 2,
        z = z0 + (Math.floor(k / W) - PAD) / 2;
      const o = close.find((o) => away(o.linea, x, z) <= o.radio);
      if (!o && !reach[Math.floor((z + 4096) / CELL) * SIDE + Math.floor((x + 4096) / CELL)]) continue;
      const { tall, thin, rough } = needle(h, W, k);
      // Donde ya se quitó algo no puede quedar ni media aguja.
      if (!(thin > (o ? 0.6 : 1.2) && (o || thin > 0.65 * tall) && rough() < 0.15)) continue;
      const known = NATURAL.findIndex(([a, b]) => Math.hypot(a - x, b - z) < 2);
      if (known >= 0) used.add(known);
      else found.push(`(${x}, ${z}) ${thin.toFixed(1)} m${o ? ' · ' + o.nombre : ''}`);
    }

    const pad = 4,
      w = side + 1 + 2 * pad;
    for (let b = 0; b < 512 / side; b++) {
      for (let a = 0; a < 512 / side; a++) {
        const bi = (i * 512) / side + a,
          bj = (j * 512) / side + b;
        if (!block(bi, bj)) continue;
        const s = padded(block, bi, bj, side + 1, pad);
        for (let v = 0; v < side; v++) {
          for (let u = 0; u < side; u++) {
            const k = (v + pad) * w + u + pad,
              y = s[k];
            nodes++;
            if (!(2 * y - s[k - 4] - s[k + 4] > 0.6 && 2 * y - s[k - 4 * w] - s[k + 4 * w] > 0.6)) continue;
            const over = bulge(s, w, k, 1);
            if (!(over > 0.25)) continue;
            const q = (PAD + 2 * (b * side + v)) * W + PAD + 2 * (a * side + u);
            let real = 0;
            for (let n = 0; n < 49 && real + 0.2 <= over; n++)
              real = Math.max(real, bulge(h, W, q + (Math.floor(n / 7) - 3) * W + (n % 7) - 3, 2) || 0);
            if (real + 0.2 > over) continue;
            const x = bi * side + u + 0.25,
              z = bj * side + v + 0.25;
            if (filled(x, z)) continue;
            const o = kept.find((o) => away(o.linea, x, z) <= o.radio + 3);
            if (o) reserved.add(o.nombre);
            else lumps.push(`(${x}, ${z}) ${over.toFixed(2)} m, y en el relieve ${real.toFixed(2)} m`);
          }
        }
      }
    }
  }
}
const list = (title, lines) =>
  `${title}:\n  ${lines.slice(0, 20).join('\n  ')}\n  (${lines.length} en total)`;
assert.equal(found.length, 0, list('Agujas en las teselas, sin revisar o ya retiradas', found));
assert.equal(lumps.length, 0, list('Bultos en la nieve que no están en el relieve', lumps));
assert.equal(used.size, NATURAL.length, 'sobra algún sitio en NATURAL');
console.log(
  `Relieve sin agujas · ${installations.length} instalaciones alisadas · ${used.size} rocas y tocones conocidos · ${nodes} nodos de nieve`
);
console.log('La nieve de carrera conserva a propósito:', [...reserved].join(', '));
