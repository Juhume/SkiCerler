import { unzlibSync } from 'fflate';
import { Model, seeded, SURFACE } from './mallas.js';
import { mix, smooth } from './dem.js';

// La misma regla que descubre la roca en suelo.glsl y en raster.c, sin su
// ruido. Una piedra suelta sólo asoma donde el suelo ya deja ver la suya: en
// una ladera tendida la tapa el manto y parecería dejada sobre la nieve.
export const outcrop = (steep, exposed) => mix(-0.037, 0.214, exposed) * smooth((steep - 0.4) / 0.3);
export const uncovered = (steep, exposed) => steep + 0.019 + outcrop(steep, exposed) > 0.56;

// Bloques de la misma familia de estratos. El azimut, el tamaño y las
// fracturas cambian en cada afloramiento. La base es plana, no lleva cara y
// la ladera que la corta puede ser un cortado: la raíz baja muy por debajo.
const ROOT = 24;
export function block(variant) {
  const shape = new Model();
  const random = seeded(1563 + variant * 98137);
  const corners = 6 + (variant % 3);
  const edge = [];
  const color = [0x625e5e, 0x524f4d, 0x68696a, 0x514f50][variant];
  const slope = random() * 0.53 - 0.22;
  for (let i = 0; i < corners; i++) {
    const a = ((i + random() * 0.44) * Math.PI * 2) / corners;
    const r = 0.69 + 0.31 * random();
    const x = r * Math.sin(a),
      z = r * Math.cos(a);
    const top = 0.804 + 0.195 * random() + x * slope;
    const fracture = 0.58 + random() * 0.31;
    edge.push([
      [x * 0.88, -ROOT, z * 0.88],
      [x, 0.16 + random() * 0.42, z],
      [x * fracture + 0.11, top - 0.24 * random(), z * fracture - 0.07],
      [x * fracture * 0.742 + 0.14, top, z * fracture * 0.87 - 0.07],
    ]);
  }
  for (let i = 0; i < corners; i++) {
    const left = edge[i],
      right = edge[(i + 1) % corners];
    for (let j = 0; j < 3; j++) {
      const light = 0.71 + 0.095 * j + 0.24 * random();
      shape.face(left[j], right[j], right[j + 1], null, color, light, 0, SURFACE.schist);
      shape.face(left[j], right[j + 1], left[j + 1], null, color, light + 0.048, 0, SURFACE.schist);
    }
    shape.face(left[3], right[3], [0.078, 1.063, -0.034], null, color, 1, 0.089, SURFACE.schist);
  }
  shape.foot = edge.map(([[x, , z]]) => [x, z]);
  // La raíz no da sombra: no cuenta al buscar qué piedras caben en cada una.
  shape.extent = { x: 1.1, y: 1.7, z: 1.1 };
  return shape;
}

// Tumba una piedra con la ladera y la asienta en el punto más bajo de su
// contorno. Nivelada en un talud sería una caja pegada a la pared. No cabe, y
// no se pone, si para eso se hundiría entera o si de lejos, con la malla de
// 4 m, el suelo pasaría por debajo de la raíz.
const LEAN = 0.7,
  SEAT = 0.7;
export function settle(stone, foot, dem) {
  const { size, depth, height } = stone;
  const c = Math.cos(stone.yaw),
    s = Math.sin(stone.yaw);
  const spot = (u, v) => [stone.x + c * size * u - s * depth * v, stone.z + s * size * u + c * depth * v];
  // Desnivel de la ladera en medio fondo de la piedra, que mira cuesta arriba.
  const rise = (stone.rise = (LEAN / 2) * (dem.get(...spot(0, 1)) - dem.get(...spot(0, -1))));
  let low = Infinity,
    corner;
  for (const [u, v] of foot) {
    const gap = dem.get(...spot(u, v)) - rise * v;
    if (gap >= low) continue;
    low = gap;
    corner = [u, v];
  }
  const sink = Math.max(0, stone.y - SEAT * height - low);
  stone.y -= sink;
  const root = stone.y + rise * corner[1] - ROOT * height;
  return sink < height && root < dem.base(...spot(...corner)) - 1.5;
}

export class Scree {
  constructor(data) {
    const packed = Uint8Array.fromBase64
      ? Uint8Array.fromBase64(data.sites)
      : Uint8Array.from(atob(data.sites), (ch) => ch.charCodeAt(0));
    const bytes = unzlibSync(packed);
    const sites = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.tiles = new Map();
    let at = 0;
    for (const [key, count] of data.tiles) {
      this.tiles.set(key, { start: at, end: at + count });
      at += count;
    }
    if (at * 2 !== sites.byteLength) throw new Error('Datos de canchales incompletos');
    this.sites = sites;
    this.feet = [0, 1, 2, 3].map((variant) => block(variant).foot);
  }
  scatter(tile, key, dem) {
    // Solo se mide el terreno de las celdas que llegan al campo de visión.
    const x0 = (key % 64) * 128 - 4094,
      z0 = (key >> 6) * 128 - 4094;
    const stones = (tile.stones = []);
    for (let i = tile.start; i < tile.end; i++) {
      const code = this.sites.getUint16(i * 2, true);
      const x = x0 + (code & 31) * 4,
        z = z0 + ((code >> 5) & 31) * 4;
      const exposed = (code >>> 10) / 63;
      const random = seeded(Math.imul(0x9e3779b1, key * 65536 + code));
      const y = dem.get(x, z);
      if (y < 1720) continue;
      const dx = dem.get(x + 3, z) - dem.get(x - 3, z);
      const dz = dem.get(x, z + 3) - dem.get(x, z - 3);
      const grade = Math.hypot(dx, dz) / 6;
      if (!uncovered(grade / Math.hypot(1, grade), exposed)) continue;
      const width = (0.42 + random() ** 1.8 * 2.7) * exposed * (0.52 + 0.58 * smooth((grade - 0.21) * 2.5));
      const yaw = Math.atan2(-dx, dz) + 0.75 * (random() - 0.5);
      const fragments = 1 + Math.floor(random() * 4);
      for (let j = 0; j < fragments; j++) {
        const size = j ? width * (0.22 + 0.42 * random()) : width;
        const radius = j ? width * (0.54 + random()) : 0;
        const u = x + radius * Math.cos(j * 2.471 + yaw);
        const v = z + radius * Math.sin(j * 2.471 + yaw);
        const stone = {
          x: u,
          y: j ? dem.get(u, v) : y,
          z: v,
          size,
          yaw: yaw + random() * 0.4,
          height: size * (0.36 + 0.56 * random()),
          depth: size * (0.6 + 0.43 * random()),
          light: 0.715 + 0.536 * random(),
          variant: Math.floor(4 * random()),
        };
        if (settle(stone, this.feet[stone.variant], dem)) stones.push(stone);
      }
    }
  }
  place(w) {
    if (!w.quality || w.cpu || w.clearance > 510) return;
    const limit = w.quality === 2 ? 511 : 219;
    const p = w.camera.position;
    const a = Math.max(0, Math.floor((p.x + 4096 - limit) / 128));
    const b = Math.min(63, Math.floor((p.x + 4096 + limit) / 128));
    const c = Math.max(0, Math.floor((p.z + 4096 - limit) / 128));
    const d = Math.min(63, Math.floor((p.z + 4096 + limit) / 128));
    const batches = [];
    let visible = 0;
    for (let z = c; z <= d; z++) {
      for (let x = a; x <= b; x++) {
        const key = z * 64 + x,
          tile = this.tiles.get(key);
        if (!tile || w.distanceAtGround(x * 128 - 4032, z * 128 - 4032, 0, 162, limit + 132) < 0) continue;
        if (tile.revision !== w.revision) {
          this.scatter(tile, key, w.dem);
          tile.revision = w.revision;
        }
        for (const s of tile.stones) {
          const far = limit * Math.min(1, 0.21 + 0.58 * s.size);
          const range = w.distance(s.x, s.y, s.z, s.size * 2, far);
          if (range < 0) continue;
          // Enterrar poco a poco la cara superior al pasar a la textura
          // del sustrato. La piedra no cae ni cambia de sitio con la cámara.
          const scale = smooth((far - range) / (0.28 * far));
          const variant = s.variant;
          const batch = (batches[variant] ??= w.batches.use('losa-' + variant, () => block(variant), 128));
          batch.add(
            s.x,
            s.y,
            s.z,
            s.yaw,
            s.size * scale,
            s.height * scale,
            s.depth * scale,
            -s.rise * scale,
            s.light,
            range
          );
          visible++;
        }
      }
    }
    w.stats.stones = visible;
  }
}
