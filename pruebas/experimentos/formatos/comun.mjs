import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildSync } from 'esbuild';

export const tools = createRequire(resolve(process.argv[2], 'package.json'));
export const resource = (file) => readFileSync(join(process.argv[3] ?? 'dist/recursos', file));
export const root = (file) => readFileSync(new URL('../../../' + file, import.meta.url));
export const lib = (file) => root('node_modules/three/examples/jsm/libs/' + file);
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const round = (x) => Math.round(x * 1000) / 1000;
export const sum = (items, size) => items.reduce((n, item) => n + size(item), 0);
export const gzip = (data) => gzipSync(data, { level: 9 }).byteLength;

// Cargar en Node el mismo JS clásico y el mismo WASM que trae Three para el navegador.
export async function wasm(js, binary) {
  const script = lib(js).toString();
  const wasmBinary = lib(binary);
  const local = createRequire(import.meta.url);
  const mod = { exports: {} };
  const path = local.resolve('three/addons/libs/' + js);
  const start = performance.now();
  new Function('module', 'exports', 'require', '__dirname', '__filename', script)(
    mod,
    mod.exports,
    local,
    dirname(path),
    path
  );
  const decoder = await mod.exports({ wasmBinary });
  decoder.initializeBasis?.();
  return { decoder, initMs: round(performance.now() - start) };
}

export function decoderSize(...files) {
  const filesizes = files.map((name) => {
    const data = lib(name);
    return { name, bytes: data.length, gzip: gzip(data) };
  });
  return { files: filesizes, bytes: sum(filesizes, (f) => f.bytes), gzip: sum(filesizes, (f) => f.gzip) };
}

// Tamaño del módulo adaptador aislado para web. El juego ya utiliza Three.
export function loaderSize(...loaders) {
  const local = createRequire(import.meta.url);
  const contents = loaders
    .map((id) => {
      const path = local.resolve('three/addons/loaders/' + id + '.js');
      return 'export {' + id + '} from ' + JSON.stringify(path);
    })
    .join('\n');
  const output = buildSync({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    write: false,
    target: 'es2020',
    format: 'esm',
    external: ['three'],
  }).outputFiles[0].contents;
  return { loaders, minified: output.length, gzip: gzip(output) };
}

export const rounds = { warmup: 3, samples: 15 };
export async function benchmark(cases) {
  const names = Object.keys(cases);
  const times = Object.fromEntries(names.map((name) => [name, []]));
  // Rotar el orden de cada vuelta en vez de favorecer siempre a la misma variante.
  for (let i = 0; i < rounds.samples + rounds.warmup; i++) {
    for (let j = 0; j < names.length; j++) {
      const key = names[(i + j) % names.length];
      const start = performance.now();
      await cases[key]();
      const elapsed = performance.now() - start;
      if (i >= rounds.warmup) times[key].push(elapsed);
    }
  }
  for (const [k, list] of Object.entries(times)) {
    list.sort((a, b) => a - b);
    const percentile = (q) => round(list[Math.ceil(q * list.length) - 1]);
    times[k] = { p50: percentile(0.5), p90: percentile(0.9) };
  }
  return times;
}
