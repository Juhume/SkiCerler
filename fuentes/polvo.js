import { Vector3 } from 'three';
import { mix, smooth } from './dem.js';
import { seeded } from './mallas.js';

// Coordenadas de mundo, metros y segundos. El mismo emisor sirve para la
// bajada interactiva y para recomponer los últimos instantes de una visita.
export class SnowSpray {
  constructor(snow, gpu, seed) {
    this.capacity = gpu ? 216 : 74;
    this.flakes = [];
    this.free = [];
    this.debt = [0, 0];
    this.prevTails = [new Vector3(), new Vector3()];
    this.prevTips = [new Vector3(), new Vector3()];
    this.reset(snow, seed);
  }
  reset(snow, seed) {
    this.snow = snow;
    this.random = seeded(seed);
    this.debt.fill(0);
    while (this.flakes.length) this.free.push(this.flakes.pop());
    this.hasTips = false;
    this.wasGrounded = false;
  }
  step(s, dt, tails, tips) {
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
    this.hasTips = false;
    for (const a of flakes) {
      a.age += dt;
      a.x += a.vx * dt;
      a.y += (a.vy - 4.905 * dt) * dt;
      a.z += a.vz * dt;
      a.vy -= 9.81 * dt;
      if (a.age < a.duration && a.y > this.snow.height(a.x, a.z)) {
        flakes[count++] = a;
        if (a.tip) this.hasTips = true;
      } else this.free.push(a);
    }
    flakes.length = count;
    // Trabajar en metros. Se reparten las partículas a lo largo de los dos
    // tramos que realmente han barrido las colas desde el último fotograma.
    for (let j = 0; j < 2; j++) {
      const k = j ? s.right : s.left,
        prev = this.prevTails[j],
        now = tails[j],
        nose = tips?.[j],
        lastNose = this.prevTips[j];
      if (!this.wasGrounded || prev.distanceToSquared(now) > 16) prev.copy(now);
      if (nose && (!this.wasGrounded || lastNose.distanceToSquared(nose) > 16)) lastNose.copy(nose);
      const volume = Math.min(
        1.7,
        Math.abs(k.slip) * 0.24 + 0.17 * Math.abs(k.edge) + 0.61 * s.impact + 0.39 * s.brake
      );
      const shear = volume * s.condition.spray * Math.sqrt(k.weight);
      // Si el canto barre nieve de lado, parte del mismo volumen sale por
      // la espátula. El límite se comparte entre las colas y las puntas.
      const front = nose
        ? 0.44 * smooth((Math.abs(k.slip) + 2.4 * s.brake + s.impact - 0.45) / 3.6) * smooth(s.load / 0.65)
        : 0;
      const trail = wake * (1 - smooth(volume * 4));
      this.debt[j] += dt * s.speed * (0.24 + trail + shear * (high ? 24 : 6));
      const n = s.airborne ? 0 : Math.min(16, Math.floor(this.debt[j]), capacity - count);
      this.debt[j] %= 1;
      for (let m = 0; m < n && flakes.length < capacity; m++) {
        const side = Math.abs(k.force) < 0.65 ? k.side : -Math.sign(k.force);
        const t = (m + roll()) / n;
        const tip = front > 0 && roll() < front;
        const from = tip ? lastNose : prev,
          to = tip ? nose : now;
        if (tip) this.hasTips = true;
        const lat = side * (0.04 + roll() * 0.1);
        const vx = side * (0.42 + 0.19 * s.speed * roll()) * (0.44 + volume);
        const vf = s.speed * ((tip ? 0.4 : 0.18) + 0.31 * roll());
        const cloud = roll() < (volume < 0.1 ? 0.34 : 0.49);
        // La nube de la cola se abre al abandonar el canto. Mantener el
        // grano más fino de las espátulas, junto a la cámara de los ojos.
        const radius = !cloud
          ? 0.007 + roll() * 0.02
          : tip
            ? (0.075 + roll() * 0.12) * (0.62 + 0.38 * smooth(4 * volume))
            : (0.094 + roll() * 0.164) * (0.63 + 0.54 * smooth(3 * volume));
        // Al morir se conserva el objeto, nunca su posición en la lista
        // de dibujo. Mantener el orden de mezcla y las tiradas de la semilla.
        const a = this.free.pop() || {};
        a.x = mix(from.x, to.x, t) + cs * lat;
        a.y = mix(from.y, to.y, t) + (tip ? -0.035 : 0.028);
        a.z = mix(from.z, to.z, t) + sn * lat;
        a.vx = cs * vx + sn * vf;
        a.vz = sn * vx - cs * vf;
        a.vy = 0.61 + roll() * (0.81 + 2.17 * volume) + vf * s.grade + vx * s.cross;
        a.age = 0;
        a.duration = 0.19 + roll() * 0.32;
        a.radius = tip ? radius * 0.48 : radius;
        a.cloud = cloud;
        a.tip = tip;
        flakes.push(a);
      }
      prev.copy(now);
      if (nose) lastNose.copy(nose);
    }
    this.wasGrounded = !s.airborne;
  }
  // Nieve que levanta un palo de puerta al dar contra la pista. Copos de la
  // espátula para que también se vean desde los ojos.
  spurt(x, z, dx, dz, force, seed) {
    const roll = seeded(seed);
    const n = Math.min(
      this.capacity - this.flakes.length,
      Math.round((this.capacity > 100 ? 16 : 6) * force)
    );
    for (let i = 0; i < n; i++) {
      const along = roll() ** 0.7;
      const a = this.free.pop() || {};
      a.x = x + dx * along;
      a.z = z + dz * along;
      a.y = this.snow.height(a.x, a.z) + 0.03;
      const angle = 2 * Math.PI * roll(),
        v = (0.2 + 0.8 * roll()) * force;
      a.vx = Math.cos(angle) * v;
      a.vz = Math.sin(angle) * v;
      a.vy = (0.7 + 1.4 * roll()) * force;
      a.age = 0;
      a.duration = 0.22 + 0.3 * roll();
      a.cloud = roll() < 0.4;
      a.radius = a.cloud ? 0.05 + 0.08 * roll() : 0.006 + 0.014 * roll();
      a.tip = true;
      this.flakes.push(a);
      this.hasTips = true;
    }
  }
}
