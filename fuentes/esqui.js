import { clamp, mix, wrap } from './dem.js';
import { STEP, SNOWS, EdgeControl, snapshot, placeSkier, simulate } from './dinamica.js';
import { LinkedTurns } from './virajes.js';
import { RideMotion, crossingSpeed } from './movimiento.js';

export { STEP };
export const PENALTY = 2;
export const kmh = (speed) => speed * 3.6;
export const speedText = (speed) => String(Math.round(kmh(speed)));
export const defaultInput = { steer: 0, brake: false, tuck: false, jump: false };
export function raceTime(t, precise = true) {
  const c = Math.max(0, Math.round(t * 100));
  const two = (a) => String(a).padStart(2, '0');
  return (
    two(Math.floor(c / 6000)) + ':' + two(Math.floor(c / 100) % 60) + (precise ? '.' + two(c % 100) : '')
  );
}
export function deltaTime(t) {
  return (t > 0 ? '+' : t < 0 ? '−' : '') + Math.abs(t).toFixed(2).replace('.', ',') + ' s';
}

// El mismo integrador se usa en los dos modos. La guía actúa como un esquiador
// adicional que ayuda a orientar los cantos y modera la entrada a los virajes.
export class SkiRun {
  constructor(course, mode = 'guia', event = () => {}, surface = 'pista', freeSki = false) {
    this.freeSki = freeSki;
    this.surface = surface;
    this.condition = SNOWS[surface] || SNOWS.pista;
    this.course = course;
    this.mode = mode;
    this.snow = course.snow;
    this.event = event;
    this.motion = new RideMotion();
    this.reset();
  }
  reset() {
    this.clock = 0;
    this.penalty = 0;
    this.ticks = 0;
    this.acc = 0;
    this.completed = false;
    this.recovered = 0;
    this.maxSpeed = 0;
    this.splitTimes = [];
    this.splitSpeeds = [];
    this.pass = 0;
    this.next = 0;
    this.outcomes = [];
    this.maxJump = 0;
    this.bestAir = 0;
    this.jumps = 0;
    this.history = [];
    this.entries = [];
    this.drill = null;
    this.turns = this.freeSki ? new LinkedTurns() : null;
    this.meters = 0;
    this.place(0, 0);
    this.startPush = 4;
    if (!this.freeSki) this.record();
  }
  place(d, speed = 4.2) {
    this.motion.invalidate();
    this.edging = new EdgeControl();
    this.turns?.breakSeries();
    placeSkier(this, d, speed);
  }
  visiblePose() {
    return this.motion.sample(this);
  }
  startDrill(entry) {
    this.reset();
    this.drill = entry;
    Object.assign(this, snapshot(entry.motion));
    this.next = entry.index;
    this.p = this.course.locate(this.x, this.z, this.d);
    this.history = [];
    this.record();
  }
  saveEntry() {
    if (this.drill || this.entries[this.next]) return;
    const g = this.course.gates[this.next];
    if (!g || g.d - this.d > Math.min(68, Math.max(46, this.speed * 3.35))) return;
    const motion = snapshot(this);
    this.entries[this.next] = { index: this.next, motion, clock: this.clock };
  }
  endDrill(success, gap, speed = this.speed) {
    this.completed = true;
    this.event('practiceEnd', { success, gap, speed, clock: this.clock });
  }
  recover(reason) {
    if (this.completed) return;
    if (this.drill) return this.endDrill(false, null);
    const d = clamp(this.d - 10, 0, this.course.length - 25);
    this.place(d, 5.4);
    this.cooldown = 0.65;
    const cost = this.freeSki ? 0 : 3;
    this.penalty += cost;
    this.recovered++;
    this.obstacle = reason;
    this.event('recover', cost);
  }
  get time() {
    return this.clock + this.penalty;
  }
  record() {
    // Se guardan los gestos ya resueltos a 10 Hz. Se conservan las
    // columnas 7 y 8 de distancia y penalización para los parciales.
    const v = this;
    this.history.push(
      [
        v.x,
        v.y,
        v.z,
        v.yaw,
        v.pitch,
        v.bank,
        v.seat,
        v.d,
        v.penalty,
        v.roll,
        v.skiAngle + v.airTurn,
        v.brake,
        v.balance,
        v.pressure,
        v.edge,
        v.stance,
        v.lead,
        v.wedge,
        v.swing,
        v.sweep,
        v.height,
        v.fore,
        v.fold,
        v.counter,
        v.gaze,
        v.reach,
        v.bootRise,
        v.spread,
      ].map((n) => Math.round(n * 1000) / 1000)
    );
  }
  advance(elapsed, input) {
    // Acumulador de tiempo fijo, independiente de la frecuencia de refresco.
    this.acc += elapsed;
    while (this.acc + 1e-10 >= STEP && !this.completed) {
      if (this.acc + 1e-10 < STEP * 2) this.motion.remember(this);
      this.step(input);
      this.acc -= STEP;
    }
  }
  step(input = defaultInput) {
    if (this.completed) return;
    if (!this.freeSki) this.saveEntry();
    const course = this.course,
      previousSpeed = this.speed;
    const { x, y, z, recovered } = this;
    this.clock = ++this.ticks * STEP;
    simulate(this, input);
    const before = this.p;
    this.p = course.locate(this.x, this.z, this.d);
    this.d = this.p.d;
    this.maxSpeed = Math.max(this.speed, this.maxSpeed);
    if (this.p.error > 35 || (this.d < 0.2 && this.clock > 3 && this.p.error > 8)) {
      this.recover();
    }
    if (this.completed) return;
    if (this.freeSki) {
      if (this.recovered !== recovered) return;
      const contact = this.collision?.();
      if (contact) {
        this.recover(contact);
        return;
      }
      // Odómetro 3D a 120 Hz, sin contar recolocaciones ni remontes.
      const distance = Math.hypot(this.x - x, this.y - y, this.z - z);
      this.meters += distance;
      this.turns.step(this, input.steer || 0, distance);
      // Se puede cruzar la última sección a todo lo ancho de la pista.
      // El reloj sigue integrando el movimiento pero no se registra marca.
      if (this.d >= course.splits.at(-1) - 0.001) {
        this.completed = true;
        this.event('finish', this.result());
      }
      return;
    }
    while (this.next < course.gates.length && this.d >= course.gates[this.next].d) {
      const g = course.gates[this.next++];
      const fraction = clamp((g.d - before.d) / Math.max(0.00001, this.d - before.d), 0, 1);
      const gap = mix(before.offset, this.p.offset, fraction) - g.offset;
      const ok = Math.abs(gap) <= g.r;
      const speed = crossingSpeed(this, previousSpeed, fraction);
      this.outcomes.push({ ok, gap, time: this.time, speed });
      if (ok) this.pass++;
      else if (!this.drill) this.penalty += PENALTY;
      this.event('gate', { ok, g, pass: this.pass, gap });
      if (this.drill) return this.endDrill(ok, gap, speed);
    }
    if (this.drill) {
      if (this.clock >= 30) this.endDrill(false, null);
      return;
    }
    const n = this.splitTimes.length;
    if (this.d >= course.splits[n] - 0.001 && n < course.splits.length) {
      if (n === course.splits.length - 1 && Math.abs(this.p.offset) > course.finish.r) {
        this.recover();
        return;
      }
      this.splitTimes.push(this.time);
      const fraction = clamp((course.splits[n] - before.d) / Math.max(0.00001, this.d - before.d), 0, 1);
      this.splitSpeeds.push(crossingSpeed(this, previousSpeed, fraction));
      this.event('split', { n, time: this.time });
    }
    if (this.ticks % 12 === 0) this.record();
    if (this.splitTimes.length === course.splits.length) {
      this.completed = true;
      this.record();
      this.event('finish', this.result());
    }
  }
  result() {
    return {
      mode: this.mode,
      surface: this.surface,
      clock: this.clock,
      time: this.time,
      penalty: this.penalty,
      maxSpeed: this.maxSpeed,
      pass: this.pass,
      recovered: this.recovered,
      maxJump: this.maxJump,
      jumps: this.jumps,
      splits: this.splitTimes.slice(),
      speeds: this.splitSpeeds.slice(),
      frames: this.history,
      gates: this.outcomes.map((p) => [p.time, p.speed, p.ok]),
    };
  }
}
export function ghostAt(history, t) {
  if (!history || t < 0 || t > (history.length - 1) * 0.1) return null;
  const f = t * 10,
    i = Math.min(history.length - 2, Math.floor(f)),
    k = f - i;
  const a = history[i],
    b = history[i + 1];
  if (!a || !b) return null;
  const at = (j) => mix(a[j] || 0, b[j] || 0, k);
  const body = a.length >= 28 && b.length >= 28;
  return {
    x: at(0),
    y: at(1),
    z: at(2),
    yaw: a[3] + wrap(b[3] - a[3]) * k,
    speed: 10 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    pitch: at(4),
    bank: at(5),
    crouch: body ? 0 : at(6),
    d: at(7),
    penalty: at(8),
    roll: at(9),
    skiAngle: at(10),
    brake: at(11),
    flex: body ? 0 : at(12),
    pressure: at(13),
    edge: at(14),
    stance: at(15),
    lead: at(16),
    wedge: at(17),
    pole: body ? 0 : at(18),
    impact: body ? 0 : at(19),
    airborne: body ? at(20) > 0 : at(20) > 0.5,
    height: body ? at(20) : 0,
    fore: at(21),
    seat: body ? at(6) : undefined,
    balance: body ? at(12) : undefined,
    swing: body ? at(18) : undefined,
    sweep: body ? at(19) : undefined,
    fold: body ? at(22) : undefined,
    counter: body ? at(23) : undefined,
    gaze: body ? at(24) : undefined,
    reach: body ? at(25) : undefined,
    bootRise: body ? at(26) : undefined,
    spread: body ? at(27) : undefined,
  };
}

// Para comparar intentos en el mismo sitio se guarda el primer paso a cada
// metro. Al retroceder o recolocarse, los tiempos pasados permanecen intactos.
export function referenceTimes(record, length) {
  if (!record?.frames?.length) return null;
  const timeline = new Float32Array(Math.ceil(length) + 1);
  let meter = 1;
  for (let i = 1; i < record.frames.length; i++) {
    const prev = record.frames[i - 1],
      next = record.frames[i];
    while (meter <= next[7] && meter < timeline.length) {
      const f = clamp((meter - prev[7]) / Math.max(0.0001, next[7] - prev[7]), 0, 1);
      timeline[meter++] = (i - 1 + f) * 0.1 + next[8];
    }
  }
  for (; meter < timeline.length; meter++) timeline[meter] = record.time;
  return timeline;
}
