// Parabrisas: gafas de sol de pantalla continua, con nombre propio del juego.
// Los id se conservan porque son los que guardan las equipaciones. El tinte
// base de la pantalla distingue los dos baños iridiscentes, los dos neutros
// y el amarillo en el shader del visor.
export const gafas = [
  { id: 'yellow', name: 'Limón', frame: 0xffdf12, lens: 0xff587e, filter: 1 },
  { id: 'white', name: 'Nieve', frame: 0xf2f9fa, lens: 0xffa430, filter: -1 },
  { id: 'silver', name: 'Escarcha', frame: 0xcac9c8, lens: 0xbbbcc1, filter: 0 },
  { id: 'gold', name: 'Miel', frame: 0xffbb33, lens: 0x373a41, filter: 0 },
  { id: 'black', name: 'Carbón', frame: 0x14141a, lens: 0xffa430, filter: -1 },
  { id: 'white-rave', name: 'Verbena', frame: 0xfffef3, lens: 0xffdf30, filter: -1 },
];

// En el rasterizador por CPU se conserva la familia del espejo. Se usan
// la misma altura aparente de la cordillera y el brillo que en las máscaras.
const ramp = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export function tinteGafas(out, k, variant, cosine, dy, sky, flash, glow) {
  const edge = Math.max(0, 1 - cosine);
  const falloff = Math.exp(-8.3 * (dy + .082) ** 2);
  const gain = (.33 + .68 * falloff) * (1 - .38 * sky);
  let r, g, b;
  if (variant.id === 'white-rave') {
    r = .78 + .23 * gain;
    g = .692 + .248 * gain;
    b = .216 + .17 * gain;
    flash *= .37;
  } else if (variant.id === 'silver' || variant.id === 'gold') {
    const tone = variant.id === 'silver' ? .793 : .246;
    r = .041 + gain * tone;
    g = .044 + gain * tone * .988;
    b = .051 + gain * tone * (1.01 + .16 * sky);
  } else {
    const gold = variant.id !== 'yellow';
    const incidence = edge + Math.max(-.055, Math.min(.099, .011 - .221 * dy));
    const amber = ramp((incidence + .046) / .217);
    const green = ramp((incidence - .141) / .231);
    const blue = ramp((incidence - .236) / .234);
    const warm = (1 - green) * (1 - blue), lime = green * (1 - blue);
    r = .04 + gain * (warm * (gold ? 1 : .771 + .229 * amber) + .722 * lime + .114 * blue);
    g = .02 + gain * (warm * (gold ? .481 + .342 * amber : .172 + .451 * amber) + .93 * lime + .82 * blue);
    b = .02 + gain * (warm * (gold ? .072 - .026 * amber : .403 - .345 * amber) + .193 * lime + .941 * blue);
  }
  const gleam = flash + .31 * glow + .43 * edge ** 5;
  out[k + 3] = r + gleam;
  out[k + 4] = g + gleam * .96;
  out[k + 5] = b + gleam * .94;
  out[k + 6] = 1;
}

const tau = 2 * Math.PI;

function unit(x, y, z) {
  const d = Math.hypot(x, y, z) || 1;
  return { x: x / d, y: y / d, z: z / d };
}

// Secciones cerradas en milímetros. En el aro se unen la primera y la
// última sección. Las piezas macizas se cierran con tapas en los extremos.
function shell({ a, place }, rows, color, gloss, loop = false) {
  const start = a.count, count = rows.length, n = rows[0].length;
  for (let j = 0; j < count; j++) {
    const row = rows[j];
    const left = rows[j - 1] ?? (loop ? rows[count - 1] : row);
    const right = rows[j + 1] ?? (loop ? rows[0] : row);
    for (let i = 0; i < n; i++) {
      const prev = row[(i + n - 1) % n], next = row[(i + 1) % n];
      const x = next[0] - prev[0], y = next[1] - prev[1], z = next[2] - prev[2];
      const u = right[i][0] - left[i][0], v = right[i][1] - left[i][1], w = right[i][2] - left[i][2];
      const normal = unit(y * w - z * v, z * u - x * w, x * v - y * u);
      const k = a.pt(place(row[i]), normal, color, row[i][3], gloss);
      const l = k + (i + 1 === n ? 1 - n : 1);
      const step = j + 1 === count ? (1 - count) * n : n;
      if (j + 1 < count || loop) a.quad(k, l, l + step, k + step);
    }
  }
  if (loop) return;
  const end = a.count - n;
  for (let i = 1; i < n - 1; i++)
    a.index.push(start, start + i + 1, start + i, end, end + i, end + i + 1);
}

// La pantalla se talla sobre una elipse. Recortar las esquinas y elevar el
// borde inferior en las sienes no cambia la curvatura óptica de la lámina.
function screen(part, nx, ny, { frame, lens }, gloss, sections) {
  const { a, place } = part;
  const columns = Array.from({ length: nx + 1 }, (_, i) => {
    const s = 2 * i / nx - 1;
    return s + .071 * Math.sin(Math.PI * s);
  });
  const rows = Array.from({ length: ny + 1 }, (_, j) => -Math.cos(Math.PI * j / ny));
  function point(i, j, spread = 0, depth = 0, ao = 1) {
    const u = columns[i], v = rows[j];
    const roll = (v < 0 ? .166 : .079) * (1 - Math.sqrt(Math.max(0, 1 - v * v)));
    const theta = u * (1.223 + .201 * spread - (1 - .9 * spread) * roll);
    const f = Math.abs(theta) / (1.223 + .201 * spread);
    const sn = Math.sin(theta), cs = Math.cos(theta);
    const notch = 3.2 * Math.exp(-100 * u * u);
    const low = -32 + 34 * f ** 3 - (6 - notch + 10.2 * f ** 4) * spread;
    const high = 21.5 - 1.7 * f * f + (13.2 - 6.5 * f * f) * spread;
    const y = low + .5 * (1 + v) * (high - low);
    const rounding = (v < 0 ? 5.2 : 1.8) * v * v * f ** 4;
    const x = (139 + (2 - rounding) * spread + depth) * sn;
    const z = -19 - (148 + depth) * cs + .003 * (y + 4) ** 2;
    return [x, y, z, ao];
  }
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const p = point(i, j);
      const sn = p[0] / 139, cs = Math.sqrt(1 - sn * sn);
      const normal = unit(148 / 139 * sn, .006 * (p[1] + 4) * cs, -cs);
      const k = a.pt(place(p), normal, lens, 1, -1);
      if (i && j) a.quad(k - nx - 2, k - 1, k, k - nx - 1);
    }
  }
  const edge = [];
  for (let i = 0; i < nx; i++) edge.push([i, 0]);
  for (let j = 0; j < ny; j++) edge.push([nx, j]);
  for (let i = nx; i > 0; i--) edge.push([i, ny]);
  for (let j = ny; j > 0; j--) edge.push([0, j]);
  shell(part, sections.map(section => edge.map(([i, j]) => point(i, j, ...section))), frame, gloss, true);
}

function upright(part, rows, n, color, gloss) {
  shell(part, rows.map(([y, x, z, w, d, ao = 1]) =>
    Array.from({ length: n }, (_, i) => [x + w * Math.cos(i * tau / n), y, z - d * Math.sin(i * tau / n), ao])
  ), color, gloss);
}

function bridge(part, variant, close) {
  const smoke = variant.id === 'gold' || variant.id === 'black';
  const insert = smoke ? 0x1d1b20 : variant.frame;
  const rubber = smoke ? 0x252328 : 0xccb894;
  const n = close ? 14 : 6;
  upright(part, [[-34, 0, -157, 5, 3], [-29, 0, -159, 5, 3.3], [0, 0, -163, 4.2, 2.8],
    [18, 0, -160, 4.4, 3], [24, 0, -159, 6, 3.3]], n, insert, .22);
  for (const s of [-1, 1]) {
    upright(part, [[-38, 21*s, -148, 3.4, 5.2], [-35, 21*s, -149, 5.3, 10.1],
      [-29, 20*s, -150, 6, 10.8], [-21, 18*s, -152, 5.5, 9.5],
      [-14, 17*s, -154, 4.1, 7.3], [-11, 16*s, -155, 2.1, 4.7],
      [-10, 16*s, -155, .8, 2.6]], n, rubber, .144);
  }
}

// Las patillas se abren al colocarlas por debajo de las orejeras. El
// terminal ensanchado vuelve hacia dentro en la vista de producto.
function temple(part, style, s, frame, gloss, close, detail) {
  const { a, place } = part;
  const open = style.solo ? 0 : 1;
  const n = close ? 20 : detail ? 10 : 6;
  // z, x, altura central, semialto, semiespesor y apertura de la bisagra.
  const path = [
    [-47, 134, 5, 19.3, 3.8, 0], [-44, 135, 5, 21, 4.2, 0],
    [-40.2, 135.5, 5, 20.7, 4.6, 0], [-39.4, 135.6, 5, 20.6, 4.45, 0],
    [-37, 135.9, 5.1, 20.3, 4.6, .6], [-25, 136.6, 5.8, 18.7, 4.7, 3.7],
    [-4, 136.4, 6.5, 16.4, 4.3, 6.2], [22, 133.7, 7, 13.8, 4.2, 7.7],
    [47, 128, 6.8, 11.9, 4.1, 9.8], [71, 118, 5.4, 10.1, 4, 13],
    [92, 103, 2.6, 8.6, 3.6, 15], [105, 88, -1, 8.4, 3.6, 17],
    [111, 77, -3.4, 9.6, 3.7, 19], [115, 68, -6.6, 12.2, 4.1, 21],
    [116, 64, -7, 12.5, 4.3, 23], [116.6, 62, -7, 10.9, 3.9, 23],
    [117, 61, -7, 8.2, 3.1, 23],
  ];
  function arm(stations, color = frame, finish = gloss) {
    // Medios puntos de una curva de Catmull-Rom en el codo de la patilla.
    const curve = close ? stations.flatMap((p, i) => {
      const q = stations[i + 1];
      if (!q) return [p];
      const l = stations[i - 1] ?? p, r = stations[i + 2] ?? q;
      return [p, p.map((v, k) => (9 * (v + q[k]) - l[k] - r[k]) / 16)];
    }) : stations;
    const shape = curve.map(([z, x, y, h, w, extra]) => [z, x + open * extra, y, h, w]);
    const round = (t) => Math.sign(t) * Math.abs(t) ** .76;
    shell(part, shape.map(([z, x, y, h, w], j) => {
      const prev = shape[Math.max(0, j - 1)], next = shape[Math.min(j + 1, shape.length - 1)];
      const dx = next[1] - prev[1], dz = next[0] - prev[0], span = Math.hypot(dx, dz);
      return Array.from({ length: n }, (_, i) => {
        const angle = i * tau / n, d = w * round(Math.cos(angle)) / span;
        return [s * (x + dz * d), y + s * h * round(Math.sin(angle)), z - dx * d];
      });
    }), color, finish);
  }
  if (!detail) {
    arm([0, 2, 5, 7, 9, 10, 12, 14, 16].map(k => path[k]));
    return;
  }
  arm(path.slice(0, 3));
  arm(path.slice(3));
  if (close) arm([[-40.3, 135.5, 5, 20.5, 4.39, 0],
    [-39.3, 135.6, 5, 20.5, 4.39, 0]], 0x554b45, .29);
  const pin = 135.6 * s;
  upright(part, [[-13, pin, -39.8, 2.85, 2.6], [23, pin, -39.8, 2.85, 2.6]], close ? 14 : 6, 0x46444c, .45);
  if (!close) return;
  upright(part, [[24.3, pin, -39.8, 3.6, 3.5], [25.9, pin, -39.8, 3.3, 3.2],
    [26.2, pin, -39.8, 2.6, 2.5]], 18, 0xc0c2c1, .61);
  const slot = (u, v) => place([pin + u + .36 * v, 26.26, -39.8 + v - .36 * u]);
  a.face(slot(-2, -.36), slot(-2, .36), slot(2, .36), slot(2, -.36), 0x444955, 1, .32);
}

export function montarGafas(a, style, variant) {
  a.glasses = variant;
  // La apertura del casco rígido queda más adelantada. El escalado uniforme
  // mantiene el radio óptico respecto al ancho y sitúa los apoyos en la nariz.
  const rigid = style.design === 'umbra' || style.design === 'orbita';
  const scale = style.solo ? .001 : rigid ? .000855 : .00082;
  const front = style.solo ? -.167 : rigid ? -.171 : -.169;
  const drop = style.solo ? 0 : -.0055;
  const place = ([x, y, z]) => [x * scale, drop + y * scale, front + (z + 167) * scale];
  const part = { a, place };
  const close = a.studio || style.studio;
  const detail = close || style.detail || style.display || style.solo;
  const metal = variant.id === 'silver' || variant.id === 'gold';
  const gloss = metal ? .62 : 5.263;
  // Apertura del cerco, realce del canto y oclusión en el asiento del cristal.
  const sections = close ? [
    [0, 0, .56], [.06, 1.3, .81], [.17, 2, 1.02], [.42, 2.4, 1.05],
    [.77, 1.87, 1], [.94, .83, .98], [1, -.7, .96], [1, -4, .94],
    [.89, -6.2, .87], [.28, -6, .77], [.095, -4.75, .71], [.015, -1.7, .59],
  ] : detail ? [
    [0, 0, .64], [.15, 2, 1.03], [.66, 2.2, 1], [.97, .35, .97],
    [1, -3.5, .9], [.83, -5.8, .83], [.19, -5.6, .72], [0, -1.7, .59],
  ] : [[0, 0, .71], [.32, 2.5, 1.06], [.98, .5, 1], [.91, -5, .85], [.07, -4, .63]];
  screen(part, close ? 76 : detail ? 36 : 26, close ? 16 : detail ? 8 : 5, variant, gloss, sections);
  for (const s of [-1, 1]) temple(part, style, s, variant.frame, gloss, close, detail);
  if (detail) bridge(part, variant, close);
}
