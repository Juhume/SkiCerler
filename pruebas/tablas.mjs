import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Athlete, ski } from '../fuentes/esquiador.js';
import { customBoard } from '../fuentes/tablas.js';
import { coleccion, conjunto, modelo } from '../fuentes/coleccion.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { Rig } from '../fuentes/camara.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';

// Longitud proyectada, espátula, patín y cola en milímetros.
const sizes = {
  arista: [1840, 140, 110, 133],
  bruma: [1820, 124.5, 84, 107.5],
  umbra: [1800, 118, 68, 99],
  ritmo: [1950, 83, 60, 76],
  duna: [1800, 87, 65, 77],
  orbita: [1850, 84, 63, 76],
};
const cpu = new Athlete();
const rigs = [false, true].map((detail) => {
  const body = new Athlete(false, detail);
  body.enableMaterials();
  body.castShadow = true;
  body.rigging = new RiderRig(body);
  return body;
});
const pair = (id) => {
  cpu.equip({ ...conjunto(), skis: id });
  cpu.reset();
  for (const sign of [-1, 1]) ski(cpu, new Vector3(), 0, 0, 0, 0, 0, sign, true);
  return cpu.n;
};
const base = pair(''),
  high = new Athlete(false, true),
  display = new Athlete(false, true, true);
high.enableMaterials();
display.enableMaterials();
let extra = 0,
  detailed = 0,
  close = 0;
const styles = coleccion.flatMap((item) => [item, modelo(item.design, true)]);
const models = coleccion.map((item) => modelo(item.design, true, false, true));
for (const style of [...styles, ...models]) {
  const { design } = style;
  const studio = style.studio ? display : high;
  // La bota original incluía la fijación. Comparar el par completo con esa misma bota.
  if (!style.detail) extra = Math.max(extra, pair(design) - base);
  studio.equip({ ...conjunto(), skis: design });
  studio.reset();
  studio.frame(0.13, -0.092, 0.26, 0.43, 1.3, -0.17);
  for (const sign of [-1, 1]) {
    const whole = customBoard(style, sign);
    const bare = customBoard(style, sign, false);
    assert.equal(customBoard(style, sign), whole);
    assert.ok(whole.vertices.length > bare.vertices.length);
    assert.ok(whole.vertices.every(Number.isFinite));
    if (style.detail) {
      // El probador enseña la fijación entera sin añadir la bota. El acabado
      // sigue las coordenadas del esquí, incluso con flexión y rotación.
      const start = studio.n;
      const { transform } = ski(
        studio,
        new Vector3(sign * 0.095, 0, 0),
        0.4,
        -0.07,
        0.03,
        0.05,
        0.02,
        sign,
        true,
        false
      );
      assert.equal(studio.n - start, whole.vertices.length / 5);
      assert.equal(whole.finish.length, studio.n - start);
      assert.equal(studio.outfit.boardStyle, style);
      assert.ok(
        whole.finish.every((f) => (f < -2 && f >= -2.92) || (style.studio && f >= 0.108 && f <= 0.92))
      );
      assert.ok(whole.finish.some((f) => f < -2.65));
      assert.ok(whole.finish.some((f) => f > -2.05));
      if (style.studio) {
        assert.notEqual(whole, customBoard(modelo(design, true), sign));
        assert.equal(whole.normals.length, 3 * whole.finish.length);
        assert.ok(whole.normals.every(Number.isFinite));
        assert.ok(whole.finish.some((f) => f > 0.6));
      }
      for (let i = 0; i < whole.finish.length; i++) {
        const q = 7 * (start + i);
        assert.equal(studio.appearance[q + 3], whole.finish[i]);
        for (let axis = 0; axis < 3; axis++)
          assert.equal(studio.appearance[q + 4 + axis], Math.fround(whole.vertices[5 * i + axis]));
        if (whole.finish[i] > 0) {
          const n = new Vector3().fromArray(whole.normals, i * 3);
          assert.ok(Math.abs(n.lengthSq() - 1) < 1e-6);
          if (i % 113) continue;
          // La normal del acabado transformada debe dar los mismos
          // productos escalares sobre los tres ejes deformados.
          const t = new Vector3().fromArray(studio.appearance, q);
          for (let axis = 0; axis < 3; axis++) {
            const p = whole.vertices.slice(i * 5, i * 5 + 3);
            p[axis] += 0.001;
            const plus = transform(...p).applyMatrix4(studio.transform);
            p[axis] -= 0.002;
            const minus = transform(...p).applyMatrix4(studio.transform);
            assert.ok(Math.abs(plus.sub(minus).dot(t) * 500 - n.getComponent(axis)) < 1e-6);
          }
        }
      }
    } else assert.ok(!whole.finish);
    for (const { vertices, faces } of [bare, whole]) {
      assert.equal(faces.length % 3, 0);
      assert.ok(faces.every((i) => i < vertices.length / 5));
    }
    // Los remates y los recortes de la serigrafía no deben generar
    // triángulos de área nula, ni siquiera en las secciones de los extremos.
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    for (let i = 0; i < whole.faces.length; i += 3) {
      a.fromArray(whole.vertices, whole.faces[i] * 5);
      b.fromArray(whole.vertices, whole.faces[i + 1] * 5);
      c.fromArray(whole.vertices, whole.faces[i + 2] * 5);
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-28);
      if (style.studio) {
        const smooth = whole.finish[whole.faces[i]] > 0;
        assert.equal(whole.finish[whole.faces[i + 1]] > 0, smooth);
        assert.equal(whole.finish[whole.faces[i + 2]] > 0, smooth);
      }
    }
    const v = bare.vertices;
    let lo = 0,
      hi = 0,
      nose = 0,
      waist = 0,
      tail = 0;
    for (let i = 0; i < v.length; i += 5) {
      const w = Math.abs(v[i]) * 2000,
        d = v[i + 2];
      if (d > 0) nose = Math.max(nose, w);
      if (d === 0) waist = Math.max(waist, w);
      if (d < 0) tail = Math.max(tail, w);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const mm = (n) => Math.round(n * 10) / 10;
    assert.deepEqual([(hi - lo) * 1000, nose, waist, tail].map(mm), sizes[design]);
    assert.ok(whole.nose < hi && whole.tail > lo);
  }
  if (style.studio) close = Math.max(close, studio.n);
  else if (style.detail) detailed = Math.max(detailed, studio.n);
}
assert.ok(extra <= 800);
assert.ok(detailed > 0 && detailed <= 9000);
assert.ok(close > detailed && close <= 16500);
const pack = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = pack('referencias').paths,
  snow = pack('circuitos');
let clearance = Infinity;
// Incluir la intersección exacta con el plano a 55 mm de la espátula.
// Comprobar sólo los vértices del extremo pasaba por alto las secciones
// intermedias de la suela al cruzar el cambio de rasante.
function tipClearance(body, style, snow) {
  const { data } = body;
  let base = 0,
    indexCount = 0;
  const sample = (x, y, z) => {
    clearance = Math.min(clearance, y - snow.height(x, z));
  };
  for (const sign of [-1, 1]) {
    const { vertices, faces, nose } = customBoard(style, sign, false);
    const start = nose + 0.005;
    for (let i = 0; i < vertices.length; i += 5) {
      if (vertices[i + 2] < start) continue;
      const a = base + (i / 5) * 7;
      sample(data[a], data[a + 1], data[a + 2]);
    }
    for (let i = 0; i < faces.length; i++) {
      const a = faces[i],
        b = faces[i % 3 === 2 ? i - 2 : i + 1];
      const d = vertices[a * 5 + 2],
        e = vertices[b * 5 + 2];
      if ((d - start) * (e - start) >= 0) continue;
      const t = (start - d) / (e - d);
      const at = (k) => data[base + 7 * a + k] * (1 - t) + data[base + 7 * b + k] * t;
      sample(at(0), at(1), at(2));
    }
    base += (vertices.length / 5) * 7;
    indexCount += faces.length;
  }
  assert.equal(body.skiFaces, indexCount);
}
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const cam = new Rig({ get: (x, z) => course.snow.height(x, z) });
  cam.resize(1440, 800);
  const run = new SkiRun(course, 'libre');
  run.place((course.length - 90) / 16, 8);
  for (let i = 0; i < 11; i++) run.advance(0.09, { steer: 0.9 });
  const turn = new SkiRun(course, 'libre');
  turn.place((course.length - 90) / 3, 19);
  for (let i = 0; i < 7; i++) turn.advance(0.09, { steer: -0.75 });
  const crest = new SkiRun(course, 'libre');
  crest.place(((course.length - 90) * 26) / 50, 11);
  for (let i = 0; i < 7; i++) crest.advance(0.083, { steer: 0.9 });
  cam.ski(run, 0, false, true);
  for (const style of styles) {
    const gpu = rigs[style.detail ? 1 : 0];
    const choice = { ...conjunto(), skis: style.design };
    const body = style.detail ? high : cpu;
    body.equip(choice);
    body.pose(run, false, cam.cam);
    tipClearance(body, style, course.snow);
    body.pose(crest, false, cam.cam);
    tipClearance(body, style, course.snow);
    // Cambiar sólo el esquí obliga a sustituir los índices de ambas cámaras.
    gpu.outfit.equip(choice);
    gpu.pose(run, true, cam.cam);
    const left = customBoard(style, -1),
      right = customBoard(style, 1);
    assert.equal(gpu.skiFaces, left.faces.length + right.faces.length);
    assert.deepEqual(gpu.index.subarray(0, left.faces.length), left.faces);
    const v = gpu.data.slice(0, gpu.rigging.base * 7);
    gpu.pose(run, false, cam.cam);
    assert.equal(gpu.rigging.upload, gpu.rigging.base);
    assert.deepEqual(gpu.data.subarray(0, gpu.rigging.base * 7), v);
    assert.deepEqual(gpu.index.subarray(gpu.j, gpu.j + gpu.skiFaces), gpu.index.subarray(0, gpu.skiFaces));
    if (style.detail) {
      // Reutilizar la misma malla en otro apoyo y luego forzar la ruta
      // completa. La flexión precalculada debe coincidir con Batch.pt.
      gpu.pose(turn, true, cam.cam);
      const positions = gpu.data.slice(0, 7 * gpu.rigging.base);
      const finish = gpu.appearance.slice(0, positions.length);
      assert.notDeepEqual(positions, v);
      gpu.rigging.resetBody = true;
      gpu.pose(turn, true, cam.cam);
      assert.deepEqual(gpu.data.subarray(0, positions.length), positions);
      assert.deepEqual(gpu.appearance.subarray(0, positions.length), finish);
    }
  }
}
assert.ok(Number.isFinite(clearance) && clearance > 0, 'Espátula hundida');
console.log(
  'Tablas y fijaciones · máximo',
  extra,
  'vértices añadidos por par ligero · par detallado',
  detailed,
  'vértices · en el probador',
  close,
  'vértices · espátula libre',
  (clearance * 1000).toFixed(1),
  'mm'
);
