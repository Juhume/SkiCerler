import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Rig } from '../fuentes/camara.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';

// Referencia independiente de la GPU. El lote optimizado reúne al principio
// las piezas deformables y después cada pieza rígida. Reconstruimos el orden
// de la malla de CPU para contrastar todos sus índices, normales y materiales.
class CapturedRig extends RiderRig {
  begin() {
    super.begin();
    this.starts = [];
    this.rigid = 0;
    this.fixedIndices = 0;
  }
  place(body, part, ...transform) {
    this.starts.push([body.n + this.rigid, body.j + this.fixedIndices]);
    this.rigid += part.count;
    this.fixedIndices += part.index.length;
    return super.place(body, part, ...transform);
  }
  remap(length, base, field, offset) {
    const result = new Uint32Array(length);
    let at = 0,
      local = 0;
    for (let i = 0; i < this.parts.length; i++) {
      while (at < this.starts[i][offset]) result[local++] = at++;
      const amount = field(this.parts[i]);
      for (let j = 0; j < amount; j++) result[base++] = at++;
    }
    while (at < length) result[local++] = at++;
    return result;
  }
}
const pack = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const def = CIRCUITS[0];
const course = new Course(pack('referencias').paths, new PreparedSnow(pack('circuitos')[def.id]), def);
const snow = new Rig({ get: (x, z) => course.snow.height(x, z) });
snow.resize(1360, 800);
const run = new SkiRun(course, 'libre');
const cpu = new Athlete(),
  gpu = new Athlete();
cpu.enableMaterials();
gpu.enableMaterials();
const rig = (gpu.rigging = new CapturedRig(gpu));
let error = 0,
  normal = 0,
  cached = 0,
  count = 0;
for (const [d, travel, buttons] of [
  [8, 5, { tuck: true }],
  [course.length * 0.38, 19, { steer: 0.82 }],
  [def.jumpAt, 16, { jump: true }],
  [course.length * 0.65, 23, { brake: true, steer: -0.75 }],
]) {
  run.reset();
  run.place(d, travel);
  for (const [i, chase] of [true, true, false, false, true, true, true].entries()) {
    run.advance(0.07, buttons);
    snow.ski(run, 0.07, chase, !i);
    for (const rider of [cpu, gpu]) {
      rider.filter = i === 5 ? 1 : 0;
      rider.pose(run, chase, snow.cam);
    }
    assert.equal(cpu.n, gpu.n);
    assert.equal(cpu.j, gpu.j);
    assert.ok(rig.count > 0);
    if (rig.upload === rig.base) cached++;
    const vs = rig.remap(gpu.n, rig.base, (p) => p.count, 0);
    const idx = rig.remap(gpu.j, rig.start, (p) => p.index.length, 1);
    for (let j = 0; j < gpu.j; j++) {
      if (vs[gpu.index[j]] !== cpu.index[idx[j]]) assert.fail('Los triángulos del equipo han cambiado');
    }
    const a = rig.matrices,
      o = rig.origin.toArray();
    for (let j = 0; j < gpu.n; j++) {
      const m = 16 * rig.segment.array[j],
        from = j * 7,
        to = vs[j] * 7;
      const p = gpu.data,
        t = gpu.appearance;
      for (let k = 0; k < 3; k++) {
        const pos = !m
          ? p[from + k]
          : o[k] +
            a[m + k] * p[from] +
            a[m + 4 + k] * p[from + 1] +
            a[m + 8 + k] * p[from + 2] +
            a[m + 12 + k];
        const n = !m
          ? t[from + k]
          : a[m + k] * t[from] + a[m + 4 + k] * t[from + 1] * a[m + 15] + a[m + 8 + k] * t[from + 2];
        error = Math.max(error, Math.abs(cpu.data[to + k] - pos));
        // Las superficies con acabado -2 emplean la normal geométrica de la cara.
        if (cpu.appearance[to + 3] > -1.5) normal = Math.max(normal, Math.abs(cpu.appearance[to + k] - n));
      }
      for (let k = 3; k < 7; k++) {
        if (cpu.data[to + k] !== p[from + k] || cpu.appearance[to + k] !== t[from + k])
          assert.fail('El material o el patrón cambió al articular la malla');
      }
    }
    count += gpu.n;
  }
}
assert.ok(cached >= 8, 'La segunda postura de cada cámara debe reutilizar la ropa');
assert.ok(error < 0.00031, 'Desajuste en metros ' + error);
assert.ok(normal < 0.000003, 'Desajuste de normales ' + normal);
console.log(
  count + ' vértices articulados comprobados, desviación máxima ' + (error * 1000).toFixed(3) + ' mm'
);
