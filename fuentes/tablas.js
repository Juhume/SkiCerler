import { profiles } from './cotas.js';
import { emblema } from './coleccion.js';
import { mix } from './dem.js';

const steel = 0xc3d1d6,
  chrome = 0xe9f3f5,
  black = 0x121b23,
  iron = 0x485864;

// Se comparten los índices y la geometría local en todas las posturas.
const cache = new WeakMap();
export function customBoard(style, side, fullBody = true) {
  let pair = cache.get(style);
  if (!pair) cache.set(style, (pair = []));
  const index = side > 0 ? 1 : 0;
  const board = (pair[index] ??= build(style, side));
  return fullBody ? board : board.bare;
}

// Sólo se subdividen las curvas cerradas de punta y cola. Interpolación
// cúbica monótona para no sobrepasar cotas ni hundir la espátula.
function rounded(stations) {
  const rows = [];
  function slope(i, axis) {
    const p = stations[i - 1],
      q = stations[i],
      r = stations[i + 1];
    const a = p && (q[axis] - p[axis]) / (q[0] - p[0]);
    const b = r && (r[axis] - q[axis]) / (r[0] - q[0]);
    if (!p || !r) return a ?? b;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i];
    rows.push(a);
    if (b[0] < -660 || a[0] > 765) {
      const step = b[0] - a[0];
      const mid = [(b[0] + a[0]) / 2];
      for (let j = 1; j <= 3; j++)
        mid.push((a[j] + b[j]) / 2 + (step / 8) * (slope(i - 1, j) - slope(i, j)));
      rows.push(mid);
    }
  }
  rows.push(stations.at(-1));
  return rows;
}

// Acabar el radio de las dos espátulas sin achatar el vértice al mirarlas
// de frente. El extremo plano de una cola de pista se conserva tal cual.
function tipRadius(profile) {
  const result = rounded(profile);
  for (const sign of [-1, 1]) {
    const index = sign === 1 ? result.length - 1 : 0;
    const [d, w, y, h, tint] = result[index];
    if (w >= 40 || w < 8) continue;
    const next = result[index - sign];
    const step = Math.min(0.35, Math.abs(d - next[0]) * 0.47);
    result[index] = [d - sign * step, w, y - step, h, tint];
    const tip = [d, 6.6, y, h, tint];
    if (sign === 1) result.push(tip);
    else result.unshift(tip);
  }
  return result;
}

function build(style, side) {
  const original = profiles[style.design],
    sections = style.detail ? rounded(original) : original,
    profile = style.studio ? tipRadius(sections) : sections,
    finish = style.detail ? [] : null,
    normals = style.studio ? [] : null,
    vertices = [],
    faces = [];
  const point = (x, y, d, color, value = 1, gloss = 0.145) => {
    vertices.push(x * 0.001, y * 0.001, d * 0.001, color, value);
    finish?.push(-2 - gloss);
    normals?.push(0, 0, 0);
  };
  const count = () => vertices.length / 5;
  const normal = (i, x, y, d) => {
    const r = 1 / Math.hypot(x, y, d);
    normals[i * 3] = x * r;
    normals[i * 3 + 1] = y * r;
    normals[i * 3 + 2] = d * r;
    finish[i] = Math.max(0.109, -2 - finish[i]);
  };
  const join = (n) => {
    const k = count() - n;
    for (let j = k; j < k + n; j++) {
      const next = j + 1 < k + n ? j + 1 : k;
      faces.push(j - n, next - n, next, j - n, next, j);
    }
  };
  const cap = (first, n, flat = false) => {
    if (flat) {
      // Separar la cara de corte: su normal es axial incluso junto al
      // redondeo del perímetro y el brillo no atraviesa la arista.
      const start = count();
      for (let k = first; k < first + n; k++) {
        const i = k * 5;
        vertices.push(vertices[i], vertices[i + 1], vertices[i + 2], vertices[i + 3], vertices[i + 4]);
        normals.push(0, 0, 0);
        finish.push(finish[k] < 0 ? finish[k] : -2 - finish[k]);
      }
      first = start;
    }
    for (let j = 1; j < n - 1; j++) faces.push(first, first + j, first + j + 1);
  };

  // Canto de acero con bisel inferior, flanco, cubierta de color y suela.
  let ink = style.ski;
  const wall = style.retro ? style.dark : style.accent;
  const ring = style.detail ? 20 : 10;
  for (const [d, width, base, depth, tint] of profile) {
    const w = width / 2,
      h = base + depth,
      z = w - 2;
    ink = style[tint] ?? ink;
    const sole =
      style.detail && style.design === 'orbita'
        ? style.light
        : d > 750 || d < -610
          ? style.accent
          : style.dark;
    if (style.detail) {
      // Desde el nervio de acero hasta el ala: canto rectificado, junta
      // oscura, flanco inclinado y lámina superior con arista redondeada.
      const guard = d < profile[0][0] + 8 || d > profile.at(-1)[0] - 6;
      const rim = guard ? steel : wall;
      point(-w, base + 1.4, d, chrome, 1, 0.74);
      point(-w, base + 2.3, d, iron, 1, 0.57);
      point(-w + 0.12, base + 2.8, d, black, 0.78, 0.045);
      point(-w + 0.19, base + 3.2, d, wall, 0.81);
      point(-w + 0.45, h - 1.7, d, rim, 0.93);
      point(-w + 0.68, h - 1.16, d, black, 1, 0.065);
      point(-w + 1.3, h - 0.34, d, rim, 1.08, 0.31);
      point(-z, h, d, guard ? iron : ink, 0.97);
      point(z, h, d, guard ? iron : ink, 1.03);
      point(w - 1.3, h - 0.34, d, rim, 1.04, 0.31);
      point(w - 0.68, h - 1.16, d, black, 1, 0.065);
      point(w - 0.45, h - 1.7, d, rim);
      point(w - 0.19, base + 3.2, d, wall, 0.84);
      point(w - 0.12, base + 2.8, d, black, 0.78, 0.045);
      point(w, base + 2.3, d, iron, 1, 0.57);
      point(w, base + 1.4, d, chrome, 1, 0.74);
      point(w - 0.3, base + 0.22, d, steel, 0.97, 0.73);
      point(w - 1.95, base, d, sole, 0.95, 0.042);
      point(-w + 1.95, base, d, sole, 0.9, 0.042);
      point(-w + 0.3, base + 0.22, d, steel, 0.97, 0.73);
      if (count() > ring) join(ring);
      continue;
    }
    point(-w, base + 1.5, d, chrome);
    point(-w, base + 2.5, d, iron);
    point(-w + 0.6, h - 1.3, d, wall, 0.8);
    point(-z, h, d, ink, 0.94);
    point(z, h, d, ink, 1.05);
    point(w - 0.6, h - 1.3, d, wall);
    point(w, base + 2.5, d, iron);
    point(w, base + 1.5, d, steel);
    point(w - 1.6, base, d, sole, 0.85);
    point(-w + 1.6, base, d, sole, 0.78);
    if (count() > 10) join(10);
  }
  const last = count() - ring;
  if (normals) {
    // La tangente longitudinal recoge la conicidad y el rocker del canto.
    // Conservar planos los dos apoyos anchos de cubierta y suela.
    const flank = [
      [-1, -0.12],
      [-1, 0],
      [-1, 0.12],
      [-1, 0.16],
      [-1, 0.17],
      [-0.95, 0.32],
      [-0.58, 0.8],
      [0, 1],
      [0, 1],
      [0.58, 0.8],
      [0.95, 0.32],
      [1, 0.17],
      [1, 0.16],
      [1, 0.12],
      [1, 0],
      [1, -0.12],
      [0.64, -0.78],
      [0, -1],
      [0, -1],
      [-0.64, -0.78],
    ];
    for (let i = 0; i < profile.length; i++) {
      for (let j = 0; j < ring; j++) {
        const p = i * ring + j;
        const a = i === 0 ? p : p - ring,
          b = i === profile.length - 1 ? p : p + ring;
        const [nx, ny] = flank[j];
        const dx = vertices[5 * b] - vertices[5 * a],
          dy = vertices[5 * b + 1] - vertices[5 * a + 1];
        normal(p, nx, ny, -(nx * dx + ny * dy) / (vertices[5 * b + 2] - vertices[5 * a + 2]));
      }
    }
  }
  cap(0, ring, style.studio);
  cap(last, ring, style.studio);

  // La tinta cruza la espátula curva. Cortar cada polígono en las mismas
  // secciones que la tabla evita que la gráfica atraviese la cubierta al
  // flexar. El pequeño relieve conserva su lectura con coordenadas float32.
  function print(
    color,
    polygon,
    sign = side,
    face = 1,
    relief = style.detail ? (face < 0 ? 0.56 : 0.76) : 1.25,
    gloss = face < 0 ? 0.042 : 0.155
  ) {
    const lengths = polygon.map((p) => p[1]);
    const lo = Math.min(...lengths),
      hi = Math.max(...lengths);
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1],
        b = profile[i];
      if (a[0] >= hi || b[0] <= lo) continue;
      let patch = polygon;
      if (lo < a[0]) patch = cut(patch, a[0], 1);
      if (hi > b[0]) patch = cut(patch, b[0], -1);
      const start = count();
      for (const [u, d] of patch) {
        const t = (d - a[0]) / (b[0] - a[0]);
        const x = sign * u * (mix(a[1], b[1], t) / 2 - 2);
        const y = mix(a[2], b[2], t) + (face > 0 ? mix(a[3], b[3], t) : 0);
        point(x, y + face * relief * (style.studio ? 0.25 : 1), d, color, 0.99 + sign * u * 0.045, gloss);
        if (normals) {
          // La laca y la tinta tienen que compartir la misma reflexión.
          const j = (i * ring + (face > 0 ? 7 : 17)) * 3;
          normal(
            count() - 1,
            0,
            mix(normals[j - 3 * ring + 1], normals[j + 1], t),
            mix(normals[j - 3 * ring + 2], normals[j + 2], t)
          );
        }
      }
      cap(start, count() - start);
    }
  }
  paint(style, print);
  const base = vertices.length,
    end = faces.length;
  const hardware = style.detail ? precisionBindings : bindings;
  hardware(style, point, count, join, cap, normal);
  // Anclajes del surco y del aerosol, medidos bajo la tabla desde cada extremo.
  const board = {
    vertices: new Float64Array(vertices),
    finish: finish && new Float32Array(finish),
    normals: normals && new Float32Array(normals),
    faces: new Uint16Array(faces),
    tail: (profile[0][0] + 20) / 1000,
    nose: (profile.at(-1)[0] - 60) / 1000,
  };
  // La vista sin botas ni sombra tampoco necesita transformar la fijación.
  board.bare = {
    ...board,
    vertices: board.vertices.subarray(0, base),
    finish: board.finish?.subarray(0, base / 5),
    normals: board.normals?.subarray(0, (base / 5) * 3),
    faces: board.faces.subarray(0, end),
  };
  return board;
}

function cut(points, d, direction) {
  let prev = points.at(-1);
  const clipped = [];
  for (const p of points) {
    if ((prev[1] - d) * (p[1] - d) < 0)
      clipped.push([mix(prev[0], p[0], (d - prev[1]) / (p[1] - prev[1])), d]);
    if ((p[1] - d) * direction >= 0) clipped.push(p);
    prev = p;
  }
  return clipped;
}

// Alfabeto de la serigrafía. Cada trazo ocupa un trapecio en la caja de
// la letra. También la tilde se recorta contra el perfil del esquí.
const stem = [0, 0, 2, 10],
  top = [2, 0, 8, 2],
  bar = [2, 4, 7, 6],
  foot = [2, 8, 8, 10],
  acute = [4, -3, 7, -1, -2];
const letters = {
  I: [[3, 0, 5, 10]],
  M: [stem, [6, 0, 8, 10], [1.1, 0, 3.2, 6, 2], [4.8, 0, 6.9, 6, -2]],
  S: [
    [0, 0, 8, 2],
    [0, 2, 2, 4],
    [0, 4, 8, 6],
    [6, 6, 8, 8],
    [0, 8, 8, 10],
  ],
  B: [stem, top, bar, foot, [6, 2, 8, 4], [6, 6, 8, 8]],
  D: [stem, [2, 0, 6, 2], [2, 8, 6, 10], [4, 0, 6, 2, 2], [6, 2, 8, 8], [6, 8, 8, 10, -2]],
  T: [
    [0, 0, 8, 2],
    [3, 2, 5, 10],
  ],
  Ó: [stem, top, foot, [6, 2, 8, 8], acute],
  R: [stem, top, bar, [6, 2, 8, 6], [3, 6, 5.5, 10, 2.5]],
  V: [
    [0, 0, 2.2, 10, 3],
    [5.8, 0, 8, 10, -3],
  ],
  E: [stem, top, bar, foot],
  L: [stem, foot],
  N: [stem, [6, 0, 8, 10], [1, 0, 3, 10, 4]],
  É: [stem, top, bar, foot, acute],
  U: [stem, foot, [6, 0, 8, 8]],
  A: [
    [2, 0, 4, 10, -2],
    [4, 0, 6, 10, 2],
    [2, 5, 6, 7],
    [3, 0, 5, 2],
  ],
  Z: [
    [0, 0, 8, 2],
    [5.3, 2, 8, 8, -5.3],
    [0, 8, 8, 10],
  ],
  K: [stem, [5, 0, 8, 5, -4], [1, 5, 4, 10, 4]],
};
const numbers = {
  0: letters.Ó.slice(0, 4),
  1: [
    [2, 0, 5, 2],
    [4, 0, 6, 10],
  ],
  2: [[0, 0, 8, 2], [6, 2, 8, 4], [0, 4, 8, 6], [0, 6, 2, 10], foot],
  3: [[0, 0, 8, 2], [6, 2, 8, 8], bar, [0, 8, 8, 10]],
  4: [[0, 0, 2, 6], bar, [6, 0, 8, 10]],
  5: letters.S,
  6: [stem, top, bar, foot, [6, 4, 8, 8]],
  7: [
    [0, 0, 8, 2],
    [5.8, 2, 8, 10, -3.4],
  ],
  8: [...letters.Ó.slice(0, 4), bar],
  9: [[0, 0, 2, 6], top, bar, [6, 2, 8, 10], [0, 8, 6, 10]],
};

export function letter(glyph) {
  if (glyph === 'O') return numbers[0];
  return letters[glyph] ?? numbers[glyph];
}

// La matriz de caja alta conserva el paso y la inclinación de las marcas.
// En la ampliación las panzas y los ojos de las letras siguen arcos reales.
function glyphShape(glyph, studio, draw) {
  const bar = (x, y, u, v, k = 0) =>
    draw([
      [x, y],
      [u, y],
      [u + k, v],
      [x + k, v],
    ]);
  function arc(x, y, rx, ry, start, span = 1, n = 9, w = 2) {
    let outer, inner;
    for (let i = 0; i <= n; i++) {
      const t = (start + (span * i) / n) * Math.PI;
      const cos = Math.round(1e9 * Math.cos(t)) / 1e9,
        sin = Math.round(1e9 * Math.sin(t)) / 1e9;
      const a = [x + rx * cos, y + ry * sin];
      const b = [x + (rx - w) * cos, y + (ry - w) * sin];
      if (i) draw([outer, a, b, inner]);
      outer = a;
      inner = b;
    }
    return [outer, inner];
  }
  if (studio) {
    if (glyph === 'O' || glyph === 'Ó' || glyph === '0') {
      bar(0, 3.8, 2, 6.2);
      bar(6, 3.8, 8, 6.2);
      arc(4, 3.8, 4, 3.8, 1, 1, 10);
      arc(4, 6.2, 4, 3.8, 0, 1, 10);
      if (glyph === 'Ó') bar(...acute);
      return;
    }
    if (glyph === 'R' || glyph === 'B' || glyph === 'D') {
      bar(...stem);
      if (glyph === 'D') {
        bar(2, 0, 3.6, 2);
        bar(2, 8, 3.6, 10);
        arc(3.6, 5, 4.4, 5, -0.5, 1, 11);
      } else {
        bar(2, 0, 5, 2);
        bar(2, 4, 5, 6);
        arc(5, 3, 3, 3, -0.5);
        if (glyph === 'B') {
          bar(2, 8, 5, 10);
          arc(5, 7, 3, 3, -0.5);
        } else bar(3.15, 5.7, 5.52, 10, 2.48);
      }
      return;
    }
    if (glyph === 'S') {
      bar(3.35, 0, 8, 2);
      bar(3.35, 4, 4.65, 6);
      bar(0, 8, 4.65, 10);
      arc(3.35, 3, 3.35, 3, 0.5);
      arc(4.65, 7, 3.35, 3, -0.5);
      return;
    }
    if (glyph === 'U') {
      bar(0, 0, 2, 6.4);
      bar(6, 0, 8, 6.4);
      arc(4, 6.4, 4, 3.6, 0, 1, 10);
      return;
    }
    if (glyph === '8' || glyph === '9' || glyph === '6') {
      if (glyph !== '6') arc(4, 2.93, 3.8, 2.93, 0, 2, 16, 1.8);
      if (glyph !== '9') arc(4, 7.07, 4, 2.93, 0, 2, 16, 1.8);
      if (glyph === '9') {
        bar(6, 2.9, 7.8, 6.67);
        arc(4, 6.67, 3.8, 3.33, 0, 0.8, 8, 1.8);
      }
      if (glyph === '6') {
        bar(0, 3.33, 1.8, 7.1);
        arc(3.8, 3.33, 3.8, 3.33, 1, 0.8, 8, 1.8);
      }
      return;
    }
    if (glyph === '1') {
      bar(3.8, 0, 5.85, 10);
      draw([
        [1.1, 1.7],
        [3.8, 0],
        [3.8, 2.3],
        [1.1, 3.8],
      ]);
      return;
    }
    if (glyph === '2') {
      const [outside, inside] = arc(4, 3.14, 4, 3.14, 1, 1.23, 12);
      draw([outside, [3.2, 8], [0, 8], inside]);
      bar(0, 8, 8, 10);
      return;
    }
    if (glyph === '3') {
      bar(0.6, 0, 4.7, 2);
      bar(2, 4, 4.7, 6);
      bar(0, 8, 4.7, 10);
      arc(4.7, 3, 3.3, 3, -0.5);
      arc(4.7, 7, 3.3, 3, -0.5);
      return;
    }
    if (glyph === '4') {
      bar(4.96, 0, 6.94, 10);
      bar(0, 5.8, 8, 7.63);
      bar(4.3, 0, 6.67, 5.8, -4.3);
      return;
    }
    if (glyph === '5') {
      bar(0.46, 0, 7.64, 2);
      bar(0.46, 2, 2.48, 5.46, -0.29);
      bar(2.18, 3.46, 4, 5.46);
      arc(4, 6.73, 4, 3.27, -0.5, 1.29, 12);
      return;
    }
  }
  for (const stroke of letter(glyph)) bar(...stroke);
}

function paint(style, print) {
  const { design, dark, light, trim, accent, shoulder, coat } = style;
  const stamp = (d, w, h, color, face = 1) => {
    for (const piece of emblema(design))
      print(
        color,
        piece.map(([x, y]) => [x * w, d + h * y]),
        face * Math.sign(h),
        face
      );
  };
  const word = (d, step, size, color, face = 1) => {
    for (const glyph of style.brand.toUpperCase()) {
      const p = (x, y) => [(y - 5) * size, d + step * (x + (10 - y) * 0.13)];
      glyphShape(glyph, style.studio, (shape) =>
        print(
          color,
          shape.map(([x, y]) => p(x, y)),
          face,
          face
        )
      );
      d += step * 10;
    }
  };
  const slash = (left, right, h, c) =>
    print(c, [
      [-1, left],
      [1, right],
      [1, right + h],
      [-1, left + h],
    ]);
  const line = (x, w, a, b, c) =>
    print(c, [
      [x, a],
      [x + w, a],
      [x + w, b],
      [x, b],
    ]);
  // Patín en mm o año de la serie retro entre la fijación y la cola.
  const label = (digits, d, color) => {
    let start = 1 - 5 * digits.length;
    for (const digit of digits) {
      const p = (u, v) => [(start + u) * 0.051, d + (5 - v) * 2.45];
      glyphShape(digit, style.studio, (shape) =>
        print(
          color,
          shape.map(([x, y]) => p(x, y)),
          1
        )
      );
      start += 10;
    }
  };

  if (design === 'arista') {
    // Dos cordilleras opuestas. El relieve de la cola se lee al remontar.
    word(323, 3.9, 0.094, light);
    print(dark, [
      [-1, 625],
      [0.19, 713],
      [0.07, 811],
    ]);
    print(dark, [
      [0.08, 698],
      [1, 642],
      [1, 778],
      [0.08, 812],
    ]);
    print(shoulder, [
      [-1, 644],
      [0.07, 811],
      [-1, 721],
    ]);
    print(shoulder, [
      [0.34, 831],
      [1, 785],
      [1, 808],
    ]);
    slash(597, 561, 9, dark);
    stamp(948, 1.24, 65, light);
    slash(982, 992, 7, light);
    slash(-601, -490, 97, accent);
    slash(-633, -522, 16, shoulder);
    stamp(-701, 1.23, -83, light);
    label('110', -362, light);
  } else if (design === 'bruma') {
    word(338, 3.9, 0.077, dark);
    print(shoulder, [
      [-1, 557],
      [1, 696],
      [1, 798],
    ]);
    print(light, [
      [-1, 558],
      [1, 821],
      [-1, 660],
    ]);
    slash(677, 834, 14, accent);
    line(0.82, 0.072, 305, 580, dark);
    stamp(974, 1.22, 63, accent);
    slash(-517, -396, 13, accent);
    line(-0.74, 0.07, -707, -547, accent);
    stamp(-596, 0.93, -50, light);
    label('84', -354, dark);
  } else if (design === 'umbra') {
    word(334, 4.7, 0.101, light);
    line(0.88, 0.09, 309, 623, trim);
    for (let i = 0; i < 3; i++) {
      slash(716 + i * 58, 637 + i * 58, 45, accent);
      slash(-537 + i * 43, -593 + i * 43, 33, accent);
    }
    slash(902, 823, 10, trim);
    slash(-557, -613, 8, trim);
    stamp(979, 1.44, 75, trim);
    stamp(-657, 1.19, -63, light);
    line(-0.89, 0.17, -415, -305, trim);
    label('68', -356, trim);
  } else if (design === 'ritmo') {
    word(334, 4.15, 0.106, light);
    slash(569, 670, 49, coat);
    slash(628, 729, 14, trim);
    print(accent, [
      [-1, 666],
      [1, 761],
      [1, 819],
      [-1, 789],
    ]);
    print(coat, [
      [-1, 850],
      [1, 824],
      [-1, 916],
    ]);
    stamp(980, 1.58, 66, trim);
    slash(1048, 1012, 34, accent);
    slash(1088, 1052, 10, coat);
    slash(-792, -748, 39, coat);
    stamp(-680, 1.47, -58, trim);
    slash(-641, -570, 67, accent);
    slash(-502, -488, 18, trim);
    slash(-466, -458, 59, coat);
    label('92', -355, light);
  } else if (design === 'duna') {
    word(314, 4.6, 0.104, dark);
    for (const [a, b] of [
      [615, 822],
      [-562, -319],
    ]) {
      line(-0.55, 0.18, a, b, light);
      line(-0.3, 0.6, a, b, shoulder);
      line(0.37, 0.18, a, b, light);
    }
    slash(830, 830, 11, dark);
    stamp(971, 1.47, 54, dark);
    slash(890, 890, 16, trim);
    slash(912, 912, 11, shoulder);
    stamp(-630, 1.31, -56, dark);
    slash(-710, -710, 24, trim);
    slash(-723, -723, 8, shoulder);
    label('77', -293, dark);
  } else {
    word(324, 4.7, 0.103, dark);
    for (let i = 0; i < 4; i++) stamp(645 + 65 * i, 1.5, 62, i < 2 ? shoulder : accent);
    slash(870, 899, 23, shoulder);
    slash(901, 930, 12, accent);
    stamp(995, 1.38, 53, dark);
    slash(-740, -680, 74, accent);
    slash(-654, -594, 38, shoulder);
    stamp(-498, 1.47, -61, shoulder);
    slash(-448, -414, 61, shoulder);
    slash(-372, -338, 13, accent);
    label('86', -300, shoulder);
  }
  stamp(838, 1.37, 88, dark, -1);
  stamp(-676, 1.23, -64, dark, -1);
  if (style.detail) artwork(style, print, word);
}

// Gráfica de ambas caras. En la suela la tipografía se invierte respecto
// al eje transversal para seguir siendo legible al dar la vuelta al par.
function artwork(style, print, word) {
  const { design, accent, shoulder, trim, coat, dark, light } = style;
  const color = design === 'orbita' || design === 'duna' || design === 'bruma' ? dark : light;
  const band = (c, a, b, w, face = 1) =>
    print(
      c,
      [
        [-1, a],
        [1, b],
        [1, b + w],
        [-1, a + w],
      ],
      undefined,
      face
    );
  const strip = (c, x, w, a, b, face = 1) =>
    print(
      c,
      [
        [x, a],
        [x + w, a],
        [x + w, b],
        [x, b],
      ],
      undefined,
      face
    );
  const over = (c, shape) => print(c, shape, undefined, 1, 1.34);
  const path = (c, points, weight) => {
    for (let i = 1; i < points.length; i++) {
      const [x, a] = points[i - 1],
        [y, b] = points[i];
      over(c, [
        [x, a],
        [y, b],
        [y, b + weight],
        [x, a + weight],
      ]);
    }
  };
  // Longitud de la tabla y marcas de montaje bajo la suela de la bota.
  // El patín de la de carreras queda oculto por el carril.
  const stations = profiles[design];
  const length = String((stations.at(-1)[0] - stations[0][0]) / 10);
  // Nombre de modelo en la ventana entre el herraje y la marca. En la
  // serie de competición el amortiguador obliga a trasladarlo a la cola.
  const name = style.name.toUpperCase();
  const position = design === 'umbra' ? -321 : 301;
  const size = design === 'arista' ? 1.37 : design === 'duna' ? 0.96 : 1.1;
  for (let i = 0; i < name.length; i++) {
    const p = (x, y) => [
      (((i - name.length / 2) * 10 + 1 + x) * 1.35) / (name.length * 10),
      position + (5 - y) * size,
    ];
    glyphShape(name[i], style.studio, (shape) =>
      print(
        color,
        shape.map(([x, y]) => p(x, y)),
        1
      )
    );
  }
  if (design !== 'umbra') {
    for (const s of [-1, 1])
      print(
        color,
        [
          [0.706, position - 1],
          [0.83, position - 1],
          [0.83, position + 1],
          [0.706, position + 1],
        ],
        s
      );
    for (let i = 0; i < 3; i++) {
      const p = (x, y) => [(i * 10 - 14 + x) * 0.037, 69 - y * 1.41];
      glyphShape(length[i], style.studio, (shape) =>
        print(
          color,
          shape.map(([x, y]) => p(x, y)),
          1
        )
      );
    }
    for (let i = -4; i <= 4; i++) {
      const w = i === 0 ? 1 : i % 2 ? 0.145 : 0.23;
      for (const s of [-1, 1]) {
        const d = 9 * i;
        print(
          color,
          [
            [1, d],
            [1 - w, d],
            [1 - w, d + 1.6],
            [1, d + 1.6],
          ],
          s
        );
      }
    }
    strip(color, -0.56, 1.12, 78, 80);
    strip(color, -0.56, 1.12, 46, 48);
    print(
      color,
      [
        [-0.1, -13],
        [0, -4],
        [0.1, -13],
      ],
      1
    );
    print(
      color,
      [
        [-0.1, 14],
        [0, 6],
        [0.1, 14],
      ],
      1
    );
  }
  if (design === 'arista') {
    // Aristas graníticas iluminadas y líneas quebradas de las canales.
    const slate = 0x346181,
      blue = 0x8db5cb;
    over(slate, [
      [-1, 633],
      [0.07, 809],
      [-0.28, 717],
    ]);
    over(blue, [
      [-0.33, 738],
      [0.07, 809],
      [-0.56, 751],
    ]);
    over(light, [
      [-0.61, 672],
      [-0.19, 768],
      [-0.34, 702],
    ]);
    over(slate, [
      [0.09, 812],
      [0.75, 785],
      [0.44, 767],
    ]);
    over(blue, [
      [0.08, 811],
      [0.46, 767],
      [0.31, 749],
    ]);
    over(slate, [
      [0.12, 739],
      [0.32, 779],
      [0.29, 696],
    ]);
    over(slate, [
      [0.36, 725],
      [0.94, 769],
      [0.81, 657],
    ]);
    over(light, [
      [0.44, 746],
      [0.75, 765],
      [0.71, 731],
    ]);
    over(slate, [
      [0.4, 685],
      [0.85, 709],
      [0.97, 643],
    ]);
    over(blue, [
      [-1, 698],
      [-0.45, 765],
      [-0.91, 743],
    ]);
    for (let i = 0; i < 6; i++) {
      const first = 0.24 * i - 0.95,
        d = 807 + i * 9;
      over(0xf6a166, [
        [first, d],
        [first + 0.7, d + 42],
        [first, d + 6],
      ]);
    }
    path(
      light,
      [
        [-1, 613],
        [-0.64, 628],
        [-0.23, 616],
        [0.38, 669],
        [0.67, 648],
        [1, 682],
      ],
      3
    );
    for (let i = 0; i < 8; i++) {
      const x = -0.97 + 0.253 * i;
      over(i % 2 ? slate : dark, [
        [x, -556 + i * 14],
        [x + 0.18, -560 + i * 14],
        [x + 0.033, -501 + i * 13],
      ]);
    }
    band(light, -402, -402, 3);
    word(-438, 14.2, 0.12, accent, -1);
    for (let i = 0; i < 14; i++) {
      const x = -1 + i / 7,
        w = ((i % 3) + 1) * 0.028;
      const dip = Math.sin(i * 8) * 67;
      print(
        dark,
        [
          [x, 528],
          [x + w, 524],
          [x + w * 0.26, 708 + dip],
        ],
        undefined,
        -1
      );
      print(
        accent,
        [
          [x, -635],
          [x + w, -635],
          [x + w * 0.55, -484 + dip],
        ],
        undefined,
        -1
      );
    }
    band(light, 469, 432, 9, -1);
    band(dark, 968, 951, 6, -1);
  } else if (design === 'bruma') {
    // Isolíneas del glaciar grabadas a ambos lados de la veta central.
    for (let i = 0; i < 8; i++) {
      const h = i * 11;
      path(
        i % 2 ? 0x6da595 : 0xb7e5cd,
        [
          [-1, 687 + h],
          [-0.79, 717 + h],
          [-0.58, 726 + h],
          [-0.38, 766 + h],
          [-0.18, 775 + h],
          [0.08, 802 + h * 0.8],
          [0.27, 789 + h * 1.18],
          [0.56, 820 + h],
          [1, 862 + h * 0.9],
        ],
        2.1
      );
    }
    for (let i = 0; i < 5; i++) {
      const h = i * 14;
      path(
        i % 2 ? shoulder : 0x426b67,
        [
          [-1, -533 + h],
          [-0.43, -515 + h],
          [0.05, -473 + h],
          [0.19, -475 + h],
          [0.61, -435 + h],
          [1, -439 + h],
        ],
        2.4
      );
    }
    strip(dark, -0.78, 0.04, 317, 536);
    strip(accent, -0.735, 0.1, 320, 378);
    word(-224, 11.8, 0.112, coat, -1);
    strip(accent, 0.75, 0.051, -456, -73, -1);
    strip(accent, 0.75, 0.051, 5, 598, -1);
    for (let i = 0; i < 7; i++) band(coat, -592 + 31 * i, -516 + 31 * i, 4 + i, -1);
    band(accent, 391, 461, 18, -1);
    band(shoulder, 432, 502, 39, -1);
    band(shoulder, 497, 567, 8, -1);
  } else if (design === 'umbra') {
    // Doble bandera a cuadros, filetes de cobre y numeración de carrera.
    const square = (u, d, step) => [u, d - step * u];
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 10; i++) {
        if ((i + j) % 2) continue;
        const u = -1 + i * 0.2,
          d = 804 + j * 10.8;
        over(0x192f68, [
          square(u, d, 39.5),
          square(u + 0.2, d, 39.5),
          square(u + 0.2, d + 10.8, 39.5),
          square(u, d + 10.8, 39.5),
        ]);
      }
    }
    for (let i = 0; i < 7; i++) {
      band(0x677797, 692 - i * 5, 621 - i * 2.7, 1.5);
      band(i % 3 ? 0x465269 : trim, -718 + i * 4, -722 + i * 4, 2);
    }
    strip(trim, -0.86, 0.038, 320, 614);
    strip(accent, -0.77, 0.075, 351, 392);
    strip(accent, -0.77, 0.075, 427, 533);
    band(trim, 1030, 1030, 4);
    band(trim, 308, 308, 4);
    word(-449, 11.8, 0.124, light, -1);
    for (let i = 0; i < 3; i++) {
      band(i === 0 ? trim : accent, 409 + i * 71, 319 + i * 71, 55, -1);
      band(i === 2 ? trim : accent, -590 + i * 39, -627 + i * 39, 20, -1);
    }
    strip(accent, 0.86, 0.058, -430, -298, -1);
    strip(accent, 0.86, 0.058, -221, 273, -1);
    band(dark, 931, 913, 5, -1);
  } else if (design === 'ritmo') {
    // Diamantes, rayo y confeti a contracolor, como una serigrafía de los 90.
    const bolt = (shift, low, c) => {
      const pts = [
        [-0.86, 883],
        [0.29, 791],
        [-0.11, 791],
        [0.83, 682],
        [-0.64, 765],
        [-0.23, 765],
      ];
      const p = pts.map(([x, d]) => [x + shift, d + low]);
      for (const f of [
        [0, 1, 2],
        [2, 1, 5, 4],
        [4, 5, 3],
      ])
        print(
          c,
          f.map((i) => p[i]),
          undefined,
          1,
          shift ? 1.15 : 1.67
        );
    };
    bolt(-0.09, -7, dark);
    bolt(0, 0, trim);
    for (let i = 0; i < 8; i++) {
      const x = i * 0.24 - 0.84,
        h = 602 + i * 12;
      over(i % 2 ? dark : light, [
        [x, h + 7],
        [x + 0.19, h],
        [x, h - 7],
        [x - 0.13, h],
      ]);
    }
    for (let i = 0; i < 12; i++) {
      const x = ((i * 17) % 11) / 7 - 0.73;
      const d = -607 + i * 17;
      over(i % 2 ? dark : light, [
        [x, d + 9],
        [x + 0.15, d + 6],
        [x + 0.04, d - 7],
        [x - 0.11, d - 4],
      ]);
    }
    word(-289, 10.8, 0.121, trim, -1);
    for (let i = 0; i < 4; i++) {
      const c = [coat, accent, trim, shoulder][i];
      band(c, 383 + i * 75, 461 + i * 75, 50, -1);
      band(c, -623 + i * 66, -552 + i * 66, 45, -1);
    }
    band(coat, 915, 974, 29, -1);
    band(trim, 953, 1012, 7, -1);
  } else if (design === 'duna') {
    // Cenefas de filetes paralelos y puesta de sol en cuatro tintas.
    for (const x of [-0.704, 0.672]) {
      strip(dark, x, 0.032, 613, 822);
      strip(dark, x, 0.032, -562, -319);
      strip(trim, x, 0.032, 321, 370);
      strip(trim, x, 0.032, 406, 588);
    }
    for (let i = 0; i < 6; i++) {
      const h = 847 + i * 6;
      const a = 0.59 * Math.sqrt(1 - (i / 6) ** 2),
        b = 0.59 * Math.sqrt(1 - ((i + 0.84) / 6) ** 2);
      print(i < 2 ? dark : i < 4 ? shoulder : light, [
        [-a, h],
        [a, h],
        [b, h + 5],
        [-b, h + 5],
      ]);
    }
    band(dark, 606, 606, 4);
    band(dark, -576, -576, 5);
    band(trim, -583, -583, 3);
    word(-242, 9.7, 0.114, trim, -1);
    for (const x of [-0.971, 0.93]) strip(accent, x, 0.041, -491, 567, -1);
    for (const d of [464, -544]) {
      band(shoulder, d, d, 37, -1);
      band(trim, d + 45, d + 45, 10, -1);
      band(trim, d - 18, d - 18, 10, -1);
      band(accent, d - 46, d - 46, 20, -1);
      band(accent, d + 64, d + 64, 20, -1);
    }
  } else {
    // Estrías longitudinales a ambos lados del lacado nacarado.
    const blueGrey = 0xb3bed0;
    for (const x of [-0.96, -0.87, -0.78, 0.755, 0.845, 0.935]) {
      if (Math.abs(x) < 0.8) {
        strip(blueGrey, x, 0.021, 311, 381);
        strip(blueGrey, x, 0.021, 420, 586);
      } else strip(blueGrey, x, 0.021, 311, 586);
      strip(blueGrey, x, 0.021, 615, 869);
      strip(blueGrey, x, 0.021, -543, -452);
      strip(blueGrey, x, 0.021, -333, -309);
    }
    for (let i = 0; i < 4; i++) {
      const d = 954 + 2 * i;
      band(i % 2 ? blueGrey : shoulder, d, d, 1);
    }
    band(accent, 604, 604, 5);
    band(shoulder, 596, 596, 3);
    word(-350, 11.6, 0.119, accent, -1);
    for (let i = 0; i < 5; i++) {
      band(i < 2 ? blueGrey : i < 4 ? shoulder : accent, 336 + i * 58, 379 + i * 58, 48, -1);
      band(i < 2 ? accent : i < 4 ? shoulder : blueGrey, -614 + i * 41, -568 + i * 41, 31, -1);
    }
    band(accent, 948, 899, 16, -1);
    band(shoulder, 973, 924, 24, -1);
  }
}

// Herrajes para la vista de cerca. Las piezas se ensamblan en mm y se
// triangulan una vez. Durante la bajada sólo cambia su apoyo en la nieve.
function precisionBindings(style, point, count, join, cap, normal) {
  const { design, accent, trim, dark, light, retro } = style;
  const pivot = design === 'arista',
    race = design === 'umbra',
    alpine = design === 'bruma',
    alloy = design === 'duna',
    classic = design === 'orbita',
    neon = design === 'ritmo';
  const rubber = 0x101419,
    graphite = 0x313a44,
    satin = 0x9caab1,
    amber = 0xfc4a22,
    caseColor = classic ? light : alloy ? steel : pivot ? accent : graphite,
    mark = alloy ? dark : neon ? trim : race ? trim : accent,
    width = alloy ? 24 : retro ? 27 : 32;
  const gloss = (c) =>
    c === rubber ? 0.031 : c === steel || c === chrome || c === satin ? 0.69 : c === iron ? 0.43 : 0.188;

  // Las carcasas cercanas llevan filetes de molde de distinto radio arriba
  // y abajo. Usar sus tangentes en la sección vecina redondea tanto los
  // labios como las paredes inclinadas de la palanca.
  function mould(color, rows, bevel, shine) {
    const start = count(),
      steps = bevel >= 3 ? 4 : 2;
    const rings = rows.map(([d, w, a, b, x = 0]) => {
      const top = Math.min(bevel * 1.22, w * 0.77, (b - a) * 0.51);
      const base = top * 0.64;
      const row = [];
      function corner(cx, cy, r, quarter, n) {
        for (let i = 0; i <= n; i++) {
          const angle = (quarter - i / n) * Math.PI * 0.5;
          const nx = Math.cos(angle),
            ny = Math.sin(angle);
          row.push([cx + r * nx, cy + r * ny, d, nx, ny]);
        }
      }
      corner(x - w + base, a + base, base, -1, 2);
      corner(x - w + top, b - top, top, 2, steps);
      corner(x + w - top, b - top, top, 1, steps);
      corner(x + w - base, a + base, base, 0, 2);
      return row;
    });
    const n = rings[0].length;
    for (let i = 0; i < rings.length; i++) {
      const row = rings[i],
        before = rings[i - 1] ?? row,
        after = rings[i + 1] ?? row;
      for (let j = 0; j < n; j++) {
        const [x, y, d, nx, ny] = row[j],
          p = before[j],
          q = after[j];
        point(x, y, d, color, 0.83 + 0.18 * ny - 0.037 * nx, shine);
        normal(count() - 1, nx, ny, -((q[0] - p[0]) * nx + (q[1] - p[1]) * ny) / (q[2] - p[2]));
      }
      if (i) join(n);
    }
    cap(start, n, true);
    cap(start + n * (rings.length - 1), n, true);
  }

  function shell(color, rows, bevel = 3, shine = gloss(color)) {
    if (style.studio && bevel >= 2 && rows.length >= 3) return mould(color, rows, bevel, shine);
    const n = bevel ? 8 : 4;
    const start = count();
    for (const [d, w, a, b, x = 0] of rows) {
      const t = Math.min(bevel, w * 0.72, (b - a) * 0.48);
      const l = x - w,
        r = x + w;
      point(l + 0.63 * t, a, d, color, 0.62, shine);
      if (t) {
        point(l, a + 0.72 * t, d, color, 0.78, shine);
        point(l, b - t, d, color, 0.99, shine);
      }
      point(l + t, b, d, color, 1.04, shine);
      point(r - t, b, d, color, 1, shine);
      if (t) {
        point(r, b - t, d, color, 0.93, shine);
        point(r, a + 0.72 * t, d, color, 0.8, shine);
      }
      point(r - 0.63 * t, a, d, color, 0.65, shine);
      if (count() > start + n) join(n);
    }
    cap(start, n);
    cap(count() - n, n);
  }
  // Ejes de revolución: 0 transversal, 1 vertical, 2 longitudinal.
  const radial = (axis, x, y, d, t, u, v, col, value) => {
    if (axis === 0) point(x + t, y + v, d + u, col, value, gloss(col));
    if (axis === 1) point(x + u, y + t, d + v, col, value, gloss(col));
    if (axis === 2) point(x + u, y + v, d + t, col, value, gloss(col));
  };
  function turned(axis, x, y, d, rows, n = 10) {
    const start = count();
    if (style.studio) {
      const largest = Math.max(...rows.map((p) => p[1]));
      n = Math.max(n, largest < 5 ? 10 : largest < 10 ? 14 : largest < 16 ? 18 : 24);
    }
    for (let k = 0; k < rows.length; k++) {
      const [t, r, color] = rows[k];
      const p = rows[k - 1] ?? rows[k],
        q = rows[k + 1] ?? rows[k];
      const slope = (p[1] - q[1]) / (q[0] - p[0]);
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n;
        const u = Math.cos(a),
          v = Math.sin(a);
        radial(axis, x, y, d, t, r * u, r * v, color, 0.9 + 0.16 * v);
        if (style.studio) {
          if (axis === 0) normal(count() - 1, slope, v, u);
          if (axis === 1) normal(count() - 1, u, slope, v);
          if (axis === 2) normal(count() - 1, u, v, slope);
        }
      }
      if (count() > start + n) join(n);
    }
    cap(start, n, style.studio);
    cap(start + n * (rows.length - 1), n, style.studio);
  }
  function screw(x, y, d, radius = 4, axis = 1, sign = 1) {
    turned(
      axis,
      x,
      y,
      d,
      [
        [-sign, radius, iron],
        [1.1 * sign, radius * 0.84, chrome],
      ],
      8
    );
    const r = radius * 0.61;
    for (const [a, b] of [
      [-r, -0.2 * r],
      [r, -0.2 * r],
      [r, 0.2 * r],
      [-r, 0.2 * r],
    ])
      radial(axis, x, y, d, sign * 1.6, 0.8 * a - 0.6 * b, 0.6 * a + 0.8 * b, black, 1);
    cap(count() - 4, 4);
  }
  function hinge(w, y, d, r) {
    turned(
      0,
      0,
      y,
      d,
      [
        [-w, 0.67 * r, graphite],
        [1 - w, 0.74 * r, chrome],
        [2 - w, 0.9 * r, iron],
        [4 - w, r, black],
        [w - 4, r, black],
        [w - 2, 0.9 * r, iron],
        [w - 1, 0.74 * r, chrome],
        [w, 0.67 * r, graphite],
      ],
      12
    );
    for (const s of [-1, 1]) screw(s * w, y, d, r * 0.49, 0, s);
  }
  // Tubo continuo en los recodos del freno y en la hélice del muelle.
  function wire(path, radius, color, n = 5) {
    const start = count();
    if (style.studio) n = radius > 4 ? 12 : radius > 2 ? 8 : 6;
    for (let k = 0; k < path.length; k++) {
      const [x, y, d] = path[k];
      const p = path[k - 1] ?? path[k],
        q = path[k + 1] ?? path[k];
      const a = q[0] - p[0],
        b = q[1] - p[1],
        c = q[2] - p[2];
      const len = Math.hypot(a, b, c),
        h = Math.hypot(a, c);
      const u = c / h,
        v = -a / h;
      for (let i = 0; i < n; i++) {
        const t = (i * 2 * Math.PI) / n,
          co = radius * Math.cos(t),
          si = (radius * Math.sin(t)) / len;
        const tx = u * co + b * v * si,
          ty = h * si,
          td = v * co - b * u * si;
        point(x + tx, y + ty, d + td, color, 0.94 + 0.15 * Math.sin(t), gloss(color));
        if (style.studio) normal(count() - 1, tx, ty, td);
      }
      if (k) join(n);
    }
    cap(start, n, style.studio);
    cap(start + n * (path.length - 1), n, style.studio);
  }
  function coil(from, to, radius) {
    const path = [];
    const tilt = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const turns = style.studio ? 65 : 40;
    for (let i = 0; i <= turns; i++) {
      const t = i / turns,
        a = 10 * Math.PI * t;
      const r = radius * Math.sin(a);
      path.push([
        radius * Math.cos(a),
        mix(from[1], to[1], t) + r * Math.cos(tilt),
        mix(from[0], to[0], t) - r * Math.sin(tilt),
      ]);
    }
    wire(path, 1.85, steel, 4);
  }
  // Impresión sobre una cara inclinada del mecanismo. Las etiquetas se
  // orientan a lo largo del carro y las cifras se leen desde la cola.
  function panel(color, polygon, shine = 0.158) {
    for (const [x, y, d] of polygon) point(x, y, d, color, 1, shine);
    cap(count() - polygon.length, polygon.length);
  }
  function logo(c, d, y, size, slope = 0) {
    for (const piece of emblema(design))
      panel(
        c,
        piece.map(([a, b]) => [size * a, y + slope * size * b, d + size * b])
      );
  }
  function number(text, c, map) {
    let start = 1 - text.length * 5;
    for (const digit of text) {
      glyphShape(digit, style.studio, (shape) =>
        panel(
          c,
          shape.map(([x, y]) => map(start + x, y))
        )
      );
      start += 10;
    }
  }
  function gauge(a, h, b, end, w) {
    const readout = retro ? 0xf6f0de : 0xb9cbd1;
    const dial = (color, x, z, u, v, lift, r = 0) => {
      const corner = (r, t) => [r, mix(h, end, t) + lift, mix(a, b, t)];
      if (r && style.studio) {
        const t = r / Math.hypot(end - h, b - a);
        panel(
          color,
          [
            corner(x, z + t),
            corner(x, v - t),
            corner(x + r, v),
            corner(u - r, v),
            corner(u, v - t),
            corner(u, z + t),
            corner(u - r, z),
            corner(x + r, z),
          ],
          0.31
        );
      } else panel(color, [corner(x, z), corner(x, v), corner(u, v), corner(u, z)], 0.31);
    };
    dial(rubber, -w, 0, w, 1, 0.42, 2.4);
    dial(readout, 1.3 - w, 0.047, w - 1.3, 0.95, 0.83, 1.65);
    for (let i = 0; i < 7; i++) {
      const t = 0.12 + i * 0.12;
      dial(black, 2 - w, t, (i % 2 ? 0.41 : 0.04) * -w, t + 0.026, 1.1);
      if (style.studio && i % 2 === 0) dial(iron, 0.11 * w, t, 0.21 * w, t + 0.026, 1.1);
    }
    dial(amber, 1 - w, 0.553, w - 1, 0.61, 1.52);
    dial(chrome, 0.49 * w, 0.09, 0.64 * w, 0.91, 1.42);
    if (style.studio) {
      dial(iron, 0.39 * w, 0.11, 0.45 * w, 0.89, 1.39);
      dial(black, 0.33 * w, 0.523, 0.53 * w, 0.643, 1.54);
    }
  }
  // Carril corrido bajo el modelo de competición y dos plataformas
  // independientes en el resto. AFD y pedal comparten la cota de suela.
  if (race) {
    shell(black, [
      [-281, 21, 9, 16],
      [-252, 32, 9, 22],
      [271, 32, 9, 22],
      [304, 19, 8, 15],
    ]);
    shell(iron, [
      [-93, 24, 17, 25],
      [8, 17, 16, 24],
      [47, 24, 16, 27],
      [122, 22, 17, 25],
    ]);
    shell(
      black,
      [
        [-78, 14, 24, 27],
        [4, 10, 23, 26],
        [45, 15, 24, 30],
        [111, 12, 24, 28],
      ],
      1
    );
    screw(0, 30, 45, 6);
    // Dos cartuchos amortiguadores anclados al sándwich fuera de la placa.
    for (const d of [-395, 318]) {
      const rear = d < 0;
      shell(
        black,
        [
          [d - 15, 8, 6, 11],
          [d - 10, 11, 6, 13],
          [d + 8, 11, 6, 14],
          [d + 13, 8, 6, 12],
        ],
        2
      );
      turned(
        1,
        0,
        13,
        d,
        [
          [0, 9, iron],
          [1, 8, chrome],
          [2.5, 7, satin],
        ],
        12
      );
      screw(0, 15.5, d, 5);
      for (let i = 0; i < 3; i++) {
        const z = rear ? d - 17 - i * 4 : d - 17 - i * 3;
        shell(
          trim,
          [
            [z, 7, 9, 12],
            [z + 1.6, 7, 9, 12],
          ],
          0
        );
      }
    }
    for (const s of [-1, 1]) {
      shell(
        accent,
        [
          [-60, 2, 20, 25, 22 * s],
          [18, 1, 20, 24, 17 * s],
          [113, 2, 20, 26, 23 * s],
        ],
        0
      );
      for (let i = 0; i < 5; i++) {
        const d = -48 + i * 8;
        shell(
          graphite,
          [
            [d, 5, 26, 28, 8 * s],
            [d + 3, 5, 26, 28, 8 * s],
          ],
          0
        );
      }
    }
  }
  const pad = race ? 19 : 10;
  const front = alloy ? 287 : alpine ? 272 : classic ? 281 : 267;
  const rear = pivot ? -176 : alloy ? -248 : classic ? -256 : -266;
  const mount = alloy ? satin : classic ? light : black;
  shell(mount, [
    [100, width - 8, 13, 19],
    [111, width - 1, 12, 27],
    [171, width, 12, 28],
    [front - 40, width - 3, pad, 22],
    [front - 9, width - 6, pad - 2, 24],
    [front, width - 12, pad - 2, 18],
  ]);
  shell(mount, [
    [rear, width - 12, pad - 2, 18],
    [rear + 14, width - 4, pad, 21],
    [-154, width, pad, 25],
    [-101, width, pad, 24],
    [-63, width - 2, 12, 24],
    [-55, width - 9, 13, 19],
  ]);
  if (!pivot) {
    for (const s of [-1, 1]) {
      const x = (width - 5) * s;
      shell(
        iron,
        [
          [rear + 11, 4, 19, 24, x],
          [-120, 4, 18, 26, x],
        ],
        1
      );
      shell(
        steel,
        [
          [rear + 13, 1.3, 23, 25, x],
          [-154, 1.3, 24, 27, x],
        ],
        0
      );
      screw((width - 8) * s, 21, rear + 17, 3.8);
    }
    shell(
      graphite,
      [
        [rear + 9, 13, 19, 32],
        [-214, width - 8, 19, 40],
        [-147, width - 7, 18, 33],
      ],
      3
    );
    screw(0, 26, rear + 8, 5, 2, -1);
  }
  shell(
    graphite,
    [
      [109, width - 7, 21, 28],
      [120, width, 22, 30],
      [161, width, 21, 30],
      [174, width - 5, 20, 27],
    ],
    2
  );
  shell(
    alpine || race ? rubber : chrome,
    [
      [118, width - 5, 28, 32],
      [157, width - 5, 28, 32],
    ],
    1
  );
  for (const s of [-1, 1]) {
    const x = (width - 3) * s;
    shell(
      alpine ? iron : mount,
      [
        [115, 2, 27, 32, x],
        [164, 2, 27, 32, x],
      ],
      1
    );
    for (let i = 0; i < 4; i++) {
      const d = 122 + 9 * i;
      shell(
        alpine || race ? graphite : satin,
        [
          [d, 5, 31, 32.4, (width - 11) * s],
          [d + 2, 5, 31, 32.4, (width - 11) * s],
        ],
        0
      );
    }
  }
  if (pivot)
    turned(
      1,
      0,
      20,
      -118,
      [
        [0, 35, black],
        [5, 37, iron],
        [10, 35, satin],
        [11, 29, chrome],
      ],
      18
    );
  shell(alloy ? steel : black, [
    [-147, width - 5, 22, 29],
    [-125, width, 20, 31],
    [-71, width - 1, 21, 30],
    [-60, width - 8, 19, 26],
  ]);
  shell(
    rubber,
    [
      [-122, width - 6, 29, 32],
      [-80, width - 6, 28, 32],
      [-70, width - 12, 27, 31],
    ],
    1
  );
  for (let i = 0; i < 5; i++) {
    const d = -114 + i * 8;
    shell(
      alloy ? iron : graphite,
      [
        [d, width - 10, 31, 32.5],
        [d + 3, width - 10, 31, 32.5],
      ],
      0
    );
  }
  for (const s of [-1, 1]) {
    const x = s * (pivot ? 61 : alpine ? 49 : retro ? 38 : 41);
    const grip = classic ? light : alloy ? dark : rubber;
    screw((width - 9) * s, 30, -131, 4.2);
    wire(
      [
        [18 * s, 23, -90],
        [x - 8 * s, 24, -90],
        [x, 25, -95],
        [x, 27, -104],
        [x, 41, -162],
      ],
      2.75,
      chrome,
      6
    );
    shell(
      grip,
      [
        [-211, 4, 60, 63, x + 2 * s],
        [-209, 5, 51, 60, x],
        [-201, 5, 47, 58, x],
        [-166, 4.7, 38, 49, x],
        [-155, 3.4, 37, 45, x],
      ],
      2
    );
    for (let i = 0; i < 3; i++) {
      const d = -199 + i * 7,
        y = 57.8 - i * 1.72;
      shell(
        alloy ? iron : graphite,
        [
          [d, 3.5, y - 2, y + 0.9, x],
          [d + 3, 3.5, y - 3, y + 0.3, x],
        ],
        0
      );
    }
  }

  // Cuna de la puntera y aletas que envuelven el labio anterior sin
  // cerrar el hueco de la bota. El casquillo se apoya en una junta oscura.
  const jaw = alloy ? 36 : neon ? 41 : 39;
  const housing = neon ? black : caseColor;
  shell(
    iron,
    [
      [187, width - 7, 20, 28],
      [198, width - 4, 17, 40],
      [225, width - 8, 20, 43],
      [251, width - 13, 19, 30],
    ],
    5
  );
  shell(
    rubber,
    [
      [185, 14, 51, 59],
      [198, 24, 41, 68],
      [222, 18, 32, 63],
    ],
    3
  );
  for (const s of [-1, 1]) {
    const wide = jaw * s;
    shell(
      housing,
      [
        [157, 4, 50, 59, wide],
        [164, 7, 48, 64, wide],
        [180, 10, 47, 70, (jaw - 5) * s],
        [194, 13, 39, 73, 23 * s],
        [211, 11, 38, 72, 16 * s],
        [227, 6, 40, 67, 13 * s],
      ],
      4
    );
    shell(
      rubber,
      [
        [156, 3, 50, 56, (jaw - 4) * s],
        [168, 4, 48, 55, (jaw - 7) * s],
        [181, 6, 48, 58, (jaw - 13) * s],
        [193, 6, 44, 58, 14 * s],
      ],
      1
    );
    shell(
      alloy ? chrome : neon ? style.coat : mark,
      [
        [162, 3, 60, 64.4, wide],
        [181, 4, 65, 71.5, (jaw - 5) * s],
        [195, 5, 68, 74, s * 25],
        [208, 4, 68, 73.2, s * 19],
      ],
      1
    );
    if (!alloy) screw(22 * s, 73, 199, 4.2);
  }
  if (alloy) {
    // Fundición triangular, placa con tres anclajes y reglaje ranurado.
    shell(
      iron,
      [
        [183, 26, 21, 31],
        [206, 29, 20, 32],
        [273, 12, 17, 29],
      ],
      2
    );
    shell(
      steel,
      [
        [183, 20, 52, 68],
        [199, 29, 36, 73],
        [216, 26, 29, 72],
        [251, 16, 24, 53],
        [279, 8, 21, 31],
      ],
      5
    );
    shell(
      satin,
      [
        [210, 17, 65, 75],
        [246, 12, 52, 57],
        [265, 6, 36, 42],
      ],
      2
    );
    for (const s of [-1, 1]) screw(19 * s, 54, 232, 4.3);
    turned(1, 0, 71, 200, [
      [0, 14, iron],
      [5, 11, chrome],
      [6, 9, iron],
    ]);
    screw(0, 77, 200, 8);
    screw(0, 30, 276, 4.4);
    for (const s of [-1, 1]) {
      shell(
        iron,
        [
          [182, 3, 44, 55, 33 * s],
          [217, 3, 33, 45, 26 * s],
          [261, 2, 23, 34, 14 * s],
        ],
        1
      );
      const x = 26 * s;
      turned(
        0,
        x,
        47,
        210,
        [
          [-3 * s, 7, iron],
          [1 * s, 6, steel],
        ],
        10
      );
      screw(x + s, 47, 210, 4, 0, s);
    }
    logo(dark, 227, 67.1, 18, -0.5);
    for (let i = 0; i < 4; i++) {
      const d = 237 + i * 2.4,
        h = 75.6 - (d - 210) * 0.5;
      panel(dark, [
        [-8, h, d],
        [8, h, d],
        [8, h - 0.64, d + 1.28],
        [-8, h - 0.64, d + 1.28],
      ]);
    }
  } else if (alpine) {
    // Cartucho horizontal bajo un capó corto de tres escalones.
    turned(
      0,
      0,
      53,
      211,
      [
        [-40, 9, iron],
        [-35, 17, black],
        [-23, 20, graphite],
        [23, 20, graphite],
        [35, 17, black],
        [40, 9, iron],
      ],
      12
    );
    for (const s of [-1, 1]) {
      screw(40 * s, 53, 211, 6, 0, s);
      shell(
        black,
        [
          [193, 7, 46, 65, 29 * s],
          [226, 7, 43, 69, 31 * s],
          [241, 5, 43, 61, 24 * s],
        ],
        4
      );
      shell(
        iron,
        [
          [204, 6, 45, 55, 33 * s],
          [223, 4, 45, 55, 35 * s],
        ],
        2
      );
    }
    shell(
      black,
      [
        [179, 19, 52, 64],
        [194, 35, 63, 77],
        [218, 36, 63, 78],
        [246, 23, 37, 63],
        [248, 15, 37, 54],
      ],
      5
    );
    shell(
      graphite,
      [
        [195, 23, 71, 80],
        [214, 24, 70, 80],
        [237, 17, 59, 68],
      ],
      3
    );
    gauge(214, 80, 237, 68, 15);
    logo(light, 203, 80.8, 14);
    shell(
      rubber,
      [
        [185, 21, 65, 75],
        [188, 25, 66, 79],
        [191, 23, 68, 79],
      ],
      1
    );
    for (const s of [-1, 1]) {
      shell(
        iron,
        [
          [186, 5, 71, 78, 13 * s],
          [189, 5, 74, 81, 13 * s],
        ],
        1
      );
      shell(
        mark,
        [
          [191, 6, 69, 76.4, 22 * s],
          [195, 6, 71, 77.7, 22 * s],
        ],
        0
      );
    }
    shell(black, [
      [240, 12, 20, 39],
      [258, 13, 18, 30],
      [269, 9, 17, 22],
    ]);
    screw(0, 28, 261, 5, 2);
  } else {
    // El cartucho longitudinal queda a la vista en la pieza de freeride.
    const nose = pivot ? 272 : race ? 280 : classic ? 271 : 277;
    const r = pivot ? 19 : classic ? 14 : 16;
    turned(
      2,
      0,
      52,
      0,
      [
        [210, r + 4, iron],
        [nose - 12, r, housing],
        [nose - 11, r, black],
        [nose - 5, r, iron],
        [nose, r - 3, satin],
      ],
      14
    );
    screw(0, 52, nose, r * 0.68, 2);
    if (pivot || race) {
      shell(
        housing,
        [
          [181, 21, 53, 65],
          [195, 31, 42, 71],
          [207, 32, 38, 76],
          [231, 23, 33, 76],
          [262, r, 37, 69],
        ],
        7,
        pivot ? 0.39 : 0.23
      );
      shell(
        black,
        [
          [194, 14, 70, 74],
          [209, 17, 69, 79],
          [231, 15, 70, 79],
          [257, 11, 65, 73],
        ],
        3
      );
      gauge(230, 79.5, 255, 73.5, 10);
      logo(race ? trim : light, 217, 79.8, 17);
      for (const s of [-1, 1]) {
        shell(
          race ? accent : dark,
          [
            [210, 3, 47, 65, s * 30],
            [233, 3, 47, 65, s * 23],
            [253, 2, 47, 64, s * 20],
          ],
          1
        );
        screw((width - 7) * s, 73, 214, 3.8);
        const map = (u, v) => {
          const d = 232 + u * 1.22 * s;
          const x = d < 233 ? 26 + (233 - d) * (7 / 23) : 26 - (d - 233) * 0.2;
          return [s * (x + 0.65), 62.5 - v * 1.34, d];
        };
        number(pivot ? '15' : '16', light, map);
      }
    } else {
      shell(
        housing,
        [
          [185, 19, 51, 70],
          [201, 31, 35, 74],
          [223, 27, 34, 72],
          [258, 18, 34, 65],
          [267, 13, 37, 58],
        ],
        3
      );
      shell(
        neon ? trim : light,
        [
          [182, 16, 64, 72],
          [194, 20, 66, 79],
          [218, 18, 64, 79],
          [228, 16, 64, 73],
        ],
        2
      );
      screw(0, 79, 202, 9.3);
      shell(
        classic ? satin : graphite,
        [
          [221, 15, 67, 78],
          [249, 14, 62, 74],
          [257, 12, 57, 65],
        ],
        2
      );
      gauge(222, 78, 249, 74, 11);
      for (const s of [-1, 1]) {
        shell(
          accent,
          [
            [208, 2.2, 63, 72.9, 28.5 * s],
            [223, 2, 61, 71.4, 25.9 * s],
            [258, 1.8, 54, 64.3, 17.1 * s],
          ],
          1
        );
        shell(
          housing,
          [
            [191, 4, 43, 64, 33 * s],
            [212, 4, 42, 66, 29 * s],
            [239, 3, 43, 63, 22 * s],
          ],
          1
        );
        screw(30 * s, 57, 222, 5, 0, s);
        const ink = classic ? accent : trim;
        number(classic ? '10' : '12', ink, (u, v) => [
          s * (35.45 - 0.23 * u * s),
          63 - v * 1.53,
          205.5 + u * 1.14 * s,
        ]);
      }
      logo(classic ? dark : trim, 253, 70.2, 8, -1.125);
    }
  }
  // La mordaza pisa el resalte de 62 mm de la bota. El freno se
  // representa recogido, como en el instante de esquiar.
  const padColor = pivot || alloy ? iron : classic ? light : black;
  shell(
    padColor,
    [
      [-172, 21, 59, 86],
      [-147, 32, 55, 88],
      [-135, 36, 61, 83],
      [-123, 30, 62, 72],
    ],
    4
  );
  shell(
    rubber,
    [
      [-149, 28, 58, 66],
      [-135, 32, 61, 69],
      [-122, 29, 62, 67],
    ],
    2
  );
  shell(
    caseColor,
    [
      [-165, 22, 82, 92],
      [-147, 29, 76, 92],
      [-129, 30, 71, 79],
    ],
    4
  );
  // Índice estampado en la mordaza y tres estrías antideslizantes.
  shell(
    alloy ? satin : rubber,
    [
      [-163, 16, 90, 93],
      [-147, 19, 88, 93],
    ],
    1.3
  );
  const index = pivot ? '15' : race ? '16' : alpine ? '13' : neon ? '12' : classic ? '10' : '8';
  number(index, alloy ? dark : light, (u, v) => [u * 1.1, 93.65, -149 - v * 1.16]);
  for (let i = 0; i < 3; i++) {
    const d = -143 + i * 4,
      h = 90 - i * 2.9;
    shell(
      alloy ? iron : classic ? accent : black,
      [
        [d, 15, h - 3, h],
        [d + 1.8, 15, h - 5, h - 1.3],
      ],
      0
    );
  }
  for (const s of [-1, 1]) {
    const x = 27 * s;
    shell(
      alloy ? chrome : mark,
      [
        [-162, 3, 80, 89, x - 5 * s],
        [-148, 3, 84, 92, x - 2 * s],
        [-130, 2.4, 71, 78, x],
      ],
      1
    );
  }
  if (pivot) {
    // Plataforma giratoria con tirantes de acero y palanca casi vertical.
    for (const s of [-1, 1]) {
      const x = 31 * s;
      wire(
        [
          [x, 24, -111],
          [x + 5 * s, 31, -121],
          [x + 5 * s, 62, -156],
          [x, 77, -169],
          [x, 91, -188],
        ],
        5.4,
        steel,
        8
      );
      shell(
        iron,
        [
          [-152, 6, 47, 63, x + 5 * s],
          [-138, 6, 35, 51, x + 5 * s],
        ],
        3
      );
      shell(
        black,
        [
          [-193, 5, 39, 50, x - 6 * s],
          [-184, 6, 41, 75, x - 3 * s],
          [-167, 5, 51, 86, x],
        ],
        3
      );
      shell(
        satin,
        [
          [-194, 3, 35, 49, x - 5 * s],
          [-181, 3, 31, 43, x - 4 * s],
          [-144, 4, 26, 38, x - 3 * s],
        ],
        1
      );
    }
    shell(
      iron,
      [
        [-194, 15, 53, 99],
        [-173, 26, 54, 94],
        [-155, 19, 66, 74],
      ],
      6
    );
    hinge(40, 78, -170, 11);
    shell(
      caseColor,
      [
        [-228, 18, 142, 171],
        [-223, 23, 122, 177],
        [-211, 23, 84, 176],
        [-185, 24, 66, 115],
        [-169, 30, 72, 98],
        [-158, 23, 81, 91],
      ],
      5,
      0.43
    );
    shell(
      black,
      [
        [-229, 13, 157, 173],
        [-221, 16, 148, 179],
        [-211, 16, 129, 178],
        [-185, 16, 92, 117],
      ],
      3
    );
    logo(light, -217, 179, 12);
    gauge(-210, 176, -191, 131, 12);
    for (const s of [-1, 1]) {
      shell(
        rubber,
        [
          [-224, 3, 132, 167, s * 21],
          [-209, 3, 104, 161, s * 21],
          [-193, 3, 84, 124, s * 22],
        ],
        1
      );
      screw(24 * s, 94, -194, 5, 0, s);
      number('15', light, (u, v) => [
        s * 24.85,
        124.8 - u * 1.28 * s + v * 0.52,
        -201.4 + u * 0.6 * s - v * 0.96,
      ]);
    }
    turned(
      2,
      0,
      155,
      -224,
      [
        [-6, 10, iron],
        [-2, 11, graphite],
        [3, 12, black],
      ],
      12
    );
    screw(0, 155, -230, 7, 2, -1);
  } else {
    // Bastidor en A. El hueco entre los dos montantes permite ver el
    // muelle y el eje a contraluz al girar el conjunto en el probador.
    const ax = alloy ? -179 : classic ? -185 : -175;
    const ay = alloy ? 61 : neon ? 66 : alpine ? 75 : 70;
    const offset = alloy ? 19 : classic ? 22 : 25;
    const h = alloy ? 91 : neon ? 108 : classic ? 99 : race ? 116 : 114;
    const end = alloy ? -257 : classic ? -261 : -274;
    for (const s of [-1, 1]) {
      const x = offset * s;
      shell(
        mount,
        [
          [-225, 6, 23, 32, x],
          [-202, 6, 23, 46, x],
          [ax - 4, 6, ay - 21, ay + 9, x],
          [ax + 3, 6, ay - 7, ay + 9, x],
        ],
        4
      );
      shell(
        mount,
        [
          [ax - 6, 5, ay - 9, ay + 6, x],
          [ax + 2, 6, ay - 21, ay + 7, x],
          [-151, 6, 21, 51, x],
          [-136, 6, 20, 29, x],
        ],
        3
      );
      shell(
        iron,
        [
          [-216, 3, 29, 38, x + 3 * s],
          [ax - 5, 3, ay - 12, ay + 2, x + 3 * s],
        ],
        1
      );
    }
    hinge(offset + 10, ay, ax, alloy ? 10 : 14);
    shell(
      iron,
      [
        [end + 5, 10, h - 31, h - 22],
        [-193, 12, ay - 10, ay],
        [-169, 10, ay - 13, ay + 7],
      ],
      3
    );
    coil([end + 13, h - 19], [-195, ay + 4], alloy ? 6.7 : 9.4);
    if (race) {
      // Palanca calada, dos largueros de resina y apoyo de bastón.
      for (const s of [-1, 1]) {
        shell(
          accent,
          [
            [end, 5, h - 13, h - 4, 14 * s],
            [end + 11, 7, h - 25, h, 20 * s],
            [-222, 6, h - 33, h - 12, 24 * s],
            [-192, 8, ay - 10, h - 21, 18 * s],
            [ax, 8, ay - 8, ay + 14, 21 * s],
          ],
          4
        );
      }
      shell(
        accent,
        [
          [end - 4, 16, h - 13, h - 3],
          [end + 5, 22, h - 20, h + 1],
          [end + 19, 22, h - 19, h - 3],
        ],
        3
      );
      shell(
        black,
        [
          [-225, 15, h - 29, h - 13],
          [-184, 24, ay - 10, h - 23],
          [-158, 20, ay + 7, 93],
        ],
        5
      );
      gauge(-223, h - 13, -190, h - 21.52, 10);
      logo(light, -175, 93.8, 15);
      for (let i = 0; i < 3; i++) {
        const d = end + 1 + i * 4;
        shell(
          dark,
          [
            [d, 13, h - 7, h + 1],
            [d + 1.6, 13, h - 7, h + 1],
          ],
          0
        );
      }
    } else {
      const w = alloy ? 14 : alpine ? 17 : 22;
      const head = neon ? black : caseColor;
      shell(
        head,
        [
          [end, w - 5, h - 18, h - 4],
          [end + 8, w, h - 25, h],
          [-222, w + 2, h - 21, h - 7],
          [-188, offset, ay + 3, ay + 21],
          [-164, 23, ay + 3, 92],
        ],
        5
      );
      for (const s of [-1, 1]) {
        shell(
          head,
          [
            [end + 3, 3, h - 19, h - 6, (w - 5) * s],
            [end + 22, 4, h - 32, h - 19, (w - 3) * s],
            [-222, 4, h - 31, h - 24, w * s],
            [-193, 5, ay - 7, ay + 12, (offset - 5) * s],
          ],
          3
        );
      }
      shell(
        classic ? steel : alloy ? iron : black,
        [
          [end + 8, w - 5, h - 7, h + 1],
          [-219, w - 3, h - 18, h - 5],
          [-191, 18, ay + 14, ay + 23],
        ],
        2
      );
      gauge(end + 9, h + 1, -219, h - 5, alloy ? 8 : 11);
      logo(
        classic ? accent : neon ? trim : light,
        -204,
        (h - 5 + ay + 23) / 2 + 0.6,
        17,
        (ay + 28 - h) / 28
      );
      if (neon || classic) {
        for (const s of [-1, 1]) {
          shell(
            accent,
            [
              [end + 7, 3, h - 5, h, w * s],
              [-224, 4, h - 14, h - 6, (w + 2) * s],
              [-190, 3, ay + 7, ay + 20, (offset - 2) * s],
            ],
            1
          );
        }
      }
      if (classic) {
        turned(0, 0, h - 8, end + 5, [
          [-24, 6, iron],
          [-23, 8, light],
          [23, 8, light],
          [24, 6, iron],
        ]);
      }
      if (alloy) {
        shell(
          satin,
          [
            [-240, 10, 24, 34],
            [-230, 14, 24, 38],
            [-196, 14, 27, 42],
          ],
          3
        );
        for (const s of [-1, 1]) {
          shell(
            steel,
            [
              [-223, 4, 18, 22, 24 * s],
              [-209, 5, 17, 24, 24 * s],
            ],
            1
          );
          screw(s * 24, 23, -215, 3.9);
          wire(
            [
              [27 * s, 26, -199],
              [32 * s, 31, -185],
              [32 * s, 41, -148],
              [23 * s, 39, -126],
            ],
            2.5,
            chrome
          );
        }
      }
    }
  }
}

// Cada sección de herraje describe distancia, semiancho, fondo, altura
// superior y desplazamiento lateral. Las dos mordazas abrazan el reborde
// de la bota. Los brazos del freno se muestran retraídos durante el descenso.
function bindings(style, point, count, join, cap) {
  function body(color, rows, bevel = 3) {
    const n = bevel ? 6 : 4;
    const start = count();
    for (const [d, w, a, b, x = 0] of rows) {
      point(x - w, a, d, color, 0.53);
      if (bevel) point(x - w, b - bevel, d, color, 0.74);
      point(x - w + bevel, b, d, color, 1.08);
      point(x + w - bevel, b, d, color, 0.99);
      if (bevel) point(x + w, b - bevel, d, color, 0.83);
      point(x + w, a, d, color, 0.62);
      if (count() > start + n) join(n);
    }
    cap(start, n);
    cap(count() - n, n);
  }
  // Eje transversal con cabezas de tornillo ranuradas a ambos lados.
  function axle(w, y, d, radius) {
    const first = count();
    for (const x of [-w, w]) {
      for (let i = 0; i < 8; i++) {
        const t = (i * Math.PI) / 4;
        point(x, y + radius * Math.cos(t), d + radius * Math.sin(t), steel, 0.87 + Math.cos(t) * 0.24);
      }
    }
    join(8);
    cap(first, 8);
    cap(first + 8, 8);
    for (const x of [-w - 0.9, w + 0.9]) {
      const r = radius * 0.44;
      point(x, y - r, d - r, iron);
      point(x, y - r, d - r + 2.4, iron);
      point(x, y + r, d + r, iron);
      point(x, y + r, d + r - 2.4, iron);
      cap(count() - 4, 4);
    }
  }
  const { design, accent, trim, light, retro } = style;
  const pivot = design === 'arista',
    race = design === 'umbra',
    alloy = design === 'duna',
    classic = design === 'orbita',
    neon = design === 'ritmo';
  const shell = classic ? light : alloy ? steel : neon ? trim : black;
  const detail = race ? trim : alloy ? iron : accent;
  const width = alloy ? 24 : retro ? 27 : 32;
  // Patines antideslizantes y, en la tabla de carreras, placa corrida.
  if (race) {
    body(iron, [
      [-275, 21, 8, 24],
      [-262, 31, 8, 27],
      [292, 31, 8, 27],
      [303, 22, 8, 23],
    ]);
    for (const x of [-22, 22])
      body(
        black,
        [
          [-59, 5, 23, 31, x],
          [105, 5, 23, 31, x],
        ],
        1
      );
    body(
      accent,
      [
        [-59, 4, 24, 29],
        [105, 4, 24, 29],
      ],
      0
    );
  }
  body(black, [
    [100, width, 11, 33],
    [244, width, 8, 33],
    [288, 18, 8, 26],
  ]);
  body(
    steel,
    [
      [113, width - 2, 32, 35],
      [167, width - 2, 32, 35],
    ],
    0
  );
  body(black, [
    [pivot ? -184 : -258, 22, 9, 29],
    [-164, width, 11, 33],
    [-55, width, 11, 33],
  ]);
  body(
    iron,
    [
      [-142, width, 32, 37],
      [-77, width, 32, 36],
    ],
    0
  );
  // Puntera de aluminio estrecha en las de los 70. Ventanilla de ajuste.
  const snout = alloy ? 11 : pivot || neon ? 17 : 21;
  body(
    shell,
    [
      [184, 21, 49, 68],
      [201, width, 31, 76],
      [232, snout + 5, 32, 74],
      [278, snout, pivot ? 34 : 25, 55],
    ],
    5
  );
  body(
    detail,
    [
      [206, 12, 72, 78],
      [229, 10, 70, 77],
      [263, 7, 57, 64],
    ],
    1
  );
  body(
    chrome,
    [
      [233, 5, 74, 77],
      [251, 5, 65, 70],
    ],
    0
  );
  body(
    0xf34527,
    [
      [239, 5, 73, 76],
      [243, 5, 71, 74],
    ],
    0
  );
  body(
    pivot || alloy ? chrome : iron,
    [
      [277, 8, 35, 51],
      [283, 8, 35, 51],
    ],
    2
  );
  axle(width + 2, 55, 207, 7);
  for (const s of [-1, 1]) {
    const reach = alloy ? 34 : neon ? 42 : 38;
    body(alloy ? chrome : shell, [
      [162, 6, 48, 61, reach * s],
      [181, 10, 47, 69, 30 * s],
      [203, 11, 40, 74, 16 * s],
    ]);
    body(
      neon ? style.coat : detail,
      [
        [165, 3, 60, 64, reach * s],
        [181, 5, 65, 71, 30 * s],
        [193, 5, 69, 74, 24 * s],
      ],
      1
    );
    // Las puntas de goma quedan por encima de los cantos.
    const x = s * (pivot ? 61 : design === 'bruma' ? 49 : 42);
    body(
      chrome,
      [
        [-78, 3, 29, 34, 24 * s],
        [-93, 3, 29, 35, x],
        [-160, 3, 49, 55, x],
      ],
      0
    );
    body(
      classic ? light : black,
      [
        [-156, 4, 46, 57, x],
        [-206, 6, 60, 73, x],
        [-220, 5, 68, 76, x],
      ],
      1
    );
    if (pivot)
      body(
        chrome,
        [
          [-101, 5, 30, 39, 36 * s],
          [-164, 5, 63, 74, 31 * s],
          [-181, 5, 69, 82, 20 * s],
        ],
        1
      );
  }
  if (pivot) {
    // Talonera alta de base corta con dos bielas a la vista.
    body(detail, [
      [-202, 18, 91, 128],
      [-184, 23, 57, 123],
      [-150, 31, 65, 99],
    ]);
    body(
      black,
      [
        [-230, 15, 140, 157],
        [-212, 19, 97, 158],
        [-186, 19, 78, 134],
      ],
      5
    );
    body(
      steel,
      [
        [-229, 8, 153, 159],
        [-215, 8, 154, 160],
      ],
      1
    );
    axle(38, 70, -165, 8);
  } else {
    // Carro, palanca basculante y ventana de la talonera.
    const h = alloy ? 91 : neon ? 104 : classic ? 97 : race ? 116 : 109;
    const lever = alloy ? 12 : classic ? 21 : 16;
    body(
      iron,
      [
        [-241, 20, 23, 54],
        [-188, width, 31, 72],
        [-154, 24, 31, 68],
      ],
      5
    );
    body(
      shell,
      [
        [-269, lever, h - 24, h],
        [-234, alloy ? 15 : 24, h - 45, h],
        [-187, width, 42, h - 14],
        [-155, 25, 41, h - 17],
      ],
      5
    );
    body(
      detail,
      [
        [-263, lever - 5, h - 7, h + 2],
        [-226, alloy ? 9 : 14, h - 8, h],
        [-197, 15, h - 16, h - 9],
      ],
      2
    );
    body(
      steel,
      [
        [-250, 6, h, h + 4],
        [-236, 6, h, h + 4],
      ],
      0
    );
    axle(width + 3, 63, -184, 9);
    if (classic || race) {
      for (const x of [-19, 19])
        body(
          accent,
          [
            [-215, 3, h - 9, h - 3, x],
            [-193, 4, h - 17, h - 10, x],
          ],
          1
        );
    }
  }
  body(
    shell,
    [
      [-176, width, 57, 87],
      [-137, 34, 59, 85],
      [-123, 32, 61, 75],
    ],
    4
  );
  body(
    detail,
    [
      [-150, 22, 81, 88],
      [-133, 24, 77, 85],
    ],
    1
  );
}
