import { Ground } from '../../../fuentes/relieve.js';
import { inflate, Survey } from '../../../fuentes/dem.js';
import layers from '../../../datos/ligero.json';
import { webgl, select } from './malla.js';

let gl, selected, survey;
window.cerlerTile = (x, z, text) => {
  survey = new Survey(layers, () => {});
  survey.detailed = true;
  survey.put(x, z, inflate(text, 1025, 1024, 32));
};

window.inspectApis = async () => {
  gl = webgl();
  selected = await select(gl, navigator.gpu);
  return {
    isolated: crossOriginIsolated,
    secure: isSecureContext,
    webgl2: gl.info,
    webgpu: selected.api === 'webgpu' ? selected.info : null,
    reason: selected.reason,
    selected: selected.api,
    webgl2InitMs: gl.contextMs,
    webgpuInitMs: selected.api === 'webgpu' ? selected.contextMs : null,
  };
};

const now = () => performance.now();
const fields = ['x', 'y', 'z', 'dx', 'dz', 'delta', 'paso'];

// Una página de TerrainBatches admite hasta 65535 vértices. Seleccionar
// bloques interiores a la tesela para medir las mismas muestras de 0,5 m.
function samples(cells, blocks, offset) {
  const ground = new Ground(survey, cells);
  const width = cells + 3;
  const height = blocks * (width + 1);
  const input = new Float32Array(width * height);
  const output = new Float32Array(blocks * (cells + 1) ** 2 * fields.length);
  const bounds = new Float32Array(blocks * 2);
  const cols = Math.floor(320 / cells);
  const coords = Array.from({ length: blocks }, (_, i) => {
    const x = -448 + ((i % cols) + offset) * cells;
    const z = 576 + Math.floor(i / cols) * cells;
    return [x, z, (i + offset) % 2 ? 0.5 : 1, ground.availability(x, z)];
  });
  function build(dest, capture) {
    for (let b = 0; b < blocks; b++) {
      const patch = ground.create(...coords[b]);
      dest.set(patch.out, b * patch.out.length);
      if (capture) {
        const start = b * width * (width + 1);
        input.set([patch.x, patch.z, patch.step], start);
        input.set(ground.buffer, start + width);
        bounds.set([patch.lo, patch.hi], b * 2);
      }
    }
  }
  build(output, true);
  // Coste que quedaría en CPU al delegar los siete atributos. Solo para
  // bloques interiores de esta tesela, sin nieve, interpolación ni bordes.
  const tile = survey.tiles.get(1 * 32 - 1);
  const packed = new Float32Array(input.length);
  const limits = new Float32Array(bounds.length);
  function pack() {
    let k = 0;
    for (let b = 0; b < blocks; b++) {
      const [x, z, step] = coords[b];
      packed[k] = x;
      packed[k + 1] = z;
      packed[k + 2] = step;
      k += width;
      let lo = Infinity,
        hi = -Infinity;
      for (let j = -1; j <= cells + 1; j++) {
        const row = 2 * ((z - 512 + j * step) * 1025 + x + 512);
        for (let i = -1; i <= cells + 1; i++) {
          const y = tile[row + i * step * 2];
          packed[k++] = y;
          if (i < 0 || j < 0 || i > cells || j > cells) continue;
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      }
      limits[b * 2] = lo;
      limits[b * 2 + 1] = hi;
    }
    return packed;
  }
  if (!pack().every((v, i) => v === input[i]) || !limits.every((v, i) => v === bounds[i]))
    throw Error('Las alturas o las cotas no coinciden con Ground.create');
  return { width, height, input, output, build, pack };
}

function compare(dest, expected) {
  const errors = Array(fields.length).fill(0);
  for (let i = 0; i < expected.length; i++) {
    const field = i % fields.length;
    const diff = Math.abs(dest[i] - expected[i]);
    if (!Number.isFinite(diff)) throw Error('Resultado no finito en ' + i);
    errors[field] = Math.max(errors[field], diff);
    if (diff !== 0)
      throw Error(`Diferencia en ${fields[field]}[${Math.floor(i / 7)}] ${dest[i]} ≠ ${expected[i]}`);
  }
  return errors;
}

async function timed(api, submit, count = 1) {
  const t = now();
  submit();
  const sent = now();
  await api.wait();
  const stop = now();
  api.check();
  return { submit: (sent - t) / count, total: (stop - t) / count };
}

async function measure(api, a, b, count, renderer) {
  const dest = new Float32Array(a.output.length);
  const result = { pipeline: api.pipelineMs };
  result.firstUpload = (await timed(api, () => api.upload(a.input))).total;
  result.firstDispatch = (await timed(api, () => api.dispatch(1))).total;
  await api.read(dest);
  compare(dest, a.output);
  await timed(api, () => api.dispatch(8));

  result.barrier = (await timed(api, () => {})).total;
  result.upload = await timed(api, () => api.upload(b.input));
  result.one = await timed(api, () => api.dispatch(1));
  result.resident = await timed(api, () => api.dispatch(count), count);
  const readStart = now();
  await api.read(dest);
  result.read = now() - readStart;
  api.check();
  result.maxAbs = compare(dest, b.output);
  // Consultar el reloj de la GPU en una serie independiente para dejar
  // intactas las medidas anteriores, incluso si no existe la extensión.
  result.gpuResident = await api.gpuTime(count);

  // La medida anterior no incluye ninguna lectura. Medir aparte el camino
  // completo hasta una malla utilizable por el renderizador actual.
  const start = now();
  api.upload(a.pack());
  api.dispatch(1);
  if (api !== renderer) {
    await api.read(dest);
    renderer.stream(dest);
  }
  await renderer.wait();
  result.toWebGL2 = now() - start;
  if (api === renderer) await api.read(dest);
  else renderer.readStream(dest);
  compare(dest, a.output);
  api.check();
  renderer.check();
  return result;
}

async function fallback() {
  const data = samples(16, 1, 0);
  const fault = {
    requestAdapter: async () => ({
      requestDevice: async () => {
        throw Error('Fallo de dispositivo inyectado');
      },
    }),
  };
  const tests = {
    missing: null,
    noAdapter: { requestAdapter: async () => null },
    software: { requestAdapter: async () => ({ info: { isFallbackAdapter: true } }) },
    rejected: fault,
  };
  const results = {};
  for (const [test, gpu] of Object.entries(tests)) {
    const fallback = await select(gl, gpu);
    if (fallback.api !== 'webgl2' || !fallback.reason) throw Error('Selección incorrecta');
    const api = fallback.setup(data);
    api.upload(data.input);
    api.dispatch(1);
    const dest = new Float32Array(data.output.length);
    await api.read(dest);
    api.check();
    compare(dest, data.output);
    results[test] = { api: fallback.api, reason: fallback.reason, checked: dest.length };
    api.close();
  }
  return results;
}

window.run = async (round) => {
  const results = {};
  const count = 128;
  const sizes = [[64, 1], ...[64, 32, 16].map((c) => [c, Math.floor(65535 / (c + 1) ** 2)])];
  for (const [cells, blocks] of sizes) {
    const a = samples(cells, blocks, 0),
      b = samples(cells, blocks, 1);
    const current = (results[`${cells}x${blocks}`] = {
      cells,
      blocks,
      vertices: a.output.length / 7,
      bytesIn: a.input.byteLength,
      bytesOut: a.output.byteLength,
    });
    for (let i = 0; i < 8; i++) a.pack();
    const packStart = now();
    for (let i = 0; i < 16; i++) a.pack();
    current.packMs = (now() - packStart) / 16;
    const renderer = gl.setup(a);
    const gpu = selected.api === 'webgpu' && (await selected.setup(a));
    const order = [['webgl2', renderer]];
    if (gpu) order.push(['webgpu', gpu]);
    if (round % 2) order.reverse();
    for (const [name, api] of order) current[name] = await measure(api, a, b, count, renderer);

    // Control de CPU real, con muestreo, cotas y copia al lote, sin dibujar.
    const dest = new Float32Array(a.output.length);
    for (let i = 0; i < 8; i++) a.build(dest);
    const start = now();
    for (let i = 0; i < 16; i++) a.build(dest);
    current.cpuBuildMs = (now() - start) / 16;
    compare(dest, a.output);
    current.stream = await timed(renderer, () => renderer.stream(dest));
    current.cpuToWebGL2 = (
      await timed(renderer, () => {
        b.build(dest);
        renderer.stream(dest);
      })
    ).total;
    renderer.readStream(dest);
    compare(dest, b.output);
    renderer.check();
    gpu?.close?.();
    renderer.close();
  }
  const checks = await fallback();
  selected.close?.();
  return { count, fields, checks, results };
};
