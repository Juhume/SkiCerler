// El controlador real interpreta las respuestas. Las pruebas no necesitan
// credenciales ni hacen peticiones a la base del juego.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { neonConfig } from '@neondatabase/serverless';
import { aggregate, days } from '../herramientas/negocio/agregados.mjs';
import { operator } from '../herramientas/negocio/operador.mjs';
import { remoteReader, remoteWriter } from '../herramientas/negocio/remoto.mjs';

const now = Date.parse('2026-03-29T22:15:00Z');
const hour = Math.floor(now / 3600000);
const dates = days(now);
const counters = aggregate(
  [
    1,
    'movil',
    [
      [hour - 24, 'visita', 'whatsapp', 'sin', 'meta'],
      [hour - 1, 'inicio', 'whatsapp', 'sin', 'meta'],
      [hour, 'meta', 'whatsapp', 'sin', 'meta'],
    ],
  ],
  now
);
assert.equal(counters.size, 3);
const rows = [];
for (const [dia, fields] of counters) for (const [campo, n] of fields) rows.push({ dia, campo, n });
const dsn = (role) => 'postgresql://' + role + ':ejemplo@db.example.org/cerler';
const env = { VERCEL_ENV: 'preview', CERLER_PG_ESCRITURA: dsn('envia') };
const requests = [];
let response;
const original = neonConfig.fetchFunction;
const dir = await mkdtemp(join(tmpdir(), 'cerler-operador-'));
try {
  neonConfig.fetchFunction = async (url, opts) => {
    requests.push({
      url,
      method: opts.method,
      redirect: opts.redirect,
      timeout: opts.signal instanceof AbortSignal,
      role: new URL(opts.headers['Neon-Connection-String']).username,
      ...JSON.parse(opts.body),
    });
    return response();
  };
  const affected = (num) =>
    Response.json({
      fields: [{ name: 'filas', dataTypeID: 23 }],
      rows: [[String(num)]],
    });
  const series = (values) =>
    Response.json({
      fields: [
        { name: 'dia', dataTypeID: 25 },
        { name: 'campo', dataTypeID: 25 },
        { name: 'n', dataTypeID: 20 },
      ],
      rows: values,
    });
  const writer = remoteWriter(env);
  response = () => affected(rows.length);
  await writer.add(counters);
  assert.deepEqual(requests.shift(), {
    url: 'https://api.example.org/sql',
    method: 'POST',
    redirect: 'error',
    timeout: true,
    role: 'envia',
    query: 'SELECT cerler.sumar($1, $2::jsonb) AS filas',
    params: ['pruebas', JSON.stringify(rows)],
  });
  response = () => affected(rows.length - 1);
  await assert.rejects(writer.add(counters), /incompleta/);
  response = () => {
    throw Error(dsn('privado'));
  };
  await assert.rejects(writer.add(counters), {
    message: 'No se pudo acceder a los contadores de PostgreSQL',
  });
  assert.equal(requests.length, 2, 'Cada incremento se intenta una sola vez');
  requests.length = 0;
  await assert.rejects(remoteReader(env).read(now), /Falta la conexión/);
  const reader = remoteReader({ ...env, CERLER_PG_LECTURA: dsn('lee') });
  const visit = [dates[0], 'total:todas:visita', '17'];
  response = () => series([visit, [dates[2], 'total:todas:inicio', '3']]);
  const [a, b] = await Promise.all([reader.live(now), reader.live(now)]);
  assert.equal(a, b);
  assert.equal(a, await reader.live(now + 9999));
  assert.equal(a.days.length, 30);
  assert.equal(a.days[0].counts[visit[1]], 17);
  assert.equal(a.days[2].counts['total:todas:inicio'], 3);
  assert.equal(a.remote, 'pruebas');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].query, 'SELECT dia, campo, n FROM cerler.leer($1)');
  assert.equal(requests[0].role, 'lee');
  assert.deepEqual(requests[0].params, ['pruebas']);
  assert(!JSON.stringify(a).includes('example.org'));
  response = () => series([visit, visit]);
  await assert.rejects(reader.live(now + 10000), /Contador no válido/);
  response = () => series([[dates[0], visit[1], '9007199254740992']]);
  await assert.rejects(reader.live(now + 10000), /Contador no válido/);
  response = () => series([]);
  assert.deepEqual((await reader.live(now + 10001)).days[0].counts, {});

  const local = { XDG_CONFIG_HOME: dir };
  await assert.rejects(operator(local), /Falta la conexión/);
  await mkdir(join(dir, 'skicerler'));
  const file = join(dir, 'skicerler/negocio.json');
  await writeFile(file, JSON.stringify({ produccion: dsn('lectura') }), { mode: 0o600 });
  await assert.rejects(operator({ ...local, ...env }), /este entorno/);
  const production = await operator(local);
  assert.equal((await production.read(now)).remote, 'produccion');
  assert.equal(requests.at(-1).role, 'lectura');
  assert.deepEqual(requests.at(-1).params, ['produccion']);
  if (process.getuid) {
    await chmod(file, 0o644);
    await assert.rejects(operator(local), /privado/);
  }
  const explicit = await operator({ ...local, CERLER_PG_LECTURA: dsn('externa') });
  await explicit.read(now);
  assert.equal(requests.at(-1).role, 'externa');
} finally {
  neonConfig.fetchFunction = original;
  await rm(dir, { recursive: true, force: true });
}
console.log(
  'PostgreSQL simulado, aislamiento de entornos, acceso privado y lecturas agrupadas verificados.'
);
