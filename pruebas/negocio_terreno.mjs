// Ensayo sin red de la recuperación de las teselas de una entrega anterior.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { prepare } from '../herramientas/negocio/preparar.mjs';

const root = await mkdtemp(join(tmpdir(), 'cerler-compacto-'));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const original = globalThis.fetch;
try {
  await mkdir(join(root, 'terreno'));
  await mkdir(join(root, 'dist/terreno'), { recursive: true });
  const same = 'terreno/-1_0.js';
  const changed = 'terreno/1_-1.js';
  const added = 'terreno/1_1.js';
  const paths = ['index.html', same, changed, added, 'recursos/mono.woff2', 'recursos/barlow.woff2'];
  await mkdir(join(root, 'dist/recursos'));
  for (const file of paths) await writeFile(join(root, 'dist', file), file);
  await writeFile(join(root, same), same);
  await writeFile(join(root, changed), 'otra versión');
  git('init', '--quiet', '--object-format=sha1');
  git('add', '--', 'terreno');
  const tree = git('write-tree');
  const files = new Map(paths.map((path) => [path, path.endsWith('woff2') ? '0123456789abcdef' : null]));
  await assert.rejects(prepare(files, 'prueba', root, 'main'), /revisión pública/);
  const target = await prepare(files, 'prueba', root, tree);
  const settings = JSON.parse(await readFile(join(target, 'vercel.json')));
  const manifest = JSON.parse(await readFile(join(target, 'terreno.json')));
  assert.equal(settings.buildCommand, 'node terreno.mjs');
  assert.deepEqual(
    settings.headers.filter((rule) => rule.has).map((rule) => rule.source),
    ['/recursos/barlow.woff2', '/recursos/mono.woff2']
  );
  assert.deepEqual(settings.regions, ['fra1']);
  assert.deepEqual(manifest, {
    commit: tree,
    recover: { [same]: createHash('sha256').update(same).digest('hex') },
  });
  assert.deepEqual((await readdir(join(target, 'dist/terreno'))).sort(), ['1_-1.js', '1_1.js']);
  const script = pathToFileURL(join(target, 'terreno.mjs'));
  globalThis.fetch = async () => new Response('archivo distinto');
  await assert.rejects(import(script + '?alterado'), /no coincide/);
  await assert.rejects(readFile(join(target, 'dist', same)), { code: 'ENOENT' });
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push([url, opts.redirect]);
    return new Response(same);
  };
  await import(script);
  assert.deepEqual(calls, [
    ['https://raw.githubusercontent.com/Juhume/SkiCerler/' + tree + '/' + same, 'error'],
  ]);
  for (const file of paths) assert.equal(await readFile(join(target, 'dist', file), 'utf8'), file);
  console.log('El paquete recupera únicamente las teselas idénticas a una revisión fija.');
} finally {
  globalThis.fetch = original;
  await rm(root, { recursive: true, force: true });
}
