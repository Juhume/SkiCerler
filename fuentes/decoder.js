import { inflate } from './codec.js';
self.onmessage = ({ data: { id, args } }) => {
  try {
    const h = inflate(...args);
    self.postMessage({ id, h }, [h.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
