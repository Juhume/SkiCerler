// Horizonte conservador del suelo opaco. La pantalla nunca decide qué
// señales o personas existen. Sólo se omiten parches completos del suelo
// cuya cota superior queda tras terreno más próximo en TODAS sus direcciones.
// Cuatro sectores independientes de pendientes en planta, sin atan ni GPU.
const n = 384;
const scale = 132;
const mid = n / 2;
const tolerance = 0.16;
const width = 4 * n;

// Dos cortes que sí pertenecen a la malla, incluso donde cambia de nivel.
// En cada vértice, vert.glsl interpola entre y e y + delta. La cota mínima
// de ambos perfiles es también una cota por debajo de cada lado del corte.
function section(p, c, xAxis) {
  const first = (((xAxis ? c + 1 : 1) * c) / 2) * 7;
  const step = xAxis ? 7 : (c + 1) * 7;
  const out = p.out;
  let height = Infinity;
  for (let k = first + 1, j = 0; j <= c; j++, k += step)
    height = Math.min(height, out[k] + Math.min(0, out[k + 4]));
  return height;
}

export class RidgeHorizon {
  constructor() {
    this.slope = new Float32Array(width);
    this.distance = new Float32Array(width);
    this.tests = 0;
  }
  write(sector, d, side, r, p, axis) {
    // Para mover el ojo hasta travel, contraer cada extremo de la sección.
    // Una cubeta sólo se usa si la sección cubre su anchura completa.
    const pad = this.pad;
    if (d <= r + pad || Math.abs(side) > 1.65 * (d + pad) + r) return;
    const a = side - r + pad,
      b = side + r - pad;
    const start = Math.max(0, Math.ceil(mid + (scale * a) / (d - Math.sign(a) * pad)));
    const stop = Math.min(n, Math.floor(mid + (scale * b) / (d + Math.sign(b) * pad)));
    if (stop <= start) return;
    const low = axis ? (p.lowX ??= section(p, this.c, false)) : (p.lowZ ??= section(p, this.c, true));
    const h = low - this.eye - pad;
    const slope = h / (d + Math.sign(h) * pad);
    const offset = sector * n;
    const z = d + pad;
    for (let i = offset + start; i < offset + stop; i++) {
      if (slope <= this.slope[i]) continue;
      this.slope[i] = slope;
      this.distance[i] = z;
    }
  }
  hidden(sector, depth, side, r, high) {
    // Proyección de la caja completa del candidato. Incluye la deformación
    // por distancia y todos los ojos admitidos por ViewEnvelope.
    const near = depth - r;
    if (near < 64) return false;
    const a = side - r,
      b = side + r;
    const start = Math.floor(mid + (scale * a) / (depth + Math.sign(a) * r));
    const stop = Math.floor(mid + (scale * b) / (depth - Math.sign(b) * r));
    if (start < 0 || stop >= n) return false;
    const slope = high / (depth - Math.sign(high) * r);
    const offset = sector * n;
    this.tests++;
    for (let i = start + offset; i <= stop + offset; i++) {
      // Si una cresta más alta, pero lejana, reemplaza a otra, se
      // conserva el bloque dudoso. Es preferible dibujarlo de más.
      if (this.distance[i] >= near || this.slope[i] <= slope + 1e-5) return false;
    }
    return true;
  }
  select(blocks, c, eye, travel) {
    this.c = c;
    this.eye = eye.y;
    const pad = (this.pad = travel + tolerance);
    this.slope.fill(-Infinity);
    this.tests = 0;
    for (let i = 0; i < blocks.length; i++) {
      const p = blocks[i];
      const r = c * p.step * 0.5;
      const x = p.x + 0.25 + r - eye.x,
        z = p.z + 0.25 + r - eye.z;
      this.write(x > 0 ? 0 : 1, Math.abs(x), z, r, p, true);
      this.write(z > 0 ? 2 : 3, Math.abs(z), x, r, p, false);
    }
    const total = blocks.length;
    let kept = 0;
    for (let i = 0; i < total; i++) {
      const p = blocks[i];
      const r = c * p.step * 0.5;
      const x = p.x + 0.25 + r - eye.x,
        z = p.z + 0.25 + r - eye.z;
      const high = p.hi + pad - eye.y;
      if (
        Math.abs(x) > Math.abs(z)
          ? this.hidden(x > 0 ? 0 : 1, Math.abs(x), z, r + pad, high)
          : this.hidden(z > 0 ? 2 : 3, Math.abs(z), x, r + pad, high)
      )
        continue;
      blocks[kept++] = p;
    }
    blocks.length = kept;
    return total - kept;
  }
}
