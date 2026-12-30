// Propuesta de juego desde la salida alta hasta la base. El orden sigue
// el plano de Cerler. Los ejes de OSM incluyen el ajuste del Camino del Sarrau.
// Los dos enlaces en la explanada de Colladeta parten de la confluencia
// de Perdiz Blanca y Barranco, sin atravesar el desembarque de Batisielles.
const sections = [
  [1560605893, 27161384], // Perdiz Blanca
  [1255309881, 488043631, 1548589535, 27160688], // Colladeta y Camino del Sarrau
  [37721321, 1580010768, 231241161, 231241024, 27153839], // Robellons y Zona Snowy
  [1580171297, 1516572286, 208557278], // Enlace de Fontanals y Camino Les Pllanes
  [23320153], // Les Pllanes
];
const places = ['Colladeta', 'Cota 2000', 'Robellons', 'Les Pllanes', 'El Molino'];
const dist = ([x, z], [u, v]) => Math.hypot(u - x, v - z);

export function valleyRoute(data) {
  const paths = new Map(data.paths.map((path) => [path.id, path.line]));
  let meters = 0;
  const line = [],
    gaps = [];
  const stops = sections.map((group, i) => {
    const start = Math.max(0, line.length - 1);
    for (const id of group) {
      const part = paths.get(id);
      const gap = line.length ? dist(line.at(-1), part[0]) : 0;
      if (gap) {
        gaps.push({ index: line.length, meters: gap });
        meters += gap;
      }
      meters += data.profiles[id].distance;
      line.push(...(gap || !line.length ? part : part.slice(1)));
    }
    const [x, z] = line.at(-1);
    return { start, end: line.length - 1, x, z, name: places[i], radius: i === 4 ? 36 : 55 };
  });
  return { line, stops, gaps, meters };
}

// Los cinco pasos observan el recorrido. Nunca influyen en las órdenes,
// las colisiones ni el coeficiente de rozamiento de la nieve.
export class ValleyRun {
  constructor(route) {
    this.route = route;
    this.count = 0;
  }
  get next() {
    return this.route.stops[this.count];
  }
  step(s) {
    const p = this.next;
    if (!p || s.airborne || (s.x - p.x) ** 2 + (s.z - p.z) ** 2 > p.radius ** 2) return;
    this.count++;
    s.event('valley', p.name);
  }
  // Solo para la flecha del mapa. Mirar unos 50 m por delante de la
  // proyección sobre el tramo pendiente evita apuntar al fondo de un valle
  // al otro lado de una loma. Fuera de la ruta se ofrece volver a ella.
  cue(s) {
    const p = this.next;
    if (!p) return null;
    const { line } = this.route;
    let best = Infinity,
      x,
      z,
      end;
    for (let i = p.start + 1; i <= p.end; i++) {
      const [a, b] = line[i - 1],
        [u, v] = line[i],
        dx = u - a,
        dz = v - b;
      const t = Math.max(0, Math.min(1, ((s.x - a) * dx + (s.z - b) * dz) / (dx * dx + dz * dz)));
      const r = a + t * dx,
        h = b + t * dz,
        d = (r - s.x) ** 2 + (h - s.z) ** 2;
      if (d < best) {
        best = d;
        x = r;
        z = h;
        end = i;
      }
    }
    let remaining = best > 55 * 55 ? 0 : 50;
    for (let i = end; remaining > 0 && i <= p.end; i++) {
      const [u, v] = line[i],
        length = Math.hypot(u - x, v - z);
      if (!length) continue;
      const t = Math.min(1, remaining / length);
      x += (u - x) * t;
      z += (v - z) * t;
      remaining -= length;
    }
    return { x, z, far: best > 110 * 110 };
  }
}
