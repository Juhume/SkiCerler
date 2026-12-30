// Nieve de Jornada por HTTP. Cada tesela de 128 m conserva su borde y
// se puede abrir sin leer las vecinas. El HTML local sigue usando zlib.
// Una tabla rANS por contexto del residuo, compartida por toda la estación.
export const edge = 129,
  contexts = 17,
  symbols = 17,
  precision = 11;
export const total = 1 << precision,
  floor = 1 << 23;
export const headerSize = 6 + 2 * contexts * symbols;
export const magic = 0x434e5631; // CNV1

function invalid() {
  throw Error('Paquete de nieve incompleto o incompatible');
}

export function readSnow(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < headerSize || view.getUint32(0) !== magic) invalid();
  const count = view.getUint16(4, true);
  if (!count || count > 4096) invalid();
  const table = new Uint32Array(contexts * total);
  let p = 6;
  for (let context = 0; context < contexts; context++) {
    let start = 0;
    for (let symbol = 0; symbol < symbols; symbol++, p += 2) {
      const n = view.getUint16(p, true);
      if (start + n > total) invalid();
      const base = context * total + start;
      table.fill(symbol | (n << 5) | (start << 17), base, base + n);
      start += n;
    }
    if (start !== total) invalid();
  }
  const blocks = {};
  for (let i = 0; i < count; i++) {
    if (p + 6 > bytes.length) invalid();
    const x = view.getInt8(p),
      z = view.getInt8(p + 1);
    const key = x * 128 + ',' + z * 128;
    const base = view.getUint16(p + 2, true),
      length = view.getUint16(p + 4, true);
    p += 6;
    if (blocks[key] || Math.max(Math.abs(x), Math.abs(z)) >= 32 || length < 4 || p + length > bytes.length)
      invalid();
    // subarray mantiene un único ArrayBuffer incluso al clonar hacia el worker.
    blocks[key] = [base, bytes.subarray(p, p + length), table];
    p += length;
  }
  if (p !== bytes.length) invalid();
  return blocks;
}

// Fusionar la lectura de símbolos, el zigzag y la doble suma acumulada.
// Sólo se necesitan la línea anterior de residuos y sus alturas enteras.
export function snowHeights(bytes, table, output = new Uint16Array(edge * edge)) {
  let p = 4,
    state = (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
  if (state < floor || output.length !== edge * edge) invalid();
  const line = new Uint16Array(2 * edge);
  let i = 0;
  for (let y = 0; y < edge; y++) {
    let left = 0,
      previous = 0;
    for (let x = 0; x < edge; x++) {
      // La primera fila y la primera columna tienen el mayor rango.
      const context = x && y ? Math.min(15, previous + line[x]) : 16;
      const slot = state & (total - 1);
      const entry = table[(context << precision) + slot];
      state = (state >>> precision) * ((entry >>> 5) & 4095) + slot - (entry >>> 17);
      while (state < floor) {
        if (p >= bytes.length) invalid();
        state = (state << 8) | bytes[p++];
      }
      // El símbolo es el número de bits significativos. El primer bit
      // es siempre 1 si el residuo es distinto de cero.
      let v = entry & 31;
      if (v > 1) {
        const bits = v - 1,
          high = 1 << bits;
        v = high | (state & (high - 1));
        state >>>= bits;
        while (state < floor) {
          if (p >= bytes.length) invalid();
          state = (state << 8) | bytes[p++];
        }
      }
      line[x] = previous = v;
      left += (v >>> 1) ^ -(v & 1);
      line[x + edge] = output[i++] = (line[x + edge] + left) & 65535;
    }
  }
  if (state !== floor || p !== bytes.length) invalid();
  return output;
}
