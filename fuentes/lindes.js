import crowns from '../datos/lindes.json' with { type: 'json' };
import { smooth, mix } from './dem.js';

// Semianchura visual. La copa se mide en la nube, el espacio libre
// junto a la rama y la transición son decisiones de diseño de la pista.
export function edgeAt(id, d, side) {
  let limit = 16;
  const nearby = crowns[id];
  if (!nearby) return limit;
  for (const [s, off, r] of nearby) {
    const along = Math.abs(s - d);
    if (off * side <= 0 || along >= 31) continue;
    const edge = Math.max(7.7, Math.abs(off) - r - 0.74);
    limit = Math.min(limit, mix(edge, 16, smooth((along - 3) / 28)));
  }
  return limit;
}

// En la vista general la polilínea original puede tener segmentos más
// largos que el recorte de una arboleda. Subdividir sin mover sus vértices.
export function verges(id, line) {
  if (!crowns[id]) return line;
  let d = 0;
  const fixed = [];
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [u, v] = line[i];
    const length = Math.hypot(u - x, v - z);
    const n = Math.max(1, Math.ceil(length / 5));
    for (let j = 0; j < n; j++) {
      const s = d + (length * j) / n;
      fixed.push([mix(x, u, j / n), mix(z, v, j / n), edgeAt(id, s, -1), edgeAt(id, s, 1)]);
    }
    d += length;
  }
  fixed.push([...line.at(-1), edgeAt(id, d, -1), edgeAt(id, d, 1)]);
  return fixed;
}
