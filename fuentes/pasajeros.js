// Hornear fuera del hilo de juego las tres posturas que comparte toda la
// estación y la ropa de quien se mueve de cerca. La silla elegida en el paseo conserva su animación articulada.
import { guest, jackets } from './visitantes.js';
import { staticAttributes } from './mallas.js';
import { visitor } from './accesos.js';
import { foldClothes, tailorCrowd } from './equipo.js';

// Este hilo sólo se abre en ordenador, donde la gente viste la colección.
tailorCrowd(true);

function send(id, pose, v, i) {
  const { normals, extent } = staticAttributes(v, i);
  self.postMessage({ id, pose, v, i, normals, extent }, [v.buffer, i.buffer, normals.buffer]);
}

self.onmessage = () => {
  for (const pose of [1, 0.5, 0])
    for (let id = 0; id < jackets.length; id++) {
      const { v, i } = guest('silla', id, pose);
      send(id, pose, v, i);
    }
  for (let id = 0; id < jackets.length; id++) {
    const model = visitor(id).freeze();
    send(id, 'acceso', model.data, model.index);
  }
  for (let id = 0; id < jackets.length; id++) {
    const { parts, buffers } = foldClothes(id);
    self.postMessage({ id, parts }, buffers);
  }
  self.close();
};
