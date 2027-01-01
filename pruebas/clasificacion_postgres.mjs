// Ensayo opcional con PostgreSQL real. El contenedor no abre puertos y no
// tiene red. El controlador de la función dirige sus sentencias a psql.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { neonConfig } from '@neondatabase/serverless';
import { remote } from '../herramientas/clasificacion/postgres.mjs';
import { weekAt } from '../herramientas/clasificacion/semana.mjs';
import { prepare } from '../herramientas/negocio/preparar.mjs';
import { startRace } from '../herramientas/clasificacion/verificar.mjs';
import { hundredths } from '../fuentes/esqui.js';
import { recordRace } from '../fuentes/registro_carrera.js';
import { RULES } from '../fuentes/reglas_clasificacion.js';

// Recorrer la ruta de publicación completa con la función empaquetada,
// sus datos de nieve y la misma forma de petición que le entrega Vercel.
async function checkPackage() {
  const root = mkdtempSync(join(tmpdir(), 'cerler-funcion-'));
  const previous = { fetch: globalThis.fetch, env: process.env };
  try {
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist/index.html'), '<html></html>');
    const target = await prepare(new Map([['index.html', null]]), 'prueba', root, null, {
      ranking: true,
      business: true,
    });
    // El controlador se empaqueta también, así que este proceso intercepta
    // el transporte HTTP, sin leer ni usar conexiones del entorno real.
    globalThis.fetch = neonConfig.fetchFunction;
    process.env = {
      ...previous.env,
      VERCEL_ENV: 'preview',
      CERLER_PG_CLASIFICACION: 'postgresql://cerler_clasificacion_pruebas:ejemplo@db.example.org/postgres',
    };
    const { default: api } = await import(join(target, 'api/clasificacion.mjs'));
    const key = '8'.repeat(64);
    async function post(data, expected = 200) {
      const body = { ...data, rules: RULES };
      const headers = {
        host: 'cerler.test',
        origin: 'https://cerler.test',
        'content-type': 'application/json',
      };
      let code, response;
      await api(
        { method: 'POST', headers, body },
        {
          writeHead(status) {
            code = status;
          },
          end(text) {
            response = JSON.parse(text);
          },
        }
      );
      assert.equal(code, expected);
      return response;
    }

    // Sin pulsar ninguna tecla también se llega a la meta de Ampriu,
    // con puertas perdidas y rescates que el servidor tiene que cobrar.
    const course = 'ampriu';
    const run = startRace(course);
    const recording = recordRace(run);
    while (!run.completed && run.clock < 90) run.step();
    assert(run.completed && run.recovered && run.penalty > 0);
    const proof = recording.finish();
    const cs = hundredths(run.time);
    const data = {
      action: 'publish',
      course,
      weekly: false,
      key,
      alias: 'Pinar',
      country: '',
      proof,
      cs,
    };
    await post({ ...data, cs: cs - 1 }, 422);
    const { me } = await post(data);
    assert.equal(me.cs, cs);
    assert.equal(me.penalty, run.penalty);
    const query = { action: 'ghost', id: me.id, course };
    const ghost = await post(query);
    assert.deepEqual(ghost.splits, run.splitTimes);
    assert.deepEqual(ghost.frames, JSON.parse(JSON.stringify(run.history)));
    assert(!JSON.stringify(ghost).includes(key));
    await post({ action: 'remove', key });
    await post(query, 404);
  } finally {
    process.env = previous.env;
    globalThis.fetch = previous.fetch;
    rmSync(root, { force: true, recursive: true });
  }
}

const docker = (args, input) =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
const container = docker([
  'run',
  '-d',
  '--rm',
  '--network',
  'none',
  '--tmpfs',
  '/var/lib/postgresql/data:rw,size=192m',
  '-e',
  'POSTGRES_HOST_AUTH_METHOD=trust',
  'postgres:16-alpine',
]);
const db = (sql, user = 'postgres') =>
  docker(['exec', '-i', container, 'psql', '-XAtq', '-v', 'ON_ERROR_STOP=1', '-U', user, 'postgres'], sql);
const adapter = (role, env = role) =>
  remote({
    VERCEL_ENV: env === 'produccion' ? 'production' : 'preview',
    CERLER_PG_CLASIFICACION:
      'postgresql://cerler_clasificacion_' + role + ':ejemplo@db.example.org/postgres',
  });
const literal = (v) => (v == null ? 'NULL' : "'" + String(v).replaceAll("'", "''") + "'");
const previous = neonConfig.fetchFunction;
try {
  // Durante la inicialización oficial, el primer proceso sólo abre un socket.
  for (let i = 0; i < 120; i++) {
    try {
      docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      break;
    } catch {
      await delay(250);
    }
  }
  db(readFileSync(new URL('../herramientas/clasificacion/postgres.sql', import.meta.url), 'utf8'));
  let lastError;
  neonConfig.fetchFunction = async (url, opts) => {
    assert.equal(url, 'https://api.example.org/sql');
    assert.equal(opts.redirect, 'error');
    assert(opts.signal instanceof AbortSignal);
    const role = new URL(opts.headers['Neon-Connection-String']).username;
    const body = JSON.parse(opts.body);
    const sql = (body.queries ?? [body]).map(({ query, params }, i) => {
      const ending = query.startsWith('DELETE') ? ' RETURNING id' : '';
      return `PREPARE q${i} AS WITH respuesta AS (${query}${ending})
        SELECT coalesce(jsonb_agg(respuesta), '[]') FROM respuesta;
        EXECUTE q${i}(${params.map(literal).join(',')});`;
    });
    let text;
    try {
      text = db('BEGIN;\n' + sql.join('\n') + '\nCOMMIT;', role);
    } catch (error) {
      lastError = error.stderr;
      throw error;
    }
    const results = text.split('\n').map((line) => {
      const data = JSON.parse(line);
      const fields = Object.keys(data[0] ?? {}).map((name) => ({
        name,
        dataTypeID: ['anteriores', 'empate', 'total'].includes(name)
          ? 20
          : typeof data[0][name] === 'number'
            ? 23
            : 25,
      }));
      return { fields, rows: data.map((row) => Object.values(row).map(String)) };
    });
    return Response.json(body.queries ? { results } : results[0]);
  };
  const prod = adapter('produccion');
  const preview = adapter('pruebas');
  const crossed = adapter('pruebas', 'produccion');
  const key = 'b'.repeat(64);
  const week = weekAt(Date.UTC(2027, 0, 1));
  const result = { frames: [[1.222, 42, 4.12]], splits: [6, 12, 20], penalty: 0 };
  const send = (store, cs, owner = key) => store.save(week.course, week, owner, 'Esquí', 'ES', cs, result);
  const list = (store) => store.list(week.course, week, false, key, 0);
  assert.deepEqual(await send(prod, 2000), { global: true, weekly: true });
  const first = (await list(prod)).me;
  assert.equal(first.rank, 1);
  assert.equal(first.cs, 2000);
  assert.equal((await list(preview)).total, 0);
  assert.equal((await list(crossed)).total, 0);
  await assert.rejects(send(crossed, 1900));
  assert.match(lastError, /row-level security/);
  assert.equal((await list(prod)).me.cs, 2000);
  assert.deepEqual(await send(prod, 2010), { global: false, weekly: false });
  await send(prod, 1950);
  await send(prod, 1900, 'c'.repeat(64));
  const next = await list(prod);
  assert.equal(next.me.id, first.id);
  assert.equal(next.total, 2);
  assert.equal(next.me.rank, 2);
  assert.equal(next.me.cs, 1950);
  assert.deepEqual((await prod.ghost(week.course, week, first.id)).frames, result.frames);
  assert.equal(await preview.ghost(week.course, week, first.id), null);
  await send(preview, 2200);
  await prod.remove(key);
  assert.equal((await list(prod)).me, null);
  assert.equal((await list(preview)).me.cs, 2200);
  assert.equal((await list(prod)).total, 1);
  assert.equal(db("SELECT count(*) FROM clasificacion.marcas WHERE entorno='produccion'"), '2');
  // Usar el mismo fantasma de prueba para sembrar una tabla en la que
  // las filas 10 a 14 comparten puesto a ambos lados de la paginación.
  db(
    `INSERT INTO clasificacion.marcas
        SELECT entorno, reglas, pista, periodo, lpad(n::text,64,'0'), lpad(n::text,24,'0'),
               'Pico ' || n, pais, 2000 + n / 5, penalizacion, fantasma
          FROM clasificacion.marcas CROSS JOIN generate_series(1,21) AS n
         WHERE entorno='pruebas' AND periodo='*'`,
    'cerler_clasificacion_pruebas'
  );
  const later = await preview.list(week.course, week, false, '12'.padStart(64, '0'), 1);
  assert.equal(later.me.page, 1);
  assert.equal(later.me.rank, 10);
  assert.equal(later.entries[1].id, later.me.id);
  assert.equal(later.entries[4].rank, 15);
  assert.equal(later.leader, '1'.padStart(24, '0'));
  assert.equal(later.total, 22);
  assert.equal((await list(prod)).total, 1);
  assert.equal((await preview.list(week.course, week, true, key, 0)).total, 1);
  // La función usa la fecha de hoy y puede limpiar el reto de la semana
  // fija del ensayo. La tabla mundial debe seguir intacta.
  await checkPackage();
  assert.equal((await list(preview)).total, 22);
  console.log(
    'PostgreSQL · permisos, transacciones, dos entornos, función empaquetada, verificación, fantasma y retirada.'
  );
} finally {
  neonConfig.fetchFunction = previous;
  docker(['rm', '-f', container]);
}
