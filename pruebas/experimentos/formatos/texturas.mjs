import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import {
  benchmark,
  decoderSize,
  loaderSize,
  resource,
  root,
  round,
  sha256,
  sum,
  tools,
  wasm,
} from './comun.mjs';

const formats = {
  etc1s128: ['-q', '128'],
  etc1s255: ['-q', '255'],
  uastc: ['-uastc', '-uastc_level', '2'],
};
const binary = process.env.BASISU || join(dirname(tools.resolve('basisu')), 'bin/linux/x64/basisu');
const flags = ['-ktx2', '-linear', '-mipmap', '-mip_filter', 'box', '-no_multithreading'];
const codec = KTX2Loader.TranscoderFormat;
const block = tools('texture2ddecoder-wasm');
const textures = ['nieve', 'roca', 'madera', 'corteza', 'muro'];
const webp = (data) => sharp(data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

// El bloque mínimo de ETC y ASTC ocupa 4 × 4 incluso cuando el nivel mide sólo 1 × 1.
function levels(width, height) {
  const result = [];
  for (;;) {
    result.push({ width, height, blocks: Math.ceil(width / 4) * Math.ceil(height / 4) });
    if (width === 1 && height === 1) return result;
    width = Math.max(1, width >> 1);
    height = Math.max(1, height >> 1);
  }
}

function transcode(basis, input, target, info) {
  const file = new basis.KTX2File(new Uint8Array(input));
  try {
    assert.ok(file.isValid() && file.startTranscoding());
    const mips = [];
    if (info) {
      assert.equal(file.getDFDTransferFunc(), 1, 'Los mapas PBR deben ser lineales');
      assert.ok(!file.getHasAlpha());
      assert.equal(file.getLevels(), info.length);
    }
    for (let level = 0; level < file.getLevels(); level++) {
      const out = new Uint8Array(file.getImageTranscodedSizeInBytes(level, 0, 0, target));
      assert.ok(file.transcodeImage(out, level, 0, 0, target, 0, -1, -1));
      if (info) {
        const { width, height, blocks } = info[level];
        const dim = file.getImageLevelInfo(level, 0, 0);
        assert.equal(dim.origWidth, width);
        assert.equal(dim.origHeight, height);
        assert.equal(out.length, blocks * (target === codec.ETC1 ? 8 : 16));
      }
      mips.push(out);
    }
    return mips;
  } finally {
    file.close();
    file.delete();
  }
}

// Deshacer los bloques del mip 0 en CPU, fuera del cronómetro. El lector devuelve BGRA.
// Se compara con los canales del WebP actual, no con la foto ni el escaneo de origen.
async function distortion(data, target, { data: rgba, info: { width, height } }) {
  const bgra =
    target === codec.ETC1
      ? await block.decode_etc1(data, width, height)
      : await block.decode_astc(data, width, height, 4, 4);
  assert.equal(bgra.length, rgba.length);
  const errors = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 3; c++) errors[c] += (rgba[i + c] - bgra[i + 2 - c]) ** 2;
  }
  return errors;
}

async function encode(tmp, sources) {
  const variants = {};
  for (const [id, args] of Object.entries(formats)) {
    const start = performance.now();
    const images = {};
    for (const { name } of sources) {
      const png = join(tmp, name + '.png');
      const output = join(tmp, name + '.ktx2');
      execFileSync(binary, [...flags, ...args, '-file', png, '-output_file', output], { cwd: tmp });
      images[name] = readFileSync(output);
    }
    variants[id] = { images, encodeMs: round(performance.now() - start) };
  }
  return variants;
}

async function measureSet(basis, decoder, sources, encoded) {
  const inputs = sources.map(({ name, buffer, mips }) => ({
    name,
    width: mips[0].width,
    height: mips[0].height,
    levels: mips.length,
    bytes: buffer.length,
    sha256: sha256(buffer),
  }));
  const cases = {
    webp: async () => {
      for (const { buffer } of sources) await webp(buffer);
    },
  };
  const rgbaBytes = sum(sources, (s) => sum(s.mips, (l) => l.width * l.height * 4));
  const pixels = sum(inputs, (i) => i.width * i.height);
  const variants = {
    webp: { bytes: sum(inputs, (i) => i.bytes), rgba8MipBytesEstimate: rgbaBytes },
  };
  for (const [id, { images }] of Object.entries(encoded)) {
    const files = sources.map(({ name }) => images[name]);
    const bytes = sum(files, (f) => f.length);
    // Para texturas RGB sin alfa, KTX2Loader usa bloques ETC1 compatibles con ETC2.
    for (const target of id === 'uastc' ? [codec.ASTC_4x4, codec.ETC1] : [codec.ETC1]) {
      const key = id + (target === codec.ETC1 ? '_etc' : '_astc');
      const sums = [0, 0, 0];
      const details = [];
      for (const source of sources) {
        const { name, mips, reference } = source;
        const output = transcode(basis, images[name], target, mips);
        const err = await distortion(output[0], target, reference);
        const n = mips[0].width * mips[0].height;
        err.forEach((value, i) => {
          sums[i] += value;
        });
        details.push({
          name,
          bytes: images[name].length,
          mipBytes: sum(output, (m) => m.length),
          rmseRGB: err.map((sq) => round(Math.sqrt(sq / n))),
        });
      }
      cases[key] = () => {
        for (const f of files) transcode(basis, f, target);
      };
      variants[key] = {
        bytes,
        bytesPlusDecoder: bytes + decoder.gzip,
        bytesPlusLoader: bytes + decoder.gzip + decoder.loader.gzip,
        mipBytes: sum(details, (d) => d.mipBytes),
        rmseRGB: sums.map((sq) => round(Math.sqrt(sq / pixels))),
        psnrRGB: round(10 * Math.log10((255 ** 2 * 3 * pixels) / sum(sums, (s) => s))),
        details,
      };
    }
  }
  const times = await benchmark(cases);
  for (const [key, delay] of Object.entries(times)) variants[key].decodeMs = delay;
  return { inputs, variants };
}

export async function measureTextures() {
  sharp.concurrency(1);
  sharp.cache(false);
  const js = 'basis/basis_transcoder.js',
    bin = 'basis/basis_transcoder.wasm';
  const { decoder: basis, initMs } = await wasm(js, bin);
  const decoder = { ...decoderSize(js, bin), loader: loaderSize('KTX2Loader'), initMs };
  const tmp = mkdtempSync(join(tmpdir(), 'cerler-ktx-'));
  try {
    const full = [],
      mobile = [];
    for (const name of textures) {
      for (const prefix of name === 'nieve' ? [''] : ['', 'm_']) {
        const id = prefix + name;
        const buffer = resource(id + '.webp');
        if (!prefix) assert.ok(buffer.equals(root('datos/' + name + '.webp')), id);
        const reference = await webp(buffer);
        const { width, height } = reference.info;
        const item = { name: id, buffer, reference, mips: levels(width, height) };
        if (!prefix) full.push(item);
        if (prefix || name === 'nieve') mobile.push(item);
        await sharp(reference.data, { raw: reference.info })
          .removeAlpha()
          .png()
          .toFile(join(tmp, id + '.png'));
      }
    }
    const all = [...new Set([...full, ...mobile])];
    const variants = await encode(tmp, all);
    return {
      decoder,
      encoder: execFileSync(binary, ['-version'], { encoding: 'utf8' }).split('\n')[0],
      flags,
      formats,
      encodeNineFilesMs: Object.fromEntries(Object.entries(variants).map(([id, v]) => [id, v.encodeMs])),
      mobile: await measureSet(basis, decoder, mobile, variants),
      full: await measureSet(basis, decoder, full, variants),
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
