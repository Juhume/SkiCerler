import { bytes } from './codec.js';
import { clamp, mix, wrap, smooth } from './dem.js';
import { Athlete } from './esquiador.js';
import { jackets, clothes } from './vestuario.js';
import { visitor } from './accesos.js';
import { Wake } from './estela.js';
import { edgeAt } from './lindes.js';

// Puntos de control cada 200 ms. Interpolar la posición con la tangente de
// entrada y de salida elimina el cambio de velocidad entre dos muestras.
const hz = 5;
function interpolate(line, q, j) {
  const a = line[Math.max(0, q.i - 1)][j],
    b = line[q.i][j],
    c = line[q.i + 1][j],
    d = line[Math.min(line.length - 1, q.i + 2)][j];
  const t = q.t;
  const v0 = (c - a) * 0.5,
    v1 = (d - b) * 0.5;
  return (b + t * (v0 + t * (3 * (c - b) - 2 * v0 - v1 + t * (2 * (b - c) + v0 + v1)))) * 0.01;
}
export class Downhill {
  constructor(trail) {
    this.id = trail.id;
    this.count = trail.count;
    this.lines = trail.lines;
    this.duration = (Math.max(...this.lines.map((a) => a.length)) - 1) / hz;
    this.period = this.duration + 5.4;
    this.delay = (trail.id % 17) * 0.41;
  }
  sample(seconds, index) {
    const f = (seconds + this.delay) / this.period + index / this.count;
    const time = (f - Math.floor(f)) * this.period;
    return time >= this.duration ? null : this.at(time, index);
  }
  at(time, index) {
    const line = this.lines[index % 2];
    const p = ((line.length - 1) * time) / this.duration;
    const i = Math.min(Math.floor(p), line.length - 2),
      t = p - i;
    const a = line[i],
      b = line[i + 1];
    const read = (j) => mix(a[j], b[j], t) * 0.001;
    const q = { i, t };
    const yaw = a[2] * 0.001 + wrap((b[2] - a[2]) * 0.001) * t;
    return {
      x: interpolate(line, q, 0),
      z: interpolate(line, q, 1),
      yaw,
      skiAngle: read(3),
      bank: read(4),
      crouch: read(5),
      brake: read(6),
      flex: read(7),
      pressure: read(8),
      edge: read(9),
      stance: read(10),
      lead: read(11),
      wedge: read(12),
      pole: read(13),
      fore: read(14),
      impact: read(15),
      height: read(16),
      speed: read(17) * 10,
      slipL: read(18) * 10,
      slipR: read(19) * 10,
      forceL: read(20) * 10,
      forceR: read(21) * 10,
      d: interpolate(line, q, 22),
      offset: interpolate(line, q, 23),
    };
  }
  within(w, limit) {
    // La ventana de seis segundos cubre unos 70 m de recorrido en planta.
    const route = this.lines[0];
    for (let i = 0; i < route.length; i += 30) {
      const x = route[i][0] * 0.01,
        z = route[i][1] * 0.01,
        p = w.camera.position;
      if ((x - p.x) ** 2 + (z - p.z) ** 2 > (limit + 103) ** 2) continue;
      if (w.distance(x, w.dem.get(x, z), z, 104, limit + 103) >= 0) return true;
    }
    return false;
  }
}

// En esquí libre el grupo sale antes que el jugador y no reaparece a
// su espalda. Las trazadas de exploración se abren al acercarnos y se
// separan a ambos lados de la llegada para detenerse de través.
export class SkiParty {
  constructor(trail, run, world) {
    this.trail = trail;
    this.run = run;
    this.count = Math.round(trail.count * 0.59);
    this.id = trail.id;
    this.yieldSide = new Int8Array(this.count);
    this.retired = new Uint8Array(this.count);
    this.margin = [];
    const course = run.course;
    const { boards, guns } = world.trails;
    // Respetar los apoyos y las señales del propio modelo, incluida la
    // pilona situada a la derecha del eje en la parte baja de Cogulla.
    const check = (p, r) => {
      for (let j = 0; j < course.nodes.length; j += 5) {
        const q = course.nodes[j];
        if (Math.abs(p.x - q.x) > 15 || Math.abs(p.z - q.z) > 15) continue;
        const a = course.locate(p.x, p.z, q.d);
        if (a.error < 12.5 && a.error > r)
          this.margin.push({ d: a.d, side: Math.sign(a.offset), width: Math.abs(a.offset) - r });
        break;
      }
    };
    for (const l of world.lifts.lines) for (const p of l.supports) check(p, 3.54);
    for (const p of boards) check(p, 4.7);
    for (const p of guns) check(p, 3.39);
  }
  time(seconds, i) {
    return 0.919 * seconds + (this.trail.duration * (i + 0.486)) / this.count;
  }
  // La maniobra se decide en los pasos de la simulación. Mirar una foto o
  // cambiar la tasa de refresco no puede cambiar la elección de lado.
  nearPlayer() {
    const { trail, run } = this;
    for (let i = 0; i < this.count; i++) {
      if (this.retired[i]) continue;
      const time = this.time(run.clock, i);
      if (time > trail.duration && i > 1 && run.course.length - run.d > 119) {
        this.retired[i] = 1;
        continue;
      }
      const line = trail.lines[i % 2];
      const j = Math.min(line.length - 1, Math.round(((line.length - 1) * time) / trail.duration));
      const forward = line[j][22] * 0.01 - run.d;
      if (Math.abs(forward) > 46) {
        this.yieldSide[i] = 0;
        continue;
      }
      if (!this.yieldSide[i])
        this.yieldSide[i] = Math.abs(run.p.offset) > 1.72 ? -Math.sign(run.p.offset) : i % 2 ? 1 : -1;
      if (run.height > 1.91 || forward < -4.1 || (forward > 4.1 && run.d < run.course.length - 30))
        continue;
      const other = this.sample(run.clock, i);
      if ((run.x - other.x) ** 2 + (run.z - other.z) ** 2 < 0.73 ** 2) return true;
    }
    return false;
  }
  sample(seconds, i) {
    if (this.retired[i]) return null;
    const { run, trail, count } = this;
    const { course } = run;
    const side = i % 2 ? 1 : -1;
    const time = this.time(seconds, i);
    const p = trail.at(clamp(time, 0, trail.duration), i);
    const forward = p.d - run.d;
    const distance = Math.abs(forward);
    const strength = smooth((43 - distance) / 34);
    const last = trail.lines[i % 2].at(-1)[22] * 0.01;
    const remaining = Math.max(0, last - p.d);
    const tail = 6.52 + 3.89 * Math.floor((count - i - 1) * 0.5) + (i % 3) * 0.463;
    const braking = clamp(1 - remaining / (2 * tail), 0, 1);
    const park = smooth(1 - remaining / (2 * tail + 24));
    if (!strength && !park) return p;
    const d = p.d + (course.length - last) * park - tail * braking * braking;
    const q = course.at(d);
    const direction = this.yieldSide[i] || side;
    const playerOffset = run.p.offset;
    const target = Math.max(5.1 + 0.246 * direction * p.offset, direction * playerOffset + 3.42);
    let free = Math.min(8.91, edgeAt(this.id, d, direction) - 1.2);
    for (const a of this.margin)
      if (direction === a.side)
        free = Math.min(free, mix(a.width, 9, smooth((Math.abs(a.d - d) - 3) / 18)));
    let x = mix(p.offset, direction * Math.min(free, target), strength);
    x = mix(x, side * (9.18 + 1.195 * Math.cos(i * 2.7 + 0.3)), park);
    // Acomodar el giro y la flexión al salir de la trazada. No se
    // modifica la postura, velocidad ni trayectoria del jugador.
    const normal = wrap(p.yaw - q.yaw);
    const rest = smooth(braking);
    const load = (1 - 0.682 * strength) * (1 - park);
    const facing = (i % 3 === 2 ? 1 : -1) * side * (1.498 + 0.243 * Math.sin(2.2 * i));
    const turn = mix(park * side * 0.389, facing, rest);
    p.yaw = q.yaw + normal * load + turn;
    p.x = q.x + Math.cos(q.yaw) * x;
    p.z = q.z + Math.sin(q.yaw) * x;
    p.d = d;
    p.offset = x;
    p.skiAngle *= load;
    p.bank *= load;
    p.edge *= load;
    p.height *= load;
    p.crouch *= 1 - rest;
    p.wedge *= 1 - rest;
    p.speed *= 1 - braking;
    p.pole *= 1 - park;
    p.brake = mix(p.brake, 0.542 * (1 - rest), park);
    p.flex = mix(p.flex, 0.13, rest);
    return p;
  }
}

// Usar los mismos huesos y prendas del jugador para el primer plano. La
// malla y sus buffers se reutilizan entre personas, igual que las instancias.
class MovingAthlete extends Athlete {
  constructor() {
    super();
    this.deformed = true;
    this.compact = true;
  }
  freeze() {
    return this;
  }
  dress(p, coat, camera) {
    this.filter = ((coat + 1) % 3) - 1;
    this.outfit.dress(coat, true);
    this.pose(p, true, camera);
  }
}
function distant(color, lean, detail) {
  const m = visitor(color, detail, false, false, clothes(color).pack);
  const v = m.v;
  for (let j = 0; j < v.length; j += 7) {
    const y = v[j + 1];
    const knee = clamp((y - 0.24) * 2.12, 0, 1);
    const hip = clamp((y - 0.61) * 1.95, 0, 1);
    const chest = clamp((y - 0.9) * 1.26, 0, 1);
    v[j] += lean * (0.097 * knee + 0.087 * hip - 0.04 * chest);
    v[j + 1] -= 0.13 * hip + 0.051 * chest;
    v[j + 2] += -0.114 * knee + 0.136 * hip - 0.177 * chest;
  }
  return m;
}
export class Skiers {
  constructor(packed) {
    const routes = JSON.parse(new TextDecoder().decode(bytes(packed)));
    this.routes = routes.map((t) => new Downhill(t));
    this.visible = [];
  }
  place(w) {
    this.visible.length = 0;
    w.state.crossing = null;
    w.stats.skiers = 0;
    const partner = w.state.company;
    if (!w.near || !(w.state.exploring || partner) || w.state.style !== 1) return;
    this.far = w.cpu ? 168 : w.quality === 0 ? 253 : 418;
    if (partner) this.visible.push(partner);
    else
      for (const trail of this.routes)
        if (trail.id === w.state.observer || trail.within(w, this.far)) this.visible.push(trail);
    if (this.visible.length) w.animate = true;
    this.move(w);
  }
  move(w) {
    w.stats.skiers = 0;
    let close = 0;
    let nearest = w.cpu ? 15 : 35,
      passing = null;
    for (const trail of this.visible)
      for (let i = 0; i < trail.count; i++) {
        const p = trail.sample(w.state.seconds, i);
        if (!p) continue;
        const { x, z, yaw } = p;
        const dem = w.dem;
        const base = dem.get(x, z),
          d = w.distance(x, base + 0.88, z, 2.4, this.far);
        if (d < 0 || d < 0.62) continue;
        if (d > 115 && w.hidden(x, base + 1.4, z)) continue;
        const sn = Math.sin(yaw),
          cs = Math.cos(yaw),
          r = 0.73;
        const front = dem.get(x + sn * r, z - cs * r),
          back = dem.get(x - sn * r, z + cs * r);
        const slope = clamp((front - back) / (2 * r), -1, 1);
        if (d < nearest && p.speed > 0.72) {
          nearest = d;
          passing = { trail, i, p };
        }
        const y = Math.max(base, (front + back) * 0.5) + p.height;
        const color = (i * 5 + trail.id) % jackets.length;
        const size = 0.89 + 0.016 * color;
        const limit = w.cpu ? 10 : w.quality === 0 ? 21 : 34;
        const focus = i === 0 && trail.id === w.state.observer;
        if ((d < limit || focus) && close < 3) {
          const g = w.batches.use('esquiando' + close++, () => new MovingAthlete(), 1, true, true);
          p.y = y;
          p.pitch = Math.atan(slope);
          p.airborne = p.height > 0.025;
          p.roll = Math.atan(
            (dem.get(x + cs * 0.5, z + sn * 0.5) - dem.get(x - cs * 0.5, z - sn * 0.5)) * Math.cos(p.pitch)
          );
          g.model.compact = !focus;
          if (w.renderer?.lighting) g.model.lighting = w.renderer.lighting;
          if (w.cpu && w.renderer?.api) g.model.exposure = w.renderer.api.visibility(x, z);
          g.model.dress(p, color, w.camera);
          g.add(0, 0, 0);
          if (g.mesh) {
            if (focus) {
              w.batches.hero = g.model;
              g.mesh.layers.disable(2);
            } else g.mesh.layers.enable(2);
          }
        } else {
          const angle = yaw + p.skiAngle,
            lean = p.bank > 0.15 ? 1 : p.bank < -0.15 ? -1 : 0;
          const detail = d < (w.cpu ? 43 : 91);
          w.batches
            .use(
              'viraje' + color + '-' + lean + detail,
              () => distant(color, lean, detail),
              4,
              detail,
              true
            )
            .add(x, y + 0.017, z, angle, size, size, size, slope * size, 1, d);
        }
        w.stats.skiers++;
      }
    w.state.crossing = null;
    if (passing && w.renderer && !w.state.wake && (w.quality > 0 || w.state.photo)) {
      const { gpu, u, lighting } = w.renderer;
      const wake = (this.neighbour ??= new Wake(w.dem, gpu, u));
      wake.nearby(passing.trail, passing.i, passing.p, w.state, w.camera, lighting);
      w.state.crossing = wake;
    }
  }
}
