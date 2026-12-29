import { inflate } from './codec.js';

// El paso sigue siendo de 1 m incluso si el renderizador cambia de calidad.
// Cada bloque contiene también su última fila y columna, comunes al vecino.
export function gridFor([x, z, x1, z1], size, blocks) {
  const w = x1 - x + 1,
    l = z1 - z + 1;
  const values = new Float32Array(w * l);
  for (let j = z; j < z1; j += size)
    for (let i = x; i < x1; i += size) {
      const [base, text] = blocks[i + ',' + j];
      const tile = inflate(text, size + 1, base, 64);
      for (let k = 0; k <= size; k++)
        values.set(tile.subarray(k * (size + 1), (k + 1) * (size + 1)), (j - z + k) * w + i - x);
    }
  return { x, z, w, l, step: 1, values };
}
