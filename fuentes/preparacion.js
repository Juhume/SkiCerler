import { gridFor, openGrid } from './nieve.js';
let snow;
self.onmessage = async ({ data: { id, blocks, bounds, side, open } }) => {
  if (blocks) {
    snow = blocks;
    return;
  }
  try {
    const grid = open ? await openGrid(snow) : gridFor(bounds, side, snow);
    self.postMessage({ id, grid }, [grid.values.buffer]);
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
