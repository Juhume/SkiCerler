import { Vector3 } from 'three';
import { clamp, mix, smooth, wrap } from './dem.js';

// Óptica vertical en grados, distancia al sujeto en metros y azimut
// respecto al eje de la pista. Los planos se delimitan en metros de nieve,
// de modo que mirar alrededor o frenar no agote un encuadre.
const lenses = {
  salida: { fov: 34, boom: 8.6, rise: 1.06, from: -0.79, to: -0.13, pan: 0.128, length: 136 },
  horizonte: { fov: 24, boom: 13.4, rise: 1.45, from: 0.24, to: -0.07, pan: -0.09, length: 194 },
  perfil: { fov: 33, boom: 8.4, rise: 1.32, from: 1.17, to: 1.89, pan: 0.152, length: 124 },
  frontal: { fov: 25, boom: 12.1, rise: 1.9, from: 2.71, to: 3.37, pan: -0.083, length: 134 },
  descenso: { fov: 41, boom: 5.26, rise: 0.82, from: -0.54, to: 0.23, pan: 0.074, length: 145 },
  valle: { fov: 34, boom: 24, rise: 7.5, from: 0.79, to: 0.07, pan: 0.093, length: 226 },
  vuelo: { fov: 36, boom: 21, rise: 23, from: 0.32, to: 1.07, pan: 0.093, length: 211 },
  rasante: { fov: 35, boom: 7.7, rise: 0.75, from: -1.02, to: -0.34, pan: -0.121, length: 109 },
  ojos: { length: 128 },
};
const order = [
  'salida',
  'perfil',
  'horizonte',
  'frontal',
  'valle',
  'descenso',
  'ojos',
  'rasante',
  'vuelo',
  'horizonte',
  'perfil',
  'descenso',
  'valle',
  'frontal',
  'ojos',
];
const follow = (a, b, rate, dt) => mix(a, b, 1 - Math.exp(-rate * dt));

// Altura mínima de la cámara para salvar un cambio de rasante. Trabajar
// sobre la recta entre la bota y el objetivo, no sobre un plano horizontal.
function clearance(dem, p, x, z, track, floor) {
  const checks = Math.ceil(track / 0.88);
  const target = p.y + 0.41;
  for (let i = 1; i < checks; i++) {
    const t = i / checks;
    const y = dem.get(mix(p.x, x, t), mix(p.z, z, t)) + 0.125 + 0.28 * t;
    floor = Math.max(floor, target + (y - target) / t);
  }
  return floor;
}

// Travelling de un adelantamiento. La óptica abarca a los dos esquiadores,
// también en vertical. La cámara acompaña la pista sin seguir sus derrapes.
export function together(app, subject, other, moment, time) {
  const { rig: r, dem } = app;
  const narrow = smooth((1.17 - r.cam.aspect) / 0.76);
  const t = smooth((time - moment.from) / (moment.to - moment.from));
  const axis = subject.course.at(subject.d).yaw;
  const yaw = axis + moment.side * (0.39 - 0.65 * t) * (1 - 0.52 * narrow);
  const sn = Math.sin(yaw),
    cs = Math.cos(yaw);
  other.y = dem.get(other.x, other.z) + other.height;
  const dx = other.x - subject.x,
    dz = other.z - subject.z;
  const across = Math.abs(dx * cs + dz * sn) * 0.5;
  const along = Math.abs(dx * sn - dz * cs) * 0.5;
  const fov = 40 + 12 * narrow;
  const half = Math.tan((fov * Math.PI) / 360);
  const width = (across + 1.32) / (r.cam.aspect * half * 0.86);
  const range = along + Math.max(7.25, width);
  const x = subject.x + dx * 0.5 - sn * range;
  const z = subject.z + dz * 0.5 + cs * range;
  const center = (subject.y + other.y) * 0.5 + 0.87;
  let floor = Math.max(center + 0.72, dem.get(x, z) + 2.25 + 0.07 * range);
  floor = clearance(dem, subject, x, z, range + along, floor);
  floor = clearance(dem, other, x, z, range + along, floor);
  r.p.set(x, floor, z);
  r.yaw = yaw;
  r.pitch = Math.atan2(center - floor, range);
  r.orient(fov);
}
export function skiShots(length, { index: leg, route: { key } }) {
  const shots = [];
  let start = 0;
  let index = leg === 0 ? 0 : leg * 7 + 1;
  while (start < length) {
    let type = !start ? (leg % 3 === 0 ? 'salida' : 'horizonte') : order[index % order.length];
    // Frente estrecho del bosque de Ardillas y final de Robellons.
    if (key === 'ardillas' && type === 'valle') type = 'frontal';
    if (key === 'robellons' && type === 'perfil') type = 'rasante';
    if (key === 'mirador' && start) type = 'perfil';
    // En el final del Mirador se pasa junto a la terraza de Cota 2000.
    // Dejar sitio también para el brazo un 9,4 % más largo en vertical.
    const lens = key === 'mirador' && type === 'perfil' ? { ...lenses.perfil, boom: 7.45 } : lenses[type];
    const desired = start + lens.length;
    const end = desired > length - 66 ? length : desired;
    let mirror = (Math.floor(index / 3) + leg) % 2 ? -1 : 1;
    // Con la salida completa de Mirador el plano lateral alcanza la
    // zona de obstáculos de los últimos metros. Filmar por el lado libre.
    if (key === 'mirador' && type === 'perfil') mirror *= -1;
    // Al pasar junto a las pilonas, colocar el brazo en el lado
    // despejado del Barranco, Cogulla, Epic Trail y las Ardillas.
    if (
      type === 'valle' &&
      ((key === 'alto-epic' && start > 1800) || key === 'barranco-oeste' || key === 'cogulla')
    )
      mirror *= -1;
    // En Perdiz y Epic Trail rodar cerca de las colas para esquivar las balizas.
    const short = type === 'rasante' && (key === 'perdiz' || key === 'alto-epic');
    shots.push({
      start,
      end,
      lens: short ? { ...lens, boom: 5.46, from: 0.52, to: 0.14 } : lens,
      type,
      mirror,
    });
    start = end;
    index++;
  }
  return shots;
}

// Las remontadas condensadas son una selección de tomas a velocidad real.
// Al mover el cursor se puede visitar también el intervalo entre dos tomas.
export function liftShots(duration) {
  if (duration < 55) return [{ start: 0, end: duration, view: 'lado' }];
  return [
    { start: 0, end: 7, view: 'lado' },
    { start: 0.297 * duration, end: 0.297 * duration + 9, view: 'ojos' },
    { start: 0.692 * duration, end: 0.692 * duration + 9, view: 'panorama' },
    { start: duration - 8, end: duration, view: 'llegada' },
  ];
}

export class Director {
  constructor(app) {
    this.app = app;
    this.mode = 'cine';
    this.subject = new Vector3();
    this.clear();
  }
  clear() {
    this.shot = null;
    this.key = null;
    this.offset = 0;
    this.tilt = 0;
    this.zoom = 1;
    this.orbit = 0;
    this.drag = null;
  }
  start(leg, run, ride) {
    this.clear();
    this.leg = leg;
    this.shots = ride ? liftShots(ride.duration) : skiShots(run.course.length, leg);
  }
  change(mode) {
    this.mode = mode;
    this.clear();
  }
  dragBy(x, y) {
    this.offset = wrap(this.offset - (x * 4.85) / Math.max(426, this.app.w));
    this.tilt = clamp(this.tilt + (y * 2.35) / Math.max(440, this.app.h), -0.74, 1.26);
    this.orbit = 2.1;
  }
  scale(delta) {
    this.zoom = clamp(this.zoom * Math.exp(delta * 0.00142), 0.63, 2.1);
    this.orbit = 2.1;
  }
  release(dt) {
    if (this.drag) return;
    this.orbit = Math.max(0, this.orbit - dt);
    if (this.orbit > 0) return;
    const k = 1 - Math.exp(-3.55 * dt);
    this.offset = mix(this.offset, 0, k);
    this.tilt = mix(this.tilt, 0, k);
    this.zoom = mix(this.zoom, 1, k);
  }
  choose(d, steering, ride) {
    const { app: a } = this;
    const pick = this.shots.findLast((p) => d >= p.start) ?? this.shots[0];
    const tracking = steering || a.stable;
    const mode = this.mode;
    const auto = mode === 'cine' && !tracking;
    const next = auto ? pick : null;
    const key = mode === 'ojos' ? 'ojos' : auto ? (pick.type ?? pick.view) : ride ? 'lado' : 'seguimiento';
    this.cut = this.shot !== next || key !== this.key;
    this.key = key;
    this.shot = next;
    return pick;
  }
  ski(s, course, dt, steering) {
    const { app: a } = this,
      r = a.rig;
    const pick = this.choose(s.d, steering, false);
    this.release(dt);
    if (this.key === 'ojos' || this.key === 'seguimiento') {
      const chase = this.key !== 'ojos';
      // El cabeceo del piloto en primera persona tiene memoria. El
      // giro de la mirada se suma al final y no se integra de nuevo.
      if (!chase && !this.cut) r.pitch = this.gaze;
      r.ski(s, dt, chase, this.cut, a.stable);
      this.gaze = r.pitch;
      if (Math.abs(this.offset) + Math.abs(this.tilt) > 0.0005 || Math.abs(1 - this.zoom) > 0.001) {
        r.yaw += clamp(this.offset, -1.47, 1.47);
        r.pitch = clamp(r.pitch - this.tilt, -1.41, 1.03);
        r.orient(clamp(r.cam.fov * this.zoom, 29, 92));
      }
      return chase;
    }
    const { lens, mirror } = pick;
    const u = smooth((s.d - pick.start) / (pick.end - pick.start));
    // Usar dos referencias separadas de la pista para que el paneo no
    // siga cada derrapada. La posición sí sigue el apoyo de los esquís.
    const ahead = course.at(s.d + 23),
      behind = course.at(s.d - 18);
    const courseYaw = Math.atan2(ahead.x - behind.x, behind.z - ahead.z);
    const heading = courseYaw + 0.17 * wrap(s.yaw - courseYaw);
    const side = mirror * mix(lens.from, lens.to, u);
    const rise =
      lens.rise * (this.key === 'vuelo' ? 1.5 - 0.94 * u : this.key === 'valle' ? 0.74 + 0.8 * u : 1);
    const yaw = heading + side;
    const angle = this.cut ? 0 : wrap(yaw - this.axis) * (1 - Math.exp(-3.9 * dt));
    this.axis = this.cut ? yaw : this.axis + clamp(angle, -1.02 * dt, 1.02 * dt);
    const orbit = this.axis + this.offset;
    const narrow = smooth((1.26 - r.cam.aspect) / 0.72);
    const fov = lens.fov * (1 + 0.29 * narrow);
    let radius = lens.boom * this.zoom * (1 + 0.094 * narrow);
    if (this.key === 'salida') radius *= 1.24 - 0.38 * u;
    if (this.key === 'frontal') radius *= 1.23 - 0.43 * u;
    const height = clamp(this.tilt, -0.61, 1.22);
    const track = radius * Math.cos(height);
    const sin = Math.sin(orbit),
      cos = Math.cos(orbit);
    const x = s.x - sin * track,
      z = s.z + cos * track;
    const ground = a.dem.get(x, z);
    const focusY = s.y + 0.89 - 0.16 * s.crouch;
    let floor = ground + 0.47;
    // Despejar la línea de visión en cambios de rasante. Usar altura
    // relativa para que las irregularidades del MDT no hagan saltar el plano.
    floor = clearance(a.dem, s, x, z, track, floor);
    const grade = (ahead.y - behind.y) / Math.max(1, ahead.d - behind.d);
    const behindHeight = clamp(-grade * Math.cos(side), -0.64, 0.82) * track;
    const y = s.y + behindHeight + rise + Math.sin(height) * radius;
    const lift = Math.max(y, floor) - s.y;
    this.lift = this.cut || this.drag ? lift : follow(this.lift, lift, 7.1, dt);
    r.p.set(x, Math.max(floor, s.y + this.lift), z);
    const gaze = Math.atan2(focusY - r.p.y, track);
    const space = 2 * Math.tan((fov * Math.PI) / 360);
    const pan = lens.pan * mirror * (1 - 0.63 * narrow) * (this.key === 'frontal' ? 1 - 2 * u : 1);
    r.yaw = orbit + Math.atan(pan * space * r.cam.aspect);
    // Reservar margen sobre el casco y bajo las colas incluso en un
    // contrapicado. Sesgo suave para enseñar la sierra por encima del sujeto.
    const pitch = gaze + Math.atan((0.085 - 0.034 * narrow) * space);
    const bottom = Math.atan2(s.y - 0.33 - r.p.y, Math.max(0.5, track - 0.96));
    const top = Math.atan2(s.y + 2.06 - r.p.y, track);
    const margin = ((fov * Math.PI) / 180) * 0.435;
    r.pitch = clamp(pitch, top - margin, Math.max(top - margin, bottom + margin));
    r.orient(fov, -0.017 * s.bank);
    return true;
  }
  chair(tour, dt) {
    const { ride, time, state } = tour;
    const a = this.app,
      r = a.rig;
    const pick = this.choose(time, false, true);
    this.release(dt);
    const { point: p } = ride.place(time);
    const part = smooth((time - pick.start) / Math.max(0.1, pick.end - pick.start));
    const eyes = this.key === 'ojos';
    state.chair.eyes = ride.onboard = eyes;
    this.subject.set(p.x, p.y - 1.64, p.z);
    state.subject = this.subject;
    r.r = this.zoom;
    if (this.key === 'panorama') r.r *= 2.38;
    if (this.key === 'llegada') r.r *= 1.26;
    // ChairTour fija la cámara al centro de suspensión de esta misma
    // instancia. El tiempo y el balanceo se comparten con los pasajeros.
    let yaw = eyes ? 0.24 : -2.39,
      pitch = eyes ? -0.128 : -0.15;
    if (this.key === 'lado') yaw += a.stable ? 0 : 0.32 * (part - 0.5);
    if (this.key === 'panorama') {
      yaw = -0.38 - 0.63 * part;
      pitch = -0.375;
    }
    if (this.key === 'llegada') {
      // En Gallinero y Rincón el refugio se interpone entre la cámara
      // frontal y el andén. Mirar desde el lado libre del vano anterior.
      const rear = [19200708, 27153584].includes(ride.line.data.id);
      yaw = rear ? -0.37 - 0.66 * part : -2.47 + 0.48 * part;
      pitch = rear ? -0.14 - 0.11 * part : -0.21;
    }
    if (eyes && !a.stable) yaw = -0.46 + 0.95 * part;
    r.yaw = wrap(p.yaw + yaw + this.offset);
    r.pitch = clamp(pitch - this.tilt, -1.25, 0.84);
    tour.manual = true;
    ride.view(tour);
    if (eyes) r.orient(clamp((a.h > a.w ? 76 : 60) * this.zoom, 35, 88));
  }
}
