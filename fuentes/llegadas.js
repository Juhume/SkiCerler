// Quien baja de la silla se marcha esquiando. Cada grupo elige una de las
// pistas que nacen en la cima y nunca la que está usando el jugador, si hay
// otra. Todo se deduce del reloj del cable: pausar, rebobinar o cambiar de
// cámara no mueve a nadie de sitio.
import { clamp, mix, smooth, wrap } from './dem.js';
import {
  RISEN,
  crossing,
  departure,
  footing,
  height,
  landing,
  occupancy,
  occupied,
  paletteFor,
  place,
} from './embarque.js';
import { carving, schedule, travelled } from './grupo.js';
import { terraceGroups } from './refugios.js';
import { jackets } from './vestuario.js';

// Metros de rampa en los que manda el andén. Después empieza el camino.
const RAMP = 1;
// Hasta aquí se sigue a cualquiera. Más lejos solo a quien se tiene cerca.
const REACH = 430;
export const NEARBY = 170;
const BODY = 0.73;
// Tramo del eje, en pasos de 2 m, donde puede entrar quien viene de la rampa.
const ENTRY = 34;

const turnTo = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]);
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Repartir una polilínea a pasos iguales, sin mover su origen.
function resample(line, step) {
  const out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      length = gap(a, b);
    let d = left;
    for (; d <= length; d += step) out.push([mix(a[0], b[0], d / length), mix(a[1], b[1], d / length)]);
    left = d - length;
  }
  return out;
}

// Media triangular. La ventana se estrecha en los extremos: el primer punto
// y su tangente coinciden con la rampa.
function soften(line, reach) {
  return line.map((p, i) => {
    const n = Math.min(reach, i, line.length - 1 - i);
    let x = 0,
      z = 0,
      sum = 0;
    for (let j = -n; j <= n; j++) {
      const w = n + 1 - Math.abs(j);
      x += w * line[i + j][0];
      z += w * line[i + j][1];
      sum += w;
    }
    return [x / sum, z / sum];
  });
}

// Ruta desde la rampa hasta el eje de una pista. Se simula a alguien que deja
// el andén, gira hacia un punto de su pista y se incorpora a ella. De todas
// las maneras de hacerlo se queda la más barata: sin subir, sin chocar con
// nada y sin pasar por encima ni por delante de una salida, porque ahí
// espera el jugador. Se reparte entre fotogramas: son cientos de intentos.
function* link(pass, axis, starts, space) {
  const { dem } = pass;
  const { yaw } = pass.a;
  const spot = (along) => {
    const p = footing(pass, along, 0);
    return [p.x, p.z];
  };
  const toll = (p, way) => {
    let cost = 0.03;
    for (const s of starts) {
      const near = gap(p, s);
      if (near > 16) continue;
      cost += 3 * Math.max(0, 4.3 - near) ** 2;
      // Solo estorba quien pasa de través, no quien sale en su dirección.
      const u = p[0] - s[0],
        v = p[1] - s[1];
      const aside = Math.abs(u * Math.cos(s[2]) + v * Math.sin(s[2]));
      if (Math.abs(wrap(way - s[2])) > 0.6 && u * Math.sin(s[2]) > v * Math.cos(s[2]))
        cost += 4 * Math.max(0, 3 - aside);
    }
    return cost;
  };
  const hits = (p, q) => {
    const way = turnTo(p, q);
    return [-1.3, 0, 1.3].filter((u) => !space.free(q[0] + u * Math.cos(way), q[1] + u * Math.sin(way)))
      .length;
  };
  const ways = axis.map((_, i) => turnTo(axis[Math.max(0, i - 1)], axis[Math.min(axis.length - 1, i + 1)]));
  let best = null,
    least = Infinity;
  const attempt = (leave, radius, aim) => {
    let p = spot(leave),
      way = yaw,
      k = aim,
      cost = 3 / radius,
      level = dem.get(p[0], p[1]);
    const track = [p];
    for (let i = 0; i < 80; i++) {
      let far = gap(p, axis[k]);
      while (far < 8 && k < axis.length - 1) far = gap(p, axis[++k]);
      way += clamp(wrap(turnTo(p, axis[k]) - way) / 3, -1 / radius, 1 / radius);
      p = [p[0] + Math.sin(way), p[1] - Math.cos(way)];
      const y = dem.get(p[0], p[1]);
      cost += toll(p, way) + 4 * Math.max(0, y - level - 0.02);
      if (cost >= least) return;
      level = y;
      track.push(p);
      if (far > 11) continue;
      let join = k;
      while (join > 1 && gap(p, axis[join - 1]) < gap(p, axis[join])) join--;
      const along = ways[join];
      const aside = (p[0] - axis[join][0]) * Math.cos(along) + (p[1] - axis[join][1]) * Math.sin(along);
      if (Math.abs(aside) > 0.6 || Math.abs(wrap(way - along)) > 0.2) continue;
      for (let j = 1; j < track.length && cost < least; j++) cost += 30 * hits(track[j - 1], track[j]);
      if (cost >= least) return;
      least = cost;
      best = { track, leave, join };
      return;
    }
  };
  for (const radius of [6.5, 4.5, 9, 14])
    for (const leave of [1.2, 2.4, 4, 6, 8.5, 11]) {
      for (let aim = 0; aim < Math.min(ENTRY, axis.length - 8); aim += 4) attempt(leave, radius, aim);
      yield;
    }
  const ramp = [];
  for (let d = RAMP; d < best.leave - 0.6; d += 1) ramp.push(spot(d));
  return { points: [...ramp, ...best.track], join: best.join };
}

// Camino completo, desde el pie de la silla hasta el final de una pista.
export class Descent {
  constructor(pass, axis, exit) {
    const { dem } = pass;
    const line = soften(resample([...exit.points, ...axis.slice(exit.join + 2)], 1), 3);
    this.nodes = [];
    for (let i = 0; i < line.length; i += 2) this.nodes.push({ x: line[i][0], z: line[i][1], d: i });
    this.n = this.nodes.length - 1;
    this.interval = 2;
    this.length = 2 * this.n;
    this.nodes.forEach((p, i) => {
      const a = this.nodes[Math.max(0, i - 1)],
        b = this.nodes[Math.min(this.n, i + 1)];
      p.yaw = turnTo([a.x, a.z], [b.x, b.z]);
      p.y = i < 8 ? height(pass, p.x, p.z) : dem.get(p.x, p.z);
    });
    this.nodes[0].yaw = pass.a.yaw;
    this.line = schedule(this, 3.8);
  }
  // Ancho libre a cada lado. El mínimo de una ventana, promediado después con
  // esa misma ventana, nunca supera el hueco real y cambia poco a poco: nadie
  // da un quiebro delante de un cartel. En las curvas cerradas se reduce para
  // que quien va por dentro no se quede sin radio.
  *margins(space) {
    const { nodes, n } = this;
    const sides = [];
    for (const side of [-1, 1]) {
      const free = [];
      for (let i = 0; i <= n; i++) {
        const p = nodes[i];
        const bend = Math.abs(wrap(nodes[Math.min(n, i + 1)].yaw - nodes[Math.max(0, i - 1)].yaw)) / 4;
        // Lejos de la cima se va casi por el eje, que siempre está despejado.
        const far = i > (REACH + 80) / 2;
        const most = Math.min(far ? 2.2 : 5, 0.5 / bend);
        // Sobre la rampa no hay obstáculos: los bordes ya marcan su ancho.
        if (i < 4 || far) {
          free.push(most);
          continue;
        }
        const c = side * Math.cos(p.yaw),
          s = side * Math.sin(p.yaw);
        let u = 0.8;
        while (u < most + 0.8 && space.free(p.x + u * c, p.z + u * s)) u += 0.8;
        free.push(clamp(u - 1.05, 0, most));
        if (i % 16 === 0) yield;
      }
      const near = (list, i) => list.slice(Math.max(0, i - 6), i + 7);
      const least = free.map((_, i) => Math.min(...near(free, i)));
      yield;
      sides.push(least.map((_, i) => near(least, i).reduce((a, b, _, all) => a + b / all.length, 0)));
      yield;
    }
    nodes.forEach((p, i) => (p.room = [sides[0][i], sides[1][i]]));
  }
  at(d) {
    const f = clamp(d, 0, this.length) / this.interval,
      i = Math.min(this.n - 1, f | 0),
      t = f - i;
    const a = this.nodes[i],
      b = this.nodes[i + 1];
    return {
      x: mix(a.x, b.x, t),
      z: mix(a.z, b.z, t),
      y: mix(a.y, b.y, t),
      yaw: a.yaw + wrap(b.yaw - a.yaw) * t,
      left: mix(a.room[0], b.room[0], t),
      right: mix(a.room[1], b.room[1], t),
    };
  }
}

// Metros de un camino que pisan la nieve del jugador. Los primeros son la
// rampa. Se recorre el camino real, no solo la pista: para llegar a algunas
// hay que pasar antes por la salida de otra, y ese tramo pesa más.
function shared(path, { nodes }) {
  let metres = 0;
  for (let i = 4; i < Math.min(path.n, REACH / 2); i += 2) {
    const { x, z } = path.nodes[i];
    const j = nodes.findIndex((p, j) => j < REACH / 2 && (p.x - x) ** 2 + (p.z - z) ** 2 < 25);
    if (j >= 0) metres += j < 8 ? 24 : 4;
  }
  return metres;
}

// Una cima. Se comporta como una trazada más para quien dibuja: la misma
// ropa que llevaba en la silla, el mismo cuerpo articulado y la misma nieve.
class Summit {
  constructor(owner, line, routes, starts) {
    this.owner = owner;
    this.line = line;
    this.id = line.data.id;
    this.bare = true;
    this.routes = routes;
    this.starts = starts;
    this.exits = new Map();
    this.paths = new Map();
    this.crowd = [];
    this.avoid = new Map();
    this.near = [];
    this.kept = new Set();
    const top = line.supports.at(-1);
    this.x = top.x;
    this.z = top.z;
    // Apoyarse en la rampa y, fuera de ella, en la nieve de la montaña.
    this.surface = {
      get: (x, z) =>
        (x - this.x) ** 2 + (z - this.z) ** 2 < 400
          ? height(this.pass, x, z)
          : this.owner.resort.dem.get(x, z),
    };
  }
  get pass() {
    const { resort } = this.owner;
    if (this.revision !== resort.revision) {
      this.revision = resort.revision;
      this.current = landing(this.line, true, resort.dem);
      this.rise = this.when(RISEN);
      this.roll = this.when(RAMP);
    }
    return this.current;
  }
  when(along) {
    let a = 0,
      b = 20;
    for (let i = 0; i < 36; i++) {
      const m = (a + b) / 2;
      if (departure(m, this.current).along < along) a = m;
      else b = m;
    }
    return a;
  }
  // Muchas pistas comparten los primeros metros: la salida de la rampa se
  // busca una vez para todas ellas.
  *build() {
    const space = this.owner.space();
    yield;
    for (const route of this.routes) {
      if (this.paths.has(route)) continue;
      const axis = soften(resample(route.line, 2), 5);
      const key = [10, 20, ENTRY].map((i) => (axis[i] ?? axis.at(-1)).map(Math.round)).join();
      if (!this.exits.has(key)) this.exits.set(key, yield* link(this.pass, axis, this.starts, space));
      yield;
      const path = new Descent(this.pass, axis, this.exits.get(key));
      yield;
      yield* path.margins(space);
      this.paths.set(route, path);
    }
    this.ready = true;
  }
  // Pistas para repartir a la gente. En una bajada, las que menos nieve
  // compartan con el jugador.
  get options() {
    const course = this.owner.runner?.course;
    if (this.chosenFor !== course || !this.chosen) {
      this.chosenFor = course;
      this.chosen = this.routes;
      if (course?.nodes && this.routes.length > 1) {
        const metres = this.routes.map((r) => shared(this.paths.get(r), course));
        const least = Math.min(...metres) + 12;
        this.chosen = this.routes.filter((_, i) => metres[i] <= least);
      }
    }
    return this.chosen;
  }
  // Cada persona es la plaza i de una silla concreta. La clave la conserva
  // desde que se levanta hasta que se pierde de vista.
  gather(seconds) {
    const { line, crowd, kept } = this;
    if (this.at === seconds && this.seen === this.revision) return crowd;
    crowd.length = 0;
    if (!this.ready) return crowd;
    const { when } = this.pass;
    this.at = seconds;
    this.seen = this.revision;
    const { spacing, amount, speed } = line;
    const n = line.data.seats;
    const phase = line.phase(seconds);
    const last = Math.ceil((phase - when) / spacing - 1e-8) - 1;
    for (let j = 0; j < amount; j++) {
      const cycle = last - j;
      const time = (phase - when - cycle * spacing) / speed;
      if (time < this.rise) continue;
      if (time > 95 && !kept.size) break;
      const index = -cycle - amount * Math.floor(-cycle / amount);
      const load = occupancy(index);
      if (!load) continue;
      for (let i = 0; i < n; i++)
        if (occupied(load, i, n)) {
          const key = index * 8 + i;
          const person = { key, index, i, load, time };
          if (time > this.roll) {
            const { d, rest } = this.travel(person);
            if (kept.has(key) ? rest > 140 : d > REACH || rest > 25) continue;
          }
          crowd.push(person);
        }
    }
    return crowd;
  }
  get count() {
    return this.crowd.length;
  }
  // Hacia quién mira la gente al cruzarse.
  get run() {
    return this.owner.runner;
  }
  key(j) {
    return this.crowd[j].key;
  }
  coat(key) {
    const index = key >> 3,
      i = key & 7;
    return (i + occupancy(index) + paletteFor(this.line, index)) % jackets.length;
  }
  // Los grupos bajan juntos. Entre pistas alternan con el número de silla.
  route(index) {
    const { options } = this;
    return options[(index * 7 + 3 * Math.floor(index / 5)) % options.length];
  }
  // Cada cual tarda lo suyo en arrancar y termina en un sitio distinto. Son
  // cambios de escala: no hay saltos de posición ni de velocidad.
  travel({ index, i, time }) {
    const { line, length } = this.paths.get(this.route(index));
    const own = (index * 0.618 + i * 0.414) % 1,
      t = time - this.roll;
    const u = Math.min(1, t / 7);
    const late = 1.5 * own * smooth(u);
    const scale = (length - 3 - 24 * own) / length,
      pace = 0.96 + 0.08 * own;
    const clock = (t - late) * pace,
      rest = clock - line.duration;
    const f = Math.min(line.course.n - 1e-6, travelled(line, clock) / 2),
      k = Math.floor(f);
    const start = 1 - (9 / 7) * own * u * (1 - u);
    const v = rest > 0 ? 0 : mix(line.speed[k], line.speed[k + 1], f - k) * pace * scale * start;
    return { d: 2 * f * scale, v, own, rest };
  }
  sample(seconds, j) {
    return this.pose(this.crowd[j], seconds);
  }
  pose(person, seconds) {
    const { index, i, time } = person;
    const { pass } = this;
    const n = this.line.data.seats;
    const seed = index * 2.176 + 1.209;
    if (time < this.roll) {
      // Rodar por el andén mientras las rodillas terminan de extenderse.
      const { along, seat } = departure(time, pass);
      const v = (along - departure(Math.max(0, time - 0.02), pass).along) / 0.02;
      const p = footing(pass, along, place(i, n, along));
      return {
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        d: along - RAMP,
        offset: 0,
        crouch: 0.21 + 0.8 * seat,
        fore: 0.5,
        ...carving(v, 0, 0.1, 0, 0),
        pole: 0,
      };
    }
    const path = this.paths.get(this.route(index));
    const { d, v, own } = this.travel(person);
    const q = path.at(d);
    const lane = place(i, n, 1);
    const cos = Math.cos(q.yaw),
      sin = Math.sin(q.yaw);
    // De ir codo con codo en la rampa a tener cada uno su propio carril.
    const spread = mix(1, n === 6 ? 2.5 : 3.6, smooth((d - 3) / 26));
    const swing = 1.5 * smooth((d - 16) / 30);
    const reach = Math.abs(place(0, n, 1)) * spread + swing;
    const phase = 0.078 * d + seed;
    // Al final de la pista cada uno se arrima a su lado y se para de través.
    const side = i % 2 ? 1 : -1;
    const wide = mix(
      lane * spread + swing * Math.sin(phase),
      side * (1.4 + (reach - 1.4) * ((7 * own) % 1)),
      smooth((d - path.length + 75) / 45)
    );
    const squeeze = Math.min(1, (wide < 0 ? q.left : q.right) / reach);
    const offset = this.yield(person, path, d, wide * squeeze);
    const park = d > path.length - 40 ? smooth(1 - v / 3) : 0;
    const before = path.at(d - 6),
      after = path.at(d + 6);
    const incline = clamp((before.y - after.y) / 12, 0, 0.65);
    const bend = wrap(after.yaw - before.yaw);
    const weave = swing * squeeze * (1 - park);
    const inside = clamp(1 - (offset * bend) / 12, 0.4, 1.6);
    const turn = clamp(
      Math.atan2((bend / 12 - weave * 0.078 ** 2 * Math.sin(phase)) * v * v, 9.81),
      -0.62,
      0.62
    );
    const brake = clamp(0.4 * incline + 0.27 * Math.abs(turn) + 0.7 * park, 0, 1);
    return {
      x: q.x + cos * offset,
      z: q.z + sin * offset,
      yaw: q.yaw + Math.atan(weave * 0.078 * Math.cos(phase)) + 1.46 * side * park,
      d,
      offset,
      crouch: 0.21 * (1 - park),
      fore: 0.57 - 0.07 * park,
      ...carving(v * inside, turn * (1 - park), brake, park, seconds + seed + 0.37 * i),
    };
  }
  // Abrirse ante el jugador, esté parado en la salida o venga a su lado. Se le
  // busca sobre el camino que queda por delante: en una curva, tenerlo enfrente
  // no significa que se vaya a pasar por donde está. El lado se decide una vez
  // por encuentro, por donde ya se iba y siempre que quepa.
  yield({ key, i }, path, d, offset) {
    const s = this.owner.runner;
    if (!s) return offset;
    const { nodes } = path;
    let near = 64,
      at;
    const last = Math.min(path.n, Math.ceil(d / 2) + 9);
    for (let j = Math.max(0, Math.floor(d / 2) - 4); j <= last; j++) {
      const r2 = (nodes[j].x - s.x) ** 2 + (nodes[j].z - s.z) ** 2;
      if (r2 < near) {
        near = r2;
        at = nodes[j];
      }
    }
    if (!at) return offset;
    const ahead = at.d - d,
      across = (s.x - at.x) * Math.cos(at.yaw) + (s.z - at.z) * Math.sin(at.yaw);
    let side = this.avoid.get(key);
    if (!side) {
      side = offset < across ? -1 : 1;
      const fits = (side) => side * across + 2 < at.room[side > 0 ? 1 : 0];
      if (!fits(side) && fits(-side)) side = -side;
      this.avoid.set(key, side);
    }
    // Fuera de la pista no se sale nadie: si el jugador empuja hasta el borde,
    // acaba tocándole. A quien está parado se le rodea por donde haga falta.
    // Quienes van juntos se apartan sin perder el orden de la fila.
    const edge = at.room[side > 0 ? 1 : 0] + 1.2 + 4 * smooth(1 - s.speed / 2);
    const rank = 0.7 * (side > 0 ? i : this.line.data.seats - 1 - i);
    const wanted = side * (Math.min(side * across + 2.5, edge) + rank);
    const pass = side > 0 ? Math.max(offset, wanted) : Math.min(offset, wanted);
    const close =
      smooth(d / 7) *
      smooth((17 - ahead) / 13) *
      smooth((ahead + 7) / 5) *
      smooth((8 - Math.sqrt(near)) / 1.5);
    return mix(offset, pass, close);
  }
}

export class Arrivals {
  // `space` se pide al usarlo: el mapa de obstáculos se prepara una vez y lo
  // comparten el paseo, los acompañantes y las colisiones del jugador.
  constructor(resort, network, circuits, space) {
    this.resort = resort;
    this.space = space;
    this.player = null;
    this.visible = [];
    this.summits = [];
    this.queues = [];
    for (const { id, to } of network.lifts) {
      const line = resort.lifts.lines.find((l) => l.data.id === id);
      if (!line?.data.seats || line.belt) continue;
      this.queues.push(line);
      const top = line.supports.at(-1);
      const here = [top.x, top.z];
      // Cada pista de la red se repite en todas sus combinaciones. Aquí
      // cuentan las que de verdad llevan a otro sitio en los primeros metros.
      const routes = [];
      const ends = [];
      for (const r of network.exits(to)) {
        if (r.lift || gap(r.line[0], here) > 95) continue;
        const dense = resample(r.line, 5);
        const marks = [18, 40, 84].map((i) => dense[Math.min(i, dense.length - 1)]);
        if (ends.some((m) => m.every((p, i) => gap(p, marks[i]) < 6))) continue;
        ends.push(marks);
        routes.push(r);
      }
      const starts = [];
      for (const { line } of [...circuits.map((line) => ({ line })), ...network.routes]) {
        if (gap(line[0], here) > 70) continue;
        const [a, b] = resample(line, 12);
        const way = turnTo(a, b);
        if (!starts.some((s) => gap(s, a) < 2 && Math.abs(wrap(s[2] - way)) < 0.3))
          starts.push([...a, way]);
      }
      if (routes.length) this.summits.push(new Summit(this, line, routes, starts));
    }
  }
  // Solo cuenta quien está esquiando. En un paseo o en la portada la gente
  // se reparte por todas las pistas de la cima.
  get runner() {
    return this.skiing ? this.player : null;
  }
  // La repetición presta su posición al esquiador de la misma pista.
  follow({ x, z, speed }) {
    this.player = { course: this.player?.course, x, z, speed };
  }
  // Los caminos de las cimas cercanas. La portada los adelanta en sus ratos
  // libres; si alguien sale antes, se terminan bajo la cuenta atrás.
  *prepare(p, radius = 700) {
    for (const s of this.summits)
      if (!s.ready && Math.hypot(s.x - p.x, s.z - p.z) < radius) yield* s.build();
  }
  begin(run) {
    this.player = run;
    if (run) for (const step of this.prepare(run, 250)) void step;
    for (const s of this.summits) {
      s.avoid.clear();
      s.kept.clear();
      s.near.length = 0;
      s.at = NaN;
    }
  }
  place(w, far) {
    this.visible.length = 0;
    const p = w.camera.position;
    for (const s of this.summits)
      if (s.kept.size || (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < (far + REACH) ** 2) this.visible.push(s);
    return this.visible;
  }
  // Quién anda cerca. A quien se tiene a la vista se le sigue hasta el final de
  // su pista, aunque ya esté lejos de la cima.
  watch(w) {
    const { seconds, skiing } = w.state;
    this.skiing = !!skiing;
    const eye = this.runner ?? w.camera.position;
    // Preparar la siguiente cima con tiempo, unos milisegundos por imagen.
    const until = performance.now() + (skiing ? 1.2 : 2.5);
    this.work ??= this.prepare(eye, 1100);
    do {
      if (this.work.next().done) this.work = null;
    } while (this.work && performance.now() < until);
    for (const s of this.summits) {
      s.near.length = 0;
      if (!s.kept.size && Math.hypot(s.x - eye.x, s.z - eye.z) > REACH + NEARBY) continue;
      for (const person of s.gather(seconds)) {
        const { key } = person;
        const p = s.pose(person, seconds);
        const dx = p.x - eye.x,
          dz = p.z - eye.z,
          distance = Math.hypot(dx, dz);
        if (distance < (p.speed ? NEARBY : 60)) s.kept.add(key);
        else s.kept.delete(key);
        if (distance > 22) {
          s.avoid.delete(key);
          continue;
        }
        s.near.push({ ...person, at: seconds });
      }
    }
  }
  // Un paso de física. Devuelve true si el jugador toca a alguien.
  touch(run) {
    if (run.height > 1.91) return false;
    const seconds = run.clock + (run.drill?.clock ?? 0);
    const hit = (p) => (run.x - p.x) ** 2 + (run.z - p.z) ** 2 < BODY * BODY;
    for (const s of this.summits)
      for (const person of s.near) {
        const p = s.pose({ ...person, time: person.time + seconds - person.at }, seconds);
        if (hit(p)) return true;
      }
    // Quien espera en la cola o charla en la terraza no puede apartarse. Si
    // el jugador ya está casi parado, la cola pasa a su lado sin derribarlo.
    if (run.speed < 1.5 || run.ticks % 3) return false;
    const { dem, lodges } = this.resort;
    for (const line of this.queues) {
      const a = line.supports[0];
      if ((run.x - a.x) ** 2 + (run.z - a.z) ** 2 > 900) continue;
      let contact = false;
      crossing(landing(line, false, dem), line.phase(seconds), (p) => (contact ||= hit(p)));
      if (contact) return true;
    }
    for (const item of lodges.items) {
      if (!item.front || (run.x - item.front.x) ** 2 + (run.z - item.front.z) ** 2 > 1600) continue;
      for (const { members } of terraceGroups(this.resort, item))
        if (members.some((p) => !p.seated && hit(p))) return true;
    }
    return false;
  }
}
