// Corrillos de la terraza. Alguien tiene la palabra y mueve las manos; los
// demás le miran, asienten, se ríen o beben. Todo es función del reloj de la
// escena: la pausa y la repetición muestran siempre el mismo instante.
import { Vector3 } from 'three';
import { visitor } from './accesos.js';
import { clamp, mix, smooth } from './dem.js';
import { Athlete, joint } from './esquiador.js';
import { crowdTailored } from './equipo.js';
import { clothes } from './vestuario.js';

const TAU = 2 * Math.PI;
const glazes = [0xf2efe6, 0xc93a2b, 0x2f5f7d];
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const hold = (t, start, end, ease) => smooth((t - start) / ease) * smooth((end - t) / ease);
const chance = (k, seed) => {
  const x = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// Marco de la terraza: a lo largo de la fachada y alejándose de ella.
// Mesas: centro y, por persona, desvío en el banco, lado, ropa y mano de la taza.
const TABLES = [
  [-7.03, 6.41, [-0.41, 1, 1, 1], [0.22, -1, 6, -1]],
  [-10.65, 10.18, [-0.3, -1, 2, 1], [0.38, -1, 3, -1]],
  [3.43, 10.18, [0.05, 1, 5, -1], [-0.26, -1, 0, 1]],
  [7.03, 6.41, [0.32, -1, 4, 1], [-0.2, 1, 1, -1]],
];
// De pie, junto a los esquís que han dejado en los soportes. Sin taza, un
// brazo descansa en la cadera. Quien está solo mira hacia las pistas.
const CIRCLES = [
  [-5.35, 16.25, [-0.56, -0.2, 2, 1, 1], [0.5, -0.36, 4, 0.94, 0], [0.1, 0.55, 0, 0.78, 0]],
  [4.75, 16.1, [-0.5, 0.12, 6, 1, -1], [0.52, -0.1, 3, 0.95, 0]],
  [9.35, 15.75, [0, 0, 7, 0.97, 1]],
];

function gather(members, seed) {
  for (const [i, a] of members.entries()) {
    a.i = i;
    a.seed = seed + i * 1.37;
    // Dónde tiene a cada contertulio, desde su propio frente.
    a.bearing = members.map((b) => {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const angle = Math.atan2(
        dx * Math.cos(a.yaw) + dz * Math.sin(a.yaw),
        dx * Math.sin(a.yaw) - dz * Math.cos(a.yaw)
      );
      return a === b ? 0 : clamp(angle, -1.12, 1.12);
    });
  }
  return { members, seed, beat: 5.4 + 2.3 * chance(seed, 3) };
}

export function assemble({ y, place, yaw }, dem) {
  const groups = [];
  for (const [u, v, ...seats] of TABLES)
    groups.push(
      gather(
        seats.map(([along, side, id, cup]) => {
          const [x, z] = place(u + along, v + 0.707 * side);
          return { x, y, z, id, cup, h: 0.99, yaw: yaw + (side > 0 ? 0 : Math.PI), seated: true };
        }),
        groups.length + 1
      )
    );
  for (const [u, v, ...people] of CIRCLES) {
    const [cx, cz] = place(u, v);
    groups.push(
      gather(
        people.map(([along, out, id, h, cup]) => {
          const [x, z] = place(u + along, v + out);
          const alone = people.length === 1;
          const way = alone ? yaw + Math.PI - 0.35 : Math.atan2(cx - x, z - cz);
          const y = dem.get(x, z);
          // Cada bota pisa su nieve. Más de un palmo de desnivel sería un talud.
          const feet = [-1, 1].map((side) => {
            const at = 0.13 * side * h;
            return clamp(dem.get(x + at * Math.cos(way), z + at * Math.sin(way)) - y, -0.09, 0.09) / h;
          });
          return { x, y, z, id, cup, h, yaw: way, feet, seated: false };
        }),
        groups.length + 1
      )
    );
  }
  for (const [look, person] of groups.flatMap((g) => g.members).entries()) person.look = look;
  return groups;
}

// Quién tiene la palabra en el turno k, y a quién mira cada uno. Se va
// pasando, con un salto cada cuatro turnos: nadie habla más de dos seguidos.
function speaker({ members: { length: n }, seed }, k) {
  if (n < 2) return -1;
  return (((k + Math.floor(chance(Math.floor(k / 4), seed) * n)) % n) + n) % n;
}
function focus(group, person, k) {
  const { members, seed } = group,
    n = members.length;
  if (n === 1) return 2.1 * (chance(k, seed) - 0.5);
  const who = speaker(group, k);
  if (who !== person.i) return person.bearing[who];
  return person.bearing[(person.i + 1 + Math.floor(chance(k + 0.5, seed) * (n - 1))) % n];
}

export function converse(g, group, person, seconds, runner = null) {
  const { beat, seed, members } = group;
  const own = chance(person.seed, 5),
    phase = TAU * chance(person.seed, 7);
  // El ritmo de la charla se aviva y se calma. Un turno no dura como otro.
  const flow = seconds + 1.4 * Math.sin(0.23 * seconds + seed);
  const k = Math.floor(flow / beat),
    t = flow - k * beat;
  const mine = (n) => Number(speaker(group, n) === person.i);
  const speak = (g.speak = mix(mine(k - 1), mine(k), smooth(t / 0.9)));

  // Cada cabeza gira cuando se da cuenta, no todas a la vez.
  let turn = mix(focus(group, person, k - 1), focus(group, person, k), smooth((t - 0.15 - 0.55 * own) / 1.05));
  turn += 0.2 * speak * Math.sin(0.93 * seconds + phase) + 0.05 * Math.sin(0.61 * seconds + 2 * phase);

  // Beber. Nadie empieza a hablar con la taza en la boca.
  const period = 13 + 9 * own;
  const local = seconds + period * chance(person.seed, 11);
  const sipping = local - Math.floor(local / period) * period;
  const quiet = person.cup ? (1 - speak) ** 2 : 0;
  const sip = (g.sip = quiet * hold(sipping, 0, 4.3, 1.1));
  const tilt = (g.tilt = quiet * hold(sipping, 1.15, 3.1, 0.55));
  turn *= 1 - 0.5 * sip;

  // Los remates hacen reír a todo el corro, también al que habla.
  const joke = members.length > 1 && chance(k, seed + 9) < 0.34;
  const laugh = (g.laugh = joke ? hold(t, beat - 2.2 + 0.2 * own, beat, 0.5) * (1 - sip) : 0);

  // Quien pasa esquiando cerca se lleva las miradas mientras dura el paso.
  let watch = 0;
  if (runner) {
    const dx = runner.x - person.x,
      dz = runner.z - person.z,
      r = dx * dx + dz * dz;
    if (r < 484) {
      const side = dx * Math.cos(person.yaw) + dz * Math.sin(person.yaw),
        ahead = dx * Math.sin(person.yaw) - dz * Math.cos(person.yaw);
      const angle = Math.atan2(side, ahead);
      watch =
        (0.45 + 0.55 * own) *
        smooth((484 - r) / 300) *
        smooth((runner.speed - 1.5) / 4) *
        smooth((2.3 - Math.abs(angle)) / 0.7) *
        (1 - sip);
      turn = mix(turn, clamp(angle, -1.2, 1.2), watch);
    }
  }
  g.turn = clamp(turn, -1.2, 1.2);

  const phrase = smooth((Math.sin(1.7 * seconds + phase) + 0.7) / 1.3);
  g.raise = speak * phrase * (1 - watch);
  g.beat = g.raise * Math.sin(TAU * 1.23 * seconds + phase);
  g.sweep = g.raise * Math.sin(TAU * 0.39 * seconds + 2 * phase);
  // Un par de cabezadas a mitad del turno ajeno.
  const agree = (1 - speak) * (1 - sip) * (chance(k + 0.3, person.seed) < 0.6 ? 1 : 0);
  const from = 1.6 + 1.7 * own;
  const yes = members.length > 1 ? agree * hold(t, from, from + 1.5, 0.35) * Math.sin(TAU * 1.55 * (t - from)) : 0;
  const breath = Math.sin(1.57 * seconds + phase);
  const shake = laugh * Math.sin(TAU * 4.4 * seconds + phase);
  // Mirada: positivo hacia arriba.
  g.nod = 0.012 * breath - 0.13 * yes + 0.055 * g.beat + 0.2 * laugh + 0.035 * shake + 0.24 * tilt - 0.07 * (sip - tilt);
  g.lean = 0.075 * speak - 0.13 * laugh - 0.06 * tilt + 0.028 * g.beat;
  g.rise = 0.004 * breath + 0.006 * shake;
  g.shift = 2 * smooth(0.5 + 0.8 * Math.sin((TAU * seconds) / (9 + 5 * own) + phase)) - 1;
  return g;
}

// El mismo esqueleto y la misma ropa que quien esquía, sin tablas ni bastones.
export class Guest extends Athlete {
  constructor() {
    super(false, false, false, crowdTailored() ? 12000 : 6000);
    this.deformed = true;
    this.compact = true;
    this.talk = {};
  }
  freeze() {
    return this;
  }
  place(w, person) {
    const { x, y, z, yaw, h } = person;
    if (w.renderer?.lighting) this.lighting = w.renderer.lighting;
    this.reset();
    this.frame(x, y, z, yaw);
    this.transform.scale(V(h, h, h));
    if (!w.camera) return;
    this.inverse.copy(this.transform).invert();
    this.localViewer = this.eye.copy(w.camera.position).applyMatrix4(this.inverse).clone();
    this.eye.sub(V(0, 0.84, 0)).normalize();
    if (w.cpu && w.renderer?.api) this.exposure = w.renderer.api.visibility(x, z);
  }
  live(w, group, person, runner) {
    this.place(w, person);
    this.settle(person, converse(this.talk, group, person, w.state.seconds, runner));
  }
  settle({ id, look, seated, cup, feet, seed }, g) {
    const { outfit } = this;
    outfit.dress(id);
    this.filter = ((id + 1) % 3) - 1;
    const sway = seated ? 0.012 * g.shift : 0.034 * g.shift;
    const twist = (seated ? 0.27 : 0.36) * g.turn + 0.08 * g.sweep;
    const cross = V(Math.cos(twist), 0, Math.sin(twist)),
      ahead = V(Math.sin(twist), 0, -Math.cos(twist));
    const spine = V(-0.6 * sway, 1, 0)
      .addScaledVector(ahead, (seated ? 0.17 : 0.045) + g.lean)
      .normalize();
    // En el banco, los muslos apoyan a 50 cm. De pie, las rodillas
    // ceden un poco y la cadera se va sobre la pierna que carga.
    const hip = V(sway, seated ? 0.602 : 1.008 - 0.01 * Math.abs(g.shift), seated ? 0 : 0.015);
    const pelvis = V(Math.cos(0.3 * twist), 0, Math.sin(0.3 * twist));
    for (const side of [-1, 1]) {
      const tuck = side * Math.sin(seed * 4.1);
      const foot = seated
        ? V(0.125 * side, 0, -0.43 + 0.075 * tuck)
        : V(0.125 * side, feet[side < 0 ? 0 : 1], -0.02 + 0.055 * tuck);
      const toes = side * (0.13 + 0.05 * Math.sin(seed * 2.3));
      const ankle = outfit.walk(this, side, foot, toes);
      const upper = hip.clone().addScaledVector(pelvis, 0.098 * side);
      const knee = joint(ankle, upper, V(Math.sin(toes), seated ? 0.4 : 0, -Math.cos(toes)), 0.447, 0.461);
      outfit.trousers(this, side, ankle, knee, upper, pelvis);
    }
    const shoulders = hip.clone().addScaledVector(spine, 0.505);
    shoulders.y += g.rise;
    const facing = V(Math.sin(g.turn), 0, -Math.cos(g.turn));
    const head = shoulders.clone().add(V(0, 0.208, 0)).addScaledVector(facing, 0.072 - 0.05 * g.nod);
    for (const side of [-1, 1]) this.arm(side, { id, seated, cup, g, hip, shoulders, cross, facing, head });
    outfit.jacket(this, hip, spine, cross, seated ? 0.16 : 0.06);
    // El cubrecuellos se ha bajado y deja la barbilla fuera.
    const throat = head.clone().add(V(0, -0.118, 0)).addScaledVector(facing, -0.012);
    this.limb(shoulders, throat, 0.136, 0.073, clothes(id).shoulder);
    const crown = V(0, 1, 0).addScaledVector(facing, 0.05 - g.nod).normalize();
    outfit.face(this, head, crown, V(-facing.z, 0, facing.x), outfit.rested(look, id));
    this.done();
  }
  arm(side, { id, seated, cup, g, hip, shoulders, cross, facing, head }) {
    const drinks = cup === side;
    const root = shoulders.clone().addScaledVector(cross, 0.179 * side);
    let hand, up, hint;
    if (drinks) {
      // La taza descansa en la mesa o a la altura del pecho. Al beber, el
      // borde llega a los labios y la muñeca la inclina hacia la cara.
      hand = seated ? V(0.2 * side, 0.933, -0.47) : V(0.15 * side, hip.y + 0.17, -0.31);
      hand.y += 0.02 * (g.raise + g.beat);
      const lips = head.clone().addScaledVector(facing, 0.17);
      lips.y += -0.128 + 0.034 * g.tilt;
      lips.addScaledVector(V(-facing.z, 0, facing.x), 0.078 * side);
      hand.lerp(lips, g.sip);
      up = V(0, 1, 0).addScaledVector(facing, -0.62 * g.tilt).normalize();
      hint = V((0.55 + 0.5 * g.sip) * side, -1, 0.1);
    } else {
      // Quien no lleva taza apoya una mano en la cadera y habla con las dos,
      // una más que la otra.
      const akimbo = !seated && !cup && side > 0;
      const rest = seated
        ? V(0.2 * side, 0.948, -0.39)
        : akimbo
          ? V(0.2 * side, hip.y + 0.055, -0.045)
          : V(0.245 * side, hip.y - 0.015, -0.12);
      const palm = seated ? V(-side, 0.12, 0) : V(akimbo ? -0.5 * side : 0, 0.1, -1);
      const raise = g.raise * (akimbo ? 0.55 : 1);
      const talk = V((0.21 + 0.13 * g.sweep) * side, shoulders.y - 0.08 + 0.075 * g.beat, -0.41 - 0.035 * g.beat);
      hand = rest.lerp(talk, raise);
      up = palm.lerp(V(-0.55 * side, 0.85, -0.1), raise).normalize();
      hint = seated ? V(0.6 * side, -1, 0.1) : akimbo ? V(side, 0, 0.45) : V(0.5 * side, -0.5, 0.8);
      hint.lerp(V(0.7 * side, -1, 0.1), raise);
    }
    hand.sub(root).clampLength(0, 0.575).add(root);
    const elbow = joint(root, hand, hint, 0.301, 0.286);
    this.outfit.sleeve(this, side, root, elbow);
    const inside = this.outfit.grasp(this, side, elbow, hand, up);
    if (drinks) this.mug(hand.addScaledVector(inside, 0.078), up, inside, glazes[id % glazes.length]);
  }
  mug(at, up, inside, glaze) {
    const base = at.clone().addScaledVector(up, -0.043),
      rim = at.clone().addScaledVector(up, 0.05);
    this.loft(
      base,
      rim,
      [
        [0, 0.034, 0.034, glaze],
        [0.09, 0.039, 0.039, glaze],
        [1, 0.041, 0.041, glaze],
        [1, 0.034, 0.034, glaze],
        [0.86, 0.033, 0.033, 0x4a2a18],
      ],
      9
    );
    const grip = at.clone().addScaledVector(inside, -0.058);
    this.limb(grip.clone().addScaledVector(up, 0.026), grip.clone().addScaledVector(up, -0.026), 0.007, 0.007, glaze, 4);
  }
}

// A media distancia un cuerpo ocupa unas decenas de píxeles. Basta con que la
// figura compartida gire y se balancee con el mismo gesto.
function figure(w, { id, seated }, detail) {
  return w.batches.use(
    'tertulia' + id + seated + detail,
    () => visitor(id, detail, seated, false, false, !seated),
    2,
    true,
    true
  );
}

const reach = (w) => (w.cpu ? 5.5 : w.quality === 0 ? 20 : w.quality === 1 || w.renderer.compact ? 36 : 62);

export class Gatherings {
  constructor() {
    this.groups = [];
    this.far = 0;
    this.frame = 0;
    this.gesture = {};
    this.posed = [];
  }
  show(groups, far) {
    this.groups = groups;
    this.far = far;
  }
  move(w) {
    const { groups, far, gesture } = this;
    if (!groups.length) return;
    w.animate = true;
    this.frame++;
    const near = w.camera && w.renderer?.lighting ? reach(w) : 0;
    const patient = w.renderer?.compact || w.renderer?.slow;
    const fine = crowdTailored() && w.quality > 1;
    const runner = w.skiers?.arrivals?.runner;
    w.stats.talking = 0;
    let index = 0,
      dressed = 0;
    for (const group of groups)
      for (const person of group.members) {
        index++;
        const { x, y, z, h, yaw } = person;
        const d = w.distance(x, y + 0.9 * h, z, 1.1, far);
        if (d < 0) continue;
        // Vestir a una persona por imagen para no dar un tirón al acercarse.
        const last = this.posed[index];
        if (d < near && (last || w.state.photo || !dressed++)) {
          const body = w.batches.use('contertulio' + index, () => new Guest(), 1, true, true);
          // Los dedos y los herrajes sólo se cosen a quien se tiene delante. El
          // resto de la prenda es la misma y el paso de una a otra no se nota.
          const { model } = body;
          model.compact = !fine || d > (model.compact ? 14 : 17);
          // De cerca se mueve en cada imagen. Más lejos, por turnos.
          const wait = w.cpu || w.state.photo ? 1 : d < (patient ? 9 : 26) ? 1 : d < 22 || !patient ? 2 : 4;
          if (last !== person || (this.frame + index) % wait === 0) model.live(w, group, person, runner);
          this.posed[index] = person;
          body.add(0, 0, 0);
          w.stats.talking++;
          continue;
        }
        const g = converse(gesture, group, person, w.state.seconds, runner);
        figure(w, person, d < (w.cpu ? 33 : 90)).add(
          x + 0.03 * g.shift * Math.cos(yaw),
          y,
          z + 0.03 * g.shift * Math.sin(yaw),
          yaw + 0.24 * g.turn,
          h,
          h,
          h,
          0,
          1,
          d
        );
      }
  }
}
