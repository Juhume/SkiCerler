import { clamp, mix, wrap } from './dem.js';
import { bodyFields } from './cuerpo.js';
import { STEP, sampleFlight } from './dinamica.js';

// Interpolar entre dos estados físicos ya resueltos. A 90 Hz una imagen
// puede contener uno o dos pasos de física. La cámara no debe heredar esos
// saltos de tiempo. El reloj oficial y todos los controles siguen a 120 Hz.
const fields = [
  'x',
  'y',
  'z',
  'yaw',
  'speed',
  'clock',
  'd',
  'airTurn',
  'airTime',
  'airDistance',
  'bank',
  'brake',
  'charge',
  'cross',
  'crouch',
  'edge',
  'flex',
  'flexRate',
  'fore',
  'grade',
  'height',
  'impact',
  'lead',
  'load',
  'pitch',
  'pole',
  'pressure',
  'push',
  'roll',
  'skiAngle',
  'skid',
  'slope',
  'stance',
  'steer',
  'tuck',
  'turn',
  'wedge',
  ...bodyFields,
];
const footFields = ['x', 'z', 'rise', 'bump', 'slip', 'edge', 'force', 'weight', 'bend', 'yaw'];
export { fields as poseFields, footFields };
const pose = () => ({ left: { side: -1 }, right: { side: 1 } });
const angle = (a, b, t) => a + wrap(b - a) * t;

export function crossingSpeed(current, previous, fraction) {
  const f = current.flight;
  if (!f) return mix(previous, current.speed, fraction);
  if (fraction >= f.until && !current.airborne) return current.speed;
  return Math.hypot(f.forward + fraction * f.df, f.up + fraction * f.du);
}

export class RideMotion {
  constructor() {
    this.before = pose();
    this.frame = pose();
    this.invalidate();
  }
  invalidate() {
    this.tick = -1;
  }
  remember(s) {
    this.tick = s.ticks + 1;
    const prev = this.before;
    prev.airborne = s.airborne;
    prev.veer = s.veer;
    for (const k of fields) prev[k] = s[k];
    for (const k of footFields) {
      prev.left[k] = s.left[k];
      prev.right[k] = s.right[k];
    }
  }
  sample(s) {
    if (this.tick !== s.ticks || s.completed) return s;
    const t = clamp(s.acc / STEP, 0, 1),
      p = this.before,
      out = this.frame;
    for (const k of fields) out[k] = mix(p[k], s[k], t);
    out.yaw = angle(p.yaw, s.yaw, t);
    // La toma y el fantasma no lo guardan: allí el giro ya se reparte entre dos muestras.
    out.veer = mix(p.veer, s.veer, t);
    out.freeSki = s.freeSki;
    out.forward = s.forward;
    out.wasJump = s.wasJump;
    out.stretch = s.stretch;
    out.next = s.next;
    out.snow = s.snow;
    out.condition = s.condition;
    out.hits = s.hits;
    const f = s.flight;
    if (f) {
      if (s.airborne || t < f.until) {
        // El contador anterior se conserva al esquiar después de aterrizar.
        // Un nuevo salto empieza desde cero, incluso entre dos muestras.
        out.airDistance = (p.airborne ? p.airDistance : 0) + sampleFlight(f, t, out);
        out.airTime = (p.airborne ? p.airTime : 0) + t * STEP;
        out.airborne = true;
        out.height = Math.max(0, out.y - s.snow.contactHeight(out.x, out.z));
      } else {
        const u = f.until === 1 ? 1 : (t - f.until) / (1 - f.until);
        out.x = mix(f.touchX, s.x, u);
        out.y = mix(f.touchY, s.y, u);
        out.z = mix(f.touchZ, s.z, u);
        out.speed = s.speed;
        out.airTime = s.airTime;
        out.airDistance = s.airDistance;
        out.height = 0;
        out.airborne = false;
      }
    } else {
      // Movimiento con aceleración constante durante una fracción de paso.
      const total = p.speed + s.speed;
      const u = total > 0 ? (t * (2 * p.speed + t * (s.speed - p.speed))) / total : t;
      out.x = mix(p.x, s.x, u);
      out.y = mix(p.y, s.y, u);
      out.z = mix(p.z, s.z, u);
      out.airborne = false;
    }
    const footTime = f && !out.airborne ? 1 : t;
    for (const k of footFields) {
      out.left[k] = mix(p.left[k], s.left[k], footTime);
      out.right[k] = mix(p.right[k], s.right[k], footTime);
    }
    out.left.yaw = angle(p.left.yaw, s.left.yaw, footTime);
    out.right.yaw = angle(p.right.yaw, s.right.yaw, footTime);
    return out;
  }
}
