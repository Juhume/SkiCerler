import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { coleccion, conjunto, seleccion } from '../fuentes/coleccion.js';
import { Equipment } from '../fuentes/equipo.js';

// Proyectar el área del rótulo desde detrás a un píxel por mm. Se comprueba
// la profundidad real con chaqueta y capucha, sin depender de un navegador.
// Cada píxel visible se clasifica como tinta, rojo de la señal, cinta
// reflectante o tela, y luego se agrupan las manchas conexas.
const TELA = 0, TINTA = 1, ROJO = 2, CINTA = 3;
function project({ vertices: v, index }, first) {
  const width = 248, height = 300, bottom = 200;
  const depth = new Float32Array(width * height).fill(-Infinity);
  const mask = new Uint8Array(depth.length);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 10, b = index[i + 1] * 10, c = index[i + 2] * 10;
    if (Math.max(v[a + 2], v[b + 2], v[c + 2]) <= 0) continue;
    const ax = 1000 * v[a] + width / 2, ay = 1000 * v[a + 1] - bottom;
    const bx = 1000 * v[b] + width / 2, by = 1000 * v[b + 1] - bottom;
    const cx = 1000 * v[c] + width / 2, cy = 1000 * v[c + 1] - bottom;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(width - 1, Math.max(ax, bx, cx));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(height - 1, Math.max(ay, by, cy));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area || x0 > x1 || y0 > y1) continue;
    const [r, g, bl, shine] = [6, 7, 8, 9].map(k => v[a + k]);
    const kind = i < first ? TELA : shine > 0.25 ? CINTA : r < 0.13 && g < 0.14 && bl < 0.18 ? TINTA
      : r > 0.4 && g < 0.2 && bl < 0.2 ? ROJO : TELA;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
      const t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      if (u < 0 || t < 0 || u + t > 1) continue;
      const z = (1 - u - t) * v[a + 2] + u * v[b + 2] + t * v[c + 2];
      const k = x + width * y;
      if (z > depth[k]) {
        depth[k] = z;
        mask[k] = kind;
      }
    }
  }
  // Manchas de un tipo unidas por lado o esquina, con su caja. Se ignoran
  // las motas de menos de 20 píxeles que deja el muestreo en los bordes.
  function blobs(kind) {
    const seen = new Uint8Array(mask.length), found = [];
    for (let k = 0; k < mask.length; k++) {
      if (mask[k] !== kind || seen[k]) continue;
      const box = { x0: width, x1: -1, y0: height, y1: -1, n: 0 }, stack = [k];
      seen[k] = 1;
      while (stack.length) {
        const j = stack.pop(), x = j % width, y = (j - x) / width;
        box.n++;
        box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
        box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy, q = X + width * Y;
          if (X < 0 || Y < 0 || X >= width || Y >= height || seen[q] || mask[q] !== kind) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
      if (box.n >= 20) found.push({ ...box, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 });
    }
    return found;
  }
  const row = (kind, y) => mask.subarray(y * width, (y + 1) * width).reduce((n, m) => n + (m === kind), 0);
  return { blobs, row };
}

// La señal es un triángulo rojo de una pieza, con el vértice arriba y la
// exclamación dentro. Debajo, «NO SÉ» sobre «FRENAR»: diez letras macizas,
// sin puentes de plantilla, y la tilde encima de la E. Nada toca la cinta.
function printArea(mesh, first, label) {
  const { blobs, row } = project(mesh, first);
  const red = blobs(ROJO);
  assert.equal(red.length, 1, label + ' / señal de una pieza');
  const [sign] = red;
  assert.ok(sign.y1 - sign.y0 > 55 && sign.x1 - sign.x0 > 60, label + ' / tamaño de la señal');
  assert.ok(row(ROJO, sign.y0 + 2) > 3 * row(ROJO, sign.y1 - 2), label + ' / vértice arriba');
  const inside = b => b.x0 >= sign.x0 && b.x1 <= sign.x1 && b.y0 >= sign.y0 && b.y1 <= sign.y1;
  const ink = blobs(TINTA), bang = ink.filter(inside).sort((a, b) => a.y - b.y);
  assert.equal(bang.length, 2, label + ' / exclamación');
  assert.ok(bang[0].y1 < bang[1].y0 && bang[1].n > bang[0].n, label + ' / punto bajo el trazo');
  // Agrupar las letras por altura: los renglones se inclinan algo con la
  // espalda, pero entre uno y otro hay más de un cuerpo de letra.
  const lines = [];
  for (const b of ink.filter(b => !inside(b)).sort((a, b) => a.y - b.y)) {
    const line = lines.at(-1);
    if (line && b.y - line.at(-1).y < 12) line.push(b);
    else lines.push([b]);
  }
  assert.deepEqual(lines.map(l => l.length), [6, 4, 1], label + ' / FRENAR, NO SÉ y la tilde');
  const [frenar, nose, [tilde]] = lines;
  assert.ok([...frenar, ...nose].every(b => b.n > 400), label + ' / letras macizas');
  const left = l => Math.min(...l.map(b => b.x0)), right = l => Math.max(...l.map(b => b.x1));
  assert.ok(right(frenar) - left(frenar) > right(nose) - left(nose) + 30, label + ' / longitud de los renglones');
  const e = nose.reduce((a, b) => b.x > a.x ? b : a);
  assert.ok(tilde.x > e.x0 && tilde.x < e.x1 && tilde.y0 > e.y1, label + ' / tilde sobre la E');
  assert.ok(sign.y0 > tilde.y1 && Math.abs(sign.x - (left(frenar) + right(frenar)) / 2) < 8,
    label + ' / señal centrada sobre el texto');
  const low = Math.min(...frenar.map(b => b.y0));
  for (let y = low - 4; y <= Math.max(...nose.map(b => b.y1)); y++) {
    assert.equal(row(CINTA, y), 0, label + ' / el texto no pisa la cinta');
  }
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
  assert.ok(reflectors >= 80, label + ' / cintas reflectantes');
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
console.log('Peto en todas las chaquetas y en percha, señal y «NO SÉ FRENAR» visibles, máximo ' + maxima.join(' / ') + ' vértices');
