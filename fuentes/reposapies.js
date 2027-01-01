import { mix, clamp, smooth } from './dem.js';

// Los pies de quien va en la silla seguida frente al reposapiés. Al bajar la
// barra cada persona aparta los esquís, deja pasar el apoyo, los levanta por
// encima y los posa uno detrás de otro. Al abrir hace el camino inverso.
//
// Todo depende de la fase del cable, de la hora y de la persona: rebobinar,
// acelerar o saltar a la llegada da la misma postura. Ver DECISIONES.md.

// Metros a la estación con la barra ya cerrada (armAngle, remontes.js).
export const CLOSED = 10.7;

// Apoyos en metros, respecto al tubo que los sujeta. La T de las sillas
// antiguas se reparte entre dos plazas; en Castanesa cada una tiene su taco
// entre las piernas. `front` y `back` van en el marco del viajero, sin la
// escala de la plaza, y cubren lo que pisa la tabla.
export const BAR = { top: -0.002, reach: 0.305, front: -0.576, back: -0.477 };
export const WEDGE = { top: -0.001, reach: 0.112, front: -0.584, back: -0.52 };

// Postura sentada: fijación de la tabla, rodilla y cadera. Y escala lateral de
// la plaza.
export const SEATED = { x: 0.12, y: 0.005, z: -0.569 },
  KNEE = { x: 0.114, y: 0.56, z: -0.44 },
  HIP = { x: 0.098, y: 0.572, z: 0 };
const WIDTH = 0.91,
  PITCH = 0.535;

const hash = (id, k) => {
  const s = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const bell = (u) => (u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0);

// Fases del cable en que la barra termina de cerrarse y empieza a abrirse.
export function restraintEvents(line) {
  const up = line.spans.filter((b) => b.up && !b.turn);
  const at = (b) => b.progress + ((CLOSED - b.fromStation) / (b.toStation - b.fromStation)) * b.interval;
  line.shut = at(up.find((b) => b.fromStation <= CLOSED && CLOSED < b.toStation));
  line.unlock = at(up.findLast((b) => b.toStation <= CLOSED && CLOSED < b.fromStation));
  // Entre estas dos fases nadie aparta los esquís: ya están posados.
  line.calm = line.shut + 5 * line.speed;
  line.stir = line.unlock - 3 * line.speed;
}

// Lado en que cada plaza tiene el tubo: compartido con la vecina, o ninguno
// si baja entre las piernas.
export const tubeSide = (line, i) => (line.single ? 0 : i % 2 ? -1 : 1);

// Segundos desde que la barra se cerró y desde que empieza a abrirse.
export function footrest(line, phase, i, out = {}) {
  out.closed = (phase - line.shut) / line.speed;
  out.opened = (phase - line.unlock) / line.speed;
  out.tube = tubeSide(line, i);
  // En la silla seguida las dos primeras plazas van juntas y la última, la
  // del jugador, sin nadie al lado (occupied, embarque.js).
  out.mate = i === 0 ? 1 : i === 1 ? -1 : 0;
  return out;
}

// ---------- reparto del tiempo ----------
// Segundos de cada paso para un pie, contados desde el cierre o la apertura.
// Con la T, el pie de fuera abre hueco y el de dentro pasa primero por encima.
function schedule(tube, id, sign) {
  const plan = {};
  const pace = 0.92 + 0.2 * hash(id, 1);
  const inner = tube ? sign === tube : sign === (hash(id, 1) < 0.5 ? -1 : 1);
  plan.asideFor = 1.2 * pace;
  plan.aside = -2.85 + 0.4 * hash(id, 2) + (inner ? 0.13 + 0.12 * hash(id, 3) : 0);
  // Una de cada cuatro personas se acomoda con más calma.
  plan.overFor = 1.2 * pace;
  plan.over =
    0.02 +
    0.45 * hash(id, 5) +
    (hash(id, 7) < 0.25 ? 0.7 + 1.1 * hash(id, 8) : 0) +
    (inner ? 0 : 0.52 + 0.55 * hash(id, 6));
  // La barra no se levanta hasta que las dos tablas están fuera.
  plan.offFor = 1.15 * pace;
  plan.off = -0.05 - 0.3 * hash(id, 9) - plan.offFor - (inner ? 0 : 0.34 + 0.3 * hash(id, 10));
  plan.backFor = 1.25 * pace;
  plan.back = 1.12 + 0.2 * hash(id, 12) + (inner ? 0 : 0.12 + 0.12 * hash(id, 13));
  return plan;
}
// Segundos tras el cierre en que cada tabla toca el apoyo, para el sonido.
export const landings = (tube, id) =>
  [-1, 1]
    .map((sign) => habits(tube, id, sign))
    .map((p) => p.over + p.overFor)
    .sort((a, b) => a - b);

const leaving = (ride) => ride.closed + ride.opened < 0;

// ---------- gestos con la barra cerrada ----------
// Muy espaciados, en ventanas de 11 s. Cada ventana decide si hay gesto,
// cuál, con qué pie y cuándo empieza.
const envelope = (x, length) => smooth(x / 0.42) * smooth((length - x) / 0.48);
const WINDOW = 11;
function gesture(id, sign, clock, out, gap) {
  const offset = WINDOW * hash(id, 11);
  const k = Math.floor((clock + offset) / WINDOW);
  const x = clock + offset - k * WINDOW;
  const seed = id * 31 + k;
  if (hash(seed, 12) > 0.27) return;
  const kind = Math.floor(hash(seed, 13) * 3);
  const length = kind === 2 ? 1.7 : 2.3 + 0.5 * hash(seed, 14);
  const start = 0.4 + (WINDOW - length - 0.8) * hash(seed, 15);
  const e = envelope(x - start, length);
  if (e <= 0) return;
  const u = (x - start) / length;
  const own = sign === (hash(seed, 16) < 0.5 ? -1 : 1);
  if (kind === 0 && own) {
    // Recolocar la bota: se levanta, se acomoda y vuelve a su sitio.
    out.lift += 0.031 * e;
    out.pitch += 0.07 * e;
    out.yaw += 0.03 * Math.sin(Math.PI * u) * e * sign;
  } else if (kind === 1 && own) {
    // Girar el tobillo dos veces, con la tabla en el aire.
    out.lift += 0.022 * e;
    out.yaw += sign * 0.03 * (1 + Math.sin(4 * Math.PI * u - 1.57)) * e;
    out.pitch += 0.05 * e + 0.035 * Math.sin(4 * Math.PI * u + 1.2) * e;
  } else if (kind === 2) {
    // Chocar las espátulas dos veces para soltar la nieve.
    const tap = Math.sin(2 * Math.PI * u) ** 2;
    out.lift += 0.016 * e;
    out.pitch += 0.04 * e;
    out.yaw -= sign * gap * tap * e;
  }
}

// ---------- recorrido de cada pie ----------
// Alturas y cabeceos del recorrido.
const HOLD = 0.018,
  HIGH = 0.088;
const step = { aside: 0, lift: 0, reach: 0, pitch: 0, yaw: 0, tilt: 0, spread: 0, swing: 1, weight: 0 };

// Carriles laterales de un pie, en metros desde el centro de la plaza: el de
// espera, fuera del ancho del apoyo, y el de descanso, encima de él.
function lane(tube, id, sign) {
  const spare = 0.012 * hash(id, 4);
  if (!tube) return { out: sign, away: sign * (WEDGE.reach + 0.073 + 0.4 * spare), rest: sign * 0.102 };
  const out = -tube,
    end = BAR.reach - PITCH / 2;
  const inner = sign === tube;
  return {
    out,
    away: out * (end + 0.113 + spare + (inner ? 0 : 0.214)),
    rest: out * (inner ? -0.142 : 0.036),
  };
}

// Lo que cada pie hace siempre igual: su ritmo, sus carriles y sus alturas. Se
// calcula una vez por persona, pie y lado del tubo, y vale para toda la estación.
const known = [];
function habits(tube, id, sign) {
  // Cada pie tiene su propia medida: las dos tablas nunca van a la par.
  const own = id * 2 + (sign > 0 ? 1 : 0),
    key = own * 3 + tube + 1;
  if (known[key]) return known[key];
  const resting = 0.025 + 0.035 * hash(own, 4);
  return (known[key] = {
    ...schedule(tube, id, sign),
    ...lane(tube, id, sign),
    resting,
    touch: resting + 0.075 + 0.03 * hash(own, 5),
    tips: 0.17 + 0.06 * hash(own, 3),
    high: HIGH + 0.014 * hash(own, 2),
  });
}

// Desplazamiento del punto de apoyo de la tabla: `aside` hacia +x, `lift`
// hacia arriba y `reach` hacia el asiento. Cabeceo y guiñada se suman a la
// postura sentada; `tilt` es cuánto sigue la tabla la inclinación de la
// pierna y `swing` cuánto conserva del balanceo de las piernas colgando.
// `sole(desde, hasta, cabeceo)` da el punto más bajo de la tabla entre esas
// distancias a la fijación.
export function footing(ride, id, sign, clock, delta, sole) {
  const { tube } = ride;
  const p = habits(tube, id, sign);
  const { away, rest, out, resting, touch, tips, high } = p;
  const pad = tube ? BAR : WEDGE;
  // Con la T las espátulas abren hacia el lado libre. Con el apoyo individual
  // siguen al frente: a cada lado está la tabla del vecino.
  const fan = tube ? 0.04 : 0,
    trail = tube ? 0.075 : 0.02;
  const home = sign * SEATED.x * WIDTH;
  // Sobre el apoyo, el punto más bajo de la suela toca su tope.
  const at = SEATED.z + delta;
  const seat = (pitch) => pad.top - sole(at - pad.back, at - pad.front, pitch) - SEATED.y;

  let x = home,
    calm = 0,
    open = 1;
  step.lift = step.reach = step.pitch = step.yaw = step.tilt = step.spread = step.weight = 0;
  step.swing = 1;
  // Apartar o recoger la pierna: la bota se separa un poco, la puntera se
  // queda atrás en el arranque y la tabla queda colgando a un lado.
  const swing = (u, direction) => {
    const g = smooth(u),
      pass = bell(u);
    x = mix(home, away, g);
    open = g;
    step.lift = HOLD * g + 0.03 * pass;
    step.pitch = 0.055 * g + 0.075 * pass;
    step.yaw = out * (fan * g - trail * direction * pass);
    step.reach = -0.02 * pass;
    step.tilt = 1;
    step.swing = 1 - 0.5 * g;
    step.weight = 1;
  };
  const settled = (since) => {
    // La tabla llega con la puntera alta y se vence sobre el apoyo.
    const pitch = resting + (touch - resting) * Math.exp(-since / 0.2) * Math.cos(8 * since);
    x = rest;
    step.pitch = pitch;
    step.lift = seat(pitch);
    step.swing = 0;
    step.weight = 1;
  };
  if (leaving(ride)) {
    const t = ride.closed;
    const u = clamp((t - p.over) / p.overFor, 0, 1);
    if (t >= p.over + p.overFor) {
      const since = t - p.over - p.overFor;
      settled(since);
      calm = smooth((since - 1.6) / 1.5);
    } else if (u > 0) {
      // Por encima del apoyo: subir, cruzar y dejar caer la pierna.
      const up = smooth(u / 0.4),
        cross = smooth((u - 0.16) / 0.6),
        s = clamp((u - 0.52) / 0.48, 0, 1);
      const fall = s * s * (2 - s);
      x = mix(away, rest, cross);
      step.pitch = mix(mix(0.055, tips, up), touch, fall);
      step.lift = mix(mix(HOLD, high, up), seat(touch), fall);
      step.yaw = out * (fan * (1 - cross) + trail * bell((u - 0.16) / 0.6));
      step.reach = -0.02 * up * (1 - fall);
      step.tilt = 1 - fall;
      step.swing = 0.5 * (1 - up);
      step.weight = 1;
    } else if (t > p.aside) swing(clamp((t - p.aside) / p.asideFor, 0, 1), 1);
    else open = 0;
  } else {
    const t = ride.opened;
    const u = clamp((t - p.off) / p.offFor, 0, 1);
    if (t <= p.off) {
      settled(9);
      calm = smooth((p.off - 0.5 - t) / 1.5);
    } else if (u < 1) {
      const up = smooth(u / 0.36),
        cross = smooth((u - 0.18) / 0.62),
        down = smooth((u - 0.6) / 0.4);
      x = mix(rest, away, cross);
      step.pitch = mix(mix(resting, tips, up), 0.055, down);
      step.lift = mix(mix(seat(resting), high, up), HOLD, down);
      step.yaw = out * (fan * cross - trail * bell((u - 0.18) / 0.62));
      step.reach = -0.02 * up * (1 - down);
      step.tilt = up;
      step.swing = 0.5 * down;
      step.weight = 1;
    } else {
      const v = (t - p.back) / p.backFor;
      if (v < 1) swing(1 - Math.max(0, v), -1);
      else open = 0;
    }
  }
  if (calm > 0) {
    const lift = step.lift,
      pitch = step.pitch;
    step.lift = step.pitch = 0;
    gesture(id, sign, clock, step, tube ? 0.012 : 0.05);
    step.lift = lift + calm * step.lift;
    step.pitch = pitch + calm * step.pitch;
    step.yaw *= calm;
  }
  step.aside = (x - home) / WIDTH;
  // Las rodillas se abren para no rozarse: las dos con el tubo en medio y, con
  // la T, sólo la de fuera, porque junto a la otra cuelgan los bastones.
  step.spread = (tube ? (sign === tube ? 0 : 0.025) : 0.06) * open;
  return step;
}

// ---------- el resto del cuerpo ----------
// La barra pasa a un palmo de la cara. Quien va sentado echa la cabeza atrás
// mientras cruza y recoge los bastones junto al asiento hasta que se abre.
export const recoil = (bar) => smooth((1.9 - bar) / 0.95) * smooth(bar / 0.33);
export const gather = (bar) => smooth((2.5 - bar) / 0.5);
// Cuánto acompañan el tronco y la vista. `sway` es el desplazamiento medio de
// las dos piernas y `look` cuánto se mira hacia los pies.
const body = { sway: 0, look: 0 };
export function balance(ride, id) {
  const { tube } = ride;
  body.sway = 0;
  let start = Infinity,
    end = -Infinity;
  const closing = leaving(ride),
    t = closing ? ride.closed : ride.opened;
  for (const sign of [-1, 1]) {
    const p = habits(tube, id, sign);
    const { away, rest } = p;
    const home = sign * SEATED.x * WIDTH;
    const first = closing ? smooth((t - p.aside) / p.asideFor) : smooth((t - p.off) / p.offFor),
      then = closing ? smooth((t - p.over) / p.overFor) : smooth((t - p.back) / p.backFor);
    const from = closing ? 0 : rest - home,
      to = closing ? rest - home : 0;
    body.sway += 0.5 * mix(mix(from, away - home, first), to, then);
    start = Math.min(start, closing ? p.aside : p.off);
    end = Math.max(end, closing ? p.over + p.overFor : p.back + p.backFor);
  }
  // La vista baja un poco antes de mover los pies y vuelve al valle al acabar.
  body.look = smooth((t - start + 0.45) / 0.6) * smooth((end - (closing ? 0 : 0.7) - t) / 0.7);
  return body;
}

// ---------- las demás sillas ----------
// Quien viaja en ellas es una instancia de una postura horneada. Sus pies hacen
// el mismo recorrido (`footing`), pero la pierna la mueve el programa de
// vértices: cuatro números por persona, en huecos de la propia instancia.
//
// Cada vértice horneado lleva en `paint.w` a qué pertenece: 32 + 4 × grupo +
// peso. Grupos: pierna izquierda, pierna derecha, bastones de la izquierda y de
// la derecha. El peso va de la cadera (0) a la rodilla (1) y la bota (2).
export const LIMB = 32;

const code = (v, from, size, steps) => clamp(Math.round(((v - from) / size) * steps), 0, steps);
// Dos números enteros por pie, exactos en un flotante de 24 bits.
export function packFoot(out, k, { aside, lift, pitch, yaw, spread }, roll) {
  out[k] =
    8192 * code(aside, -0.4, 0.8, 2000) + 16 * code(lift, -0.04, 0.2, 500) + code(spread, 0, 0.03, 15);
  out[k + 1] =
    65536 * code(pitch, 0, 0.375, 250) + 256 * code(roll, -0.5, 1, 250) + code(yaw, -0.125, 0.25, 250);
  return out;
}

// Siempre con punto decimal y, si es negativo, entre paréntesis.
const f = (n) => (n < 0 ? '(' + n.toFixed(6) + ')' : n.toFixed(6));
const thigh = (HIP.x - KNEE.x) ** 2 + (HIP.y - KNEE.y) ** 2 + (HIP.z - KNEE.z) ** 2;
const shin = (SEATED.x - KNEE.x) ** 2 + (SEATED.y + 0.17 - KNEE.y) ** 2 + (SEATED.z + 0.02 - KNEE.z) ** 2;
// Sólo operaciones entre escalares: `pruebas/reposapies.mjs` ejecuta este mismo
// texto para comprobar que las sillas vecinas tampoco se atraviesan. Los números
// se separan con productos por potencias de dos, que en cualquier GPU son
// exactos. Una división o `mod` pueden quedarse cortos en un teléfono y mandar
// la bota a otro sitio.
export const stride = `
 void stride(inout vec3 p,float limb,vec2 left,vec2 right){
  float tag=limb-${f(LIMB)};
  float group=floor(tag*.25);
  float w=tag-4.*group;
  float side=2.*group-4.*floor(group*.5)-1.;
  float one=side<0.?left.x:right.x;
  float two=side<0.?left.y:right.y;
  float high=floor(one*.0001220703125);
  float low=one-8192.*high;
  float aside=high*.0004-.4;
  // La pierna que se abre empuja los bastones que cuelgan a su lado. Posada
  // sobre la T no llega a tocarlos.
  if(group>1.){p.x+=side*max(0.,side*aside-.03)*w;return;}
  float mid=floor(low*.0625);
  float lift=mid*.0004-.04;
  float spread=(low-16.*mid)*.002;
  high=floor(two*.0000152587890625);
  low=two-65536.*high;
  mid=floor(low*.00390625);
  float pitch=high*.0015;
  float roll=mid*.004-.5;
  float yaw=(low-256.*mid)*.001-.125;
  // La bota y la tabla giran en la fijación. De la caña basta el tobillo.
  float u=w<2.?0.:p.x-side*${f(SEATED.x)};
  float v=w<2.?.17:p.y-${f(SEATED.y)};
  float l=w<2.?-.02:${f(SEATED.z)}-p.z;
  float a=u*cos(roll)-v*sin(roll);
  float b=v*cos(roll)+u*sin(roll);
  float d=l*cos(pitch)-b*sin(pitch);
  float x=side*${f(SEATED.x)}+aside+a*cos(yaw)+d*sin(yaw);
  float y=${f(SEATED.y)}+lift+b*cos(pitch)+l*sin(pitch);
  float z=${f(SEATED.z)}+a*sin(yaw)-d*cos(yaw);
  if(w>=2.){p.x=x;p.y=y;p.z=z;return;}
  // Rodilla: el muslo y la caña conservan su largo.
  float hx=x-side*${f(HIP.x)};
  float hy=y-${f(HIP.y)};
  float hz=z-${f(HIP.z)};
  float reach=sqrt(hx*hx+hy*hy+hz*hz);
  float r=clamp((${f(thigh - shin)}+reach*reach)/(2.*reach),0.,${f(Math.sqrt(thigh))});
  float bx=side*(${f(KNEE.x - HIP.x)}+spread);
  float by=${f(KNEE.y - HIP.y)};
  float bz=${f(KNEE.z - HIP.z)};
  float t=(bx*hx+by*hy+bz*hz)/(reach*reach);
  float sx=bx-t*hx;
  float sy=by-t*hy;
  float sz=bz-t*hz;
  float k=sqrt(max(0.,${f(thigh)}-r*r)/(sx*sx+sy*sy+sz*sz));
  float kx=hx*r/reach+sx*k-side*${f(KNEE.x - HIP.x)};
  float ky=hy*r/reach+sy*k-by;
  float kz=hz*r/reach+sz*k-bz;
  // Muslo entre cadera y rodilla, caña entre rodilla y tobillo.
  float m=max(0.,w-1.);
  float q=min(1.,w);
  p.x+=mix(kx*q,x-side*${f(SEATED.x)},m);
  p.y+=mix(ky*q,y-${f(SEATED.y + 0.17)},m);
  p.z+=mix(kz*q,z-${f(SEATED.z + 0.02)},m);
 }
`;
