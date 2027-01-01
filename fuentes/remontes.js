// Líneas aéreas en metros. Las dos ramas, los giros de retorno, la polea y
// los vehículos usan la misma distancia medida sobre el cable, con flecha.
import { rollerGuide, assembleRollers, drawRollers, spinRollers } from './balancines.js';
import { Model, carbon, iron, steel, ember, stripe, ice, glaze, wood, SURFACE } from './mallas.js';
import { smooth, wrap, mix } from './dem.js';
import { boarding, clearOfBuildings, flatY } from './accesos.js';
import { occupied, occupancy, paletteFor, landing, platformEvents, transfer } from './embarque.js';
import { Suspension, anchor } from './suspension.js';
import { School } from './escuela.js';
import { TOW, axle, drawHangers, drawSupport, headway, hold, ride, turn } from './telesquis.js';
import { chairGuest, chairLegs, SeatedRider } from './visitantes.js';
import { CLOSED, footrest, restraintEvents } from './reposapies.js';
import { jackets, clothes } from './vestuario.js';

const graphite = 0x202c38,
  brass = 0xe6b22b,
  blue = 0x235a8f,
  red = 0xb82e2d;
const pi = Math.PI;
const mod = (n, d) => n - Math.floor(n / d) * d;
const tones = {
  Basibé: 0x195795,
  Castanesa: 0x1c3864,
  Sarrau: 0x195795,
  'El Molino': 0x1c3864,
  'Rincón del Cielo': 0x1f5664,
  Batisielles: 0x1f5664,
  Cogulla: 0x234a44,
  Robellons: 0x234a44,
  Gallinero: 0xe9eef2,
};
// Coordenadas locales coherentes con los soportes del taller de Blender.
// El primer rótulo mira al andén y los restantes se leen desde ambos laterales.
const domes = {
  'El Molino': 'molino',
  'Rincón del Cielo': 'rincon',
  Castanesa: 'castanesa',
  Basibé: 'basibe',
  Gallinero: 'gallinero',
  Batisielles: 'batisielles',
  Sarrau: 'sarrau',
  Cogulla: 'cogulla',
  Robellons: 'cogulla',
};
function nameplates(w, l, a, yaw, key) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const title = 'lift' + l.data.id;
  const place = (u, v, h, width, dir = 0) => {
    u *= l.scale;
    if (!dir) width *= l.scale;
    w.cards?.add(
      title,
      a.x + c * u - s * v,
      a.y + h,
      a.z + s * u + c * v,
      yaw - (dir * pi) / 2,
      width,
      width * 0.144
    );
  };
  if (key === 'molino') {
    w.cards?.molino(a.x, a.y, a.z, yaw, l.scale);
    return;
  }
  if (key === 'retorno') {
    place(0, -3.656, 1.399, 2.38);
    return;
  }
  if (key === 'sarrau' || key === 'cogulla') {
    const modern = key === 'sarrau';
    if (modern) place(0, 2.902, 1.441, 3.027);
    else place(0, 1.738, 1.177, 2.888);
    for (const dir of [-1, 1])
      place(dir * 3.266, modern ? -2.064 : -2.034, modern ? 1.37 : 1.394, 3.674, dir);
    return;
  }
  const r = l.patternRadius;
  if (key === 'castanesa' || key === 'rincon') {
    place(0, 4.383, 1.744, 3.47);
    for (const dir of [-1, 1]) place(dir * (r + 1.278), -3.612, 0.142, 4.68, dir);
  } else if (key === 'gallinero') {
    place(0, 4.178, 0.538, 2.667);
    for (const dir of [-1, 1]) place(dir * (r + 1.275), -3.63, 0.426, 4.529, dir);
  } else {
    place(0, 4.058, 0.637, 2.63);
    for (const dir of [-1, 1]) place(dir * (r + 1.38), -3.33, 0.623, 4.649, dir);
  }
}
function strand() {
  const m = new Model();
  m.cable = true;
  m.face([-1, 0, 0], [1, 0, 0], [1, 0, -1], [-1, 0, -1], 0x263139);
  return m;
}
function steelCable() {
  const m = new Model();
  m.bar([0, 0, 0], [0, 0, -1], 0.5, 0x263139, 10, 0.5, false);
  return m;
}
// Familias de vehículos según el tipo de instalación. El asiento de
// Gallinero tiene el arco de suspensión a más altura.
export function cabinType(l) {
  if (l.data.name === 'Castanesa') return 'nueva';
  if (l.data.name === 'Gallinero') return 'poma';
  return l.freeGrip ? 'clasica' : 'fija';
}
export function armAngle(b, t, occupied) {
  // Centro del vehículo en el carril de la terminal. La barra se abre
  // antes de la descarga y se cierra una vez se ha dejado el andén.
  const metres = mix(b.fromStation, b.toStation, t);
  const closed = occupied && b.up && !b.turn ? smooth((metres - 3.1) / (CLOSED - 3.1)) : 0;
  return 2.606 * (1 - closed);
}
// Instante de la barra y lado del tubo para los pies de la silla seguida.
const feet = {};
const align = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]);
const beam = (color) => {
  const m = new Model();
  m.box(0, 0, -0.5, 1, 1, 1, color);
  return m;
};

// Esferas que contienen las pruebas de visibilidad originales del cable.
// Recorrer los sectores en orden conserva la secuencia de pinzas y sillas.
function cableSections(spans) {
  const sections = [];
  for (let i = 0; i < spans.length; i += 16) {
    const group = spans.slice(i, i + 16);
    const { cx: x, cy: y, cz: z } = group[group.length >> 1];
    let radius = 0;
    for (const b of group) radius = Math.max(radius, Math.hypot(b.cx - x, b.cy - y, b.cz - z) + b.radius);
    sections.push({ x, y, z, radius: radius + 0.01, spans: group });
  }
  return sections;
}

// Geometría de referencia de cada línea. Se mantiene la señalización de los
// puntos medidos y la de los apoyos interpolados en el modelo de datos.
export class HaulRope {
  constructor(data) {
    this.data = data;
    const { nodes, seats } = data;
    this.belt = data.kind === 'magic_carpet';
    this.tow = !seats && !this.belt;
    this.patternRadius = seats === 6 ? 2.76 : seats ? 2.44 : 1.08;
    this.r = this.tow ? TOW.wheel.r : (data.radius ?? this.patternRadius);
    this.scale = this.r / this.patternRadius;
    this.supports = nodes.map(([x, z, y, mapped], i) => {
      const end = i === nodes.length - 1,
        terminal = end || !i;
      const yaw = align(nodes[Math.max(0, i - 1)], nodes[Math.min(i + 1, nodes.length - 1)]);
      return { x, z, y, index: i, mapped, yaw, terminal, end };
    });
    this.speed = this.belt ? 0.8 : data.speed;
    this.freeGrip = data.drive === 'detachable';
    if (this.belt) {
      this.school = new School(this);
      return;
    }
    this.spans = [];
    this.length = 0;
    let previous;
    const add = (x, y, z, up, turn = false) => {
      const p = { x, y, z };
      if (previous) {
        const dx = x - previous.x,
          dy = y - previous.y,
          dz = z - previous.z;
        const run = Math.hypot(dx, dz),
          len = Math.hypot(run, dy);
        if (len < 0.0001) return;
        const start = this.length;
        this.length += len;
        this.spans.push({
          p: previous,
          cx: previous.x + dx * 0.5,
          cy: previous.y + dy * 0.5,
          cz: previous.z + dz * 0.5,
          radius: 4.5 + len * 0.5,
          x,
          y,
          z,
          dx,
          dy,
          dz,
          run,
          len,
          start,
          to: this.length,
          yaw: Math.atan2(dx, -dz),
          up,
          turn,
        });
      }
      previous = p;
    };
    const branch = (a, side) =>
      this.tow
        ? hold(a, side)
        : {
            x: a.x + side * Math.cos(a.yaw) * this.r,
            z: a.z + side * Math.sin(a.yaw) * this.r,
            y: a.y,
          };
    const first = branch(this.supports[0], 1);
    add(first.x, first.y, first.z, true);
    for (const s of [1, -1]) {
      const list = s === 1 ? this.supports : this.supports.slice().reverse();
      for (let i = 1; i < list.length; i++) {
        const a = branch(list[i - 1], s),
          b = branch(list[i], s);
        const dx = b.x - a.x,
          dz = b.z - a.z,
          dy = b.y - a.y,
          len = Math.hypot(dx, dz);
        const n = Math.max(1, Math.ceil(len / 13));
        // La polea y los apoyos de salida están en el plano del andén.
        // La flecha se mide desde el extremo del carril de cada terminal.
        const lead = Math.min(data.lead || 0, 0.67 * len);
        const start = i === 1 ? lead : 0,
          finish = i === list.length - 1 ? lead : 0;
        const span = len - start - finish;
        const k = s === 1 ? i - 1 : list.length - 1 - i;
        const slack = (k, span) => 4 * (data.sag?.[k] ?? span * span * (seats ? 0.000145 : 0.00019));
        const sag = slack(k, span);
        const divisions = Array.from({ length: n }, (_, j) => (j + 1) / n);
        if (seats && (i === 1 || i === list.length - 1)) {
          for (let d = 1.5; d <= 18 && d < len; d += 1.5) {
            if (i === 1) divisions.push(d / len);
            if (i === list.length - 1) divisions.push(1 - d / len);
          }
          if (start) divisions.push(start / len);
          if (finish) divisions.push(1 - finish / len);
          divisions.sort((a, b) => a - b);
        }
        for (const t of divisions) {
          if (i < list.length - 1 && t === 1) {
            if (seats) rollerGuide(this, list[i], s, b, add);
            else {
              const c = branch(list[i + 1], s),
                far = Math.hypot(c.x - b.x, c.z - b.z);
              ride(
                b,
                { x: dx / len, z: dz / len, slope: (dy + sag) / len },
                { x: (c.x - b.x) / far, z: (c.z - b.z) / far, slope: (c.y - b.y - slack(k + s, far)) / far },
                (x, y, z) => add(x, y, z, s === 1)
              );
            }
            continue;
          }
          // Reservar el espacio de las dos poleas exteriores, también
          // donde se densifica la curva a la salida del embarque.
          if (seats && ((i > 1 && t * len < 2.1) || (i < list.length - 1 && (1 - t) * len < 2.1))) continue;
          const u = Math.max(0, Math.min(1, (len * t - start) / span));
          add(a.x + dx * t, a.y + dy * u - sag * u * (1 - u), a.z + dz * t, s === 1);
        }
      }
      const end = list.at(-1);
      const cx = Math.cos(end.yaw),
        cz = Math.sin(end.yaw);
      const hub = this.tow ? axle(end) : end;
      const n = 16;
      for (let i = 1; i <= n; i++) {
        const u = (this.tow ? -s : s) * this.r * Math.cos((i * pi) / n),
          v = s * this.r * Math.sin((i * pi) / n);
        add(hub.x + cx * u + cz * v, hub.y, hub.z + cz * u - cx * v, s === 1, true);
      }
    }
    // Integrar el tiempo de paso conserva tanto la separación en línea como
    // la cadencia más lenta del carril de una estación desembragable.
    this.travel = 0;
    const spans = this.spans;
    this.sections = cableSections(spans);
    const station = (x, z) => {
      for (const p of [this.supports[0], this.supports.at(-1)]) {
        const gap = (x - p.x) ** 2 + (z - p.z) ** 2 - this.r ** 2;
        if (gap < 21 * 21) return { p, d: Math.sqrt(Math.max(0, gap)) };
      }
      return { d: Infinity };
    };
    const release = (data.lead || 11.43) + 2.19;
    const rail = (a, y) =>
      this.freeGrip && a.d < release ? mix(a.p.y - 0.947, y, smooth((a.d - release + 8) / 8)) : y;
    for (let i = 0; i < spans.length; i++) {
      const b = spans[i],
        prev = spans[(i + spans.length - 1) % spans.length],
        next = spans[(i + 1) % spans.length];
      const a = station(b.p.x, b.p.z),
        c = station(b.x, b.z);
      const distance = (a.d + c.d) * 0.5;
      const ratio = this.freeGrip ? mix(0.232, 1, smooth((distance - 3.2) / 11.5)) : 1;
      b.distance = distance;
      b.fromStation = Math.min(23, a.d);
      b.toStation = Math.min(23, c.d);
      b.y0 = rail(a, b.p.y);
      b.y1 = rail(c, b.y);
      b.guide = b.y0 !== b.p.y || b.y1 !== b.y;
      b.heading = b.yaw + 0.5 * wrap(prev.yaw - b.yaw);
      b.turnBy = 0.5 * wrap(next.yaw - b.yaw) + b.yaw - b.heading;
      b.progress = this.travel;
      b.interval = b.len / ratio;
      this.travel += b.interval;
      b.until = this.travel;
    }
    for (const [i, b] of spans.entries()) {
      const prev = spans[(i + spans.length - 1) % spans.length],
        next = spans[(i + 1) % spans.length];
      const slope = (p) => Math.atan2(p.y1 - p.y0, p.run);
      b.incline = (slope(prev) + slope(b)) * 0.5;
      b.inclineEnd = (slope(b) + slope(next)) * 0.5;
    }
    const period = seats ? (3600 * seats) / data.capacity : headway(data);
    this.amount = Math.max(1, Math.round(this.travel / (period * this.speed)));
    this.spacing = this.travel / this.amount;
    if (seats) {
      for (const p of this.supports)
        if (p.rollers) p.trains = p.rollers.map((k) => assembleRollers(spans, k));
      this.suspension = new Suspension(this);
      // Reposapiés individual entre las piernas, en vez de la T de dos plazas.
      this.single = cabinType(this) === 'nueva';
      platformEvents(this);
      restraintEvents(this);
    }
  }
  // Fase absoluta, también durante la cuenta atrás del cronómetro.
  phase(seconds) {
    return mod(seconds * this.speed + (this.data.id % 31), this.travel);
  }
  span(k) {
    let lo = 0,
      hi = this.spans.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.spans[mid].until <= k) lo = mid + 1;
      else hi = mid;
    }
    return this.spans[lo];
  }
  position(distance) {
    const k = mod(distance, this.travel);
    const b = this.span(k);
    return this.point(b, (k - b.progress) / b.interval);
  }
  // Ángulo de la barra de una silla ocupada en esa fase.
  restraint(distance) {
    const k = mod(distance, this.travel);
    const b = this.span(k);
    return armAngle(b, (k - b.progress) / b.interval, true);
  }
  point(b, t, p = {}) {
    p.x = b.p.x + b.dx * t;
    p.y = mix(b.y0, b.y1, t);
    p.z = b.p.z + b.dz * t;
    p.yaw = b.heading + b.turnBy * t;
    p.pitch = this.suspension?.at(b.progress + t * b.interval) ?? 0;
    p.up = b.up;
    p.turn = b.turn;
    return p;
  }
}

function shaft(steps, painted = false, close = false) {
  const m = new Model();
  const length = steps ? 2.018 + 0.3 * steps : 1;
  m.bar(
    [0, 0, 0],
    [0, length, 0],
    0.47,
    painted ? 0x284440 : steel,
    close ? 34 : steps ? 18 : 8,
    0.32,
    !close
  );
  if (steps) {
    const pieces = Math.max(2, Math.ceil(length / 7.6));
    for (let i = 1; i < pieces; i++) {
      const k = i / pieces;
      const r = 0.481 - 0.15 * k;
      m.bar([0, k * length - 0.04, 0], [0, k * length + 0.04, 0], r + 0.062, iron, 14);
    }
    for (const s of [-1, 1])
      m.bar([s * 0.213, 2.13, 0.607], [s * 0.213, length + 0.111, 0.607], 0.026, steel, 5);
    for (let i = 0; i < steps; i++) {
      const y = 2.258 + 0.3 * i;
      m.bar([-0.235, y, 0.607], [0.235, y, 0.607], 0.019, iron, 4, 0.019, false);
    }
  }
  return m;
}

// El tramo de escalera no se estira con toda la pilona. Se repite a
// intervalos de 1,20 m entre la protección inferior y el descansillo.
function fitShaft(w, x, floor, z, yaw, height, thick, d) {
  const { models, batches } = w;
  const length = height + 0.31;
  const top = floor + height + 0.112;
  const up = Math.max(0.82, top - floor - 1.82);
  const sets = Math.max(1, Math.round(up / 1.2));
  const rise = up / sets;
  const ladder = batches.use('tramo-escalera', () => models.get('tramo-escalera'), 40);
  for (let k = 1; k <= sets; k++) ladder.add(x, top - k * rise, z, yaw, 1, rise / 1.2, 1, 0, 1, d);
  const flange = batches.use('brida', () => models.get('brida'), 12);
  const pieces = Math.max(2, Math.ceil(length / 7.6));
  for (let k = 1; k < pieces; k++) {
    const t = k / pieces;
    const scale = (thick * (0.47 - 0.15 * t)) / 0.4;
    flange.add(x, floor - 0.31 + length * t, z, yaw, scale, 1, scale, 0, 1, d);
  }
}
function pads(detail) {
  const m = new Model();
  m.bar([0, -1.5, 0], [0, 0.16, 0], 0.77, 0x899097, 8);
  m.bar([0, -0.43, 0], [0, 1.96, 0], 0.692, ember, detail ? 18 : 7, 0.652);
  if (detail) {
    for (const y of [0.24, 0.97, 1.67]) {
      const r = 0.704 - y * 0.016;
      m.bar([0, y, 0], [0, y + 0.045, 0], r, 0xb32e19, 18);
    }
    m.bar([0, 1.83, 0], [0, 1.94, 0], 0.674, stripe, 18);
    m.bar([0, 1.96, 0], [0, 1.99, 0], 0.638, ice, 16, 0.47);
    m.box(0.008, 1.15, 0.68, 0.36, 0.33, 0.017, ice);
    m.box(0.008, 1.15, 0.694, 0.29, 0.26, 0.012, brass);
    m.box(0.008, 1.173, 0.71, 0.036, 0.105, 0.009, carbon);
    m.box(0.008, 1.086, 0.71, 0.036, 0.026, 0.009, carbon);
  }
  return m;
}
function yoke(r, detail) {
  const m = new Model();
  const h = 0.78;
  m.box(0, h, 0, 2 * r + 0.26, 0.33, 0.45, steel, 1, 0.85);
  m.box(0, h + 0.25, 0, 0.68, 0.18, 0.62, iron);
  for (const side of [-1, 1]) {
    const x = r * side;
    m.box(x - 0.28 * side, 0.15, 0, 0.18, 2 * h - 0.1, 0.36, iron);
    m.box(x - 0.13 * side, -0.21, 0, 0.17, 0.22, 3.05, steel);
    if (!detail) continue;
    m.bar([0, -1.24, 0], [x - 0.4 * side, h, 0], 0.081, steel);
    // Balancines, pasarelas de mantenimiento y guardacables.
    m.box(x - 0.59 * side, h + 0.24, 0, 0.69, 0.095, 3.9, steel, 1, 0.56);
    for (const z of [-1.77, 0, 1.77])
      m.bar([x - 0.85 * side, h + 0.22, z], [x - 0.85 * side, h + 1.09, z], 0.024, iron);
    m.bar([x - 0.85 * side, h + 1.09, -1.82], [x - 0.85 * side, h + 1.09, 1.82], 0.029, iron);
    for (const z of [-1.42, -0.98, -0.53, 0.53, 0.98, 1.42]) {
      m.bar([x - 0.076, -0.206, z], [x + 0.076, -0.206, z], 0.197, carbon, 10);
      m.bar([x - 0.116, -0.206, z], [x + 0.116, -0.206, z], 0.134, steel, 8);
      m.bar([x - 0.132, -0.206, z], [x + 0.132, -0.206, z], 0.057, iron, 6);
    }
  }
  return m;
}

function passenger(m, x, i, detail) {
  const { coat, pants: trousers, helmet, shoulder, ski } = clothes(i);
  m.bar([x, -2.62, 0.03], [x, -2.04, -0.048], 0.172, coat, 7, 0.213);
  m.bar([x, -2.13, -0.057], [x, -1.92, -0.095], 0.123, carbon, 6);
  m.bar([x, -1.98, -0.104], [x, -1.772, -0.103], 0.139, helmet, 8, 0.117);
  if (detail) m.box(x, -1.926, -0.224, 0.216, 0.072, 0.062, 0x4490ac);
  for (const s of [-1, 1]) {
    const u = x + s * 0.113;
    m.bar([u, -2.54, 0.02], [u, -2.54, -0.453], 0.103, trousers, 6);
    m.bar([u, -2.54, -0.453], [u, -3.02, -0.59], 0.093, trousers, 5, 0.075);
    m.box(u, -3.026, -0.62, 0.14, 0.202, 0.298, iron);
    m.box(u, -3.14, -0.59, 0.094, 0.035, 1.68, ski);
    if (detail) {
      m.bar([u, -3.129, -1.41], [u, -3.076, -1.537], 0.041, carbon, 4);
      m.bar([x + s * 0.2, -2.15, 0], [x + s * 0.216, -2.425, -0.128], 0.075, shoulder);
      m.bar([x + s * 0.216, -2.425, -0.128], [x + s * 0.14, -2.274, -0.41], 0.075, coat, 6, 0.06);
      m.box(x + s * 0.141, -2.271, -0.408, 0.111, 0.115, 0.16, carbon);
    }
  }
}
export function vehicle(n, level, load = 0, platter = false, palette = 0) {
  const m = new Model(),
    detail = level === 0;
  const w = 0.535 * n + 0.23;
  if (level === 2) {
    m.bar([0, 0, 0], [0.427, -0.094, 0], 0.075, iron, 4);
    m.bar([0.427, -0.094, 0], [0.21, -1.233, 0.18], 0.064, steel, 4);
    m.bar([-w * 0.43, -1.233, 0.18], [w * 0.43, -1.233, 0.18], 0.057, steel, 4);
    for (const q of [-1, 1])
      m.bar([q * w * 0.43, -1.233, 0.18], [q * w * 0.493, -2.631, 0.186], 0.052, steel, 4);
    m.box(0, -2.398, 0.2, w, 0.518, 0.138, iron);
    m.box(0, -2.652, -0.04, w, 0.14, 0.587, graphite);
    return m;
  }
  // La suspensión cuelga en la vertical local, aunque el cable tenga pendiente.
  m.box(0, -0.061, 0, 0.235, 0.18, 0.522, iron);
  m.bar([0, -0.112, 0], [0, -0.58, 0.294], 0.066, steel);
  m.bar([0, -0.58, 0.294], [0, -1.329, 0.318], 0.062, steel);
  m.bar([-0.51 * w, -1.36, 0.32], [0.51 * w, -1.36, 0.32], 0.057, steel);
  m.box(0, -2.709, -0.017, w, 0.12, 0.559, steel);
  m.box(0, -2.327, 0.262, w, 0.516, 0.107, iron);
  for (const s of [-1, 1]) {
    const u = s * w * 0.487;
    m.bar([u, -1.357, 0.32], [u, -2.62, 0.23], 0.042, steel, 5);
    m.bar([u, -2.635, 0.23], [u, -2.676, -0.291], 0.042, steel, 5);
    if (detail || load) {
      m.bar([u, -2.202, 0.23], [u, -2.293, -0.487], 0.034, steel);
      m.bar([u, -2.264, 0.227], [u, -2.55, 0.18], 0.047, iron);
    }
  }
  if (detail || load) {
    m.bar([-0.493 * w, -2.29, -0.492], [0.493 * w, -2.29, -0.492], 0.037, steel);
    for (let j = 1; j < n; j += 2) {
      const x = (j / n - 0.5) * w;
      m.bar([x, -2.29, -0.483], [x, -3.197, -0.524], 0.027, steel);
      m.bar([x - 0.47, -3.199, -0.536], [x + 0.47, -3.199, -0.536], 0.028, iron);
    }
  }
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) * 0.5) * 0.535;
    m.box(x, -2.616, -0.041, 0.51, 0.108, 0.54, carbon);
    m.box(x, -2.355, 0.191, 0.51, 0.421, 0.12, graphite);
    if (detail) {
      m.box(x, -2.181, 0.119, 0.44, 0.037, 0.036, blue);
      m.box(x, -2.612, -0.325, 0.485, 0.057, 0.024, iron);
    }
    if (occupied(load, i, n)) passenger(m, x, i + load + palette, detail);
  }
  return m;
}

// Envolvente redondeada de la maquinaria. Las tapas y los testeros son
// independientes para poder variar la banda de color de cada remonte.
function casing(m, w, front, back, bottom, top, r, color, snow = 0) {
  const loop = [];
  for (let i = 0; i < 4; i++) {
    const s = i === 0 || i === 3 ? 1 : -1,
      z = i < 2 ? front - r : back + r;
    for (let j = 0; j <= 4; j++) {
      const a = ((i + j / 4) * pi) / 2;
      loop.push([s * (w * 0.5 - r) + Math.cos(a) * r, z + Math.sin(a) * r]);
    }
  }
  for (let i = 0; i < loop.length; i++) {
    const [x, z] = loop[i],
      [u, v] = loop[(i + 1) % loop.length];
    const finish = color === glaze ? SURFACE.glass : color === iron ? SURFACE.metal : SURFACE.enamel;
    m.face([x, bottom, z], [x, top, z], [u, top, v], [u, bottom, v], color, 0.985, 0, finish);
    m.face([0, top, (front + back) * 0.5], [x, top, z], [u, top, v], null, color, 1.14, snow);
    m.face([0, bottom, (front + back) * 0.5], [x, bottom, z], [u, bottom, v], null, color, 0.56);
  }
}
export function terminal(r, tint, level) {
  const m = new Model(),
    w = 2 * r + 2.32;
  if (level === 2) {
    m.box(0, 0.82, -2.3, w, 2.38, 12.6, tint, 1, 0.95);
    return m;
  }
  casing(m, w - 0.32, 3.8, -8.58, -0.38, 0.1, 2.24, iron);
  casing(m, w, 3.99, -8.82, 0.095, 0.79, 2.48, tint);
  casing(m, w - 0.15, 3.9, -8.72, 0.79, 1.91, 2.33, glaze);
  casing(m, w + 0.13, 4.05, -8.88, 1.91, 2.13, 2.47, ice);
  casing(m, w, 4, -8.82, 2.13, 2.245, 2.33, tint, 0.93);
  // Bandas de cristales oscuros y montantes de la sala de motores.
  if (!level) {
    for (const s of [-1, 1]) {
      for (let i = -6; i <= 1; i++) m.box((w * 0.5 - 0.065) * s, 1.35, i, 0.14, 1.14, 0.085, steel);
      m.box((w * 0.5 - 0.091) * s, 1.36, -2.49, 0.12, 0.04, 7.11, 0x74a8bc);
      m.box(s * r, -0.388, -3.03, 0.22, 0.11, 10.22, carbon);
      for (const z of [-7, -5, -3, -1, 1]) {
        m.bar([s * r - 0.12, -0.379, z], [s * r + 0.12, -0.379, z], 0.122, steel, 7);
      }
      for (const z of [-8.52, 3.64]) {
        m.box(s * (r - 0.79), -0.456, z, 0.42, 0.13, 0.21, brass);
      }
    }
    m.box(0, -0.394, -1.26, 1.56, 0.31, 5.25, steel);
    m.box(0, 0.79, 3.995, 3.37, 0.096, 0.043, ice);
    for (const x of [-1, 0, 1]) m.box(x, 1.35, 3.844, 0.069, 1.12, 0.13, steel);
  }
  return m;
}
function wheel(r) {
  const m = new Model();
  for (let i = 0; i < 24; i++) {
    const a = (i / 12) * pi,
      b = a + pi / 12;
    const f = (t) => [r * Math.cos(t), 0, r * Math.sin(t)];
    m.bar(f(a), f(b), 0.099, iron, 5);
    if (i % 3 === 0) m.bar([0, 0, 0], f(a), 0.068, steel, 5);
  }
  m.bar([0, -0.136, 0], [0, 0.18, 0], 0.406, ember, 10);
  return m;
}

// En los retornos de pinza fija la polea y sus radios quedan visibles.
export function fixedTerminal(r, tint, level) {
  const m = new Model(),
    w = 2 * r + 1.24;
  m.box(0, 0.419, 0, w, 0.349, 0.643, steel, 1, 0.62);
  m.box(0, 0.533, -1.56, 1.43, 0.57, 6.32, iron, 1, 0.48);
  m.box(0, 1.228, -0.86, 3.407, 1.111, 3.25, tint);
  m.box(0, 1.834, -0.86, 3.546, 0.184, 3.421, ice, 1, 0.89);
  m.box(0, 1.255, 1.036, 3.047, 0.564, 0.128, navyTint);
  if (level === 2) return m;
  for (const sign of [-1, 1]) {
    const u = (r + 0.47) * sign;
    m.bar([0, -1.144, 0], [u, 0.39, 0], 0.081, steel);
    m.box(u, 0.537, -1.574, 0.263, 0.421, 4.122, steel, 1, 0.73);
    m.box(r * sign, 0.14, -2.671, 0.61, 0.173, 2.14, iron);
    m.box(u, 1.195, -1.83, 0.106, 0.717, 3.912, tint);
    m.box(u, 1.606, -1.83, 0.172, 0.095, 4.066, ice);
    if (level) continue;
    for (let i = 0; i < 5; i++) {
      const z = -3.51 + 0.422 * i;
      m.bar([sign * r - 0.127, 0.196, z], [sign * r + 0.127, 0.196, z], 0.175, carbon, 8);
      m.bar([sign * r - 0.155, 0.196, z], [sign * r + 0.155, 0.196, z], 0.095, iron, 7);
    }
    m.box(u, 0.762, -2.418, 0.52, 0.163, 4.217, iron, 1, 0.87);
    for (const z of [-4.3, -2.4, -0.54]) m.bar([u, 0.767, z], [u, 1.765, z], 0.027, steel);
    m.bar([u, 1.756, -4.42], [u, 1.756, -0.35], 0.031, steel);
    for (const y of [1.01, 1.14, 1.27, 1.4]) m.box(sign * 1.72, y, -0.747, 0.051, 0.056, 1.754, carbon);
  }
  return m;
}
const navyTint = 0x203d52;
function shelter() {
  const m = new Model();
  m.box(0, 0.585, 0, 2.34, 1.77, 2.84, wood);
  m.box(0, 1.864, 0, 2.32, 1.14, 2.82, glaze);
  for (const x of [-1.12, 0, 1.12]) {
    for (const z of [-1.41, 1.41]) m.box(x, 1.868, z, 0.079, 1.17, 0.071, ice);
  }
  for (const s of [-1, 1]) {
    m.box(1.151 * s, 1.864, 0, 0.072, 1.16, 0.093, ice);
    m.box(0, 0.667, s * 1.418, 1.93, 0.079, 0.043, 0x623c2b);
    m.box(0, 0.87, s * 1.418, 1.93, 0.079, 0.043, 0x623c2b);
    m.box(0, 1.072, s * 1.418, 1.93, 0.079, 0.043, 0x623c2b);
  }
  m.box(0, 2.49, 0, 2.94, 0.253, 3.43, graphite, 1, 0.96);
  m.box(0, 2.64, 0, 2.76, 0.105, 3.21, ice);
  return m;
}

function entrySign() {
  const m = new Model();
  m.bar([0, -0.45, 0], [0, 2.547, 0], 0.078, steel, 8);
  m.bar([0, -0.17, 0], [0, 1.392, 0], 0.183, ember, 9);
  for (const y of [0.27, 1.21]) m.bar([0, y, 0], [0, y + 0.034, 0], 0.187, 0x842a17, 9);
  m.box(0, 2.327, 0.049, 2.698, 0.606, 0.127, graphite);
  m.box(0, 2.651, 0.047, 2.73, 0.062, 0.177, ice, 1, 1);
  for (const s of [-1, 1]) m.bar([0, 1.9, 0], [0.566 * s, 2.318, -0.022], 0.034, steel);
  return m;
}

export class SkiLifts {
  constructor(data, houses = []) {
    this.lines = data.map((l) => new HaulRope(l));
    this.wheels = [];
    this.rollers = [];
    this.towing = [];
    this.visible = [];
    this.carrierPose = {};
    for (const l of this.lines) {
      l.visible = [];
      if (!l.data.seats) {
        const a = l.supports[0],
          side = l.belt ? -l.school.sign : -1;
        const offset = side * (l.belt ? 2.59 : 3.26),
          along = l.belt ? 1.86 : 1.55;
        const c = Math.cos(a.yaw),
          s = Math.sin(a.yaw);
        l.entry = {
          x: a.x + offset * c + along * s,
          z: a.z + offset * s - along * c,
          yaw: a.yaw + side * 0.26,
        };
        continue;
      }
      for (const a of [l.supports[0], l.supports.at(-1)]) {
        const yaw = a.yaw + (a.end ? pi : 0),
          c = Math.cos(yaw),
          s = Math.sin(yaw);
        a.apron = l.data.id === 19138537 && !a.end;
        const offset = a.apron ? -2.13 : (l.r + 3.3) * (a.end ? 1 : -1);
        const along = a.apron ? -6.65 : 2.7;
        const x = a.x + c * offset + s * along,
          z = a.z + s * offset - c * along;
        if (clearOfBuildings(houses, x, z, 2.21)) a.booth = { x, z };
      }
    }
  }
  place(w) {
    const { cpu, near, quality } = w;
    this.fine = cpu ? (near ? (quality === 0 ? 25 : 47) : 66) : quality === 0 ? 94 : 157;
    this.mid = cpu ? (quality === 0 ? 72 : 124) : 315;
    this.range = near ? (cpu ? 440 : quality === 2 ? 2390 : 1740) : 2570;
    this.wheels.length = this.rollers.length = this.towing.length = this.visible.length = 0;
    Object.assign(w.stats, {
      pylons: 0,
      sheaves: 0,
      stations3d: 0,
      cables: 0,
      terminals: 0,
      belts: 0,
      platforms: 0,
      visitors: 0,
      waiting: 0,
      leaving: 0,
      entries: 0,
    });
    for (const l of this.lines) {
      if (l.entry) {
        const { x, z, yaw } = l.entry,
          y = w.dem.get(x, z),
          d = w.distance(x, y + 1, z, 3, this.mid);
        if (d >= 0) {
          w.batches.use('placaEntrada', entrySign, 10).add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
          w.banks?.foot(w, x, z, { r: 0.183 }, d);
          w.cards.add(
            'lift' + l.data.id,
            x - 0.123 * Math.sin(yaw),
            y + 2.327,
            z + 0.123 * Math.cos(yaw),
            yaw,
            2.61,
            0.524
          );
          w.stats.entries++;
        }
      }
      if (l.belt) {
        l.school.place(w, this.fine, this.mid);
        if (l.school.visible) this.visible.push(l);
        continue;
      }
      l.lower = l.upper = null;
      for (const a of l.supports)
        if (l.tow) drawSupport(w, l, a, this, this.towing);
        else this.pylon(w, l, a);
      this.wire(w, l);
      if (l.visible.length || l.lower || l.upper) this.visible.push(l);
    }
    this.move(w);
  }
  // Las poleas giran, pero los tramos visibles de cada cable sólo cambian
  // al mover la cámara, cargar relieve o cambiar las capas de la estación.
  move(w) {
    w.stats.visitors -= w.stats.waiting + w.stats.leaving;
    w.stats.waiting = w.stats.leaving = w.stats.sitting = 0;
    w.stats.carriers = w.stats.students = w.stats.chairs3d = w.stats.closeChairs = 0;
    spinRollers(w, this.rollers);
    for (const { a, r, yaw, speed, d, flywheel } of this.wheels) {
      const wheelScale = flywheel ? r / 2.44 : 1;
      w.batches
        .use(
          flywheel || 'volante' + r,
          () => (flywheel ? w.models.get(flywheel) : wheel(r)),
          12,
          true,
          true
        )
        .add(a.x, a.y, a.z, yaw - (w.state.seconds * speed) / r, wheelScale, 1, wheelScale, 0, 1, d);
    }
    turn(w, this.towing);
    for (const l of this.visible) {
      if (l.belt) l.school.passengers(w, this.mid);
      else if (l.tow) drawHangers(w, l, l.visible);
      else this.chairs(w, l);
    }
    w.stats.visitors += w.stats.waiting + w.stats.leaving;
  }
  pylon(w, l, a) {
    const { batches: g, dem } = w;
    const { x, y, z, terminal: isEnd } = a;
    const { seats: n, name } = l.data;
    const d = w.distance(x, y - 4, z, isEnd ? 15 : 16, this.range);
    if (d < 0) return;
    const floor = a.apron ? flatY(a) : dem.get(x, z);
    if (w.cpu && d > 325 && w.hidden(x, y + 5, z)) return;
    const h = Math.max(2.5, y - floor + 0.6);
    const height = isEnd ? h - 0.82 : h + 0.2;
    const detail = d < this.fine,
      far = d > this.mid;
    const yaw = a.yaw + (a.end ? pi : 0);
    const thick = isEnd ? 1.73 : Math.min(1.59, 1 + Math.max(0, d - 82) * 0.00029);
    const r = l.r;
    const metal = ['Castanesa', 'Sarrau', 'Gallinero', 'Rincón del Cielo'].includes(name);
    const assembled = !!(
      w.models &&
      !isEnd &&
      d < (w.cpu ? (w.state.skiing && !w.state.photo ? 8 : 26) : w.quality === 0 ? 37 : 80)
    );
    const steps = detail && !assembled ? 4 * Math.max(1, Math.round((height - 1.708) / 1.2)) : 0;
    g.use('fuste' + steps + metal + assembled, () => shaft(steps, !metal, assembled), 8).add(
      x,
      floor - 0.31,
      z,
      yaw,
      thick,
      (height + 0.31) / (steps ? 2.018 + 0.3 * steps : 1),
      thick,
      0,
      1,
      d
    );
    if (d < this.mid * 2) {
      const f = isEnd ? 1.44 : 1;
      const snowLevel = isEnd ? Math.max(floor, y - (l.freeGrip ? 4.232 : 3.285) - 0.37) : floor;
      const detailed = w.models && d < (w.cpu ? (w.state.skiing ? 8 : 26) : w.quality ? 63 : 39);
      const guard = detailed
        ? g.use('funda', () => w.models.get('funda'), 6)
        : g.use('funda' + detail, () => pads(detail), 24);
      guard.add(x, snowLevel, z, yaw, f, 1, f, 0, 1, d);
      if (!isEnd) w.banks?.foot(w, x, z, { r: 0.75 }, d);
    }
    if (!isEnd) {
      w.stats.pylons++;
      if (assembled) {
        fitShaft(w, x, floor, z, yaw, height, thick, d);
        const part = 'yugo-' + n + '-' + (metal ? 'zinc' : 'pintado');
        g.use(part, () => w.models.get(part), 4).add(x, y, z, yaw, l.scale, 1, 1, 0, 1, d);
        drawRollers(w, a, d, this.rollers, l.speed);
      } else g.use('yugo' + r + detail, () => yoke(r, detail), 20).add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
      return;
    }
    w.stats.terminals++;
    const limit = w.cpu ? (w.state.skiing && !w.state.photo ? 11 : 35) : w.quality === 0 ? 78 : 125;
    const key =
      w.models && detail && d < limit ? (a.end && name === 'Sarrau' ? 'retorno' : domes[name]) : null;
    const flywheel = key && !l.freeGrip ? 'volante-' + key : null;
    if (!far) this.wheels.push({ a, r, yaw, speed: l.speed, d, flywheel });
    const paint = tones[name] || red,
      free = l.freeGrip;
    const lod = detail ? 0 : far ? 2 : 1;
    if (key) {
      const part = 'terminal-' + key;
      g.use(part, () => w.models.get(part), 2).add(x, y, z, yaw, l.scale, 1, 1, 0, 1, d);
      w.stats.stations3d++;
    } else
      g.use(
        'retorno' + free + r + '-' + paint + '-' + lod,
        () => (free ? terminal(r, paint, lod) : fixedTerminal(r, paint, lod)),
        2,
        !far
      ).add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
    if (!far) {
      // Lateral exterior, con el rótulo del remonte a ambos lados de la sala.
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      if (a.booth) {
        const { x: sx, z: sz } = a.booth;
        const model = metal || name === 'El Molino' ? 'caseta-aluminio' : 'caseta-pino';
        const gatehouse =
          w.models && d < (w.cpu ? 28 : 91)
            ? g.use(model, () => w.models.get(model), 4)
            : g.use('caseta', shelter, 10);
        gatehouse.add(sx, a.apron ? flatY(a) : dem.get(sx, sz), sz, yaw, 1, 1, 1, 0, 1, d);
      }
      const live = w.camera && w.renderer && w.near && d < (w.cpu ? 42 : 99);
      if (live) {
        const pass = landing(l, a.end, dem);
        if (a.end) l.upper = pass;
        else l.lower = pass;
      }
      boarding(w, l, a, yaw, d, live);
      if (key) {
        nameplates(w, l, a, yaw, key);
        return;
      }
      const label = 'lift' + l.data.id;
      for (const sign of [-1, 1]) {
        const t = sign * (r + (free ? 1.199 : 0.56)),
          u = free ? 2.34 : 1.83;
        w.cards?.add(
          label,
          x + c * t + s * u,
          y + (free ? 0.446 : 1.195),
          z + s * t - c * u,
          yaw - (sign * pi) / 2,
          free ? 4.52 : 3.58,
          free ? 0.62 : 0.54
        );
      }
      const z0 = free ? 4.044 : 1.115;
      w.cards?.add(
        label,
        x - s * z0,
        y + (free ? 0.453 : 1.255),
        z + c * z0,
        yaw,
        free ? 2.52 : 2.905,
        free ? 0.4 : 0.46
      );
    }
  }
  wire(w, l) {
    const { batches: g } = w;
    const n = l.data.seats;
    const far = n ? this.range * (w.near ? (w.cpu ? 0.51 : 0.609) : 0.89) : this.mid * 1.49;
    l.visible.length = 0;
    let wire, closeWire, thinWire;
    for (const section of l.sections) {
      const { x, y, z, radius } = section;
      if (w.distance(x, y, z, radius, far + radius) < 0) continue;
      for (const b of section.spans) {
        const { p, dy, len } = b;
        const d = w.distance(b.cx, b.cy, b.cz, b.radius, far);
        if (d < 0) continue;
        if (d > 440 && w.cpu && w.hidden(p.x, p.y + 8, p.z)) continue;
        if (b.turn && d > this.mid) continue;
        if (d < 345 && w.near) w.animate = true;
        const k = Math.max(
          n ? 0.054 : 0.02,
          Math.min(w.near ? 0.76 : 1.04, d * (w.cpu ? 0.00153 : 0.000893))
        );
        const line =
          !w.cpu && w.quality === 0 && !b.turn && d > 28
            ? (thinWire ??= g.use('hilo', strand, 500))
            : d < (w.cpu ? 32 : 94)
              ? (closeWire ??= g.use('acero', steelCable, 96))
              : (wire ??= g.use('cable', () => beam(0x263139), 500));
        // Los extremos del tramo son cortes verticales. La sección normal
        // al cable mantiene su diámetro incluso en las rampas más fuertes.
        const h = n && line === closeWire && b.run ? (k * len) / b.run : k;
        line.add(p.x, p.y, p.z, b.yaw, k, h, b.run, dy, 1, d);
        w.stats.cables++;
        // Integrar el índice sobre el bucle cerrado evita saltos al pasar de un
        // vano al siguiente. El número de ocupantes se mantiene durante el viaje.
        if (b.guide && d < this.mid)
          g.use('carril', () => beam(iron), 80).add(
            p.x,
            b.y0,
            p.z,
            b.yaw,
            0.236,
            0.166,
            b.run,
            b.y1 - b.y0,
            1,
            d
          );
        if (n || d <= this.mid) {
          b.range = d;
          l.visible.push(b);
        }
      }
    }
  }
  chairs(w, l) {
    const { batches: g } = w;
    const n = l.data.seats;
    const phase = l.phase(w.state.seconds);
    if (l.lower) transfer(w, l.lower, phase);
    if (l.upper) transfer(w, l.upper, phase);
    const step = l.spacing;
    const first = Math.floor(phase / step);
    const offset = phase - first * step;
    const platter = l.data.kind === 'platter';
    let distant;
    for (const b of l.visible) {
      const d = b.range;
      // En una unión el cociente puede redondearse a cualquier lado del
      // entero (llegada de Castanesa). Comparar las distancias del cable
      // mantiene cada silla en un solo tramo [progress, until).
      let j = Math.ceil((b.progress - offset) / step);
      if (offset + (j - 1) * step >= b.progress) j--;
      else if (offset + j * step < b.progress) j++;
      const distance = offset + j * step;
      if (distance >= b.until) continue;
      const index = mod(j - first, l.amount);
      const t = (distance - b.progress) / b.interval;
      // El lote copia los valores antes de pasar al siguiente vehículo.
      // La cámara y el embarque siguen recibiendo posiciones independientes.
      const p = l.point(b, t, this.carrierPose);
      const { x, y, z, yaw } = p;
      const level = d < this.fine ? 0 : d < this.mid ? 1 : 2;
      const selected = w.state.chair?.id === l.data.id && index === 0 && b.up && !b.turn;
      const pitch = selected && w.state.chair.steady ? 0 : p.pitch;
      const aboard =
        n &&
        level !== 2 &&
        b.up &&
        !b.turn &&
        distance >= l.mount - step * 1e-8 &&
        distance <= l.release + step * 1e-8;
      const load = selected ? 1 : aboard ? occupancy(index) : 0;
      const present = n && w.models && level < 2 && d < (w.cpu ? 46 : 186);
      const full =
        present &&
        d <
          (w.cpu
            ? w.state.skiing && !w.state.photo
              ? 6
              : 15
            : w.quality === 2
              ? 64
              : w.quality === 1
                ? 41
                : 22);
      // Mientras la barra se mueve se ven los pies hasta donde el andén dibuja
      // a la misma gente sentada (transfer): las cajas lejanas no los apartan. En
      // el teléfono no se alarga: a 22 m el apoyo mide punto y medio de grueso.
      const busy = !w.renderer?.compact && w.quality > 0 && (distance < l.calm || distance > l.stir);
      const close =
        selected || (load && level === 0 && d < (w.cpu ? 6 : w.quality === 0 ? 9 : busy ? 35 : 22));
      const occupants = close ? 0 : load;
      // Una paleta estable por vehículo, idéntica al cambiar de malla.
      const palette = load ? paletteFor(l, index) : 0;
      if (present) {
        const suffix = full ? cabinType(l) : 'linea';
        const shell = 'silla-' + n + '-' + suffix;
        // Castanesa lleva un apoyo por plaza. Las demás comparten la T.
        const safety = 'seguro-' + n + (l.single ? (full ? '-nueva' : '-nueva-linea') : full ? '-clasica' : '-linea');
        g.use(shell, () => w.models.get(shell), 8, true, true).hinge(x, y, z, yaw, pitch, d);
        g.use(safety, () => w.models.get(safety), 8, true, true).hinge(
          ...anchor(p, 0, -2.173, 0.245, pitch),
          yaw,
          pitch + armAngle(b, t, load),
          d
        );
        if (full) {
          const clamp = l.freeGrip ? 'mordaza-4-clasica' : 'mordaza-4-fija';
          g.use(clamp, () => w.models.get(clamp), 6, true, true).hinge(
            x,
            y,
            z,
            yaw,
            mix(b.incline, b.inclineEnd, t),
            d
          );
          w.stats.closeChairs++;
        }
        if (occupants) {
          g.use(
            'viajeros' + n + '-' + occupants + '-' + palette,
            () => {
              const model = new Model();
              for (let i = 0; i < n; i++)
                if (occupied(occupants, i, n))
                  passenger(model, (i - (n - 1) * 0.5) * 0.535, i + occupants + palette, true);
              return model;
            },
            8,
            true,
            true
          ).hinge(x, y, z, yaw, pitch, d);
        }
        w.stats.chairs3d++;
      } else {
        // En el nivel lejano la línea comparte una malla sin ocupantes.
        // Los pasajeros de la silla seleccionada se colocan por separado.
        let cabin = level === 2 ? distant : null;
        if (!cabin) {
          const key =
            'silla' + n + '-' + level + '-' + occupants + platter + '-' + (occupants ? palette : 0);
          cabin = g.use(key, () => vehicle(n, level, occupants, platter, palette), 24, level !== 2, true);
          if (level === 2) distant = cabin;
        }
        const length = n ? 1 : b.up && !b.turn ? 0.76 : 0.53;
        if (n) cabin.hinge(x, y, z, yaw, pitch, d);
        else cabin.add(x, y, z, yaw, 1, length, 1, 0, 1, d);
      }
      if (close) {
        for (let i = 0; i < n; i++)
          if (occupied(load, i, n)) {
            const id = (i + load + palette) % jackets.length,
              u = (i - (n - 1) * 0.5) * 0.535;
            const [X, Y, Z] = anchor(p, u, -3.151, -0.079, pitch);
            if (selected) {
              // La plaza que coincide con la cámara a bordo es la del
              // jugador. El resto de ocupantes conserva su propio material.
              const kit=i===n-1 ? w.kit : null;
              const rider = g.use(kit?'viajeroPropio':'companero' + i, () => new SeatedRider(!!kit && !!w.renderer.gpu), 1, true, true);
              rider.model.ride(
                w,
                id,
                w.state.chair.eyes && i === n - 1,
                X,
                Y,
                Z,
                yaw,
                armAngle(b, t, load),
                1,
                pitch,
                kit,
                footrest(l, distance, i, feet)
              );
              rider.add(0, 0, 0);
            } else {
              const rider = g.use('pasajero' + id, () => chairGuest(w, id), 4, true, true);
              rider.hinge(X, Y, Z, yaw, pitch, d, 0.91, 0.97);
              // Sus pies esquivan la barra igual que en la silla seguida.
              const legs = chairLegs(w, l, distance, i, id);
              if (legs) rider.legs(legs);
            }
          }
      }
      w.stats.carriers++;
    }
  }
}
