import { heights, unpack } from './codec.js';
import { Part } from './taller.js';
import { unzlibSync } from 'fflate';

// Un único par de canales por worker. Sólo la salida se transfiere a Three.
// La cadena conserva el orden incluso al solicitar varias teselas a la vez.
let queue = Promise.resolve();
let channels;
async function decode([text, n, base, scale]) {
  const packed = unpack(text);
  const size = 2 * n * n;
  if (!channels || channels.length !== size + 1) channels = new Uint8Array(size + 1);
  let raw;
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const reader = new Blob([packed])
        .stream()
        .pipeThrough(new DecompressionStream('deflate'))
        .getReader();
      let offset = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > size) {
          await reader.cancel();
          throw Error('Rejilla demasiado grande');
        }
        channels.set(value, offset);
        offset += value.length;
      }
      raw = channels.subarray(0, offset);
    } catch {
      // WebKit antiguo o descompresión nativa no disponible para este flujo.
    }
  }
  raw ??= unzlibSync(packed, { out: channels });
  const h = heights(raw, n, base, scale);
  if (n > 1025) channels = null;
  return h;
}

self.onmessage = ({ data: { id, args, models } }) => {
  if (models) {
    for (const [name, source] of Object.entries(models)) {
      if (!source) continue;
      const part = new Part(source);
      const buffers = [part.data.buffer, part.normals.buffer, part.index.buffer];
      if (part.foliage) buffers.push(part.foliage.buffer);
      self.postMessage({ name, part }, buffers);
    }
    self.close();
    return;
  }
  queue = queue
    .then(() => decode(args))
    .then((h) => {
      self.postMessage({ id, h }, [h.buffer]);
    })
    .catch((e) => self.postMessage({ id, error: e.message }));
};
