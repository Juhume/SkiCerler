// Pruebas sin conexión exterior. La parte de Redis usa respuestas simuladas.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { allowed, audience } from '../fuentes/audiencia.js';
import { channels, audiences, places, device, invitation, source } from '../fuentes/canales.js';
import { aggregate, days, expires, report } from '../herramientas/negocio/agregados.mjs';
import { local } from '../herramientas/negocio/local.mjs';
import { remoteReader, remoteWriter } from '../herramientas/negocio/remoto.mjs';
import { receiver } from '../herramientas/negocio/receptor.mjs';
import { dashboard } from '../herramientas/negocio/informe.mjs';
import { prepare } from '../herramientas/negocio/preparar.mjs';
import { sample as example } from '../herramientas/negocio/ejemplo.mjs';

const origin = 'https://cerler.example';
const link = origin + '/juego/';
const raw = 'https://nombre:clave@cerler.example/juego/index.html?clave=oculta#privado';
assert.equal(invitation(raw), link);
for (const via of Object.keys(channels))
  for (const group of Object.keys(audiences))
    for (const place of Object.keys(places)) {
      const route = [via, group, place];
      const url = new URL(invitation(raw, route));
      assert.deepEqual(source(url, 'https://www.google.es/'), route);
      assert.equal(url.searchParams.has('para'), group !== 'sin');
      assert(!url.href.match(/oculta|clave|privado|nombre/));
    }
assert.throws(() => invitation(raw, ['__proto__', 'familia', 'portada']));
assert.throws(() => invitation(raw, ['copiar', 'test@example.org', 'portada']));
assert.deepEqual(source(new URL(link + '?via=correo&desde=meta&para=nombre')), ['correo', 'sin', 'meta']);
for (const [referrer, expected] of [
  ['', 'directa'],
  ['no es una URL', 'directa'],
  [link + '?dato=secreto', 'interna'],
  ['https://m.google.es/search?q=privado', 'buscador'],
  ['https://instagram.com/alguien', 'social'],
  ['https://eviltiktok.com/datos', 'externa'],
])
  assert.deepEqual(source(new URL(link + '?via=constructor&para=nombre&desde=meta'), referrer), [
    expected,
    'sin',
    'sin',
  ]);

for (const [ua, type, touch = 0] of [
  ['Mozilla/5.0 (iPhone; CPU iPhone OS)', 'movil'],
  ['Android 11; Mobile', 'movil'],
  ['iPad Mobile', 'tableta'],
  ['Macintosh; Intel Mac OS X', 'tableta', 5],
  ['Android 13', 'tableta'],
  ['X11; Linux x86_64', 'ordenador'],
  ['Windows NT 10.0', 'ordenador', 8],
  ['Macintosh', 'ordenador'],
  ['', 'otro'],
])
  assert.equal(device({ userAgent: ua, maxTouchPoints: touch }), type);
assert.equal(device({ userAgentData: { mobile: true } }), 'movil');
for (const [nav, params] of [
  [{ doNotTrack: '1' }, ''],
  [{ globalPrivacyControl: true }, ''],
  [{}, 'medir=1'],
  [{}, 'observar=0'],
  [{}, 'negocio=0'],
]) {
  assert(!allowed(nav, new URLSearchParams(params)));
}
assert(allowed({}, new URLSearchParams('observar=1')));

const hour = 3600000;
const start = Date.parse('2026-07-14T21:59:52Z');
const end = start + 10000;
const at = Math.floor(start / hour);
const direct = ['directa', 'sin', 'sin'];
const route = ['whatsapp', 'amigos', 'portada'];
const action = ['copiar', 'familia', 'meta'];
let now = start,
  playing = false;
const queue = [],
  payloads = [];
const config = {
  route,
  hardware: 'movil',
  now: () => now,
  playing: () => playing,
  idle: (job) => {
    queue.push(job);
  },
  send: (body) => payloads.push(JSON.parse(body)),
};
const a = audience(config);
a.start();
a.finish();
a.share('intento', action);
a.flush();
assert.equal(queue.length + payloads.length, 0);
a.enable(true);
a.enable(true);
assert.equal(queue.length, 1);
playing = true;
a.start();
queue.shift()(); // se perdió el hueco disponible al salir
a.schedule();
assert.equal(queue.length + payloads.length, 0);
now = end;
a.finish();
a.finish();
a.start();
a.start();
playing = false;
a.share('panel', ['sin', 'sin', 'meta']);
a.share('intento', action);
a.share('copiado', action);
assert.equal(queue.length, 1);
queue.shift()();
assert.deepEqual(payloads, [
  [
    1,
    'movil',
    [
      [at, 'visita', ...route],
      [at, 'inicio', ...route],
      [at, 'meta', ...route],
      [at, 'repite', ...route],
      [at + 1, 'panel', 'sin', 'sin', 'meta'],
      [at + 1, 'intento', ...action],
      [at + 1, 'copiado', ...action],
      [at, 'recomienda', ...route],
    ],
  ],
]);
a.enable(false);
a.enable(true);
a.start();
a.finish();
a.schedule();
a.flush();
assert.equal(queue.length, 0);
assert.equal(payloads.length, 1);
let stopped = false;
const quick = audience({
  ...config,
  idle: (job, first) => {
    assert(first);
    queue.push(job);
    return () => {
      stopped = true;
    };
  },
});
quick.enable(true);
quick.suspend();
quick.start();
assert(stopped);
queue.shift()(); // Incluso si la cancelación llega tarde no se hace el envío.
assert.equal(payloads.length, 1);

// Ejecutar el cliente real con un navegador simulado. Antes de que se pueda
// jugar sólo se lee la preferencia que determina si se muestra la pregunta.
const client = await build({
  entryPoints: ['fuentes/audiencia.js'],
  bundle: true,
  format: 'iife',
  globalName: 'client',
  write: false,
});
for (const directStart of [false, true]) {
  const listeners = {},
    timers = [],
    writes = [];
  let classified = 0;
  const addEventListener = (name, fn) => (listeners[name] = fn);
  const web = runInNewContext(client.outputFiles[0].text + ';client', {
    URL,
    URLSearchParams,
    location: new URL(link),
    localStorage: { getItem: () => 'si' },
    document: { hidden: false, addEventListener },
    navigator: {
      get userAgent() {
        classified++;
        return 'iPhone';
      },
    },
    addEventListener,
    setTimeout: (fn, delay) => timers.push({ fn, delay }),
    clearTimeout: (id) => {
      timers[id - 1].cancelled = true;
    },
    fetch: async (url, opts) => writes.push(JSON.parse(opts.body)),
  });
  const app = { view: 'home', dialog: {} };
  const state = web.connect(app, () => {});
  assert(state.choice);
  listeners.visibilitychange();
  assert.equal(state.counters, undefined);
  assert.equal(classified + timers.length + writes.length, 0);
  if (directStart) Object.assign(app, { view: 'race', run: {} });
  state.ready();
  state.ready();
  assert.equal(classified, 1);
  if (directStart) assert.equal(timers.length, 0);
  else {
    assert.equal(timers[0].delay, 5000);
    app.view = 'race';
    state.counters.suspend();
    assert(timers[0].cancelled);
    state.counters.start();
    timers[0].fn();
  }
  assert.equal(writes.length, 0);
  app.dialog.opened = 'pause';
  state.counters.schedule();
  assert.equal(timers.at(-1).delay, 200);
  timers.at(-1).fn();
  assert.equal(writes.length, 1);
  assert.deepEqual(
    writes[0][2].map((row) => row[1]),
    ['visita', 'inicio']
  );
}

const b = audience(config);
b.enable(true);
b.start();
b.enable(false);
queue.shift()();
assert.equal(payloads.length, 1);
b.enable(true);
queue.shift()();
assert.deepEqual(payloads.pop(), [1, 'movil', [[at + 1, 'visita', ...route]]]);
let total = 0,
  largest = 0,
  batches = 0;
const capped = audience({
  ...config,
  send: (body) => {
    const batch = JSON.parse(body);
    assert(aggregate(batch, end));
    largest = Math.max(largest, Buffer.byteLength(body));
    total += batch[2].length;
    batches++;
  },
});
capped.enable(true);
for (let i = 0; i < 8; i++) {
  for (let n = 0; n < 200; n++) capped.share('intento', action);
  if (i === 0) assert.equal(queue.length, 1);
  while (queue.length) queue.shift()();
  if (i === 0) assert.equal(total, 24);
}
assert.equal(total, 60);
assert.equal(batches, 5);
assert(largest < 1536);
let failed = 0;
const offline = audience({
  ...config,
  send: () => {
    failed++;
    throw Error('Sin conexión');
  },
});
offline.enable(true);
offline.flush();
offline.flush();
queue.shift()();
assert.equal(failed, 1);

const sample = payloads[0],
  entry = [at, 'visita', ...direct];
const counts = aggregate(sample, end);
const first = counts.get('2026-07-14'),
  next = counts.get('2026-07-15');
assert.equal(counts.size, 2);
for (const code of [
  'hora:23:visita',
  'canal:whatsapp:inicio',
  'equipo:movil:meta',
  'publico:amigos:repite',
  'enlace:whatsapp.amigos:recomienda',
  'horaEnlace:23:visita',
  'equipoCanal:whatsapp.movil:inicio',
  'horaCanal:whatsapp.23:visita',
])
  assert.equal(first.get(code), 1, code);
for (const code of [
  'hora:00:copiado',
  'lugar:meta:panel',
  'enlace:copiar.familia:copiado',
  'horaCanal:copiar.00:intento',
])
  assert.equal(next.get(code), 1, code);
assert(!first.has('canal:copiar:visita'));
assert(!next.has('total:todas:inicio'));
for (const data of [
  null,
  {},
  [],
  [2, 'movil', [entry]],
  [1, 'modelo', [entry]],
  [1, 'movil', []],
  [1, ['movil'], [entry]],
  [1, 'movil', [entry, entry]],
  [1, 'movil', [entry], 'campo libre'],
  [1, 'movil', Array(13).fill([at, 'intento', ...route])],
])
  assert.equal(aggregate(data, end), undefined);
for (const row of [
  [...entry, 'otro'],
  [null, 'meta', ...route],
  [at, 'nombre', ...route],
  [at, 'copiado', ...route],
  [at, 'cancelacion', ...action],
  [at, 'nativo', ...action],
  [at, 'intento', ...direct],
  [at, 'panel', ...route],
  [at, 'salida', '__proto__', 'sin', 'portada'],
  [at, 'visita', 'copiar', 'nombre', 'portada'],
  [at, 'inicio', 'correo', 'sin', 'secreto'],
  [at, 'visita', 'directa', 'amigos', 'sin'],
]) {
  assert.equal(aggregate([1, 'movil', [[at, 'intento', ...route], row]], end), undefined);
}
for (const bad of [0, at - 25, at + 2, Number.MAX_SAFE_INTEGER]) {
  const batch = aggregate([1, 'otro', [[bad, 'visita', ...direct]]], end);
  assert.equal(batch.get('2026-07-15').get('hora:00:visita'), 1);
}
for (const [iso, expected] of [
  ['2026-03-29T00:05Z', '01'],
  ['2026-03-29T01:05Z', '03'],
  ['2026-10-25T00:05Z', '02'],
  ['2026-10-25T01:05Z', '02'],
]) {
  const time = Date.parse(iso);
  const batch = aggregate([1, 'otro', [[Math.floor(time / hour), 'visita', ...direct]]], time);
  assert.equal(batch.get(iso.slice(0, 10)).get('hora:' + expected + ':visita'), 1);
}
for (const day of ['2026-03-15', '2026-10-12', '2026-12-10']) {
  const expiry = expires(day) * 1000;
  assert.equal(days(expiry - 1).at(-1), day);
  assert(!days(expiry).includes(day));
}
console.log(
  'Canales, atribución, permisos, salida diferida, límites, privacidad y cambio de hora verificados.'
);

const secret = 'texto-privado-de-prueba';
const dir = await mkdtemp(join(tmpdir(), 'cerler-negocio-'));
try {
  const file = join(dir, 'datos.sqlite');
  const store = local(file);
  store.add(counts, end);
  store.add(counts, end);
  const data = store.read(end);
  assert.equal(data.days.length, 30);
  assert.equal(data.days[0].counts['total:todas:copiado'], 2);
  assert.equal(data.days[1].counts['total:todas:visita'], 2);
  store.close();
  const restored = local(file);
  assert.deepEqual(restored.read(end), data);
  const after = restored.read(end + 31 * 24 * hour);
  assert(after.days.every((day) => !Object.keys(day.counts).length));
  assert(restored.read(end).days.every((day) => !Object.keys(day.counts).length));
  restored.close();

  const html = await dashboard(data);
  const demo = example(end);
  assert.equal(demo.sample, true);
  assert(demo.days.some((d) => d.counts['total:todas:visita'] > 0));
  let multi = false;
  for (const { counts } of demo.days) {
    const total = (event) => counts['total:todas:' + event] || 0;
    const actions = total('copiado') + total('nativo') + total('salida');
    assert.equal(actions + total('cancelacion') + total('error'), total('intento'));
    assert(total('recomienda') <= actions && total('recomienda') <= total('visita'));
    assert(total('meta') <= total('inicio') && total('inicio') <= total('visita'));
    if (total('recomienda') < actions) multi = true;
  }
  assert(multi);
  assert(!data.sample);
  assert.match(html, /Audiencia y difusión/);
  assert(!html.includes(secret));
  assert(!html.match(/<script [^>]*src=|https?:\/\/[^\s'"]+\.woff2|UPSTASH_|api\/negocio/));
  assert(
    !(await dashboard({ ...data, unexpected: '</script><script>prueba()' })).includes('<script>prueba()')
  );

  const env = {
    UPSTASH_REDIS_REST_URL: 'https://redis.example',
    UPSTASH_REDIS_REST_TOKEN: secret,
    UPSTASH_REDIS_REST_READ_ONLY_TOKEN: 'leer',
  };
  const calls = [];
  const request = async (url, settings) => {
    const commands = JSON.parse(settings.body);
    assert.equal(url.origin, env.UPSTASH_REDIS_REST_URL);
    assert.equal(settings.method, 'POST');
    assert.equal(settings.redirect, 'error');
    assert.equal(
      settings.headers.authorization,
      'Bearer ' + (url.pathname === '/multi-exec' ? secret : 'leer')
    );
    calls.push({ path: url.pathname, commands });
    if (url.pathname === '/pipeline')
      return Response.json(
        commands.map(([, key]) => ({
          result: [...(counts.get(key.slice(-10)) || [])].flat().map(String),
        }))
      );
    return Response.json(commands.map(() => ({ result: 1 })));
  };
  const writer = remoteWriter(env, request);
  const reader = remoteReader(env, request);
  assert(!('read' in writer) && !('add' in reader));
  await writer.add(counts);
  assert.deepEqual(await reader.read(end), { ...report(counts, end), remote: 'produccion' });
  assert.deepEqual(
    calls.map((c) => c.path),
    ['/multi-exec', '/pipeline']
  );
  assert.equal(calls[1].commands.length, 30);
  assert(calls[1].commands.every(([cmd]) => cmd === 'HGETALL'));
  const commands = calls[0].commands;
  assert.equal(commands.filter(([cmd]) => cmd === 'EXPIREAT').length, 2);
  for (const [cmd, key, field, n] of commands) {
    const day = key.slice(-10);
    assert.equal(key, 'cerler:negocio:1:' + day);
    if (cmd === 'EXPIREAT') assert.equal(field, expires(day));
    else {
      assert.equal(cmd, 'HINCRBY');
      assert.equal(counts.get(day).get(field), n);
    }
  }
  await remoteWriter({ ...env, VERCEL_ENV: 'preview' }, request).add(counts);
  assert(calls.at(-1).commands.every(([, k]) => k.startsWith('cerler:negocio:pruebas:')));
  // Sólo lectura desde el equipo del operador. Cambiar de día renueva todos
  // los contadores. El resto del tiempo se leen únicamente los días abiertos.
  const limited = remoteReader(
    { ...env, UPSTASH_REDIS_REST_TOKEN: undefined, VERCEL_ENV: 'preview' },
    request
  );
  const before = calls.length;
  const [first, concurrent] = await Promise.all([limited.live(end), limited.live(end)]);
  assert.equal(first, concurrent);
  assert.equal(first, await limited.live(end + 9000));
  assert.equal(first.remote, 'pruebas');
  assert.equal(calls.length, before + 1);
  assert(calls.at(-1).commands.every(([, k]) => k.startsWith('cerler:negocio:pruebas:')));
  const later = await limited.live(end + 60000);
  assert.equal(calls.at(-1).commands.length, 3);
  assert.deepEqual(later.days, first.days);
  assert.notEqual(later.generated, first.generated);
  const tomorrow = await limited.live(end + 24 * hour);
  assert.equal(calls.at(-1).commands.length, 30);
  assert.deepEqual(tomorrow.days[1], first.days[0]);
  // Tras dos días, los contadores de ayer aún conservan los del día anterior
  // aunque la consulta abreviada ya no incluya esa fecha.
  const future = end + 2 * 24 * hour;
  const complete = await limited.live(future);
  const short = await limited.live(future + 60000);
  assert.equal(calls.at(-1).commands.length, 3);
  assert.deepEqual(short.days[3], first.days[1]);
  assert.deepEqual(short.days, complete.days);
  let serviceDown = true;
  const recovering = remoteReader(env, (...args) =>
    serviceDown ? Promise.reject(Error('Sin servicio')) : request(...args)
  );
  await assert.rejects(recovering.live(end));
  serviceDown = false;
  assert.deepEqual((await recovering.live(end)).days, first.days);
  await assert.rejects(remoteWriter({}, request).add(counts));
  await assert.rejects(
    remoteReader({ ...env, UPSTASH_REDIS_REST_URL: 'http://redis.example' }, request).read()
  );
  await assert.rejects(remoteWriter(env, async () => Response.json([])).add(counts));
  await assert.rejects(remoteReader(env, async () => new Response(null, { status: 503 })).read());
  for (const value of [['campo'], ['campo', '-1'], ['campo', 'xyz'], 17]) {
    await assert.rejects(
      remoteReader(env, async () => Response.json(Array(30).fill({ result: value }))).read(end)
    );
  }

  // La carpeta de publicación parte de los ficheros concretos de la
  // compilación. No copiar una base, una configuración ni un informe local.
  await mkdir(join(dir, 'dist/recursos'), { recursive: true });
  await writeFile(join(dir, 'dist/index.html'), '<html></html>');
  await writeFile(join(dir, 'dist/.env'), secret);
  await writeFile(join(dir, 'dist/recursos/mono.woff2'), 'tipografía');
  const files = new Map([
    ['index.html', null],
    ['recursos/mono.woff2', '0123456789abcdef'],
  ]);
  for (const name of ['.env', '../datos.sqlite', 'recursos/mono.woff2?dato=privado', 'informe.html']) {
    await assert.rejects(prepare(new Map([...files, [name, null]]), 'prueba', dir));
  }
  const target = await prepare(files, 'prueba', dir);
  assert.deepEqual((await readdir(target)).sort(), ['api', 'dist', 'vercel.json']);
  assert.deepEqual(await readdir(join(target, 'api')), ['negocio.mjs']);
  assert.deepEqual((await readdir(join(target, 'dist'))).sort(), ['index.html', 'recursos', 'terreno']);
  const settings = JSON.parse(await readFile(join(target, 'vercel.json')));
  const immutable = settings.headers.find((rule) => rule.source === '/recursos/mono.woff2');
  assert.equal(immutable.has[0].value, '^0123456789abcdef$');
  assert.match(immutable.headers[0].value, /immutable/);
  assert.equal(settings.outputDirectory, 'dist');
  // El servidor de prueba no tiene acceso a Redis. El lector simulado
  // rechaza cualquier orden distinta de una consulta de los datos de prueba.
  await writeFile(join(dir, 'dist/index.html'), '<script id="difusion" data-negocio="1"></script>');
  const mock = join(dir, 'lector.mjs');
  await writeFile(
    mock,
    `globalThis.fetch = async (url, opts) => {
    const batch = JSON.parse(opts.body);
    if (url.href !== 'https://redis.example/pipeline' ||
      opts.headers.authorization !== 'Bearer leer' ||
      !batch.every(([cmd, key]) => cmd === 'HGETALL' && key.startsWith('cerler:negocio:pruebas:')))
      throw Error('Operación no prevista');
    return Response.json(batch.map((_, i) => ({result: i ? [] : ['total:todas:visita', '37']})));
  }`
  );
  for (const [db, observe, expected, monitor] of [
    [':memory:', true, 204],
    [':memory:', false, 204],
    [dir, true, 503],
    [':memory:', true, 204, true],
  ]) {
    const processServer = spawn(
      process.execPath,
      [
        '--import',
        mock,
        'herramientas/servir.mjs',
        '--port',
        '0',
        '--dir',
        join(dir, 'dist'),
        '--archivo-negocio',
        db,
        ...(observe ? ['--observar'] : []),
        ...(monitor ? ['--negocio-remoto'] : []),
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env, VERCEL_ENV: 'preview' } }
    );
    const output = createInterface({ input: processServer.stdout });
    try {
      const [address] = await Promise.race([
        once(output, 'line'),
        once(processServer, 'exit').then(() => {
          throw Error('No arrancó el servidor de prueba');
        }),
      ]);
      assert.match(address, /^http:\/\/127\.0\.0\.1:\d+\/$/);
      assert.equal((await fetch(address)).status, 200);
      const post = await fetch(address + 'api/negocio', {
        method: 'POST',
        headers: { origin: new URL(address).origin, 'content-type': 'application/json' },
        body: JSON.stringify(sample),
      });
      assert.equal(post.status, expected);
      const res = await fetch(address + '__cerler/negocio/datos');
      if (observe && expected === 204) {
        assert.equal(res.status, 200);
        const values = await res.json();
        assert.equal(values.remote, monitor ? 'pruebas' : undefined);
        assert.equal(
          values.days.reduce((n, d) => n + (d.counts['total:todas:visita'] || 0), 0),
          monitor ? 37 : 1
        );
        if (monitor) {
          const dashboard = await fetch(address + '__cerler/negocio/').then((res) => res.text());
          assert(dashboard.includes('"remote":"pruebas"'));
          assert(!dashboard.includes('redis.example') && !dashboard.includes(secret));
        }
        const state = await fetch(address + '__cerler/estado').then((r) => r.json());
        assert.equal(state.completed, 1);
        assert.equal(state.recent[0].resource, 'documento');
      } else assert.equal(res.status, 404);
    } finally {
      output.close();
      if (processServer.exitCode === null) {
        const stop = once(processServer, 'exit');
        processServer.kill();
        await stop;
      }
    }
  }
  const filename = join(target, 'api/negocio.mjs');
  const code = await readFile(filename, 'utf8');
  assert(code.includes('HINCRBY') && code.includes('cerler.sumar'));
  assert(!code.match(/HGETALL|READ_ONLY_TOKEN|\/pipeline\b|CERLER_PG_LECTURA|cerler\.leer|negocio\.json/));
  assert(!code.includes(secret) && !code.includes('sqlite') && !code.includes('panel.js'));
  const { default: api } = await import(filename);
  let status;
  await api(
    { method: 'GET', headers: {} },
    {
      writeHead: (code) => {
        status = code;
      },
      end() {},
    }
  );
  assert.equal(status, 405);
} finally {
  await rm(dir, { recursive: true, force: true });
}
for (const mode of ['1', '0']) {
  const result = await build({
    entryPoints: ['fuentes/difusion.js'],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    write: false,
    define: { CERLER_NEGOCIO: mode },
  });
  const body = result.outputFiles[0].text;
  assert(!body.match(/UPSTASH|TOKEN|Vercel|\.sqlite|CERLER_PG|neon\.tech|cerler\.sumar/));
  assert.equal(body.includes('/api/negocio'), mode === '1');
  assert.equal(body.includes('cerler.estadisticas.1'), mode === '1');
  assert(body.includes('navigator.share') && body.includes('https://wa.me/'));
}
console.log(
  'Persistencia, caducidad, Redis simulado, informe privado y contenido del despliegue verificados.'
);

const written = [];
const collector = receiver({ add: (c) => written.push(c) });
const unavailable = receiver({
  add() {
    throw Error(secret);
  },
});
const limited = receiver({ add() {} }, 1);
const server = createServer((req, res) =>
  (req.url === '/error' ? unavailable : req.url === '/cupo' ? limited : collector)(req, res)
);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const url = 'http://127.0.0.1:' + server.address().port;
  const body = JSON.stringify(sample);
  const post = async (expected, headers = {}, data = body, path = '/') => {
    const res = await fetch(url + path, {
      method: 'POST',
      headers: { origin: url, 'content-type': 'application/json', ...headers },
      body: data,
    });
    assert.equal(res.status, expected);
    assert.match(res.headers.get('cache-control'), /no-store/);
    assert.equal(await res.text(), '');
  };
  assert.equal((await fetch(url)).status, 405);
  await post(403, { origin: 'https://otra.example' });
  await post(403, { origin: 'null' });
  await post(403, { 'sec-fetch-site': 'cross-site' });
  await post(415, { 'content-type': 'text/plain' });
  await post(400, {}, '{');
  await post(400, {}, JSON.stringify({ nombre: secret }));
  await post(413, {}, ' '.repeat(1537));
  await post(204, { dnt: '1' });
  await post(204, { 'sec-gpc': '1' });
  await post(503, {}, body, '/error');
  await post(204, {}, body, '/cupo');
  await post(429, {}, body, '/cupo');
  assert.equal(written.length, 0);
  await post(204, {
    'content-type': 'application/json; charset=utf-8',
    'sec-fetch-site': 'same-origin',
    referer: origin + '/' + secret,
  });
  assert.equal(written.length, 1);
  assert(!JSON.stringify(report(written[0])).includes(secret));
  // Vercel puede entregar el JSON listo en vez del stream de Node.
  let status;
  await collector(
    {
      method: 'POST',
      headers: { host: 'cerler.example', origin, 'content-type': 'application/json' },
      body: sample,
    },
    {
      writeHead: (code) => {
        status = code;
      },
      end() {},
    }
  );
  assert.equal(status, 204);
  assert.equal(written.length, 2);
} finally {
  server.close();
}
console.log(
  'El receptor admite datos válidos del propio origen y rechaza lecturas, cuerpos inválidos y excesos de cuota.'
);
