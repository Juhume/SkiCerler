import { deflateSync } from 'node:zlib';
import { SkiRun } from '../fuentes/esqui.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { clamp, wrap } from '../fuentes/dem.js';

// Dos descensos recreativos calculados durante la compilación. El navegador
// interpola el estado a 5 Hz sin simular a decenas de personas a 120 Hz.
// La dirección anticipa la curva y el freno busca una velocidad de paseo.
function record(course, id) {
  const s = new SkiRun(course, 'libre');
  let keys = {};
  const slalom = id === 0;
  const frames = [];
  while (!s.completed && s.clock < 300) {
    if (s.ticks % 5 === 0) {
      const d = s.d,
        speed = s.speed;
      const look = 3.9 + 0.68 * speed;
      const targetD = d + look;
      const phase = (id + 1) * 1.957;
      const width = course.def.slug === 'ampriu' ? 1.31 : 3.85;
      let offset =
        0.57 * course.racingLine(targetD) + width * Math.sin(phase + targetD * (slalom ? 0.095 : 0.079));
      // En Cogulla hay una pilona junto al eje. Pasar por el lado izquierdo.
      if (course.def.slug === 'cogulla')
        offset += (-1.6 - offset) * Math.exp(-((targetD - 1053) ** 2) / 326);
      const p = course.at(targetD, offset);
      const err = wrap(Math.atan2(p.x - s.x, s.z - p.z) - s.yaw);
      const arc = Math.abs(wrap(course.at(targetD + 8).yaw - s.yaw));
      const v = course.def.slug === 'ampriu' ? 8.1 : 12.7 + 1.93 * Math.sin(phase + d * 0.021);
      const brake = clamp(0.65 * (speed - v) + Math.max(0, arc * speed - 6) * 0.18, 0, 1);
      keys = { steer: clamp(err * 4.3 - s.turn * 0.232, -1, 1), brake, tuck: speed < 3 };
    }
    if (s.ticks % 24 === 0) {
      frames.push([
        Math.round(s.x * 100),
        Math.round(s.z * 100),
        ...[
          s.yaw,
          s.skiAngle,
          s.bank,
          s.crouch,
          s.brake,
          s.flex,
          s.pressure,
          s.edge,
          s.stance,
          s.lead,
          s.wedge,
          s.pole,
          s.fore,
          s.impact,
          s.height,
        ].map((v) => Math.round(v * 1000)),
        ...[s.speed, s.left.slip, s.right.slip, s.left.force, s.right.force].map((v) =>
          Math.round(v * 100)
        ),
        // Abscisa y distancia lateral a la pista para apartarse al adelantar.
        Math.round(s.d * 100),
        Math.round(s.p.offset * 100),
      ]);
    }
    s.step(keys);
  }
  if (!s.completed || s.recovered) throw Error('Trazada interrumpida en ' + course.def.name);
  return frames;
}

// Visitantes por pista. Sin cifra propia, uno cada 110 m de eje, como en
// las rojas y la negra, entre cuatro y dieciséis.
const people = { ampriu: 5, labert: 16, cogulla: 12, marmotas: 10 };
export function trajectories(paths, snow) {
  const trails = CIRCUITS.map((def) => {
    const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
    const count = people[def.slug] ?? clamp(Math.round(course.length / 110), 4, 16);
    return { id: def.id, count, lines: [record(course, 0), record(course, 1)] };
  });
  return deflateSync(JSON.stringify(trails), { level: 9 }).toString('base64');
}
