// Cuadrícula del recorte local (8 km). Las coordenadas negativas pertenecen
// a la celda inmediatamente inferior, también al cruzar el origen del plano.
const bin = (x) => Math.floor(x / 64);
const key = (i, j) => i + j * 256;
const empty = [];

export class Nearby {
  constructor() {
    this.cells = new Map();
  }
  add(p, r = 0) {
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
    return this.cells.get(key(bin(x), bin(z))) ?? empty;
  }
  // Para objetos indexados sólo por su centro.
  visit(x, z, half, apply) {
    for (let j = bin(z - half); j <= bin(z + half); j++)
      for (let i = bin(x - half); i <= bin(x + half); i++)
        for (const p of this.cells.get(key(i, j)) ?? empty) apply(p);
  }
}
