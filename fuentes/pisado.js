import { clamp } from './dem.js';
import { verges } from './lindes.js';
import { Nearby } from './cercania.js';

// Distancia lateral con signo en dos canales de ocho bits. La interpolación
// bilineal conserva el centro aunque la marca mida menos de un píxel.
export function stamp(line, originX, originZ, w, h, band, rgba, err, mode = 'local') {
  for (let j = 1; j < line.length; j++) {
    const [xa, za] = line[j - 1],
      [xb, zb] = line[j];
    const x = xa - originX,
      z = za - originZ,
      vx = xb - xa,
      vz = zb - za;
    if (vx === 0 && vz === 0) continue;
    const k = 1 / (vx * vx + vz * vz);
    const x0 = Math.max(0, Math.floor(Math.min(x, x + vx) - band)),
      x1 = Math.min(w, Math.ceil(Math.max(x, x + vx) + band));
    const z0 = Math.max(0, Math.floor(Math.min(z, z + vz) - band)),
      z1 = Math.min(h, Math.ceil(Math.max(z, z + vz) + band));
    if (x1 <= x0 || z1 <= z0) continue;
    for (let i = z0; i < z1; i++)
      for (let m = x0; m < x1; m++) {
        const dx = m + 0.5 - x,
          dz = i + 0.5 - z;
        const along = (dx * vx + dz * vz) * k;
        const t = clamp(along, 0, 1);
        const dist = (dx - t * vx) ** 2 + (dz - t * vz) ** 2;
        const id = i * w + m;
        if (dist >= band * band || dist >= err[id]) continue;
        err[id] = dist;
        const d = Math.sqrt(dist);
        const alongEnd =
          j === 1 && along < 0
            ? -along / Math.sqrt(k)
            : j === line.length - 1 && along > 1
              ? (along - 1) / Math.sqrt(k)
              : 0;
        // En los extremos la fresadora sigue la tangente de la pista.
        // La distancia al punto final dibujaría anillos delante de la salida.
        const side = vx * dz - vz * dx;
        const across = alongEnd > 0 ? side * Math.sqrt(k) : side > 0 ? d : -d;
        const q = 32768 + Math.round(512 * across);
        rgba[id * 4] = q >>> 8;
        rgba[id * 4 + 1] = q & 255;
        const kSide = side > 0 ? 3 : 2;
        const edge = line[j][kSide] === undefined ? 16 : (1 - t) * line[j - 1][kSide] + t * line[j][kSide];
        // El canal azul guarda semianchuras de hasta 24 m. La capa de
        // trazada ideal sólo necesita la opacidad original de la guía.
        const width = mode === 'local' ? edge + 1 : band;
        const factor = mode === 'width' ? edge / 24 : 1;
        rgba[id * 4 + 2] = 255 * clamp((width - d) * 0.27, 0, 1) * factor;
        rgba[id * 4 + 3] = Math.min(255, Math.round(alongEnd * 4));
      }
  }
}

// El canal alfa de la ventana local queda libre. Sobre su zona central,
// a 50 cm por texel, se acumula la pérdida de luz de cielo al pie de las
// construcciones y de los árboles. La sombra del sol se calcula aparte.
export class Footprints {
  constructor({ lifts, trails, data, forest }) {
    this.forest = forest;
    const points = (this.points = new Nearby());
    this.reach = 0;
    const point = (x, z, radius, depth) => {
      this.reach = Math.max(this.reach, radius);
      points.add({ x, z, radius, depth });
    };
    for (const l of lifts.lines)
      if (!l.belt)
        for (const a of l.supports) point(a.x, a.z, l.data.seats ? (a.terminal ? 2.45 : 1.75) : 1.23, 0.46);
    for (const a of trails.boards)
      for (const s of [-1, 1])
        point(
          a.x + s * 1.52 * Math.cos(a.yaw) + 0.092 * Math.sin(a.yaw),
          a.z + s * 1.52 * Math.sin(a.yaw) - 0.092 * Math.cos(a.yaw),
          0.88,
          0.37
        );
    for (const a of trails.guns) point(a.x, a.z, a.lance ? 0.94 : 1.62, 0.39);
    for (const a of [...trails.poles, ...trails.nets.flat()])
      point(a.x, a.z, 0.556, 0.224);
    for (const {
      center: [x, z],
      base,
    } of data.houses) {
      for (let j = 0; j < base.length; j++) {
        const [u, v] = base[j],
          [r, s] = base[(j + 1) % base.length];
        const n = Math.ceil(Math.hypot(u - r, v - s) / 0.758);
        for (let i = 0; i < n; i++)
          point(x + u + ((r - u) * i) / n, z + v + ((s - v) * i) / n, 2.44, 0.339);
      }
    }
  }
  apply(field) {
    const { size: n, data } = field;
    for (let i = 3; i < data.length; i += 4) data[i] = 0;
    const cx = field.x + n * 0.5,
      cz = field.z + n * 0.5,
      half = n * 0.25;
    const place = (x, z, radius, depth) => {
      if (Math.abs(x - cx) > half + radius || Math.abs(z - cz) > half + radius) return;
      const u = 2 * (x - cx + half) - 0.5,
        v = 2 * (z - cz + half) - 0.5;
      const reach = 2 * radius,
        k = 1 / (reach * reach);
      const x0 = Math.max(0, Math.ceil(u - reach)),
        x1 = Math.min(n - 1, Math.floor(u + reach));
      const z0 = Math.max(0, Math.ceil(v - reach)),
        z1 = Math.min(n - 1, Math.floor(v + reach));
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const s = 1 - k * ((i - u) ** 2 + (j - v) ** 2);
          if (s <= 0) continue;
          const p = 4 * (j * n + i) + 3;
          data[p] = Math.max(data[p], Math.round(255 * depth * s * s));
        }
    };
    this.points.visit(cx, cz, half + this.reach, (a) => place(a.x, a.z, a.radius, a.depth));
    const { cells, points, count } = this.forest;
    for (const c of cells) {
      if (Math.abs(cx - c.x - 64) > half + 67 || Math.abs(cz - c.z - 64) > half + 67) continue;
      for (let i = c.start; i < c.end; i++) {
        const h = points[2 * count + i];
        place(c.x + points[i], c.z + points[count + i], Math.min(2.05, 0.627 + 0.079 * h), 0.37);
      }
    }
  }
}

// Ventana de 160 m compartida por WebGL y WebAssembly. Se desplaza en
// saltos enteros para que ni las estrías ni las juntas se muevan con la vista.
export class Grooming {
  constructor(paths, resort) {
    this.feet = resort ? new Footprints(resort) : null;
    this.tracks = paths
      .filter((p) => !p.lift && p.type!=='itinerary')
      .map((p) => ({
        line: verges(p.id, p.line),
        radius: 23,
        x0: Math.min(...p.line.map(([x]) => x)),
        x1: Math.max(...p.line.map(([x]) => x)),
        z0: Math.min(...p.line.map(([, z]) => z)),
        z1: Math.max(...p.line.map(([, z]) => z)),
      }));
    this.size = 160;
    this.data = new Uint8Array(4 * this.size * this.size);
    this.error = new Float32Array(this.size * this.size);
    this.complete = false;
    this.version = 0;
  }
  update(x, z, contactOnly = false) {
    const n = this.size;
    const ox = Math.round(x / 32) * 32 - n * 0.5,
      oz = Math.round(z / 32) * 32 - n * 0.5;
    if (ox === this.x && oz === this.z && (contactOnly || this.complete)) return;
    this.x = ox;
    this.z = oz;
    // En descenso WebGL lee el pisado de la textura de la carrera. Solo
    // necesita el alfa local. Al salir se repone el RGB incluso sin moverse.
    this.complete = !contactOnly;
    this.data.fill(0);
    if (this.complete) {
      this.error.fill(Infinity);
      for (const a of this.tracks) {
        const d = a.radius;
        if (a.x0 >= ox + n + d || a.x1 <= ox - d || a.z0 >= oz + n + d || a.z1 <= oz - d) continue;
        stamp(a.line, ox, oz, n, n, d, this.data, this.error);
      }
    }
    this.feet?.apply(this);
    this.version++;
  }
}
