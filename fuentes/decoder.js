import { inflate } from './codec.js';
import { Part } from './taller.js';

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
  try {
    const h = inflate(...args);
    self.postMessage({ id, h }, [h.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
