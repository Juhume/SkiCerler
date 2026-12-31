// Coste aislado del registro continuo. No arranca Three.js ni el visor y
// no usa el resultado para aprobar o rechazar compilaciones en máquinas distintas.
import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { SessionLog } from '../fuentes/registro.js';

const { values } = parseArgs({ options: { base: { type: 'string' } } });
const fps = 120,
  seconds = 60;
let ms = 0;
const log = new SessionLog(
  { session: 'coste', build: '0123456789ab', version: '1', edition: 'web' },
  () => ms
);
log.context = {
  renderer: 'WebGL 2',
  target: fps,
  resourceTiming: true,
  course: 'ampriu',
  camera: 'seguimiento',
  mode: 'guia',
  level: 2,
  meters: 350,
  kmh: 72,
  tiles: 4,
  blocks: 650,
  heap: 80000000,
};
log.move('bajada');
function minute() {
  const start = performance.now();
  for (let i = 0; i < seconds; i++) {
    log.context.clock = i;
    log.event('accion', { name: 'prueba' });
    log.resource({ name: 'pista-27161171.bin', start: ms, duration: 35, status: 200, transfer: 16000 });
    for (let j = 0; j < fps; j++) {
      ms += 1000 / fps;
      if (j % 10 === 0) log.input(ms - 5);
      log.frame(ms, 4.5, 3, fps);
    }
    log.pulse();
  }
  return ((performance.now() - start) * 1000) / (seconds * fps);
}
for (let i = 0; i < 10; i++) minute();
const times = Array.from({ length: 60 }, minute).sort((a, b) => a - b);
const samples = [];
for (let i = 0; i < 15; i++) {
  const t = performance.now();
  log.snapshot();
  samples.push(performance.now() - t);
}
samples.sort((a, b) => a - b);
const report = log.snapshot();
console.log(
  'Núcleo · 60 lotes de ' +
    fps * seconds +
    ' dibujos simulados · ' +
    'mediana ' +
    ((times[29] + times[30]) / 2).toFixed(3) +
    ' µs/dibujo · P95 de lotes ' +
    times[56].toFixed(3) +
    ' µs/dibujo'
);
console.log(
  'Instantánea tras 70 minutos simulados · ' +
    Buffer.byteLength(JSON.stringify(report)) +
    ' B · mediana de 15 copias ' +
    samples[7].toFixed(2) +
    ' ms'
);
const size = async (path) => {
  const file = await readFile(path);
  return [
    file.length,
    brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }).length,
    gzipSync(file, { level: 6 }).length,
  ];
};
const page = await size('dist/index.html');
const base = values.base && (await size(values.base));
for (const [i, name] of ['HTML', 'Brotli 6', 'gzip 6'].entries()) {
  const diff = base
    ? ' · cambio de ' + (page[i] - base[i]) + ' B (' + ((page[i] / base[i] - 1) * 100).toFixed(2) + ' %)'
    : '';
  console.log(name + ' · ' + page[i] + ' B' + diff);
}
