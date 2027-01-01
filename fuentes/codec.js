import { unzlibSync } from 'fflate';

// Los dos lectores usan código local. El visor sigue funcionando si un
// marco incrustado o la política del navegador impiden crear el worker.
export function localWorker(code, task) {
  if (!code) return null;
  const log = globalThis.cerlerObserva;
  const local = () => log?.event('worker.local', { task }, 'warn');
  if (typeof Worker === 'undefined') {
    local();
    return null;
  }
  let url;
  try {
    url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    log?.event('worker.inicio', { task });
    if (log) worker.addEventListener('error', local, { once: true });
    return worker;
  } catch {
    local();
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export function unpack(text) {
  let packed;
  if (Uint8Array.fromBase64) packed = Uint8Array.fromBase64(text);
  else {
    const str = atob(text);
    packed = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) packed[i] = str.charCodeAt(i);
  }
  return packed;
}
export function bytes(text) {
  return unzlibSync(unpack(text));
}
export function inflate(text, n, base, scale, rows = n, out) {
  return heights(bytes(text), n, base, scale, rows, out);
}
export function heights(raw, n, base, scale, rows = n, out) {
  const len = n * rows;
  if (raw.length !== 2 * len) throw Error('Longitud de rejilla incorrecta');
  const h = out ?? new Float32Array(len),
    last = new Uint16Array(n);
  for (let i = 0, k = 0; i < rows; i++) {
    let left = 0;
    for (let j = 0; j < n; j++, k++) {
      const v = raw[k] | (raw[k + len] << 8);
      left += (v >>> 1) ^ -(v & 1);
      const q = (last[j] + left) & 65535;
      last[j] = q;
      h[k] = base + q / scale;
    }
  }
  return h;
}
