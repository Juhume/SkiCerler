import { feet, PAD } from './arco.js';
import plan from '../datos/balizas.json' with { type: 'json' };
import fichas from '../datos/catalogo.json' with { type: 'json' };
import { arrowKey, faceKey, levels, sectorKey } from './rotulos.js';
import { NET, REACH } from './redes.js';
import { Model, carbon, steel, iron, ember, ice } from './mallas.js';

const warn = 0xf6bd28;

// Soporte galvanizado y fundas acolchadas, separados de las balizas.
// Las placas van por delante de los postes. Al rodearlas se ven los
// travesaños, las abrazaderas traseras y el canto plegado de la chapa.
const lower = 1.405,
  upper = 1.848;
function direction(pair, near) {
  const m = new Model();
  const top = (pair ? upper : lower) + 0.245;
  for (const s of [-1, 1]) {
    const x = s * 1.52;
    m.box(x, (top - 1.1) * 0.5, -0.092, 0.077, top + 1.1, 0.086, steel);
    m.bar([x, -1.16, -0.092], [x, 1.116, -0.092], 0.185, ember, near ? 12 : 6, 0.175);
    if (near) {
      m.bar([x, 1.116, -0.092], [x, 1.15, -0.092], 0.175, ember, 12, 0.134);
      m.box(x, top, -0.092, 0.09, 0.025, 0.092, iron);
      for (const y of [0.19, 1.02])
        m.bar([x, y, -0.092], [x, y + 0.016, -0.092], 0.189, 0xb63a18, 12, 0.188);
    }
  }
  for (const h of pair ? [upper, lower] : [lower]) {
    m.box(0, h, 0, 3.184, 0.434, 0.037, steel);
    if (near) {
      for (const y of [h - 0.205, h + 0.205]) m.box(0, y, -0.027, 3.184, 0.027, 0.047, iron);
      for (const s of [-1, 1]) {
        m.box(s * 1.52, h, -0.143, 0.14, 0.046, 0.025, iron);
        for (const y of [h - 0.171, h + 0.171])
          m.bar([s * 1.555, y, 0.016], [s * 1.555, y, 0.038], 0.015, steel, 8);
      }
    }
  }
  return m;
}
// De cerca, tubo de 6 cm con su tapa y las dos cuerdas atadas a él.
function stake() {
  const m = new Model();
  m.bar([0, -0.264, 0], [0, 1.6, 0], 0.03, ember, 12);
  m.bar([0, 1.545, 0], [0, 1.632, 0], 0.033, ice, 12);
  m.bar([0, 1.632, 0], [0, 1.644, 0], 0.033, ice, 12, 0.022);
  for (const h of [NET.low, NET.high]) m.bar([0, h - 0.014, 0], [0, h + 0.014, 0], 0.0345, 0xb63a18, 12);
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
const centro = 2.035;
const frente = 0.057;

// Tubo vertical de fibra, con el disco montado delante del extremo. La cara
// se orienta hacia el esquiador que llega y permanece fija al rodearla.
export function edgePole(color, lod) {
  const m = new Model();
  const fine = lod === 0;
  const n = fine ? 40 : lod === 1 ? 18 : 10;
  m.bar([0, -0.42, 0], [0, centro + 0.09, 0], 0.032, color, fine ? 10 : 5, 0.028, fine);
  m.bar([0, centro, 0.035], [0, centro, frente], 0.222, color, n);
  if (lod < 2) {
    // Filete reflectante, separado del canto para que el color se recorte
    // también sobre nieve blanca. No precisa una textura por cada poste.
    const start = m.v.length / 7;
    for (let i = 0; i < n; i++) {
      const t = (Math.PI * 2 * i) / n;
      for (const r of [0.193, 0.206]) m.pt(r * Math.cos(t), centro + r * Math.sin(t), frente + 0.0015, ice);
      const a = start + 2 * i,
        b = start + 2 * ((i + 1) % n);
      m.quad(a, a + 1, b + 1, b);
    }
  }
  if (fine) {
    for (const h of [centro - 0.085, centro + 0.058]) {
      m.bar([0, h - 0.012, 0], [0, h + 0.012, 0], 0.036, steel, 8);
      m.box(0, h, 0.026, 0.103, 0.023, 0.017, iron);
    }
    m.bar([0, -0.165, 0], [0, 0.068, 0], 0.037, color, 8, 0.033);
  }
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
  constructor() {
    // Cada escena conserva su propia caché de cotas, también si se reinicia
    // con otra superficie o se abre el juego desde el archivo local.
    this.boards = plan.boards.map(([x, z, yaw, sector, name, level, turn]) => ({
      x: x / 100,
      z: z / 100,
      yaw: yaw / 1000,
      arrow: arrowKey(level, turn),
      face: faceKey(name, level),
      sector: sector && sectorKey(sector),
      sectorArrow: arrowKey(null, turn),
      pair: !!sector,
    }));
    this.guns = plan.guns.map(([x, z, yaw, fan]) => ({
      x: x / 100,
      z: z / 100,
      yaw: yaw / 1000,
      lance: !fan,
    }));
    this.nets = plan.nets.map((points) => {
      const parts = [];
      for (let i = 0; i < points.length; i += 2) {
        const x = points[i] / 100,
          z = points[i + 1] / 100;
        const a = parts.at(-1);
        if (a) {
          a.span = Math.hypot(x - a.x, z - a.z);
          a.spanYaw = Math.atan2(x - a.x, a.z - z);
        }
        parts.push({ x, z });
      }
      return parts;
    });
    this.netSections = this.nets.map(section);
    this.poles = [];
    this.poleSections = [];
    const colors = new Map(fichas.map((p) => [p.key, p.level]));
    for (const [id, key, values] of plan.poles) {
      const first = this.poles.length;
      const color = parseInt(levels[colors.get(key) ?? key].slice(1), 16);
      for (let i = 0; i < values.length; i += 6) {
        this.poles.push({
          id,
          key,
          color,
          x: values[i] / 100,
          z: values[i + 1] / 100,
          yaw: values[i + 2] / 1000,
          d: values[i + 3] / 10,
          off: values[i + 4] / 100,
          number: values[i + 5],
        });
      }
      for (let i = first; i < this.poles.length; i += 8)
        this.poleSections.push(section(this.poles.slice(i, i + 8)));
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
      // Un pie de nieve en cada poste.
      for (const s of [-1, 1])
        w.banks?.foot(
          w,
          x + 1.52 * s * Math.cos(yaw) + 0.092 * Math.sin(yaw),
          z + 1.52 * s * Math.sin(yaw) - 0.092 * Math.cos(yaw),
          { r: 0.185 },
          d
        );
      if (d < range * 0.64) {
        const u = x - 0.029 * Math.sin(yaw),
          v = z + 0.029 * Math.cos(yaw);
        cards.panel(p.arrow, p.face, u, y + (pair ? upper : lower), v, yaw);
        if (pair) cards.panel(p.sectorArrow, p.sector, u, y + lower, v, yaw);
      }
      stats.signs++;
    }
    stats.edgePoles = stats.lances = stats.snowmakers3d = 0;
    const poleRange = cpu ? 121 : 208;
    for (const s of this.poleSections) {
      if (beyond(s, eye, poleRange)) continue;
      for (const p of s.points) {
        const d = dist(p, 2);
        if (d < 0 || d > poleRange) continue;
        const lod = d < (cpu ? 12 : 29) ? 0 : d < (cpu ? 35 : 72) ? 1 : 2;
        const y = drop(w, p);
        g.use('baliza' + p.color + '-' + lod, () => edgePole(p.color, lod), 12).add(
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
        if (p.number && d < (cpu ? 33 : 56)) {
          const u = p.x - (frente + 0.006) * Math.sin(p.yaw);
          const v = p.z + (frente + 0.006) * Math.cos(p.yaw);
          cards.add(
            (p.color === 0xffb918 ? 'natural-' : 'numero-') + p.number,
            u,
            y + centro + 0.026,
            v,
            p.yaw,
            0.249,
            0.191
          );
          cards.add('nombre-' + p.key, u, y + centro - 0.104, v, p.yaw, 0.272, 0.052);
        }
        stats.edgePoles++;
        stats.signs++;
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
      w.banks?.foot(w, p.x, p.z, { half: p.lance ? 0.28 : 0.35, yaw: p.yaw }, d);
      stats.guns++;
    }
    let tape, mesh;
    const woven = w.quality ? w.nets : null;
    for (const s of this.netSections) {
      if (beyond(s, eye, shortRange)) continue;
      const parts = s.points;
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i],
          d = dist(a, 7);
        if (d < 0 || d > shortRange) continue;
        const y = drop(w, a);
        const post = woven && d < 60 ? g.use('redTubo', stake, 60) : g.use('redPoste', perimeter, 142);
        post.add(a.x, y, a.z, 0, 1, 1, 1, 0, 1, d);
        const b = parts[i + 1];
        if (!b) continue;
        const dy = drop(w, b) - y;
        if (woven && d < REACH) {
          woven.add(w, a, b, y, dy, d);
          stats.nets++;
          continue;
        }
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
    if (w.banks && w.state.skiing && !w.state.freeSki && w.state.track?.finish)
      for (const p of feet(w.state.track).posts) w.banks.foot(w, p.x, p.z, { r: PAD }, dist({ ...p }, 2));
    // Con GPU, el rótulo va impreso en la pancarta (arco.js).
    if (cpu && w.state.skiing && !w.state.freeSki) {
      const c = w.state.track,
        f = c.finish;
      const d = w.distanceAtGround(f.x, f.z, 1, 22, range);
      if (d >= 0 && d < 433) {
        const y = feet(c).top;
        // Se lee por las dos caras.
        for (const side of [1, -1])
          cards.add(
            'meta',
            f.x - 0.07 * side * Math.sin(f.yaw),
            y + 4.5,
            f.z + 0.07 * side * Math.cos(f.yaw),
            side > 0 ? f.yaw : f.yaw + Math.PI,
            8.48,
            1.354
          );
      }
    }
  }
}
