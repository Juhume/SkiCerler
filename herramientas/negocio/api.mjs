// Adaptador de la función de Vercel. El sitio público no expone las lecturas.
import { receiver } from './receptor.mjs';
import { remoteWriter } from './remoto.mjs';

export default receiver(remoteWriter());
