import { scene, width, height } from './escena.js';
import { webgl, webgpu } from './apis.js';

function orient(pixels) {
  // readPixels empieza en la fila inferior. WebGPU ya empieza arriba.
  const out = new Uint8Array(pixels.length);
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    out.set(pixels.subarray(y * stride, (y + 1) * stride), (height - 1 - y) * stride);
  }
  return out;
}

function png(pixels) {
  const opaque = new Uint8ClampedArray(pixels);
  for (let j = 3; j < opaque.length; j += 4) opaque[j] = 255;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(opaque, width, height), 0, 0);
  return canvas.toDataURL('image/png').split(',')[1];
}

function compare(a, b) {
  let total = 0,
    max = 0,
    different = 0,
    over3 = 0,
    coverage = 0;
  const count = width * height;
  const groups = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - b[i]),
      dg = Math.abs(a[i + 1] - b[i + 1]),
      db = Math.abs(a[i + 2] - b[i + 2]);
    const d = Math.max(dr, dg, db);
    total += dr + dg + db;
    max = Math.max(max, d);
    different += +(d > 0);
    over3 += +(d > 3);
    const ca = Math.round(a[i + 3] / 127.5),
      cb = Math.round(b[i + 3] / 127.5);
    groups[0][ca]++;
    groups[1][cb]++;
    coverage += +(ca !== cb);
  }
  const meanAbs = total / (3 * count);
  // Admitir redondeo en los bordes. Exigir que ambos materiales sean visibles.
  const valid =
    groups.every(([, trees, ground]) => trees > count * 0.001 && ground > count * 0.05) &&
    meanAbs <= 0.5 &&
    over3 <= count * 0.005 &&
    coverage <= count * 0.003;
  return {
    pixels: count,
    meanAbs,
    max,
    different,
    over3,
    coverage,
    classes: ['sky', 'trees', 'terrain'],
    webgl2: groups[0],
    webgpu: groups[1],
    valid,
  };
}

async function timed(fn) {
  const before = performance.now();
  const result = await fn();
  return { result, ms: performance.now() - before };
}

async function resident(api, n) {
  const start = performance.now();
  for (let i = 0; i < n; i++) api.draw();
  const sent = performance.now();
  await api.wait();
  const done = performance.now();
  api.check();
  const gpu = await api.gpuTime(n);
  api.check();
  return { submit: (sent - start) / n, total: (done - start) / n, gpu };
}

window.run = async ({ hardware, rounds, batch }) => {
  const data = await scene();
  const result = { scene: data.info };
  const images = {};
  const apis = [];
  for (const create of [webgl, webgpu]) {
    let api, pixels;
    if (hardware) {
      const init = await timed(() => create(true));
      api = init.result;
      const pipeline = await timed(() => api.setup());
      const upload = await timed(async () => {
        api.upload(data);
        await api.wait();
      });
      const first = await timed(async () => {
        api.draw();
        await api.wait();
      });
      const read = await timed(() => api.read());
      pixels = read.result;
      result[api.api] = {
        ...api.info,
        firstMs: {
          init: init.ms,
          pipeline: pipeline.ms,
          upload: upload.ms,
          firstDraw: first.ms,
          read: read.ms,
        },
      };
    } else {
      // En SwiftShader solo se valida que se dibuje la misma imagen.
      api = await create(false);
      await api.setup();
      api.upload(data);
      api.draw();
      await api.wait();
      pixels = await api.read();
      result[api.api] = api.info;
    }
    api.check();
    apis.push(api);
    images[api.api] = api.api === 'webgl2' ? orient(pixels) : pixels;
  }
  result.compare = compare(images.webgl2, images.webgpu);
  if (hardware && result.compare.valid) {
    result.roundsMs = [];
    for (const api of apis) {
      for (let i = 0; i < 8; i++) api.draw();
      await api.wait();
    }
    for (let i = 0; i < rounds; i++) {
      const row = {};
      for (const api of i % 2 ? [...apis].reverse() : apis) row[api.api] = await resident(api, batch);
      result.roundsMs.push(row);
    }
  }
  result.png = { webgl2: png(images.webgl2), webgpu: png(images.webgpu) };
  return result;
};
