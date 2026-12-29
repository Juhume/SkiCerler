import { clamp, mix, smooth, wrap } from './dem.js';
import { SkiRun, defaultInput } from './esqui.js';
import { EdgeControl } from './dinamica.js';

// La postura del guía también actúa sobre resistencia, carga y velocidad.
// En cada recta se recoge y prepara el siguiente apoyo antes de girar.
// El mando manual conserva la transferencia de peso de Jornada.
export class TourRun extends SkiRun {
  constructor(course, surface) {
    super(course, 'guia', undefined, surface, true);
    this.glide = { ...defaultInput };
  }
  place(d, speed) {
    super.place(d, speed);
    this.edging = new EdgeControl();
  }
  step(input = defaultInput) {
    if (this.mode !== 'guia') return super.step(input);
    const pace = smooth((this.speed - 5.8) / 10.7);
    const open = 1 - smooth((Math.abs(this.bank) + 0.68 * Math.abs(this.turn) - 0.05) / 0.71);
    const bend = Math.abs(wrap(this.course.at(this.d + 32).yaw - this.p.yaw));
    const trail = 1 - smooth((bend - 0.09) / 0.427);
    const nearEnd = smooth((this.course.length - this.d - 41) / 64);
    this.glide.tuck = 0.664 * pace * open * trail * nearEnd * (1 - 0.82 * this.brake);
    super.step(this.glide);
  }
}

// Una vuelta que pasa por los quince enlaces de la red. Cada plano de
// entrada o salida se apoya en una pista o en un ramal real del cable.
export const stages = [
  ['perdiz', 'lift-19138545', 'basibe-nou', 'lift-991503599', 'alto-epic', 'lift-24307927'],
  ['barranco-oeste', 'lift-19138392', 'cogulla', 'robellons', 'lift-19138365', 'ardillas', 'lift-27153584'],
  [
    'labert',
    'pllanes',
    'lift-19138503',
    'mirador',
    'lift-19138537',
    'sarrau',
    'gallinero',
    'lift-19200708',
  ],
];

export function circuit(network, lines) {
  let total = 0,
    down = 0,
    drop = 0;
  const legs = [];
  for (const [light, keys] of stages.entries()) {
    for (const key of keys) {
      const route = network.byKey.get(key);
      const lift = route.lift ? lines.find((l) => l.data.id === route.id) : null;
      const length = lift ? lift.release - lift.mount : route.distance;
      if (!lift) {
        down += length;
        drop += route.drop;
      }
      legs.push({ route, light, length, start: total, index: legs.length });
      total += length;
    }
  }
  return { legs, total, down, drop };
}

export function locateLeg({ legs, total }, value) {
  const d = clamp(value, 0, total);
  if (d === total) return { index: legs.length - 1, fraction: 1 };
  const leg = legs.findLast((l) => l.start <= d);
  return { index: leg.index, fraction: clamp((d - leg.start) / leg.length, 0, 1) };
}

// La cámara sigue la física. Para enlazar virajes solo movemos el punto
// hacia el que mira el guía de la simulación, nunca el cuerpo o los esquís.
// El corredor es independiente de los demás esquiadores y de la Jornada.
export function carving(course, space) {
  const { nodes, n, interval, length } = course;
  const room = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const p = nodes[i],
      { d, yaw, x, z } = p;
    const a = nodes[Math.max(0, i - 12)],
      b = nodes[Math.min(n, i + 12)];
    const arc = Math.max(
      Math.abs(wrap(b.yaw - a.yaw)),
      Math.abs(wrap(b.yaw - yaw)),
      Math.abs(wrap(a.yaw - yaw))
    );
    const grade = (a.y - b.y) / Math.max(1, b.d - a.d);
    const bend = 1 - smooth((arc - 0.1) / 0.49);
    const pitch = smooth((grade - 0.056) / 0.121);
    const zone = smooth((d - 6) / 35) * smooth((length - 49 - d) / 52);
    const lane = course.line[Math.min(Math.round(i / 3), course.line.length - 1)];
    const wide = smooth((Math.min(lane[2], lane[3]) - 8) / 6);
    let margin = wide * zone * pitch * bend;
    // El primer cruce de Labert desemboca entre dos pinos. Dejar el
    // flanco libre a quien llega antes de tomar el siguiente viraje.
    if (course.route.key === 'labert') margin *= smooth((Math.abs(d - 255) - 19) / 61);
    if (margin > 0) {
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      // Recortar a ambos lados de pilonas, vallas, señalización y árboles.
      for (let j = -10; j <= 10; j += 1) {
        if (!space.free(x + j * c, z + j * s)) {
          margin = 0;
          break;
        }
      }
    }
    room[i] = Math.abs(course.aimAt(d)) > 0.001 ? 0 : margin;
  }
  const turns = new Float32Array(n + 1);
  const shift = (course.def.id * 1.325) % 6.283;
  for (let i = 0; i <= n; i++) {
    const d = nodes[i].d;
    let roomAhead = 1;
    for (let j = -17; j <= 17; j++) {
      const softness = smooth((Math.abs(j) - 3) / 14);
      roomAhead = Math.min(roomAhead, mix(room[clamp(i + j, 0, n)], 1, softness));
    }
    const phase = d * 0.074 + shift + 0.78 * Math.sin(d * 0.018);
    turns[i] = roomAhead * (6.74 + 0.66 * Math.cos(0.047 * d)) * Math.sin(phase);
    // El eje de Perdiz pasa a 40 cm de la baliza de la bifurcación.
    // Conservar un esquí de margen incluso al salir del giro con nieve suelta.
    if (course.route.key === 'perdiz') turns[i] -= 2.27 * smooth(1 - Math.abs(d - 1139) / 43);
  }
  const path = Object.create(course);
  path.aimAt = (d) => {
    const u = clamp(d / interval, 0, n);
    const i = Math.min(n - 1, Math.floor(u));
    const crossing=course.route.key === 'alto-epic' ? 1.8*smooth(1-Math.abs(d-223)/46) : 0;
    const landing=course.route.key === 'perdiz'?0.95*smooth(1-Math.abs(d-(length-66))/63):0;
    return course.aimAt(d) + mix(turns[i], turns[i + 1], u - i) + crossing+landing;
  };
  return path;
}
