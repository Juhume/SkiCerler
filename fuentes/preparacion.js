import { gridFor } from './nieve.js';
let snow;
self.onmessage = ({ data: { id, blocks, bounds, side } }) => {
  if (blocks) {
    snow = blocks;
    return;
  }
  try {
    const grid = gridFor(bounds, side, snow);
    self.postMessage({ id, grid }, [grid.values.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
