import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  Sphere,
} from 'three';
import { gridIndices } from './relieve.js';

// Los índices de todos los bloques de un nivel son idénticos salvo por el
// desplazamiento del primer vértice. 65535 se reserva para el reinicio de
// primitivas de WebGL 2. El último índice de cada grupo es 65534 o menor.
const vertices = 65535;
const stride = 7;

function pattern(cells) {
  const size = (cells + 1) ** 2,
    capacity = Math.floor(vertices / size),
    base = gridIndices(cells),
    data = new Uint16Array(capacity * base.length);
  for (let i = 0, k = 0; i < capacity; i++) {
    const start = i * size;
    for (let j = 0; j < base.length; j++) data[k++] = start + base[j];
  }
  return { capacity, floats: size * stride, count: base.length, index: new BufferAttribute(data, 1) };
}

export class TerrainBatches {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.patterns = new Map();
    this.pages = [];
    this.slots = [];
    this.pending = [];
    // Nieve añadida que comparte el programa del suelo (taludes.js).
    this.banks = [];
    this.frame = 0;
  }
  adopt(mesh) {
    mesh.material = this.material;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.banks.push(mesh);
    return mesh;
  }
  release(mesh) {
    this.scene.remove(mesh);
    this.banks.splice(this.banks.indexOf(mesh), 1);
    mesh.geometry.dispose();
  }
  // El programa del suelo cambia con la calidad y con el modo.
  dress(material) {
    this.material = material;
    for (const { mesh } of this.pages) mesh.material = material;
    for (const mesh of this.banks) mesh.material = material;
  }
  allocate() {
    const stream = new InterleavedBuffer(new Float32Array(vertices * stride), stride);
    stream.setUsage(DynamicDrawUsage);
    stream.onUpload(() => stream.clearUpdateRanges());
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new InterleavedBufferAttribute(stream, 3, 0));
    geometry.setAttribute('relief', new InterleavedBufferAttribute(stream, 4, 3));
    // Ground ya ha comprobado el volumen de cada bloque frente a la cámara.
    geometry.boundingSphere = new Sphere();
    const mesh = new Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.pages.push({ mesh, stream, last: 0 });
  }
  update(cells, blocks) {
    const { pages, slots, pending } = this;
    const frame = ++this.frame;
    if (cells !== this.cells) {
      this.cells = cells;
      if (!this.patterns.has(cells)) this.patterns.set(cells, pattern(cells));
      this.pattern = this.patterns.get(cells);
      slots.length = 0;
    }
    const { capacity, index, floats, count } = this.pattern;
    const total = blocks.length;
    const size = Math.ceil(total / capacity);
    while (pages.length < size) this.allocate();

    // Mantener la posición de cada bloque que sigue visible. Rellenar los
    // huecos con los nuevos y los del extremo que queda fuera al encoger.
    // Una tesela recién cargada genera objetos nuevos aunque tenga la misma
    // clave espacial. Así se vuelven a subir también sus bordes comunes.
    pending.length = 0;
    for (const block of blocks) {
      const k = block.slot;
      if (k < total && slots[k] === block) block.used = frame;
      else pending.push(block);
    }
    slots.length = total;
    const changed = pending.length;
    if (changed) {
      for (let k = 0; k < total && pending.length; k++) {
        if (slots[k]?.used === frame) continue;
        const block = pending.pop();
        block.slot = k;
        slots[k] = block;
        const page = pages[Math.floor(k / capacity)];
        const offset = (k % capacity) * floats;
        page.stream.array.set(block.out, offset);
        page.stream.addUpdateRange(offset, floats);
        page.changed = frame;
      }
    }
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i],
        mesh = page.mesh;
      mesh.visible = i < size;
      if (!mesh.visible) continue;
      page.last = frame;
      mesh.geometry.setIndex(index);
      mesh.geometry.setDrawRange(0, Math.min(capacity, total - i * capacity) * count);
      if (page.changed === frame) page.stream.needsUpdate = true;
    }
    // Al volver del vuelo panorámico liberar el espacio que sobra. Dejar
    // un margen para no reasignar al cruzar el borde de una tesela.
    while (pages.length > size + 1 && pages.at(-1).last < frame - 45) {
      const { mesh } = pages.pop();
      this.scene.remove(mesh);
      mesh.geometry.setIndex(null);
      mesh.geometry.dispose();
    }
    return { draws: size, changed };
  }
}
