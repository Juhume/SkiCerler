import { Box3, Vector3, Matrix4, Frustum } from 'three';
import { ViewEnvelope } from './visibilidad.js';
import { RidgeHorizon } from './crestas.js';
import { SNOW_EDGE } from './pista.js';

// Bloques cuadrados anidados. Los vértices impares convergen hacia el triángulo
// del padre antes de retirar un bloque. No hacen falta faldones verticales.
export function gridIndices(cells) {
  const n = cells + 1,
    idx = new Uint16Array(cells * cells * 6);
  for (let j = 0, k = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const a = j * n + i;
      idx[k++] = a;
      idx[k++] = a + n;
      idx[k++] = a + 1;
      idx[k++] = a + 1;
      idx[k++] = a + n;
      idx[k++] = a + n + 1;
    }
  return idx;
}

export class Ground {
  constructor(dem, cells = 64, range = 320, budget = 128) {
    this.dem = dem;
    this.cells = cells;
    this.range = range;
    this.budget = Math.floor((budget * 1048576) / ((cells + 1) ** 2 * 28));
    this.pool = new Map();
    this.visible = [];
    this.frustum = new Frustum();
    this.envelope = new ViewEnvelope();
    this.occlusion = new URLSearchParams(globalThis.location?.search).get('relieve') === 'crestas';
    this.view = new Matrix4();
    this.box = new Box3(new Vector3(), new Vector3());
    this.camera = new Vector3();
    this.buffer = new Float32Array((cells + 3) ** 2);
    this.frame = 0;
    this.stats = {};
  }
  // Se incluyen los ocho vecinos para que las normales y los extremos de
  // triángulos compartidos se renueven al leer o expulsar una tesela.
  availability(x, z) {
    let mask = 0;
    const px = Math.floor(x / 512),
      pz = Math.floor(z / 512);
    for (let i = pz - 1; i <= pz + 1; i++)
      for (let j = px - 1; j <= px + 1; j++) mask = mask * 2 + Number(this.dem.tiles.has(i * 32 + j));
    return mask;
  }
  create(x, z, step, mask) {
    const c = this.cells,
      n = c + 1,
      width = c * step,
      stride = n + 2;
    const out = new Float32Array(n * n * 7),
      data = this.buffer;
    const survey = this.dem;
    let lo = 1e5,
      hi = -1e5,
      prepared = false;
    if (mask === -1) {
      // Alineados en el mismo nodo de 1 m se puede leer directamente la
      // nieve acondicionada. Solo en el borde hay mezcla con la base.
      const snow = survey.snow,
        sx = x + 0.25 - step,
        sz = z + 0.25 - step,
        dx = (sx - snow.x) / snow.step,
        dz = (sz - snow.z) / snow.step,
        delta = step / snow.step;
      if (snow.readPatch && Number.isInteger(delta)) {
        snow.readPatch(data, x - step, z - step, step, stride);
      } else if (
        snow.inside(sx, sz, SNOW_EDGE) &&
        snow.inside(x + 0.25 + n * step, z + 0.25 + n * step, SNOW_EDGE) &&
        Number.isInteger(dx) &&
        Number.isInteger(dz) &&
        Number.isInteger(delta)
      ) {
        prepared = true;
        for (let j = 0, k = 0; j < stride; j++) {
          const row = (dz + j * delta) * snow.w + dx;
          for (let i = 0; i < stride; i++) data[k++] = snow.h[row + i * delta];
        }
      } else {
        for (let j = -1, k = 0; j <= n; j++)
          for (let i = -1; i <= n; i++, k++) {
            const xr = x + i * step + 0.25,
              zr = z + j * step + 0.25;
            const base = survey.base(xr, zr);
            data[k] = snow.inside(xr, zr) ? snow.surface(xr, zr, base) : base;
          }
      }
    } else {
      const grid = survey.grid(x + width / 2, z + width / 2);
      // Un bloque de resolución nativa siempre cabe en una tesela. En el anillo
      // de un nodo se comparte la muestra con el bloque contiguo.
      const tx = Math.floor(x / 512),
        tz = Math.floor(z / 512);
      const tile = step < 4 && survey.tiles.get(tz * 32 + tx);
      const source = tile || grid.h,
        m = tile ? 1025 : grid.n;
      const unit = tile ? 0.5 : grid.step;
      const i0 = (tile ? x - tx * 512 : x + grid.extent) / unit;
      const j0 = (tile ? z - tz * 512 : z + grid.extent) / unit;
      const d = step / unit,
        regular = Number.isInteger(d) && Number.isInteger(i0) && Number.isInteger(j0);
      for (let j = -1, k = 0; j <= n; j++) {
        const row = j0 + j * d;
        const zr = z + j * step;
        for (let i = -1; i <= n; i++, k++) {
          const col = i0 + i * d,
            xr = x + i * step;
          if (regular && row > 0 && row < m - 1 && col > 0 && col < m - 1) {
            data[k] = source[row * m + col];
          } else if (step < 4 && survey.detailed) data[k] = survey.get(xr + 0.25, zr + 0.25);
          else data[k] = survey.base(xr + 0.25, zr + 0.25);
        }
      }
    }
    for (let j = 0, k = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = (j + 1) * stride + i + 1,
          y = data[a];
        if (y < lo) lo = y;
        if (y > hi) hi = y;
        let s = 0;
        if (j & 1) s = i & 1 ? stride - 1 : stride;
        else if (i & 1) s = 1;
        out[k++] = x + i * step + 0.25;
        out[k++] = y;
        out[k++] = z + j * step + 0.25;
        out[k++] = (data[a - 1] - data[a + 1]) / (2 * step);
        out[k++] = (data[a - stride] - data[a + stride]) / (2 * step);
        out[k++] = 0.5 * (data[a - s] + data[a + s]) - y;
        out[k++] = step;
      }
    return {
      out,
      x,
      z,
      step,
      lo,
      hi,
      mask,
      prepared,
      snow: mask === -1 ? (survey.snow.tag ?? survey.snow) : null,
      last: this.frame,
    };
  }
  update(camera, live = false) {
    const p = camera.position;
    this.above = Math.max(0, p.y - this.dem.get(p.x, p.z));
    this.vertical = Math.max(0, this.above - 2) * 0.74;
    const envelope = this.envelope;
    // La malla de carrera puede quedar inactiva al volver a portada.
    // Conservar solo la identidad de la nieve, como en cada bloque.
    const snow = this.dem.snow?.tag ?? this.dem.snow;
    this.generated = 0;
    this.reused =
      live &&
      this.range === envelope.range &&
      snow === envelope.snow &&
      this.dem.detailed === envelope.detailed &&
      this.dem.revision === envelope.revision &&
      envelope.contains(camera, this.vertical);
    if (this.reused) return this.visible;
    this.frame++;
    this.camera.copy(p);
    envelope.capture(camera, live, this.vertical);
    envelope.range = this.range;
    envelope.snow = snow;
    envelope.revision = this.dem.revision;
    envelope.detailed = this.dem.detailed;
    this.frustum.setFromProjectionMatrix(
      this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    );
    envelope.expand(this.frustum);
    this.visible.length = 0;
    this.minStep = Infinity;
    this.maxStep = 0;
    this.visit(-32768, -32768, 65536 / this.cells);
    const hidden =
      this.occlusion && !this.queue && this.above > 0.55 && this.visible.length > 12
        ? (this.horizon ??= new RidgeHorizon()).select(
            this.visible,
            this.cells,
            this.camera,
            this.envelope.travel
          )
        : 0;
    if (this.pool.size > this.budget) this.evict();
    this.stats = {
      blocks: this.visible.length,
      hidden,
      triangles: this.visible.length * 2 * this.cells ** 2,
      minStep: this.minStep,
      maxStep: this.maxStep,
      generated: this.generated,
      cached: this.pool.size,
    };
    return this.visible;
  }
  // Preparar la salida desde el menú. Una cámara aislada conserva el
  // encuadre del mapa y no cambia la nieve de la visita a la estación.
  *preload(camera, snow, range) {
    this.envelope.active = false;
    const survey = Object.assign(Object.create(this.dem), { snow });
    const draft = new Ground(survey, this.cells, range);
    draft.queue = [];
    draft.update(camera);
    this.frame++;
    for (const [key, x, z, step, mask] of draft.queue) {
      const prev = this.pool.get(key);
      if (!prev || prev.mask !== mask || (mask === -1 && prev.snow !== (snow.tag ?? snow))) {
        prev?.release?.();
        const patch = draft.create(x, z, step, mask);
        patch.last = this.frame;
        this.pool.set(key, patch);
        if (this.pool.size > this.budget) this.evict();
        yield;
      } else prev.last = this.frame;
    }
  }
  evict() {
    // Conservar los dos últimos segundos de giro siempre que quepan.
    // Liberar por lotes evita reordenar el mapa en cada visita del quadtree.
    for (const age of [120, 1]) {
      const target = age === 1 ? this.budget : Math.floor(this.budget * 0.95);
      for (const [key, p] of this.pool) {
        if (this.frame - p.last < age) continue;
        p.release?.();
        this.pool.delete(key);
        if (this.pool.size <= target) return;
      }
      if (this.pool.size <= this.budget) return;
    }
  }
  visit(x, z, step) {
    const width = step * this.cells,
      side = width * 0.5;
    const dx = Math.max(0, Math.abs(this.camera.x - x - 0.25 - side) - side);
    const dz = Math.max(0, Math.abs(this.camera.z - z - 0.25 - side) - side);
    const dist2 = dx * dx + dz * dz + this.vertical * this.vertical;
    if (dist2 > (31000 + this.envelope.travel) ** 2) return;
    this.box.min.set(x + 0.25, 100, z + 0.25);
    this.box.max.set(x + 0.25 + width, 3600, z + 0.25 + width);
    if (!this.frustum.intersectsBox(this.box)) return;
    // Conservar los hijos que puedan entrar en el anillo durante la
    // reutilización. La transición de sus aristas sigue siendo continua.
    if (step > (this.dem.snow ? 1 : 0.5) && dist2 < (step * 0.5 * this.range + this.envelope.travel) ** 2) {
      const s = step * 0.5;
      this.visit(x, z, s);
      this.visit(x + side, z, s);
      this.visit(x, z + side, s);
      this.visit(x + side, z + side, s);
      return;
    }
    const key = (Math.log2(step) + 1) * 1073741824 + ((z + 32768) / width) * 32768 + (x + 32768) / width;
    const mask =
      this.dem.snow && this.dem.snow.intersects(x - step, z - step, width + 2 * step)
        ? -1
        : step < 4
          ? this.availability(x, z)
          : 0;
    if (this.queue) {
      this.queue.push([key, x, z, step, mask]);
      return;
    }
    let patch = this.pool.get(key);
    if (
      !patch ||
      patch.mask !== mask ||
      (mask === -1 && patch.snow !== (this.dem.snow.tag ?? this.dem.snow))
    ) {
      patch?.release?.();
      patch = this.create(x, z, step, mask);
      this.pool.set(key, patch);
      this.generated++;
    }
    patch.last = this.frame;
    this.box.min.y = patch.lo - 1;
    this.box.max.y = patch.hi + 1;
    if (!this.frustum.intersectsBox(this.box)) return;
    this.minStep = Math.min(this.minStep, step);
    this.maxStep = Math.max(this.maxStep, step);
    this.visible.push(patch);
  }
  dispose() {
    this.envelope.active = false;
    for (const p of this.pool.values()) p.release?.();
    this.pool.clear();
  }
  // El bloque incluye un anillo de un nodo para la normal. Cuando llega
  // otra rejilla, conservar los bloques que no han leído ninguna muestra
  // modificada. Así conservan también su posición en el búfer de la GPU.
  upgrade(core, valley) {
    this.envelope.active = false;
    for (const [key, p] of this.pool) {
      if (p.prepared) continue;
      const step = p.step,
        side = step * this.cells * 0.5;
      const reach = side + step;
      const distance = Math.max(Math.abs(p.x + side), Math.abs(p.z + side));
      // Al instalar el núcleo, la periferia se parchea con sus cotas.
      // Reservar el paso del anillo más grueso para la interpolación.
      if (!valley && distance - reach > 4096 + this.dem.grids[2].step) continue;
      if (!core && distance + reach < 4096) continue;
      p.release?.();
      this.pool.delete(key);
    }
  }
}

// La malla de salida se sigue dibujando entera mientras se prepara la de
// destino. No mezclar celdas de 16 y 32 en el mismo lote evita fisuras.
export class GroundSwitch {
  select(target, camera, gradual) {
    this.prepared = 0;
    const snow = target.dem.snow;
    const tag = snow?.tag ?? snow;
    if (gradual && this.current && this.current !== target && this.tag === tag) {
      // Una segunda vista recoge los bloques que han entrado en el encuadre
      // al moverse. Acotar las pasadas si el jugador gira continuamente.
      const fresh = !this.work;
      const end = performance.now() + 1.4;
      this.work ??= target.preload(camera, snow, target.range);
      for (let n = 1; ; n++) {
        if (this.work.next().done) {
          this.work = null;
          if (fresh || ++this.passes === 3) break;
          return this.current;
        }
        this.prepared++;
        if (n === 48 || (n >= 8 && performance.now() >= end)) return this.current;
      }
    }
    this.work = null;
    this.passes = 0;
    this.tag = tag;
    return (this.current = target);
  }
}
