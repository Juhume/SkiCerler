import { visitor, inReach } from './accesos.js';
import { guest } from './visitantes.js';
import { Model, carbon, iron, steel, ember, ice } from './mallas.js';
import { clamp, mix, smooth } from './dem.js';

const PI = Math.PI;
// Lado con espacio libre para regresar a la salida. Son recorridos de
// ambientación separados de los cuatro circuitos jugables.
const left = new Set([259643714, 259652027, 259652028]);
const width = 3.72;

function carpet(detail, access) {
  const m = new Model();
  m.box(0, -0.116, -0.5, 1.47, 0.571, 1.004, carbon);
  for (const side of [-1, 1]) {
    m.box(0.722 * side, 0.147, -0.5, 0.078, 0.152, 1, access ? 0x32a552 : 0xe6b22b);
    m.box(0.87 * side, -0.228, -0.5, 0.221, 0.803, 1.002, iron);
    if (detail && !access) {
      m.bar([0.842 * side, 0.031, 0], [0.842 * side, 0.72, 0], 0.033, steel, 6);
      m.box(0.842 * side, 0.72, -0.5, 0.049, 0.044, 1, 0xc5312a);
    }
  }
  if (detail) for (let i = 0; i < 16; i++) m.box(0, 0.179, -(i + 0.5) / 16, 1.35, 0.024, 0.021, iron);
  if (access) {
    for (const side of [-1, 1]) {
      m.bar([0, 0.206, -0.735], [side * 0.405, 0.206, -0.553], 0.048, ice, 6);
      m.box(side * 0.843, 0.395, -0.16, 0.148, 1.19, 0.069, ember);
      m.box(side * 0.843, 1.016, -0.16, 0.158, 0.057, 0.085, ice);
    }
  }
  return m;
}

// Un ciclo continuo de subida, salida, giros en cuña y retorno. Los extremos
// circulares comparten posición, tangente y velocidad con los tramos rectos.
export class School {
  constructor(line) {
    const { data, supports, speed } = line;
    const a = (this.a = supports[0]),
      b = supports.at(-1);
    const length = (this.length = Math.hypot(b.x - a.x, b.z - a.z));
    this.yaw = Math.atan2(b.x - a.x, a.z - b.z);
    this.c = Math.cos(this.yaw);
    this.s = Math.sin(this.yaw);
    this.sign = left.has(data.id) ? -1 : 1;
    this.sections = Math.ceil(length / 3.37);
    this.step = length / this.sections;
    this.ramp = 2.36;
    const run = length + 2 * this.ramp;
    this.up = run / speed;
    this.down = run / 3.46;
    this.turn = (2 * PI * width) / (3.46 + speed);
    this.period = this.up + 2 * this.turn + this.down;
    this.count = Math.round(this.period / 21.7);
    this.seed = data.id % 29;
    this.nodes = [];
    for (let i = -1; i <= this.sections + 1; i++) {
      const v = i < 0 ? -this.ramp : i > this.sections ? length + this.ramp : i * this.step;
      const { x, z } = this.world(0, v);
      this.nodes.push({ x, z, v, y: 0 });
    }
  }
  world(u, v) {
    return { x: this.a.x + u * this.c + v * this.s, z: this.a.z + u * this.s - v * this.c };
  }
  prepare(dem, revision) {
    if (this.revision === revision && this.dem === dem) return;
    this.dem = dem;
    this.revision = revision;
    const nodes = this.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const p = nodes[i];
      const y = dem.get(p.x, p.z);
      p.y =
        i === 0 || i === nodes.length - 1
          ? y - 0.21
          : Math.max(
              y,
              dem.get(p.x + 0.73 * this.c, p.z + 0.73 * this.s),
              dem.get(p.x - 0.73 * this.c, p.z - 0.73 * this.s)
            );
    }
    for (let i = 1; i < nodes.length - 1; i++) {
      const p = nodes[i],
        q = nodes[i + 1];
      if (i === nodes.length - 2) continue;
      // El perfil se ajusta al MDT en los dos bordes de la banda.
      let lift = 0;
      for (const side of [-0.69, 0, 0.69])
        for (const k of [0.25, 0.5, 0.75]) {
          const { x, z } = this.world(side, mix(p.v, q.v, k));
          lift = Math.max(lift, dem.get(x, z) - mix(p.y, q.y, k) - 0.119);
        }
      p.y += lift;
      q.y += lift;
    }
  }
  floor(v) {
    const i = clamp(Math.floor(v / this.step) + 1, 0, this.nodes.length - 2);
    const a = this.nodes[i],
      b = this.nodes[i + 1];
    const grade = (b.y - a.y) / (b.v - a.v);
    return { y: a.y + (v - a.v) * grade + 0.202, grade };
  }
  position(seconds, id) {
    const { up, down, turn, period, sign, length, ramp, yaw, dem } = this;
    const clock = seconds + (period * id) / this.count + this.seed;
    const t = clock - Math.floor(clock / period) * period;
    if (t < up) {
      const v = mix(-ramp, length + ramp, t / up);
      return { ...this.world(0, v), ...this.floor(v), yaw, slalom: 0 };
    }
    let u, v, angle;
    const top = t < up + turn;
    if (top || t >= up + turn + down) {
      const k = top ? (t - up) / turn : (period - t) / turn;
      const phi = PI * ((k * (0.8 + 1.33 * k)) / 2.13);
      const a = top ? phi : 2 * PI - phi;
      u = sign * width * (1 - Math.cos(a));
      v = (top ? length + ramp : -ramp) + width * Math.sin(a);
      angle = yaw + sign * a;
    } else {
      const k = (t - up - turn) / down;
      const cycles = Math.round(length / 24) * 2 * PI;
      const theta = cycles * k + id * 1.41;
      const scale = Math.sin(PI * k) ** 2;
      const du =
        sign * 1.87 * (scale * cycles * Math.cos(theta) + PI * Math.sin(2 * PI * k) * Math.sin(theta));
      u = sign * (width * 2 + 1.87 * scale * Math.sin(theta));
      v = mix(length + ramp, -ramp, k);
      angle = yaw + sign * PI - Math.atan2(du, length + 2 * ramp);
    }
    const { x, z } = this.world(u, v);
    const dx = Math.sin(angle) * 0.66,
      dz = -Math.cos(angle) * 0.66;
    const front = dem.get(x + dx, z + dz),
      back = dem.get(x - dx, z - dz);
    const slalom = smooth(Math.min(t - up, period - t) / turn);
    return {
      x,
      z,
      y: Math.max(dem.get(x, z), 0.5 * (front + back)) + 0.012,
      grade: (front - back) / 1.32,
      yaw: angle,
      slalom,
    };
  }
  place(w, fine, mid) {
    this.visible = false;
    const { batches: g } = w;
    const center = this.world(0, this.length * 0.5);
    const dist = w.distance(
      center.x,
      w.dem.base(center.x, center.z),
      center.z,
      this.length * 0.5 + 14,
      mid * 2 + this.length * 0.51
    );
    if (dist < 0) return;
    this.prepare(w.dem, w.revision);
    const nodes = this.nodes;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        d = w.distance(a.x, a.y, a.z, 5, mid * 2);
      if (d < 0) continue;
      const detail = d < fine,
        access = i === 1 || i === nodes.length - 1;
      g.use('banda' + detail + access, () => carpet(detail, access), 48).add(
        a.x,
        a.y,
        a.z,
        this.yaw,
        1,
        1,
        b.v - a.v,
        b.y - a.y,
        1,
        d
      );
      w.stats.belts++;
    }
    this.visible = w.near && dist <= mid + this.length * 0.5;
  }
  passengers(w, mid) {
    if (!this.visible) return;
    const g = w.batches;
    w.animate = true;
    for (let i = 0; i < this.count; i++) {
      const { x, y, z, yaw, grade, slalom } = this.position(w.state.seconds, i);
      const d = w.distance(x, y + 0.9, z, 1.9, mid);
      if (d < 0) continue;
      const id = (this.seed + i * 3) % 8,
        detail = d < (w.cpu ? 25 : 58);
      const wedge = slalom > 0.48;
      const size = id % 3 === 0 ? 0.73 : id % 3 === 1 ? 0.865 : 1;
      const close = inReach(w, x, z);
      const key = 'aprendiz' + id + (close ? 'cerca' : detail) + wedge;
      const make = () => (close ? guest(wedge ? 'pista' : 'cola', id) : visitor(id, detail, false, wedge));
      g.use(key, make, 3, true, true).add(
        x,
        y,
        z,
        yaw,
        size,
        size * (1 - slalom * 0.057),
        size,
        grade * size,
        1,
        d
      );
      w.stats.students++;
    }
  }
}
