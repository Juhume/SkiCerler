import { clearOfBuildings, layout, platformSurface, platformSlopes } from './accesos.js';
import { terracePlan } from './refugios.js';
import { clamp } from './dem.js';

const margin = 0.325;
const tile = (x, z) => Math.floor((x + 4096) / 128) + 64 * Math.floor((z + 4096) / 128);

// En esquí libre se comparte la consulta de obstáculos del paseo. La
// altura de contacto de los esquís se sigue calculando sobre el MDT.
export class Walkways {
  constructor(resort) {
    this.world = resort;
    this.dem = resort.dem;
    this.houses = resort.data.houses.filter((h) => !h.porch);
    this.terrace = resort.lodges.items.find((h) => h.id === 574819600);
    this.cells = new Map(resort.forest.cells.map((cell) => [tile(cell.x, cell.z), cell]));
    this.blocks = new Map();
    this.decks = [];
    this.belts = [];
    const solid = (x, z, r, shape, top = Infinity) => {
      for (const i of new Set([
        tile(x - r, z - r),
        tile(x + r, z - r),
        tile(x - r, z + r),
        tile(x + r, z + r),
      ])) {
        if (!this.blocks.has(i)) this.blocks.set(i, []);
        this.blocks.get(i).push({ x, z, r, shape, top });
      }
    };
    const box = (x, z, yaw, a, b, top = Infinity) =>
      solid(
        x,
        z,
        Math.hypot(a + margin, b + margin),
        {
          c: Math.cos(yaw),
          s: Math.sin(yaw),
          a: a + margin,
          b: b + margin,
        },
        top
      );
    for (const l of resort.lifts.lines) {
      if (l.entry) solid(l.entry.x, l.entry.z, 0.558);
      if (l.belt) {
        this.belts.push(l.school);
        continue;
      }
      for (const a of l.supports) {
        const yaw = a.yaw + (a.end ? Math.PI : 0);
        solid(a.x, a.z, (l.data.seats ? (a.terminal ? 1.063 : 0.76) : 0.524) + margin);
        if (a.booth) box(a.booth.x, a.booth.z, yaw, 1.19, 1.46);
        // Escala, rejilla y perchas en espera de la estación motriz.
        if (l.tow && !a.index) {
          const c = Math.cos(yaw),
            s = Math.sin(yaw);
          box(a.x - 0.86 * c + 0.33 * s, a.z - 0.86 * s - 0.33 * c, yaw, 0.92, 1.47);
        }
        if (a.terminal && l.data.seats) {
          this.decks.push({ a, l, yaw, slopes: platformSlopes(l.data.seats, a.end) });
        }
      }
    }
    for (const p of resort.trails.boards) box(p.x, p.z, p.yaw, 1.71, 0.26);
    for (const p of resort.trails.guns) solid(p.x, p.z, p.lance ? 0.5 : 1.08);
    // Las balizas de fibra ceden al rozarlas. Las redes y las bases de los
    // carteles de cruce siguen siendo obstáculos fijos.
    for (const line of resort.trails.nets) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i];
        const u = b.x - a.x,
          v = b.z - a.z;
        box((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, Math.atan2(v, u), Math.hypot(u, v) * 0.5, 0.039, 1.52);
      }
    }
  }
  free(x, z, above = 0) {
    if (!this.built(x, z, above)) return false;
    const { points: p, count: n } = this.world.forest;
    const first = tile(x - 1, z - 1),
      last = tile(x + 1, z + 1);
    for (let j = first; j <= last; j += 64)
      for (let k = j; k <= j + ((last % 64) - (first % 64)); k++) {
        const cell = this.cells.get(k);
        if (!cell) continue;
        const a = x - cell.x,
          b = z - cell.z;
        for (let i = cell.start; i < cell.end; i++) {
          const dx = a - p[i];
          if (Math.abs(dx) > 1) continue;
          if (dx * dx + (b - p[n + i]) ** 2 < (margin + 0.0161 * p[2 * n + i]) ** 2) return false;
        }
      }
    return clearOfBuildings(this.houses, x, z, 0.59);
  }
  // Solo lo construido: pilonas, estaciones, casetas, carteles, cañones,
  // redes y edificios. Las copas de los árboles son estimadas y no cuentan.
  fixed(x, z, above = 0) {
    return this.built(x, z, above) && clearOfBuildings(this.houses, x, z, 0.59);
  }
  built(x, z, above) {
    if (Math.abs(x) > 3999 || Math.abs(z) > 3249) return false;
    for (const b of this.blocks.get(tile(x, z)) || []) {
      if (above > b.top) continue;
      const u = x - b.x,
        v = z - b.z;
      if (u * u + v * v > b.r * b.r) continue;
      const h = b.shape;
      if (!h || (Math.abs(u * h.c + v * h.s) < h.a && Math.abs(v * h.c - u * h.s) < h.b)) return false;
    }
    return true;
  }
  floor(x, z) {
    const dem = this.dem;
    let y = dem.get(x, z);
    for (const q of this.decks) {
      const { a, l, yaw } = q,
        r = a.apron ? 44 : 18;
      if (Math.abs(a.x - x) > r || Math.abs(a.z - z) > r) continue;
      y = platformSurface(a, layout(dem, l, a, yaw), x, z, y);
    }
    for (const l of this.belts) {
      const dx = x - l.a.x,
        dz = z - l.a.z;
      if (Math.abs(dx * l.c + dz * l.s) > 1) continue;
      const v = dx * l.s - dz * l.c;
      if (v < -l.ramp || v > l.length + l.ramp) continue;
      l.prepare(dem, this.world.revision);
      y = Math.max(y, l.floor(v).y);
    }
    const item = this.terrace;
    if (item && Math.abs(item.front.x - x) < 22 && Math.abs(item.front.z - z) < 22) {
      const { u, v, y: top, yaw } = terracePlan(this.world, item);
      const dx = (x - u) * Math.cos(yaw) + (z - v) * Math.sin(yaw),
        dz = (z - v) * Math.cos(yaw) - (x - u) * Math.sin(yaw);
      if (Math.abs(dx) < 13.4 && Math.abs(dz) <= 3.975) y = Math.max(y, top);
      if (Math.abs(dx) < 2.03 && dz > 3.975 && dz < 5.899)
        y = Math.max(y, top - 0.014 - 0.172 * Math.floor((dz - 3.924) / 0.329));
    }
    return y;
  }
  // Si un punto elegido en el mapa cae dentro de un edificio, comenzar
  // junto a su fachada. La misma corrección sirve al activar la capa.
  enter(p) {
    if (!this.free(p.x, p.z)) {
      for (let i = 1; i <= 88; i++) {
        for (let j = 0; j < 20; j++) {
          const a = (j * Math.PI) / 10,
            x = p.x + 0.53 * i * Math.cos(a),
            z = p.z + 0.53 * i * Math.sin(a);
          if (this.free(x, z)) {
            p.set(x, this.floor(x, z) + 1.68, z);
            return;
          }
        }
      }
    }
    p.y = this.floor(p.x, p.z) + 1.68;
  }
  move(p, x, z) {
    const length = Math.hypot(x - p.x, z - p.z);
    if (!length) {
      p.y = this.floor(p.x, p.z) + 1.68;
      return;
    }
    // Subpasos cortos incluso al correr en un teléfono lento. Deslizar
    // primero por un componente y después por el otro al rozar una pared.
    const count = Math.ceil(length / 0.215),
      dx = (x - p.x) / count,
      dz = (z - p.z) / count;
    const step = (u, v) => {
      if (!this.free(u, v)) return false;
      const h = this.floor(u, v) + 1.68;
      if (h - p.y > 0.41) return false;
      p.set(u, h, v);
      return true;
    };
    p.y = this.floor(p.x, p.z) + 1.68;
    for (let i = 0; i < count; i++) {
      if (step(p.x + dx, p.z + dz)) continue;
      if (!dx || !dz) break;
      if (!step(p.x + dx, p.z) && !step(p.x, p.z + dz)) break;
    }
    p.x = clamp(p.x, -3999, 3999);
    p.z = clamp(p.z, -3249, 3249);
  }
}
