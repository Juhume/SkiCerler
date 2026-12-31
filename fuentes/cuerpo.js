import { clamp, mix, smooth } from './dem.js';

// Los valores visibles viajan con la postura. Las velocidades solo pertenecen
// al integrador y a la instantánea desde la que se repite una puerta.
export const bodyFields = [
  'seat',
  'balance',
  'fold',
  'counter',
  'gaze',
  'reach',
  'swing',
  'sweep',
  'bootRise',
  'spread',
];
export const bodyState = {
  seat: 0.1,
  seatRate: 0,
  balance: 0,
  balanceRate: 0,
  fold: 0.36,
  foldRate: 0,
  counter: 0,
  counterRate: 0,
  gaze: 0,
  reach: 0,
  swing: 0,
  sweep: 0,
  bootRise: 0,
  gather: 0,
  takeOffSeat: 0,
  spread: 0,
  toSnow: 0,
  heel: 0,
  // Giro brusco del rumbo al despegar o al caer que los brazos aún no han seguido.
  veer: 0,
  nod: 0,
  breath: 0,
};

// Recorrido útil de las piernas, en m, entre la flexión completa y la pierna
// casi estirada. Es lo que se puede absorber en un cambio de rasante.
export const LEGS = 0.36;
// Cuánto dura un desequilibrio, en s, del más leve al más grave.
export const STAGGER = [0.5, 1.2];
export const staggerTime = (upset) => mix(STAGGER[0], STAGGER[1], upset);

// Desequilibrio que queda, de 0 a 1. Se mantiene al principio y se cierra
// sin tirones: los brazos vuelven y el peso regresa al centro del pie.
export function offBalance(s) {
  return s.upsetTime > 0 ? s.upset * smooth(s.upsetTime / (0.6 * staggerTime(s.upset))) : 0;
}

// Segundo orden con límite de velocidad. Si cambia el objetivo a mitad de
// un gesto, conservar la velocidad que llevaba la articulación.
function muscle(value, velocity, target, frequency, damping, max, dt) {
  const acceleration = frequency * (frequency * (target - value) - 2 * damping * velocity);
  return clamp(velocity + dt * acceleration, -max, max);
}

// La tangente a la trayectoria es el eje del modelo. Al cambiar la
// dirección del vector velocidad en un impulso se expresa la misma normal
// en los ejes nuevos para que el cuerpo no rote con ella.
function reorient(s, delta) {
  if (!delta) return;
  const x = -Math.sin(s.roll),
    y = Math.cos(s.pitch) * Math.cos(s.roll),
    z = Math.sin(s.pitch) * Math.cos(s.roll);
  const c = Math.cos(delta),
    a = Math.sin(delta);
  const pitch = s.pitch;
  s.roll = Math.asin(clamp(-c * x - a * z, -1, 1));
  s.pitch = Math.atan2(c * z - a * x, y);
  s.nod += s.pitch - pitch;
  s.counter -= delta;
  s.gaze -= delta;
  s.veer += delta;
}

export function takeOff(s, impulse, yawChange) {
  reorient(s, yawChange);
  // Primero se estiran las piernas. En una rasante no hay impulso muscular.
  s.takeOffSeat = impulse ? s.seat : 0;
  if (impulse) s.seatRate = -Math.min(7.7, 1.65 * impulse + 2.4 * s.seat);
}

export function touchDown(s, normal, yawChange) {
  // Ceder en el sentido del impacto. La orientación del cuerpo sigue en el
  // espacio aunque la velocidad se proyecte de nuevo sobre la pendiente.
  s.seatRate = Math.max(s.seatRate, Math.min(8.7, normal * 2.45));
  reorient(s, yawChange);
  s.toSnow = 0;
}

// El cuerpo vuelve a pesar tras absorber una rasante. Cede con suavidad,
// como en una recepción pequeña sobre unas piernas que ya están abajo.
export function settle(s, normal) {
  s.seatRate = Math.max(s.seatRate, Math.min(3.4, normal * 1.2));
}

// Recién caída, la tabla sigue en el plano del cuerpo, apoyada en la cola o
// en la espátula, y se ciñe a la nieve según baja la bota. De 1 a 0.
export const landing = (s) => (s.airborne ? 0 : smooth((s.bootRise ?? 0) / 0.05));

// En una imagen interpolada se respeta la distancia a la nieve de ese
// instante, también durante el primer y el último paso del vuelo.
export function bootLift(s) {
  return Math.max(s.airborne ? -0.5 * (s.height ?? 0) : 0, s.bootRise ?? 0);
}

export function moveBody(s, dt) {
  const pace = smooth((s.speed - 3) / 17);
  const rest = 1 - smooth(s.speed / 3);
  s.breath += dt * 1.58;
  const breath = rest * Math.sin(s.breath) * (1 - s.crouch) * (1 - s.brake);
  // El empuje físico se puede interrumpir. Los brazos han de poder volver
  // desde cualquier parte de la palada, incluso al frenar en pleno impulso.
  const phase = 1 - s.pole;
  const stroke = smooth(phase / 0.11) * (1 - smooth((phase - 0.62) / 0.38));
  const sweep = s.pole > 0 ? smooth((phase - 0.045) / 0.49) : s.sweep;
  s.swing += clamp((stroke - s.swing) * 24, -6, 8) * dt;
  s.sweep += clamp((sweep - s.sweep) * 22, -9, 5) * dt;

  const weight = s.pressure - 0.5;
  const load = smooth(Math.abs(s.bank) / 0.82);
  const tilt = 0.455 * Math.sin(s.bank) + 0.195 * weight + 0.099 * s.edge;
  // Los pies cambian de canto antes de que toda la masa cruce la vertical.
  // Sin equilibrio el peso se va a un lado y al otro mientras se recupera.
  const upset = offBalance(s);
  const wobble = 0.1 * upset * Math.sin(9 * s.upsetTime);
  const shift = clamp(tilt * (1 - 0.73 * rest) + 0.027 * s.steer + wobble, -0.54, 0.54);
  s.balanceRate = muscle(s.balance, s.balanceRate, shift, 25, 0.89, 2.95, dt);
  s.balance += s.balanceRate * dt;
  const angle = s.skiAngle + s.airTurn;
  const twist = 0.3 * angle - 0.285 * s.edge - 0.09 * s.bank;
  s.counterRate = muscle(s.counter, s.counterRate, twist, 19, 0.94, 2.75, dt);
  s.counter += s.counterRate * dt;
  const look = 0.18 * s.steer + 0.17 * s.turn + 0.145 * angle;
  s.gaze += clamp((look - s.gaze) * 14, -3.1, 3.1) * dt;
  s.veer *= Math.exp(-9 * dt);
  const intent = s.steer * (1 - s.brake * 0.55) * (1 - 0.72 * s.tuck) * (1 - s.swing);
  const prepare = smooth((s.speed - 1.6) / 4.5) * (1 - smooth((Math.sign(intent) * s.bank + 0.02) / 0.52));
  s.reach += clamp(((s.airborne ? 0 : intent * prepare) - s.reach) * 24, -7, 7) * dt;

  // Recoger los pies en el tramo libre y buscar de nuevo la nieve antes
  // de tocarla. Un corredor tarda unos 0,3 s en estirarse y llega con las
  // piernas largas. Un salto corto apenas da tiempo a recoger las rodillas.
  const gather = s.airborne
    ? smooth((s.airTime - (s.wasJump ? 0.06 : 0)) / 0.165) * smooth(s.toSnow / 0.32)
    : 0;
  s.gather = mix(s.gather, gather, 1 - Math.exp(-32 * dt));
  // Los brazos se abren al perder apoyo, antes de recoger los esquís.
  // La extensión persiste al aterrizar y cede una vez recuperado el apoyo.
  // Desequilibrado se abren más todavía y suben: de 1 a 2 en la pose.
  const received = smooth(s.cooldown / 0.3);
  const open = s.airborne
    ? (1 - 0.51 * s.tuck) * (0.44 + 0.56 * smooth(s.toSnow / 0.18))
    : Math.max(0.39 * s.impact, 0.55 * received * smooth(s.impact / 0.25), 2 * upset);
  s.spread += clamp((open - s.spread) * 13, -4.5, 6.2) * dt;
  const glide = pace * (1 - s.swing);
  // En marcha la rodilla ronda los 60°. Con las piernas casi estiradas el
  // cuerpo parece de pie sobre una plataforma y no sobre dos esquís.
  const base = 0.1 + 0.32 * glide + 0.13 * load + 0.011 * breath;
  const tuck = 0.53 * s.tuck * smooth((s.speed - 2) / 7);
  const coil = 0.24 * s.crouch + 0.49 * smooth(s.charge / 0.49);
  const absorb = s.impact * (0.95 - 0.34 * s.tuck);
  // Al absorber una rasante los pies bajan con la nieve y la cadera no.
  const reach = 1.12 * smooth(s.stretch / LEGS);
  const snow =
    base +
    Math.max(tuck, coil) +
    0.13 * s.brake +
    0.16 * s.swing +
    2.55 * s.flex +
    absorb +
    0.5 * s.sink +
    0.42 * upset -
    reach;
  const air = 0.085 + 0.12 * s.tuck + s.gather * (0.7 + 0.17 * s.tuck);
  const target = clamp(s.airborne ? air : snow, 0.035, 1.16);
  // Frenar la caída del cuerpo lleva casi 0,3 s. Un bache, bastante menos.
  const pull = s.airborne ? 31 : mix(24, 15, received);
  s.seatRate = muscle(s.seat, s.seatRate, target, pull, 0.8, 8.7, dt);
  s.seat = clamp(s.seat + s.seatRate * dt, 0.025, 1.18);

  // Al extender las piernas se separa primero la cadera de la nieve.
  // Al recogerlas suben los esquís y el tronco continúa su parábola.
  // Guardar el desplazamiento resuelto en la pose para la cámara y el fantasma.
  if (s.airborne) {
    const stretch = 0.21 * Math.max(0, s.takeOffSeat - s.seat) * (1 - smooth(s.airTime / 0.285));
    const lift = smooth(s.gather) * Math.max(0, s.seat - 0.225);
    // Limitar la extensión de forma continua según el espacio bajo las tablas.
    const space = 0.5 * s.height;
    const drop = space && stretch ? (space * stretch) / Math.hypot(space, stretch) : 0;
    s.bootRise = Math.max(0.217 * lift * smooth(s.height / 0.14) - drop, s.heel);
  } else s.bootRise = s.heel;

  // El pecho tarda más que las piernas en acompañar el movimiento. Mantiene
  // la posición de descenso mientras las rodillas absorben el relieve.
  // Quien cae sentado queda con la cadera atrás y el pecho levantado.
  const forward =
    0.28 +
    0.54 * s.seat +
    0.088 * glide +
    0.2 * s.tuck * glide +
    0.075 * load +
    0.24 * s.swing * s.sweep +
    0.12 * s.sink * (1 - upset) -
    0.36 * upset -
    0.1 * smooth(s.stretch / LEGS) +
    0.009 * breath;
  // Cuando las tablas cabecean en el aire o bajan de golpe a la nieve, el
  // pecho conserva buena parte de su orientación y es la cadera la que gira.
  const loose = s.airborne ? 1 : smooth(s.cooldown / 0.2);
  s.fold += 0.7 * loose * (s.pitch - s.nod);
  s.nod = s.pitch;
  s.foldRate = muscle(s.fold, s.foldRate, forward, 19, 0.91, 3.5, dt);
  s.fold += s.foldRate * dt;
}
