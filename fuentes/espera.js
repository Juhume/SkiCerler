import { clamp, mix, smooth } from './dem.js';

// Entrar en una postura, sostenerla y volver al reposo. El instante se toma
// del reloj de la visita para que la pausa y el rebobinado sean exactos.
function hold(t, start, end, ease) {
  return smooth((t - start) / ease) * smooth((end - t) / ease);
}

export function waitingGesture(g, { id, i, index, along }, seconds, strength = 1) {
  // Las prendas se repiten en otras sillas. Desfasar también por plaza y grupo.
  const seed = id * 1.71 + i * 2.13 + index * 0.739;
  const period = 13.8 + 1.6 * Math.sin(seed * 1.3);
  const local = seconds + seed * 2.31;
  const t = local - Math.floor(local / period) * period;
  // Quien ocupa la primera plaza mira hacia dentro de su grupo.
  const dir = i === 0 || (i === 1 && index % 2 === 1) ? 1 : -1;
  const boots = (id + index) % 3 === 0;
  const idle = smooth((-along - 9.41) / 1.27);
  const gate = hold(along, -10.6, -6.74, 1.19);
  const amount = strength * smooth((1.77 - along) / 2.26);
  const glance = hold(t, 0.24, 3.09, 0.62);
  const weight = hold(t, 0.63, 4.12, 1.07) - hold(t, 6.07, 9.86, 1.31);
  const check = idle * hold(t, 6.31, 9.3, 0.71);
  const scan = idle * (glance - 0.73 * hold(t, 10.37, 11.96, 0.55));
  const breath = Math.sin(1.59 * seconds + seed);
  // Los brazos del torno salen del lector a la izquierda de cada carril.
  const glanceAt = 0.72 * dir * scan - 0.4 * gate + (boots ? -0.14 * dir : id % 2 ? 0.35 : -0.35) * check;
  const resting = 0.23 * 1.84 * Math.sin(id * 2.7);
  const focus = Math.max(Math.abs(scan), check, gate);
  g.turn = amount * (glanceAt - resting * focus);
  g.nod = amount * (0.017 * breath - (boots ? 0.49 : 0.34) * check - 0.14 * gate);
  g.twist = amount * (0.21 * glanceAt + 0.052 * dir * check);
  g.shift = amount * dir * (0.033 * idle * weight + 0.016 * gate);
  g.rise = amount * (0.005 * breath - 0.014 * check - 0.008 * gate);
  g.lean = amount * ((boots ? 0.166 : 0.105) * check + 0.076 * gate);
  // Primero se mira el equipo y después se acerca la mano al puño del bastón.
  g.reach = boots ? 0 : amount * idle * hold(t, 6.65, 9.07, 0.76);
  return g;
}

// Una mano sujeta los dos bastones. La otra comprueba el agarre por
// encima del guante. Doblar el codo hacia abajo sin estirar la manga.
export function standingArm(g, side, carry, root, elbow, hand, amount) {
  if (g) {
    const reach = g.reach;
    hand.x += g.shift;
    hand.y += g.rise * 0.45;
    if (carry) {
      hand.x -= side * 0.081 * reach;
      hand.y += 0.038 * reach;
      hand.z -= 0.055 * reach;
    } else {
      hand.x = mix(hand.x, g.shift - side * 0.078, reach);
      hand.y = mix(hand.y, 1.265, reach);
      hand.z = mix(hand.z, -0.295, reach);
    }
  }
  // El codo está en el círculo de intersección de las dos esferas de
  // alcance. Mantenerlo junto al costado incluso al cruzar el antebrazo.
  const axis = hand.clone().sub(root);
  const d = axis.length();
  axis.multiplyScalar(1 / d);
  const along = (0.301 ** 2 - 0.286 ** 2 + d * d) / (2 * d);
  const radius = Math.sqrt(Math.max(0, 0.301 ** 2 - along ** 2));
  const arm = root.clone().addScaledVector(axis, along);
  const q = Math.hypot(axis.y, axis.z);
  const lateral = clamp((side * 0.216 + (g?.shift ?? 0) - arm.x) / q, -0.94 * radius, 0.94 * radius);
  const drop = Math.sqrt(Math.max(0, radius ** 2 - lateral ** 2));
  arm.x += q * lateral;
  arm.y += (axis.z * drop - axis.x * axis.y * lateral) / q;
  arm.z -= (axis.y * drop + axis.x * axis.z * lateral) / q;
  elbow.lerp(arm, amount);
}
