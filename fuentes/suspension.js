import { mix, smooth } from './dem.js';

// Péndulo de la silla. La pinza sigue el cable y la bancada gira
// respecto al eje horizontal de la suspensión. La trayectoria periódica
// se resuelve una vez por remonte, también al rebobinar la visita.
export class Suspension {
  constructor(line) {
    const { travel, speed, spans } = line;
    const steps = Math.ceil((16 * travel) / speed);
    this.scale = steps / travel;
    const dt = travel / (speed * steps);
    const v = new Float32Array(steps);
    const angle = (this.angle = new Float32Array(steps + 1));
    // Velocidad horizontal hacia delante de la pinza. Incorpora tanto la
    // inclinación del vano como el régimen reducido de una desembragable.
    for (let i = 0, k = 0; i < steps; i++) {
      const d = (i + 0.5) / this.scale;
      while (d >= spans[k].until) k++;
      const b = spans[k];
      v[i] = (speed * b.run) / b.interval;
      const t = (d - b.progress) / b.interval;
      const free = mix(b.fromStation, b.toStation, t);
      angle[i] = b.turn ? 0 : free;
    }
    // Poleas y neumáticos reparten la aceleración en el tiempo.
    // Filtrado en los dos sentidos para no retrasar el paso por la torre.
    const blend = 1 - Math.exp(-dt / 0.46);
    for (let i = 1; i < steps; i++) v[i] = mix(v[i - 1], v[i], blend);
    for (let i = steps - 2; i >= 0; i--) v[i] = mix(v[i + 1], v[i], blend);

    // Longitud efectiva hasta el centro de masas y amortiguación
    // estimadas. Aproximación de ángulo pequeño con un límite suave.
    const length = 2.61,
      damping = 1.34,
      limit = 0.041;
    let theta = 0,
      omega = 0;
    for (let i = 1; i < steps; i++) {
      const guide = smooth((angle[i] - 3.54) / 7.6);
      // En las desembragables, el guiado de la terminal absorbe parte
      // del impulso de los neumáticos hasta soltar la suspensión.
      const response = line.freeGrip ? mix(0.3, 1, smooth((angle[i] - 13) / 8)) : 1;
      if (!guide) {
        theta = omega = angle[i] = 0;
        continue;
      }
      omega -= (response * (v[i] - v[i - 1])) / length + dt * ((9.81 / length) * theta + damping * omega);
      theta += omega * dt;
      angle[i] = (guide * theta) / Math.sqrt(1 + (theta / limit) ** 2);
    }
    angle[0] = angle[steps] = 0;
  }
  at(distance) {
    const t = distance * this.scale;
    const j = Math.max(0, Math.min(this.angle.length - 2, Math.floor(t)));
    return mix(this.angle[j], this.angle[j + 1], t - j);
  }
}

// Origen en el pasador superior. +X es transversal, +Z hacia el respaldo.
// Se usa la misma transformación para la barra, los viajeros y la vista.
export function anchor(p, across, up, back, pitch = p.pitch) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const local = up * sp + back * cp;
  return [p.x + c * across - s * local, p.y + up * cp - back * sp, p.z + s * across + c * local];
}
