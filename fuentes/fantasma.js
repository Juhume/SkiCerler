import { Vector3 } from 'three';

// Cómo se ve el fantasma desde la cámara. Se dibuja siempre, también codo con
// codo, que es cuando más importa. Sólo se aparta lo que estorba:
//  · Alineado delante, el cuerpo propio lo tapaba y sólo asomaba la cabeza,
//    como un gorro cian. Se acerca a la cámara por sus propios rayos hasta
//    quedar justo delante del esquiador: en pantalla es idéntico, pero se ve
//    entero y translúcido.
//  · Entre la cámara y el esquiador, o encima de él, se aclara para no taparlo.
//  · Muy cerca de la cámara, o con ella dentro, se desvanece.
// Es sólo dibujo: la simulación y las marcas no lo conocen.

const HEIGHT = 1.65,
  RADIUS = 0.42,
  CHEST = 0.9,
  // De la espalda al pecho del esquiador, con holgura.
  BACK = 0.75,
  // Del pecho del fantasma a la cola de sus esquís.
  LENGTH = 1.25;

const view = new Vector3();
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// El cuerpo como un segmento de los pies a la cabeza, en el espacio de la
// cámara dividido por la profundidad: así se compara en pantalla sin conocer
// el campo de visión ni el formato.
function body(p, cam) {
  const m = cam.matrixWorldInverse;
  const feet = view.set(p.x, p.y, p.z).applyMatrix4(m).clone();
  const head = view.set(p.x, p.y + HEIGHT, p.z).applyMatrix4(m).clone();
  const chest = view.set(p.x, p.y + CHEST, p.z).applyMatrix4(m);
  const depth = -chest.z;
  if (-feet.z < 0.05 || -head.z < 0.05) return { depth, seen: false };
  return {
    depth,
    seen: true,
    a: [feet.x / -feet.z, feet.y / -feet.z],
    b: [head.x / -head.z, head.y / -head.z],
    r: RADIUS / Math.max(depth, 0.05),
  };
}

function pointGap([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function crosses(a, b, c, d) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
function segmentGap(a, b, c, d) {
  if (crosses(a, b, c, d)) return 0;
  return Math.min(pointGap(a, c, d), pointGap(b, c, d), pointGap(c, a, b), pointGap(d, a, b));
}

// La distancia de la cámara al segmento del cuerpo, en metros.
function reach(eye, p) {
  const y = Math.min(p.y + HEIGHT, Math.max(p.y, eye.y));
  return Math.hypot(eye.x - p.x, eye.y - y, eye.z - p.z);
}

// alpha multiplica la opacidad propia del fantasma; pull escala sus vértices
// respecto al ojo (1 = sin cambios). Con external a false la cámara va en los
// ojos del esquiador y no hay cuerpo propio que lo tape.
export function ghostLook(ghost, player, cam, external) {
  const eye = cam.position;
  let alpha = smooth(0.8, 2.4, reach(eye, ghost));
  if (!external || alpha <= 0) return { alpha, pull: 1 };
  const g = body(ghost, cam),
    p = body(player, cam);
  if (!g.seen || !p.seen) return { alpha, pull: 1 };
  const gap = segmentGap(g.a, g.b, p.a, p.b),
    reachBoth = g.r + p.r;
  const overlap = 1 - smooth(0.7 * reachBoth, 1.25 * reachBoth, gap);
  // Cuánto se interpone entre la cámara y el esquiador: 0 detrás, 1 delante.
  const between = smooth(0, 1.5, p.depth - g.depth);
  const together = 1 - smooth(0.3, 1, Math.hypot(ghost.x - player.x, ghost.z - player.z));
  alpha *= mix(1, mix(0.65, 0.3, between), overlap) * mix(1, 0.45, together);
  // Todo el fantasma, colas de los esquís incluidas, por delante de la espalda.
  const front = p.depth - BACK,
    tail = g.depth + LENGTH;
  const pull = overlap > 0 && front > 0.3 && tail > front ? front / tail : 1;
  return { alpha, pull };
}

// Aplica la mirada a la malla ya posada: siete números por vértice, posición
// y color con opacidad. Escalar respecto al ojo no cambia la proyección.
export function veil(athlete, { alpha, pull }, eye) {
  if (alpha === 1 && pull === 1) return;
  const d = athlete.data,
    end = athlete.n * 7;
  for (let q = 0; q < end; q += 7) {
    if (pull !== 1) {
      d[q] = eye.x + (d[q] - eye.x) * pull;
      d[q + 1] = eye.y + (d[q + 1] - eye.y) * pull;
      d[q + 2] = eye.z + (d[q + 2] - eye.z) * pull;
    }
    d[q + 6] *= alpha;
  }
}
