import { clamp, mix, smooth, wrap, DEG } from './dem.js';
import { STEP, MASS } from './dinamica.js';
import { bootLift, landing } from './cuerpo.js';

// Golpes contra las puertas de contrarreloj. Todo lo que cambia la bajada
// está aquí y se resuelve en el paso fijo de 120 Hz, sin azar ni dibujo.
//
// Cada puerta tiene dos banderas. La de cada lado son dos palos articulados
// unidos por una lona de malla, como en gigante. Según la norma FIS de 2020
// el palo pivota a ras de nieve, pesa menos de 300 g/m y se endereza con un
// par de 4 a 11 N·m. Pesa tan poco frente al esquiador que el golpe apenas
// frena: lo que se pierde es la cantidad de movimiento que se le da al palo
// y a la lona, y la línea que se tuerce después.

// Medidas en metros, iguales a las de markers() en esquiador.js.
export const GATE = {
  width: 0.99,
  low: 1.21,
  high: 2.1,
  tops: [2.25, 2.11],
  radii: [0.048, 0.035],
};
// Momento de inercia respecto al pivote, en kg·m². Incluye la mitad de la
// lona; suelta, cada palo se queda con el suyo.
const INERTIA = [1.17, 1.0],
  BARE = [0.81, 0.64];
// Un tubo de 2,25 m no gira entero al primer contacto: se dobla alrededor
// de la pierna o del brazo y sale despedido. El cuerpo solo arrastra la masa
// cercana al golpe, unos 380 g del interior, 300 g del exterior y la malla.
const LOCAL = [0.38, 0.3],
  CLOTH = 0.26;
// Al dar contra la nieve el palo rebota poco y, como clava el tubo, apenas
// resbala de lado: el rozamiento se come parte del barrido.
const BOUNCE = 0.25,
  GRIP = 0.35;
const LIMIT = 0.12,
  // A menos de 20° de la ladera el palo ya no frena a nadie.
  FLAT = 0.34;
// Las bandas se enderezan con un muelle precargado. El valor cubre la
// franja central de la norma: unos 4,5 N·m a 15° y 8 N·m tumbado.
const PRELOAD = 4.6,
  RATE = 1.7,
  SOFT = 0.035;
// Rozamiento del muelle. Al volver a la vertical el palo asienta contra el
// tope de goma de la base y deja de bailar en un par de segundos.
const HINGE = 1.6,
  SEAT = 6,
  SEATED = 0.12;
// Resistencia del aire del tubo y de la lona de malla, en N·m·s².
const AIR = [0.11, 0.08],
  MESH = 0.3;
const TAUT = 1.02 * GATE.width,
  PULL = 650,
  GIVE = 14;
// Pasados dos segundos sin golpes un palo casi vertical se considera quieto.
const QUIET = 0.75;
// La lona se suelta como pide la norma FIS de 2019: un péndulo que empuja el
// centro de la lona con 70 N·s (30 kg a 8 km/h) la desprende siempre, y uno de
// 110 N·s contra el palo, a 70 cm, nunca. Cuenta la cantidad de movimiento de
// lo que empuja, no la que recibe la lona: la masa de la parte del cuerpo por
// su velocidad contra la tela. Cerca del palo cuenta menos, porque el tubo
// cede antes que el velcro. Las pruebas suben el umbral para comparar con una
// lona que no se suelta nunca.
export const TEAR = { momentum: 70 };
// Masa que empuja cada parte del cuerpo, en kg: pierna, muslo, tronco,
// cabeza, brazo y mano. El tronco es el péndulo de la norma. La esfera de la
// cabeza es también el casco y los hombros, con el cuello firme detrás: es lo
// que entra en la lona al cerrar el giro. Un brazo cede por el hombro y una
// mano no suelta la lona a ninguna velocidad.
const PUSH = [4, 8, 30, 8, 2, 0.6];
// La norma ensaya la lona de pie. Si la bandera ya se ha tumbado más de 25°
// cuando llega el cuerpo, la tela se va con él, que la arrastra o le pasa
// por encima, y el velcro apenas trabaja. Pasados 55° ya no se suelta.
const STAND = 25 * DEG,
  YIELD = 30 * DEG;
// Cantidad de movimiento que cuenta para el velcro, en N·s. a va de un palo
// (0) al otro (1); en el centro cuenta entera. lean es lo que se ha tumbado
// la lona en ese punto, en radianes.
export function tearLoad(part, approach, a, lean = 0) {
  const centre = 4 * a * (1 - a);
  return PUSH[part] * approach * centre * centre * (1 - smooth((lean - STAND) / YIELD));
}

// Partes del cuerpo: 0 pierna, 1 muslo, 2 tronco, 3 cabeza, 4 brazo, 5 mano.
export const PARTS = ['pierna', 'muslo', 'tronco', 'cabeza', 'brazo', 'mano'];
const SPHERES = 19;

const v3 = () => ({ x: 0, y: 0, z: 0 });
const set = (o, x, y, z) => ((o.x = x), (o.y = y), (o.z = z), o);
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

// Cuerpo de contacto. Reproduce con esferas la postura de Athlete.pose a
// partir del mismo estado físico: cadera, tronco, cabeza, brazos y piernas.
// Es una copia congelada: retocar el dibujo no puede cambiar los tiempos.
// pruebas/golpes.mjs comprueba que siga a pocos centímetros de lo que se ve.
export class ContactBody {
  constructor() {
    this.x = new Float64Array(SPHERES);
    this.y = new Float64Array(SPHERES);
    this.z = new Float64Array(SPHERES);
    this.r = new Float64Array(SPHERES);
    this.part = new Uint8Array(SPHERES);
    this.side = new Int8Array(SPHERES);
    this.joints = {
      hip: v3(),
      shoulder: v3(),
      head: v3(),
      hands: [v3(), v3()],
      knees: [v3(), v3()],
      ankles: [v3(), v3()],
    };
    this.n = 0;
  }
  // Coordenadas locales: x a la derecha, y hacia arriba, z hacia atrás.
  frame(s) {
    const pitch = s.pitch ?? s.slope,
      roll = s.roll ?? Math.atan(s.cross * Math.cos(pitch));
    this.cp = Math.cos(pitch);
    this.sp = Math.sin(pitch);
    this.cr = Math.cos(roll);
    this.sr = Math.sin(roll);
    this.cy = Math.cos(s.yaw);
    this.sy = Math.sin(s.yaw);
    this.ox = s.x;
    this.oy = s.y + 0.017 + bootLift(s);
    this.oz = s.z;
  }
  world(p, out = p) {
    const x1 = p.x * this.cr - p.y * this.sr,
      y1 = p.x * this.sr + p.y * this.cr,
      z1 = p.z;
    const y2 = y1 * this.cp - z1 * this.sp,
      z2 = y1 * this.sp + z1 * this.cp;
    return set(
      out,
      this.ox + x1 * this.cy - z2 * this.sy,
      this.oy + y2,
      this.oz + x1 * this.sy + z2 * this.cy
    );
  }
  local(x, y, z, out) {
    const dx = x - this.ox,
      dy = y - this.oy,
      dz = z - this.oz;
    const x2 = dx * this.cy + dz * this.sy,
      z2 = -dx * this.sy + dz * this.cy;
    const y1 = dy * this.cp + z2 * this.sp,
      z1 = -dy * this.sp + z2 * this.cp;
    return set(out, x2 * this.cr + y1 * this.sr, -x2 * this.sr + y1 * this.cr, z1);
  }
  pose(s) {
    this.frame(s);
    const j = this.joints;
    const bank = s.bank,
      pressure = s.pressure - 0.5,
      angle = s.skiAngle + (s.airTurn || 0),
      turn = s.edge;
    const swing = s.swing,
      push = s.sweep,
      flight = s.airborne ? smooth(s.bootRise / 0.12) * smooth(s.height / 0.14) : 0,
      spread = Math.min(1, s.spread),
      flail = Math.max(0, s.spread - 1),
      seat = s.seat;
    const pace = (s.airborne ? s.forward : s.speed) || 0;
    const ride = smooth((pace - 0.5) / 4.2) * (1 - 0.55 * swing);
    const flex = seat + ride * (0.33 - 0.09 * seat);
    const glide = smooth((pace - 1.5) / 7) * (1 - swing);
    const tucked = s.tuck * glide * (1 - 0.55 * smooth(Math.abs(bank) / 0.85));
    const lean = s.balance;
    // Tobillos sobre la huella de cada esquí, como en Athlete.boots.
    for (const i of [-1, 1]) {
      const k = i < 0 ? s.left : s.right,
        a = j.ankles[i < 0 ? 0 : 1];
      const toe = angle - i * s.wedge;
      const edge = s.airborne ? s.edge - i * s.wedge * 1.65 : k.edge;
      if (s.airborne) {
        const sin = Math.sin(angle),
          cos = Math.cos(angle);
        set(a, i * (s.lead * sin + s.stance * cos), 0, i * (s.stance * sin - s.lead * cos));
      } else {
        this.local(k.x, s.snow.height(k.x, k.z) + 0.008, k.z, a);
        const fresh = landing(s);
        if (fresh) {
          const sin = Math.sin(angle),
            cos = Math.cos(angle);
          a.x = mix(a.x, i * (s.lead * sin + s.stance * cos), fresh);
          a.y *= 1 - fresh;
          a.z = mix(a.z, i * (s.stance * sin - s.lead * cos), fresh);
        }
      }
      // El tobillo queda 17 cm sobre la suela y 2 cm detrás de la fijación.
      const lift = Math.sin(edge);
      a.y += 0.052 * Math.abs(lift) + 0.17 * Math.cos(edge);
      a.x += 0.17 * lift * Math.cos(toe) - 0.02 * Math.sin(toe);
      a.z += 0.17 * lift * Math.sin(toe) + 0.02 * Math.cos(toe);
    }
    const hip = set(
      j.hip,
      lean,
      1.019 - 0.262 * flex - 0.045 * tucked - 0.118 * Math.abs(lean),
      0.04 + 0.215 * flex + 0.03 * tucked + 0.034 * s.brake - 0.215 * (s.fore - 0.5)
    );
    const counter = s.counter;
    const lowerTwist = mix(angle, counter, 0.54);
    let px = Math.cos(lowerTwist),
      py = -0.21 * bank,
      pz = Math.sin(lowerTwist);
    const pl = len(px, py, pz);
    px /= pl;
    py /= pl;
    pz /= pl;
    for (const i of [-1, 1]) {
      const a = j.ankles[i < 0 ? 0 : 1];
      const dx = hip.x + i * 0.098 * px - a.x,
        dz = hip.z + i * 0.098 * pz - a.z;
      hip.y = Math.min(
        hip.y,
        a.y + Math.sqrt(Math.max(0.1, 0.892 ** 2 - dx * dx - dz * dz)) - i * 0.098 * py
      );
    }
    const incline = Math.min(
      s.fold + ride * (0.17 - 0.12 * smooth(Math.abs(bank) / 0.7) + 0.02 * tucked),
      1.3
    );
    const st = Math.sin(counter),
      ct = Math.cos(counter),
      si = Math.sin(incline),
      ci = Math.cos(incline);
    let ax = 0.25 * bank + st * si,
      ay = ci,
      az = -ct * si;
    const al = len(ax, ay, az);
    ax /= al;
    ay /= al;
    az /= al;
    let cx = ct,
      cy = -0.17 * bank,
      cz = st;
    const dot = cx * ax + cy * ay + cz * az;
    cx -= dot * ax;
    cy -= dot * ay;
    cz -= dot * az;
    const cl = len(cx, cy, cz);
    cx /= cl;
    cy /= cl;
    cz /= cl;
    const shoulder = set(j.shoulder, hip.x + 0.505 * ax, hip.y + 0.505 * ay, hip.z + 0.505 * az);
    const neck = 0.112 + 0.045 * flex + 0.045 * tucked;
    const gaze = s.gaze;
    set(
      j.head,
      shoulder.x + 0.014 * bank + neck * Math.sin(gaze),
      shoulder.y + 0.215 - 0.05 * tucked,
      shoulder.z - neck * Math.cos(gaze)
    );
    const open = ride * (0.19 - 0.07 * smooth(Math.abs(bank) / 0.7)) * (1 - smooth(s.wedge / 0.12));
    const held = smooth(s.tuck * glide);
    // Vientre: el producto vectorial del tronco por el eje de los hombros.
    const bx = ay * cz - az * cy,
      by = az * cx - ax * cz,
      bz = ax * cy - ay * cx;
    for (const side of [-1, 1]) {
      const k = side < 0 ? 0 : 1;
      const a = j.ankles[k];
      const ux = hip.x + px * side * 0.098,
        uy = hip.y + py * side * 0.098,
        uz = hip.z + pz * side * 0.098;
      const kneeYaw = angle - side * s.wedge + 0.33 * turn;
      knee(
        a,
        ux,
        uy,
        uz,
        Math.sin(kneeYaw) + (0.2 + 0.18 * ride) * turn + side * open,
        -Math.cos(kneeYaw),
        j.knees[k]
      );
      const inside = clamp(0.5 + 1.6 * side * pressure, 0, 1);
      const rx = shoulder.x + cx * side * 0.185,
        ry = shoulder.y + cy * side * 0.185,
        rz = shoulder.z + cz * side * 0.185;
      const plant = inside * smooth((s.fore - 0.49) / 0.19) * smooth(Math.abs(turn) / 0.35);
      const ahead = smooth((side * s.reach - 0.03) / 0.55);
      const forward = side * (0.124 * turn + 0.078 * pressure);
      let hx =
        rx +
        side *
          (0.272 +
            mix(0.11, 0.02, inside) * Math.abs(bank) -
            0.07 * seat -
            0.16 * swing +
            0.07 * flight +
            0.17 * spread) -
        0.05 * turn;
      let hy =
        mix(0.585 + 0.55 * hip.y, 0.17 + 0.25 * hip.y + 0.55 * shoulder.y, ride) +
        0.03 * seat +
        mix(0.06, -0.05, inside) * Math.abs(bank) -
        plant * 0.045 +
        0.045 * ahead +
        0.06 * flight -
        0.03 * spread;
      let hz =
        shoulder.z -
        0.318 -
        0.045 * ride -
        forward +
        plant * 0.045 -
        0.1 * ahead +
        0.06 * flight +
        0.05 * spread;
      hy = mix(hy, 0.995 - 0.165 * Math.sin(push * Math.PI), swing);
      hz = mix(hz, hip.z - 0.54 + 0.61 * push, swing);
      if (flail) {
        hx += side * 0.17 * flail;
        hy += flail * (0.3 + 0.13 * side * Math.sin(7.5 * s.clock));
        hz += flail * (0.09 * side * Math.cos(7.5 * s.clock) - 0.03);
      }
      const hand = j.hands[k];
      reach(rx, ry, rz, hx, hy, hz, hand);
      if (held) {
        const gx = shoulder.x + 0.42 * ax + 0.1 * bx + 0.12 * side * cx,
          gy = shoulder.y + 0.42 * ay + 0.1 * by + 0.12 * side * cy,
          gz = shoulder.z + 0.42 * az + 0.1 * bz + 0.12 * side * cz;
        reach(rx, ry, rz, mix(hand.x, gx, held), mix(hand.y, gy, held), mix(hand.z, gz, held), hand);
      }
      this.root ??= [v3(), v3()];
      set(this.root[k], rx, ry, rz);
    }
    return this;
  }
  // Esferas en coordenadas de mundo.
  spheres(s) {
    this.pose(s);
    const j = this.joints;
    this.n = 0;
    const p = v3();
    const put = (x, y, z, r, part, side) => {
      this.world(set(p, x, y, z));
      const i = this.n++;
      this.x[i] = p.x;
      this.y[i] = p.y;
      this.z[i] = p.z;
      this.r[i] = r;
      this.part[i] = part;
      this.side[i] = side;
    };
    const along = (a, b, t, r, part, side) =>
      put(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t), r, part, side);
    const { hip, shoulder, head } = j;
    for (const k of [0, 1]) {
      const side = k ? 1 : -1;
      const a = j.ankles[k],
        kn = j.knees[k];
      put(a.x, a.y, a.z, 0.065, 0, side);
      along(a, kn, 0.5, 0.065, 0, side);
      put(kn.x, kn.y, kn.z, 0.07, 1, side);
      along(kn, hip, 0.5, 0.085, 1, side);
    }
    put(hip.x, hip.y, hip.z, 0.15, 2, 0);
    along(hip, shoulder, 0.42, 0.16, 2, 0);
    along(hip, shoulder, 0.82, 0.16, 2, 0);
    put(head.x, head.y, head.z, 0.12, 3, 0);
    for (const k of [0, 1]) {
      const side = k ? 1 : -1;
      const r = this.root[k],
        h = j.hands[k];
      along(r, h, 0.35, 0.06, 4, side);
      along(r, h, 0.7, 0.055, 4, side);
      put(h.x, h.y, h.z, 0.055, 5, side);
    }
    return this;
  }
}

function knee(a, ux, uy, uz, bx, bz, out) {
  let lx = ux - a.x,
    ly = uy - a.y,
    lz = uz - a.z;
  const d = Math.max(0.001, len(lx, ly, lz));
  lx /= d;
  ly /= d;
  lz /= d;
  const l1 = 0.447,
    l2 = 0.461;
  const reach = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), 0, l1);
  const dot = bx * lx + bz * lz;
  let sx = bx - dot * lx,
    sy = -dot * ly,
    sz = bz - dot * lz;
  const sl = len(sx, sy, sz) || 1;
  const up = Math.sqrt(Math.max(0, l1 * l1 - reach * reach)) / sl;
  set(out, a.x + lx * reach + sx * up, a.y + ly * reach + sy * up, a.z + lz * reach + sz * up);
}

function reach(rx, ry, rz, hx, hy, hz, out) {
  let dx = hx - rx,
    dy = hy - ry,
    dz = hz - rz;
  const d = len(dx, dy, dz);
  if (d > 0.596) {
    const k = 0.596 / d;
    dx *= k;
    dy *= k;
    dz *= k;
  }
  set(out, rx + dx, ry + dy, rz + dz);
}

// Normal de la ladera bajo cada palo, del plano que pasa a un metro por cada
// lado: es lo que ocupa el palo al quedar tumbado.
function ground(snow, x, z) {
  const gx = (snow.height(x + 1, z) - snow.height(x - 1, z)) / 2,
    gz = (snow.height(x, z + 1) - snow.height(x, z - 1)) / 2;
  const l = len(gx, 1, gz);
  return { x: -gx / l, y: 1 / l, z: -gz / l };
}

// Las dos banderas de cada puerta, por orden: puerta i, lado -1 y lado 1.
// La base del palo exterior está a la misma cota que la del interior.
export function gatePanels(course) {
  if (course.panels) return course.panels;
  const list = [];
  for (const g of course.gates)
    for (const side of [-1, 1]) {
      const p = course.at(g.d, (g.offset || 0) + g.r * side);
      const lx = Math.cos(p.yaw),
        lz = Math.sin(p.yaw);
      const x = [p.x, p.x + lx * GATE.width * side],
        z = [p.z, p.z + lz * GATE.width * side];
      list.push({
        key: list.length,
        gate: g.i,
        side,
        x,
        z,
        y: p.y,
        // De la base interior hacia la exterior, y normal hacia la subida.
        lx: lx * side,
        lz: lz * side,
        nx: -lz,
        nz: lx,
        ground: [ground(course.snow, x[0], z[0]), ground(course.snow, x[1], z[1])],
      });
    }
  return (course.panels = list);
}

// Coseno entre el palo y la normal de la ladera: cerca de cero, tumbado.
const rise = (p, n) => p.ux * n.x + p.uy * n.y + p.uz * n.z;

const pole = () => ({ ux: 0, uy: 1, uz: 0, wx: 0, wy: 0, wz: 0, slap: 0 });
export function restPanel(key, tick) {
  return { key, first: tick, last: tick, tick, poles: [pole(), pole()] };
}

// Un paso de 1/120 s de los dos palos y la lona que los une.
export function stepPanel(geo, st) {
  const [a, b] = st.poles;
  const fx = [0, 0],
    fy = [0, 0],
    fz = [0, 0];
  // La lona solo tira. Si los palos se acercan queda floja y no empuja.
  // Suelta, ya no une los palos.
  for (const h of st.loose ? [] : [GATE.low, GATE.high]) {
    const ix = geo.x[0] + a.ux * h,
      iy = geo.y + a.uy * h,
      iz = geo.z[0] + a.uz * h;
    const ox = geo.x[1] + b.ux * h,
      oy = geo.y + b.uy * h,
      oz = geo.z[1] + b.uz * h;
    let dx = ox - ix,
      dy = oy - iy,
      dz = oz - iz;
    const d = len(dx, dy, dz);
    if (d <= TAUT) continue;
    dx /= d;
    dy /= d;
    dz /= d;
    // Velocidad con la que se separan los dos puntos de amarre.
    const va = cross(a.wx, a.wy, a.wz, a.ux * h, a.uy * h, a.uz * h),
      vbx = b.wy * b.uz * h - b.wz * b.uy * h,
      vby = b.wz * b.ux * h - b.wx * b.uz * h,
      vbz = b.wx * b.uy * h - b.wy * b.ux * h;
    const rate = (vbx - va.x) * dx + (vby - va.y) * dy + (vbz - va.z) * dz;
    const force = Math.max(0, PULL * (d - TAUT) + GIVE * rate);
    // Par = brazo × fuerza. El interior recibe +F hacia fuera y el exterior -F.
    const ti = cross(a.ux * h, a.uy * h, a.uz * h, dx * force, dy * force, dz * force);
    fx[0] += ti.x;
    fy[0] += ti.y;
    fz[0] += ti.z;
    const to = cross(b.ux * h, b.uy * h, b.uz * h, -dx * force, -dy * force, -dz * force);
    fx[1] += to.x;
    fy[1] += to.y;
    fz[1] += to.z;
  }
  for (let k = 0; k < 2; k++) {
    const p = st.poles[k];
    const t = Math.sqrt(p.ux * p.ux + p.uz * p.uz);
    let tx = fx[k],
      ty = fy[k],
      tz = fz[k];
    // 2·tan(θ/2) sigue al ángulo sin trigonometría y crece algo al tumbarse.
    const phi = (2 * t) / (1 + p.uy);
    if (t > 1e-9) {
      const spring = (PRELOAD * phi) / (phi + SOFT) + RATE * phi;
      tx -= (spring * p.uz) / t;
      tz += (spring * p.ux) / t;
    }
    const w = len(p.wx, p.wy, p.wz);
    if (w > 0) {
      // La malla frena sobre todo cuando se mueve de cara, no de canto.
      const v = cross(p.wx, p.wy, p.wz, p.ux, p.uy, p.uz);
      const face = (v.x * geo.nx + v.z * geo.nz) / w;
      const mesh = st.loose ? 0 : MESH * face * face;
      const drag = HINGE + SEAT * Math.exp(-phi / SEATED) + (AIR[k] + mesh) * w;
      tx -= drag * p.wx;
      ty -= drag * p.wy;
      tz -= drag * p.wz;
    }
    const inertia = (st.loose ? BARE : INERTIA)[k];
    let ax = tx / inertia,
      ay = ty / inertia,
      az = tz / inertia;
    const along = ax * p.ux + ay * p.uy + az * p.uz;
    ax -= along * p.ux;
    ay -= along * p.uy;
    az -= along * p.uz;
    p.wx += ax * STEP;
    p.wy += ay * STEP;
    p.wz += az * STEP;
    const du = cross(p.wx, p.wy, p.wz, p.ux, p.uy, p.uz);
    let ux = p.ux + du.x * STEP,
      uy = p.uy + du.y * STEP,
      uz = p.uz + du.z * STEP;
    const ul = len(ux, uy, uz);
    ux /= ul;
    uy /= ul;
    uz /= ul;
    p.slap = 0;
    // Tumbado sobre la ladera, no sobre un suelo horizontal: ladera abajo
    // el palo llega hasta la nieve y no se queda en el aire a la altura del
    // cuerpo. Pierde casi toda la velocidad hacia el suelo.
    const n = geo.ground[k],
      un = ux * n.x + uy * n.y + uz * n.z;
    if (un < LIMIT) {
      const tx = ux - un * n.x,
        ty = uy - un * n.y,
        tz = uz - un * n.z;
      const keep = Math.sqrt(1 - LIMIT * LIMIT) / len(tx, ty, tz);
      ux = tx * keep + LIMIT * n.x;
      uy = ty * keep + LIMIT * n.y;
      uz = tz * keep + LIMIT * n.z;
      // Girar alrededor de k = n × u lleva el palo hacia la nieve.
      const q = 1 / Math.sqrt(1 - LIMIT * LIMIT),
        kx = (n.y * uz - n.z * uy) * q,
        ky = (n.z * ux - n.x * uz) * q,
        kz = (n.x * uy - n.y * ux) * q;
      const down = p.wx * kx + p.wy * ky + p.wz * kz;
      if (down > 0) {
        p.wx -= (1 + BOUNCE) * down * kx;
        p.wy -= (1 + BOUNCE) * down * ky;
        p.wz -= (1 + BOUNCE) * down * kz;
        p.slap = down;
        // Barrido a lo largo de la nieve, alrededor de e = u × k.
        const ex = uy * kz - uz * ky,
          ey = uz * kx - ux * kz,
          ez = ux * ky - uy * kx;
        const sweep = p.wx * ex + p.wy * ey + p.wz * ez;
        const stop = Math.sign(sweep) * Math.min(Math.abs(sweep), GRIP * (1 + BOUNCE) * down);
        p.wx -= stop * ex;
        p.wy -= stop * ey;
        p.wz -= stop * ez;
      }
    }
    p.ux = ux;
    p.uy = uy;
    p.uz = uz;
    const spin = p.wx * ux + p.wy * uy + p.wz * uz;
    p.wx -= spin * ux;
    p.wy -= spin * uy;
    p.wz -= spin * uz;
  }
  st.tick++;
}

const scratch = v3();
function cross(ax, ay, az, bx, by, bz) {
  return set(scratch, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
}

export function settled(st) {
  if ((st.tick - st.last) * STEP < QUIET) return false;
  for (const p of st.poles)
    if (p.ux * p.ux + p.uz * p.uz > 1e-6 || p.wx * p.wx + p.wy * p.wy + p.wz * p.wz > 1e-4) return false;
  return true;
}

export function kick(st, k, wx, wy, wz) {
  const p = st.poles[k];
  p.wx += wx;
  p.wy += wy;
  p.wz += wz;
  const spin = p.wx * p.ux + p.wy * p.uy + p.wz * p.uz;
  p.wx -= spin * p.ux;
  p.wy -= spin * p.uy;
  p.wz -= spin * p.uz;
}

// Punto más cercano entre el tramo que recorre una esfera en este paso y
// el eje de un palo (Ericson, Real-Time Collision Detection, 5.1.9).
function closest(p, q, a, b, out) {
  const d1x = q.x - p.x,
    d1y = q.y - p.y,
    d1z = q.z - p.z;
  const d2x = b.x - a.x,
    d2y = b.y - a.y,
    d2z = b.z - a.z;
  const rx = p.x - a.x,
    ry = p.y - a.y,
    rz = p.z - a.z;
  const aa = d1x * d1x + d1y * d1y + d1z * d1z,
    ee = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0,
    t = 0;
  if (aa <= 1e-12) t = clamp(f / ee, 0, 1);
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    const bb = d1x * d2x + d1y * d2y + d1z * d2z;
    const den = aa * ee - bb * bb;
    s = den > 1e-12 ? clamp((bb * f - c * ee) / den, 0, 1) : 0;
    t = (bb * s + f) / ee;
    if (t < 0) {
      t = 0;
      s = clamp(-c / aa, 0, 1);
    } else if (t > 1) {
      t = 1;
      s = clamp((bb - c) / aa, 0, 1);
    }
  }
  out.s = s;
  out.t = t;
  out.px = p.x + d1x * s;
  out.py = p.y + d1y * s;
  out.pz = p.z + d1z * s;
  out.qx = a.x + d2x * t;
  out.qy = a.y + d2y * t;
  out.qz = a.z + d2z * t;
  return len(out.px - out.qx, out.py - out.qy, out.pz - out.qz);
}

// Punto de un triángulo más cercano a p (Ericson, 5.1.5). Devuelve también
// las coordenadas baricéntricas para saber a qué altura y a qué palo toca.
function onTriangle(px, py, pz, a, b, c, out) {
  const abx = b.x - a.x,
    aby = b.y - a.y,
    abz = b.z - a.z;
  const acx = c.x - a.x,
    acy = c.y - a.y,
    acz = c.z - a.z;
  const apx = px - a.x,
    apy = py - a.y,
    apz = pz - a.z;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let v, w;
  if (d1 <= 0 && d2 <= 0) ((v = 0), (w = 0));
  else {
    const bpx = px - b.x,
      bpy = py - b.y,
      bpz = pz - b.z;
    const d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = px - c.x,
      cpy = py - c.y,
      cpz = pz - c.z;
    const d5 = abx * cpx + aby * cpy + abz * cpz,
      d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2,
      vb = d5 * d2 - d1 * d6,
      va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) ((v = 1), (w = 0));
    else if (d6 >= 0 && d5 <= d6) ((v = 0), (w = 1));
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) ((v = d1 / (d1 - d3)), (w = 0));
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) ((v = 0), (w = d2 / (d2 - d6)));
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const den = 1 / (va + vb + vc);
      v = vb * den;
      w = vc * den;
    }
  }
  out.v = v;
  out.w = w;
  out.qx = a.x + abx * v + acx * w;
  out.qy = a.y + aby * v + acy * w;
  out.qz = a.z + abz * v + acz * w;
  return len(px - out.qx, py - out.qy, pz - out.qz);
}

const near = {},
  face = {},
  P0 = v3(),
  P1 = v3(),
  A = v3(),
  B = v3(),
  corners = [v3(), v3(), v3(), v3()];

// Busca el primer contacto de cada pieza: palo interior (0), exterior (1)
// y lona (2). Devuelve el de mayor velocidad de aproximación.
function contacts(body, geo, st, dx, dy, dz, vx, vy, vz, found) {
  found.length = 0;
  const poles = st?.poles;
  for (let k = 0; k < 2; k++) {
    const p = poles?.[k],
      ux = p ? p.ux : 0,
      uy = p ? p.uy : 1,
      uz = p ? p.uz : 0;
    // Tumbado ya no frena: los esquís pasan por encima.
    if (ux * geo.ground[k].x + uy * geo.ground[k].y + uz * geo.ground[k].z < FLAT) continue;
    const top = GATE.tops[k],
      radius = GATE.radii[k];
    set(A, geo.x[k], geo.y, geo.z[k]);
    set(B, geo.x[k] + ux * top, geo.y + uy * top, geo.z[k] + uz * top);
    let best = null;
    for (let i = 0; i < body.n; i++) {
      set(P1, body.x[i], body.y[i], body.z[i]);
      set(P0, P1.x - dx, P1.y - dy, P1.z - dz);
      // Si ya estaba dentro al empezar el paso, el tubo se está doblando
      // alrededor de esa parte del cuerpo: no es un golpe nuevo.
      if (closest(P0, P0, A, B, near) < body.r[i] + radius) continue;
      const gap = closest(P0, P1, A, B, near);
      if (gap >= body.r[i] + radius) continue;
      const h = near.t * top;
      if (h < 0.12) continue;
      // Normal desde el eje del palo hacia la esfera.
      let nx = near.px - near.qx,
        ny = near.py - near.qy,
        nz = near.pz - near.qz;
      let nl = len(nx, ny, nz);
      if (nl < 1e-6) {
        nx = -vx;
        ny = 0;
        nz = -vz;
        nl = len(nx, ny, nz) || 1;
      }
      nx /= nl;
      ny /= nl;
      nz /= nl;
      // Sin componente a lo largo del palo: el impulso es perpendicular.
      const a = nx * ux + ny * uy + nz * uz;
      nx -= a * ux;
      ny -= a * uy;
      nz -= a * uz;
      nl = len(nx, ny, nz);
      if (nl < 1e-6) continue;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const pw = p ? cross(p.wx, p.wy, p.wz, ux * h, uy * h, uz * h) : set(scratch, 0, 0, 0);
      const approach = -((vx - pw.x) * nx + (vy - pw.y) * ny + (vz - pw.z) * nz);
      if (approach <= 0.05 || (best && approach <= best.approach)) continue;
      best = { piece: k, sphere: i, approach, nx, ny, nz, h, a: k, rx: ux * h, ry: uy * h, rz: uz * h };
    }
    if (best) found.push(best);
  }
  // La lona, como dos triángulos entre los dos palos. Suelta, el cuerpo ya
  // no la empuja: se la lleva por delante sin frenar. Con los dos palos
  // tumbados está en la nieve y los esquís le pasan por encima.
  if (st?.loose) return found;
  const pa = poles?.[0],
    pb = poles?.[1];
  if (pa && rise(pa, geo.ground[0]) < FLAT && rise(pb, geo.ground[1]) < FLAT) return found;
  const [c00, c01, c10, c11] = corners;
  const ua = pa ?? { ux: 0, uy: 1, uz: 0 },
    ub = pb ?? { ux: 0, uy: 1, uz: 0 };
  set(c00, geo.x[0] + ua.ux * GATE.low, geo.y + ua.uy * GATE.low, geo.z[0] + ua.uz * GATE.low);
  set(c01, geo.x[0] + ua.ux * GATE.high, geo.y + ua.uy * GATE.high, geo.z[0] + ua.uz * GATE.high);
  set(c10, geo.x[1] + ub.ux * GATE.low, geo.y + ub.uy * GATE.low, geo.z[1] + ub.uz * GATE.low);
  set(c11, geo.x[1] + ub.ux * GATE.high, geo.y + ub.uy * GATE.high, geo.z[1] + ub.uz * GATE.high);
  // Normal de la lona, orientada hacia la subida en reposo.
  let fx = (c10.y - c00.y) * (c01.z - c00.z) - (c10.z - c00.z) * (c01.y - c00.y),
    fy = (c10.z - c00.z) * (c01.x - c00.x) - (c10.x - c00.x) * (c01.z - c00.z),
    fz = (c10.x - c00.x) * (c01.y - c00.y) - (c10.y - c00.y) * (c01.x - c00.x);
  const fl = len(fx, fy, fz);
  if (fl < 1e-6) return found;
  fx /= fl;
  fy /= fl;
  fz /= fl;
  if (fx * geo.nx + fz * geo.nz < 0) ((fx = -fx), (fy = -fy), (fz = -fz));
  let best = null;
  for (let i = 0; i < body.n; i++) {
    const r = body.r[i];
    const x0 = body.x[i] - dx,
      y0 = body.y[i] - dy,
      z0 = body.z[i] - dz;
    if (onTriangle(x0, y0, z0, c00, c10, c11, face) < r || onTriangle(x0, y0, z0, c00, c11, c01, face) < r)
      continue;
    for (let sub = 1; sub <= 4; sub++) {
      const back = 1 - sub / 4;
      const px = body.x[i] - dx * back,
        py = body.y[i] - dy * back,
        pz = body.z[i] - dz * back;
      let gap = onTriangle(px, py, pz, c00, c10, c11, face),
        v = face.v + face.w,
        hu = face.w;
      if (gap >= r) {
        gap = onTriangle(px, py, pz, c00, c11, c01, face);
        v = face.v;
        hu = face.v + face.w;
      }
      if (gap >= r) continue;
      // Orientar la normal hacia el lado por donde llegó la esfera.
      const side =
        (body.x[i] - dx - face.qx) * fx + (body.y[i] - dy - face.qy) * fy + (body.z[i] - dz - face.qz) * fz;
      const sign = side < 0 ? -1 : 1;
      let nx = sign * fx,
        ny = sign * fy,
        nz = sign * fz;
      // Contra un borde, la normal va del borde a la esfera: un casco que
      // pasa por debajo levanta la lona en vez de empujarla de cara.
      const ex = px - face.qx,
        ey = py - face.qy,
        ez = pz - face.qz;
      const el = len(ex, ey, ez);
      if (el > 1e-4 && ex * nx + ey * ny + ez * nz > 0) ((nx = ex / el), (ny = ey / el), (nz = ez / el));
      const h = mix(GATE.low, GATE.high, hu);
      const va = pa ? cross(pa.wx, pa.wy, pa.wz, ua.ux * h, ua.uy * h, ua.uz * h) : set(scratch, 0, 0, 0);
      const wax = va.x,
        way = va.y,
        waz = va.z;
      const vb = pb ? cross(pb.wx, pb.wy, pb.wz, ub.ux * h, ub.uy * h, ub.uz * h) : set(scratch, 0, 0, 0);
      const wx = mix(wax, vb.x, v),
        wy = mix(way, vb.y, v),
        wz = mix(waz, vb.z, v);
      const approach = -((vx - wx) * nx + (vy - wy) * ny + (vz - wz) * nz);
      if (approach > 0.05 && (!best || approach > best.approach))
        best = { piece: 2, sphere: i, approach, nx, ny, nz, h, a: v };
      break;
    }
  }
  if (best) found.push(best);
  return found;
}

// Avanzar en cada paso las banderas que aún se mueven, en el orden en que
// se golpearon. También tras una recolocación: el reloj de la puerta sigue.
export function advancePoles(run) {
  const poles = run.poles;
  if (!poles?.size) return;
  for (const [key, st] of poles) {
    stepPanel(run.course.panels[key], st);
    if (settled(st)) poles.delete(key);
  }
}

const found = [];
// Resolver los golpes del paso actual. x0, y0 y z0 son la posición anterior
// del esquiador. Devuelve true si ha habido contacto.
export function strikeGates(s, x0, y0, z0) {
  const run = s;
  const poles = (run.poles ??= new Map());
  const course = s.course;
  const panels = gatePanels(course);
  const dx = s.x - x0,
    dy = s.y - y0,
    dz = s.z - z0;
  const vx = dx / STEP,
    vy = dy / STEP,
    vz = dz / STEP;
  let body = null,
    hit = false;
  for (let gi = Math.max(0, s.next - 1); gi <= s.next && gi < course.gates.length; gi++) {
    const g = course.gates[gi];
    if (Math.abs(g.d - s.d) > 4) continue;
    for (let k = 0; k < 2; k++) {
      const geo = panels[2 * gi + k];
      // Ni la mano extendida ni el tronco inclinado llegan más allá de 2,6 m.
      const ex = 0.5 * (geo.x[0] + geo.x[1]) - s.x,
        ez = 0.5 * (geo.z[0] + geo.z[1]) - s.z;
      if (ex * ex + ez * ez > 2.6 * 2.6) continue;
      body ??= (run.body ??= new ContactBody()).spheres(s);
      const st = poles.get(geo.key);
      contacts(body, geo, st, dx, dy, dz, vx, vy, vz, found);
      for (const c of found) {
        respond(s, geo, poles, c, body, vx, vy, vz);
        hit = true;
      }
    }
  }
  return hit;
}

function respond(s, geo, poles, c, body, vx, vy, vz) {
  let st = poles.get(geo.key);
  const first = !st;
  if (!st) {
    poles.set(geo.key, (st = restPanel(geo.key, s.ticks)));
    // Una lona suelta sigue en la nieve aunque los palos ya estén quietos.
    if (s.loose?.has(geo.key)) st.loose = true;
  }
  const mass = c.piece === 2 ? CLOTH : LOCAL[c.piece];
  const impulse = ((1 + BOUNCE) * c.approach) / (1 / mass + 1 / MASS);
  const kicks = [];
  // En la lona, cada palo recibe su parte según lo cerca que pegue. El punto
  // golpeado sale a (1 + e) veces la velocidad de aproximación.
  const u = c.piece === 2 ? c.a : c.piece;
  const norm = 1 / ((1 - u) * (1 - u) + u * u);
  for (let k = 0; k < 2; k++) {
    const share = (k ? u : 1 - u) * norm;
    if (!share) continue;
    const p = st.poles[k];
    // Giro alrededor del muelle: brazo desde el pivote por la dirección del empuje.
    const out = ((1 + BOUNCE) * c.approach * share) / (c.h * c.h);
    const t = cross(p.ux * c.h, p.uy * c.h, p.uz * c.h, -out * c.nx, -out * c.ny, -out * c.nz);
    let wx = t.x,
      wy = t.y,
      wz = t.z;
    const w = len(wx, wy, wz);
    if (w > 30) ((wx *= 30 / w), (wy *= 30 / w), (wz *= 30 / w));
    kick(st, k, wx, wy, wz);
    kicks.push(k, wx, wy, wz);
  }
  st.last = s.ticks;
  const part = body.part[c.sphere];
  // ¿Cede el velcro? Solo al empujar la lona, nunca al golpear el palo. Los
  // impulsos de este paso aún no han movido los palos.
  let loose = false,
    lean = 0;
  if (c.piece === 2) {
    const [p, q] = st.poles;
    lean = Math.acos(clamp(mix(p.uy, q.uy, c.a), -1, 1));
    if (!st.loose && tearLoad(part, c.approach, c.a, lean) >= TEAR.momentum) {
      loose = st.loose = true;
      (s.loose ??= new Set()).add(geo.key);
    }
  }
  // El esquiador recibe el impulso contrario, solo en horizontal.
  const ax = (impulse / MASS) * c.nx,
    az = (impulse / MASS) * c.nz;
  const sn = Math.sin(s.yaw),
    cs = Math.cos(s.yaw);
  const ahead = ax * sn - az * cs,
    across = ax * cs + az * sn;
  if (s.airborne) {
    s.forward = Math.max(0, s.forward + ahead);
    s.speed = Math.sqrt(s.forward * s.forward + s.up * s.up);
  } else s.speed = Math.max(0, s.speed + ahead * Math.sqrt(1 + s.grade * s.grade));
  const ground = s.airborne ? s.forward : s.speed / Math.sqrt(1 + s.grade * s.grade);
  const turn = clamp(across / Math.max(2, ground), -0.05, 0.05);
  // Las tablas no giran con el empujón: cambia el rumbo, no las espátulas.
  s.yaw = wrap(s.yaw + turn);
  s.skiAngle = clamp(s.skiAngle - turn, -1.25, 1.25);
  s.counter -= turn;
  s.gaze -= turn;
  // Reacción del cuerpo. El par vertical gira los hombros y el empujón
  // lateral desplaza la cadera sobre los pies, que sí cambia los apoyos.
  const i = c.sphere;
  const lx = body.x[i] - s.x,
    lz = body.z[i] - s.z;
  const torque = lz * (impulse * c.nx) - lx * (impulse * c.nz);
  s.counterRate = clamp(s.counterRate - torque / 2, -3, 3);
  s.balanceRate = clamp(s.balanceRate + 3.2 * across, -2.95, 2.95);
  const hit = {
    tick: s.ticks,
    t: s.clock,
    key: geo.key,
    gate: geo.gate,
    side: geo.side,
    piece: c.piece,
    part,
    arm: part >= 4 ? body.side[i] : 0,
    h: c.h,
    a: c.a,
    impulse,
    approach: c.approach,
    speed: s.speed,
    first,
    // Dirección del empuje sobre la puerta, en el mundo y respecto al esquiador.
    nx: -c.nx,
    nz: -c.nz,
    ahead: -(c.nx * sn - c.nz * cs),
    across: -(c.nx * cs + c.nz * sn),
    kicks,
  };
  // El golpe que suelta la lona guarda la velocidad del cuerpo: con ella sale
  // despedida la tela en el dibujo.
  if (c.piece === 2) hit.lean = lean;
  if (loose) Object.assign(hit, { loose: true, vx, vy, vz });
  (s.hits ??= []).push(hit);
  s.event('touch', hit);
}

// Reproducir la bandera desde sus golpes grabados. Mismo integrador, mismos
// pasos y mismo orden que en la bajada: el resultado es idéntico.
export function replayPanel(geo, list, tick, st) {
  // La copia guardada sirve si no hay que volver atrás. Los golpes nuevos
  // siempre llegan después del último paso integrado.
  if (st && (st.tick > tick || (st.next < list.length && list[st.next].tick < st.tick))) st = null;
  let i = st ? st.next : 0;
  if (!st) {
    if (!list.length || list[0].tick > tick) return null;
    st = restPanel(geo.key, list[0].tick);
    st.idle = false;
    st.slaps = [];
  }
  while (true) {
    // Golpes del paso en curso: se aplican después del avance de ese paso.
    while (i < list.length && list[i].tick === st.tick) {
      const k = list[i].kicks;
      for (let m = 0; m < k.length; m += 4) kick(st, k[m], k[m + 1], k[m + 2], k[m + 3]);
      if (list[i].loose) st.loose = true;
      st.last = st.tick;
      st.idle = false;
      i++;
    }
    if (st.tick >= tick) break;
    if (st.idle) {
      // En reposo hasta el próximo golpe.
      const next = i < list.length ? list[i].tick : Infinity;
      if (next > tick) {
        st.tick = tick;
        break;
      }
      st.tick = next;
      continue;
    }
    stepPanel(geo, st);
    for (let k = 0; k < 2; k++)
      if (st.poles[k].slap > 0.4) st.slaps.push({ tick: st.tick, pole: k, speed: st.poles[k].slap });
    if (settled(st)) {
      st.idle = true;
      for (const p of st.poles) Object.assign(p, pole());
    }
  }
  st.next = i;
  return st;
}
