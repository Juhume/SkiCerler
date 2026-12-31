import { simulate, snapshot, STEP } from './dinamica.js';
import { RideMotion } from './movimiento.js';
import { clamp, mix, wrap } from './dem.js';

// Pasada la meta, quien baja frena de lado y la cámara rodea hasta tenerlo de
// frente, con el arco detrás. Antes se quedaba quieto en posición de descenso,
// con la cámara bajo la pancarta. Es sólo dibujo: la bajada ya ha terminado,
// así que una copia sigue la física con los cantos clavados y nadie más la
// conoce. Ni el resultado, ni la toma, ni las marcas.

const COAST = 2.4,
  SWING = 2.6,
  // La mirada llega antes a la parte libre: la hoja aparece de golpe.
  AIM = 0.9,
  // Rodeo final, medido desde detrás del esquiador: de frente y algo de lado.
  AROUND = 2.55,
  CHEST = 0.95;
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

// La frenada entera hacia un lado, para elegir antes de enseñarla. Se corta
// donde algo construido la detendría.
function rehearse(run, steer, clear) {
  const s = copy(run);
  const from = { x: s.x, z: s.z };
  let ticks = 0;
  for (; ticks < COAST / STEP; ticks++) {
    simulate(s, brake(steer));
    if (clear && !clear(s.x, s.z, s.height ?? 0)) break;
  }
  return {
    steer,
    ticks,
    blocked: ticks < COAST / STEP,
    rest: s,
    travel: Math.hypot(s.x - from.x, s.z - from.z),
  };
}

export class Arrival {
  constructor() {
    this.run = null;
  }
  // clear(x, z, altura) dice si un punto está libre de lo construido.
  begin(run, rig, clear = null, stable = false) {
    this.run = run;
    this.heading = run.course.finish?.yaw ?? run.yaw;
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
    this.stable = stable;
    this.clear = clear;
    this.settled = false;
    this.goal = this.frame(rig, this.rest, clear);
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
  // construido, se acerca o cambia de lado.
  frame(rig, rest, clear) {
    const s = this.chest(rest),
      narrow = rig.w / rig.h < 0.87;
    const ground = (x, z) => rest.snow.height(x, z);
    for (const side of [this.side, -this.side])
      for (const r of narrow ? [7, 6, 5] : [6, 5, 4.2]) {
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
        if (side !== this.side) this.side = side;
        return { around: AROUND, r, rise: y - s.y, fov: narrow ? 58 : 50, narrow };
      }
    return { around: AROUND, r: 4.2, rise: 0.62, fov: narrow ? 58 : 50, narrow };
  }
  // Avanza la copia y devuelve la postura que se dibuja.
  pose(dt) {
    const b = this.body;
    this.time += dt;
    b.acc += dt;
    while (b.acc + 1e-10 >= STEP && this.ticks < this.limit) {
      if (b.acc + 1e-10 < STEP * 2) this.motion.remember(b);
      simulate(b, this.input);
      b.ticks++;
      this.ticks++;
      b.acc -= STEP;
    }
    if (this.ticks >= this.limit) b.acc = 0;
    return this.motion.sample(b);
  }
  // Coloca la cámara. free es la parte de la pantalla que deja la hoja de la
  // meta, en píxeles: allí se encuadra al esquiador.
  shot(rig, pose, dt, free) {
    // Al girar el teléfono cambia el plano que conviene.
    if (rig.w / rig.h < 0.87 !== this.goal.narrow) this.goal = this.frame(rig, this.rest, this.clear);
    const k = this.stable ? 1 : ease(this.time / SWING),
      turn = this.stable ? 1 : ease(this.time / AIM);
    const at = k < 1 ? pose : this.rest;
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
      Math.abs(this.aim.yaw - target.yaw) < 1e-4 &&
      Math.abs(this.aim.pitch - target.pitch) < 1e-4;
  }
}
