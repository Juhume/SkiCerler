// Comprobación local de la evidencia guardada, sin abrir el navegador.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MeshBasicMaterial, REVISION, ShaderMaterial } from 'three';
import StandardNodeLibrary from 'three/src/renderers/webgpu/nodes/StandardNodeLibrary.js';

const library = new StandardNodeLibrary();
assert.ok(library.fromMaterial(new MeshBasicMaterial())?.isNodeMaterial);
const compatible = library.fromMaterial(new ShaderMaterial())?.isNodeMaterial ?? false;
const dir = new URL('../../../fuentes/', import.meta.url);
const js = readdirSync(dir)
  .filter((file) => file.endsWith('.js'))
  .map((file) => readFileSync(new URL(file, dir), 'utf8'))
  .join('\n');
console.log({
  three: REVISION,
  convierteShaderMaterial: compatible,
  materiales: js.match(/new ShaderMaterial\(/g)?.length,
  destinos: js.match(/new WebGLRenderTarget\(/g)?.length,
  glsl: readdirSync(dir).filter((file) => file.endsWith('.glsl')).length,
});

function timings(values) {
  assert.equal(values.length, 3);
  assert.ok(values.every((v, i) => Number.isFinite(v) && v >= 0 && (!i || v >= values[i - 1])));
}

for (const name of ['resultados.json', 'resultados-angle-vulkan.json', 'resultados-sin-vulkan.json']) {
  const data = JSON.parse(readFileSync(new URL(name, import.meta.url)));
  assert.ok(data.runs >= 3 && data.isolated && data.secure);
  assert.equal(data.fields.length, 7);
  assert.equal(data.count, 128);
  const dual = name !== 'resultados-sin-vulkan.json';
  assert.equal(data.selected, dual ? 'webgpu' : 'webgl2');
  if (dual) {
    assert.equal(data.webgpu.isFallbackAdapter, false);
    assert.ok(data.webgl2.renderer.toLowerCase().includes(data.webgpu.vendor));
  } else assert.ok(data.reason);
  for (const test of ['missing', 'noAdapter', 'software', 'rejected']) {
    assert.equal(data.checks[test].api, 'webgl2');
    assert.equal(data.checks[test].checked, 17 * 17 * 7);
  }
  for (const key of ['64x1', '64x15', '32x60', '16x226']) {
    const row = data.results[key];
    assert.equal(row.vertices, row.blocks * (row.cells + 1) ** 2);
    assert.equal(row.bytesIn, row.blocks * (row.cells + 3) * (row.cells + 4) * 4);
    assert.equal(row.bytesOut, row.vertices * 7 * 4);
    timings(row.cpuToWebGL2);
    for (const api of dual ? [row.webgl2, row.webgpu] : [row.webgl2]) {
      assert.deepEqual(api.maxAbs, Array(7).fill(0));
      for (const field of ['pipeline', 'firstUpload', 'firstDispatch', 'barrier', 'read', 'toWebGL2'])
        timings(api[field]);
      for (const field of ['upload', 'one', 'resident']) {
        timings(api[field].submit);
        timings(api[field].total);
      }
      if (api.gpuResident !== null) timings(api.gpuResident);
    }
  }
  console.log(name, data.runs, 'repeticiones válidas en', data.chrome);
}
