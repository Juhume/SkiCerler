import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { gafas } from '../fuentes/gafas.js';
import { coleccion, conjunto, pantalla, seleccion } from '../fuentes/coleccion.js';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';

const names = ['yellow', 'white', 'silver', 'gold', 'black', 'white-rave'];
assert.deepEqual(gafas.map(m => m.id).sort(), [...names].sort());
assert.equal(seleccion({ glasses: 'otro' }).glasses, '');
const origin = new Vector3();
const a = new Vector3(), b = new Vector3(), c = new Vector3();
const rgb = (v, k) => (Math.round(v[k] * 255) << 16) | (Math.round(v[k+1] * 255) << 8) | Math.round(v[k+2] * 255);

// Cada arista libre del cristal ha de coincidir con una de la junta. El
// cerco y el vidrio comparten posición, pero se iluminan por separado.
function checkScreen(mesh, variant) {
  const { count, vertices: v, index } = mesh;
  assert.equal(mesh.glasses, variant);
  assert(v.every(Number.isFinite) && index.every(i => i < count));
  const joint = new Set(), edges = new Set();
  const point = i => [v[10*i], v[10*i+1], v[10*i+2]].join(',');
  const glass = i => v[10*i+9] < 0;
  let centre, distance = Infinity, painted = 0;
  for (let i = 0; i < count; i++) {
    const k = 10*i;
    assert(Math.abs(Math.hypot(v[k+3], v[k+4], v[k+5]) - 1) < 1e-5);
    if (!glass(i)) {
      if (rgb(v, k+6) === variant.frame) painted++;
      continue;
    }
    assert.equal(rgb(v, k+6), variant.lens);
    const d = Math.hypot(v[k], v[k+1] + .004);
    if (d < distance) { centre = i; distance = d; }
  }
  assert(distance < .004);
  assert(painted > 40);
  function edge(i, j) {
    const key = i < j ? i*count+j : j*count+i;
    if (edges.has(key)) edges.delete(key);
    else edges.add(key);
  }
  const link = (i, j) => [point(i), point(j)].sort().join('/');
  for (let k = 0; k < index.length; k += 3) {
    const i = index[k], j = index[k+1], l = index[k+2];
    a.fromArray(v, 10*i);
    b.fromArray(v, 10*j).sub(a);
    c.fromArray(v, 10*l).sub(a);
    assert(b.cross(c).lengthSq() > 1e-20);
    assert.equal(glass(i), glass(j));
    assert.equal(glass(i), glass(l));
    if (glass(i)) {
      edge(i, j); edge(j, l); edge(l, i);
    } else {
      joint.add(link(i, j)); joint.add(link(j, l)); joint.add(link(l, i));
    }
  }
  assert(edges.size > 40);
  for (const key of edges) assert(joint.has(link(Math.floor(key/count), key%count)), variant.id);
  return centre;
}

function head(body, x = 0) {
  body.reset();
  body.frame(0, 0, 0, 0);
  body.eye.set(x, 0, -Math.sqrt(1 - x*x));
  body.outfit.head(body, origin, { bank: 0, gaze: 0 }, .13 / .154);
  body.done();
  assert(body.data.subarray(0, 7*body.n).every(Number.isFinite));
}

// Pasar por la aplicación real del patrón en CPU, incluyendo la selección
// de la lente del casco y la transferencia del color al búfer de dibujo.
const cpu = new Athlete(false, true);
const tint = {};
for (const variant of gafas) {
  const choice = seleccion({ ...conjunto('duna'), glasses: variant.id });
  assert.equal(pantalla(choice.glasses), variant);
  cpu.equip(choice, 'glasses');
  const k = 7 * checkScreen(cpu.outfit.kit.helmet, variant) + 3;
  head(cpu);
  tint[variant.id] = cpu.data.slice(k, k+3);
  head(cpu, .965);
  if (['yellow', 'white', 'black'].includes(variant.id)) {
    assert(tint[variant.id][0] > tint[variant.id][2]);
    assert(cpu.data[k+2] > cpu.data[k]);
  }
}
assert.deepEqual(tint.white, tint.black);
assert(tint.yellow[2] > tint.white[2]);
assert(tint.silver[0] > tint.gold[0] + .25);
assert(tint['white-rave'][1] > tint.white[1] + .16);

// Cambiar de casco y de gafa sin conservar el filtro anterior. Hacerlo
// también al reutilizar la geometría articulada entre fotogramas de pista.
for (const [detail, studio, budget] of [[false,false,600], [true,false,1800], [true,true,6000]]) {
  const body = new Athlete(false, detail, studio);
  body.enableMaterials();
  if (detail && !studio) body.rigging = new RiderRig(body);
  const helmets = ['', ...coleccion.map(s => s.design)];
  for (const [i, id] of helmets.entries()) {
    const choice = conjunto(id);
    body.equip(choice, 'all');
    const original = body.outfit.kit.helmet;
    const variant = gafas[i % gafas.length];
    body.equip({ ...choice, glasses: variant.id }, 'all');
    const mesh = body.outfit.kit.helmet;
    assert(mesh.count <= original.count + budget);
    assert.equal(mesh.glasses, variant);
    head(body);
    if (body.rigging) head(body, .32);
    let lenses = 0;
    for (let i = 0; i < body.n; i++) {
      const k = 7*i;
      if (body.appearance[k+3] >= -.5) continue;
      assert.equal(rgb(body.data, k+3), variant.lens);
      assert(Math.abs(body.appearance[k+3] - (-1 + .259 * variant.filter)) < 1e-5);
      lenses++;
    }
    assert(lenses > 80);
    body.equip(choice, 'all');
    assert.equal(body.outfit.kit.helmet, original);
  }
  if (studio) {
    for (const variant of gafas) {
      body.equip({ ...conjunto('arista'), glasses: variant.id }, 'glasses');
      const mesh = body.outfit.kit.helmet;
      assert(mesh.count <= budget);
      checkScreen(mesh, variant);
    }
  }
}
console.log('Seis Send-O-Vision, engaste continuo, tintes en CPU y máscaras intercambiables en tres niveles.');
