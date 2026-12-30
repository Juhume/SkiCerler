import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { coleccion, conjunto, seleccion } from '../fuentes/coleccion.js';
import { Equipment } from '../fuentes/equipo.js';

// Proyectar el área del rótulo desde detrás a un píxel por mm. Se comprueba
// la profundidad real con chaqueta y capucha, sin depender de un navegador.
function printArea({ vertices: v, index }, first, label) {
  const width = 248, height = 224;
  const depth = new Float32Array(width * height);
  const mask = new Uint8Array(depth.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 10, b = index[i + 1] * 10, c = index[i + 2] * 10;
    if (Math.max(v[a + 2], v[b + 2], v[c + 2]) <= 0) continue;
    const ax = 1000 * v[a] + width / 2, ay = 1000 * v[a + 1] - 230;
    const bx = 1000 * v[b] + width / 2, by = 1000 * v[b + 1] - 230;
    const cx = 1000 * v[c] + width / 2, cy = 1000 * v[c + 1] - 230;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(width - 1, Math.max(ax, bx, cx));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(height - 1, Math.max(ay, by, cy));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area || x0 > x1 || y0 > y1) continue;
    const ink = i >= first && v[a + 6] < 0.13 && v[a + 7] < 0.14 && v[a + 8] < 0.18;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
      const t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      if (u < 0 || t < 0 || u + t > 1) continue;
      const z = (1 - u - t) * v[a + 2] + u * v[b + 2] + t * v[c + 2];
      const k = x + width * y;
      if (z > depth[k]) {
        depth[k] = z;
        mask[k] = Number(ink);
      }
    }
  }
  const lines = [];
  let previous = -10;
  for (let y = 0; y < height; y++) {
    const pixels = mask.subarray(y * width, (y + 1) * width).reduce((a, b) => a + b, 0);
    if (pixels < 5) continue;
    if (y - previous > 3) lines.push(0);
    lines[lines.length - 1] += pixels;
    previous = y;
  }
  assert.equal(lines.length, 3, label + ' / tres líneas de texto');
  assert.ok(lines.every(n => n > 1200), label + ' / superficie de tinta ' + lines.join(', '));
  assert.ok(lines[2] > lines[0] && lines[0] > lines[1], label + ' / longitud de los renglones');
}

function check(mesh, plain, label) {
  const { count, vertices: v, index, coarse } = mesh;
  const offset = plain?.count ?? 0, first = plain?.index.length ?? 0;
  assert.ok(count < 65535 && v.length === count * 10 && v.every(Number.isFinite), label);
  assert.deepEqual(coarse, [count, index.length], label + ' / también visible a distancia');
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let reflectors = 0;
  for (let k = offset * 10; k < v.length; k += 10) {
    assert.ok(Math.abs(a.fromArray(v, k + 3).length() - 1) < 1e-5, label);
    if (v[k + 9] > 0.25) reflectors++;
  }
  assert.ok(reflectors > 80, label + ' / cintas reflectantes');
  for (let i = first; i < index.length; i += 3) {
    a.fromArray(v, 10 * index[i]);
    b.fromArray(v, 10 * index[i + 1]).sub(a);
    c.fromArray(v, 10 * index[i + 2]).sub(a);
    assert.ok(b.cross(c).lengthSq() > 1e-20, label + ' / triángulo ' + i);
  }
  printArea(mesh, first, label);
  return count - offset;
}

const maxima = [];
for (const [detail, studio, budget] of [[false, false, 800], [true, false, 3000], [true, true, 8500]]) {
  const wardrobe = new Equipment(detail, studio);
  const get = (choice, display) => {
    wardrobe.equip(choice, display);
    return wardrobe.kit.shell;
  };
  let max = 0;
  for (const jacket of ['', ...coleccion.map(s => s.design)]) {
    const choice = seleccion({ ...conjunto(), jacket, pack: true, bib: true });
    assert.equal(choice.pack, false);
    const plainChoice = { ...choice, jacket: jacket || 'arista', bib: false };
    const plain = get(plainChoice), worn = get(choice), alone = get(choice, 'bib');
    const label = (jacket || 'original') + ' / ' + budget;
    assert.notEqual(worn, plain);
    assert.equal(get({ ...choice, pack: true }), worn);
    assert.equal(get(plainChoice), plain);
    const added = check(worn, plain, label);
    assert.equal(added, check(alone, null, label + ' / en percha'));
    max = Math.max(max, added);
  }
  assert.ok(max <= budget, 'Presupuesto del peto ' + max + ' > ' + budget);
  maxima.push(max);
}
console.log('Peto en todas las chaquetas y en percha, tres líneas visibles, máximo ' + maxima.join(' / ') + ' vértices');
