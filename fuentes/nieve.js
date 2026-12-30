import { inflate } from './codec.js';
import { snowHeights } from './teselas_nieve.js';

// El paso sigue siendo de 1 m incluso si el renderizador cambia de calidad.
// Cada bloque contiene también su última fila y columna, comunes al vecino.
export function gridFor([x, z, x1, z1], size, blocks) {
  const w = x1 - x + 1,
    l = z1 - z + 1;
  const values = new Float32Array(w * l);
  const tile = new Float32Array((size + 1) ** 2);
  for (let j = z; j < z1; j += size)
    for (let i = x; i < x1; i += size) {
      const [base, text, table] = blocks[i + ',' + j];
      if (table) {
        snowHeights(text, table, tile);
        for (let k = 0; k < tile.length; k++) tile[k] = base + tile[k] / 64;
      } else inflate(text, size + 1, base, 64, size + 1, tile);
      for (let k = 0; k <= size; k++)
        values.set(tile.subarray(k * (size + 1), (k + 1) * (size + 1)), (j - z + k) * w + i - x);
    }
  return { x, z, w, l, step: 1, values };
}

// Fuera de una ruta no hay un rectángulo pequeño que contenga todas las
// bajadas. Mantener la precisión de origen (1/64 m) y solo las teselas
// existentes. Un índice cero indica que en ese punto se usa el MDT base.
export async function openGrid(blocks, cooperative = false) {
  const keys = Object.keys(blocks);
  const index = new Uint16Array(64 * 64);
  const bases = new Float32Array(keys.length);
  const size = 129 * 129;
  const values = new Uint16Array(keys.length * size);
  for (let i = 0; i < keys.length; i++) {
    const [x, z] = keys[i].split(',').map(Number);
    const [base, text, table] = blocks[keys[i]];
    if (x % 128 || z % 128 || Math.max(Math.abs(x), Math.abs(z)) >= 4096)
      throw Error('Tesela fuera del dominio de Cerler');
    index[32 + (x >> 7) + (32 + (z >> 7)) * 64] = i + 1;
    bases[i] = base;
    const out = values.subarray(i * size, (i + 1) * size);
    if (table) snowHeights(text, table, out);
    else inflate(text, 129, 0, 1, 129, out);
    if (cooperative && i % 24 === 23) await new Promise((ok) => setTimeout(ok, 0));
  }
  return { values, bases, index };
}
