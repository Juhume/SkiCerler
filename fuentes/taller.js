// Geometría generada en Blender. Todos los ejemplares de una pieza
// conservan los mismos buffers, también si se preparó en otro hilo.
import { bytes as expand, localWorker } from './codec.js';

function restore(data, offset, out) {
  let word = 0;
  for (let i = 0; i < out.length; i++) {
    const v = data[offset + i] | (data[offset + out.length + i] << 8);
    out[i] = word += (v >>> 1) ^ -(v & 1);
  }
  return out;
}

export class Part {
  constructor({ n, j, mesh, foliage, delta }) {
    const a = expand(mesh);
    if (a.length !== 14 * n + 2 * j || n > 16384 || j > 114688 || j % 3)
      throw Error('Malla de Blender incompatible');
    this.n = n;
    this.j = j;
    const pos = delta
      ? restore(a, 0, new Int16Array(3 * n))
      : new Int16Array(a.buffer, a.byteOffset, 3 * n);
    const normals = new Int8Array(a.buffer, a.byteOffset + 11 * n, 3 * n);
    this.index = delta
      ? restore(a, 14 * n, new Uint16Array(j))
      : new Uint16Array(a.buffer, a.byteOffset + 14 * n, j);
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
    this.prepared = 0;
  }
  prepare(code) {
    const worker = localWorker(code, 'modelos');
    if (!worker) return;
    worker.onmessage = ({ data: { name, part } }) => {
      // Puede que get() ya haya entregado la pieza al renderer. Conservar
      // esa identidad y descartar la copia que llegue en segundo lugar.
      if (!this.parts[name]) return;
      this.loaded.set(name, Object.assign(Object.create(Part.prototype), part));
      this.parts[name] = null;
      this.prepared++;
    };
    worker.onerror = (e) => {
      e.preventDefault();
      worker.terminate();
    };
    try {
      worker.postMessage({ models: this.parts });
    } catch {
      globalThis.cerlerObserva?.event('worker.local', { task: 'modelos' }, 'warn');
      worker.terminate();
    }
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
