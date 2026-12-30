import { clamp, smooth } from './dem.js';

// Gesto de una persona, evaluado directamente en la hora de la escena.
// Sin integrar por cuadro, para poder parar la cámara y rebobinar la visita.
function pause(t, period, duration) {
  const x = t - Math.floor(t / period) * period;
  return smooth(x / 0.43) * smooth((duration - x) / 0.52);
}

export function ridingGesture(g, p, time, identity, player) {
  const phase = identity * 2.39996323;
  const moving = smooth(p.speed / 4.1);
  const rest = 1 - moving;
  const onSnow = p.airborne ? 0 : 1;
  const relax = (1 - 0.63 * p.crouch) * (1 - Math.min(1, Math.abs(p.bank))) * onSnow;
  const breath = Math.sin(time * (1.63 + 0.17 * Math.cos(phase)) + phase);
  const weight = Math.sin(time * 1.21 + phase * 1.31);
  // Levantar la vista hacia la salida de la curva. Al cruzarse cerca, los
  // ojos siguen brevemente al otro esquiador, sin alterar su zona de paso.
  let glance = 0;
  if (player) {
    const dx = player.x - p.x,
      dz = player.z - p.z;
    const r2 = dx * dx + dz * dz;
    if (r2 < 324) {
      const along = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
      const side = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
      glance =
        0.64 *
        smooth((324 - r2) / 244) *
        smooth((along + 7) / 6) *
        clamp(side / Math.max(2.6, along + 1), -1, 1);
    }
  }
  const check = pause(time + phase, 8.67, 2.28) - pause(time + phase + 5.9, 12.51, 2.03);
  const swing = relax * moving * (1 - p.pole) * Math.sin(2.34 * time + phase);
  const downhill = smooth((-p.pitch - 0.08) / 0.48);
  g.turn = clamp(
    glance * (0.44 + relax * 0.56) + rest * 0.58 * check + 0.17 * p.edge * moving + 0.032 * swing,
    -0.78,
    0.78
  );
  g.nod =
    relax * (0.027 * breath - rest * 0.17 * pause(time + phase * 2, 9.18, 1.68)) +
    0.053 * downhill * moving;
  g.twist = 0.29 * g.turn + 0.027 * swing;
  g.shift = (0.042 * rest * weight + 0.014 * swing) * onSnow;
  g.rise = (0.011 * breath * relax - 0.029 * moving * downhill) * onSnow;
  g.reach = 0.059 * swing + 0.052 * rest * weight;
  g.plant = rest * onSnow;
  return g;
}

// La vista permanece fija al observar el valle y se desvía hacia otro
// asiento de vez en cuando. Reducir el movimiento al montar y bajar.
export function chairGlance(time, id, settled, bar) {
  const phase = id * 1.73;
  const scan = pause(time + phase, 10.83, 3.42) - pause(time + phase + 4.9, 8.78, 2.66);
  const turn = 0.17 * Math.sin(time * 0.59 + phase) + 0.53 * scan;
  return turn * (0.42 + 0.58 * smooth(settled)) * (0.89 + 0.11 * smooth(bar));
}
