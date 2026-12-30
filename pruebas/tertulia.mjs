// La gente de la terraza de Cota 2000: que se mueva sin tirones, que sea
// función del reloj, que las botas no patinen y que nadie salga dos veces.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { RiderRig } from '../fuentes/articulacion.js';
import { Survey } from '../fuentes/dem.js';
import { LIGHTS } from '../fuentes/luz.js';
import { Lodges, terraceGroups, terracePlan } from '../fuentes/refugios.js';
import { converse, Gatherings, Guest } from '../fuentes/tertulia.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const world = { dem: new Survey(get('ligero')), revision: 1 };
const lodge = new Lodges(get('estacion').houses).items.find((h) => h.front && h.id === 574819600);
const plan = terracePlan(world, lodge);
const groups = terraceGroups(world, lodge);
const everyone = groups.flatMap((group) => group.members.map((person) => ({ group, person })));
assert.equal(terraceGroups(world, lodge), groups, 'Los corrillos se rehacen en cada consulta');
assert.equal(everyone.length, 14);
assert.equal(new Set(everyone.map(({ person }) => person.look)).size, 14);

// Nadie invade el sitio de otro y quien está de pie pisa la nieve, no la madera.
for (const [i, { person: a }] of everyone.entries()) {
  for (const { person: b } of everyone.slice(i + 1))
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > (a.seated ? 0.6 : 0.8), 'Dos personas en el mismo sitio');
  assert.equal(a.y, a.seated ? plan.y : world.dem.get(a.x, a.z));
}

// La tabla queda a 87,9 cm del suelo y cada cuerpo mide en su propia escala.
const TABLE = 0.879 / 0.99;
const w = {
  state: { seconds: 0 },
  renderer: { lighting: LIGHTS[1] },
  camera: { position: new Vector3(everyone[0].person.x + 3, plan.y + 2, everyone[0].person.z + 3) },
};
const body = new Guest();
body.enableMaterials();
const rig = (body.rigging = new RiderRig(body));
const { sleeve, grasp, walk, face } = body.outfit;
let joints, soles;
body.outfit.sleeve = function (b, side, root, elbow) {
  assert.ok(Math.abs(root.distanceTo(elbow) - 0.301) < 1e-6, 'Brazo estirado');
  joints['codo' + side] = elbow.clone();
  return sleeve.call(this, b, side, root, elbow);
};
body.outfit.grasp = function (b, side, elbow, hand, up) {
  assert.ok(Math.abs(hand.distanceTo(elbow) - 0.286) < 1e-6, 'Antebrazo estirado');
  joints['mano' + side] = hand.clone();
  return grasp.call(this, b, side, elbow, hand, up);
};
body.outfit.walk = function (b, side, foot, toes) {
  soles.push(foot.x, foot.y, foot.z, toes);
  return walk.call(this, b, side, foot, toes);
};
body.outfit.face = function (b, head, up, right, part) {
  joints.cabeza = head.clone();
  joints.gafas = head.clone().add(new Vector3().crossVectors(up, right).multiplyScalar(0.15));
  return face.call(this, b, head, up, right, part);
};
const { mug } = body;
body.mug = function (at, up, ...rest) {
  joints.taza = at.clone().addScaledVector(up, 0.05);
  return mug.call(this, at, up, ...rest);
};

const STEP = 1 / 30,
  FRAMES = 2400;
let fastest = 0,
  poses = 0;
for (const { group, person } of everyone) {
  const seen = { habla: 0, calla: 0, bebe: 0, gesto: 0 };
  let last, first, planted, start;
  for (let i = 0; i < FRAMES; i++) {
    w.state.seconds = 40 + i * STEP;
    joints = {};
    soles = [];
    body.live(w, group, person, null);
    const g = body.talk;
    assert.ok(Object.values(g).every(Number.isFinite));
    poses++;
    if (!i) {
      planted = soles;
      first = rig.matrices.slice();
      start = joints;
      assert.ok(body.data.subarray(0, 7 * body.n).every(Number.isFinite));
      assert.ok(body.index.subarray(0, body.j).every((k) => k < body.n));
      assert.ok(body.n * 7 <= body.data.length);
    } else {
      assert.deepEqual(soles, planted, 'Las botas patinan');
      assert.ok(rig.upload < body.n / 6, 'Se ha reenviado el cuerpo entero');
      for (const [name, p] of Object.entries(joints)) {
        const speed = p.distanceTo(last[name]) / STEP;
        fastest = Math.max(fastest, speed);
        assert.ok(speed < (name.startsWith('mano') || name === 'taza' ? 2.6 : name.startsWith('codo') ? 2 : 1), name + ' a ' + speed.toFixed(2) + ' m/s');
      }
    }
    last = joints;
    if (person.seated) {
      for (const side of [-1, 1]) assert.ok(joints['mano' + side].y > TABLE + 0.03, 'Mano dentro de la mesa');
      if (joints.taza) assert.ok(joints.taza.y - 0.093 > TABLE - 0.006, 'Taza dentro de la mesa');
    }
    if (g.sip > 0.995) {
      // El borde llega a la boca: bajo las gafas y a menos de un palmo de la cara.
      const { cabeza, taza } = joints;
      assert.ok(taza.y < cabeza.y - 0.05 && taza.y > cabeza.y - 0.13, 'Taza lejos de la boca');
      assert.ok(Math.hypot(taza.x - cabeza.x, taza.z - cabeza.z) < 0.2);
      seen.bebe++;
    }
    if (g.speak > 0.9) seen.habla++;
    if (g.speak < 0.1) seen.calla++;
    if (g.raise > 0.9) seen.gesto++;
  }
  const alone = group.members.length === 1;
  assert.ok(alone ? !seen.habla && !seen.gesto : seen.habla > 40 && seen.calla > 40 && seen.gesto > 10);
  assert.equal(seen.bebe > 0, !!person.cup);
  // Volver al mismo instante devuelve la misma postura, venga de donde venga.
  w.state.seconds = 40;
  joints = {};
  soles = [];
  body.live(w, group, person, null);
  assert.deepEqual(rig.matrices, first, 'El rebobinado cambia la postura');
  assert.deepEqual(joints, start);
}

// La palabra pasa de uno a otro, sin dos voces a la vez ni monólogos, y los
// remates hacen reír a todo el corro.
for (const { members, ...group } of groups.filter((g) => g.members.length > 1)) {
  const run = members.map(() => 0);
  let laughs = 0;
  for (let t = 0; t < 240; t += 0.1) {
    const talk = members.map((p) => converse({}, { members, ...group }, p, t));
    assert.ok(Math.abs(talk.reduce((sum, g) => sum + g.speak, 0) - 1) < 1e-9);
    talk.forEach((g, i) => (run[i] = g.speak > 0.5 ? run[i] + 0.1 : 0));
    assert.ok(Math.max(...run) < 21, 'Un monólogo');
    if (talk.every((g) => g.laugh > 0.5 || g.sip > 0.3)) laughs++;
  }
  assert.ok(laughs > 30);
}

// Las miradas siguen a quien pasa esquiando y vuelven al corro si se detiene.
{
  const { group, person } = everyone.at(-1);
  const at = (side, speed) => ({
    x: person.x + 6 * Math.sin(person.yaw) + side * Math.cos(person.yaw),
    z: person.z - 6 * Math.cos(person.yaw) + side * Math.sin(person.yaw),
    speed,
  });
  const turn = (runner) => converse({}, group, person, 12, runner).turn;
  assert.ok(turn(at(6, 11)) - turn(at(-6, 11)) > 0.7);
  assert.equal(turn(at(6, 0)), turn(null));
}

// Reparto entre cuerpos articulados y figuras compartidas.
function stage({ x, z }, extra = {}) {
  const drawn = [],
    posed = [];
  const eye = new Vector3(x, plan.y + 1.6, z);
  const scene = {
    state: { seconds: 0 },
    quality: 2,
    renderer: { lighting: LIGHTS[1] },
    camera: { position: eye },
    stats: {},
    distance: (a, b, c, r, far) => {
      const d = Math.hypot(a - eye.x, b - eye.y, c - eye.z);
      return d > far ? -1 : d;
    },
    batches: {
      use: (key, make, count, shaded, animated) => {
        assert.ok(shaded && animated);
        if (!key.startsWith('contertulio')) make().freeze();
        return { model: { live: (...args) => posed.push(args[2]) }, add: () => drawn.push(key) };
      },
    },
    ...extra,
  };
  return { scene, drawn, posed, eye };
}
const near = everyone[8].person;
{
  const { scene, drawn, posed } = stage(near);
  const gatherings = new Gatherings();
  gatherings.show(groups, 239);
  for (let frame = 1; frame <= 20; frame++) {
    drawn.length = posed.length = 0;
    gatherings.move(scene);
    assert.equal(drawn.length, 14, 'Falta o sobra alguien en la terraza');
    assert.equal(scene.stats.talking, Math.min(14, frame), 'Una persona nueva por imagen');
    assert.equal(new Set(posed).size, posed.length);
  }
  assert.ok(scene.animate);
}
{
  // En el móvil los de lejos se turnan, pero nadie se queda atrás.
  const { scene, posed, eye } = stage(near, { renderer: { lighting: LIGHTS[1], compact: true } });
  eye.x += 26;
  const gatherings = new Gatherings();
  gatherings.show(groups, 239);
  for (let frame = 0; frame < 16; frame++) gatherings.move(scene);
  posed.length = 0;
  for (let frame = 0; frame < 8; frame++) gatherings.move(scene);
  assert.equal(new Set(posed).size, scene.stats.talking);
  assert.ok(posed.length < 0.7 * 8 * scene.stats.talking);
}
{
  const { scene, drawn, posed, eye } = stage(near);
  eye.x += 90;
  const gatherings = new Gatherings();
  gatherings.show(groups, 239);
  gatherings.move(scene);
  assert.equal(drawn.length, 14);
  assert.equal(posed.length, 0, 'Cuerpos completos a noventa metros');
  eye.x += 200;
  drawn.length = 0;
  gatherings.move(scene);
  assert.equal(drawn.length, 0);
}
console.log('Tertulia ·', poses, 'posturas de 14 personas en', groups.length, 'corrillos, hasta', fastest.toFixed(2), 'm/s');
