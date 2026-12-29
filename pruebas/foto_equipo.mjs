import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { conjunto } from '../fuentes/coleccion.js';
import { Sports } from '../fuentes/deporte.js';
import { Photo } from '../fuentes/foto.js';
import { plane } from './plano.mjs';

// Three decide qué bytes enviar. Sólo sustituimos las copias del controlador
// para poder comparar la malla presentada con la CPU también en Node.
let bound;
const writes = new Map();
const buffers = WebGLAttributes({
  createBuffer: () => ({}),
  bindBuffer(target, buffer) {
    bound = buffer;
  },
  bufferData(target, array) {
    bound.data = array.slice();
  },
  bufferSubData(target, offset, array, start = 0, count = array.length) {
    bound.data.set(array.subarray(start, start + count), offset / array.BYTES_PER_ELEMENT);
    writes.set(target, count);
  },
});
const run = plane(17, 12, 4);
const cam = {
  matrixWorld: new Matrix4().makeTranslation(0, 2001, -0.07),
  position: new Vector3(0, 2001, -0.07),
};
const player = new Athlete(false, true);
player.enableMaterials();
player.anticipate = player.castShadow = true;
const rig = (player.rigging = new RiderRig(player));
const channels = {
  vertices: player.stream,
  acabado: player.appearanceStream,
  segmentos: rig.segment,
  indices: player.geo.index,
};
function present() {
  writes.clear();
  const { start, count } = player.geo.drawRange;
  const faces = Math.max(player.j, start + count);
  for (const [name, attr] of Object.entries(channels)) {
    assert.ok(attr.updateRanges.length <= 1, name);
    buffers.update(attr, name);
    const copy = buffers.get(attr).buffer.data;
    const size = name === 'indices' ? faces : name === 'segmentos' ? player.n : player.n * 7;
    const mismatch = attr.array.subarray(0, size).findIndex((v, i) => v !== copy[i]);
    assert.equal(mismatch, -1, name + ' · primer componente obsoleto ' + mismatch);
  }
}
function normal() {
  player.pose(run, true, cam);
  present();
  assert.ok(rig.base < player.n);
  assert.deepEqual(
    [...writes],
    [
      ['vertices', rig.base * 7],
      ['acabado', rig.base * 7],
    ]
  );
}

player.equip(conjunto('arista'));
player.pose(run, true, cam);
present();
normal();

// La foto prepara los puntos de encuadre y vuelve a posar antes del dibujo.
const sports = Object.assign(Object.create(Sports.prototype), {
  player,
  rig: { cam },
  gates: { mesh: {} },
  shadows: { mesh: {} },
  ghost: { mesh: {} },
  rendering: { gpu: true, rider() {} },
  tracks: { paint() {} },
  powder: { update() {} },
  spray: {},
});
const photo = Object.assign(Object.create(Photo.prototype), {
  app: { run, sports, rig: sports.rig, resort: { prepare() {} }, render: { render: present } },
  compose() {
    assert.equal(rig.upload, player.n);
  },
});
player.equip({ ...conjunto('bruma'), glasses: 'silver', bib: true, pack: false });
photo.draw();
assert.equal(rig.upload, rig.base);
assert.equal(writes.get('vertices'), player.n * 7);
assert.equal(writes.get('acabado'), player.n * 7);
assert.equal(writes.get('indices'), player.j);
normal();
normal();

// Un pase puede consumir sólo un atributo. La selección de manos y tablas
// añade caras al final y debe sobrevivir a otra postura antes del color.
player.equip(conjunto('ritmo'));
player.pose(run, false, cam);
buffers.update(player.stream, 'vertices');
for (let i = 0; i < 12; i++) player.pose(run, false, cam);
present();
assert.equal(writes.get('vertices'), rig.base * 7);
assert.equal(writes.get('acabado'), player.n * 7);
assert.ok(rig.viewFaces > 0);
assert.equal(writes.get('indices'), player.j + rig.viewFaces);
normal();

// En los lotes sin sombra del jugador se vuelven a marcar los índices de
// las partes flexibles. No pueden recortar un cambio de topología pendiente.
player.castShadow = false;
player.equip(conjunto('duna'));
player.pose(run, true, cam);
player.pose(run, true, cam);
assert.ok(rig.faces > 0 && rig.faces < player.j);
present();
assert.equal(writes.get('indices'), player.j);
console.log('Foto y cambio de atuendo · vértices, acabados, segmentos e índices idénticos tras cada envío');
