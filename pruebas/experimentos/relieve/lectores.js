import { unzlibSync } from 'fflate';
import { inflate } from '../../../fuentes/codec.js';

export const lado = 2049;
export const puntos = lado * lado;

// El mismo cálculo que codec.inflate. Tanto aquí como en Rust, las tres
// escalas binarias permiten multiplicar por el inverso exacto.
export function calcular(raw, base, scale, last, h) {
  const paso = 1 / scale;
  last.fill(0);
  for (let i = 0, k = 0; i < lado; i++) {
    let left = 0;
    for (let j = 0; j < lado; j++, k++) {
      const v = raw[k] | (raw[k + puntos] << 8);
      left += (v >>> 1) ^ -(v & 1);
      const q = (last[j] + left) & 65535;
      last[j] = q;
      h[k] = base + q * paso;
    }
  }
  return h;
}

function conectar(instancia) {
  const { memory, entrada, salida, reconstruir } = instancia.exports;
  return {
    // Un byte testigo permite detectar una rejilla demasiado larga al usar out.
    canales: new Uint8Array(memory.buffer, entrada(), 2 * puntos + 1),
    cotas: new Float32Array(memory.buffer, salida(), puntos),
    reconstruir,
  };
}

export async function nativo(packed, out) {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'));
  // Acumular directamente en los canales, también si están en memoria WASM.
  const reader = stream.getReader();
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return out.subarray(0, offset);
    if (offset + value.length >= out.length) {
      await reader.cancel();
      throw Error('Rejilla demasiado larga');
    }
    out.set(value, offset);
    offset += value.length;
  }
}

export function crearLectores(modulos) {
  const js = { canales: new Uint8Array(2 * puntos + 1) };
  const last = new Uint16Array(lado);
  const escalar = conectar(new WebAssembly.Instance(modulos.escalar));
  const simd = conectar(new WebAssembly.Instance(modulos.simd));

  // Al salir del worker, JS transfiere directamente su Float32Array. Las
  // vistas de la memoria lineal de WASM necesitan un buffer independiente.
  async function leer([text, n, base, scale], motor, usarNativo) {
    const packed = Uint8Array.fromBase64(text);
    const raw = usarNativo
      ? await nativo(packed, motor.canales)
      : unzlibSync(packed, { out: motor.canales });
    if (n !== lado || raw.length !== 2 * puntos) throw Error('Longitud de rejilla incorrecta');
    if (motor === js) return calcular(raw, base, scale, last, new Float32Array(puntos));
    motor.reconstruir(base, scale);
    return motor.cotas.slice();
  }

  const lectores = {
    actual: (args) => inflate(...args),
    jsReserva: (args) => leer(args, js, false),
    escalar: (args) => leer(args, escalar, false),
    simd: (args) => leer(args, simd, false),
    nativoJs: (args) => leer(args, js, true),
    nativoEscalar: (args) => leer(args, escalar, true),
    nativoSimd: (args) => leer(args, simd, true),
  };
  return { lectores, escalar, simd };
}
