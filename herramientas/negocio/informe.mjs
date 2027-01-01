import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
let template;

async function prepare() {
  const bundle = await build({
    entryPoints: [path('panel.js')],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    write: false,
  });
  const font = path('../../node_modules/@fontsource-variable/inter-tight/');
  const [html, css, face, license] = await Promise.all([
    readFile(path('panel.html'), 'utf8'),
    readFile(path('panel.css'), 'utf8'),
    readFile(font + 'files/inter-tight-latin-wght-normal.woff2', 'base64'),
    readFile(font + 'LICENSE', 'utf8'),
  ]);
  return html
    .replace('/*CSS*/', () => css.replace('@inter', face))
    .replace('/*APP*/', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'))
    .replace('/*LICENCIA*/', () => license);
}

export async function dashboard(data, live = false) {
  template ??= prepare();
  return (await template).replace('/*DATOS*/', () =>
    JSON.stringify({ live, data }).replaceAll('<', '\\u003c')
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      remoto: { type: 'boolean' },
      archivo: { type: 'string' },
      salida: { type: 'string' },
      json: { type: 'boolean' },
      ejemplo: { type: 'boolean' },
    },
  });
  if ([values.ejemplo, values.remoto, values.archivo].filter(Boolean).length > 1)
    throw Error('Elige un único origen entre ejemplo, archivo local o lectura remota.');
  const store = values.ejemplo
    ? { read: (await import('./ejemplo.mjs')).sample }
    : values.remoto
      ? await (await import('./operador.mjs')).operator()
      : (await import('./local.mjs')).local(values.archivo);
  const name = values.ejemplo
    ? 'ejemplo'
    : values.remoto
      ? (await import('./remoto.mjs')).destination(process.env)
      : 'local';
  const target = resolve(values.salida || '.cache/negocio/' + name + (values.json ? '.json' : '.html'));
  try {
    const data = await store.read();
    const body = values.json ? JSON.stringify(data, null, 2) + '\n' : await dashboard(data);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, body, { mode: 0o600 });
    console.log('Informe privado · ' + target);
  } finally {
    store.close?.();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error('No se pudo crear el informe. ' + e.message);
    process.exitCode = 1;
  });
