// Prepara un directorio independiente. Sólo copia los ficheros producidos
// en esta compilación. El informe y la base de datos se quedan en el equipo.
import { build } from 'esbuild';
import { copyFile, lstat, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { resourceName } from '../../fuentes/recurso.js';

function config(files, version) {
  const cache = (value) => ({ key: 'Cache-Control', value });
  const headers = [
    {
      source: '/(.*)',
      headers: [
        cache('public, max-age=0, must-revalidate'),
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Cerler-Version', value: version },
      ],
    },
    { source: '/terreno/altura.mp3', headers: [{ key: 'Content-Type', value: 'audio/mpeg' }] },
    { source: '/api/negocio', headers: [cache('private, no-store')] },
  ];
  for (const [file, revision] of files) {
    if (!revision) continue;
    if (!/^[a-f0-9]{16}$/.test(revision)) throw Error('Versión de recurso incorrecta');
    headers.push({
      source: '/' + file,
      has: [{ type: 'query', key: 'v', value: '^' + revision + '$' }],
      headers: [cache('public, max-age=31536000, immutable')],
    });
  }
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    installCommand: '',
    buildCommand: '',
    outputDirectory: 'dist',
    headers,
  };
}

export async function prepare(files, version, root = process.cwd()) {
  const dir = resolve(root, '.cache/negocio');
  if (!files.has('index.html')) throw Error('Falta la portada de la web');
  for (const file of files.keys()) {
    if (
      !['index.html', 'Pendientes-Cerler.html'].includes(file) &&
      (!resourceName(file) || /[?#]/.test(file))
    )
      throw Error('Archivo ajeno al juego');
    if (!(await lstat(join(root, 'dist', file))).isFile()) throw Error('Se esperaba un archivo normal');
  }
  const settings = config(files, version);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const target = await mkdtemp(join(dir, 'vercel-'));
  for (const sub of ['api', 'dist/recursos', 'dist/terreno'])
    await mkdir(join(target, sub), { recursive: true });
  for (const file of files.keys()) await copyFile(join(root, 'dist', file), join(target, 'dist', file));
  await build({
    entryPoints: [fileURLToPath(new URL('api.mjs', import.meta.url))],
    outfile: join(target, 'api/negocio.mjs'),
    bundle: true,
    format: 'esm',
    target: 'node22',
    platform: 'node',
  });
  await writeFile(join(target, 'vercel.json'), JSON.stringify(settings, null, 2) + '\n');
  return target;
}
