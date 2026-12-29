import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { Probador } from '../fuentes/probador.js';
import { Maniqui } from '../fuentes/maniqui.js';
import { Equipment } from '../fuentes/equipo.js';
import { coleccion, conjunto, piezas } from '../fuentes/coleccion.js';
import { gafas } from '../fuentes/gafas.js';

// Con node --expose-gc se comprueba también la memoria que permanece viva.
// Sin red ni temporizadores reales. Una promesa puede seguir pendiente
// después de quitar el origen, o completarse en orden inverso.
const pending = [],
  writes = [],
  frames = new Map();
let serial = 0,
  raster = 0;
globalThis.requestAnimationFrame = (fn) => {
  frames.set(++serial, fn);
  return serial;
};
globalThis.cancelAnimationFrame = (id) => frames.delete(id);
globalThis.Image = class {
  naturalWidth = 1080;
  naturalHeight = 576;
  decode() {
    return new Promise((ok, fail) => pending.push({ ok, fail, image: this }));
  }
  removeAttribute(name) {
    assert.equal(name, 'src');
    this.src = null;
  }
};
const context = {
  drawImage(sheet, x, y, w, h) {
    assert.deepEqual([w, h], [360, 288]);
    writes.push([sheet.src, x / w, y / h]);
  },
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  putImageData({ data }) {
    assert.ok(data.some((v, i) => i % 4 === 3 && v > 0));
    raster++;
  },
};
function canvas() {
  return {
    setAttribute() {},
    getContext: () => context,
    replaceWith(other) {
      this.button.canvas = other;
      other.button = this.button;
    },
  };
}
globalThis.document = { createElement: canvas };
const categories = ['all', ...Object.keys(piezas), 'glasses'];
function wardrobe() {
  const buttons = coleccion.map(({ design }) => {
    const button = {
      dataset: { design },
      canvas: canvas(),
      querySelector() {
        return this.canvas;
      },
    };
    button.canvas.button = button;
    return button;
  });
  return Object.assign(Object.create(Probador.prototype), {
    panel: {
      querySelectorAll: () => buttons,
      replaceChildren() {
        buttons.length = 0;
      },
      classList: { remove() {} },
      dataset: {},
    },
    app: { data: { wardrobe: Object.fromEntries(categories.map((p) => [p, p])) } },
    observer: { disconnect() {} },
    cancel: new AbortController(),
    rack: new Map(),
    canvas: canvas(),
    choose(piece) {
      this.piece = piece;
      buttons.forEach(
        (b, i) => (b.dataset.design = piece === 'glasses' ? gafas[i].id : coleccion[i].design)
      );
      return this.samples();
    },
  });
}
function flush() {
  while (frames.size) {
    const [id, fn] = frames.entries().next().value;
    frames.delete(id);
    fn();
  }
}
async function collect() {
  for (let i = 0; i < 3; i++) {
    await setImmediate();
    globalThis.gc?.();
  }
}
async function closePending(render) {
  const w = wardrobe();
  w.model = new Maniqui(render);
  w.mockup = new Maniqui(null, false);
  const refs = [w, w.model, w.model.body.data.buffer, w.mockup, w.canvas].map((v) => new WeakRef(v));
  let settled = false;
  w.choose('all').then(() => (settled = true));
  w.dispose();
  w.dispose();
  assert.ok(w.closed && !w.model && !w.mockup && !w.canvas && !w.rack.size);
  await setImmediate();
  assert.ok(settled, 'El cierre sigue pendiente de la imagen');
  return refs;
}
for (const render of [null, { gpu: {}, u: {}, compact: true }]) {
  const refs = await closePending(render);
  await collect();
  if (globalThis.gc)
    assert.ok(
      refs.every((r) => !r.deref()),
      'El panel cerrado aún retiene objetos'
    );
  const late = pending.shift();
  assert.equal(late.image.src, null);
  late.fail(Error('Cancelada'));
}

// Una pérdida puede ocurrir después de solicitar el dibujo, o antes de él.
const stopped = wardrobe();
Object.defineProperty(stopped.canvas, 'clientWidth', {
  get() {
    assert.fail('Se intentó pintar sin contexto');
  },
});
stopped.draw();
stopped.app.contextLost = true;
flush();
stopped.draw();
assert.equal(frames.size, 0);
stopped.dispose();

const w = wardrobe();
const jobs = ['all', 'boots', 'helmet', 'all', 'helmet', 'boots'].map((p) => w.choose(p));
for (const task of pending.splice(0).reverse()) task.ok();
await Promise.all(jobs);
assert.deepEqual(
  writes,
  Array.from({ length: 6 }, (_, i) => ['boots', i % 3, Math.floor(i / 3)])
);
for (const p of ['helmet', 'glasses']) {
  const job = w.choose(p);
  pending.shift().ok();
  await job;
}
assert.equal(w.rack.size, 12);
assert.ok(!w.rack.has('boots-arista'));
await w.choose('helmet');
assert.equal(pending.length, 0);
const missing = w.choose('boots');
pending.shift().fail(Error('Sin red'));
await missing;
assert.equal(frames.size, 1);
await w.choose('helmet');
assert.equal(frames.size, 0);
w.dispose();

// Los 54 recortes también se pueden volver a crear con el rasterizador.
const offline = wardrobe();
offline.app.data.wardrobe = {};
for (const piece of categories) {
  await offline.choose(piece);
  flush();
  assert.ok(offline.rack.size <= 12);
  for (const button of offline.panel.querySelectorAll()) {
    assert.equal(offline.rack.get(piece + '-' + button.dataset.design), button.canvas);
  }
}
assert.equal(raster, 54);
offline.dispose();
assert.equal(frames.size, 0);
console.log('Probador · cancelación, dos categorías recientes y 54 miniaturas de software');

// El barrido excede el presupuesto. Volver a una pieza expulsada recupera
// todos sus detalles, sin reconstruir el lote del jugador ni el más reciente.
const original = conjunto('arista');
const active = new Equipment(true);
active.equip(original);
const track = active.kit;
const study = new Equipment(true, true);
study.equip(original, 'all');
const first = study.kit.shell;
const stock = [];
function record(part) {
  if (part !== first)
    stock.push({ ref: new WeakRef(part), bytes: part.vertices.byteLength + part.index.byteLength });
}
async function budget(mib) {
  if (!globalThis.gc) return;
  await collect();
  const live = stock.reduce((total, { ref, bytes }) => total + (ref.deref() ? bytes : 0), 0);
  assert.ok(live <= mib * 1024 ** 2, live + ' B de prendas para ' + mib + ' MiB');
}
for (const { design } of coleccion) {
  const choice = conjunto(design);
  study.equip(choice, 'all');
  Object.values(study.kit).forEach(record);
  study.equip({ ...choice, skis: '' }, 'all');
  record(study.kit.boot);
  study.equip(choice, 'jacket');
  record(study.kit.shell);
}
await budget(24);
const recent = study.kit.shell;
study.equip(original, 'all');
const rebuilt = study.kit.shell;
assert.ok(first !== rebuilt);
assert.deepEqual(rebuilt.vertices, first.vertices);
assert.deepEqual(rebuilt.index, first.index);
const mannequin = new Maniqui(null);
const target = { width: 64, height: 64, getContext: () => context };
mannequin.paint(target, original, 'closure', 161, 6, 1, false, 0, false, 0.6);
const moving = new WeakRef(mannequin.latch.moving.vertices.buffer);
assert.notEqual(moving.deref(), mannequin.latch.source.vertices.buffer);
mannequin.paint(target, original, 'gloves', 161, 6);
assert.ok(!mannequin.latch.source && !mannequin.latch.moving);
await budget(12);
if (globalThis.gc) assert.equal(moving.deref(), undefined, 'Sigue viva la copia animada de la bota');
mannequin.dispose();
await budget(6);
study.equip(conjunto(coleccion.at(-1).design), 'jacket');
assert.ok(study.kit.shell === recent);
active.equip(original);
for (const key of Object.keys(track)) assert.ok(track[key] === active.kit[key], key);
console.log('Estudio · reconstrucción sin pérdidas, última prenda y equipo de pista conservados');
