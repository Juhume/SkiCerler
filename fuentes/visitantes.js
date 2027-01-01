import { Vector3 } from 'three';
import { Model } from './mallas.js';
import { smooth, mix, clamp } from './dem.js';
import { Athlete, ski, joint, soleUnder } from './esquiador.js';
import { chairGlance } from './gestos.js';
import { standingArm, waitingGesture } from './espera.js';
import { localWorker } from './codec.js';
import { hangClothes } from './equipo.js';
import {
  footing,
  footrest,
  balance,
  recoil,
  gather,
  packFoot,
  LIMB,
  SEATED,
  KNEE,
  HIP,
} from './reposapies.js';

export { jackets } from './vestuario.js';
const v = (x, y, z) => new Vector3(x, y, z);
let actor;
const STILL = { sway: 0, look: 0 };
// Mano con que cada persona lleva los bastones en la silla.
const carrySide = (id) => (id % 2 ? 1 : -1);
// Pierna que se aparta: sale de la cadera, el muslo y la tibia conservan el
// largo de la postura sentada y la rodilla acompaña al pie a medio camino. Lleva
// `foot` a su sitio. La bota es rígida: la tabla se ladea (`roll`) con la tibia
// mientras cuelga.
function swing(upper, knee, foot, angle, feet, sign) {
  const thigh = knee.distanceTo(upper);
  const shin = knee.distanceTo(
    v(foot.x - 0.02 * Math.sin(angle), foot.y + 0.17, foot.z + 0.02 * Math.cos(angle))
  );
  const bend = knee.clone().sub(upper);
  bend.x += sign * feet.spread;
  const lean = Math.atan2(foot.x - knee.x, knee.y - foot.y);
  foot.x += feet.aside;
  foot.y += feet.lift;
  foot.z += feet.reach;
  const leg = joint(upper, foot.clone().add(v(0, 0.17, 0)), bend, thigh, shin);
  const roll = 0.8 * feet.tilt * (Math.atan2(foot.x - leg.x, leg.y - foot.y) - lean);
  return { thigh, shin, bend, roll };
}
// Hornear una sola vez cada postura cercana. Comparte las prendas y los
// esquís articulados del protagonista sin simular otro cuerpo en cada paso.
function pose(b, role, id, clock = null, eyes = false, bar = 2.606, settled = 1, kit = null, footrest = null) {
  if(kit) {
    if(b.choice!==kit)b.equip(kit);
  }else{
    b.outfit.dress(id);
    b.filter = ((id + 1) % 3) - 1;
  }
  b.choice=kit;
  const live = clock !== null;
  const waiting = b.gesture;
  const breath = live ? Math.sin(clock * 1.69 + 2.9 * id) : 0;
  const glance = live ? chairGlance(clock, id, settled, bar) : 0;
  const wedge = role === 'pista',
    chair = role === 'silla';
  // Al tomar o dejar la silla la bota es el punto de apoyo. La cadera
  // desciende y retrocede mientras la rodilla avanza sobre la puntera.
  const sit = chair ? settled : 0;
  const flex = 4 * sit * (1 - sit);
  // Al apartar los esquís el tronco se inclina hacia el lado contrario, los
  // hombros giran al revés que las piernas y la vista baja a los pies.
  const { sway, look } = footrest && chair ? balance(footrest, id) : STILL;
  // Al cruzar la barra la cabeza se retira. Mientras baja, cada cual se
  // acomoda: el tronco deja sitio al vecino y, si por el lado de los bastones
  // no hay nadie, los separa de la pierna.
  const back = footrest && chair ? recoil(bar) : 0,
    settle = footrest && chair ? gather(bar) : 0,
    wide = kit ? 1 : footrest?.mate === carrySide(id) ? 0 : settle,
    mate = footrest?.mate ?? 0;
  const shift = Math.sin(id * 2.7) + 0.095 * breath,
    twist = shift * mix(0.14, 0.25, sit) + 0.19 * glance * (1 - look) - 0.55 * sway + (waiting?.twist ?? 0);
  const x = v(Math.cos(twist), 0, Math.sin(twist));
  const vertical = v(
    0.043 * shift - 0.42 * sway - 0.1 * mate * settle + (waiting?.shift ?? 0),
    1,
    mix(wedge ? -0.38 : -0.196, -0.115 - 0.04 * Math.cos(id * 3.82) + 0.016 * breath, sit) -
      0.05 * look +
      0.13 * back -
      0.38 * flex -
      (waiting?.lean ?? 0)
  ).normalize();
  const hip = v(0, mix(wedge ? 0.879 : 0.944, 0.572, sit) - 0.043 * flex, (1 - sit) * 0.062);
  if (waiting) {
    hip.x += waiting.shift;
    hip.y += waiting.rise;
  }
  const shoulders = hip
    .clone()
    .addScaledVector(vertical, 0.505 + breath * 0.004 + (chair ? 0.037 * Math.sin(id * 4.697) : 0));
  // Las gafas de colección sobresalen más que las sencillas. Sentados, la cabeza
  // va un poco más atrás para que la barra pase por delante sin rozarlas.
  const head = shoulders.clone().add(v(0, 0.204, -0.079 + (b.outfit.style ? 0.014 * sit : 0)));
  for (const sign of [-1, 1]) {
    const upper = hip.clone().add(v(0.098 * sign, 0, 0));
    const delta = sign * shift * mix(0.034, 0.018, sit);
    // En la silla seguida los pies responden al reposapiés (reposapies.js).
    const feet =
      footrest && chair
        ? footing(footrest, id, sign, clock ?? 0, delta, (from, to, pitch) => soleUnder(b, sign, from, to, pitch))
        : null;
    const moved = feet && feet.weight > 0;
    const rest =
      live ? 0.027 * Math.sin(clock * (0.78 + 0.12 * sign) + sign * 0.2 + id * 1.7) * (feet ? feet.swing : 1) : 0;
    let knee = v(
      sign * mix(0.131, 0.114, sit),
      mix(wedge ? 0.544 : 0.579, 0.56, sit) - 0.048 * flex,
      mix(delta - (wedge ? 0.178 : 0.082), -0.44, sit) - 0.046 * flex
    );
    if (waiting) {
      knee.x += waiting.shift * 0.43;
      knee.z += waiting.rise * 0.63;
    }
    const foot = v(
      sign * (chair ? mix(0.137, 0.12, sit) : 0.165),
      chair ? mix(0.021, 0.005, sit) : 0.021,
      delta - (chair ? mix(0.011, 0.569 + rest, sit) : 0.011)
    );
    let angle = wedge ? -sign * 0.098 : rest * 0.95,
      pitch = 0,
      roll = 0,
      thigh,
      shin,
      bend;
    if (moved) {
      ({ thigh, shin, bend, roll } = swing(upper, knee, foot, angle, feet, sign));
      angle += feet.yaw;
      pitch = feet.pitch;
    }
    let ankle;
    const from = b.n;
    if (b.outfit.style || kit) {
      const {ankle:footJoint,transform}=ski(b,foot,roll,angle,0,0,0,sign,true,false,pitch);
      if (moved) knee = joint(upper, footJoint, bend, thigh, shin);
      ankle=b.outfit.boot(b,sign,transform,footJoint,knee);
    } else {
      ankle = ski(b, foot, roll, angle, 0, 0, 0, sign, true, true, pitch).ankle;
      if (moved) knee = joint(upper, ankle, bend, thigh, shin);
    }
    const boot = b.n;
    b.outfit.trousers(b, sign, ankle, knee, upper, v(1, 0, 0));
    b.limbs?.push({ sign, from, boot, to: b.n });
    // Encoge el hombro del lado del vecino.
    const near = sign === mate ? settle : 0;
    const root = shoulders.clone().addScaledVector(x, sign * (0.179 - 0.014 * near));
    // Algunos pasajeros apoyan la mano libre al cerrar la barra.
    // Girar las manoplas sobre la misma bisagra que el tubo de Blender.
    const carry = chair && sign === carrySide(id);
    const hold = chair && live && !carry && id % 4 !== 3 ? 1 - smooth((bar - 0.021) / 0.278) : 0;
    const elbow = v(
      sign * (chair ? 0.205 + 0.012 * shift - 0.028 * sit : 0.274),
      root.y - 0.278,
      root.z + (chair ? -0.068 : 0.083)
    );
    const hand = v(
      sign * (chair ? 0.132 + 0.016 * shift : 0.302),
      hip.y + (chair ? 0.158 : 0.118) + sign * shift * 0.027,
      chair ? -0.363 + 0.03 * sign * shift : -0.248
    );
    if (carry) {
      // De pie van delante de la cadera; sentados cuelgan junto a la rodilla.
      // Los pares agarran más arriba: así ni los puños ni las rosetas de dos
      // vecinos, que comparten el mismo hueco, llegan a tocarse.
      hand.x = sign * mix(0.219, 0.24 + 0.057 * wide, sit);
      hand.y = mix(1.048 + 0.012 * shift, mix(id % 2 ? 0.765 : 0.93, 0.785, wide), sit);
      hand.z = mix(-0.243, -0.302, sit) - 0.006 * shift;
      elbow.y += 0.023;
      elbow.z += 0.007;
    }
    // La postura de pie se comparte con la instancia de distancia media.
    // Ceder el codo al gesto de sentarse al bajar la cadera.
    if (chair && sit < 0.34) standingArm(waiting, sign, carry, root, elbow, hand, 1 - smooth(sit / 0.34));
    if (carry) {
      const slide = mix(id % 2 ? 0.055 : -0.055, 0.04, wide),
        splay = 0.024 + 0.006 * wide;
      const from = b.n;
      b.outfit.carry(b, sign, hand, 0.045 + 0.012 * shift, slide * sit, mix(0.048, splay, sit));
      b.limbs?.push({ sign, from, to: b.n, grip: hand.y });
    }
    if (hold > 0) {
      hand.y = mix(hand.y, 0.978 - 0.111 * Math.cos(bar) + 0.778 * Math.sin(bar), hold);
      hand.z = mix(hand.z, (0.324 - 0.778 * Math.cos(bar) - 0.111 * Math.sin(bar)) / 0.97, hold);
      elbow.y += hold * (0.043 + 0.123 * bar);
      elbow.z -= hold * 0.052;
    }
    const tip = chair
      ? null
      : hand
          .clone()
          .add(v(sign * 0.118, -hand.y + 0.018, Math.sqrt(Math.max(0.01, 1.24 ** 2 - hand.y ** 2))));
    b.outfit.sleeve(b, sign, root, elbow);
    b.outfit.hand(b, sign, elbow, hand, tip, hold);
  }
  b.outfit.jacket(b, hip, vertical, x);
  if (!eyes) b.limb(shoulders, head, 0.136, 0.092, 0x1b2c3c);
  if (!eyes)
    b.outfit.head(
      b,
      head,
      {
        edge: -1.84 * shift - 4.1 * glance,
        skiAngle: 0,
        bank: glance * 0.207,
        gaze: 0.0155 * glance + 2.2 * look * sway,
        nod: -0.4 * look * (1 - 0.75 * back) + 0.1 * back,
      },
      0.78 + 0.22 * breath
    );
  b.done();
}

// Parte y peso de cada vértice de las piernas y los bastones, para `stride`.
function label(data, limbs) {
  const along = (k, a, b, side) => {
    const x = b.x - a.x,
      y = b.y - a.y,
      z = b.z - a.z;
    const t = (data[k] * side - a.x) * x + (data[k + 1] - a.y) * y + (data[k + 2] - a.z) * z;
    return clamp(t / (x * x + y * y + z * z), 0, 1);
  };
  const ankle = { x: SEATED.x, y: SEATED.y + 0.17, z: SEATED.z + 0.02 };
  for (const { sign, from, boot, to, grip } of limbs)
    for (let n = from; n < to; n++) {
      const k = 7 * n;
      const group = (sign > 0 ? 1 : 0) + (grip ? 2 : 0);
      const weight = grip
        ? // Desde el puño. A la altura de la tabla ceden lo mismo que ella.
          Math.max(0, (grip - data[k + 1]) / (grip - 0.05))
        : n < boot
          ? 2
          : along(k, HIP, KNEE, sign) + along(k, KNEE, ankle, sign);
      data[k + 6] = LIMB + 4 * group + weight;
    }
}

// `jointed` marca las piernas para que las mueva el programa de vértices.
export function guest(role, id, settled = 1, jointed = role === 'silla' && settled === 1) {
  const b = (actor ??= new Athlete());
  b.reset();
  b.compact = true;
  b.eye.set(0.12, 0.28, -1).normalize();
  const limbs = (b.limbs = jointed ? [] : null);
  pose(b, role, id, null, false, 2.606, settled);
  const m = new Model();
  // El atleta comparte sus búferes entre posturas. Separar sólo la parte
  // activa, sin crear una lista intermedia de números para cada visitante.
  m.v = b.data.slice(0, b.n * 7);
  // En las piezas no articuladas el séptimo dato codifica el material.
  for (let j = 6; j < m.v.length; j += 7) m.v[j] = 0;
  if (limbs) label(m.v, limbs);
  m.i = b.index.slice(0, b.j);
  return m;
}

export function preparePassengers(code) {
  const worker = localWorker(code, 'visitantes');
  if (!worker) return;
  const ready = new Map();
  worker.onmessage = ({ data: { id, parts, pose, v, i, normals, extent } }) => {
    if (parts) return hangClothes(id, parts);
    const key = id + '/' + pose;
    if (!ready.has(key)) ready.set(key, Object.assign(new Model(), { v, i, normals, extent }));
  };
  worker.onerror = (e) => {
    e.preventDefault();
    worker.terminate();
  };
  try {
    worker.postMessage(null);
    return ready;
  } catch {
    globalThis.cerlerObserva?.event('worker.local', { task: 'visitantes' }, 'warn');
    worker.terminate();
  }
}

export function chairGuest(w, id, pose = 1) {
  const key = id + '/' + pose;
  const model = w.passengers?.get(key);
  // El lote conserva la geometría. Soltar la referencia y descartar una
  // respuesta tardía si fue necesario prepararla localmente.
  w.passengers?.set(key, null);
  return model ?? guest('silla', id, pose, pose === 1 && !w.cpu);
}

const ride = {},
  packed = [0, 0, 0, 0],
  LEVEL = { roll: 0 },
  plain = {};
// Los pies de un pasajero instanciado en esa fase del cable, listos para
// `Group.legs`. Null mientras no se aparten de la postura horneada, y siempre por
// CPU, que no tiene programa que mueva las piernas.
export function chairLegs(w, line, phase, i, id) {
  if (w.cpu) return null;
  footrest(line, phase, i, ride);
  const shift = Math.sin(id * 2.7);
  let moved = false;
  for (const sign of [-1, 1]) {
    const delta = sign * shift * 0.018;
    const feet = footing(ride, id, sign, w.state.seconds, delta, (from, to, pitch) =>
      soleUnder(plain, sign, from, to, pitch)
    );
    moved ||= feet.weight > 0;
    // Los bastones horneados cuelgan más cerca de la rodilla, que se abre menos.
    feet.spread *= 0.4;
    // La tabla sólo se ladea con la pierna mientras cuelga.
    const { roll } = feet.tilt
      ? swing(
          v(sign * HIP.x, HIP.y, HIP.z),
          v(sign * KNEE.x, KNEE.y, KNEE.z),
          v(sign * SEATED.x, SEATED.y, SEATED.z + delta),
          0,
          feet,
          sign
        )
      : LEVEL;
    // El programa gira todas las tablas en el mismo punto: la de esta persona
    // está `delta` más atrás.
    feet.lift += delta * Math.sin(feet.pitch);
    packFoot(packed, sign < 0 ? 0 : 2, feet, roll);
  }
  return moved ? packed : null;
}

// En la silla seguida los tres ocupantes conservan normales, texturas
// y reflejos. El resto de la línea comparte posturas instanciadas.
export class SeatedRider extends Athlete {
  constructor(detail=false) {
    super(false,detail);
    this.deformed = true;
  }
  freeze() {
    return this;
  }
  place(w, x, y, z, yaw, pitch, grade) {
    this.lighting = w.renderer.lighting;
    this.reset();
    this.frame(x, y, z, yaw, pitch);
    this.transform.scale(v(0.91, 1, 0.97));
    // Misma pendiente que las instancias de la cola, sin girar las botas al mirar.
    this.transform.elements[9] -= 0.97 * grade;
    this.inverse.copy(this.transform).invert();
    this.localViewer = this.eye.copy(w.camera.position).applyMatrix4(this.inverse).clone();
    this.eye.sub(v(0, 0.84, 0)).normalize();
    if (w.cpu) this.exposure = w.renderer.api.visibility(x, z);
  }
  wait(w, person, strength) {
    const { x, y, z, id, yaw, grade } = person;
    this.compact = true;
    this.place(w, x, y, z, yaw, 0, grade);
    this.gesture = waitingGesture((this.waiting ??= {}), person, w.state.seconds, strength);
    pose(this, 'silla', id, null, false, 2.606, 0);
    this.gesture = null;
  }
  ride(w, id, eyes, x, y, z, yaw, bar, settled = 1, pitch = 0, kit = null, footrest = null) {
    this.compact = settled < 1 || (w.cpu && !w.state.still);
    this.place(w, x, y, z, yaw, pitch, 0);
    pose(this, 'silla', id, w.state.seconds, eyes, bar, settled, kit, footrest);
  }
}
