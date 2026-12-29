import { DEFAULT } from './circuitos.js';
import { edgeAt } from './lindes.js';
import { inflate, clamp, smooth, mix, wrap } from './dem.js';

// B-spline cúbica uniforme. Reproduce un plano y da continuidad a la normal
// al atravesar la diagonal y los bordes de las celdas del MDT acondicionado.
export function cubic(a, b, c, d, t) {
  return (a + 4 * b + c + t * (3 * (c - a) + t * (3 * (a - 2 * b + c) + t * (d - a + 3 * (b - c))))) / 6;
}
function row(h, k, t) {
  return cubic(h[k - 1], h[k], h[k + 1], h[k + 2], t);
}

export const SNOW_EDGE = 56;
export class PreparedSnow {
  constructor(a) {
    // Las mallas guardan solo la identidad de la nieve. Los bloques lejanos
    // de la caché no deben retener toda la matriz del descenso anterior.
    this.tag = Symbol();
    this.x = a.x + 0.25;
    this.z = a.z + 0.25;
    this.w = a.w;
    this.l = a.l;
    this.step = a.step;
    this.maxX = this.x + (a.w - 1) * a.step;
    this.maxZ = this.z + (a.l - 1) * a.step;
    this.h = a.values ?? inflate(a.h, a.w, a.base, a.scale, a.l);
    a.h = '';
  }
  inside(x, z, inset = 0) {
    return x >= this.x + inset && x <= this.maxX - inset && z >= this.z + inset && z <= this.maxZ - inset;
  }
  intersects(x, z, size) {
    return x + size >= this.x && z + size >= this.z && x <= this.maxX && z <= this.maxZ;
  }
  height(x, z) {
    const u = clamp((x - this.x) / this.step, 0, this.w - 1),
      v = clamp((z - this.z) / this.step, 0, this.l - 1);
    const i = Math.min(this.w - 2, u | 0),
      j = Math.min(this.l - 2, v | 0),
      k = i + j * this.w;
    const dx = u - i,
      dz = v - j,
      h = this.h,
      w = this.w;
    if (dx + dz <= 1) return h[k] * (1 - dx - dz) + h[k + 1] * dx + h[k + w] * dz;
    return h[k + w + 1] * (dx + dz - 1) + h[k + w] * (1 - dx) + h[k + 1] * (1 - dz);
  }
  contactHeight(x, z) {
    const u = (x - this.x) / this.step,
      v = (z - this.z) / this.step;
    const i = Math.floor(u),
      j = Math.floor(v),
      w = this.w;
    if (i < 1 || j < 1 || i + 2 >= w || j + 2 >= this.l) return this.height(x, z);
    const k = i + w * j,
      t = u - i,
      h = this.h;
    return cubic(row(h, k - w, t), row(h, k, t), row(h, k + w, t), row(h, k + 2 * w, t), v - j);
  }
  surface(x, z, base) {
    const d = Math.min(x - this.x, z - this.z, this.maxX - x, this.maxZ - z);
    if (d >= SNOW_EDGE) return this.height(x, z);
    return mix(base, this.height(x, z), smooth(d / SNOW_EDGE));
  }
  grade(x, z, yaw, span = 1.65) {
    const dx = Math.sin(yaw) * span,
      dz = -Math.cos(yaw) * span;
    return (this.height(x + dx, z + dz) - this.height(x - dx, z - dz)) / (2 * span);
  }
}

export class Course {
  constructor(paths, prepared, def = DEFAULT) {
    this.def = def;
    this.snow = prepared;
    const path = paths.find((p) => p.id === def.id);
    const way = path.line;
    this.path = way;
    const s = [0];
    for (let i = 1; i < way.length; i++)
      s.push(s[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
    this.length = s[s.length - 1];
    this.n = Math.ceil(this.length / 2);
    this.interval = this.length / this.n;
    this.nodes = [];
    const get = (i, t) => [mix(way[i][0], way[i + 1][0], t), mix(way[i][1], way[i + 1][1], t)];
    // Redondea las pocas esquinas de la polilínea para tener una tangente continua.
    const evalPt = (v) => {
      let j = 0;
      while (j < s.length - 2 && v > s[j + 1]) j++;
      return get(j, (v - s[j]) / (s[j + 1] - s[j]));
    };
    for (let i = 0; i <= this.n; i++) {
      const d = i * this.interval;
      let x = 0,
        z = 0;
      for (let j = -10; j <= 10; j++) {
        const [u, v] = evalPt(d + j * 2);
        x += (u * (11 - Math.abs(j))) / 121;
        z += (v * (11 - Math.abs(j))) / 121;
      }
      this.nodes.push({ x, z, d, y: prepared.height(x, z) });
    }
    for (let i = 0; i <= this.n; i++) {
      const a = this.nodes[Math.max(0, i - 2)],
        b = this.nodes[Math.min(this.n, i + 2)];
      this.nodes[i].yaw = Math.atan2(b.x - a.x, a.z - b.z);
    }
    this.gates = def.gates.map(([d, offset, r], i) => ({ ...this.at(d, offset), d, offset, r, i }));
    this.finish = { ...this.at(this.length), d: this.length, r: 15 };
    this.splits = [...def.splits, this.length];
    this.line = this.nodes
      .filter((_, i) => !(i % 3) || i === this.n)
      .map((p) => {
        let id = def.id,
          d = p.d;
        if (path.widths) {
          const segment = path.widths.findLast((part) => s[part.index] <= p.d);
          id = segment.id;
          d = segment.origin + (p.d - s[segment.index]);
        }
        return [p.x, p.z, edgeAt(id, d, -1), edgeAt(id, d, 1)];
      });
    this.ideal = this.nodes
      .filter((_, i) => !(i % 2) || i === this.n)
      .map((p) => {
        const q = this.at(p.d, this.racingLine(p.d));
        return [q.x, q.z];
      });
  }
  at(distance, lateral = 0) {
    const d = clamp(distance, 0, this.length);
    const f = d / this.interval,
      i = Math.min(this.n - 1, f | 0),
      t = f - i;
    const a = this.nodes[i],
      b = this.nodes[i + 1];
    const yaw = a.yaw + wrap(b.yaw - a.yaw) * t;
    const x = mix(a.x, b.x, t) + Math.cos(yaw) * lateral,
      z = mix(a.z, b.z, t) + Math.sin(yaw) * lateral;
    return { x, z, d, yaw, y: this.snow.height(x, z) };
  }
  racingLine(d) {
    let prev = 0,
      x = 0;
    for (const g of this.gates) {
      if (d < g.d) return mix(x, g.offset, smooth((d - prev) / (g.d - prev)));
      prev = g.d;
      x = g.offset;
    }
    return x * (1 - smooth((d - prev) / (this.length - prev)));
  }
  locate(x, z, guess) {
    let best = Infinity,
      d = guess;
    const center = Math.round(guess / this.interval),
      start = Math.max(0, center - 23),
      end = Math.min(this.n, center + 24);
    for (let i = start; i < end; i++) {
      const a = this.nodes[i],
        b = this.nodes[i + 1],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const err = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
      if (err < best) {
        best = err;
        d = (i + t) * this.interval;
      }
    }
    const p = this.at(d);
    p.offset = (x - p.x) * Math.cos(p.yaw) + (z - p.z) * Math.sin(p.yaw);
    p.error = Math.sqrt(best);
    return p;
  }
}
