// Copia portátil de una entrega ya etiquetada. Nunca cambia las ramas ni las etiquetas.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

async function exportar() {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const etiqueta = 'v' + version;
  const nombre = process.argv[2] ?? 'Cerler-' + etiqueta + '.bundle';
  if (process.argv.length > 3 || !/^Cerler-[\w.+-]+\.bundle$/.test(nombre))
    throw Error('Usa npm run historial o escribe un nombre como Cerler-Historial.bundle.');
  const suma = nombre + '.sha256';
  if (existsSync(nombre) || existsSync(suma))
    throw Error('Ya existe la copia o su comprobante. Elige otro nombre para conservarlos.');
  if (git('rev-parse', '--show-prefix') || git('status', '--porcelain'))
    throw Error('Comprueba la raíz del repositorio y guarda los cambios pendientes en Git.');
  if (!git('tag', '--points-at', 'HEAD').split('\n').includes(etiqueta))
    throw Error('La revisión actual debe llevar la etiqueta de esta entrega, ' + etiqueta + '.');

  // Git escribe en un directorio desechable del mismo volumen. Los enlaces
  // publican archivos completos y fallan si alguien ya creó ese nombre.
  const temporal = mkdtempSync('.historial-');
  try {
    const archivo = join(temporal, nombre);
    git('bundle', 'create', archivo, 'HEAD', '--branches', '--tags');
    git('bundle', 'verify', archivo);
    const hash = createHash('sha256');
    for await (const parte of createReadStream(archivo)) hash.update(parte);
    writeFileSync(archivo + '.sha256', hash.digest('hex') + '  ' + nombre + '\n');
    linkSync(archivo, nombre);
    linkSync(archivo + '.sha256', suma);
    console.log(etiqueta + ' · ' + nombre + ' · ' + suma);
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}

exportar().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
