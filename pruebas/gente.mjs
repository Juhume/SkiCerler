// La gente de la estación: costuras sin tinta corrida, ropa ligera intacta en
// móvil y CPU, y las mismas prendas de cerca y de lejos en ordenador.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Equipment, foldClothes, hangClothes, tailorCrowd } from '../fuentes/equipo.js';
import { LIGHTS } from '../fuentes/luz.js';
import { Gatherings } from '../fuentes/tertulia.js';
import { jackets } from '../fuentes/vestuario.js';
import { SeatedRider } from '../fuentes/visitantes.js';

const PIECES = ['shell', 'thigh', 'shin', 'sleeve', 'arm', 'glove', 'cuff', 'helmet', 'boot', 'shoe'];
const pairs = new Set(PIECES.slice(1, 7).concat('shoe'));
const wearer = new Equipment();
const wear = (id, tailored) => {
  tailorCrowd(tailored);
  wearer.dress(id);
  return wearer.kit;
};

// Ancho de la franja en la que un color se funde con el de al lado, medido
// sobre cada triángulo. El tono se compara sin la luz, que sí debe fundirse en
// los pliegues. Una costura limpia reparte sus vértices y mide cero.
function bleeding({ vertices: v, index }, faces) {
  const read = (k, c) => new Vector3(...v.slice(10 * k + c, 10 * k + c + 3));
  let worst = 0;
  for (let i = 0; i < faces; i += 3) {
    const corners = [...index.slice(i, i + 3)];
    const [p, q, r] = corners.map((k) => read(k, 0));
    const u = q.clone().sub(p),
      w = r.clone().sub(p);
    const face = u.clone().cross(w);
    const area = face.length();
    // Las tapas que cierran cada tubo quedan dentro de la prenda contigua.
    if (area < 1e-9 || Math.abs(face.dot(read(corners[0], 3))) < 0.8 * area) continue;
    const tones = corners.map((k) => read(k, 6));
    const light = tones.map((c) => Math.max(c.x, c.y, c.z, 0.02));
    // Matiz y, para negro sobre color, luminosidad.
    for (const f of [
      ...['x', 'y', 'z'].map((c) => tones.map((tone, k) => tone[c] / light[k])),
      light.map((l) => 0.8 * l),
    ]) {
      const range = Math.max(...f) - Math.min(...f);
      if (range < 0.28 || Math.min(...light) < 0.08 && f[0] !== 0.8 * light[0]) continue;
      const slope = u.clone().multiplyScalar(f[2] - f[0]).addScaledVector(w, f[0] - f[1]).length() / area;
      worst = Math.max(worst, range / slope);
    }
  }
  return 1000 * worst;
}

const count = (kit, near) =>
  PIECES.filter((name) => name !== 'boot').reduce(
    (sum, name) => sum + (pairs.has(name) ? 2 : 1) * (near ? kit[name].count : kit[name].coarse[0]),
    0
  );
const heaviest = {};
for (const tailored of [false, true]) {
  const name = tailored ? 'colección' : 'sencilla';
  const load = (heaviest[name] = [0, 0]);
  for (let id = 0; id < jackets.length; id++) {
    const kit = wear(id, tailored);
    assert.equal(!!wearer.style, tailored);
    // La chaqueta sencilla funde sus franjas y no puede afinarse sin vértices.
    for (const piece of tailored ? ['shell', 'thigh', 'shin', 'shoe'] : ['thigh', 'shin', 'shoe']) {
      const width = bleeding(kit[piece], kit[piece].coarse[1]);
      const limit = piece === 'shoe' ? (tailored ? 36 : 16) : 1;
      assert.ok(width < limit, `Ropa ${name} ${id}: el color de ${piece} se corre ${width.toFixed(0)} mm`);
    }
    load[0] = Math.max(load[0], count(kit, false));
    load[1] = Math.max(load[1], count(kit, true));
  }
}
// Móvil y CPU conservan su coste al vértice. En ordenador se admite algo más.
assert.deepEqual(heaviest.sencilla, [5088, 8500], 'La ropa ligera ha cambiado de peso');
assert.ok(heaviest.colección[0] <= 7200 && heaviest.colección[1] <= 10100, heaviest.colección);

// El hilo auxiliar manda copias. Al colgarlas no se pierde ni un rótulo y lo
// que ya se llevaba puesto no cambia de búfer.
tailorCrowd(true);
const worn = wear(2, true);
const { parts, buffers } = foldClothes(2);
assert.ok(parts.loaded && !foldClothes(0).parts.loaded, 'Mochila de quien baja con ella');
for (const [name, part] of Object.entries(structuredClone(parts, { transfer: buffers }))) {
  assert.deepEqual(part.vertices, worn[name].vertices);
  assert.deepEqual(part.index, worn[name].index);
  assert.deepEqual(part.prints, worn[name].prints);
  assert.deepEqual([part.count, part.coarse], [worn[name].count, worn[name].coarse]);
}
const before = worn.shell;
hangClothes(2, foldClothes(2).parts);
assert.equal(wear(2, true).shell, before);
const spare = await import('../fuentes/equipo.js?otra');
spare.tailorCrowd(true);
new spare.Equipment();
spare.hangClothes(2, foldClothes(2).parts);
const dressed = new spare.Equipment();
dressed.dress(2, true);
assert.deepEqual(dressed.jacketMesh.vertices, worn.loaded.vertices);
assert.equal(dressed.jacketMesh.layers(-1).length, worn.loaded.layers(-1).length);

// En la terraza, los herrajes sólo a quien está cerca y con margen para que la
// figura no parpadee en el límite. En calidad media y en móvil, a nadie.
const person = { x: 0, y: 0, z: 0, yaw: 0, h: 1, id: 1, look: 1, seated: false, cup: 1, feet: [0, 0], seed: 1, bearing: [0], i: 0 };
const terrace = (tailored, quality) => {
  tailorCrowd(tailored);
  const made = [];
  const lot = { add() {} };
  let d = 0;
  const w = {
    quality,
    state: { seconds: 4 },
    stats: {},
    renderer: { lighting: LIGHTS[1] },
    camera: { position: new Vector3(3, 2, 3) },
    distance: () => d,
    batches: { use: (key, make) => (key.startsWith('contertulio') ? (made[0] ??= { ...lot, model: make() }) : lot) },
  };
  const talk = new Gatherings();
  talk.show([{ members: [person], seed: 1, beat: 6 }], 100);
  return (metres) => {
    d = metres;
    talk.move(w);
    const { model } = made[0];
    assert.ok(model.n * 7 <= model.data.length && model.j <= model.index.length);
    return model.compact;
  };
};
const walk = [30, 15.5, 13, 15.5, 16.5, 18, 15.5];
assert.deepEqual(walk.map(terrace(true, 2)), [true, true, false, false, false, true, true]);
assert.ok(walk.map(terrace(true, 1)).every(Boolean));
assert.ok(walk.map(terrace(false, 1)).every(Boolean));

// En la silla la caña de la bota acompaña a la tibia, como en quien juega.
tailorCrowd(true);
const rider = new SeatedRider();
let bent = 0;
const { boot } = rider.outfit;
rider.outfit.boot = function (b, side, transform, ankle, knee) {
  bent += knee ? 1 : 0;
  return boot.call(this, b, side, transform, ankle, knee);
};
rider.ride({ cpu: false, state: { seconds: 3 }, renderer: { lighting: LIGHTS[1] }, camera: { position: new Vector3(2, 1, 2) } }, 1, false, 0, 0, 0, 0, 0);
assert.equal(bent, 2);
tailorCrowd(false);
console.log('Gente · costuras limpias, ropa ligera intacta y detalle sólo de cerca');
console.log('Gente · vértices como mucho, lejos y cerca:', heaviest);
