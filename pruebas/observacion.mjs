import assert from 'node:assert/strict';
import { SessionLog, limits, errorType } from '../fuentes/registro.js';
import { readPack } from '../fuentes/descarga.js';
import { resourceName } from '../fuentes/recurso.js';
import { deflateSync } from 'node:zlib';

const identity = { build: '0123456789ab', edition: 'web', version: '1.8.3', session: 'prueba' };
let ms = 0;
const clock = () => ms;
assert.equal(resourceName('terreno/-8_-7.js?dato=privado'), '-8_-7.js');
assert.equal(resourceName('recursos/pista-1290234898.bin?v=123'), 'pista-1290234898.bin');
for (const name of [
  'recursos/pista-123456789.bin',
  'recursos/privado.webp',
  'terreno/8_0.js',
  'recursos/estacion.bin/privado',
  'otra/recursos/map.webp',
  'https://otro/recursos/estacion.bin',
])
  assert.equal(resourceName(name), undefined);
const log = new SessionLog(identity, clock);
ms = 123;
log.move('datos');
log.mark('datos');
log.mark('datos');
assert.equal(log.counts.hito, 2);
assert.equal(log.events.find((e) => e.code === 'fase').data.duration, 123);
assert.equal(log.snapshot().longTasks, null);
assert.equal(errorType({ name: 'correo@ejemplo.invalid' }), 'Desconocido');
assert.equal(
  errorType({
    get name() {
      throw new Error('x');
    },
  }),
  'Desconocido'
);

// Dos descargas cruzadas, una sustituida y otra fallida. La cancelación de
// una tercera solicitud no resuelve la incidencia de la segunda.
const a = log.begin('seleccion', { resource: 'A' });
const b = log.begin('seleccion', { resource: 'B' });
ms += 320;
log.fail(b, new TypeError('dato confidencial'), { status: 503 });
log.end(a, { cancelled: true });
log.end(b);
log.end(log.begin('seleccion', { resource: 'B' }), { cancelled: true });
assert.equal(log.snapshot().status, 'warn');
assert.equal(log.snapshot().active[0].data.duration, 320);
assert.ok(!JSON.stringify(log.snapshot()).includes('confidencial'));
assert.equal(log.operations.seleccion.cancelled, 2);
assert.equal(log.operations.seleccion.failed, 1);
const retry = log.begin('seleccion', { resource: 'B' });
ms += 10500;
log.pulse();
assert.equal(log.snapshot().pending[0].duration, 10500);
assert.equal(log.snapshot().active.length, 2);
log.end(retry);
assert.equal(log.snapshot().status, 'ok');
assert.equal(log.snapshot().incidents.at(-1).resolved, ms);

// El lector real separa un HTTP fallido de un cuerpo corrupto.
globalThis.cerlerObserva = log;
log.asset = () => 'estacion.bin';
const read = (response) => readPack('recursos/estacion.bin?v=privado', Promise.resolve(response));
await assert.rejects(read(new Response(null, { status: 503 })));
assert.equal(log.snapshot().active[0].data.step, 'descarga');
assert.deepEqual(await read(new Response(deflateSync('{"ok":1}'))), { ok: 1 });
await assert.rejects(read(new Response(deflateSync('truncado'))));
assert.equal(log.snapshot().active[0].data.step, 'lectura');
assert.equal(log.snapshot().active[0].data.status, 200);
await read(new Response(deflateSync('[]')));
assert.equal(log.pending.size, 0);
assert.equal(log.active.size, 0);
assert.ok(!JSON.stringify(log.snapshot()).includes('privado'));
delete globalThis.cerlerObserva;

// El contador va por dibujos, no por llamadas a rAF. Se interrumpe al
// ocultar la página o al pasar por un menú y se reinicia al cambiar de fase.
log.context.target = 60;
log.move('bajada');
const draw = (gap, target = 60) => {
  ms += gap;
  log.frame(ms, 7.3, 5, target);
};
const second = (fps) => {
  for (let i = 0; i < fps; i++) draw(1000 / fps);
  log.pulse();
};
second(60);
log.input(ms - 6);
log.input(ms - 4);
second(20);
assert.equal(log.snapshot().status, 'ok');
second(20);
assert.equal(log.snapshot().active[0].code, 'cadencia.baja');
second(60);
second(60);
const stable = log.snapshot();
assert.equal(stable.status, 'ok');
assert.equal(stable.inputs.received, 2);
assert.equal(stable.inputs.queue.max, 6);
assert.equal(stable.inputs.sent.max, 56);
assert.equal(stable.seconds.find((s) => s.control != null).control, 56);
assert.equal(stable.frames.interval.p95, 50);
assert.equal(stable.frames.submission.p95, 50);
assert.equal(stable.frames.late, 40);
assert.equal(stable.frames.render.p50, 5);
log.move('pausa');
ms += 60000;
draw(20);
log.pulse();
log.move('bajada');
draw(30);
assert.equal(log.snapshot().frames.interval.max, 50);
ms += 3100;
log.pulse();
assert.equal(log.snapshot().active[0].code, 'imagen.detenida');
draw(10);
assert.equal(log.snapshot().frames.stalls, 1);
assert.equal(log.snapshot().status, 'ok');
log.move('oculta');
ms += 300000;
log.move('portada');
for (let i = 0; i < 10; i++) draw(3000);
log.pulse();
const s = log.snapshot();
assert.equal(s.frames.stalls, 1);
assert.equal(s.status, 'ok');
assert.ok(Math.abs(s.phases.reduce((v, p) => v + p.ms, 0) - s.elapsed) < 1);
log.context = { renderer: 'CPU', target: null };
log.move('bajada');
for (const rate of [10, 10, 16, 20, 20]) {
  for (let i = 0; i < rate; i++) draw(1000 / rate, null);
  log.pulse();
  if (rate === 16) assert.equal(log.snapshot().active[0].code, 'cadencia.baja');
}
assert.equal(log.snapshot().status, 'ok');

// Tres horas a 120 Hz, con más de un millón de dibujos. Ni las tormentas de
// excepciones ni las peticiones colgadas pueden crecer sin límite.
ms = 0;
const long = new SessionLog(identity, clock);
long.move('bajada');
long.problem('grafica.perdida', { reason: 'prueba' }, 'error');
for (let i = 0; i < 10800; i++) {
  for (let j = 0; j < 120; j++) {
    ms += 1000 / 120;
    long.frame(ms, 3.4, 2, 120);
  }
  long.pulse();
  long.problem('grafica.perdida', {}, 'error');
  long.event('accion', { name: 'repetir' });
  long.resource({ name: 'nieve', transfer: 123 });
}
const r = long.snapshot();
assert.equal(r.frames.draws, 1296000);
assert.equal(r.frames.fps, 120);
assert.equal(r.frames.interval.n, r.frames.draws - 1);
assert.equal(r.network.transferred, 10800 * 123);
assert.equal(r.active[0].count, 10801);
assert.equal(r.incidents.length, 1);
assert.equal(r.status, 'error');
assert.equal(r.resources.length, limits.resources);
assert.equal(r.seconds.length, limits.seconds);
assert.equal(r.minutes.length, limits.minutes + 1);
assert.equal(r.events.length, limits.events);
assert.ok(r.discarded.events > 10000);
assert.ok(r.discarded.minutes > 0);
r.active[0].data.reason = 'alterado';
assert.equal(long.snapshot().active[0].data.reason, 'prueba');
long.resolve('grafica.perdida');
assert.equal(long.snapshot().status, 'ok');
long.problem('arranque.fallo', {}, 'error');
for (let i = 0; i < 500; i++) {
  long.begin('lectura');
  long.problem('error', {}, 'warn', 'operacion' + i);
}
assert.equal(long.active.size, limits.incidents);
assert.ok(long.active.has('arranque.fallo'));
assert.equal(long.status, 'error');
assert.equal(long.incidents.length, limits.incidents);
assert.equal(long.pending.size, limits.pending);
assert.equal(long.discarded.pending, 500 - limits.pending);
assert.ok(JSON.stringify(long.snapshot()).length < 500000);
const network = new SessionLog(identity, clock);
network.context = { resourceTiming: true };
network.hasTasks = true;
network.resource({ name: 'documento', transfer: 123 });
network.tasks.add(70);
network.pulse();
ms += 1000;
network.resource({ name: 'imagen', transfer: 23 });
network.pulse();
assert.deepEqual(
  network.seconds.map((s) => [s.bytes, s.tasks]),
  [
    [123, 1],
    [23, 0],
  ]
);
assert.ok(network.seconds.every((s) => s.fps == null));
network.move('bajada');
network.frame(0, 3, 1, 60);
ms += 28;
network.frame(16, 15, 11, 60);
const sent = network.snapshot().frames;
assert.equal(sent.interval.p95, 16);
assert.equal(sent.submission.p95, 28);
assert.equal(network.snapshot().seconds.at(-1).submission, 28);
assert.equal(network.seconds.length, 2);
assert.equal(network.window.cpu.n, 2);
assert.equal(network.network.sized, 2);
assert.equal(network.network.statuses, 0);

// La fusión de histogramas conserva los dibujos y los percentiles, incluso
// al consultar a media ventana. Comparar contra las muestras individuales
// de un recorrido que mezcla pausas, movimientos y cambios de minuto.
ms = 0;
const ledger = new SessionLog(identity, clock);
ledger.context = { viewport: [390, 844], renderer: 'CPU', course: 'ampriu' };
const samples = [];
const check = (v, rows) => {
  const sorted = rows.map((s) => s.cpu).sort((a, b) => a - b);
  const percentile = (q) => sorted[Math.ceil(sorted.length * q) - 1] ?? null;
  assert.equal(v.draws, rows.length);
  assert.equal(v.interval.n, rows.filter((s) => s.gap).length);
  assert.equal(v.cpu.p50, percentile(0.5));
  assert.equal(v.cpu.p95, percentile(0.95));
  assert.equal(v.cpu.p99, percentile(0.99));
  assert.equal(v.cpu.max, sorted.at(-1) ?? null);
  assert.equal(v.stalls, rows.filter((s) => s.gap >= 250).length);
};
for (let run = 0; run < 20; run++) {
  const phase = ['bajada', 'pausa', 'remonte', 'bajada', 'meta'][run % 5];
  const play = phase === 'bajada' || phase === 'remonte';
  ledger.move(phase);
  for (let i = 0; i < 195; i++) {
    const gap = i % 45 === 1 ? 300 : 25;
    const cpu = (i * 11 + run) % 97;
    ms += gap;
    ledger.frame(ms, cpu, cpu / 2, 60);
    samples.push({ phase, cpu, ms, gap: play && i ? gap : 0 });
    if (i % 43 === 0) {
      const current = ledger.view();
      check(current.frames, samples);
      check(
        current.phases.find((p) => p.key === phase),
        samples.filter((s) => s.phase === phase)
      );
      assert.equal(
        current.minutes.reduce((n, m) => n + m.draws, 0),
        samples.length
      );
      assert.equal(
        current.seconds.reduce((n, s) => n + s.draws, 0),
        samples.length
      );
    }
    if (i % 32 === 0) ledger.pulse();
  }
}
const all = ledger.snapshot();
check(all.frames, samples);
for (const p of all.phases)
  check(
    p,
    samples.filter((s) => s.phase === p.key)
  );
for (const m of all.minutes)
  check(
    m,
    samples.filter((s) => s.ms > m.start && s.ms <= m.end)
  );
assert.ok(all.minutes.length >= 3);

// Fijar conserva las incidencias sin resolver y los datos de las listas
// cuando el juego continúa. La copia pública admite cambios del llamante.
ledger.resource({ name: 'estacion.bin', transfer: 42 });
ledger.problem('prueba', { status: 503 });
ledger.end(ledger.begin('imagen', { resource: 'mapa' }));
const pending = ledger.begin('paquete', { resource: 'mapa' });
const frozen = ledger.view();
const fixed = JSON.stringify(frozen);
const mutable = ledger.snapshot();
assert.equal(JSON.stringify(mutable), fixed);
mutable.frames.interval.p95 = -1;
mutable.context.viewport[0] = 0;
mutable.active.at(-1).context.viewport[1] = 0;
mutable.active.at(-1).data.status = 0;
mutable.pending.at(-1).data.resource = 'mutado';
mutable.operations.imagen.n = 0;
mutable.minutes[0].cpu.max = -1;
mutable.phases[1].cpu.n = 0;
mutable.seconds[0].phase = 'mutada';
mutable.resources[0].name = 'mutado';
mutable.events.at(-1).data.resource = 'mutado';
assert.equal(JSON.stringify(ledger.view()), fixed);
ledger.end(pending);
ledger.problem('prueba', { status: 503 });
ledger.resolve('prueba');
ledger.end(ledger.begin('imagen'));
ledger.move('bajada');
for (let i = 0; i < 500; i++) {
  ms += 1000;
  ledger.frame(ms, 50, 5, 60);
  ledger.event('nuevo');
  ledger.resource({ name: 'pista', transfer: 1000 });
  ledger.pulse();
}
assert.equal(JSON.stringify(frozen), fixed);
assert.equal(ledger.snapshot().operations.imagen.n, 2);

// El cambio de fase justo antes del minuto no divide la ventana de FPS.
ms = 0;
const boundary = new SessionLog(identity, clock);
ms = 59600;
boundary.move('bajada');
for (let i = 0; i < 8; i++) {
  ms += 50;
  boundary.frame(ms, 5, 4, 60);
}
boundary.pulse();
assert.equal(boundary.seconds.length, 0);
assert.equal(boundary.view().minutes[0].draws, 8);
assert.equal(boundary.view().seconds[0].draws, 8);
for (let i = 0; i < 12; i++) {
  ms += 50;
  boundary.frame(ms, 10, 7, 60);
}
const around = boundary.snapshot();
assert.equal(around.seconds.length, 1);
assert.equal(around.seconds[0].draws, 20);
assert.equal(around.seconds[0].fps, 20);
assert.equal(around.minutes[1].draws, 12);
assert.equal(around.frames.interval.n, 19);
boundary.pulse();
assert.equal(boundary.seconds[0].draws, 20);
assert.equal(boundary.frames.interval.n, 19);
console.log('Observación · descargas, pausas, alertas, latencia, fusión, lecturas fijadas y 3 h a 120 Hz.');
