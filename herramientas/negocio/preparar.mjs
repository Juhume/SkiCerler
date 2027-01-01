// Prepara un directorio independiente. Sólo copia los ficheros producidos
// en esta compilación. El informe y la base de datos se quedan en el equipo.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { resourceName } from '../../fuentes/recurso.js';

function config(files, version, functions) {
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
    ...functions.map((name) => ({ source: '/api/' + name, headers: [cache('private, no-store')] })),
  ];
  // El orden de generación de los recursos no cambia la configuración.
  for (const file of [...files.keys()].sort()) {
    const revision = files.get(file);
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
    regions: ['fra1'],
    installCommand: '',
    buildCommand: '',
    outputDirectory: 'dist',
    // Verificar una bajada larga incluye preparar el terreno y repetir la
    // física. El cliente espera 45 s para dejar margen a la respuesta.
    ...(functions.includes('clasificacion') && {
      functions: { 'api/clasificacion.mjs': { maxDuration: 40 } },
    }),
    headers,
  };
}

// Una revisión pública fija permite reconstruir en Vercel las teselas
// idénticas. Las teselas nuevas o cambiadas siempre viajan con la página.
function tiles(root, commit) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('Se necesita una revisión pública completa');
  const tree = execFileSync('git', ['ls-tree', '-r', commit, '--', 'terreno'], {
    cwd: root,
    encoding: 'utf8',
  });
  const entries = new Map();
  for (const line of tree.split('\n')) {
    const m = /^100644 blob ([a-f0-9]{40})\t(terreno\/-?\d_-?\d\.js)$/.exec(line);
    if (m) entries.set(m[2], m[1]);
  }
  return entries;
}

export async function prepare(files, version, root = process.cwd(), commit, { business = true, ranking = false } = {}) {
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
  const functions = [];
  if (business) functions.push('negocio');
  if (ranking) functions.push('clasificacion');
  const settings = config(files, version, functions);
  const published = commit ? tiles(root, commit) : new Map();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const target = await mkdtemp(join(dir, 'vercel-'));
  for (const sub of ['api', 'dist/recursos', 'dist/terreno'])
    await mkdir(join(target, sub), { recursive: true });
  const recover = {};
  for (const file of files.keys()) {
    const path = join(root, 'dist', file);
    if (published.has(file)) {
      const bytes = await readFile(path);
      const id = createHash('sha1')
        .update('blob ' + bytes.length + '\0')
        .update(bytes)
        .digest('hex');
      if (id === published.get(file)) {
        recover[file] = createHash('sha256').update(bytes).digest('hex');
        continue;
      }
    }
    await copyFile(path, join(target, 'dist', file));
  }
  if (Object.keys(recover).length) {
    settings.buildCommand = 'node terreno.mjs';
    await copyFile(new URL('terreno.mjs', import.meta.url), join(target, 'terreno.mjs'));
    await writeFile(join(target, 'terreno.json'), JSON.stringify({ commit, recover }) + '\n');
  }
  for (const name of functions) {
    await build({
      entryPoints: [fileURLToPath(new URL('../' + name + '/api.mjs', import.meta.url))],
      outfile: join(target, 'api/' + name + '.mjs'),
      bundle: true,
      format: 'esm',
      target: 'node22',
      platform: 'node',
    });
  }
  await writeFile(join(target, 'vercel.json'), JSON.stringify(settings, null, 2) + '\n');
  return target;
}
