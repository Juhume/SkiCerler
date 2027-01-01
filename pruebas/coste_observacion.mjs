// Coste aislado del registro continuo. No arranca Three.js ni el visor y
// no usa el resultado para aprobar o rechazar compilaciones en máquinas distintas.
import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { SessionLog } from '../fuentes/registro.js';

const { values } = parseArgs({ options: { base: { type: 'string' }, registro: { type: 'string' } } });
const fps = 120,
  seconds = 60;
function trial(Log, name) {
  let ms = 0;
  const log = new Log({ session: 'coste', build: '0123456789ab', version: '1', edition: 'web' }, () => ms);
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
  function latency(read) {
    const t = performance.now();
    read();
    return performance.now() - t;
  }
  return {
    name,
    minute,
    view: () => latency(() => log.view()),
    snapshot: () => latency(() => log.snapshot()),
    report: () => JSON.stringify(log.snapshot()),
  };
}
const trials = [trial(SessionLog, 'Actual')];
if (values.registro) {
  const { SessionLog: Previous } = await import(pathToFileURL(values.registro));
  trials.unshift(trial(Previous, 'Referencia'));
}
// Alternar el orden de cada pareja para que las dos versiones compartan
// el calentamiento de la máquina y los cambios de frecuencia del procesador.
function measure(method, warmup, n) {
  const samples = trials.map(() => []);
  for (let i = -warmup; i < n; i++) {
    for (let j = 0; j < trials.length; j++) {
      const k = i % 2 ? trials.length - 1 - j : j;
      const elapsed = trials[k][method]();
      if (i >= 0) samples[k].push(elapsed);
    }
  }
  return samples.map((rows) => rows.sort((a, b) => a - b));
}
const batches = measure('minute', 10, 60);
const views = measure('view', 4, 15);
const snapshots = measure('snapshot', 4, 15);
const reports = trials.map((t) => t.report());
for (const [i, t] of trials.entries()) {
  const times = batches[i];
  console.log(
    t.name +
      ' · núcleo · 60 lotes de ' +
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
      Buffer.byteLength(reports[i]) +
      ' B · mediana de 15 lecturas internas ' +
      views[i][7].toFixed(3) +
      ' ms · copia para la API ' +
      snapshots[i][7].toFixed(3) +
      ' ms'
  );
}
if (reports.length === 2) {
  const same = isDeepStrictEqual(JSON.parse(reports[0]), JSON.parse(reports[1]));
  console.log(same ? 'Los informes simulados coinciden.' : 'Los informes simulados contienen diferencias.');
}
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
