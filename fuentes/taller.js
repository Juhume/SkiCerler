// Geometría generada en Blender. Una pieza se descomprime al verla por
// primera vez y todos sus ejemplares conservan los mismos buffers.
import { unzlibSync } from 'fflate';

function expand(data) {
  return unzlibSync(
    Uint8Array.fromBase64
      ? Uint8Array.fromBase64(data)
      : Uint8Array.from(atob(data), (v) => v.charCodeAt(0))
  );
}
class Part {
  constructor({ n, j, mesh, foliage }) {
    const a = expand(mesh);
    if (a.length !== 14 * n + 2 * j || n > 16384 || j > 114688 || j % 3)
      throw Error('Malla de Blender incompatible');
    this.n = n;
    this.j = j;
    const pos = new Int16Array(a.buffer, a.byteOffset, 3 * n);
    const normals = new Int8Array(a.buffer, a.byteOffset + 11 * n, 3 * n);
    this.index = new Uint16Array(a.buffer, a.byteOffset + 14 * n, j);
    this.data = new Float32Array(7 * n);
    this.normals = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      for (let d = 0; d < 3; d++) {
        this.data[7 * i + d] = pos[i + d * n] * 0.001;
        this.data[7 * i + 3 + d] = a[i + (6 + d) * n] / 255;
        this.normals[3 * i + d] = normals[i + d * n] / 127;
      }
      this.data[7 * i + 6] = 2 * a[i + 9 * n] + a[i + 10 * n] / 255;
      if (foliage && this.data[7 * i + 1] < -0.081) this.data[7 * i + 1] -= 1.07;
    }
    if (foliage) {
      const f = expand(foliage.axes);
      if (f.length !== 28 * foliage.count) throw Error('Ejes de rama incompletos');
      this.foliage = new Int16Array(f.buffer, f.byteOffset, f.length / 2);
    }
  }
  freeze() {
    return this;
  }
}
export class Catalogue {
  constructor(parts) {
    this.parts = parts;
    this.loaded = new Map();
  }
  get(name) {
    if (!this.loaded.has(name)) {
      const part = this.parts[name];
      if (!part) throw Error('Falta el modelo ' + name);
      this.loaded.set(name, new Part(part));
      this.parts[name] = null;
    }
    return this.loaded.get(name);
  }
}
