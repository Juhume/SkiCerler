import { mix, smooth } from './dem.js';
import { cubic } from './pista.js';

const STRIDE = 129;
const SIZE = STRIDE * STRIDE;
const RIM = 24;
const tileKey = (x, z) => 32 + (x >> 7) + (32 + (z >> 7)) * 64;

function packedRow(h, k, base, t) {
  return cubic(base + h[k - 1] / 64, base + h[k] / 64, base + h[k + 1] / 64, base + h[k + 2] / 64, t);
}

// Cubrir también la nieve sin acondicionar. El suelo dibujado y el contacto
// comparten los mismos nodos incluso al atravesar una tesela que falta.
export class MountainSnow {
  constructor({ index, bases, values }, dem) {
    this.index = index;
    this.bases = bases;
    this.values = values;
    // Sobre nieve continua se pueden leer los 16 apoyos de la interpolación
    // con un único acceso al índice. Conservar el cálculo de la mezcla en los bordes.
    this.interior = new Uint8Array(index.length);
    for (let i = 64; i < index.length - 64; i++) {
      if (!(i & 63) || (i & 63) === 63) continue;
      if (
        index[i] &&
        index[i - 65] &&
        index[i - 64] &&
        index[i - 63] &&
        index[i - 1] &&
        index[i + 1] &&
        index[i + 63] &&
        index[i + 64] &&
        index[i + 65]
      )
        this.interior[i] = 1;
    }
    this.dem = dem;
    this.tag = Symbol();
    this.step = 1;
    this.x = this.z = -4095.75;
  }
  inside(x, z) {
    return Math.abs(x) <= 4096 && Math.abs(z) <= 4096;
  }
  intersects(x, z, size) {
    return x + size >= -4096 && z + size >= -4096 && x <= 4096 && z <= 4096;
  }
  sample(x, z) {
    const key = tileKey(x, z),
      i = this.index[key] - 1;
    if (!(i >= 0) || x < -4096 || x >= 4096 || z < -4096 || z >= 4096)
      return this.dem.base(x + 0.25, z + 0.25);
    const u = x & 127,
      v = z & 127;
    const h = this.bases[i] + this.values[i * SIZE + v * STRIDE + u] / 64;
    if (this.interior[key]) return h;
    const dx = Math.min(u, 128 - u),
      dz = Math.min(v, 128 - v);
    if (dx >= RIM && dz >= RIM) return h;
    const ix = u < 64 ? -1 : 1,
      iz = v < 64 ? -64 : 64;
    // Un rincón interior también puede tener un único vecino diagonal
    // ausente. La distancia al vértice evita un escalón en ambos lados.
    let d = RIM;
    if (dx < RIM && !this.index[key + ix]) d = dx;
    if (dz < d && !this.index[key + iz]) d = dz;
    if (dx < d && dz < d && !this.index[key + ix + iz]) d = Math.min(d, Math.sqrt(dx * dx + dz * dz));
    return d >= RIM ? h : mix(this.dem.base(x + 0.25, z + 0.25), h, smooth(d / RIM));
  }
  readPatch(out, x, z, step, stride) {
    // Cada fila de un bloque de relieve recorre como máximo 128 nodos
    // seguidos de la misma tesela. Evitar el cálculo del índice por vértice.
    const grid = this.dem.grids[0];
    const aligned = !grid.bases && !(step % grid.step || x % grid.step || z % grid.step);
    for (let j = 0, k = 0; j < stride; j++) {
      const v = z + j * step;
      for (let i = 0; i < stride;) {
        const u = x + i * step;
        const stop = Math.min(stride, i + Math.ceil((128 - (u & 127)) / step));
        const key = tileKey(u, v);
        const within = u >= -4096 && u < 4096 && v >= -4096 && v < 4096;
        if (within && this.interior[key]) {
          const block = this.index[key] - 1,
            base = this.bases[block];
          let offset = block * SIZE + (v & 127) * STRIDE + (u & 127);
          for (; i < stop; i++, offset += step) out[k++] = base + this.values[offset] / 64;
        } else if (within && !this.index[key] && aligned) {
          let offset = ((v + grid.extent) * grid.n + u + grid.extent) / grid.step;
          for (; i < stop; i++, offset += step / grid.step) out[k++] = grid.h[offset];
        } else for (; i < stop; i++) out[k++] = this.sample(x + i * step, v);
      }
    }
  }
  surface(x, z) {
    return this.height(x, z);
  }
  height(x, z) {
    const u = x - 0.25,
      v = z - 0.25,
      i = Math.floor(u),
      j = Math.floor(v);
    const a = u - i,
      b = v - j;
    if (!a && !b) return this.sample(i, j);
    const r = this.sample(i + 1, j),
      t = this.sample(i, j + 1);
    return a + b <= 1
      ? this.sample(i, j) * (1 - a - b) + r * a + t * b
      : this.sample(i + 1, j + 1) * (a + b - 1) + r * (1 - b) + t * (1 - a);
  }
  row(i, j, a) {
    return cubic(this.sample(i - 1, j), this.sample(i, j), this.sample(i + 1, j), this.sample(i + 2, j), a);
  }
  contactHeight(x, z) {
    const u = x - 0.25,
      v = z - 0.25,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i;
    const x0 = i & 127,
      z0 = j & 127,
      key = tileKey(i, j);
    if (
      this.interior[key] &&
      x0 >= 1 &&
      x0 <= 126 &&
      z0 >= 1 &&
      z0 <= 126 &&
      i >= -4096 &&
      i < 4096 &&
      j >= -4096 &&
      j < 4096
    ) {
      const b = this.index[key] - 1,
        base = this.bases[b],
        h = this.values;
      const k = b * SIZE + z0 * STRIDE + x0;
      return cubic(
        packedRow(h, k - STRIDE, base, a),
        packedRow(h, k, base, a),
        packedRow(h, k + STRIDE, base, a),
        packedRow(h, k + STRIDE * 2, base, a),
        v - j
      );
    }
    return cubic(
      this.row(i, j - 1, a),
      this.row(i, j, a),
      this.row(i, j + 1, a),
      this.row(i, j + 2, a),
      v - j
    );
  }
  grade(x, z, yaw, span = 1.65) {
    const dx = Math.sin(yaw) * span,
      dz = -Math.cos(yaw) * span;
    return (this.height(x + dx, z + dz) - this.height(x - dx, z - dz)) / (2 * span);
  }
}
