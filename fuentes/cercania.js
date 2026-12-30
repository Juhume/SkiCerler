// Cuadrícula del recorte local (8 km). Las coordenadas negativas pertenecen
// a la celda inmediatamente inferior, también al cruzar el origen del plano.
const key = (i, j) => i + j * 4096;
const empty = [];

export class Nearby {
  constructor(step = 64) {
    this.bin = (x) => Math.floor(x / step);
    this.cells = new Map();
  }
  add(p, r = 0) {
    const bin = this.bin;
    for (let j = bin(p.z - r); j <= bin(p.z + r); j++)
      for (let i = bin(p.x - r); i <= bin(p.x + r); i++) {
        const k = key(i, j);
        let points = this.cells.get(k);
        if (!points) this.cells.set(k, (points = []));
        points.push(p);
      }
  }
  // Para emisores indexados con su radio de escucha.
  at(x, z) {
    return this.cells.get(key(this.bin(x), this.bin(z))) ?? empty;
  }
  // Para objetos indexados sólo por su centro.
  visit(x, z, half, apply) {
    const bin = this.bin;
    for (let j = bin(z - half); j <= bin(z + half); j++)
      for (let i = bin(x - half); i <= bin(x + half); i++)
        for (const p of this.cells.get(key(i, j)) ?? empty) apply(p);
  }
}
