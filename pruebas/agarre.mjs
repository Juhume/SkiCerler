import assert from 'node:assert/strict';
import { Box3, Matrix4, Ray, Vector3 } from 'three';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { Equipment } from '../fuentes/equipo.js';

// node pruebas/agarre.mjs --completa recorre el catálogo cruzado, mide cada
// grado en los dedos y añade ocho posiciones intermedias de muñeca.
// Las medidas son milímetros, en la base de la mano derecha. La izquierda
// refleja juntas las tres piezas. En «grip» se usan las mallas cerradas de
// pista sin construir el resto del equipo ni colgar la cinta de exposición.
const full = process.argv.includes('--completa');
// La ruta rápida incluye la cinta inicial, la ancha de apertura rápida
// y las cintas normal y retro. Probar también el puño ancho de Ritmo.
const ids = coleccion.map(({ design }) => design);
const models = full ? ids : ['arista', 'bruma', 'ritmo'];
const poles = ['', ...(full ? ids : ['arista', 'bruma', 'duna'])];
const fingers = [-36.5, -11.3, 14.4, 40.5]; // Del meñique al índice.
const angles = full ? [0.06, 0.12, 0.18, 0.24, 0.3, 0.359] : [0.24, 0.359];
const turns = [0, ...angles.flatMap(t => [-t, t])];
const origin = new Vector3();
const tip = new Vector3(0, -1.24, 0); // El montaje recibe los huesos en metros.
const ray = new Ray(), hit = new Vector3();

function triangles(mesh, transform, strap = false) {
  const offset = strap ? mesh.coarse[0] : 0;
  const vertices = Array.from({ length: mesh.count - offset }, (_, i) => {
    const p = new Vector3().fromArray(mesh.vertices, (offset + i) * 10).multiplyScalar(1000);
    return transform ? p.applyMatrix4(transform) : p;
  });
  const result = [];
  const { index } = mesh;
  for (let k = strap ? mesh.coarse[1] : 0; k < index.length; k += 3) {
    const a = vertices[index[k] - offset], b = vertices[index[k + 1] - offset], c = vertices[index[k + 2] - offset];
    const box = new Box3().setFromPoints([a, b, c]);
    // Tras el corte de detalle del bastón también hay letras en el tubo.
    if (strap && box.distanceToPoint(origin) > 160) continue;
    result.push({ a, b, c, box });
  }
  assert.ok(result.length);
  if (strap && !transform) {
    // Comprobar que hay un bucle bajo la mano. No bastan el tapón y su sello.
    assert.ok(result.some(({ box }) => box.min.y < -70 && box.min.z > 15), 'Dragonera incompleta');
  }
  return result;
}

const lowY = -48, highY = 51;
const step = full ? 1 : 5;
const n = 180 / step + 1;
const directions = Array.from({ length: n }, (_, i) => {
  const t = (step * i - 90) * Math.PI / 180;
  return new Vector3(Math.sin(t), 0, -Math.cos(t));
});

// Desde el eje Y del bastón, localizar la primera superficie que atraviesa
// cada radio. No inferir el contacto a partir de las cotas del patrón.
// Para cada cara basta con lanzar los radios de su sector angular y altura.
function contact(faces) {
  const pads = new Float64Array(fingers.length).fill(Infinity);
  const radii = new Float64Array((highY - lowY + 1) * n).fill(Infinity);
  const angle = p => (Math.atan2(p.x, -p.z) * 180 / Math.PI + 90) / step;
  for (const { a, b, c, box } of faces) {
    if (box.min.z > 0 || box.min.y > highY || box.max.y < lowY) continue;
    function trace(row, k, y, i) {
      ray.origin.set(0, y, 0);
      ray.direction.copy(directions[i]);
      if (ray.intersectTriangle(a, b, c, false, hit)) row[k] = Math.min(row[k], hit.distanceTo(ray.origin));
    }
    if (box.min.x <= 0 && box.max.x >= 0) {
      for (let k = 0; k < fingers.length; k++)
        if (box.min.y <= fingers[k] && box.max.y >= fingers[k]) trace(pads, k, fingers[k], (n - 1) / 2);
    }
    // Si cruza el plano Z=0, el ángulo podría saltar de +180° a -180°.
    // Conservar entonces el semicírculo completo.
    let lo = 0, hi = n - 1;
    if (box.max.z < 0) {
      const u = angle(a), v = angle(b), w = angle(c);
      lo = Math.ceil(Math.min(u, v, w) - 1e-8);
      hi = Math.floor(Math.max(u, v, w) + 1e-8);
    }
    for (let y = Math.max(lowY, Math.ceil(box.min.y)); y <= Math.min(highY, box.max.y); y++)
      for (let i = lo; i <= hi; i++) trace(radii, (y - lowY) * n + i, y, i);
  }
  return { pads, radii };
}

function pressure(glove, pole, label, stats) {
  // Los centros de los cuatro apoyos dejan entre 1,3 y 1,94 mm. La banda
  // de aceptación deja margen para cambios de teselado en las costuras.
  fingers.forEach((y, i) => {
    const gap = glove.pads[i] - pole.pads[i];
    stats.closest = Math.min(stats.closest, gap);
    stats.farthest = Math.max(stats.farthest, gap);
    assert.ok(gap >= 1 && gap <= 2.2, label + ' / falange a ' + y + ' mm, holgura ' + gap.toFixed(3) + ' mm');
  });
  let min = Infinity, at;
  for (let i = 0; i < glove.radii.length; i++) {
    // Entre dos dedos puede verse el fondo, sin contacto en ese radio.
    const gap = glove.radii[i] - pole.radii[i];
    if (gap < min) {
      min = gap;
      at = i;
    }
  }
  assert.ok(Number.isFinite(min), label + ' / no se ha localizado la mano');
  const pose = (Math.floor(at / n) + lowY) + ' mm, ' + (at % n * step - 90) + '°';
  // Admitir 0,2 mm de compresión local del relleno entre muescas, sin
  // aceptar tampoco un guante abierto que flote separado de toda la goma.
  assert.ok(min >= -0.2 && min < 0.6, label + ' / mínimo ' + min.toFixed(3) + ' mm en ' + pose);
  stats.min = Math.min(stats.min, min);
}

// Con la mano derecha en el origen y el bastón sobre Y, pedir al montaje
// real la base de la bocamanga. Los dedos y la correa giran juntos. Basta
// transformar la correa a coordenadas del puño para cada flexión.
function toWrist(gear, tilt) {
  const bases = new Map();
  const rigging = {
    place(body, part, p, right, up, back) {
      assert.ok(p.equals(origin));
      bases.set(part, new Matrix4().makeBasis(right, up, back));
    },
  };
  // El puño sigue el 60 % del antebrazo y el 40 % del dorso. Resolver
  // el ángulo de codo que produce la inclinación solicitada ya mezclada.
  const angle = tilt + Math.asin((2 / 3) * Math.sin(tilt));
  const elbow = new Vector3(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(0.3);
  gear.hand({ rigging }, 1, elbow, origin, tip);
  const pole = bases.get(gear.kit.pole), cuff = bases.get(gear.kit.cuff);
  assert.ok(pole.equals(bases.get(gear.kit.glove)));
  const rotation = cuff.transpose().multiply(pole);
  assert.ok(Math.abs(rotation.elements[5] - Math.sin(tilt)) < 1e-8);
  return rotation;
}

// Descartar por bloques de 12 mm las caras alejadas entre sí. Las celdas
// del guante y la dragonera caben en 32 posiciones por eje.
function cells({ min, max }, visit) {
  for (let x = Math.floor(min.x / 12); x <= max.x / 12; x++)
    for (let y = Math.floor(min.y / 12); y <= max.y / 12; y++)
      for (let z = Math.floor(min.z / 12); z <= max.z / 12; z++) visit(x + y * 32 + z * 1024);
}

function crosses({ a, b, c }, target) {
  function edge(p, q) {
    ray.origin.copy(p);
    ray.direction.subVectors(q, p).normalize();
    return ray.intersectTriangle(target.a, target.b, target.c, false, hit)
      && hit.distanceToSquared(p) < q.distanceToSquared(p);
  }
  return edge(a, b) || edge(b, c) || edge(c, a);
}

function surface(faces) {
  const grid = new Map();
  for (const tri of faces) cells(tri.box, (key) => {
    const list = grid.get(key);
    if (list) list.push(tri);
    else grid.set(key, [tri]);
  });
  return (strap, label) => {
    for (const ribbon of strap) cells(ribbon.box, key => {
      const nearby = grid.get(key);
      if (!nearby) return;
      for (const tri of nearby) {
        if (!tri.box.intersectsBox(ribbon.box)) continue;
        // Comprobar ambos sentidos. Una arista de la hebilla puede cortar
        // el guante, pero también una costura fina puede atravesar la cinta.
        if (crosses(ribbon, tri) || crosses(tri, ribbon)) {
          assert.fail(label + ' / corte en [' + hit.toArray().map(x => x.toFixed(2)).join(', ') + '] mm');
        }
      }
    });
  };
}

for (const studio of [false, true]) {
  const level = studio ? 'estudio' : 'pista';
  const gear = new Equipment(true, studio);
  const sticks = new Map();
  const stats = { min: Infinity, closest: Infinity, farthest: 0 };
  for (const gloves of models) {
    const hands = new Map();
    let wrist;
    for (const id of poles) {
      const label = [level, gloves, id || 'original'].join(' / ');
      gear.equip({ ...conjunto(), gloves, poles: id }, 'grip');
      const { glove, cuff, pole } = gear.kit;
      if (!sticks.has(pole)) {
        const handle = contact(triangles(pole));
        assert.ok(handle.radii.every(Number.isFinite), label + ' / hueco en la empuñadura');
        sticks.set(pole, {
          handle,
          strap: triangles(pole, null, true),
          turns: turns.map(tilt => triangles(pole, toWrist(gear, tilt), true)),
        });
      }
      const stick = sticks.get(pole);
      if (!hands.has(glove)) {
        const faces = triangles(glove);
        hands.set(glove, { hand: contact(faces), palm: surface(faces) });
      }
      const { hand, palm } = hands.get(glove);
      pressure(hand, stick.handle, label, stats);
      palm(stick.strap, label + ' / palma');
      wrist ??= surface(triangles(cuff));
      turns.forEach((tilt, i) => wrist(stick.turns[i], label + ' / puño ' + tilt + ' rad'));
    }
    assert.equal(hands.size, 3, gloves + ' / perfiles original, anatómico y vintage');
  }
  console.log(level + ' · ' + models.length * poles.length + ' pares de guantes y bastones, '
    + turns.length + ' giros, falanges ' + stats.closest.toFixed(3) + ' a ' + stats.farthest.toFixed(3)
    + ' mm, holgura mínima del barrido ' + stats.min.toFixed(3) + ' mm');
}
