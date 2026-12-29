import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { Cierre } from '../fuentes/cierres.js';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { Equipment } from '../fuentes/equipo.js';

// Apertura de las palancas, de abajo arriba. Órbita tiene dos brazos
// y un rodillo solidarios con un mismo eje. Bruma libera primero el dial.
const opening = {
  arista: [58, 58, 68],
  bruma: [-123, 68, 68],
  umbra: [58, 58, 68, 68],
  ritmo: [58, 58, 68],
  duna: [52, 52, 52, 68, 68],
  orbita: [-68, -68, -68],
};
const rad = Math.PI / 180;
const near = (x, y, error = 1e-7) => assert.ok(Math.abs(x - y) < error, x + ' ≠ ' + y);
const p = new Vector3(), q = new Vector3(), cross = new Vector3();
const rotation = new Matrix4();
const latch = new Cierre();
const studio = new Equipment(true, true);
const regular = [new Equipment(), new Equipment(true)];
let ranges = 0, moved = 0;

// Buscar sobre la propia malla las dos cabezas fijas del pasador. En la
// rueda, buscar el labio circular de la cuna que rodea al eje de salida.
function anchor(part, owner, joint) {
  const { pivot, axis, travel } = joint;
  let left = false, right = false, ring = 0;
  for (let i = part.coarse[0]; i < part.count; i++) {
    if (owner[i]) continue;
    p.fromArray(part.vertices, 10 * i).sub(pivot);
    const axial = p.dot(axis);
    const radius = p.cross(axis).length();
    if (radius < 0.004) {
      if (axial > 0.008 && axial < 0.02) right = true;
      if (axial < -0.008 && axial > -0.02) left = true;
    }
    if (Math.abs(axial) < 0.002 && radius > 0.022 && radius < 0.026) ring++;
  }
  assert.ok(travel ? ring >= 32 : left && right, 'El eje no coincide con su anclaje fijo');
}

function inspect(part, design) {
  const { fasteners, vertices, index, count } = part;
  assert.equal(fasteners.length, opening[design].length);
  const owner = new Uint8Array(count);
  const seen = new Uint8Array(count);
  for (const [j, joint] of fasteners.entries()) {
    const { first, end, pivot, axis } = joint;
    assert.ok(Number.isInteger(first) && Number.isInteger(end));
    assert.ok(first >= part.coarse[0] && first < end && end <= count);
    assert.ok(!owner.subarray(first, end).some(Boolean), 'Dos movimientos sobre el mismo vértice');
    owner.fill(j + 1, first, end);
    near(axis.length(), 1);
    assert.ok(pivot.x > 0.04 && pivot.x < 0.08 && pivot.y > 0.08 && pivot.y < 0.24);
    assert.ok(pivot.z > -0.15 && pivot.z < 0.02);
    ranges++;
    moved += end - first;
  }
  for (let k = 0; k < index.length; k += 3) {
    const a = index[k], b = index[k + 1], c = index[k + 2];
    assert.ok(a < count && b < count && c < count);
    assert.ok(owner[a] === owner[b] && owner[a] === owner[c], 'Triángulo estirado entre dos piezas');
    seen[a] = seen[b] = seen[c] = 1;
  }
  return [...fasteners].sort((a, b) => a.pivot.y - b.pivot.y).map((joint, i) => {
    const { first, end, pivot, axis, angle, travel } = joint;
    near(angle, opening[design][i] * rad);
    near(travel, design === 'bruma' && i === 0 ? 0.0038 : 0);
    if (travel) near(axis.distanceTo(new Vector3(0.8, 0.6, 0)), 0);
    else assert.ok(axis.y > 0.75 && Math.abs(axis.x) < 1e-6);
    if (design === 'orbita') {
      near(pivot.distanceTo(fasteners[0].pivot), 0);
      near(axis.distanceTo(fasteners[0].axis), 0);
    }
    anchor(part, owner, joint);
    let radius = 0, back = Infinity, tip;
    for (let k = first; k < end; k++) {
      assert.ok(seen[k]);
      p.fromArray(vertices, 10 * k).sub(pivot);
      back = Math.min(back, p.dot(axis));
      const r = p.cross(axis).length();
      if (r > radius) { radius = r; tip = k; }
    }
    assert.ok(radius > (travel ? 0.024 : 0.032));
    if (travel) {
      // La carcasa debe dejar sitio a toda la corona estriada incluso
      // antes de extraerla. La cuna fija se monta después de la horma.
      for (let k = 0; k < part.coarse[0]; k++) {
        p.fromArray(vertices, 10 * k).sub(pivot);
        const depth = p.dot(axis);
        if (p.cross(axis).length() < radius) assert.ok(depth < back, 'El dial roza la carcasa');
      }
    }
    return { ...joint, tip };
  });
}

// Medir el ángulo firmado en la punta, sin usar la curva de animación.
// La misma rotación debe explicar el resto de la pieza y todas sus normales.
function measure(before, after, joints, amount) {
  const src = before.vertices, dest = after.vertices;
  let fixed = 0;
  for (const { first, end } of [...before.fasteners].sort((a, b) => a.first - b.first)) {
    assert.deepEqual(dest.subarray(fixed, 10 * first), src.subarray(fixed, 10 * first));
    fixed = 10 * end;
  }
  assert.deepEqual(dest.subarray(fixed), src.subarray(fixed));
  for (const { first, end, pivot, axis, angle, travel, tip } of joints) {
    p.fromArray(src, 10 * tip).sub(pivot);
    q.fromArray(dest, 10 * tip).sub(pivot);
    const lift = q.dot(axis) - p.dot(axis);
    p.addScaledVector(axis, -p.dot(axis));
    q.addScaledVector(axis, -q.dot(axis));
    const turn = Math.atan2(cross.crossVectors(p, q).dot(axis), p.dot(q));
    const fraction = turn / angle;
    assert.ok(fraction >= -1e-6 && fraction <= 1 + 1e-6);
    if (amount === 1) near(turn, angle, 1e-6);
    if (amount === 0.5) assert.ok(fraction > 0 && fraction < 1);
    if (amount === 0.24) {
      if (pivot.y > 0.16) assert.ok(fraction > 0);
      else near(turn, 0);
    }
    if (travel && amount === 0.34) {
      assert.ok(lift > 0 && lift < travel);
      near(turn, 0);
    } else near(lift, amount >= 0.5 ? travel : 0);
    rotation.makeRotationAxis(axis, turn);
    for (let k = 10 * first; k < 10 * end; k += 10) {
      p.fromArray(src, k).sub(pivot);
      if (!travel && amount === 1 && cross.crossVectors(p, axis).length() > 0.024)
        assert.ok(dest[k] > src[k] + 0.005, 'La palanca debe abrirse hacia el exterior del pie');
      p.applyMatrix4(rotation).add(pivot).addScaledVector(axis, lift);
      near(p.distanceTo(q.fromArray(dest, k)), 0);
      p.fromArray(src, k + 3).applyMatrix4(rotation);
      near(q.fromArray(dest, k + 3).length(), 1, 1e-6);
      near(p.distanceTo(q), 0, 1e-6);
      for (let a = 6; a < 10; a++) assert.equal(dest[k + a], src[k + a]);
    }
  }
}

assert.equal(coleccion.length, Object.keys(opening).length);
for (const { design } of coleccion) {
  const choice = conjunto(design);
  studio.equip(choice, 'closure');
  const boot = studio.kit.boot;
  const original = boot.vertices.slice();
  const joints = inspect(boot, design);
  const half = latch.open(boot, 0.5).vertices.slice();
  for (const amount of [0.24, 0.34, 0.5, 1]) {
    const posed = latch.open(boot, amount);
    assert.notEqual(posed.vertices, boot.vertices);
    assert.equal(posed.count, boot.count);
    assert.equal(posed.index, boot.index);
    measure(boot, posed, joints, amount);
  }
  // Tomar copias porque el probador reutiliza su búfer de trabajo.
  const full = latch.open(boot, 1).vertices.slice();
  for (let repeat = 0; repeat < 3; repeat++) {
    for (const amount of [0.72, 0.11, 0.96]) latch.open(boot, amount);
    assert.deepEqual(latch.open(boot, 0.5).vertices, half);
    assert.deepEqual(latch.open(boot, 0).vertices, original);
    assert.deepEqual(latch.open(boot, 1).vertices, full);
  }
  // Cambiar de vista con la palanca abierta no altera el par compartido.
  for (const display of ['boots', null, 'closure']) {
    studio.equip(choice, display);
    assert.deepEqual(studio.kit.boot.vertices, original);
  }
  for (const kit of regular) {
    for (const skis of [design, '']) {
      kit.equip({ boots: design, skis });
      const fixed = kit.kit.boot;
      assert.ok(!('fasteners' in fixed));
      assert.equal(latch.open(fixed, 1), fixed);
    }
  }
}
studio.equip(conjunto(), 'closure');
assert.equal(latch.open(studio.kit.boot, 1), studio.kit.boot);
console.log(coleccion.length + ' botas, ' + ranges + ' grupos y ' + moved + ' vértices móviles sin deriva.');
