// Cada metro en planta, en las mismas coordenadas que perfiles.py. Medimos
// directamente las dos superficies que usa el motor, sin leer el perfil del menú.
import { readFileSync } from 'node:fs';
import { catalogo } from '../fuentes/catalogo.js';
import { Survey } from '../fuentes/dem.js';
import { openGrid } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';

const read = (file) => JSON.parse(readFileSync(new URL('../datos/' + file + '.json', import.meta.url)));
const blocks = process.argv[2] ? JSON.parse(readFileSync(process.argv[2])) : read('nieve_jornada');
const snow = new MountainSnow(await openGrid(blocks), new Survey(read('niveles')));
for (const { key, name, line, length } of catalogo(read('referencias').paths)) {
  const samples = [];
  let start = 0;
  let next = 0;
  for (let i = 1; i < line.length; i++) {
    const [x0, z0] = line[i - 1],
      [x1, z1] = line[i];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const end = start + len;
    const record = (d) => {
      const t = (d - start) / len,
        x = x0 + (x1 - x0) * t,
        z = z0 + (z1 - z0) * t;
      samples.push([d, x, z, snow.height(x, z), snow.contactHeight(x, z)]);
    };
    while (next < end) record(next++);
    if (i === line.length - 1) record(length);
    start = end;
  }
  console.log(JSON.stringify({ key, name, samples }));
}
