/**
 * Empaquetar datos de material CC0 de Poly Haven para ambos renderizadores.
 * Requiere FFmpeg con libwebp solo para reconstruirlos. Las partidas no usan
 * conexiones ni dependen de la carpeta de originales.
 *
 * node herramientas/materiales.mjs /ruta/a/la/cache
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const cache = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'cerler-cc0'));
const output = fileURLToPath(new URL('../datos/', import.meta.url));
const manifest = path.join(output, 'origen_materiales.json');
const checks = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest)).sha256 : {};
const sha256 = {};
const list = {};
const lights = JSON.parse(fs.readFileSync(path.join(output, 'sol.json')));
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const byte = (x) => Math.round(255 * clamp(x));
const mix = (a, b, t) => a + (b - a) * t;
fs.mkdirSync(cache, { recursive: true });

async function source(name, channel) {
  const base = 'https://dl.polyhaven.org/file/ph-assets/';
  const res = name === 'sunflowers_puresky' ? '4k' : '2k';
  const key = channel ? name + '_' + channel + '_1k.jpg' : name + '_' + res + '.hdr';
  const url = base + (channel ? 'Textures/jpg/1k/' + name + '/' : 'HDRIs/hdr/' + res + '/') + key;
  const file = path.join(cache, key);
  const local = fs.existsSync(file);
  let bytes;
  if (local) bytes = fs.readFileSync(file);
  else {
    console.log('Descarga', url);
    const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw Error(r.status + ' al descargar ' + url);
    bytes = Buffer.from(await r.arrayBuffer());
  }
  sha256[key] = createHash('sha256').update(bytes).digest('hex');
  if (checks[key] && checks[key] !== sha256[key]) throw Error('Ha cambiado el original de ' + url);
  if (!local) fs.writeFileSync(file, bytes);
  return file;
}

function ffmpeg(args, input) {
  return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    input,
    maxBuffer: 40 * 1024 * 1024,
  });
}
function pack(file, sourceName, rgb, width, height, quality) {
  const filename = path.join(output, file + '.webp');
  ffmpeg(
    [
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      width + 'x' + height,
      '-i',
      'pipe:0',
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      '-quality',
      String(quality),
      '-compression_level',
      '5',
      filename,
    ],
    rgb
  );
  list[file] = 'https://polyhaven.com/a/' + sourceName;
  console.log(file, sourceName, width, height, fs.statSync(filename).size);
}

async function material(key, name, size, weights) {
  // Los escáneres no comparten la misma exposición, ni un cero de pendiente
  // perfecto. Calibrar por separado las dos derivadas y las medidas escalares.
  const length = size * size;
  const channels = [];
  for (const kind of ['nor_gl', 'diff', 'ao', ...(weights[2] ? ['disp'] : []), 'rough']) {
    const file = await source(name, kind);
    const raw = ffmpeg([
      '-i',
      file,
      '-vf',
      'scale=' + size + ':' + size + ':flags=lanczos',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ]);
    for (let i = 0; i < (kind === 'nor_gl' ? 2 : 1); i++) {
      const values = new Float32Array(length);
      let avg = 0,
        variance = 0;
      for (let j = 0; j < length; j++) {
        const s = j * 3;
        const x =
          kind === 'diff' ? 0.2126 * raw[s] + 0.7152 * raw[s + 1] + 0.0722 * raw[s + 2] : raw[s + i];
        values[j] = x;
        avg += x;
        variance += x * x;
      }
      avg /= length;
      const scale = 1 / Math.sqrt(Math.max(4, variance / length - avg * avg));
      for (let j = 0; j < length; j++) values[j] = clamp((values[j] - avg) * scale, -3.3, 3.3);
      channels.push(values);
    }
    if (kind === 'ao' && !weights[2]) channels.push(new Float32Array(length));
  }
  const [dx, dy, albedo, ao, height, rough] = channels;
  const rgb = Buffer.alloc(length * 3);
  for (let i = 0; i < length; i++) {
    // R y G, normal en tangente. La imagen tiene su V hacia abajo.
    // B, modulación de reflectancia. El material conserva su rugosidad
    // media en el shader. Incorporar la variación fina sin un cuarto canal.
    rgb[i * 3] = byte(0.5 + 0.152 * dx[i]);
    rgb[i * 3 + 1] = byte(0.5 - 0.152 * dy[i]);
    const tone = weights[0] * albedo[i] + weights[1] * ao[i] + weights[2] * height[i] - 0.07 * rough[i];
    rgb[i * 3 + 2] = byte(0.5 + 0.18 * tone);
  }
  pack(key, name, rgb, size, size, 91);
}

async function sky(key, id, index, hdrSun, exposure, black, gain) {
  // Un hemisferio, sin suelo fotográfico. La proyección es lineal en el seno
  // de la altura para concentrar texels junto a la línea de cumbres.
  const name = id + '_puresky';
  const sourceRGB = fs.readFileSync(await source(name));
  const {
    data,
    width: W,
    height: H,
  } = new HDRLoader()
    .setDataType(FloatType)
    .parse(sourceRGB.buffer.slice(sourceRGB.byteOffset, sourceRGB.byteOffset + sourceRGB.byteLength));
  const [sx, sy, sz] = lights[index].sun;
  const offset = W * (hdrSun[0] / 2048 - (0.5 + Math.atan2(sx, -sz) / (2 * Math.PI)));
  const scale = hdrSun[1] ? Math.tan((hdrSun[1] * Math.PI) / 180) / Math.tan(Math.asin(sy)) : 1;
  const rgb = Buffer.alloc(((W * W) / 4) * 3);
  for (let j = 0; j < W / 4; j++) {
    const up = 1 - (j + 0.5) / (W / 4);
    // Despejar la neblina baja de la panorámica de mediodía. La curva
    // conserva exactamente la altura angular del sol y el cenit.
    const height = key === 'dia' ? up + 0.174 * (1 - up) * (1 - up / sy) : up;
    const yy = clamp(
      H * (0.5 - Math.atan(scale * Math.tan(Math.asin(height))) / Math.PI) - 0.5,
      0,
      H / 2 - 1.01
    );
    const y = Math.floor(yy),
      v = yy - y;
    for (let i = 0; i < W; i++) {
      const xx = (i + offset + W) % W;
      const x = Math.floor(xx),
        u = xx - x;
      const a = 4 * (y * W + x),
        b = 4 * (y * W + ((x + 1) % W));
      let luminance = 0;
      const base = (j * W + i) * 3;
      for (let c = 0; c < 3; c++) {
        const p = mix(data[a + c], data[b + c], u);
        const q = mix(data[a + 4 * W + c], data[b + 4 * W + c], u);
        // Hombro suave de exposición. El disco y la aureola solar se
        // resuelven analíticamente a plena resolución durante el juego.
        const linear = mix(p, q, v);
        const scene = Math.max(0.001, linear - black[c]) * exposure;
        luminance += linear * (c === 0 ? 0.27 : c === 1 ? 0.55 : 0.18);
        rgb[base + c] = byte(gain[c] * Math.sqrt(scene / (1 + scene)));
      }
      if (key === 'dia') {
        const l = 0.83 * luminance;
        const air = 1 - clamp(up / 0.385);
        const cloud = clamp(((l - 0.148) / (l + 0.14)) * 1.12);
        const fill = (0.166 + 0.05 * air) * (clamp((l - 0.065) / 0.127) - 0.28);
        // Graduación de alta montaña en función de la radiancia HDR.
        // Conservar detalle en los cúmulos y saturar más el cielo limpio.
        for (let c = 0; c < 3; c++) {
          const clear = c === 0 ? 0.105 + 0.38 * air : c === 1 ? 0.363 + 0.3 * air : 0.671 + 0.19 * air;
          const target = mix(clear + fill, 1 - 0.013 * c, cloud);
          rgb[base + c] = byte(mix(rgb[base + c] / 255, target, 0.72));
        }
      }
    }
  }
  pack(key, name, rgb, W, W / 4, 93);
}

await material('nieve', 'snow_02', 640, [0.26, 0.32, 0.42]);
await material('roca', 'cliff_side', 768, [0.48, 0.29, 0.23]);
await material('madera', 'wood_planks', 512, [0.78, 0.22, 0]);
await material('corteza', 'pine_bark', 512, [0.61, 0.26, 0.13]);
await material('muro', 'rock_wall_08', 512, [0.47, 0.38, 0.15]);
await sky('manana', 'rustig_koppie', 0, [1223, 28.3], 3.7, [0.022, 0.025, 0], [1.045, 1.032, 1.022]);
await sky('dia', 'sunflowers', 1, [1229, 43.07], 3.32, [0.066, 0.07, 0.005], [1.055, 1.054, 1.043]);
await sky('tarde', 'hilly_terrain_01', 2, [1228, 11.6], 1.53, [0.096, 0.18, 0.068], [1.15, 1.036, 0.991]);
// Con la nieve debajo, un cielo cubierto casi la iguala: es su única luz. Con
// menos exposición quedaba un techo de tormenta sobre una pista encendida.
await sky('nublado', 'overcast_soil', 1, [956, 0], 2.4, [0.05, 0.03, 0], [0.94, 0.975, 1.022]);

fs.writeFileSync(
  manifest,
  JSON.stringify(
    {
      source: 'Poly Haven',
      license: 'CC0 1.0',
      url: 'https://polyhaven.com/license',
      assets: list,
      sha256,
    },
    null,
    2
  ) + '\n'
);
