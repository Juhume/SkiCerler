import { BOUNDS, clamp, mix, smooth } from './dem.js';
import { STEP, SNOWS, simulate } from './dinamica.js';
import { SkiRun, defaultInput } from './esqui.js';
import { apoyo } from './patines.js';
import { verges } from './lindes.js';
import { t } from './idioma.js';

const bin = (x) => Math.floor(x / 128);
const cell = (x, z) => z * 128 + x;
const MASK = 48;
const properties = ['mu', 'grip', 'bite', 'plow', 'spray', 'tone'];
const distanceTo = (x, z, line) => Math.hypot(line[0][0] - x, line[0][1] - z);
export const BOARD_RADIUS = 88;
export const BOARD_SPEED = 4;
export const onMap = (x, z, pad = 1) => Math.abs(x) <= BOUNDS[0] - pad && Math.abs(z) <= BOUNDS[1] - pad;

// La red describe la nieve y da nombre al lugar. Nunca corrige el rumbo,
// calcula un progreso unidimensional ni decide cuándo termina una bajada.
export class MountainCourse {
  constructor(data, snow) {
    this.def = {
      id: 4100000000,
      slug: 'montana',
      title: t('modo.montana'),
      name: t('modo.montana'),
      photo: t('foto.montana'),
    };
    this.open = true;
    this.route = true;
    this.snow = snow;
    this.gates = [];
    this.finish = { d: Infinity };
    this.length = Infinity;
    this.line = [];
    this.family = new Map();
    this.cells = new Map();
    this.segments = [];
    for (const path of data.paths) {
      if (path.lift) continue;
      const line = verges(path.id, path.line);
      if(path.type!=='itinerary') this.family.set(path.id, { line });
      const reverse = !!data.profiles[path.id]?.reverse;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1],
          b = line[i],
          dx = b[0] - a[0],
          dz = b[1] - a[1];
        const len2 = dx * dx + dz * dz;
        if (!len2) continue;
        const yaw = reverse ? Math.atan2(-dx, dz) : Math.atan2(dx, -dz);
        const segment = { a, b, dx, dz, inv: 1 / len2, path, yaw };
        this.segments.push(segment);
        const x0 = bin(Math.min(a[0], b[0]) - MASK),
          x1 = bin(Math.max(a[0], b[0]) + MASK);
        const z0 = bin(Math.min(a[1], b[1]) - MASK),
          z1 = bin(Math.max(a[1], b[1]) + MASK);
        for (let j = z0; j <= z1; j++)
          for (let k = x0; k <= x1; k++) {
            const id = cell(k, j);
            if (!this.cells.has(id)) this.cells.set(id, []);
            this.cells.get(id).push(segment);
          }
      }
    }
  }
  at() {
    return this.spawn;
  }
  locate(x, z, out = {}, global = false) {
    const lines = global ? this.segments : this.cells.get(cell(bin(x), bin(z)));
    let best = global ? Infinity : MASK * MASK,
      match = null,
      fraction = 0;
    if (lines)
      for (const l of lines) {
        const u = x - l.a[0],
          v = z - l.a[1];
        const t = clamp((u * l.dx + v * l.dz) * l.inv, 0, 1);
        const d = (u - t * l.dx) ** 2 + (v - t * l.dz) ** 2;
        if (d < best) {
          best = d;
          match = l;
          fraction = t;
        }
      }
    out.error = Math.sqrt(best);
    out.path = match?.path ?? null;
    out.onPiste = false;
    out.mix = 1;
    out.yaw = 0;
    if (match) {
      const { a, b, dx, dz, yaw } = match;
      out.x = a[0] + dx * fraction;
      out.z = a[1] + dz * fraction;
      out.yaw = yaw;
      const side = (x - out.x) * -dz + (z - out.z) * dx < 0 ? 2 : 3;
      out.offset = side === 2 ? -out.error : out.error;
      const edge = mix(a[side] ?? 16, b[side] ?? 16, fraction);
      out.onPiste = out.error <= edge;
      // Cibollés es un itinerario de nieve natural. Se puede seguir su
      // trazado, pero conserva la resistencia y el agarre del polvo.
      out.mix = match.path.type==='itinerary'?1:smooth((out.error - edge + 2) / 8);
    }
    return out;
  }
  // Salir en la dirección del trazado si hay pista, o en la máxima
  // pendiente del terreno si se ha elegido una pala sin balizar.
  start(x, z, space, angle) {
    const snow = this.snow;
    const here = this.locate(x, z);
    const yaw =
      angle ??
      (here.onPiste
        ? here.yaw
        : Math.atan2(
            snow.height(x - 4, z) - snow.height(x + 4, z),
            snow.height(x, z - 4) - snow.height(x, z + 4)
          ));
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    for (let r = 0; r <= 28; r += 1.75) {
      const steps = Math.max(1, Math.ceil(r * 3.5));
      for (let j = 0; j < steps; j++) {
        const theta = yaw + ((j & 1 ? -1 : 1) * Math.ceil(j / 2) * 2 * Math.PI) / steps;
        const u = x + Math.sin(theta) * r,
          v = z - Math.cos(theta) * r;
        if (!onMap(u, v, 10)) continue;
        let free = true;
        for (let m = 0; m <= 6; m++)
          if (!space.free(u + sin * m, v - cos * m)) {
            free = false;
            break;
          }
        if (free) return { x: u, z: v, yaw, y: snow.contactHeight(u, v), d: 0 };
      }
    }
    return null;
  }
}

export function boardingOptions(network, s) {
  return network.lifts
    .map((lift) => ({ lift, distance: distanceTo(s.x, s.z, lift.line) }))
    .sort((a, b) => a.distance - b.distance);
}
export function canBoard(s, distance) {
  return !s.airborne && s.speed <= BOARD_SPEED && distance <= BOARD_RADIUS;
}

export class MountainRun extends SkiRun {
  constructor(course, event, surface) {
    super(course, 'libre', event, surface, true);
    this.condition = { ...this.condition };
    this.back = this.anchor = course.spawn;
    this.nextSafe = 9;
    this.updateSurface();
  }
  updateSurface() {
    const p = this.course.locate(this.x, this.z, this.p);
    const t = p.mix;
    if (t === this.offTrail) return;
    this.offTrail = t;
    apoyo(this);
    const piste = SNOWS[this.surface],
      soft = SNOWS.suelta;
    for (const key of properties) this.condition[key] = mix(piste[key], soft[key], t);
    this.condition.name = t > 0.5 ? soft.name : piste.name;
  }
  recover(reason) {
    // Dejar sitio para maniobrar. Si se intenta avanzar contra el mismo
    // obstáculo, poder volver al origen con Reiniciar o elegir otra salida.
    const original = this.course.spawn;
    this.course.spawn = this.back;
    this.place(0, 0);
    this.course.spawn = original;
    this.anchor = this.back;
    this.nextSafe = this.meters + 9;
    this.obstacle = reason;
    this.recovered++;
    this.cooldown = 0.65;
    this.updateSurface();
    this.event('recover', 0);
  }
  step(input = defaultInput) {
    const { x, y, z } = this;
    this.clock = ++this.ticks * STEP;
    simulate(this, input);
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
    if (!onMap(this.x, this.z)) return this.recover('edge');
    const obstacle = this.collision?.();
    if (obstacle) return this.recover(obstacle);
    const delta = Math.hypot(this.x - x, this.y - y, this.z - z);
    this.d = this.meters += delta;
    this.updateSurface();
    this.turns.step(this, input.steer || 0, delta);
    this.season?.step(this,input);
    this.itinerary?.step(this);
    if (!this.airborne && this.meters >= this.nextSafe && onMap(this.x, this.z, 10)) {
      this.back = this.anchor;
      this.anchor = { x: this.x, z: this.z, y: this.y, yaw: this.yaw, d: 0 };
      this.nextSafe = this.meters + 9;
    }
  }
}
