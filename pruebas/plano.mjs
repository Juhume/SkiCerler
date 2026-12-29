import { SkiRun } from '../fuentes/esqui.js';
import { DEG } from '../fuentes/dem.js';

// Pista analítica, con coordenadas en metros. Se aísla un efecto por ensayo
// sin modificar la cartografía ni aleatorizar las condiciones de la bajada.
export function plane(v = 0, pitch = 0, roll = 0, surface = 'pista', feature = () => 0) {
  const height = (x, z) => 2000 + z * Math.tan(pitch * DEG) + x * Math.tan(roll * DEG) + feature(x, z);
  const snow = {
    height,
    contactHeight: height,
    grade(x, z, a, d = 1.65) {
      const l = Math.sin(a) * d,
        m = -Math.cos(a) * d;
      return (height(x + l, z + m) - height(x - l, z - m)) / (2 * d);
    },
  };
  const course = {
    length: 5000,
    snow,
    gates: [],
    at(d) {
      return { d, x: 0, z: -d, y: height(0, -d), yaw: 0 };
    },
    locate(x, z) {
      return { d: -z, x, z, offset: x, error: 0, yaw: 0 };
    },
    splits: [4890, 4970, 5000],
    finish: { r: 100 },
  };
  const r = new SkiRun(course, 'libre', () => {}, surface);
  r.place(0, v);
  return r;
}
