// Guantes, mangas, perneras, botas y bastones se modelan una vez y la pieza
// izquierda es la derecha reflejada. Los nombres y los emblemas se leían en un
// espejo en la mitad del equipo. Cada uno debe leerse visto desde fuera.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Equipment } from '../fuentes/equipo.js';
import { emblema, modelo } from '../fuentes/coleccion.js';
import { letter } from '../fuentes/tablas.js';

const designs = ['arista', 'umbra', 'orbita', 'bruma', 'ritmo', 'duna'];
const pieces = ['shin', 'thigh', 'sleeve', 'arm', 'cuff', 'glove', 'boot', 'pole'];
const kit = (id) => ({
  jacket: id,
  pants: id,
  helmet: id,
  gloves: id,
  skis: id,
  boots: id,
  poles: id,
  glasses: '',
  pack: false,
  bib: false,
});
// La pieza tal como se escribe para un lado.
function side(part, sign) {
  const v = new Float32Array(part.vertices.length);
  for (const [first, values] of part.layers(sign)) v.set(values, 10 * first);
  return v;
}
const at = (v, i) => new Vector3().fromArray(v, 10 * i);

// Derecha y arriba del dibujo, medidas sobre sus propias caras.
function axes(corner, n, design, brand, sewn) {
  const right = new Vector3(),
    up = new Vector3();
  const faces = emblema(design);
  // En los guantes de detalle cada cara de cuatro lados es una malla de 4 × 4.
  const cells = (f) => (f.length === 4 && sewn ? 16 : f.length);
  if (n === faces.reduce((sum, f) => sum + cells(f), 0)) {
    // Ajuste lineal a las coordenadas del emblema.
    const mean = [0, 1].map((axis) =>
      faces.flat().reduce((sum, p) => sum + p[axis] / faces.flat().length, 0)
    );
    let start = 0;
    for (const face of faces) {
      const size = cells(face);
      face.forEach(([u, v], i) => {
        const k = size === 16 ? [0, 3, 15, 12] : [0, 1, 2, 3];
        const p = corner((i) => start + k[i], i, face.length);
        right.addScaledVector(p, u - mean[0]);
        up.addScaledVector(p, v - mean[1]);
      });
      start += size;
    }
    return { kind: 'emblema', right, up };
  }
  // Trazos de cuatro esquinas: alto a la izquierda, bajo a la izquierda,
  // bajo a la derecha y alto a la derecha.
  const strokes = [...brand.toUpperCase()].reduce((sum, g) => sum + letter(g).length, 0);
  assert.ok(n % 4 === 0 && n / 4 >= strokes, `impresión desconocida de ${n} vértices`);
  for (let i = 0; i < n; i += 4) {
    const p = (k) => corner((j) => i + j, k, 4);
    right.add(p(3)).sub(p(0));
    up.add(p(0)).sub(p(1));
  }
  return { kind: 'nombre', right, up };
}

let names = 0,
  emblems = 0;
for (const detail of [false, true])
  for (const id of designs) {
    const gear = new Equipment(detail);
    gear.equip(kit(id));
    const { design, brand } = modelo(id, detail);
    for (const piece of pieces) {
      const part = gear.kit[piece];
      for (const [first, values] of part.prints ?? []) {
        const n = values.length / 10;
        const centre = new Vector3();
        for (let i = 0; i < n; i++) centre.addScaledVector(at(part.vertices, first + i), 1 / n);
        // Hacia fuera: desde el centro de la pieza a esa altura.
        const inside = new Vector3();
        let near = 0;
        for (let reach = 0.02; near < 8; reach *= 2) {
          inside.set(0, (near = 0), 0);
          for (let i = 0; i < part.count; i++) {
            if ((i >= first && i < first + n) || Math.abs(part.vertices[10 * i + 1] - centre.y) > reach)
              continue;
            inside.add(at(part.vertices, i));
            near++;
          }
        }
        const out = centre.clone().sub(inside.divideScalar(near));
        for (const sign of [1, -1]) {
          const v = side(part, sign);
          const seen = (i) => {
            const p = at(v, first + i);
            p.x *= sign;
            return p;
          };
          // Vueltas, las esquinas de cada cara van en orden contrario.
          const corner = (index, i, size) => seen(index(sign > 0 ? i : size - 1 - i));
          const { kind, right, up } = axes(
            corner,
            n,
            design,
            brand,
            detail && (piece === 'glove' || piece === 'cuff')
          );
          const towards = out.clone();
          towards.x *= sign;
          assert.ok(
            right.cross(up).dot(towards) > 0,
            `${id} ${piece} ${sign > 0 ? 'derecha' : 'izquierda'}: ${kind} en espejo`
          );
          if (kind === 'nombre') names++;
          else emblems++;
        }
      }
      // Fuera de lo impreso, las dos piezas son la misma.
      const left = side(part, -1),
        printed = new Set(
          (part.prints ?? []).flatMap(([a, v]) => Array.from({ length: v.length / 10 }, (_, i) => a + i))
        );
      for (let i = 0; i < part.count; i++)
        if (!printed.has(i)) assert.ok(at(left, i).equals(at(part.vertices, i)));
    }
  }
assert.ok(names > 30 && emblems > 190, `${names} nombres y ${emblems} emblemas`);
console.log(`Pares · ${names} nombres y ${emblems} emblemas se leen en las dos piezas`);
