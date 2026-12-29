import { Vector3 } from 'three';
import { mix, smooth } from './dem.js';
import { seeded } from './mallas.js';

// Coordenadas de mundo, metros y segundos. El mismo emisor sirve para la
// bajada interactiva y para recomponer los últimos instantes de una visita.
export class SnowSpray {
  constructor(snow, gpu, seed) {
    this.snow = snow;
    this.capacity = gpu ? 216 : 74;
    this.random = seeded(seed);
    this.flakes = [];
    this.debt = [0, 0];
    this.prevTails = [new Vector3(), new Vector3()];
    this.wasGrounded = false;
  }
  step(s, dt, tails) {
    const sn = Math.sin(s.yaw),
      cs = Math.cos(s.yaw);
    const flakes = this.flakes;
    const capacity = this.capacity;
    const roll = this.random;
    const high = capacity > 100;
    // Incluso en paralelo las colas levantan una estela fina al acelerar.
    // En derrape ya hay nieve arrancada por los cantos y prevalece esa nube.
    const wake = smooth((s.speed - 6) / 17) * s.condition.spray * (high ? 2.73 : 0.61);
    let count = 0;
    for (const a of flakes) {
      a.age += dt;
      a.x += a.vx * dt;
      a.y += (a.vy - 4.905 * dt) * dt;
      a.z += a.vz * dt;
      a.vy -= 9.81 * dt;
      if (a.age < a.duration && a.y > this.snow.height(a.x, a.z)) flakes[count++] = a;
    }
    flakes.length = count;
    // Trabajar en metros. Se reparten las partículas a lo largo de los dos
    // tramos que realmente han barrido las colas desde el último fotograma.
    for (const k of [s.left, s.right]) {
      const j = k.side < 0 ? 0 : 1,
        prev = this.prevTails[j],
        now = tails[j];
      if (!this.wasGrounded || prev.distanceToSquared(now) > 16) prev.copy(now);
      const volume = Math.min(
        1.7,
        Math.abs(k.slip) * 0.24 + 0.17 * Math.abs(k.edge) + 0.61 * s.impact + 0.39 * s.brake
      );
      const shear = volume * s.condition.spray * Math.sqrt(k.weight);
      const trail = wake * (1 - smooth(volume * 4));
      this.debt[j] += dt * s.speed * (0.24 + trail + shear * (high ? 24 : 6));
      const n = s.airborne ? 0 : Math.min(16, Math.floor(this.debt[j]), capacity - count);
      this.debt[j] %= 1;
      for (let m = 0; m < n && flakes.length < capacity; m++) {
        const side = Math.abs(k.force) < 0.65 ? k.side : -Math.sign(k.force);
        const t = (m + roll()) / n;
        const lat = side * (0.04 + roll() * 0.1);
        const vx = side * (0.42 + 0.19 * s.speed * roll()) * (0.44 + volume);
        const vf = s.speed * (0.18 + 0.31 * roll());
        const cloud = roll() < (volume < 0.1 ? 0.34 : 0.49);
        flakes.push({
          x: mix(prev.x, now.x, t) + cs * lat,
          y: mix(prev.y, now.y, t) + 0.028,
          z: mix(prev.z, now.z, t) + sn * lat,
          vx: cs * vx + sn * vf,
          vz: sn * vx - cs * vf,
          vy: 0.61 + roll() * (0.81 + 2.17 * volume) + vf * s.grade + vx * s.cross,
          age: 0,
          duration: 0.19 + roll() * 0.32,
          radius: cloud
            ? (0.094 + roll() * 0.164) * (0.63 + 0.54 * smooth(3 * volume))
            : 0.007 + roll() * 0.02,
          cloud,
        });
      }
      prev.copy(now);
    }
    this.wasGrounded = !s.airborne;
  }
}
