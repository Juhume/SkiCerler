import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { Equipment } from '../fuentes/equipo.js';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { jackets } from '../fuentes/vestuario.js';

const parts = ['shell', 'helmet', 'sleeve', 'arm', 'thigh', 'shin'];
const pair = (key) => key !== 'shell' && key !== 'helmet';
const cost = (kit) => parts.reduce((sum, key) => sum + kit[key].count * (pair(key) ? 2 : 1), 0);
const original = new Equipment().kit;
const shapes = new Map(parts.map((key) => [key, []]));
const A = new Vector3(), B = new Vector3(), C = new Vector3();

function checkMesh(key, part, design, display = false) {
  const title = design + ' / ' + key;
  const { count, vertices: v, index, coarse } = part;
  assert.ok(count < 65535, title);
  assert.equal(v.length, count * 10, title);
  assert.ok(v.every(Number.isFinite), title);
  assert.ok(index.length > 0 && index.length % 3 === 0, title);
  assert.ok(coarse[0] <= count && coarse[1] <= index.length && coarse[1] % 3 === 0, title);
  assert.ok(index.every((id, i) => id < (i < coarse[1] ? coarse[0] : count)), title);

  let lens = 0;
  const positions = [];
  for (let k = 0; k < v.length; k += 10) {
    positions.push(v[k], v[k + 1], v[k + 2]);
    assert.ok(Math.abs(Math.hypot(v[k + 3], v[k + 4], v[k + 5]) - 1) < 1e-5, title);
    if (v[k + 9] < 0) lens++;
  }
  assert.equal(lens > 0, key === 'helmet', title);
  for (let i = 0; i < index.length; i += 3) {
    A.fromArray(v, 10 * index[i]);
    B.fromArray(v, 10 * index[i + 1]).sub(A);
    C.fromArray(v, 10 * index[i + 2]).sub(A);
    assert.ok(B.cross(C).lengthSq() > 1e-20, title + ' tiene un triángulo sin área en ' + i);
  }
  if (display) return;

  // Un cambio de pigmento a igualdad de geometría no basta para una colección.
  const others = shapes.get(key);
  for (const previous of others)
    assert.ok(previous.length !== positions.length || positions.some((v, i) => previous[i] !== v), title);
  others.push(positions);
}

// Las prendas se aplican en el mismo orden por ambas rutas. Comprobar el
// reflejo de izquierda a derecha y las dos densidades de la malla.
const cpu = new Athlete(false, true), gpu = new Athlete(false, true);
cpu.enableMaterials();
gpu.enableMaterials();
gpu.rigging = new RiderRig(gpu);
const at = new Vector3(0.23, 1.05, 0.13), right = new Vector3(1, 0, 0);
const up = new Vector3(0, 0.8, -0.6), back = new Vector3(0, 0.6, 0.8);
function verifyRig(kit, filter, compact) {
  for (const b of [cpu, gpu]) {
    b.reset();
    b.filter = filter;
    b.compact = compact;
    for (const key of parts)
      for (const sign of pair(key) ? [-1, 1] : [1]) kit[key].apply(b, at, right, up, back, sign);
    b.done();
  }
  assert.equal(cpu.n, gpu.n);
  assert.equal(cpu.j, gpu.j);
  assert.deepEqual(cpu.index.subarray(0, cpu.j), gpu.index.subarray(0, gpu.j));
  const { segment, matrices, origin } = gpu.rigging;
  for (let i = 0; i < cpu.n; i++) {
    const k = 7 * i, j = 16 * segment.array[i];
    for (let axis = 0; axis < 3; axis++) {
      const row = j + axis;
      const pos = origin.getComponent(axis) + matrices[row + 12] +
        matrices[row] * gpu.data[k] + matrices[row + 4] * gpu.data[k + 1] + matrices[row + 8] * gpu.data[k + 2];
      assert.ok(Math.abs(pos - cpu.data[k + axis]) < 1e-6);
      assert.equal(cpu.data[k + 3 + axis], gpu.data[k + 3 + axis]);
    }
    assert.equal(cpu.appearance[k + 3], gpu.appearance[k + 3]);
  }
}

// Los bordes de la articulación se han de tocar con la misma normal,
// incluso al transformar la manga y la pernera desde bases distintas.
function continuous(top, bottom, root, joint, tip) {
  const points = new Map();
  let matches = 0;
  function edge(part, start, end) {
    const up = end.clone().sub(start).normalize();
    const back = new Vector3(1, 0, 0).cross(up).normalize();
    const right = up.clone().cross(back);
    const v = part.vertices;
    const direction = k => right.clone().multiplyScalar(v[k]).addScaledVector(up, v[k + 1]).addScaledVector(back, v[k + 2]);
    for (let k = 0; k < v.length; k += 10) {
      const p = direction(k).add(start);
      if (p.distanceToSquared(joint) > 0.13 ** 2) continue;
      const key = p.toArray().map(x => Math.round(x * 1e5)).join(',');
      const normal = direction(k + 3);
      if (part === top) points.set(key, normal);
      else if (points.has(key)) {
        assert.ok(points.get(key).dot(normal) > 0.99999, 'Cambio de normal en la articulación');
        matches++;
      }
    }
  }
  edge(top, joint, root);
  edge(bottom, tip, joint);
  assert.ok(matches >= 32, 'Contorno discontinuo entre huesos');
}

function testWardrobe(detail, studio = false) {
  const wardrobe = new Equipment(detail, studio);
  let largest = 0;
  for (const style of coleccion) {
    const choice = conjunto(style.design);
    wardrobe.equip({ ...choice, pack: false });
    const plain = wardrobe.kit;
    for (const key of parts) checkMesh(key, plain[key], style.design);
    verifyRig(plain, style.filter, true);
    verifyRig(plain, style.filter, false);
    wardrobe.equip({ ...choice, pack: true });
    const loaded = wardrobe.kit;
    assert.notEqual(plain.shell, loaded.shell);
    for (const key of parts.slice(1)) assert.equal(loaded[key], plain[key]);
    checkMesh('shell', loaded.shell, style.design + ' con mochila');
    verifyRig(loaded, style.filter, true);
    verifyRig(loaded, style.filter, false);
    // La vista de producto debe retirar cabeza y pelvis, y conservar
    // el resto de accesorios de la combinación guardada.
    wardrobe.equip({ ...choice, pack: true }, 'jacket');
    const onRack = wardrobe.kit;
    checkMesh('shell', onRack.shell, style.design + ' en percha', true);
    checkMesh('sleeve', onRack.sleeve, style.design + ' en percha', true);
    checkMesh('arm', onRack.arm, style.design + ' en percha', true);
    assert.notEqual(onRack.shell, loaded.shell);
    assert.equal(onRack.helmet, loaded.helmet);
    wardrobe.equip({ ...choice, pack: true }, 'pants');
    const trousers = wardrobe.kit;
    checkMesh('thigh', trousers.thigh, style.design + ' en percha', true);
    checkMesh('shin', trousers.shin, style.design + ' en percha', true);
    assert.notEqual(trousers.thigh, loaded.thigh);
    assert.equal(trousers.shell, loaded.shell);
    if (studio) {
      continuous(onRack.sleeve, onRack.arm,
        new Vector3(0.188, 0.502, 0), new Vector3(0.278, 0.208, 0.01), new Vector3(0.325, -0.058, -0.11));
      continuous(trousers.thigh, trousers.shin,
        new Vector3(0.098, 0.89, 0), new Vector3(0.14, 0.45, -0.083), new Vector3(0.15, 0, 0));
    }
    wardrobe.equip({ ...choice, pack: true }, 'helmet');
    const product = wardrobe.kit;
    checkMesh('helmet', product.helmet, style.design + ' en percha', true);
    assert.notEqual(product.helmet, loaded.helmet);
    assert.equal(product.shell, loaded.shell);
    verifyRig(product, style.filter, false);
    wardrobe.equip(choice);
    assert.equal(wardrobe.kit.shell, style.pack ? loaded.shell : plain.shell);
  }

  // Comprobar el coste de las combinaciones, incluido mezclar una pieza
  // inicial con las nuevas. La percha no debe duplicar modelos por hacer esto.
  const ids = ['', ...coleccion.map((s) => s.design)];
  const saved = new Map();
  for (const id of ids) {
    wardrobe.equip({ ...conjunto(id), pack: true });
    saved.set(id, wardrobe.kit);
  }
  for (const jacket of ids) for (const pants of ids) for (const helmet of ids) {
    wardrobe.equip({ ...conjunto(), jacket, pants, helmet, pack: true });
    const { kit } = wardrobe;
    for (const key of ['shell', 'sleeve', 'arm']) assert.equal(kit[key], saved.get(jacket)[key]);
    for (const key of ['thigh', 'shin']) assert.equal(kit[key], saved.get(pants)[key]);
    assert.equal(kit.helmet, saved.get(helmet).helmet);
    largest = Math.max(largest, cost(kit));
  }
  assert.ok(largest <= (studio ? 51000 : detail ? 26000 : cost(original) + 2000), 'Coste de la indumentaria');

  // El visitante conserva su propia chaqueta y el kit inicial se puede
  // recuperar tras visitar todos los modelos.
  for (let i = 0; i < jackets.length; i++) {
    wardrobe.dress(i, true);
    assert.notEqual(wardrobe.kit.shell, original.shell);
    assert.ok(wardrobe.kit.shell.count > 0);
  }
  wardrobe.equip(conjunto());
  for (const key of parts) assert.equal(wardrobe.kit[key], original[key]);
  return largest;
}

const low = testWardrobe(false);
const high = testWardrobe(true);
const studio = testWardrobe(true, true);
assert.ok(studio > high && high > low);
console.log(coleccion.length + ' estilos de ropa, CPU y articulaciones, máximo ' + [low, high, studio].join(' / ') + ' vértices');
