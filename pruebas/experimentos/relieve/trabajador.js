import '../../../fuentes/decoder.js';
import { crearLectores } from './lectores.js';

const produccion = self.onmessage;
let lectores;

self.onmessage = async (mensaje) => {
  const { modulos, modo, id, args } = mensaje.data;
  try {
    if (modulos) {
      lectores = crearLectores(modulos).lectores;
      self.postMessage({ listo: true });
    } else if (modo === 'actual') {
      produccion(mensaje);
    } else if (modo === 'actualCopia') {
      const h = lectores.actual(args);
      self.postMessage({ id, h });
    } else {
      const h = await lectores[modo](args);
      self.postMessage({ id, h }, [h.buffer]);
    }
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
