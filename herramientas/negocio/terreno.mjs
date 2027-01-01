// Se ejecuta durante la compilación, nunca en el navegador ni en la función.
// Las descargas quedan fijadas tanto por revisión como por contenido.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const { commit, recover } = JSON.parse(await readFile(new URL('terreno.json', import.meta.url)));
if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('Revisión no válida');
const source = 'https://raw.githubusercontent.com/Juhume/SkiCerler/' + commit + '/';
const files = Object.keys(recover);
const remaining = [...files];
async function download(path) {
  const res = await fetch(source + path, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error(path + ' · HTTP ' + res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== recover[path])
    throw Error('La tesela no coincide con la compilación local · ' + path);
  return bytes;
}
async function worker() {
  while (remaining.length) {
    const path = remaining.pop();
    if (!/^terreno\/-?\d_-?\d\.js$/.test(path)) throw Error('Ruta de terreno inesperada');
    let bytes;
    for (let attempt = 0; ; attempt++) {
      try {
        bytes = await download(path);
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await wait(1000 * (attempt + 1));
      }
    }
    await writeFile(new URL('dist/' + path, import.meta.url), bytes);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(files.length + ' teselas recuperadas y comprobadas con SHA-256.');
