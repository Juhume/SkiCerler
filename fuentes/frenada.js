import { simulate, snapshot, STEP } from './dinamica.js';
import { RideMotion } from './movimiento.js';
import { clamp, mix, smooth, wrap } from './dem.js';

// Pasada la meta, o al terminar un tramo de práctica, quien baja frena de lado
// y la cámara rodea hasta tenerlo de frente, con la meta o la puerta detrás.
// Antes se quedaba quieto en posición de descenso. Es sólo dibujo: la bajada
// ya ha terminado, así que una copia sigue la física con los cantos clavados
// y nadie más la conoce. Ni el resultado, ni la toma, ni las marcas.

// En una pala empinada la frenada dura hasta 4 s. Parado, se deja medio
// segundo más para que el cuerpo se asiente antes de quedarse quieto.
const COAST = 6,
  STOP = 0.25,
  SETTLE = 0.5,
  // Lo que tarda en asentarse una vez parado: se yergue, suelta los brazos y
  // deja caer el peso en una pierna. Una sola vez, y se queda así.
  RELAX = 2.3,
  // Al final la imagen se queda quieta. La nieve, la gente y las sillas se van
  // parando en este tiempo, en vez de helarse de golpe tras la hoja.
  CALM = 0.8,
  // Hasta dónde se aparta del sentido en el que venía. Con las tablas ya
  // cruzadas la fuerza va contra la marcha: seguir curvando, como hace el
  // canto en una bajada, lo dejaba de espaldas a la meta o mirando arriba.
  BEND = 0.5,
  SWING = 2.6,
  // La mirada llega antes a la parte libre: la hoja aparece de golpe.
  AIM = 0.9,
  // Rodeo final, medido desde detrás del esquiador: de frente y algo de lado.
  AROUND = 2.55,
  CHEST = 0.95,
  // Distancia en planta a los palos y las lonas de las puertas que quedan por
  // delante: en mitad de la pista se frena antes de la siguiente.
  GATE_GAP = 1;
const brake = (steer) => ({ steer, brake: 1, tuck: 0, jump: false, digital: true });
const ease = (t) => {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};

function copy(run) {
  return Object.assign({}, run, snapshot(run), {
    completed: false,
    acc: 0,
    mode: 'libre',
    flight: null,
    event() {},
    collision: null,
    take: null,
  });
}

// Los palos de cada puerta pendiente y su lona, que cuelga hacia fuera.
function gatesAhead(run) {
  const { course } = run,
    parts = [];
  for (const g of course.gates) {
    if (g.d <= run.d || g.d > run.d + 60) continue;
    for (const side of [-1, 1]) {
      const inner = (g.offset || 0) + g.r * side;
      parts.push([course.at(g.d, inner), course.at(g.d, inner + 0.99 * side)]);
    }
  }
  return parts;
}

function apart(x, z, parts) {
  for (const [a, b] of parts) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < GATE_GAP) return false;
  }
  return true;
}

// Un paso de la copia, con la curva contenida.
function slow(s, input, start) {
  const before = s.yaw,
    away = wrap(before - start);
  simulate(s, input);
  const step = wrap(s.yaw - before);
  if (step * away > 0) s.yaw = before + step * (1 - smooth(Math.abs(away) / BEND));
}

// La frenada entera hacia un lado, para elegir antes de enseñarla. Se corta
// donde algo construido o una puerta la detendría.
function rehearse(run, steer, clear) {
  const s = copy(run);
  let ticks = 0,
    still = 0;
  while (ticks < COAST / STEP && still < SETTLE / STEP) {
    slow(s, brake(steer), run.yaw);
    ticks++;
    if (clear && !clear(s.x, s.z, s.height ?? 0)) return { steer, ticks, blocked: true, rest: s };
    if (s.speed < STOP) still++;
  }
  return { steer, ticks, blocked: false, rest: s };
}

export class Arrival {
  constructor() {
    this.run = null;
  }
  // built(x, z, altura) dice si un punto está libre de lo construido. free es
  // la parte de la pantalla que deja la hoja al abrirse.
  begin(run, rig, built = null, stable = false, free = null) {
    this.run = run;
    // El sentido de la pista donde termina: en la meta, el de la meta.
    this.heading = run.course.at(run.d).yaw;
    const parts = gatesAhead(run);
    const clear = (x, z, h) => apart(x, z, parts) && (!built || built(x, z, h));
    // Si la práctica acaba contra algo, no hay frenada: se queda donde chocó.
    if (!clear(run.x, run.z, run.height ?? 0)) {
      this.run = null;
      return;
    }
    // Hacia el centro de la pista si cabe. Si no, hacia el otro lado.
    const inward = (run.p?.offset ?? 0) > 0 ? -1 : 1;
    const tries = [rehearse(run, inward, clear), rehearse(run, -inward, clear)];
    const plan = tries.find((t) => !t.blocked) ?? (tries[0].ticks >= tries[1].ticks ? tries[0] : tries[1]);
    this.input = brake(plan.steer);
    this.limit = plan.ticks;
    this.rest = plan.rest;
    // El esquiador gira hacia donde frena. La cámara acaba en ese lado,
    // delante de él: se le ve el pecho y, detrás, la meta.
    this.side = -plan.steer;
    this.body = copy(run);
    this.ticks = 0;
    this.motion = new RideMotion();
    this.time = 0;
    this.scene = 0;
    this.still = null;
    this.stable = stable;
    this.clear = clear;
    this.settled = false;
    this.goal = this.frame(rig, this.rest, clear, free);
    const s = this.chest(run),
      p = rig.p;
    const dx = p.x - s.x,
      dz = p.z - s.z,
      r = Math.hypot(dx, dz);
    // Desde los ojos no hay rodeo posible: se parte de detrás, como en Seguimiento.
    const outside = r > 1.5;
    this.from = outside
      ? {
          around: this.side * wrap(Math.atan2(-dx, dz) - this.heading),
          r,
          rise: p.y - s.y,
          yaw: wrap(rig.yaw - this.bearing(p, s)),
          pitch: rig.pitch - this.tilt(p, s),
          fov: rig.cam.fov,
        }
      : { around: 0, r: 4.6, rise: 1.5, yaw: 0, pitch: 0.05, fov: rig.cam.fov };
    this.aim = null;
  }
  get active() {
    return !!this.run && !this.settled;
  }
  end() {
    this.run = null;
  }
  chest(s) {
    return { x: s.x, y: s.y + CHEST * (1 - 0.2 * (s.crouch ?? 0)), z: s.z };
  }
  bearing(from, to) {
    return Math.atan2(to.x - from.x, -(to.z - from.z));
  }
  tilt(from, to) {
    return Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));
  }
  // El plano final alrededor del sitio donde se detiene. Si allí hay algo
  // construido, se acerca o cambia de lado. En una franja baja, como la que
  // deja la hoja de la meta en el teléfono, se aleja hasta que quepa entero:
  // dos metros de esquiador en el 65 % de su alto. Si no puede alejarse,
  // abre el campo de visión, como mucho hasta 75°. Con keep no cambia de
  // lado y, si no encuentra sitio, devuelve null.
  frame(rig, rest, clear, free, keep = false) {
    const s = this.chest(rest),
      narrow = rig.w / rig.h < 0.87,
      room = free ? (free.bottom - free.top) / rig.h : 1;
    const wide = (r) => (360 / Math.PI) * Math.atan(1 / (0.65 * room * r));
    const fov = (r) => clamp(wide(r), narrow ? 58 : 50, 75);
    const fit = 1 / (0.65 * room * Math.tan(((narrow ? 58 : 50) * Math.PI) / 360));
    const sides = keep ? [this.side] : [this.side, -this.side],
      near = narrow ? [7, 6, 5] : [6, 5, 4.2];
    const tries = sides.flatMap((side) => near.map((r) => [side, r]));
    if (fit > near[0]) tries.unshift(...[fit, 0.85 * fit].flatMap((r) => sides.map((side) => [side, r])));
    const ground = (x, z) => rest.snow.height(x, z);
    for (const [side, r] of tries) {
      const angle = this.heading + side * AROUND;
      const x = s.x - Math.sin(angle) * r,
        z = s.z + Math.cos(angle) * r;
      const y = Math.max(s.y + 0.62, ground(x, z) + 1.45);
      let open = !clear || clear(x, z, y - ground(x, z));
      for (let k = 0.25; open && k < 1; k += 0.25)
        open =
          !clear ||
          clear(mix(x, s.x, k), mix(z, s.z, k), mix(y, s.y, k) - ground(mix(x, s.x, k), mix(z, s.z, k)));
      if (!open) continue;
      this.side = side;
      return { around: AROUND, r, rise: y - s.y, fov: fov(r), narrow, room };
    }
    return keep ? null : { around: AROUND, r: 4.2, rise: 0.62, fov: fov(4.2), narrow, room };
  }
  // Avanza la copia y devuelve la postura que se dibuja. Con una hoja delante
  // (covered) la escena se detiene con el esquiador; sin ella sigue viva.
  pose(dt, covered = false) {
    const b = this.body;
    const left = covered && this.still !== null ? this.still + RELAX - this.time : CALM;
    this.time += dt;
    this.scene += dt * ease(left / CALM);
    b.acc += dt;
    while (b.acc + 1e-10 >= STEP && this.ticks < this.limit) {
      if (b.acc + 1e-10 < STEP * 2) this.motion.remember(b);
      slow(b, this.input, this.run.yaw);
      b.ticks++;
      this.ticks++;
      b.acc -= STEP;
    }
    if (this.ticks >= this.limit) b.acc = 0;
    if (this.still === null && b.speed < STOP) this.still = this.time;
    // El crono se para en la meta, pero las banderas golpeadas, la lona
    // suelta y la estación siguen con el tiempo que lleva la frenada.
    const pose = this.motion.sample(b);
    pose.scene = this.run.clock + this.scene;
    // El pecho sigue mirando hacia donde bajaba mientras las tablas cruzan.
    pose.facing = this.run.yaw;
    const t = this.still === null ? 0 : (this.time - this.still) / RELAX;
    pose.rest = { rise: ease(t / 0.62), arms: ease((t - 0.12) / 0.6), sink: ease((t - 0.45) / 0.55) };
    return pose;
  }
  // Coloca la cámara. free es la parte de la pantalla que deja la hoja de la
  // meta o de la práctica, en píxeles: allí se encuadra al esquiador.
  shot(rig, pose, dt, free) {
    // La hoja entra deslizándose y el teléfono puede girar: el plano final se
    // recalcula sin cambiar de lado, que haría saltar la cámara.
    const narrow = rig.w / rig.h < 0.87,
      room = free ? (free.bottom - free.top) / rig.h : 1;
    if (narrow !== this.goal.narrow || (this.time < AIM && Math.abs(room - this.goal.room) > 0.01))
      this.goal = this.frame(rig, this.rest, this.clear, free, true) ?? { ...this.goal, narrow, room };
    const k = this.stable ? 1 : ease(this.time / SWING),
      turn = this.stable ? 1 : ease(this.time / AIM);
    // Con la cámara estable el plano se fija donde se detendrá. Si no, sigue
    // la postura hasta que se para, aunque sea después del rodeo.
    const at = this.stable ? this.rest : pose;
    const s = this.chest(at),
      { from, goal } = this;
    const around = mix(from.around, goal.around, k),
      r = mix(from.r, goal.r, k);
    const angle = this.heading + this.side * around;
    const x = s.x - Math.sin(angle) * r,
      z = s.z + Math.cos(angle) * r;
    const floor = at.snow.height(x, z) + 0.55;
    const p = { x, y: Math.max(floor, s.y + mix(from.rise, goal.rise, k)), z };
    const fov = mix(from.fov, goal.fov, k);
    // El centro de la parte libre, en coordenadas de la imagen. Al cerrar la
    // hoja el encuadre vuelve al centro sin salto.
    const half = Math.tan((fov * Math.PI) / 360),
      aspect = rig.w / rig.h;
    const cx = free ? ((free.left + free.right) / rig.w - 1) * aspect * half : 0,
      cy = free ? (1 - (free.top + free.bottom) / rig.h) * half : 0;
    const target = { yaw: -Math.atan(cx), pitch: -Math.atan(cy) };
    if (!this.aim || this.stable) this.aim = target;
    else {
      const f = 1 - Math.exp(-6 * dt);
      this.aim = { yaw: mix(this.aim.yaw, target.yaw, f), pitch: mix(this.aim.pitch, target.pitch, f) };
    }
    rig.p.set(p.x, p.y, p.z);
    rig.yaw = this.bearing(p, s) + mix(from.yaw, this.aim.yaw, turn);
    rig.pitch = clamp(this.tilt(p, s) + mix(from.pitch, this.aim.pitch, turn), -1.2, 1.2);
    rig.orient(fov, 0);
    // Quieto el esquiador y terminado el rodeo, la imagen ya no cambia.
    this.settled =
      k >= 1 &&
      this.ticks >= this.limit &&
      (this.still === null || this.time >= this.still + RELAX) &&
      Math.abs(this.aim.yaw - target.yaw) < 1e-4 &&
      Math.abs(this.aim.pitch - target.pitch) < 1e-4;
  }
}
