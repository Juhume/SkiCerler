import crowns from '../datos/lindes.json' with { type: 'json' };
import sections from '../datos/margenes.json' with { type: 'json' };
import { clamp, smooth, mix } from './dem.js';

// Pares izquierda/derecha respecto al sentido del eje, en cuartos de metro.
// La nieve, los esquiadores y las balizas comparten el mismo borde. La
// distancia entre secciones se ajusta a la longitud de cada eje.
export function edgeAt(id, d, side) {
  let limit = 16;
  const section = sections.widths[id];
  if (section) {
    const widths = section.values;
    const t = clamp(d / section.step, 0, widths.length / 2 - 1);
    const i = Math.min(t | 0, widths.length / 2 - 2);
    const j = 2 * i + (side > 0 ? 1 : 0);
    limit = 0.25 * mix(widths[j], widths[j + 2], t - i);
  }
  const nearby = crowns[id];
  if (!nearby) return limit;
  for (const [s, off, r] of nearby) {
    const along = Math.abs(s - d);
    if (off * side <= 0 || along >= 31) continue;
    const edge = Math.max(7.7, Math.abs(off) - r - 0.74);
    limit = Math.min(limit, mix(edge, limit, smooth((along - 3) / 28)));
  }
  return limit;
}

// En la vista general la polilínea original puede tener segmentos más
// largos que el recorte de una arboleda. Subdividir sin mover sus vértices.
export function verges(id, line) {
  if (!crowns[id] && !sections.widths[id]) return line;
  let d = 0;
  const fixed = [];
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [u, v] = line[i];
    const length = Math.hypot(u - x, v - z);
    const n = Math.max(1, Math.ceil(length / (crowns[id] ? 5 : sections.step)));
    for (let j = 0; j < n; j++) {
      const s = d + (length * j) / n;
      fixed.push([mix(x, u, j / n), mix(z, v, j / n), edgeAt(id, s, -1), edgeAt(id, s, 1)]);
    }
    d += length;
  }
  fixed.push([...line.at(-1), edgeAt(id, d, -1), edgeAt(id, d, 1)]);
  return fixed;
}
