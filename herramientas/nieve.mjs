import { inflateSync } from 'node:zlib';
import {
  edge,
  contexts,
  symbols,
  precision,
  total,
  floor,
  magic,
  headerSize,
} from '../fuentes/teselas_nieve.js';

const size = edge * edge;
function context(data, i) {
  return i >= edge && i % edge ? Math.min(15, data[i - 1] + data[i - edge]) : 16;
}

// Frecuencias del conjunto real de Cerler. Redondear como mínimo a una
// ranura cada símbolo observado y ajustar el más frecuente hasta sumar 2048.
function distribution(blocks) {
  const counts = new Uint32Array(contexts * symbols);
  for (const { data } of blocks) {
    for (let i = 0; i < size; i++) counts[context(data, i) * symbols + 32 - Math.clz32(data[i])]++;
  }
  const stats = new Uint32Array(counts.length);
  for (let c = 0; c < contexts; c++) {
    const start = c * symbols;
    const group = counts.subarray(start, start + symbols);
    const sum = group.reduce((a, b) => a + b, 0);
    let remaining = total,
      peak = 0;
    for (let j = 0; j < symbols; j++) {
      const n = group[j] ? Math.max(1, Math.round((group[j] * total) / sum)) : 0;
      stats[start + j] = n;
      remaining -= n;
      if (group[j] > group[peak]) peak = j;
    }
    stats[start + peak] += remaining;
    let base = 0;
    for (let i = start; i < start + symbols; i++) {
      const n = stats[i];
      stats[i] |= base << 16;
      base += n;
    }
  }
  return stats;
}

function encode(data, stats) {
  // Cada paso saca como máximo dos bytes por el sufijo y dos por el símbolo.
  const buffer = Buffer.allocUnsafe(4 * size + 4);
  let p = buffer.length,
    state = floor;
  for (let i = size - 1; i >= 0; i--) {
    const v = data[i],
      symbol = 32 - Math.clz32(v);
    if (symbol > 1) {
      const bits = symbol - 1;
      while (state >= 0x80000000 >>> bits) {
        buffer[--p] = state;
        state >>>= 8;
      }
      state = (state << bits) | (v & ((1 << bits) - 1));
    }
    const stat = stats[context(data, i) * symbols + symbol],
      n = stat & 65535;
    while (state >= (0x80000000 >>> precision) * n) {
      buffer[--p] = state;
      state >>>= 8;
    }
    state = ((state / n) << precision) + (state % n) + (stat >>> 16);
  }
  buffer.writeUInt32BE(state, p - 4);
  return buffer.subarray(p - 4);
}

export function packSnow(source) {
  const blocks = Object.entries(source).map(([key, [base, text]]) => {
    const [x, z] = key.split(',').map(Number);
    const raw = inflateSync(Buffer.from(text, 'base64'));
    if (
      raw.length !== 2 * size ||
      !Number.isInteger(base) ||
      x % 128 ||
      z % 128 ||
      Math.max(Math.abs(x), Math.abs(z)) >= 4096
    )
      throw Error('Tesela de nieve fuera de formato ' + key);
    const data = new Uint16Array(size);
    for (let i = 0; i < size; i++) data[i] = raw[i] | (raw[i + size] << 8);
    return { x, z, base, data };
  });
  const stats = distribution(blocks);
  const header = Buffer.alloc(headerSize);
  header.writeUInt32BE(magic);
  header.writeUInt16LE(blocks.length, 4);
  for (let i = 0; i < stats.length; i++) header.writeUInt16LE(stats[i] & 65535, 6 + 2 * i);
  const parts = [header];
  for (const { x, z, base, data } of blocks) {
    const payload = encode(data, stats);
    const record = Buffer.alloc(6);
    record.writeInt8(x / 128, 0);
    record.writeInt8(z / 128, 1);
    record.writeUInt16LE(base, 2);
    record.writeUInt16LE(payload.length, 4);
    parts.push(record, payload);
  }
  return Buffer.concat(parts);
}
