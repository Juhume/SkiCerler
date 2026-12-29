import { Course } from './pista.js';
import { CIRCUITS } from './circuitos.js';
import { edgeAt } from './lindes.js';
import { colors, junctions, turns } from './rotulos.js';
import { Model, seeded, carbon, steel, wood, stripe, iron, ember, ice } from './mallas.js';

const darkWood = 0x663b22,
  warn = 0xf6bd28;

function direction(pair, near) {
  const m = new Model();
  const w = 4.36;
  for (const s of [-1, 1]) {
    const x = s * 1.52;
    m.box(x, 1.486, -0.092, 0.186, 4.59, 0.189, darkWood);
    m.bar([x, -0.55, -0.092], [x, 1.42, -0.092], 0.204, ember, near ? 10 : 5, 0.193);
    if (near) {
      for (const y of [0.23, 1.13]) m.bar([x, y, -0.092], [x, y + 0.033, -0.092], 0.207, 0xa33819, 10);
      m.bar([x, 1.377, -0.092], [x, 1.437, -0.092], 0.209, stripe, 10);
      m.box(x, 3.8, -0.092, 0.224, 0.069, 0.203, ice, 1, 0.95);
    }
  }
  for (const h of pair ? [3.16, 2.14] : [2.62]) {
    m.box(0, h, 0, w, 0.936, 0.159, wood);
    m.box(0, h - 0.426, 0.081, w, 0.071, 0.043, darkWood);
    m.box(0, h + 0.474, 0, w + 0.07, 0.096, 0.224, darkWood, 1, 0.96);
    if (near) {
      for (const s of [-1, 1]) {
        m.box(s * 2.087, h, 0.092, 0.146, 0.845, 0.035, darkWood);
        for (const k of [-0.24, 0.24])
          m.bar([s * 2.083, h + k, 0.076], [s * 2.083, h + k, 0.124], 0.029, steel, 8);
      }
      m.box(0, h + 0.537, -0.016, w - 0.11, 0.068, 0.196, ice);
    }
  }
  return m;
}
function stake(color, near) {
  const m = new Model();
  m.bar([0, -0.41, 0], [0, 2.322, 0], 0.053, carbon, near ? 8 : 4);
  m.bar([0, 1.3, 0], [0, 1.84, 0], 0.056, color, 6);
  m.bar([0, 1.568, 0], [0, 1.673, 0], 0.061, ice, 5);
  m.bar([0, 2.177, -0.05], [0, 2.177, 0.066], 0.387, color, near ? 24 : 11);
  return m;
}
function perimeter() {
  const m = new Model();
  m.bar([0, -0.264, 0], [0, 1.63, 0], 0.041, ember, 5);
  m.bar([0, 1.545, 0], [0, 1.635, 0], 0.048, ice, 5);
  return m;
}
function cord() {
  const m = new Model();
  for (const h of [0.16, 1.36]) m.box(0, h, -0.5, 0.024, 0.041, 1.003, ember);
  return m;
}
// Versión de distancia de la lanza de Blender. La longitud y la
// inclinación se mantienen al pasar de un nivel de detalle al otro.
export function lance() {
  const m = new Model();
  m.box(0, 0.485, 0, 0.567, 1.8, 0.61, ember);
  m.bar([0, 1.36, 0], [0, 1.93, 0], 0.112, iron, 6);
  m.bar([0, 1.81, 0.034], [0, 7.29, -1.8], 0.081, steel, 6, 0.059);
  m.bar([0, 7.201, -1.77], [0, 7.596, -1.9], 0.089, iron, 5);
  m.box(0, 1.62, 0.35, 0.3, 0.36, 0.19, ice);
  return m;
}
function edgePole(color, right) {
  const m = new Model();
  m.bar([0, -0.478, 0], [0, 2.104, 0], 0.03, color, 5, 0.021);
  if (right) m.bar([0, 1.667, 0], [0, 2.105, 0], 0.025, stripe, 5);
  m.bar([0, 1.49, 0], [0, 1.641, 0], 0.026, ice, 5);
  m.bar([0, 2.073, 0], [0, 2.117, 0], 0.026, carbon, 5);
  return m;
}

// Cañón de ventilador. La tobera se orienta hacia el eje de pista, con su
// abanico de inyectores, la rejilla, el cuadro eléctrico y la manguera.
export function fan(near) {
  const m = new Model();
  m.bar([0, -0.403, 0], [0, 0.228, 0], 0.684, iron, 8);
  m.bar([0, 0.151, 0], [0, 1.33, 0], 0.358, ember, 9, 0.306);
  m.bar([0, 1.31, 0], [0, 1.785, 0], 0.251, steel, 9);
  m.box(0, 1.716, 0, 1.51, 0.206, 0.36, iron);
  for (const side of [-1, 1]) {
    m.bar([side * 0.69, 1.73, 0], [side * 0.69, 2.499, 0], 0.074, iron);
    m.bar([side * 0.541, 2.49, 0], [side * 0.834, 2.49, 0], 0.131, steel);
  }
  const axis = (t, x = 0, r = 0) => [x, 2.49 + 0.41 * t + 0.912 * r, -0.912 * t + 0.41 * r];
  const segment = (a, b, r1, r2, c) => m.bar(axis(a), axis(b), r1, c, near ? 24 : 9, r2);
  segment(-0.816, -0.4, 0.513, 0.646, iron);
  segment(-0.4, 0.553, 0.641, 0.529, warn);
  segment(0.48, 0.699, 0.551, 0.535, steel);
  segment(0.693, 0.727, 0.483, 0.486, carbon);
  segment(0.72, 0.728, 0.32, 0.322, 0x263646);
  segment(-0.826, -0.815, 0.428, 0.431, carbon);
  if (near) {
    segment(-0.854, -0.821, 0.143, 0.143, steel);
    for (let i = 0; i < 16; i++) {
      const a = (i / 8) * Math.PI;
      const cs = Math.cos(a),
        sn = Math.sin(a);
      m.bar(axis(0.713, 0.511 * cs, 0.511 * sn), axis(0.813, 0.507 * cs, 0.507 * sn), 0.028, iron, 5);
      m.bar(axis(-0.838, 0.12 * cs, 0.12 * sn), axis(-0.838, 0.442 * cs, 0.442 * sn), 0.011, steel, 4);
    }
    m.box(-0.45, 1.179, 0.241, 0.53, 0.648, 0.416, ice);
    m.box(-0.45, 1.241, 0.459, 0.386, 0.261, 0.049, carbon);
    m.box(-0.5, 1.273, 0.497, 0.138, 0.071, 0.038, 0x26a6e2);
    m.bar([-0.338, 1.082, 0.418], [-0.338, 1.082, 0.528], 0.047, ember);
    const pts = [
      [0.401, -0.1, 0.4],
      [0.482, 0.327, 0.573],
      [0.59, 0.975, 0.505],
      [0.52, 1.61, 0.3],
      [0.316, 1.96, 0.28],
    ];
    for (let j = 1; j < pts.length; j++) m.bar(pts[j - 1], pts[j], 0.047, carbon, 6);
  }
  return m;
}

// Distancias en planta. Las posiciones son escenográficas y están separadas
// de la trazada, de los palos de carrera y de los accesos del telesilla.
const setup = {
  ampriu: {
    boards: [
      [13.8, 10.5],
      [136, -14.5],
    ],
    net: [
      [34, 99, 1],
      [176, 224, 1],
    ],
    guns: [
      [67, -14],
      [152, 17],
    ],
  },
  labert: {
    boards: [
      [22, 9.3],
      [566, 15.8],
      [1110, -15.9],
      [1482, 15.9],
    ],
    net: [
      [78, 167, -1],
      [413, 518, 1],
      [870, 976, -1],
      [1330, 1438, 1],
      [1640, 1714, 1],
    ],
    guns: [
      [111, 19],
      [358, -18],
      [632, 19],
      [826, 17],
      [1001, 18.5],
      [1247, -18],
      [1583, 18],
    ],
  },
  cogulla: {
    boards: [
      [21, -9],
      [337, 15.6],
      [690, 16.3],
      [1151, -16.3],
    ],
    net: [
      [48, 127, -1],
      [219, 342, 1],
      [509, 609, -1],
      [800, 922, 1],
      [1088, 1170, -1],
      [1199, 1277, 1],
    ],
    guns: [
      [52, 17],
      [182, -18],
      [380, 17],
      [602, -18],
      [733, 18],
      [919, 18],
      [1132, -18],
      [1235, 19],
    ],
  },
  marmotas: {
    boards: [
      [20, -9.6],
      [455, 16],
      [782, -15.4],
      [1165, 16],
    ],
    net: [
      [42, 128, 1],
      [241, 349, -1],
      [479, 594, 1],
      [760, 909, -1],
      [1126, 1202, 1],
    ],
    guns: [
      [94, -16],
      [327, 18],
      [558, -18],
      [782, 17],
      [1023, -17],
    ],
  },
};
const sq = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const toward = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
const position = (c, d, off) => ({ ...c.at(d, off), off });

// Un mismo poste puede cerrar un tramo de red y abrir el siguiente. Se
// consulta su apoyo incluso si es el extremo que queda fuera de cámara.
function drop(w, p) {
  if (w.revision === undefined || p.groundRevision !== w.revision) {
    p.groundY = w.dem.get(p.x, p.z);
    p.groundRevision = w.revision;
  }
  return p.groundY;
}

function section(points) {
  const x = points.map((p) => p.x),
    z = points.map((p) => p.z);
  return { points, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) };
}
// Si la caja en planta queda fuera del alcance, también lo están todos
// sus postes. Dentro se conserva el orden y la prueba 3D de cada uno.
function beyond(s, p, range) {
  return p && (s.x0 - p.x > range || p.x - s.x1 > range || s.z0 - p.z > range || p.z - s.z1 > range);
}

export class TrailSigns {
  constructor(data) {
    const approx = { height: () => 0 };
    this.routes = CIRCUITS.map((def) => new Course(data.paths, approx, def));
    this.boards = [];
    this.badges = [];
    this.nets = [];
    this.guns = [];
    this.poles = [];
    this.poleSections = [];
    for (const c of this.routes) {
      const code = c.def.slug;
      const { boards, net, guns } = setup[code];
      for (const [d, off] of boards) {
        const p = position(c, d, off);
        const key = d === boards[0][0] && turns[code] ? code + '-turn' : code;
        this.boards.push({ ...p, yaw: toward(c.at(Math.max(0, d - 35)), p), key, pair: true });
      }
      for (const [a, b, s] of net) {
        const n = Math.ceil((b - a) / 4.3);
        const parts = Array.from({ length: n + 1 }, (_, i) =>
          position(c, a + ((b - a) * i) / n, s * (code === 'ampriu' ? 16.9 : 19.1))
        );
        for (let i = 0; i < n; i++) {
          const a = parts[i],
            b = parts[i + 1];
          a.span = Math.hypot(b.x - a.x, b.z - a.z);
          a.spanYaw = toward(a, b);
        }
        this.nets.push(parts);
      }
      for (const [d, off] of guns) {
        const p = position(c, d, off);
        p.yaw += off > 0 ? -1.17 : 1.17;
        // La posición de los equipos de innivación es orientativa.
        // Predominan las lanzas, en particular en la ladera de Cogulla.
        p.lance = !(
          (code === 'ampriu' && d === 67) ||
          (code === 'labert' && [111, 826, 1001, 1583].includes(d))
        );
        this.guns.push(p);
      }
      const marks = Math.min(12, Math.ceil(c.length / 129));
      for (let i = 0; i < marks; i++) {
        const d = ((i + 0.661) * c.length) / marks;
        const sign = i % 2 === 0 ? 1 : -1;
        const p = position(c, d, sign * (code === 'ampriu' ? 14.8 : edgeAt(c.def.id, d, sign) + 0.49));
        p.yaw += sign * 0.348;
        const gap = Math.min(...[...this.guns, ...this.boards].map((a) => sq(a, p)));
        if (gap > 13)
          this.badges.push({ ...p, key: code + (marks - i), color: parseInt(colors[code].slice(1), 16) });
      }
    }
    // Ramales externos al circuito, legibles también a pie en Explorar.
    for (const name of junctions) {
      const p = data.paths.find((p) => p.name === name && !p.lift && p.level);
      if (!p) continue;
      const [x, z] = p.line[0];
      const q = p.line.find(([u, v]) => Math.hypot(u - x, v - z) > 23);
      if (!q) continue;
      const yaw = Math.atan2(q[0] - x, z - q[1]);
      const b = {
        x: x + 23 * Math.sin(yaw) - 9 * Math.cos(yaw),
        z: z - 23 * Math.cos(yaw) - 9 * Math.sin(yaw),
        yaw: yaw - 0.32,
        key: 'run' + name,
        pair: false,
      };
      if (this.routes.some((c) => c.nodes.some((p) => sq(p, b) < 24 * 24))) continue;
      if (this.boards.some((p) => sq(p, b) < 11 * 11)) continue;
      if (data.resort.lifts.some((l) => l.nodes.some(([px, pz]) => sq({ x: px, z: pz }, b) < 10 * 10)))
        continue;
      this.boards.push(b);
    }
    this.netSections = this.nets.map(section);
    const blocked = [...this.boards, ...this.badges, ...this.guns, ...this.nets.flat()];
    const fixed = data.resort.lifts.flatMap((l) => l.nodes.map(([x, z]) => ({ x, z })));
    for (const c of this.routes) {
      const rand = seeded(c.def.id);
      const start = this.poles.length;
      // Alternar los márgenes evita crear falsas puertas. Mantener el
      // hueco en cruces, redes y remontes aunque falte alguna baliza.
      let side = rand() < 0.5 ? -1 : 1;
      for (let d = 9 + rand() * 4; d < c.length - 3; d += 10.5 + rand() * 4.5, side = -side) {
        const p = position(c, d, side * (edgeAt(c.def.id, d, side) - 0.28 + rand() * 0.94));
        if (blocked.some((a) => sq(p, a) < 22) || fixed.some((a) => sq(p, a) < 64)) continue;
        if (this.routes.some((r) => r !== c && r.nodes.some((a) => sq(p, a) < 196))) continue;
        p.scale = 0.87 + rand() * 0.19;
        if (c.ideal.some(([x, z]) => (x - p.x) ** 2 + (z - p.z) ** 2 < 6.3 ** 2)) continue;
        if (c.gates.some((g) => sq(g, p) < (g.r + 2.5) ** 2)) continue;
        p.color = parseInt(colors[c.def.slug].slice(1), 16);
        this.poles.push(p);
      }
      for (let i = start; i < this.poles.length; i += 16)
        this.poleSections.push(section(this.poles.slice(i, i + 16)));
    }
  }

  place(w) {
    const { batches: g, cards, stats, cpu } = w;
    const fine = cpu ? (w.quality === 0 ? 35 : 58) : 146,
      range = cpu ? 265 : 601,
      shortRange = range * 0.62;
    const eye = w.camera?.position;
    const dist = (p, r) => w.distanceAtGround(p.x, p.z, 1, r, range, p);
    Object.assign(stats, { signs: 0, nets: 0, guns: 0 });
    for (const p of this.boards) {
      const d = dist(p, 5);
      if (d < 0) continue;
      const { x, z, yaw, pair } = p;
      const y = drop(w, p);
      g.use('poste' + pair + (d < fine), () => direction(pair, d < fine)).add(
        x,
        y,
        z,
        yaw,
        1,
        1,
        1,
        0,
        1,
        d
      );
      if (d < range * 0.64) {
        const u = x - 0.136 * Math.sin(yaw),
          v = z + 0.136 * Math.cos(yaw);
        cards.add(p.key, u, y + (pair ? 3.16 : 2.62), v, yaw, 4.034, 0.786);
        if (pair) cards.add(p.key + '-sector', u, y + 2.142, v, yaw, 4.034, 0.783);
      }
      stats.signs++;
    }
    for (const p of this.badges) {
      const d = dist(p, 3);
      if (d < 0 || d > shortRange) continue;
      const y = drop(w, p);
      g.use('disco' + p.color + (d < fine), () => stake(p.color, d < fine)).add(
        p.x,
        y,
        p.z,
        p.yaw,
        1,
        1,
        1,
        0,
        1,
        d
      );
      if (d < fine * 1.25)
        cards.add(
          p.key,
          p.x - 0.081 * Math.sin(p.yaw),
          y + 2.177,
          p.z + 0.081 * Math.cos(p.yaw),
          p.yaw,
          0.795,
          0.795
        );
      stats.signs++;
    }
    stats.edgePoles = stats.lances = stats.snowmakers3d = 0;
    const poleRange = cpu ? 121 : 208;
    for (const s of this.poleSections) {
      if (beyond(s, eye, poleRange)) continue;
      for (const p of s.points) {
        const d = dist(p, 2);
        if (d < 0 || d > poleRange) continue;
        const right = p.off > 0;
        g.use('baliza' + p.color + right, () => edgePole(p.color, right), 12).add(
          p.x,
          drop(w, p),
          p.z,
          p.yaw,
          1,
          p.scale,
          1,
          0,
          1,
          d
        );
        stats.edgePoles++;
      }
    }
    for (const p of this.guns) {
      const d = dist(p, p.lance ? 8 : 4);
      if (d < 0) continue;
      const y = drop(w, p);
      const detailed =
        w.models && d < (cpu ? (w.state.skiing && !w.state.photo ? 11 : 24) : w.quality === 0 ? 37 : 65);
      const key = p.lance ? 'lanza' : 'ventilador';
      if (p.lance) stats.lances++;
      if (detailed) stats.snowmakers3d++;
      const part = detailed
        ? g.use(key, () => w.models.get(key), 5)
        : p.lance
          ? g.use('lanzaSimple', lance, 12)
          : g.use('tobera' + (d < fine), () => fan(d < fine), 5);
      part.add(p.x, y, p.z, p.yaw, 1, 1, 1, 0, 1, d);
      stats.guns++;
    }
    let post, tape, mesh;
    for (const s of this.netSections) {
      if (beyond(s, eye, shortRange)) continue;
      const parts = s.points;
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i],
          d = dist(a, 7);
        if (d < 0 || d > shortRange) continue;
        const y = drop(w, a);
        (post ??= g.use('redPoste', perimeter, 142)).add(a.x, y, a.z, 0, 1, 1, 1, 0, 1, d);
        const b = parts[i + 1];
        if (!b) continue;
        const dy = drop(w, b) - y;
        (tape ??= g.use('redCinta', cord, 142)).add(a.x, y, a.z, a.spanYaw, 1, 1, a.span, dy, 1, d);
        if (d < fine * 1.58) {
          mesh ??= g.use(
            'redMalla',
            () => {
              const m = new Model();
              m.print([0, 1.35, 0], [0, 1.35, -1], [0, 0.16, -1], [0, 0.16, 0], cards.tiles.get('red'));
              return m;
            },
            142,
            false
          );
          mesh.add(a.x, y, a.z, a.spanYaw, 1, 1, a.span, dy, 1, d);
        }
        stats.nets++;
      }
    }
    if (w.state.skiing && !w.state.freeSki) {
      const c = w.state.track,
        f = c.finish;
      const d = w.distanceAtGround(f.x, f.z, 1, 22, range);
      if (d >= 0 && d < 433) {
        const y = Math.max(c.at(c.length, 15).y, c.at(c.length, -15).y);
        cards.add(
          'meta',
          f.x - 0.07 * Math.sin(f.yaw),
          y + 4.5,
          f.z + 0.07 * Math.cos(f.yaw),
          f.yaw,
          8.48,
          1.354
        );
      }
    }
  }
}
