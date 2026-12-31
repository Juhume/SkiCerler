import { clamp, mix, smooth, wrap } from './dem.js';
import {
  LEGS,
  bodyState,
  moveBody,
  offBalance,
  settle,
  staggerTime,
  takeOff,
  touchDown,
} from './cuerpo.js';
import { t } from './idioma.js';

export const STEP = 1 / 120;
// Masa del esquiador con su equipo, en kg. golpes.js la usa en los choques.
export const MASS = 82;
const G = 9.81,
  CONTACT = 0.73,
  TAIL = 0.8,
  NOSE = 1.02;
const damp = (a, b, rate) => mix(a, b, 1 - Math.exp(-rate * STEP));
const limit = (x, r) => clamp(x, -r, r);
const sample = (s, x, z) => s.snow.contactHeight(x, z);

// Presets de juego. El rozamiento de la suela y la resistencia transversal
// del canto son propiedades diferentes. Los nombres siguen el parte de nieve
// de las estaciones; los coeficientes son de juego, no medidas. Los
// identificadores (pista, dura, suelta) son los de las marcas guardadas.
export const SNOWS = {
  pista: {
    name: t('nieve.pista'),
    detail: t('nieve.pistaDetalle'),
    mu: 0.041,
    grip: 1,
    bite: 1,
    plow: 1,
    spray: 1,
    tone: 1,
  },
  dura: {
    name: t('nieve.dura'),
    detail: t('nieve.duraDetalle'),
    mu: 0.027,
    grip: 0.75,
    bite: 0.79,
    plow: 0.82,
    spray: 0.46,
    tone: 1.32,
  },
  suelta: {
    name: t('nieve.suelta'),
    detail: t('nieve.sueltaDetalle'),
    mu: 0.078,
    grip: 0.91,
    bite: 0.8,
    plow: 1.13,
    spray: 1.8,
    tone: 0.68,
  },
};

const INITIAL = {
  ...bodyState,
  turn: 0,
  brake: 0,
  tuck: 0,
  bank: 0,
  steer: 0,
  keyTime: 0,
  intent: 0,
  intentGate: 0,
  skid: 0,
  airborne: false,
  up: 0,
  airTurn: 0,
  airTime: 0,
  airDistance: 0,
  forward: 0,
  height: 0,
  wasJump: false,
  charge: 0,
  load: 1,
  skiAngle: 0,
  flex: 0,
  pressure: 0.5,
  crouch: 0,
  cooldown: 0,
  wasHeld: false,
  impact: 0,
  edge: 0,
  flexRate: 0,
  fore: 0.5,
  pole: 0,
  push: 0,
  startPush: 0,
  cross: 0,
  angular: 0,
  pivotRate: 0,
  roll: 0,
  pitch: 0,
  slope: 0,
  grade: 0,
  wedge: 0,
  lateral: 0,
  contact: 1,
  stance: 0.18,
  lead: 0,
  rawLoad: 1,
  acceleration: 0,
  // Absorción de una rasante: cota y velocidad del cuerpo en caída libre, y
  // lo que las piernas llevan estirado por debajo, en m. Una vez gastado el
  // recorrido hay que soltar y volver a flexionar. Lo último es el tiempo que
  // se lleva flexionado, en s.
  hipHeight: 0,
  hipForward: 0,
  hipUp: 0,
  stretch: 0,
  spent: false,
  coiled: 0,
  // Inclinación natural en el aire, velocidad de cabeceo, gravedad de una
  // recepción sentada, lo que le queda y compresión de una muy dura.
  poise: 0,
  pitchRate: 0,
  upset: 0,
  upsetTime: 0,
  sink: 0,
};
const MOTION = ['x', 'y', 'z', 'yaw', 'd', 'speed', ...Object.keys(INITIAL)];

// Las dos huellas se reutilizan en el bucle de 120 Hz. Las copias para
// práctica se guardan por valor, sin compartir objetos mutables con la bajada.
const foot = (side) => ({
  side,
  weight: 0.5,
  edge: 0,
  attack: 0,
  slip: 0,
  force: 0,
  bend: 0,
  drag: 0,
  excess: 0,
  frontLoad: 0,
  bootLoad: 0,
  rearLoad: 0,
});
export function snapshot(s) {
  const copy = Object.fromEntries(MOTION.map((k) => [k, s[k]]));
  copy.left = { ...s.left };
  copy.right = { ...s.right };
  if (s.edging) copy.edging = Object.assign(new EdgeControl(), s.edging);
  return copy;
}

export function placeSkier(s, d, speed) {
  const p = s.course.at(d);
  s.flight = null;
  Object.assign(s, INITIAL, { x: p.x, z: p.z, yaw: p.yaw, d, speed, left: foot(-1), right: foot(1) });
  s.p = { ...p, offset: 0, error: 0 };
  s.y = sample(s, s.x, s.z);
  s.grade = s.snow.grade(s.x, s.z, s.yaw);
  s.cross = s.snow.grade(s.x, s.z, s.yaw + Math.PI * 0.5);
  survey(s);
  s.pitch = s.slope;
  s.roll = Math.atan(s.cross * Math.cos(s.slope));
  s.load = s.contact = 1 / Math.hypot(1, s.grade, s.cross);
  distribute(s, s.left, 0.5);
  distribute(s, s.right, 0.5);
}

// T es la tangente de la velocidad, B la perpendicular hacia la derecha en
// el plano de nieve. u y w son distancias físicas sobre esos dos ejes.
// El desplazamiento entre botas se mide perpendicular a los esquís.
function probe(s, k, sin, cos, cf, sf, cr, sr) {
  const i = k.side,
    toe = s.skiAngle - i * s.wedge;
  const u = i * (s.lead * cos - s.stance * sin),
    w = i * (s.lead * sin + s.stance * cos);
  const c = Math.cos(s.yaw),
    a = Math.sin(s.yaw);
  const forward = u * cf - w * sf * sr,
    right = w * cr;
  const x = s.x + forward * a + right * c,
    z = s.z - forward * c + right * a;
  const lf = CONTACT * (Math.cos(toe) * cf - Math.sin(toe) * sf * sr);
  const lr = CONTACT * Math.sin(toe) * cr;
  const dx = lf * a + lr * c,
    dz = lr * a - lf * c;
  k.x = x;
  k.z = z;
  k.mid = sample(s, x, z);
  k.tip = sample(s, x + dx, z + dz);
  k.tail = sample(s, x - dx, z - dz);
  k.rise = (k.tip - k.tail) / (2 * CONTACT);
  k.bump = (k.tip + k.tail) * 0.5 - k.mid;
  k.toe = toe;
  k.yaw = Math.atan2(dx, -dz);
  k.pitch = Math.atan2(k.tip - k.tail, 2 * Math.hypot(dx, dz));
}

function survey(s) {
  const cf = 1 / Math.hypot(1, s.grade),
    sf = s.grade * cf;
  const cr = 1 / Math.hypot(1, s.cross * cf),
    sr = s.cross * cf * cr;
  const sin = Math.sin(s.skiAngle),
    cos = Math.cos(s.skiAngle);
  const l = s.left,
    r = s.right;
  probe(s, l, sin, cos, cf, sf, cr, sr);
  probe(s, r, sin, cos, cf, sf, cr, sr);
  // Deshacer la cuña y el adelanto del esquí interior al reconstruir el plano.
  const along = ((l.rise + r.rise) * 0.5) / Math.cos(s.wedge);
  const across = (r.mid - l.mid - 2 * s.lead * along) / (2 * s.stance);
  s.grade = limit((along * cos - across * sin) / cf, 2.4);
  s.cross = limit((along * sin + across * cos + sf * sr * s.grade) / cr, 2.4);
  s.slope = Math.atan(s.grade);
}

// Una tecla tiene dos posiciones. La duración del toque modula el apoyo
// inicial a velocidad de descenso. El mando, el arrastre y Mayús ya gradúan
// la fuerza. Al invertir un giro o clavar el freno hace falta todo el canto.
function steering(s, input, brake) {
  const steer = limit(input.steer || 0, 1);
  if (!input.digital || !steer) {
    s.keyTime = 0;
    return steer;
  }
  const change = steer * s.edge < -0.22;
  const held = steer * s.keyTime > 0 ? Math.abs(s.keyTime) : 0;
  const full = 0.21;
  s.keyTime = Math.sign(steer) * (change || brake || s.airborne ? full : Math.min(full, held + STEP));
  const speed = smooth((s.speed - 5) / 13);
  const progress = smooth(Math.abs(s.keyTime) / mix(0.12, full, speed));
  return steer * (1 - 0.7 * speed * (1 - progress));
}

// La guía en contrarreloj sigue la pista, no las puertas: quien no gira falla
// las que se separan del eje. Cuando el jugador gira, lee hacia dónde apunta.
// `intent` va de 0, el eje, a 1, un rumbo que ya pasa entre los palos. Sólo la
// cambian sus órdenes: al soltar se conserva y con la siguiente puerta se vuelve
// a leer. Los ángulos son desvíos respecto a los esquís, a la derecha positivos.
// Esquí libre y los itinerarios (`aimAt`) no tienen puertas y siguen el eje.
const SIGHT = 50; // metros a los que se mira la puerta en línea recta
const BEND = 4; // metros que esa recta puede separarse del eje en una curva
const POLE = 1.6; // metros que se dejan hasta cada palo
const FINISH = 0.6; // parte del giro a partir de la cual la guía lo termina
const NARROW = 0.15; // radianes: por debajo, el eje y la puerta son casi el mismo rumbo
const FORGET = 0.6; // segundos girando hacia otro lado hasta olvidar la puerta
function gateHeading(s, road, steer) {
  const g = s.freeSki || s.course.aimAt ? null : s.course.gates?.[s.next];
  if (!g) return null;
  // Más lejos, el camino a la puerta se mide sobre el eje para no atajar en
  // las curvas.
  const left = Math.max(5, g.d - s.p.d),
    look = Math.min(left, SIGHT),
    c = s.course.at(s.p.d + look),
    cos = Math.cos(c.yaw),
    sin = Math.sin(c.yaw);
  // En una curva cerrada esa recta se sale de la pista: en la salida de Marmotas
  // cruza la caseta. Manda el eje hasta que la pista se endereza.
  const bow = (look * Math.abs(wrap(c.yaw - s.course.at(s.p.d).yaw))) / 8;
  if (bow > BEND) return null;
  // En vuelo se giran las tablas, no la trayectoria: el rumbo elegido es el suyo.
  const yaw = s.airborne ? s.yaw + s.skiAngle + s.airTurn : s.yaw,
    axis = wrap(road - yaw);
  const toward = (offset) => {
    const o = mix(s.p.offset, offset, look / left);
    return wrap(Math.atan2(c.x + cos * o - s.x, s.z - c.z - sin * o) - yaw);
  };
  const half = Math.max(0, g.r - POLE),
    lo = toward(g.offset - half),
    hi = toward(g.offset + half);
  const miss = lo > 0 ? lo : hi < 0 ? hi : 0;
  const turned = 1 - Math.min(1, Math.abs(miss) / Math.max(NARROW, Math.abs(axis - miss)));
  const intent = Math.min(1, turned / FINISH);
  if (s.intentGate !== s.next) {
    s.intentGate = s.next;
    if (s.intent) s.intent = intent;
  }
  if (Math.abs(steer) > 0.02) s.intent = Math.max(intent, s.intent - STEP / FORGET);
  return { aim: axis + s.intent * (miss - axis), centre: toward(g.offset) };
}

function controls(s, input) {
  const v = s.speed;
  s.cooldown = Math.max(0, s.cooldown - STEP);
  s.impact *= Math.exp(-8 * STEP);
  const brake = clamp(Number(input.brake) || 0, 0, 1);
  const tuck = clamp(Number(input.tuck) || 0, 0, 1) * (1 - brake);
  const steer = steering(s, input, brake);
  const effort = Math.abs(steer);
  let assist = 0,
    automatic = 0,
    gate = null;
  if (s.mode === 'guia') {
    const ahead = clamp(5 + v * 1.18, 10, 30),
      pos = s.p;
    const d = pos.d + ahead;
    const target = s.course.at(d, s.course.aimAt?.(d));
    const aim =
      pos.d + ahead > s.course.length
        ? target.yaw - Math.atan2(pos.offset, ahead)
        : Math.atan2(target.x - s.x, s.z - target.z);
    // En el aire no corrige el rumbo ni frena. Sólo se queda con lo que se gira.
    gate = gateHeading(s, aim, steer);
    if (!s.airborne) {
      const arc = wrap(target.yaw - pos.yaw);
      automatic = clamp((Math.abs(arc) * v - 5.8) * 0.16 + (v - 18.2) * 0.24, 0, 0.94);
      if (s.course.tightBends) {
        // La llegada es una zona de encuentro. Soltar velocidad antes del cruce.
        const stop = Math.sqrt(5.5 + 4.25 * Math.max(0, s.course.length - pos.d - 3));
        automatic = Math.max(automatic, clamp(0.42 * (v - stop), 0, 1));
        for (const turn of s.course.tightBends) {
          const remaining = turn.d - pos.d;
          if (remaining < -5 || remaining > 48) continue;
          const safe = Math.sqrt(23 + 3.75 * Math.max(0, remaining - 7));
          automatic = Math.max(automatic, clamp(0.39 * (v - safe), 0, 0.96));
        }
      }
      const heading = gate ? gate.aim : wrap(aim - s.yaw);
      assist = limit((heading * 1.95 - s.turn * 0.22) / clamp(11.6 / Math.max(3, v), 0.36, 1.3), 1);
    }
  }
  let correction = assist * (1 - 0.88 * effort);
  if (steer * correction < 0) {
    if (gate) {
      // Una orden que acerca a la puerta no se toca. La que ya se pasa de ella
      // la contiene la guía con más fuerza cuanto más clara es la intención.
      correction = steer * gate.centre > 0 ? 0 : assist * (1 - 0.88 * effort * (1 - s.intent));
    }
    // Al oponerse, la guía deja al menos la mitad del giro solicitado.
    // Cerca del centro recupera su autoridad gradualmente al soltar.
    const cap = mix(1, 0.5 * effort, smooth(effort / 0.1));
    correction = limit(correction, cap);
  }
  const aim = limit(steer + correction, 1);
  s.steer = damp(s.steer, aim, 13);
  s.brake = damp(s.brake, Math.max(brake, automatic), 9);
  s.tuck = damp(s.tuck, tuck * (1 - automatic), 6);
  s.crouch = damp(s.crouch, input.jump ? 1 : 0.66 * s.tuck, 10);
  if (!input.jump) s.spent = false;
  if (!s.airborne && input.jump && s.cooldown <= 0 && !s.spent) s.charge = Math.min(0.55, s.charge + STEP);
  const release = !input.jump && s.wasHeld && s.charge > 0 && s.cooldown <= 0;
  s.wasHeld = !!input.jump;
  if (release) {
    // Impulso normal en m/s. La carga acaba a los 0,5 s. Una recepción
    // anterior no sirve de trampolín y derrapar deja menos apoyo para saltar.
    const extension = 1.5 + 1.69 * smooth(s.charge / 0.5);
    const support = clamp(0.64 + 0.37 * Math.sqrt(s.contact), 0.64, 1.035);
    const grip = 1 - 0.12 * s.skid - 0.09 * s.brake - 0.17 * (1 - s.condition.bite);
    // Lo que ya se ha estirado al absorber no vuelve a empujar.
    launch(s, extension * support * grip * (1 - s.stretch / LEGS));
  }
  if (!input.jump || s.airborne) s.charge = 0;
  s.coiled = s.charge ? s.coiled + STEP : 0;
}

// Un ciclo de clavado, empuje y recobro de bastones. En manual sólo se inicia
// al pulsar avanzar. Fuera del empuje la única propulsión procede del desnivel.
function poles(s) {
  // Salida desde parado sobre las cuatro plataformas casi horizontales.
  // Se usan ciclos reales de bastón, sin asignar velocidad al esquiador.
  if (s.startPush > 0) {
    s.startPush =
      s.d >= 8 || s.speed >= 5.4 || s.brake > 0.15 || s.charge > 0 ? 0 : Math.max(0, s.startPush - STEP);
  }
  if (s.brake > 0.15 || s.charge > 0 || s.airborne) s.pole = 0;
  else if (
    s.pole <= 0 &&
    ((s.startPush > 0 && s.speed < 5) ||
      (s.tuck > 0.14 && s.speed < 5.4) ||
      (s.mode === 'guia' && s.speed < 2.8 && s.grade > -0.12))
  ) {
    s.pole = 1;
    s.event('pole', s.speed);
  }
  const phase = 1 - s.pole;
  s.push = phase < 0.52 ? Math.sin((phase * Math.PI) / 0.52) : 0;
  s.pole = Math.max(0, s.pole - STEP / 0.91);
  return 7.6 * s.push * (1 - smooth((s.speed - 3) / 4));
}

// Aero en m/s². Aproximación de densidad con la altitud. La flexión reduce
// el área frontal y el giro abierto la aumenta.
function drag(s) {
  const rho = 1.225 * Math.exp(-s.y / 8500);
  const cda =
    0.635 -
    0.307 * s.tuck +
    0.115 * s.brake +
    (s.airborne ? 0 : 0.055 * Math.abs(s.bank)) +
    0.17 * offBalance(s);
  return (0.5 * rho * cda * s.speed * s.speed) / MASS;
}

function recoverBalance(s) {
  if (s.sink) s.sink = s.sink < 0.002 ? 0 : s.sink * Math.exp(-3.6 * STEP);
  if (!s.upsetTime) return;
  s.upsetTime = Math.max(0, s.upsetTime - STEP);
  if (!s.upsetTime) s.upset = 0;
  // Con el peso atrás y los brazos abiertos no se puede ir recogido.
  else s.tuck = damp(s.tuck, 0, 14 * offBalance(s));
}

function flexion(s) {
  // La flexión absorbe el esfuerzo transversal y recoge los pies al soltar el canto.
  const legs = s.edging;
  const extra = legs?.active
    ? 0.035 * legs.active * smooth(Math.abs(s.left.force + s.right.force) / 11) + 0.045 * legs.retract
    : 0;
  const target = s.airborne
    ? 0
    : clamp(0.103 * (s.load - 0.95) + 0.029 * Math.abs(s.bank) + 0.17 * s.impact + extra, -0.082, 0.175);
  // Muelle amortiguado que absorbe la carga, en m y m/s.
  s.flexRate += (300 * (target - s.flex) - 23 * s.flexRate) * STEP;
  s.flex += s.flexRate * STEP;
}

function launch(s, impulse) {
  // A baja velocidad se salta sobre los dos pies y casi en vertical.
  // Al deslizar, la extensión se dirige hacia la normal de la ladera.
  // Normalizar después de orientar conserva el módulo del impulso.
  // Quien estaba absorbiendo sale con la velocidad del cuerpo, que caía más
  // despacio que la nieve y no había cambiado la que lleva hacia delante.
  const horizontal = s.hipHeight ? s.hipForward : s.speed * Math.cos(s.slope);
  const base = s.hipHeight ? s.hipUp : horizontal * s.grade;
  const moving = smooth((horizontal - 0.9) / 7);
  const norm = impulse / Math.hypot(1, moving * s.grade, moving * s.cross);
  // El empuje aprieta los esquís contra la nieve y también roza.
  const f = horizontal - moving * (norm * s.grade + s.friction * impulse),
    r = -moving * norm * s.cross;
  const delta = Math.atan2(r, f);
  s.yaw = wrap(s.yaw + delta);
  s.forward = Math.hypot(f, r);
  s.up = base + norm;
  s.speed = Math.hypot(s.forward, s.up);
  s.airborne = true;
  s.airTime = s.airDistance = s.height = 0;
  s.stretch = s.hipHeight = s.hipForward = s.hipUp = 0;
  s.airTurn = -delta;
  s.angular = limit(s.turn * 0.4, 0.65);
  s.wasJump = impulse > 0;
  takeOff(s, impulse, delta);
  s.poise = s.pitch;
  s.pitchRate = 0;
  s.load = s.contact = s.rawLoad = s.turn = s.skid = s.pole = s.push = 0;
  for (const k of [s.left, s.right])
    k.weight = k.force = k.slip = k.drag = k.frontLoad = k.bootLoad = k.rearLoad = 0;
  if (s.wasJump) s.event('jump', impulse);
}

function land(s, h) {
  s.y = h;
  survey(s);
  // Eliminar sólo la componente normal de la velocidad antes de aplicar
  // la pérdida por impacto y el derrape al recibir los esquís de través.
  const n = 1 / Math.hypot(1, s.grade, s.cross);
  const normal = Math.max(0, (s.grade * s.forward - s.up) * n);
  // Los cantos sujetan una caída casi vertical. Una proyección libre a
  // velocidad nula convertiría un salto en parado en un giro de hasta 180°.
  const moving = smooth((s.forward - 0.9) / 7);
  const f = Math.max(0, s.forward - moving * normal * n * s.grade),
    r = -moving * normal * n * s.cross;
  const yawChange = Math.atan2(r, f);
  const off = limit(wrap(s.skiAngle + s.airTurn - yawChange), 1.25);
  // Ángulo de las tablas con la ladera. Con las espátulas altas tocan antes
  // las colas y el cuerpo queda sentado; con las espátulas bajas se clavan y
  // las piernas se hunden. Pesa según la fuerza del golpe: un bache no cuenta.
  const tilt = (s.pitch - s.slope) * Math.cos(off);
  const punch = smooth((normal - 1.4) / 3.2);
  const sit = smooth((tilt - 0.1) / 0.28) * punch;
  const nose = smooth((-tilt - 0.17) / 0.28) * punch;
  const loss = clamp(
    Math.max(0, normal - 2.25 - 1.6 * s.crouch) * 0.05 * s.ski.impact +
      0.31 * (1 - Math.cos(off)) +
      0.06 * sit +
      0.05 * nose,
    0,
    0.58
  );
  // Un apoyo a baja velocidad puede frenar la componente transversal,
  // pero nunca transformar la velocidad normal en energía de deslizamiento.
  const tangent = Math.sqrt(Math.max(0, s.speed ** 2 - normal ** 2));
  s.flight.loss = loss;
  s.speed = Math.min(tangent, Math.hypot(f, r, f * s.grade + r * s.cross)) * (1 - loss);
  // La caída devuelve de golpe el roce que se ahorró en el aire. Sin esto,
  // encadenar saltitos en una ladera lisa corría más que deslizarse.
  s.speed = Math.max(0, s.speed - moving * s.friction * normal);
  s.yaw = wrap(s.yaw + yawChange);
  s.skiAngle = off;
  s.pivotRate = s.angular;
  touchDown(s, normal, yawChange);
  s.impact = clamp(normal * 0.16 * Math.sqrt(s.ski.impact) + Math.abs(off) * 0.23, 0, 1.3);
  s.flexRate += s.impact * 1.35;
  s.sink = Math.max(nose, smooth((normal - 4) / 4));
  if (sit > 0.08) {
    s.upset = sit;
    s.upsetTime = staggerTime(sit);
  }
  s.cooldown = 0.38;
  s.heel = Math.max(0, s.heel);
  s.airborne = false;
  s.airTurn = s.angular = s.up = s.height = 0;
  survey(s);
  // Los cantos siguen la rotación durante el vuelo. No restaurar la
  // inclinación ni la flexión que tenían antes de despegar.
  for (const k of [s.left, s.right]) {
    k.edge = s.edge - k.side * s.wedge * 1.65;
    k.bend = 0;
  }
  s.contact = 1 / Math.hypot(1, s.grade, s.cross);
  s.load = s.contact + s.impact;
  distribute(s, s.left, s.pressure);
  distribute(s, s.right, 1 - s.pressure);
  // Un toque corto con poco agarre también merece una recepción. Filtrar
  // solo los microvuelos involuntarios que producen los baches.
  if (s.airTime > 0.29 || (s.wasJump && s.airTime > 0.08)) {
    s.maxJump = Math.max(s.maxJump, s.airDistance);
    s.bestAir = Math.max(s.bestAir, s.airTime);
    s.jumps++;
    s.event('land', { distance: s.airDistance, time: s.airTime, loss, normal, alignment: off, tilt, sit, nose });
  }
}

// Parábola del paso en curso. El mismo polinomio permite encontrar el
// instante del contacto, dibujar el salto y consultar su velocidad.
export function sampleFlight(f, t, out) {
  const dt = t * STEP;
  const d = dt * (f.forward + 0.5 * t * f.df);
  out.x = f.x + f.dx * d;
  out.z = f.z + f.dz * d;
  out.y = f.y + dt * (f.up + 0.5 * t * f.du);
  out.forward = f.forward + t * f.df;
  out.up = f.up + t * f.du;
  out.speed = Math.hypot(out.forward, out.up);
  return d;
}

// Estimar cuándo alcanzarán los esquís la nieve a partir de la separación
// y la velocidad de cierre. Esta lectura solo prepara la postura. El punto
// real de contacto lo sigue resolviendo la intersección con el terreno.
function prepareLanding(s, f, height) {
  const ahead = sample(s, s.x + f.dx, s.z + f.dz);
  const closing = s.forward * (ahead - height) - s.up;
  const time = (Math.sqrt(closing * closing + 2 * G * s.height) - closing) / G;
  s.toSnow = time;
  const prepare = 1 - smooth((time - 0.035) / 0.235);
  const free = smooth(s.airTime / 0.16) * smooth((s.forward - 0.9) / 7);
  // Evitar que las tablas sigan a la parábola como un proyectil. La punta
  // se aligera al despegar y el patín se inclina hacia la ladera de llegada.
  const path = Math.atan2(s.up, Math.max(s.forward, 3));
  const guided = s.mode === 'guia';
  let pitch = s.pitch + limit(path + 0.04 - s.pitch, 0.24) * free;
  let roll = s.roll * (1 - free);
  if (prepare > 0) {
    const d = s.forward * time;
    const x = s.x + d * f.dx,
      z = s.z + d * f.dz;
    const along =
      (sample(s, x + f.dx * CONTACT, z + f.dz * CONTACT) -
        sample(s, x - f.dx * CONTACT, z - f.dz * CONTACT)) /
      (2 * CONTACT);
    const side =
      (sample(s, x - f.dz * 0.35, z + f.dx * 0.35) - sample(s, x + f.dz * 0.35, z - f.dx * 0.35)) / 0.7;
    if (guided) pitch = mix(pitch, Math.atan(along), prepare);
    roll = mix(roll, Math.atan(side / Math.hypot(1, along)), prepare);
  }
  const rate = 4.7 + 24 * prepare;
  if (guided) s.pitch += limit(damp(s.pitch, pitch, rate) - s.pitch, 2.45 * STEP);
  else balancePitch(s, path, free);
  s.roll += limit(damp(s.roll, roll, rate) - s.roll, 2.3 * STEP);
  s.heel = skiClearance(s);
  if (s.heel > 0) s.heel *= smooth(s.airTime / 0.16);
}

// Lo que hay que levantar las botas para que ni la cola ni la espátula se
// hundan. En negativo, lo que aún pueden bajar. Se mira la nieve bajo los dos
// extremos: en una rasante convexa las tablas ya vuelan aunque no sean
// paralelas a la ladera.
function skiClearance(s) {
  const angle = s.skiAngle + s.airTurn,
    cp = Math.cos(s.pitch);
  const x = cp * Math.sin(s.yaw + angle),
    z = -cp * Math.cos(s.yaw + angle);
  const rise = Math.sin(s.pitch) * Math.cos(angle) + cp * Math.sin(s.roll) * Math.sin(angle);
  const under = (d) => sample(s, s.x + d * x, s.z + d * z) - s.y - d * rise;
  return Math.max(under(NOSE), under(-TAIL));
}

// Sin ayudas, la inclinación es del jugador. Al soltar la nieve las tablas
// conservan la que llevaban y el aire les levanta las espátulas poco a poco,
// unos 0,3 rad/s: quien no hace nada recibe con las colas primero. Adelantar
// el cuerpo las lleva a apuntar a donde se cae y echarlo atrás las sube más.
// El cuerpo gira con ellas y no tiene dónde apoyarse, así que ni la
// aceleración ni el ritmo permiten rotar libremente.
function balancePitch(s, path, free) {
  s.poise += (path + 0.4 - s.poise) * 0.9 * free * STEP;
  const forward = Math.min(0, path - 0.1 - s.poise),
    back = clamp(path + 0.5 - s.poise, 0, 0.4);
  const target = s.poise + free * (s.tuck * forward + s.brake * back);
  const wanted = limit((target - s.pitch) * 9, 1.25);
  s.pitchRate += limit(wanted - s.pitchRate, 11 * STEP);
  s.pitch += s.pitchRate * STEP;
}

function fly(s) {
  s.charge = 0;
  // Recoger las piernas tras saltar permite alinear las tablas con el
  // vuelo al soltar el giro. Solo rota la postura, no el vector velocidad.
  const align = s.wasJump ? smooth((s.tuck - 0.12) / 0.75) * (1 - smooth(Math.abs(s.steer) / 0.52)) : 0;
  const unwinding = limit(-4.4 * s.airTurn, 2.2);
  s.angular = damp(s.angular, mix(1.7 * s.steer, unwinding, align), 6.1 + 8.5 * align);
  if (align) s.skiAngle = damp(s.skiAngle, 0, align * 6.5);
  s.airTurn = limit(s.skiAngle + s.airTurn + s.angular * STEP, 1.25) - s.skiAngle;
  const loss = Math.min(1, (drag(s) * STEP) / Math.max(0.001, s.speed));
  const f = (s.flight ??= {});
  f.forward = s.forward;
  f.up = s.up;
  f.x = s.x;
  f.y = s.y;
  f.z = s.z;
  f.dx = Math.sin(s.yaw);
  f.dz = -Math.cos(s.yaw);
  f.df = -loss * s.forward;
  f.du = -loss * s.up - G * STEP;
  f.until = 1;
  s.maxSpeed = Math.max(s.maxSpeed, s.speed);
  let d = sampleFlight(f, 1, s);
  const landing = s.y <= sample(s, s.x, s.z);
  if (landing) {
    // Intersección con el terreno dentro del paso. Antes del contacto se
    // conserva la velocidad en vuelo, después sólo la componente de salida.
    let a = 0,
      b = 1;
    for (let i = 0; i < 20; i++) {
      const mid = 0.5 * (a + b);
      sampleFlight(f, mid, s);
      if (s.y > sample(s, s.x, s.z)) a = mid;
      else b = mid;
    }
    f.until = 0.5 * (a + b);
    d = sampleFlight(f, f.until, s);
  }
  s.airTime += STEP * f.until;
  const h = sample(s, s.x, s.z);
  s.height = Math.max(0, s.y - h);
  s.airDistance += d;
  prepareLanding(s, f, h);
  s.bank = damp(s.bank, s.steer * 0.19, 5);
  s.edge = damp(s.edge, 0, 9);
  s.stance = damp(s.stance, 0.168, 7);
  s.lead = damp(s.lead, 0.024 * s.steer, 8);
  s.fore = damp(s.fore, 0.51, 9);
  s.wedge = damp(s.wedge, 0, 8);
  s.pressure = damp(s.pressure, 0.5, 9);
  if (landing) {
    f.touchX = s.x;
    f.touchY = h;
    f.touchZ = s.z;
    s.maxSpeed = Math.max(s.maxSpeed, s.speed);
    // Aún está en vuelo durante la primera fracción del paso. El golpe
    // solo puede empezar a flexionar las rodillas después del contacto.
    moveBody(s, STEP * f.until);
    land(s, h);
    advanceOnSnow(s, s.speed * STEP * (1 - f.until), Math.cos(s.slope), s.yaw);
    survey(s);
  }
}

// Carga normal sobre la huella y curvatura del perfil vertical. La ventana
// aumenta con la velocidad para evitar amplificar el ruido del MDT.
function support(s, cf, n) {
  const v = s.speed * cf,
    span = clamp(v * 0.17, 1.8, 5.2);
  const a = Math.sin(s.yaw),
    c = Math.cos(s.yaw);
  const ahead = sample(s, s.x + a * span, s.z - c * span),
    behind = sample(s, s.x - a * span, s.z + c * span);
  const curvature = (ahead + behind - 2 * s.y) / (span * span);
  s.rawLoad = (1 + (v * v * curvature) / G) * n;
  s.contact = damp(s.contact, clamp(s.rawLoad, 0, 2.4), 13);
  s.load = clamp(s.contact + s.impact * 1.1, 0, 2.65);
  if (s.hipHeight) return absorb(s);
  if (v < 8 || s.rawLoad >= 0) return false;
  // La ventana de curvatura puede ver una cresta antes de llegar a ella.
  // La trayectoria debe separar de verdad la suela ya en el primer paso.
  const outgoing = v * (1 - (STEP * drag(s)) / s.speed);
  for (const t of [STEP, 0.065, 0.23]) {
    const dist = t * outgoing;
    const floor = sample(s, s.x + a * dist, s.z - c * dist);
    const clearance = t === 0.23 ? 0.075 : 0.00001;
    if (s.y + s.grade * dist - 0.5 * G * t * t - floor <= clearance) return false;
  }
  if (!reserve(s)) return true;
  s.hipHeight = s.y;
  s.hipForward = v;
  s.hipUp = v * s.grade;
  return false;
}

// Recorrido disponible, en m. Hace falta un instante para flexionarse del
// todo, y aguantar abajo cansa: pasado un segundo se va perdiendo, así que
// absorber pide elegir el momento y no vivir con el salto pulsado. Al recibir
// un salto las piernas ya ceden y conservan algo más de la mitad. Sin ese
// límite, un salto corto justo antes de una rasante la anulaba entera.
function reserve(s) {
  const tired = 0.7 * smooth((s.coiled - 0.9) / 1.3);
  return LEGS * Math.max(smooth(s.charge / 0.3) * (1 - tired), 0.6 * smooth(s.cooldown / 0.1));
}

// Quien llega flexionado a una rasante deja caer los pies con la nieve
// mientras el cuerpo sigue su parábola. Las piernas se estiran lo que las
// separa. Si la nieve cae más de lo que dan de sí, despega desde ahí: más
// tarde, más bajo y con menos vuelo. No empujan, así que no dan velocidad.
function absorb(s) {
  s.hipHeight += s.hipUp * STEP - 0.5 * G * STEP * STEP;
  s.hipUp -= G * STEP;
  s.hipForward -= drag(s) * STEP;
  s.stretch = Math.max(0, s.hipHeight - s.y);
  // Un resalte de centímetros no gasta la flexión. Una rasante sí: al soltar
  // después las piernas ya están estiradas y no hay salto.
  if (s.stretch > 0.04) s.spent = true;
  if (s.stretch > reserve(s)) return true;
  if (s.hipHeight < s.y - 0.002) {
    settle(s, s.speed * Math.sin(s.slope) - s.hipUp);
    s.stretch = s.hipHeight = s.hipForward = s.hipUp = 0;
    if (s.spent) s.charge = 0;
  }
  return false;
}

// Cargas en múltiplos del peso del conjunto. Cuando apoya sobre un resalte
// el patín recibe más carga y queda menos longitud de canto disponible.
function distribute(s, k, weight) {
  k.weight = weight;
  const total = s.load * weight;
  const ends = clamp(0.52 + 4 * k.bump, 0.18, 0.84) * total;
  k.frontLoad = ends * s.fore;
  k.bootLoad = total - ends;
  k.rearLoad = ends - k.frontLoad;
}

// Los apoyos se activan al intervenir el jugador, antes de la asistencia.
// Sin intervención, la guía conserva su trayectoria de referencia.
export class EdgeControl {
  constructor() {
    this.reset();
  }
  reset() {
    this.active = this.retract = this.settle = this.rollRate = 0;
    this.leftGrip = this.rightGrip = this.parallel = this.entry = 0;
  }
  engage(s, input) {
    const steer = Math.abs(input.steer || 0);
    const brake = clamp(Number(input.brake) || 0, 0, 1);
    const demand = smooth(Math.max(steer, brake) / 0.5);
    if (!demand && this.active < 0.0001) {
      if (this.active) this.reset();
      return null;
    }
    this.active = damp(this.active, demand, demand > this.active ? 19 : 7);
    // Entrar en paralelo requiere velocidad, giro y freno. Al detenerse,
    // mantener los dos mandos permite terminar con los esquís juntos.
    const pace = smooth((s.speed - 3) / 7);
    const sideways = smooth((steer - 0.2) / 0.65);
    this.parallel = damp(this.parallel, Math.max(pace, this.parallel) * brake * sideways, 11);
    return this;
  }
  // Cada canto necesita recorrer nieve bajo carga para trazar el surco
  // (distancia característica de 2,5 m). Al cambiar de canto se pierde.
  grip(s, k, tilt, support, slip) {
    const side = k.side < 0 ? 'leftGrip' : 'rightGrip';
    const seated = smooth(Math.abs(tilt) / 0.43) * smooth(support / 0.76) * smooth((k.weight - 0.12) / 0.5);
    const grip = seated * (1 - smooth((Math.abs(slip) - 0.75) / 4.3)) * (1 - 0.75 * s.brake);
    const prior = k.edge * tilt <= 0 ? 0 : this[side];
    const rate = grip > prior ? Math.min(20, s.speed / 2.5) * s.condition.bite : 19;
    this[side] = damp(prior, grip, rate);
    return this[side];
  }
  roll(s, target, edge) {
    // Dos respuestas al mismo gesto. Su diferencia descarga primero el
    // apoyo y lo repone al extender las piernas, sin carga extra sostenida.
    const opening = (s.edge - target) * Math.sign(s.edge);
    const release = this.active * smooth(Math.abs(s.edge) / 0.5) * smooth(opening / 0.55);
    this.retract = damp(this.retract, release, 24);
    this.settle = damp(this.settle, release, 6);
    s.load = clamp(s.load + 0.75 * (this.settle - this.retract), 0, 2.65);
    // Máxima velocidad de cambio de canto (rad/s). Con el apoyo aligerado
    // resulta más fácil pasar por plano incluso en una curva cerrada.
  const rate = (5.6 - 1.65 * smooth((s.speed - 3) / 10) + 1.45 * release) * (1 - 0.12 * s.tuck) * s.ski.roll;
    // Acelerar los tobillos gradualmente al invertir el giro. El impulso
    // del mando empieza en este mismo paso, incluso en un toque corto.
    const targetRate = limit((edge - s.edge) / STEP, rate);
    this.rollRate += limit(targetRate - this.rollRate, (68 + 26 * release) * STEP * s.ski.roll);
    const rolled = mix(edge, s.edge + this.rollRate * STEP, this.active);
    this.entry = smooth((Math.sign(target) * (target - rolled)) / 0.5);
    return rolled;
  }
}

function lean(s, v, legs) {
  const upset = offBalance(s);
  const turn = s.steer * (1 - 0.5 * upset);
  const edgeLimit = (0.51 + 0.45 * smooth(v / 11)) * (1 - 0.12 * s.tuck);
  const target = edgeLimit * turn * (1 - 0.28 * s.brake);
  const rate = s.condition.bite * (Math.sign(target) === Math.sign(s.edge) ? 10.9 : 15);
  const edge = damp(s.edge, target, rate * s.changeover);
  s.edge = legs ? legs.roll(s, target, edge) : edge;
  const intensity = Math.abs(s.edge) / 0.96;
  const stance = s.stance,
    lead = s.lead,
    wedge = s.wedge;
  s.lead = 0.115 * s.edge;
  s.stance = 0.18 + 0.029 * intensity + 0.148 * s.brake;
  s.wedge = 0.194 * s.brake * (1 - 0.75 * Math.abs(turn));
  // Adelantar la presión al entrar y descargarla al soltar el canto.
  const entry = limit((Math.abs(target) - Math.abs(s.edge)) * 1.6, 1);
  let fore = 0.525 + 0.135 * entry - 0.065 * intensity + 0.045 * s.tuck - 0.048 * s.brake;
  let outer = limit(0.54 * s.edge + 0.46 * turn, 1);
  if (legs) {
    s.stance -= 0.125 * s.brake * legs.parallel;
    s.wedge *= 1 - legs.parallel;
    // El reparto de la carga sigue la reacción del paso anterior. Una
    // orden opuesta por sí sola no cambia de golpe el esquí de apoyo.
    const support = limit((s.left.force + s.right.force) / (G * Math.max(0.55, s.load)), 1);
    // La cadera tiene que cruzar de verdad para cargar al completo el
    // nuevo exterior. En cuña se reparte la presión entre ambos esquís.
    const shift = limit(s.balance / 0.49, 1);
    const transfer = 0.44 * s.edge + 0.125 * turn + 0.3 * support + 0.135 * shift;
    outer = mix(outer, transfer * (1 - 0.22 * s.brake * (1 - legs.parallel)), legs.active);
    fore = mix(
      fore,
      0.515 + 0.21 * legs.entry - 0.085 * intensity + 0.045 * s.tuck - 0.065 * s.brake,
      legs.active
    );
  }
  // Los pies reciben juntos el peso antes de abrir la cuña o adelantar
  // un esquí, también si se mantiene el freno desde antes del despegue.
  if (s.cooldown > 0) {
    const recover = smooth(s.cooldown / 0.2);
    s.stance = mix(s.stance, damp(stance, s.stance, 15), recover);
    s.wedge = mix(s.wedge, damp(wedge, s.wedge, 14), recover);
    s.lead = mix(s.lead, damp(lead, s.lead, 16), recover);
  }
  s.fore = damp(s.fore, fore - 0.5 * upset, 9);
  const relief = limit((s.right.bump - s.left.bump) * 3, 0.115);
  s.pressure = damp(s.pressure, clamp(0.5 + 0.413 * outer + relief, 0.055, 0.945), 13);
  distribute(s, s.left, s.pressure);
  distribute(s, s.right, 1 - s.pressure);
}

// Transición continua entre agarre y derrape alrededor del límite de
// esfuerzo. La parábola es tangente a las dos ramas, de pendiente 1 y 0.
function traction(wanted, capacity, active) {
  const x = Math.abs(wanted);
  const band = capacity * 0.26 * active;
  if (x <= capacity - band) return wanted;
  if (x >= capacity + band) return Math.sign(wanted) * capacity;
  const left = capacity + band - x;
  return Math.sign(wanted) * (capacity - (left * left) / (4 * band));
}

// Reacción del canto de un esquí por kg de esquiador. El radio de cotas
// establece un límite geométrico al arco limpio, la deformación depende de
// la carga. Si se agota el agarre, la cola desliza y disipa energía.
function react(s, k, sideGravity, legs) {
  const snow = s.condition,
    v = s.speed,
    w = k.weight;
  const tilt = s.edge * (0.86 + 0.25 * w) - k.side * s.wedge * 1.65;
  const angle = s.skiAngle - k.side * s.wedge;
  const contact = k.bootLoad + k.frontLoad + k.rearLoad;
  const centered = clamp(0.52 * contact - k.frontLoad - k.rearLoad, 0, contact);
  const support = clamp((contact - 0.72 * centered) / w, 0, 1.48);
  const normal = G * support * w;
  const tip = (k.frontLoad - k.rearLoad) / Math.max(0.01, contact);
  const bend = clamp((0.59 + 0.54 * w) * Math.sqrt(support) * (1 + 0.61 * tip), 0, 1.17);
  const radius = s.turnRadius * Math.cos(tilt);
  const engage = limit(tilt / 0.94, 1);
  const cos = Math.cos(angle);
  let speed = v,
    slip = Math.sin(angle) * v;
  if (legs) {
    // Proyección longitudinal para el radio y transversal para el derrape.
    // Aproximar la velocidad de cada bota por la rotación del par en paralelo.
    const rate = legs.active * s.turn * smooth(v / 2.5);
    speed = Math.max(0, v * mix(1, cos, legs.active) - k.side * s.stance * rate);
    slip -= k.side * s.lead * rate;
  }
  const carve = (speed * speed * engage * bend * snow.bite) / radius;
  const pivot = clamp(slip * 2.85, -13, 13);
  const hold = 0.94 * snow.bite;
  const request = carve + pivot - sideGravity * hold;
  // El canto que arranca nieve ya no sostiene el mismo giro que uno que
  // deja un surco fino. Pérdida progresiva de apoyo a gran ángulo de ataque.
  const shearing = smooth((Math.abs(slip) - 1.2) / 5.5);
  const grip = snow.grip * s.edgeGrip * (1 - 0.28 * shearing * (1 - 0.65 * s.brake));
  let capacity =
    normal * grip * (0.35 + 0.91 * Math.abs(engage) + 0.49 * s.brake + 0.14 * smooth(Math.abs(slip) / 3));
  if (legs) {
    const groove = legs.grip(s, k, tilt, support, slip);
    capacity *= 1 + legs.active * (1 - s.brake) * (0.32 * groove - 0.09 * Math.abs(engage));
  }
  const force = traction(w * request, capacity, legs?.active ?? 0);
  const slide = Math.abs(Math.sin(angle));
  // Trabajo de la fuerza transversal y resistencia de la nieve desplazada
  // por ambas colas en cuña. La segunda disminuye al pivotar en paralelo.
  const stop = 0.37 * s.brake * (1 - smooth(v / 14));
  let plow = normal * snow.plow * s.brake * (0.58 - 0.39 * Math.abs(s.steer) + stop);
  if (legs) plow *= 1 - 0.8 * legs.parallel * smooth(v / 8) * smooth((Math.abs(angle) - 0.38) / 0.63);
  k.force = force * cos;
  k.drag = normal * (s.friction + 0.011 * Math.abs(tilt)) + Math.abs(force) * slide + plow;
  k.attack = angle;
  k.slip = slip;
  k.edge = tilt;
  k.bend = bend;
  k.excess = request - force / Math.max(0.05, w);
  if (legs) {
    // El pivote ya está en la reacción del esquí. Si volviera a alimentar
    // la deriva, el esquiador no podría recuperar agarre al aflojar el giro.
    const curve = carve - sideGravity * hold;
    k.excess = mix(k.excess, curve - traction(curve, capacity / w, legs.active), legs.active);
  }
}

function rotateSkis(s, legs) {
  const v = s.speed,
    l = s.left,
    r = s.right;
  // El ángulo de deriva responde al exceso de fuerza, a la rotación de
  // los pies a baja velocidad y al pivote que acompaña a la frenada.
  const excess = l.excess * l.weight + r.excess * r.weight;
  const slow = 0.39 * (1 - smooth(v / 13)) * s.pivot;
  const pivot = slow + 0.59 * s.brake;
  let attack = s.steer * pivot + 0.25 * Math.tanh(excess / 14) + 0.018 * s.edge;
  let max = 0.99;
  if (legs) {
    const hold = l.weight * legs.leftGrip + r.weight * legs.rightGrip;
    const pace = smooth((v - 5) / 8);
    const enter = 0.14 * legs.entry * pace * s.pivot;
    const feet = slow * (1 - 0.55 * hold * pace) * (1 - legs.parallel) + enter;
    const slide = 0.31 * Math.tanh(excess / 14) + 0.014 * s.edge;
    const brake = s.brake * (0.58 + (0.18 + 0.38 * smooth(v / 9)) * legs.parallel) * (1 + .38 * (s.pivot - 1));
    const side = s.steer * (feet + brake);
    attack = mix(attack, side + slide, legs.active);
    max += 0.19 * s.brake * legs.active * legs.parallel;
  }
  const angle = damp(s.skiAngle, limit(attack, max), (8 * s.condition.bite + 2.5) * s.pivot);
  const rate = (3.8 + (legs?.retract ?? 0)) * s.pivot;
  // Aunque se suelte el mando en el aire, las tablas cruzadas necesitan
  // tiempo para recuperar la dirección de marcha al volver a apoyar.
  const effort = Math.max(legs?.active ?? 0, smooth(s.cooldown / 0.17));
  const pivotRate = limit((angle - s.skiAngle) / STEP, rate);
  if (effort) {
    // Recoger el esquí de dentro facilita el pivote. Al soltar un freno
    // paralelo hay que invertir la rotación antes de cerrar las colas.
    const acceleration = (44 + 19 * (legs?.retract ?? 0)) * s.pivot;
    s.pivotRate += limit(pivotRate - s.pivotRate, acceleration * STEP);
  } else s.pivotRate = pivotRate;
  s.skiAngle = limit(mix(angle, s.skiAngle + s.pivotRate * STEP, effort), 1.25);
}

function glide(s, cf, sf, cr, sr, input) {
  const v = s.speed;
  const legs = s.edging?.engage(s, input);
  // El guía compensa las cotas al trazar sus curvas sin intervención.
  // El gesto manual siempre recibe el par elegido. Al descargar los
  // esquís, la transición al apoyo del guía es la misma que en las piernas.
  const influence=s.mode==='guia'?legs?.active??0:1;
  const ski=s.ski;
  s.changeover=mix(1,ski.roll,influence);
  s.pivot=mix(1,ski.pivot,influence);
  // La geometría da el radio sin flexar. Al cargar el canto el camber
  // cede. Los modelos rectos aún necesitan pivotar más para cerrar el giro.
  const flex=mix(1, ski.flex, smooth(s.load/.85));
  s.turnRadius=mix(18.5, ski.radius/flex, influence);
  lean(s, v, legs);
  const sideGravity = -G * cf * sr;
  const l = s.left,
    r = s.right;
  react(s, l, sideGravity, legs);
  react(s, r, sideGravity, legs);
  s.lateral = sideGravity + l.force + r.force;
  rotateSkis(s, legs);
  s.skid = damp(
    s.skid,
    clamp((Math.abs(l.slip) * l.weight + Math.abs(r.slip) * r.weight) / 5 + 0.52 * s.brake, 0, 1),
    12
  );
  s.acceleration = -G * sf - drag(s) - l.drag - r.drag + poles(s);
  s.speed = clamp(v + s.acceleration * STEP, 0, 55);
  const travel = 0.5 * (s.speed + v);
  const theta = limit(s.lateral / Math.max(1.8, travel), 1.48) * smooth(travel / 2.5) * STEP;
  // En un peralte el giro en el plano tangente no coincide con el azimut.
  // A paso de persona se pueden recolocar los esquís con pequeños pasos.
  const stepTurn = 1.12 * s.steer * STEP * (1 - smooth(travel / 2.5)) * (1 - s.brake);
  const delta =
    Math.atan2(Math.sin(theta) * cr, Math.cos(theta) * cf - Math.sin(theta) * sf * sr) + stepTurn;
  const yaw = s.yaw + delta * 0.5;
  s.turn = delta / STEP;
  s.yaw = wrap(s.yaw + delta);
  s.bank = damp(
    s.bank,
    limit(Math.atan2(l.force + r.force, G * Math.max(0.65, s.load)), 0.92) * smooth(travel / 4),
    8
  );
  // Si el freno o la subida agotan la velocidad dentro del paso, el
  // deslizamiento solo dura hasta la parada. Evita remontar ya sin inercia.
  const moving = legs && !s.speed && v > 0 ? Math.min(STEP, -v / s.acceleration) : STEP;
  advanceOnSnow(s, travel * moving, cf, yaw);
  survey(s);
  // Una tabla que cae de cola se planta en unos 0,08 s, no de golpe.
  s.pitch += limit(damp(s.pitch, s.slope, 13) - s.pitch, (s.heel ? 2.6 : 20) * STEP);
  s.roll = damp(s.roll, Math.atan(s.cross * Math.cos(s.slope)), 11);
  if (s.heel) {
    s.heel = Math.min(s.heel * Math.exp(-9 * STEP), skiClearance(s));
    if (s.heel < 0.004) s.heel = 0;
  }
}

// La inclinación bajo los dos cantos sirve para resolver fuerzas, pero al
// girar o cambiar de rasante difiere de la que atraviesa el centro del cuerpo.
// Ajustar la proyección en planta a la longitud 3D de este paso de 1/120 s.
function advanceOnSnow(s, length, cf, yaw) {
  if (length <= 0) return;
  const x = s.x,
    y = s.y,
    z = s.z,
    dx = Math.sin(yaw),
    dz = -Math.cos(yaw);
  let d = length * cf;
  for (let i = 0; i < 3; i++) {
    s.x = x + dx * d;
    s.z = z + dz * d;
    s.y = sample(s, s.x, s.z);
    const h = s.y - y;
    const measured = d * d + h * h;
    if (Math.abs(measured - length * length) < 1e-10 * length * length || !measured) break;
    d *= length / Math.sqrt(measured);
  }
}

export function simulate(s, input) {
  if (!s.airborne) s.flight = null;
  controls(s, input);
  recoverBalance(s);
  if (!s.airborne) {
    const cf = Math.cos(s.slope),
      sf = s.grade * cf;
    const cr = 1 / Math.hypot(1, s.cross * cf),
      sr = s.cross * cf * cr;
    if (support(s, cf, cf * cr)) launch(s, 0);
    else glide(s, cf, sf, cr, sr, input);
  }
  if (s.airborne) {
    if (s.edging?.active) s.edging.reset();
    fly(s);
  }
  flexion(s);
  moveBody(s, s.flight && !s.airborne ? STEP * (1 - s.flight.until) : STEP);
}
