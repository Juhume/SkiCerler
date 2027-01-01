import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SessionLog } from '../fuentes/registro.js';
import { trace } from '../fuentes/lectura.js';
import { session, metrics } from '../herramientas/sesion.mjs';
import { evaluate } from '../herramientas/analizar.mjs';

let ms = 0;
const log = new SessionLog(
  { session: 'prueba', build: '0123456789ab', edition: 'web', version: '1' },
  () => ms
);
log.context = { resourceTiming: true, target: 60 };
ms = 10;
const a = log.begin('paquete', { resource: 'estacion.bin' });
ms += 20;
const b = log.begin('imagen', { resource: 'luz.webp' });
ms += 35;
log.end(b);
ms += 100;
log.end(a);
log.resource({ start: 5, name: 'documento', duration: 50, transfer: 1800 });
log.mark('listo');
log.move('bajada');
for (let i = 0; i < 50; i++) {
  ms += 20;
  log.frame(ms, 11, 6, 60);
}
log.pulse();
log.event('marca', { index: 1 });
const r = log.snapshot();
assert.equal(session({ observation: r }), r);
assert.throws(() => session({ schema: 'desconocido' }));
assert.throws(() => session({ ...r, events: null }));
assert.throws(() => session({ ...r, events: [{ ...r.events[0], seq: {} }] }));
assert.throws(() => session({ ...r, seconds: [{ ...r.seconds[0], target: 'dato incorrecto' }] }));
assert.throws(() => session({ ...r, phases: [{}] }));
assert.throws(() => session({ ...r, minutes: [{}] }));
assert.throws(() => session({ ...r, events: [{ ...r.events[0], data: { key: {} } }] }));
assert.throws(() => session({ ...r, resources: [{ name: 'x', start: 5, duration: -1 }] }));
assert.throws(() => session({ ...r, frames: { ...r.frames, cpu: {} } }));
const events = trace(r).traceEvents;
assert.equal(events.find((e) => e.name === 'imagen').dur, 35000);
assert.notEqual(events.find((e) => e.name === 'paquete').tid, events.find((e) => e.name === 'imagen').tid);
assert.equal(events.find((e) => e.name === 'marca').ts, 1165000);
assert.equal(events.find((e) => e.name === 'bajada' && e.ph === 'X').dur, 1000000);
assert.ok(events.some((e) => e.ph === 'M' && e.args.name === 'Fases'));
assert.ok(events.some((e) => e.ph === 'C' && e.name === 'FPS' && e.args.value === 50));
assert.ok(events.every((e, i) => Number.isFinite(e.ts) && (!i || e.ts >= events[i - 1].ts)));
assert.equal(metrics(r).fps, 50);
assert.equal(evaluate(r, { 'fps-min': 51 }).violations.length, 1);
assert.equal(evaluate(r, { 'control-ms': 500 }).violations.length, 1);
assert.equal(evaluate(r, { 'arranque-ms': 165, 'intervalo-ms': 20, mb: 0.002 }).violations.length, 0);
assert.equal(evaluate(r, {}, { ...metrics(r), fps: 60, ready: 100 }).violations.length, 2);
assert.equal(evaluate(r, { margen: 1 }, metrics(r)).violations.length, 0);

const dir = await mkdtemp(join(tmpdir(), 'cerler-informe-'));
try {
  const script = fileURLToPath(new URL('../herramientas/analizar.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  // Un campo que parece HTML sigue siendo texto al incrustar las mediciones.
  const text = '</script><img src=x onerror=alert(1)>/*LICENSES*/';
  r.events[0].data.key = text;
  await writeFile(join(dir, 'sesion.json'), JSON.stringify({ observation: r, browser: 'privado' }));
  const ok = run('sesion.json', '--json', '--exigir', '--html', 'informe.html', '--traza', 'traza.json');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout)[0].values.fps, 50);
  const html = await readFile(join(dir, 'informe.html'), 'utf8');
  assert.ok(!html.includes(text) && !html.includes('privado'));
  const embedded = html.split('<script type="application/json" id="data">')[1].split('</script>')[0];
  assert.equal(JSON.parse(embedded)[0].events[0].data.key, text);
  assert.equal(
    JSON.parse(await readFile(join(dir, 'traza.json'), 'utf8')).traceEvents.length,
    events.length
  );
  assert.equal(run('sesion.json', '--control-ms', '200').status, 1);
  assert.equal(run('sesion.json', '--arranque-ms', 'NaN').status, 2);
  assert.equal(run('sesion.json', '--html', 'sesion.json').status, 2);
  assert.equal(run('traza.json').status, 2);
  console.log('Análisis · umbrales, comparación, traza, entradas incorrectas y visor autónomo.');
} finally {
  await rm(dir, { recursive: true, force: true });
}
