// Los dos catálogos juntos. En el navegador viajan una sola vez, en un guion
// delante de la carga (herramientas/textos.mjs), y la compilación cambia
// este archivo por una lectura de ese guion: la maqueta de la carga y el
// juego comparten la misma copia.
import es from './es.js';
import en from './en.js';

export default { es, en };
