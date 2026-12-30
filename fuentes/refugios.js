import { Model, carbon, seeded, wood, glaze, ice, steel, SURFACE } from './mallas.js';
import { places } from './rotulos.js';
import { amenity } from './accesos.js';

const slate = 0x46525b,
  sill = 0x57392a,
  limestone = 0x9e9184;
const MILL = 98602084,
  CAFE = 98601334,
  PIZZERIA = 116919991;
const stoneLodges = new Set([MILL, PIZZERIA, 574819600, 98601333, CAFE]);
const millCenter = 24.35;
const length = ([x, z], [u, v]) => Math.hypot(u - x, v - z);

// Un borde puede tener dos cotas en el mismo punto si coincide con la
// junta entre naves. Seguir las aristas completas respeta el salto real.
export function roofEdge(triangles, a, b, top) {
  const l = length(a, b),
    ux = (b[0] - a[0]) / l,
    uz = (b[1] - a[1]) / l;
  const edges = [];
  for (const tri of triangles) {
    const on = [];
    for (const [x, h, z] of tri) {
      const u = x - a[0],
        v = z - a[1];
      if (Math.abs(uz * u - ux * v) > 0.0014) continue;
      const t = u * ux + v * uz;
      on.push({ t, y: top + h });
    }
    if (on.length === 2 && Math.abs(on[0].t - on[1].t) > 0.0005) {
      on.sort((x, y) => x.t - y.t);
      // Un faldón puede continuar más allá del tramo exterior, por
      // ejemplo al cambiar de planta encima de un patio retranqueado.
      const [start, end] = on;
      const clip = (t) => ({ t, y: start.y + (end.y - start.y) * ((t - start.t) / (end.t - start.t)) });
      const from = Math.max(start.t, 0),
        to = Math.min(end.t, l);
      if (to - from > 0.0005) edges.push([clip(from), clip(to)]);
    }
  }
  edges.sort(([p], [q]) => p.t - q.t);
  const steps = [];
  for (const [start, end] of edges) {
    const last = steps.at(-1);
    if (last && Math.abs(last.t - start.t) < 0.002) {
      start.t = last.t;
      if (Math.abs(last.y - start.y) > 0.002) steps.push(start);
    } else steps.push(start);
    steps.push(end);
  }
  return steps;
}

// Esquina acristalada del restaurante de Ampriu. Las dos caras contiguas
// comparten las cotas de los forjados y terminan en la cubierta diagonal.
function ampriuWindows(m, pt, extent, ceiling, detail, entrance) {
  const aluminum = 0x47474a,
    frame = 0x393a37;
  const panel = (start, end, bottom, limit, depth, color, finish) => {
    const a = Math.min(limit, ceiling(start) - 0.19),
      b = Math.min(limit, ceiling(end) - 0.19);
    if (Math.min(a, b) < bottom + 0.08) return;
    m.face(
      pt(start, bottom, depth),
      pt(end, bottom, depth),
      pt(end, b, depth),
      pt(start, a, depth),
      color,
      1,
      0,
      finish
    );
  };
  const courses = [
    [-2.81, -1.05],
    [0.91, 2.77],
    [4.631, 9.79],
  ];
  const bays = entrance
    ? [
        [-0.084, 5.36],
        [6.79, 11.74],
        [13.27, 16.56],
      ]
    : [[-0.084, 3.586]];
  for (const [x0, x1] of bays) {
    if (x1 > extent) break;
    panel(x0, x1, -3.82, 10.05, 0.084, aluminum, SURFACE.enamel);
    const count = detail ? (entrance ? 5 : 3) : 2;
    const width = (x1 - x0 - 0.38) / count;
    for (const [bottom, limit] of courses) {
      // La esquina de acceso llega hasta la nieve. Los dos montantes
      // verticales delimitan las puertas correderas del vestíbulo.
      const door = entrance && x0 < 0 && bottom < 0;
      for (let q = 0; q < count; q++) {
        const start = x0 + 0.19 + q * width,
          end = start + width - 0.047;
        panel(start, end, door && q * 2 < count - 1 ? -3.904 : bottom, limit, 0.112, glaze, SURFACE.glass);
      }
      if (detail) {
        for (let q = 0; q <= count; q++) {
          const x = x0 + 0.16 + q * width;
          panel(
            x - 0.035,
            x + 0.035,
            door && q * 2 <= count - 1 ? -3.904 : bottom - 0.052,
            limit,
            0.137,
            frame,
            SURFACE.metal
          );
        }
        panel(
          x0 + 0.16,
          x1 - 0.16,
          bottom + (limit > 6 ? 1.49 : 1.101),
          bottom + (limit > 6 ? 1.551 : 1.158),
          0.141,
          frame,
          SURFACE.metal
        );
        panel(
          door ? x0 + 0.16 + 2 * width : x0 + 0.12,
          x1 - 0.11,
          bottom - 0.053,
          bottom,
          0.143,
          0x787777,
          SURFACE.metal
        );
      }
    }
  }
  if (!detail) return;
  if (entrance)
    for (const x of [5.43, 6.704, 11.815, 13.191])
      if (x < extent) {
        panel(x - 0.044, x + 0.044, -3.82, 9.94, 0.085, limestone, SURFACE.stone);
      }
  // Dos sofitos continuos, unidos a inglete en la esquina. La chapa
  // superior sigue la pendiente y apoya en los canecillos de madera.
  const e = 0.524,
    edge = (t, h, depth) => pt(t === 0 ? -depth : t, ceiling(t) + h, depth);
  const a = edge(0, -0.157, e),
    b = edge(extent, -0.157, e),
    c = edge(extent, 0.097, e),
    d = edge(0, 0.097, e);
  m.face(a, b, c, d, slate, 0.91, 0, SURFACE.metal);
  m.face(d, c, edge(extent, 0.097, 0), edge(0, 0.097, 0), slate, 1, 0.96, SURFACE.slate);
  m.face(a, b, edge(extent, -0.157, 0), edge(0, -0.157, 0), 0xb48c61, 0.91, 0, SURFACE.wood);
  m.face(b, c, edge(extent, 0.097, 0), edge(extent, -0.157, 0), slate, 0.76);
  for (let t = 0.37; t < extent - 0.16; t += 0.89) {
    const y = ceiling(t);
    m.bar(pt(t, y - 0.334, 0.056), pt(t, y - 0.166, 0.508), 0.067, sill, 6);
  }
}

function ampriuSigns(w, item, x, y, z, detail) {
  const [a, b] = item.base[7],
    [u, v] = item.base[6];
  const l = Math.hypot(u - a, v - b),
    ex = (u - a) / l,
    ez = (v - b) / l;
  const add = (id, t, h, width, height) =>
    w.cards.add(
      id,
      x + a + t * ex - ez * 0.175,
      y + h,
      z + b + t * ez + ex * 0.175,
      Math.atan2(ez, ex),
      width,
      height
    );
  add('place' + CAFE, 2.598, 3.687, 3.876, 1.3);
  add('cafeteriaAmpriu', 6.064, 3.687, 1.371, 1.371);
  if (detail) add('entradaAmpriu', 1.695, -0.551, 3.135, 0.505);
}

// Los faldones se cortan contra la huella de OSM al preparar los
// datos. Aquí se cierra cada hastial y se crean ventanas, zócalos y aleros.
export function houseModel(house, level) {
  const { base: loop, floors, hut, roof, porch } = house;
  const m = new Model(),
    rand = seeded(house.id);
  const top = house.eave ?? (hut ? 2.54 : 2.96) * floors + 0.27;
  const story = (top - 0.215) / floors;
  const opening = Math.min(1, story / 2.91);
  const lodge = !!places[house.id];
  const restaurant = house.id === 574819600;
  const masonry = stoneLodges.has(house.id);
  const ampriu = house.id === 98601333 || house.id === CAFE;
  const wall = masonry ? (ampriu ? 0xb5a58e : 0xa59884) : hut ? 0x76513b : rand() > 0.42 ? wood : 0xa37952;
  const points = roof.flat();
  const n = loop.length;
  const next = (i) => loop[(i + 1) % n];
  const orient = Math.sign(loop.reduce((a, [x, z], i) => a + x * next(i)[1] - z * next(i)[0], 0));
  const sides = loop.map((p, i) => length(p, next(i)));
  const wide = Math.max(...sides);
  const exact = level === 0;
  const overhang = exact ? 0.34 : 0.24;
  const scale = 1 + overhang / (Math.max(...loop.map((a) => Math.hypot(...a))) || 1);
  for (let i = 0; i < n; i++) {
    const [x, z] = loop[i],
      [u, v] = next(i),
      l = sides[i];
    if (l < 0.001) continue;
    const ex = (u - x) / l,
      ez = (v - z) / l;
    const nx = orient * ez,
      nz = -orient * ex;
    const light = 0.982;
    const pt = (s, y, o = 0) => [x + ex * s + nx * o, y, z + ez * s + nz * o];
    const band = (
      s,
      t,
      y,
      h,
      depth,
      c,
      shade = 1,
      finish = c === wall
        ? masonry
          ? SURFACE.stone
          : SURFACE.wood
        : c === sill
          ? SURFACE.wood
          : c === limestone
            ? SURFACE.stone
            : undefined
    ) =>
      m.face(
        pt(s, y, depth),
        pt(t, y, depth),
        pt(t, y + h, depth),
        pt(s, y + h, depth),
        c,
        light * shade,
        0,
        finish
      );
    const detail = exact && l > 1;
    if (porch) {
      const n = Math.ceil(l / 4.2);
      for (let j = 0; j < n; j++) {
        const s = (j * l) / n;
        m.bar(pt(s, -3), pt(s, top), 0.122, sill, 6);
        if (exact)
          for (const d of [-1, 1]) m.bar(pt(s, top - 0.73), pt(s + d * 0.73, top - 0.08), 0.079, wood, 5);
      }
      band(0, l, top - 0.29, 0.31, 0, sill);
    } else if (!house.steps) {
      const height = lodge && floors > 1 ? story + 0.029 : 0.53;
      band(0, l, -7, 7 + height, 0, limestone, 0.977);
      band(0, l, height, top - height, 0, wall);
      if (detail && lodge) band(0, l, height - 0.114, 0.124, 0.042, limestone, 1.08);
    }
    // En una arista que cruza la cumbrera se crean dos piezas triangulares.
    const breaks = house.steps ? roofEdge(roof, [x, z], [u, v], top) : [];
    if (!house.steps)
      for (const [a, y, b] of points) {
        const t = (a - x) * ex + (b - z) * ez;
        if (t < -0.021 || t > l + 0.021 || Math.abs(nx * (a - x) + nz * (b - z)) > 0.02) continue;
        if (!breaks.some((e) => Math.abs(e.t - t) < 0.031))
          breaks.push({ t: Math.max(0, Math.min(l, t)), y: y + top });
      }
    breaks.sort((a, b) => a.t - b.t);
    for (let j = 1; j < breaks.length; j++) {
      const a = breaks[j - 1],
        b = breaks[j];
      const A = pt(a.t, a.y),
        B = pt(b.t, b.y);
      const outer = ([x, y, z], h) => [x * scale, y + h, z * scale];
      if (b.t - a.t < 0.001) {
        if (Math.abs(b.y - a.y) > 0.005)
          m.face(A, B, outer(B, 0.104), outer(A, 0.104), wall, 0.83, 0, SURFACE.stone);
        continue;
      }
      const bottom = house.steps ? -7 : top;
      m.face(
        pt(a.t, bottom),
        pt(b.t, bottom),
        B,
        A,
        wall,
        light * 0.93,
        0,
        masonry ? SURFACE.stone : SURFACE.wood
      );
      m.face(outer(A, -0.134), outer(B, -0.134), outer(B, 0.104), outer(A, 0.104), slate, light * 0.76);
      m.face(A, B, outer(B, -0.134), outer(A, -0.134), sill, light * 0.62);
      if (house.steps && detail && Math.min(a.y, b.y) > 0.618) {
        band(a.t, b.t, 0.442, 0.15, 0.035, limestone);
        if (Math.min(a.y, b.y) > top + 0.21) band(a.t, b.t, top - 0.074, 0.154, 0.064, sill);
      }
    }
    if (level === 2 || l < 1.6 || porch) continue;
    // Recortar los dinteles al perfil observado del tejado. Cada panel
    // comparte las esquinas con el anterior para que no queden rendijas.
    const ceiling = (t) => {
      const j = breaks.findIndex((v) => v.t >= t);
      if (j < 0) return breaks.at(-1).y;
      if (!j) return breaks[0].y;
      const a = breaks[j - 1],
        b = breaks[j];
      return a.y + ((b.y - a.y) * (t - a.t)) / (b.t - a.t);
    };
    if (house.id === CAFE && (i === 6 || i === 7)) {
      if (i === 6)
        ampriuWindows(
          m,
          (s, y, offset) => pt(l - s, y, offset),
          l,
          (t) => ceiling(l - t),
          detail,
          true
        );
      else ampriuWindows(m, pt, l, ceiling, detail, false);
      continue;
    }
    if (masonry && l > 4 && breaks.length > 1) {
      const pane = (s, t, y, cap, depth = 0.064) => {
        const end = (p) => Math.min(cap, ceiling(p) - 0.38);
        const a = end(s),
          b = end(t);
        if (Math.min(a, b) < y + 0.195 || breaks.some((k) => k.t > s && k.t < t && k.y < y + 0.5)) return;
        const panel = (d, offset, c, finish) =>
          m.face(
            pt(s - offset, y - offset, d),
            pt(t + offset, y - offset, d),
            pt(t + offset, b + offset, d),
            pt(s - offset, a + offset, d),
            c,
            0.98,
            0,
            finish
          );
        panel(depth - 0.024, 0.063, sill, SURFACE.wood);
        panel(depth, 0, glaze, SURFACE.glass);
        if (!detail) return;
        band(s - 0.044, s + 0.029, y - 0.07, a - y + 0.105, depth + 0.025, sill);
        band(t - 0.029, t + 0.044, y - 0.07, b - y + 0.105, depth + 0.025, sill);
        m.bar(pt(s, a, depth + 0.02), pt(t, b, depth + 0.02), 0.043, sill, 5);
        if (Math.min(a, b) - y > 1.46) band(s, t, y + 1.009, 0.061, depth + 0.028, sill);
      };
      const central = house.id === MILL && i === 9;
      if (central) {
        // Huecos de la cafetería sobre el portal de El Molino. La franja
        // crema queda a ras de las dos placas de texto.
        for (const side of [-1, 1]) {
          const c = millCenter + side * 2.83;
          band(c - 2.56, c + 2.56, 5.039, 0.898, 0.061, 0xf2d5a5);
          for (const d of [-1, 1]) {
            const u = c + d * 1.265;
            pane(u - 1.231, u + 1.231, 3.124, 4.987);
            pane(u - 1.231, u + 1.231, 5.985, 7.526);
          }
          if (detail) band(c - 2.62, c + 2.62, 3.006, 0.115, 0.149, limestone);
        }
      } else if (house.id !== PIZZERIA) {
        const spacing = ampriu ? 1.38 : 1.75,
          bays = Math.floor((l - 0.77) / spacing);
        for (let b = 0; b < bays; b++) {
          if ((b + 1) % 5 === 0) continue;
          const c = l * 0.5 + spacing * (b + 0.5 - bays * 0.5);
          const base = top + 0.37;
          pane(c - spacing * 0.465, c + spacing * 0.465, base, base + (ampriu ? 1.63 : 2.33));
          if (ampriu) pane(c - spacing * 0.465, c + spacing * 0.465, base + 2.221, base + 4.907);
        }
      }
      if (detail)
        for (let t = 0.57; t < l - 0.32; t += 0.88) {
          const h = ceiling(t) - 0.188;
          const depth = Math.min(0.38, (x * nx + z * nz) * (scale - 1));
          if (depth > 0.065) m.bar(pt(t, h - 0.086), pt(t, h + 0.026, depth), 0.066, sill, 5);
        }
    }
    if (!house.steps) band(0, l, 0.54, 0.12, 0.028, sill);
    if (detail) {
      if (!masonry)
        for (let k = lodge && floors > 1 ? 9 : 0; k < (story * floors) / 0.26 - 3; k++)
          band(0, l, 0.66 + k * 0.26, 0.013, 0.011, sill, 0.86);
      if (!masonry)
        for (const s of [0.079, l - 0.079]) band(s - 0.078, s + 0.078, 0.531, top - 0.535, 0.083, sill);
    }
    const count = Math.floor(l / (hut ? 4.7 : 2.92));
    if (!count) continue;
    const bay = l / count;
    for (let f = 0; f < floors; f++) {
      const fy = f * story;
      if (!house.steps) band(0, l, fy + story - 0.02, 0.21, 0.068, sill, 0.91);
      if (detail && !house.steps) band(0, l, fy + story - 0.12, 0.06, 0.113, limestone, 0.97);
      for (let j = 0; j < count; j++) {
        const x = (j + 0.5) * bay;
        const door = f === 0 && (l === wide || (l > 10 && rand() < 0.4)) && j === Math.floor(count / 2);
        const y = fy + opening * (door ? -0.21 : restaurant ? 0.58 : 0.92),
          h = opening * (door ? 2.62 : restaurant ? 2.023 : 1.55);
        const r = door ? 0.817 : Math.min(bay * (restaurant ? 0.447 : 0.34), hut ? 0.55 : 1.344);
        const s = x - r,
          t = x + r;
        if (
          house.steps &&
          (Math.min(ceiling(s), ceiling(t)) < y + h + 0.324 ||
            breaks.some((a) => a.t > s && a.t < t && a.y < y + h + 0.324))
        )
          continue;
        const tint = rand();
        const window = tint < 0.095 ? 0xc99c67 : tint < 0.6 ? glaze : 0x385d70;
        band(s - 0.101, t + 0.101, y - 0.102, h + 0.21, 0.057, sill);
        const glass = tint < 0.095 ? SURFACE.litGlass : SURFACE.glass;
        band(s, t, y, h, 0.075, door ? carbon : window, 1, door ? SURFACE.matte : glass);
        if (!detail) continue;
        if (door) band(s + 0.1, t - 0.1, y + h * 0.49, h * 0.477, 0.083, glaze, 1, SURFACE.glass);
        band(x - 0.032, x + 0.032, y, h, 0.097, 0x211c1c);
        band(s - 0.04, t + 0.04, y + h * 0.713, 0.056, 0.097, sill);
        band(s - 0.14, t + 0.14, y - 0.066, 0.071, 0.134, limestone);
        if (door) {
          m.bar(pt(x - 0.13, 1, 0.131), pt(x - 0.13, 1.45, 0.131), 0.024, steel, 4);
          m.face(
            pt(s - 0.4, y + h + 0.32),
            pt(t + 0.4, y + h + 0.32),
            pt(t + 0.4, y + h + 0.21, 1.13),
            pt(s - 0.4, y + h + 0.21, 1.13),
            slate,
            1.07,
            0.91
          );
          for (const q of [s - 0.31, t + 0.31])
            m.bar(pt(q, -0.57, 0.96), pt(q, fy + opening * 2.64, 0.96), 0.06, sill);
        } else {
          m.face(
            pt(s - 0.16, y, 0.09),
            pt(t + 0.16, y, 0.09),
            pt(t + 0.16, y, 0.26),
            pt(s - 0.16, y, 0.26),
            slate,
            1.2,
            0.96
          );
        }
      }
    }
  }
  for (const [left, right] of house.steps || []) {
    const p = ([x, z, lo, hi], upper) => [x * scale, top + (upper ? hi : lo) + 0.103, z * scale];
    m.face(p(left, false), p(right, false), p(right, true), p(left, true), wall, 0.97, 0, SURFACE.stone);
  }
  for (const tri of roof) {
    const [a, b, c] = tri.map(([x, y, z]) => [x * scale, top + y + 0.103, z * scale]);
    m.face(a, b, c, null, slate, 1, 0.969, SURFACE.slate);
  }
  if (exact && !hut && !house.steps) {
    const [x, y, z] = points.reduce((p, k) => (p[1] > k[1] ? p : k));
    m.box(0.74 * x, top + y + 0.16, 0.74 * z, 0.694, 2.1, 0.835, limestone, 1, 0, SURFACE.stone);
    m.box(0.74 * x, top + y + 1.23, 0.74 * z, 0.823, 0.157, 0.96, slate, 1, 0.91);
    m.bar([x * 0.74, top + y + 1.26, z * 0.74], [x * 0.74, top + y + 1.55, z * 0.74], 0.202, carbon);
    m.box(0.74 * x, top + y + 1.57, 0.74 * z, 0.535, 0.074, 0.535, ice);
  }
  return m;
}

function facade(item) {
  const loop = item.base,
    next = (i) => loop[(i + 1) % loop.length];
  const orient = Math.sign(loop.reduce((a, [x, z], i) => a + x * next(i)[1] - z * next(i)[0], 0));
  let best = { length: 0 };
  for (let i = 0; i < loop.length; i++) {
    const [x, z] = loop[i],
      [u, v] = next(i),
      len = length(loop[i], next(i));
    if (len <= best.length) continue;
    const nx = (orient * (v - z)) / len,
      nz = (orient * (x - u)) / len;
    best = {
      length: len,
      x: item.center[0] + (x + u) * 0.5,
      z: item.center[1] + (z + v) * 0.5,
      yaw: Math.atan2(-nx, nz),
      nx,
      nz,
    };
  }
  return best;
}

function terraceModel() {
  const m = new Model();
  m.box(0, -1.62, 0, 26.8, 3.124, 7.95, sill);
  for (let j = 0; j < 33; j++)
    m.box(0, -0.061, j * 0.24 - 3.84, 26.92, 0.123, 0.229, wood, 0.96 + (j % 5) * 0.021, 0.096);
  for (const side of [-1, 1]) {
    for (const z of [-3.65, -1.3, 1.3, 3.81]) m.box(side * 13.25, 0.446, z, 0.163, 1.101, 0.145, sill);
    for (const h of [0.46, 0.971]) m.box(side * 13.25, h, 0, 0.108, 0.122, 7.77, wood, 1, 0.49);
    for (let j = 0; j < 6; j++) {
      const x = side * (2.08 + j * 2.235);
      m.box(x, -0.815, 3.973, 0.192, 3.607, 0.194, sill);
      m.box(x, 1.023, 3.973, 0.219, 0.069, 0.217, ice);
    }
    for (const h of [0.46, 0.971]) m.box(side * 7.66, h, 3.973, 11.331, 0.113, 0.108, wood, 1, 0.63);
  }
  for (let i = 0; i < 6; i++)
    m.box(0, -0.116 - i * 0.172, 4.089 + 0.329 * i, 4.062, 0.204, 0.331, wood, 1, 0.143);
  return m;
}

function parasol() {
  const m = new Model();
  m.bar([0, 0, 0], [0, 2.973, 0], 0.047, steel, 8);
  m.bar([0, 0, 0], [0, 0.124, 0], 0.324, slate, 8);
  const point = (i, r, h) => [Math.cos((i * Math.PI) / 5) * r, h, Math.sin((i * Math.PI) / 5) * r];
  for (let i = 0; i < 10; i++) {
    const a = point(i, 1.784, 2.42),
      b = point(i + 1, 1.784, 2.42);
    m.face(a, b, [0, 3.12, 0], null, 0xd13623, 0.86 - 0.24 * a[0] - 0.066 * a[2]);
    m.face(a, b, point(i + 1, 1.784, 2.237), point(i, 1.784, 2.237), 0xb73122, 0.74);
    m.bar([0, 2.063, 0], point(i, 1.052, 2.652), 0.017, steel, 4);
  }
  m.bar([0, 3.1, 0], [0, 3.226, 0], 0.057, ice);
  return m;
}

function frame() {
  const m = new Model();
  m.box(0, 0, 0, 7.785, 1.402, 0.114, sill);
  m.box(0, 0.728, 0, 7.897, 0.112, 0.313, slate, 1, 0.95);
  for (const x of [-2.75, 2.75]) {
    m.box(x, -0.949, -0.056, 0.118, 1.184, 0.162, sill);
    m.bar([x, -1.34, -0.88], [x, -0.537, 0], 0.065, sill);
  }
  return m;
}

export function terracePlan(w, item) {
  const { x, z, nx, nz, yaw } = item.front;
  const place = (u, v) => [x + u * nz + v * nx, z - u * nx + v * nz];
  const [u, v] = place(0, 8.35);
  if (item.version !== w.revision) {
    item.version = w.revision;
    let top = w.dem.get(u, v);
    for (const side of [-12, 0, 12])
      for (const offset of [4.42, 12.21]) {
        top = Math.max(top, w.dem.get(...place(side, offset)));
      }
    item.top = top + 0.14;
  }
  return { u, v, y: item.top, place, yaw };
}
// Quien charla de pie sobre la nieve, delante de la terraza.
export const terraceGuests = ({ place, yaw }) =>
  [-1, 1].flatMap((side) =>
    [
      [4.29, 1, 0],
      [6.032, 0.94, 0.87],
      [10.45, 0.76, 0.17],
    ].map(([t, h, turn]) => {
      const [x, z] = place((t + 0.43 * side) * side, 15.423 + h * 0.46);
      return { x, z, h, yaw: yaw + side * turn, id: Math.floor(t + 2 * side) % 8 };
    })
  );
function terrace(w, item, d) {
  const plan = terracePlan(w, item);
  const { u, v, y, place, yaw } = plan;
  const g = w.batches;
  g.use('terraza', terraceModel, 1).add(u, y, v, yaw, 1, 1, 1, 0, 1, d);
  if (d > (w.cpu ? 142 : 239)) return;
  for (const k of [-10.65, -7.03, -3.43, 3.43, 7.03, 10.65]) {
    for (const off of [6.41, 10.18]) {
      const [a, b] = place(k, off);
      amenity(w, 'mesa', a, b, yaw, d, 0, 1, y);
    }
    if (Math.abs(k) === 7.03) {
      const [a, b] = place(k, 8.284);
      g.use('sombrilla', parasol, 4).add(a, y, b, yaw, 1, 1, 1, 0, 1, d);
    }
  }
  if (d < (w.cpu ? 86 : 150)) {
    for (const [u, v, side, id] of [
      [-7.44, 6.41, 1, 1],
      [-6.814, 6.41, -1, 6],
      [-10.86, 10.18, -1, 2],
      [-10.27, 10.18, -1, 3],
      [3.46, 10.18, 1, 5],
      [3.17, 10.18, -1, 0],
      [7.35, 6.41, -1, 4],
      [6.83, 6.41, 1, 1],
    ]) {
      const [a, b] = place(u, v + 0.707 * side);
      amenity(w, 'sentado', a, b, yaw + (side === 1 ? 0 : Math.PI), d, id, 0.99, y);
    }
  }
  for (const side of [-1, 1]) {
    for (const t of [5.1, 9.24]) {
      const [a, b] = place(t * side, 13.7);
      amenity(w, 'tabla', a, b, yaw, d, Math.floor(10 + t * side));
    }
  }
  for (const p of terraceGuests(plan)) amenity(w, 'persona', p.x, p.z, p.yaw, d, p.id, p.h);
  w.stats.terraces++;
}

export class Lodges {
  constructor(houses) {
    this.items = houses.map((h) => ({
      ...h,
      r: Math.max(...h.base.map((v) => Math.hypot(...v))) + 10,
      front: places[h.id] ? facade(h) : null,
    }));
  }
  place(w) {
    const far = w.cpu && w.near ? 595 : 2450;
    let count = 0;
    w.stats.terraces = 0;
    for (const item of this.items) {
      const [x, z] = item.center;
      const d = w.distanceAtGround(x, z, 4, item.r, far);
      if (d < 0 || (d > 456 && w.hidden(x, w.dem.base(x, z) + 15, z))) continue;
      const y = item.ground ?? w.dem.get(x, z);
      const lod = d < (w.cpu ? 85 : 249) ? 0 : d < (w.cpu ? 234 : 670) ? 1 : 2;
      w.batches
        .use('casa' + item.id + '-' + lod, () => houseModel(item, lod), 1, lod !== 2)
        .add(x, y, z, 0, 1, 1, 1, 0, 1, d);
      if (item.front && d < (w.cpu ? 196 : 410)) {
        const f = item.front,
          width = Math.min(f.length * 0.873, item.floors === 1 ? 4.48 : 8.36);
        if (item.id === MILL && lod < 2) {
          const [sx, sz] = item.base[9],
            [tx, tz] = item.base[0];
          const n = Math.hypot(tx - sx, tz - sz),
            dx = (tx - sx) / n,
            dz = (tz - sz) / n;
          for (const side of [-1, 1]) {
            const t = millCenter + 2.83 * side;
            w.cards.add(
              side > 0 ? 'cafeteria' : 'elMolino',
              x + sx + dx * t + dz * 0.084,
              y + 5.488,
              z + sz + dz * t - dx * 0.084,
              Math.atan2(-dz, -dx),
              5.08,
              0.891
            );
          }
        }
        if (item.id === CAFE) ampriuSigns(w, item, x, y, z, lod === 0);
        else if (item.id !== 574819600)
          w.cards.add(
            'place' + item.id,
            f.x + f.nx * 0.195,
            y + Math.min(item.eave ? item.eave - 0.206 : Infinity, item.floors === 1 ? 2.996 : 4.752),
            f.z + f.nz * 0.195,
            f.yaw,
            width,
            width * 0.161
          );
        if (item.id === 574819600) terrace(w, item, d);
      }
      if (item.id === 1526529666 && lod < 2) {
        const a = x - 0.37,
          b = z + 1.79,
          t = y + 3.941;
        w.batches.use('sobreportal', frame, 1).add(a, t, b, 0.174, 1, 1, 1, 0, 1, d);
        w.cards.add('place574819600', a - 0.022, t, b + 0.115, 0.174, 7.58, 1.22);
      }
      count++;
    }
    w.stats.houses = count;
  }
}
