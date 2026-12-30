// Desde la raíz, tras instalar las herramientas aisladas según README.md.
// El único resultado persistente se escribe por stdout. Los GLB viven en RAM.
import { arch, availableParallelism, cpus, platform } from 'node:os';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { root, rounds } from './comun.mjs';
import { measureDelta } from './mallas.mjs';
import { measureGlb } from './glb.mjs';
import { measureTextures } from './texturas.mjs';

const deps = ['meshoptimizer', 'draco3dgltf', 'basisu', 'texture2ddecoder-wasm'];
const repo = ['three', 'sharp', 'fflate', 'esbuild', 'gltf-validator'];
const versions = Object.fromEntries(
  [...repo, ...deps].map((id) => {
    const name = join('node_modules', id, 'package.json');
    const data = deps.includes(id) ? readFileSync(join(process.argv[2], name)) : root(name);
    return [id, JSON.parse(data).version];
  })
);
const environment = {
  platform: platform(),
  arch: arch(),
  cpu: cpus()[0].model,
  logicalCpusAvailable: availableParallelism(),
  node: process.version,
  zlib: process.versions.zlib,
  libwebp: sharp.versions.webp,
  versions,
  rounds,
};
const results = {
  environment,
  models: await measureDelta(),
  glb: await measureGlb(),
  textures: await measureTextures(),
};
console.log(JSON.stringify(results, null, 2));
