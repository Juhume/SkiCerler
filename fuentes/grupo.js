import { clamp, mix, smooth, wrap } from './dem.js';
import { Course } from './pista.js';
import { lineOfSight } from './red.js';

// Velocidad de paseo por estación de la curva. La bajada aporta energía y el
// rozamiento la disipa. Una pasada hacia atrás limita la velocidad de entrada
// por el radio y la distancia de frenado. El último tramo se reserva a la cola.
export function schedule(course, launch = 4) {
  const n = course.n;
  const speed = new Float32Array(n + 1),
    time = new Float32Array(n + 1);
  const { nodes, interval } = course;
  speed[0] = launch;
  for (let i = 1; i <= n; i++) {
    const a = nodes[i - 1],
      b = nodes[i];
    const bend = Math.abs(wrap(nodes[Math.min(i + 3, n)].yaw - nodes[Math.max(0, i - 3)].yaw));
    const energy = speed[i - 1] ** 2 + 19.62 * (a.y - b.y) - interval * (1.15 + 0.009 * speed[i - 1] ** 2);
    speed[i] = clamp(
      Math.sqrt(Math.max(0, energy)),
      3.4,
      Math.min(14.8, Math.sqrt(70 / Math.max(0.01, bend)))
    );
  }
  speed[n] = 2;
  for (let i = n - 1; i >= 0; i--)
    speed[i] = Math.min(speed[i], Math.hypot(speed[i + 1], Math.sqrt(6 * interval)));
  for (let i = 1; i <= n; i++) time[i] = time[i - 1] + (2 * interval) / (speed[i] + speed[i - 1]);
  // El índice solo acota la búsqueda. La interpolación sigue usando el
  // instante exacto y los mismos dos nodos incluso al cambiar de segundo.
  const first = new Uint32Array(Math.ceil(time[n]) + 1);
  for (let second = 1, i = 0; second < first.length; second++) {
    while (i + 1 < n && time[i + 1] < second) i++;
    first[second] = i;
  }
  return { course, speed, time, first, duration: time[n] };
}

// Metros recorridos sobre la línea a los t segundos de salir.
export function travelled({ course, time, first, duration }, t) {
  if (t >= duration) return course.length;
  const second = Math.floor(t);
  let lo = first[second],
    hi = first[second + 1] + 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] < t) lo = mid;
    else hi = mid;
  }
  const f = (t - time[lo]) / (time[hi] - time[lo]);
  return (lo + f) * course.interval;
}

function progress(person, seconds) {
  const { line, lead, pace } = person;
  const clock = lead + pace * seconds;
  return travelled(
    line,
    person.cycle ? (person.stay ? line.duration : clock % person.cycle) : clamp(clock, 0, line.duration)
  );
}

// Distancia a la que ya no se nota que alguien entre o salga de escena.
const SIGHT = 170;

// Al iniciar un adelantamiento, reservar el lado del ramal de salida.
// Dos itinerarios pueden volver a juntarse por el mismo eje con distinto
// kilometraje. Comparar sus posiciones, sin equiparar distancias de viaje.
function ladoDeSalida(s, course, d) {
  if (s.course.open || s.course === course) return 0;
  const delta = course.locate(s.x, s.z, d).d - s.d;
  for (const fork of s.course.forks ?? []) {
    if (fork.d < s.d - 15) continue;
    const side = fork.choices.indexOf(course);
    if (side >= 0) return side ? 1 : -1;
    const here = s.course.at(fork.d - 18);
    const near = course.locate(here.x, here.z, here.d + delta);
    if (near.error > 2 || Math.cos(here.yaw - near.yaw) < 0.9) continue;
    const next = s.course.at(fork.d + 22);
    const exit = course.at(near.d + next.d - here.d);
    const off = (exit.x - next.x) * Math.cos(here.yaw) + (exit.z - next.z) * Math.sin(here.yaw);
    if (Math.abs(off) > 4) return Math.sign(off);
  }
  return 0;
}

// Cada acompañante elige un recorrido al salir. En la bifurcación sigue
// el suyo, aunque el jugador cambie de plan. La cámara no decide su rumbo.
export class DayParty {
  constructor(run, space, traffic, elapsed = 0) {
    this.run = run;
    this.space = space;
    if (traffic) {
      this.id = run.course.def.id;
      this.people = traffic.map((p) => {
        const lead = p.lead + p.pace * elapsed;
        return { ...p, lead, avoid: 0, turn: Math.floor(lead / p.cycle) };
      });
      this.count = this.people.length;
      return;
    }
    const courses = Array.from(run.course.family.values());
    const lines = courses.map(schedule);
    this.id = courses[0].def.id;
    this.count = clamp(Math.round(Math.max(...courses.map((c) => c.length)) / 146), 3, 18);
    this.people = Array.from({ length: this.count }, (_, i) => {
      const line = lines[i % lines.length];
      // Alternar ambas laderas. Los que salieron más temprano no se
      // reinician en la cabecera tras haber llegado abajo.
      const place = (i + 0.4) / this.count;
      return {
        line,
        lead: line.duration * place,
        pace: 0.83 + 0.09 * place,
        side: i % 2 ? 1 : -1,
        seed: 1.209 + i * 2.176,
        tail: 8.6 + (this.count - 1 - i) * 3.1,
        avoid: 0,
      };
    });
  }
  position(seconds, i, range = 450) {
    const person = this.people[i];
    const line = person.line,
      { course } = line;
    if (person.cycle) {
      // Si toda la pista queda fuera del alcance, ni siquiera hay que
      // consultar el reloj individual. La pausa y la vuelta a la cima
      // se deducen del reloj de la partida al volver a acercarse.
      const { x, z } = this.run;
      const pad = range + course.interval;
      if (x + pad < line.minX || x - pad > line.maxX || z + pad < line.minZ || z - pad > line.maxZ)
        return null;
    }
    if (person.hidden) return null;
    const travel = progress(person, seconds);
    const tail = person.tail;
    const stop = clamp(1 - (course.length - travel) / (2 * tail), 0, 1);
    const d = travel - tail * stop * stop;
    if (person.cycle) {
      // Los nodos están separados como máximo dos metros. Con un margen
      // de un intervalo podemos descartar a distancia antes de interpolar
      // la pose o de consultar la cota. Al entrar en el radio se usa at().
      const node = course.nodes[Math.min(course.n, Math.floor(d / course.interval))];
      const dx = node.x - this.run.x,
        dz = node.z - this.run.z;
      if (dx * dx + dz * dz > (range + course.interval) ** 2) return null;
    }
    return { travel, d, stop, q: course.at(d) };
  }
  // Relevo de la cabecera. Nadie aparece ni se esfuma delante del jugador:
  // el que ha llegado se queda aparcado mientras lo tenga cerca, y el que
  // vuelve a salir espera a estar lejos para dejarse ver.
  relay(person) {
    const { run: s } = this;
    const { line, lead, pace, cycle } = person;
    const clock = lead + pace * s.clock;
    const turn = Math.floor(clock / cycle);
    if (turn === person.turn && !person.hidden) return;
    const { nodes, length } = line.course;
    const gap = (q) => Math.hypot(q.x - s.x, q.z - s.z);
    if (turn !== person.turn) {
      person.stay = !person.hidden && gap(nodes.at(-1)) < 70;
      if (person.stay) return;
      person.turn = turn;
      person.hidden = true;
    }
    if (person.hidden && s.ticks % 24 === 0)
      person.hidden = gap(line.course.at(Math.min(length, travelled(line, clock % cycle)))) < SIGHT;
  }
  nearPlayer() {
    const s = this.run;
    for (let i = 0; i < this.count; i++) {
      const p = this.people[i];
      if (p.cycle) this.relay(p);
      // Una comprobación lejana se puede reutilizar varios pasos. El cálculo
      // de contacto cercano siempre se resuelve a 120 Hz.
      if (s.ticks < p.nextCheck) continue;
      const pos = this.position(s.clock, i, 120);
      if (!pos) {
        p.avoid = 0;
        p.nextCheck = s.ticks + 24;
        continue;
      }
      const dx = s.x - pos.q.x,
        dz = s.z - pos.q.z,
        r2 = dx * dx + dz * dz;
      p.nextCheck = s.ticks + (r2 > 120 * 120 ? 48 : r2 > 49 * 49 ? 10 : r2 > 15 * 15 ? 3 : 1);
      if (r2 > 48 * 48) {
        p.avoid = 0;
        continue;
      }
      if (!p.avoid) {
        const off = dx * Math.cos(pos.q.yaw) + dz * Math.sin(pos.q.yaw);
        p.avoid =
          ladoDeSalida(s, p.line.course, pos.d) || (Math.abs(off) > 1.65 ? -Math.sign(off) : p.side);
      }
      if (r2 > 13 * 13 || s.height > 1.91) continue;
      const other = this.sample(s.clock, i, pos);
      if (other && (s.x - other.x) ** 2 + (s.z - other.z) ** 2 < 0.73 ** 2) return true;
    }
    return false;
  }
  sample(seconds, i, pos = this.position(seconds, i)) {
    if (!pos) return null;
    const { q, travel, d, stop } = pos;
    const { line, pace, side, seed, avoid } = this.people[i];
    const { course } = line;
    const s = this.run;
    const distance = Math.hypot(q.x - s.x, q.z - s.z);
    if (distance > 450) return null;
    const park = smooth(stop);
    const phase = d * 0.078 + seed;
    const t = travel / course.interval;
    const k = Math.min(course.n - 1, Math.floor(t));
    const v = pace * mix(line.speed[k], line.speed[k + 1], t - k) * (1 - stop);
    const cos = Math.cos(q.yaw),
      sin = Math.sin(q.yaw);
    const before = course.at(d - 6),
      after = course.at(d + 6);
    const incline = clamp((before.y - after.y) / 12, 0, 0.65);
    const bend = wrap(after.yaw - before.yaw);
    const arc = smooth(1 - Math.abs(bend) * 0.84);
    // Una horquilla puede acercar dos tramos con sentidos opuestos. La
    // proximidad por sí sola no debe empujar a nadie hacia el carril vecino.
    const relative = (s.x - q.x) * cos + (s.z - q.z) * sin;
    // En una horquilla la proyección sobre el eje puede saltar al camino de
    // vuelta. El rumbo de los esquís y la distancia física siguen siendo
    // continuos, incluso cuando los dos tramos se tocan en el plano.
    const sameTrail = avoid && !s.course.open && course.def.id === s.course.def.id;
    let shared = 0,
      passing = 1,
      lateral = relative;
    if (sameTrail) {
      shared = smooth((Math.cos(s.yaw - q.yaw) + 0.75) / 1.25);
      if (bend * avoid > 0) {
        // Al abrirse por el interior, recoger la maniobra como un viraje
        // normal hasta que ambas trazadas coincidan. La normal en el otro
        // brazo de la curva exagera la separación lateral.
        passing = mix(arc, 1, shared * smooth((17 - distance) / 11));
        lateral = mix(s.p.offset, relative, arc);
      }
    } else if (avoid && !s.course.open && course.route?.sections[0][0] === s.course.route?.sections[0][0]) {
      // Dos itinerarios con distinta meta pueden compartir pista antes de
      // bifurcarse. Seguir dejando hueco mientras los ejes coinciden.
      const offset = (s.p.x - q.x) * cos + (s.p.z - q.z) * sin;
      const along = Math.cos(s.p.yaw - q.yaw);
      shared = smooth((3.5 - Math.abs(offset)) / 3) * smooth((along - 0.5) / 0.42);
    } else if (
      s.course.open &&
      avoid &&
      s.p?.onPiste &&
      course.route?.sections.some(([id]) => id === s.p.path?.id)
    )
      shared = smooth((Math.cos(s.p.yaw - q.yaw) + 0.4) / 0.8);
    const separate = sameTrail ? 1 - shared : (1 - shared) * smooth((Math.abs(relative) - 2.4) / 4.3);
    const change = avoid ? smooth((46 - distance) / 30) * (1 - separate) * passing : 0;
    const active = (1 - park) * (1 - 0.8 * change);
    const width = arc * (2.45 + 0.63 * Math.cos(seed));
    const curve = Math.sin(phase);
    const centre = course.aimAt(d);
    let offset = centre + width * curve;
    const flank = avoid || side;
    // Reservar algo más de espacio en el exterior de una curva compartida,
    // sin rebasar el margen que dejan los árboles en ese lado de la pista.
    let room = 9.3;
    if (s.course.open && shared && change) {
      const row = course.line[Math.round(d / (3 * course.interval))] ?? course.line.at(-1);
      room = mix(room, Math.min(11.3, row[flank < 0 ? 2 : 3] - 0.9), shared);
    }
    const pass = flank * clamp(flank * lateral + 3.68, 5.3, room) + 0.4 * curve;
    offset = mix(offset, pass, change);
    // Reservar el paso de la llegada si el final discurre por un lateral
    // de la pista. Los que descansan dejan margen para el siguiente esquiador.
    const arrival = park ? course.aimAt(course.length - this.people[i].tail) : 0;
    const rest = 8.1 + 0.55 * Math.cos(seed) + 2.15 * smooth((flank * arrival - 2) / 2);
    offset = mix(offset, flank * rest, park);
    offset = mix(offset, centre + curve * width * 0.4, separate * smooth((26 - distance) / 13));
    // Las protecciones de pista y las pilonas son las mismas que en el
    // paseo. Preferir un paso por el mismo lado si el hueco queda estrecho.
    const clear = (o) => this.space.free(q.x + cos * o, q.z + sin * o);
    if (!clear(offset)) {
      let ok = false;
      for (let j = 1; j <= 20 && !ok; j++)
        for (const sign of [flank, -flank]) {
          const test = offset + j * 0.54 * sign;
          if (Math.abs(test) < 11.6 && clear(test) && (!change || Math.abs(test - relative) > 1.21)) {
            offset = test;
            ok = true;
            break;
          }
        }
      if (!ok) return null;
    }
    const turn = Math.atan2((bend / 12 - curve * width * 0.078 ** 2) * v * v, 9.81) * active;
    const brake = clamp(0.7 * stop + 0.4 * incline + 0.27 * Math.abs(turn), 0, 1);
    return {
      x: q.x + cos * offset,
      z: q.z + sin * offset,
      d,
      offset,
      yaw: q.yaw + Math.atan(width * 0.078 * Math.cos(phase)) * active + park * side * 1.46,
      crouch: 0.21 * (1 - park),
      fore: 0.5 + 0.07 * active,
      ...carving(v, turn, brake, stop, seconds + seed),
    };
  }
}

// Cantos, carga y bastones de quien baja a la velocidad v con un peralte
// dado. Compartido por los acompañantes y por quienes dejan el telesilla.
export function carving(v, turn, brake, stop, beat) {
  const edge = clamp(turn * 1.35, -0.87, 0.87);
  const slip = brake * (1 - stop) * v * 0.42;
  const weight = 0.5 + edge * 0.43;
  return {
    skiAngle: turn * 0.32,
    bank: turn,
    brake,
    flex: 0.015 + 0.061 * Math.abs(turn),
    pressure: weight,
    edge,
    stance: 0.185 + 0.05 * brake,
    lead: 0.085 * turn,
    wedge: 0.11 * brake,
    pole: v < 4 && v > 1 ? beat % 1 : 0,
    impact: 0,
    height: 0,
    speed: v,
    slipL: slip,
    slipR: slip,
    forceL: 9.81 * Math.tan(turn) * weight,
    forceR: 9.81 * Math.tan(turn) * (1 - weight),
  };
}

// Un flujo por salida compartida. El reloj avanza con el esquiador y cada
// grupo regresa a la cabecera tras una pausa. No depende del encuadre.
export async function mountainTraffic(network, snow) {
  const people = [];
  let started = performance.now();
  for (const branches of network.sectors.values()) {
    const route = branches.reduce((a, b) => (a.distance >= b.distance ? a : b));
    const course = new Course([route], snow, route.def);
    course.route = route;
    lineOfSight(course);
    const line = schedule(course);
    line.minX = line.minZ = Infinity;
    line.maxX = line.maxZ = -Infinity;
    for (const { x, z } of course.nodes) {
      line.minX = Math.min(line.minX, x);
      line.maxX = Math.max(line.maxX, x);
      line.minZ = Math.min(line.minZ, z);
      line.maxZ = Math.max(line.maxZ, z);
    }
    const count = clamp(Math.round(course.length / 207), 1, 15);
    for (let i = 0; i < count; i++) {
      const n = people.length;
      const place = (i + 0.38) / count;
      people.push({
        line,
        lead: line.duration * place,
        pace: 0.81 + 0.15 * place,
        cycle: line.duration + 9,
        side: n % 2 ? 1 : -1,
        seed: 1.209 + n * 2.176,
        tail: 8.6 + 1.6 * (i % 8),
      });
    }
    if (performance.now() - started > 7) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      started = performance.now();
    }
  }
  return people;
}
