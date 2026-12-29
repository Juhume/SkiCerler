import { SkiRun } from './esqui.js';
import { EdgeControl } from './dinamica.js';
import { clamp } from './dem.js';
import { LinkedTurns, MIN_TURN_TIME } from './virajes.js';

export const ENTRANCES = ['molino', 'ampriu'];
export function transfer(previous, next) {
  if (!previous) return 0;
  const [x, z] = previous.line.at(-1),
    [u, v] = next.line[0];
  return Math.round(Math.hypot(u - x, v - z));
}

// Solo se guardan actividades terminadas. El punto de vuelta es la última
// llegada y la secuencia completa se valida contra la red al restaurarla.
export class DayLog {
  constructor(network, start = 'molino') {
    this.network = network;
    this.start = this.stop = ENTRANCES.includes(start) ? start : 'molino';
    this.entries = [];
    this.homeward = false;
    this.meters = this.drop = this.descents = this.lifts = this.maxSpeed = this.seconds = 0;
    this.turns = this.bestTurns = 0;
  }
  static load(network, record) {
    if (!record || record.v !== 1 || !ENTRANCES.includes(record.start) || !Array.isArray(record.entries))
      return null;
    const day = new DayLog(network, record.start);
    for (const entry of record.entries) {
      if (!day.add(entry)) return null;
    }
    day.homeward = record.homeward === true && day.stop !== day.start;
    return day;
  }
  data() {
    return { v: 1, start: this.start, entries: this.entries, homeward: this.homeward };
  }
  add(entry) {
    const route = this.network.byKey.get(entry?.key);
    if (!route || route.from !== this.stop) return false;
    if (route.lift) {
      this.entries.push({ key: route.key });
      this.lifts++;
    } else {
      // Los registros v1 anteriores a los virajes no guardaban estos dos campos.
      const { meters, drop, seconds, maxSpeed, turns = 0, bestTurns = 0 } = entry;
      if (
        ![meters, drop, seconds, maxSpeed].every((x) => Number.isFinite(x) && x >= 0) ||
        !meters ||
        !seconds ||
        meters > 1e8 ||
        seconds > 1e7 ||
        maxSpeed > 100 ||
        drop > 1750 ||
        !Number.isSafeInteger(turns) ||
        !Number.isSafeInteger(bestTurns) ||
        turns < 0 ||
        bestTurns < 0 ||
        bestTurns > turns ||
        (turns > 0 && bestTurns === 0) ||
        turns * MIN_TURN_TIME > seconds
      )
        return false;
      this.meters += meters;
      this.drop += drop;
      this.seconds += seconds;
      this.maxSpeed = Math.max(this.maxSpeed, maxSpeed);
      this.turns += turns;
      this.bestTurns = Math.max(this.bestTurns, bestTurns);
      this.descents++;
      this.entries.push({ key: route.key, meters, drop, seconds, maxSpeed, turns, bestTurns });
    }
    this.last = route;
    this.stop = route.to;
    if (this.stop === this.start) this.homeward = false;
    return true;
  }
}

export class DayRun extends SkiRun {
  constructor(course, mode, event, surface) {
    super(course, mode, event, surface, true);
  }
  reset() {
    super.reset();
    this.turns = new LinkedTurns();
    this.startY = this.y;
    this.meters = 0;
    this.intent = 0;
    this.passed = -1;
    this.lastJunction = null;
    this.setFork();
  }
  place(d, speed) {
    super.place(d, speed);
    this.turns?.breakSeries();
    this.edging = new EdgeControl();
  }
  get drop() {
    return Math.max(0, this.startY - this.y);
  }
  entry() {
    return {
      key: this.course.route.key,
      meters: this.meters,
      drop: this.drop,
      seconds: this.clock,
      maxSpeed: this.maxSpeed,
      turns: this.turns.total,
      bestTurns: this.turns.best,
    };
  }
  setFork() {
    this.fork = this.course.forks.find((f) => f.d > this.passed + 1);
    this.choice = null;
  }
  get approaching() {
    const fork = this.fork;
    return !!fork && !this.completed && fork.d - this.d <= clamp(115 + this.speed * 5, 130, 230);
  }
  choose(side) {
    if (!this.approaching || !(side === 0 || side === 1)) return false;
    this.choice = side;
    return true;
  }
  // Una reserva explícita tiene prioridad. También se puede tomar el lado
  // de la bifurcación esquiando hacia él. Seguir centrado conserva el plan.
  get side() {
    if (!this.fork) return null;
    if (this.choice !== null) return this.choice;
    const lateral = this.p.offset;
    const drift = Math.sin(this.yaw - this.p.yaw) * this.speed;
    if (Math.abs(lateral) > 2.6 && lateral * drift > 1.3 && this.intent * Math.sign(lateral) > 0.12)
      return Number(lateral > 0);
    return this.fork.choices.indexOf(this.course);
  }
  branch() {
    const fork = this.fork;
    // El guía necesita anticipar el viraje. Sin ayudas se puede esperar
    // hasta la misma bifurcación y seguir la trayectoria de los esquís.
    const manual = this.mode === 'libre';
    if (manual && this.lastJunction?.open) {
      const t = this.lastJunction;
      if (this.d > t.d + 36 || this.d < t.d - 10) t.open = false;
      else if (this.p.error > 4) {
        const alt = t.choices[1 - t.side];
        const p = alt.locate(this.x, this.z, this.d);
        if (p.d > t.d + 5 && p.error + 2.5 < this.p.error && Math.cos(this.yaw - p.yaw) > 0) {
          t.side = 1 - t.side;
          t.open = false;
          this.switchTo(alt);
          this.setFork();
          return;
        }
      }
    }
    if (!fork || fork.d - this.d > (manual ? 6 : clamp(31 + 1.18 * this.speed, 40, 61))) return;
    this.lastJunction = { ...fork, side: this.side, open: manual && this.choice === null };
    const next = fork.choices[this.lastJunction.side];
    this.passed = fork.d;
    if (next !== this.course) this.switchTo(next);
    this.setFork();
  }
  switchTo(next) {
    this.course = next;
    this.p = next.locate(this.x, this.z, this.d);
    this.d = this.p.d;
    this.event('branch', next);
  }
  step(input) {
    if (this.completed) return;
    const steer = input?.steer || 0;
    this.intent += (steer - this.intent) * 0.022;
    this.branch();
    const { x, y, z, recovered } = this;
    super.step(input);
    // Odómetro 3D del esquiador a 120 Hz. Una recolocación invalida el
    // desplazamiento de ese paso. El cable y los enlaces nunca lo ejecutan.
    if (this.recovered !== recovered) return;
    const distance = Math.hypot(this.x - x, this.y - y, this.z - z);
    this.meters += distance;
    this.turns.step(this, steer, distance);
  }
}
