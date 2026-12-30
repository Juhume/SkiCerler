// Controles sin códec nuevo. El campo delta indica el subconjunto de palabras filtrado.
// 1 = índices, 2 = posiciones e índices, 3 = ambos con bytes bajos y altos por separado.
import { deflateSync, inflateSync } from 'node:zlib';

function writeDelta(raw, offset, count, separate) {
  const values = new Uint16Array(raw.buffer, raw.byteOffset + offset, count);
  const bytes = new Uint8Array(2 * count);
  let prev = 0;
  for (let i = 0; i < count; i++) {
    // Residuo módulo 65536. El paso de -1 a 0 y los saltos de eje siguen siendo reversibles.
    const delta = ((values[i] - prev) << 16) >> 16;
    prev = values[i];
    const code = (delta << 1) ^ (delta >> 15);
    const k = separate ? i : 2 * i;
    bytes[k] = code;
    bytes[k + (separate ? count : 1)] = code >>> 8;
  }
  raw.set(bytes, offset);
}

export function packDelta(part, mode) {
  const { mesh, n, j } = part;
  const raw = inflateSync(Buffer.from(mesh, 'base64'));
  if (mode >= 2) writeDelta(raw, 0, 3 * n, mode === 3);
  writeDelta(raw, 14 * n, j, mode === 3);
  return {
    ...part,
    mesh: deflateSync(raw, { level: 9 }).toString('base64'),
    delta: mode === 3 ? true : mode,
  };
}

// La variante 3 permite liberar los 14 bytes/vértice que de otro modo quedarían
// referenciados por index.buffer. Las demás usan las vistas originales de Part.
function restoreDelta(words) {
  let prev = 0;
  for (let i = 0; i < words.length; i++) {
    const code = words[i] & 65535;
    words[i] = prev += (code >>> 1) ^ -(code & 1);
  }
  return words;
}

export function readSplitDelta(raw, offset, out) {
  const count = out.length;
  let prev = 0;
  for (let i = 0; i < count; i++) {
    const code = raw[offset + i] | (raw[offset + count + i] << 8);
    out[i] = prev += (code >>> 1) ^ -(code & 1);
  }
  return out;
}

export function restore(raw, n, j, mode) {
  if (mode === 3) {
    return {
      pos: readSplitDelta(raw, 0, new Int16Array(3 * n)),
      index: readSplitDelta(raw, 14 * n, new Uint16Array(j)),
    };
  }
  const pos = new Int16Array(raw.buffer, raw.byteOffset, 3 * n);
  const index = new Uint16Array(raw.buffer, raw.byteOffset + 14 * n, j);
  if (mode === 2) restoreDelta(pos);
  if (mode) restoreDelta(index);
  return { pos, index };
}
