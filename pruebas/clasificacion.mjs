import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CIRCUITS } from '../fuentes/circuitos.js';
import {
  RULES,
  countries,
  validAlias,
  validCountry,
  validRival,
  validKey,
} from '../fuentes/reglas_clasificacion.js';
import { profile, remember, forget, challengeURL, validBoard } from '../fuentes/clasificacion_red.js';
import { local } from '../herramientas/clasificacion/local.mjs';
import { weekAt } from '../herramientas/clasificacion/semana.mjs';
import { raceReceiver } from '../herramientas/clasificacion/receptor.mjs';
import { prepare } from '../herramientas/negocio/preparar.mjs';
import { MAX_PROOF_BYTES } from '../fuentes/registro_carrera.js';

const key = (n) => n.toString(16).padStart(64, '0');
assert.equal(new Set(countries).size, 249);
for (const name of ['A B', 'Álvaro', 'pico-3', 'Luz_99', '雪山']) assert(validAlias(name), name);
for (const name of [
  ' ',
  '𐐀',
  ' _',
  '-uno',
  'a.',
  'a@b',
  'a <b>',
  'a" x',
  'yo\n',
  'x'.repeat(17),
  '123456',
  null,
  [],
  {},
  'a  b',
  'a\u202eb',
])
  assert(!validAlias(name), name);
for (const code of ['', 'ES', 'GB', 'CN']) assert(validCountry(code));
for (const code of [null, 'ZZ', 'es', '🇪🇸', {}]) assert(!validCountry(code));
assert(!validRival(key(3)));
assert(!validKey('a'.repeat(24)));
assert(!validRival('https://otro.test/'));
assert.equal(
  challengeURL('https://u:clave@ejemplo.org/?privado=1&lang=en#demo', 'cogulla', 'a'.repeat(24)),
  'https://ejemplo.org/?reto=cogulla&rival=' + 'a'.repeat(24)
);
assert.equal(
  challengeURL('https://ejemplo.org/?secreto#demo', 'ampriu', key(3)),
  'https://ejemplo.org/?reto=ampriu'
);

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
try {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    },
  });
  assert.equal(profile(), null);
  assert.equal(values.size, 0);
  const own = remember('Hielo', '');
  assert(validKey(own));
  assert.equal(remember('Hielo2', 'ES'), own);
  assert.equal(profile().alias, 'Hielo2');
  forget(key(1));
  assert.equal(profile().key, own);
  forget(own);
  assert.equal(profile(), null);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('bloqueado');
    },
  });
  assert.equal(profile(), null);
  assert.throws(() => remember('Jo', 'FR'));
} finally {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
}

// El lunes empieza a medianoche de Cerler, no a las 00:00 UTC. Incluir
// una semana de 167 horas y otra de 169.
for (const [before, start] of [
  ['2027-01-03T22:59:59Z', '2027-01-04'],
  ['2027-03-28T21:59:59Z', '2027-03-29'],
  ['2027-10-31T22:59:59Z', '2027-11-01'],
]) {
  const instant = Date.parse(before);
  assert.notEqual(weekAt(instant).start, start);
  assert.equal(weekAt(instant + 1000).start, start);
}
let instant = Date.UTC(2027, 0, 1, 11);
const week = weekAt(instant);
const next = weekAt(instant + 7 * 86400000);
assert.deepEqual(week, { course: 'tempestades', start: '2026-12-28', end: '2027-01-03' });
assert.deepEqual(next, { course: 'cogulla', start: '2027-01-04', end: '2027-01-10' });
const cycle = ['tempestades', 'cogulla', 'ampriu', 'labert', 'marmotas', 'quebrantahuesos'];
assert.deepEqual(new Set(cycle), new Set(CIRCUITS.map((c) => c.slug)));
for (let i = 0; i < cycle.length; i++) {
  // El domingo a las 23:59:59 de Cerler se conserva la pista. Un segundo
  // después se estrena la siguiente, incluido el regreso a Tempestades.
  const monday = Date.UTC(2027, 0, 3 + 7 * i, 23);
  assert.equal(weekAt(monday - 1000).course, cycle[i]);
  assert.equal(weekAt(monday).course, cycle[(i + 1) % cycle.length]);
}

const dir = await mkdtemp(join(tmpdir(), 'cerler-clasificacion-'));
const file = join(dir, 'marcas.sqlite');
const result = {
  time: 20.125,
  frames: [Array(28).fill(1), Array(28).fill(2)],
  splits: [8, 15, 20.125],
  penalty: 2,
};
let db = local(file);
try {
  const save = (n, cs, alias = 'Ski' + n, course = week.course, period = week) =>
    db.save(course, period, key(n), alias, 'ES', cs, result);
  const list = (n, page = 0, weekly = false) => db.list(week.course, week, weekly, key(n), page);
  assert.equal((await list(1)).total, 0);
  for (let n = 1; n <= 14; n++) await save(n, 2000 + Math.max(2, n));
  const page = await list(14);
  assert.equal(page.total, 14);
  assert.equal(page.entries.length, 10);
  assert.deepEqual(
    page.entries.map((r) => r.rank),
    [1, 1, 3, 4, 5, 6, 7, 8, 9, 10]
  );
  assert.equal(page.me.rank, 14);
  assert.equal(page.me.page, 1);
  assert.equal(page.me.alias, 'Ski14');
  assert.equal(page.leader, page.entries[0].id);
  assert.equal((await list(14, 1)).leader, page.leader);
  assert.equal(page.entries[9].cs, 2010);
  assert.equal((await list(14, 1)).entries.length, 4);
  assert.equal((await list(0, 2)).entries.length, 0);
  assert.equal((await list(0, 2)).total, 14);
  assert.equal((await list(0)).me, null);
  for (let n = 1; n <= 11; n++) await save(n, 8500, 'Ski' + n, 'marmotas');
  const tied = await db.list('marmotas', week, false, null, 1);
  assert.equal(tied.entries[0].rank, 1);
  const lastTied = Number(tied.entries[0].alias.slice(3));
  assert.equal((await db.list('marmotas', week, false, key(lastTied), 0)).me.page, 1);
  // El décimo tiempo empata con otros de la segunda página. Contrastar
  // cada fila y cada salto a la marca propia con una ordenación en memoria.
  const field = [];
  for (let n = 1; n <= 33; n++) {
    const owner = (n * 7) % 33;
    await save(owner, 4000 + Math.floor(n / 5), 'Corredor ' + n, 'labert');
    const { me } = await db.list('labert', week, false, key(owner), 0);
    field.push({ id: me.id, cs: me.cs, owner });
  }
  field.sort((a, b) => a.cs - b.cs || (a.id < b.id ? -1 : 1));
  for (const [index, runner] of field.entries()) {
    const ownPage = Math.floor(index / 10);
    const view = await db.list('labert', week, false, key(runner.owner), ownPage);
    assert.equal(view.me.rank, 1 + field.filter((f) => f.cs < runner.cs).length);
    assert.equal(view.me.page, ownPage);
    assert.equal(view.entries[index % 10].id, runner.id);
    assert.equal(view.leader, field[0].id);
    assert.equal(view.total, field.length);
    assert.deepEqual(
      view.entries.map((r) => r.id),
      field.slice(ownPage * 10, ownPage * 10 + 10).map((r) => r.id)
    );
  }
  assert(!JSON.stringify(page).includes('fantasma'));
  assert(!JSON.stringify(page).includes(key(14)));
  const before = page.me.id;
  assert.deepEqual(await save(14, 2014, 'Tarde'), { global: false, weekly: false });
  assert.deepEqual(await save(14, 2400), { global: false, weekly: false });
  assert.equal((await list(14)).me.alias, 'Ski14');
  await save(14, 1990, 'Veloz');
  db.close();
  db = local(file);
  const after = await list(14);
  assert.equal(after.me.rank, 1);
  assert.equal(after.me.page, 0);
  assert.equal(after.me.id, before);
  assert.equal(after.me.alias, 'Veloz');
  assert.equal((await list(14, 0, true)).me.cs, 1990);
  const weeklyId = (await list(14, 0, true)).me.id;
  assert.deepEqual((await db.ghost(week.course, week, before)).frames, result.frames);
  assert.equal((await db.ghost(week.course, week, before)).weekly, false);
  assert.equal((await db.ghost(week.course, week, weeklyId)).weekly, true);
  assert.equal(await db.ghost('labert', week, before), null);
  assert.equal(await db.ghost(week.course, next, weeklyId), null);
  assert.deepEqual(await save(14, 6900, 'Veloz', 'cogulla'), { global: true, weekly: false });
  assert.deepEqual(await save(14, 7200, 'Veloz', 'cogulla', next), { global: false, weekly: true });
  assert.equal((await db.list('cogulla', next, true, key(14), 0)).me.cs, 7200);
  assert.equal((await db.list('cogulla', next, false, key(14), 0)).me.cs, 6900);
  assert.equal((await list(14, 0, true)).total, 0);
  await db.remove(key(14));
  assert.equal((await list(14)).total, 13);
  assert.equal((await db.list('cogulla', next, false, key(14), 0)).me, null);
  assert.equal(await db.ghost(week.course, week, before), null);
} finally {
  db.close();
  await rm(dir, { recursive: true, force: true });
}

// Aislar el protocolo HTTP de la simulación larga, que tiene una prueba
// propia y se vuelve a ejecutar de extremo a extremo desde el navegador.
const attempts = [];
const store = local(':memory:');
const verify = (slug, proof) => {
  attempts.push([slug, proof]);
  return proof === 'carrera' ? result : null;
};
const handler = raceReceiver(store, { verify, now: () => instant });
const limited = raceReceiver(store, { verify, limit: 1 });
const down = raceReceiver(null);
const internal = raceReceiver({
  list() {
    throw Error('dato privado');
  },
});
const server = createServer((req, res) =>
  (req.url === '/limite'
    ? limited
    : req.url === '/ausente'
      ? down
      : req.url === '/fallo'
        ? internal
        : handler)(req, res)
);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = async (expected, data, headers = {}, path = '') => {
    const body = typeof data === 'string' ? data : JSON.stringify(data);
    const response = await fetch(url + '/' + path, {
      method: 'POST',
      body,
      headers: { origin: url, 'content-type': 'application/json', ...headers },
    });
    assert.equal(response.status, expected);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const json = await response.text();
    assert(!json.includes('dato privado') && !json.includes(key(1)) && !json.includes('carrera'));
    return JSON.parse(json);
  };
  const read = { action: 'list', rules: RULES, course: week.course, weekly: false, page: 0 };
  const publish = {
    action: 'publish',
    rules: RULES,
    course: week.course,
    weekly: false,
    key: key(1),
    alias: 'Nieve',
    country: 'ES',
    cs: 2013,
    proof: 'carrera',
  };
  const ghost = { action: 'ghost', rules: RULES, course: week.course };
  assert.equal((await fetch(url)).status, 405);
  await post(403, read, { origin: 'https://otra.invalid' });
  await post(415, read, { 'content-type': 'text/plain' });
  await post(400, '{');
  await post(400, null);
  await post(413, 'a'.repeat(MAX_PROOF_BYTES + 1025));
  await post(409, { ...read, rules: 'otro' });
  await post(503, read, {}, 'ausente');
  assert.deepEqual(await post(503, read, {}, 'fallo'), {});
  for (const changes of [
    { course: 'otro' },
    { page: -1 },
    { page: 0.3 },
    { key: 'id' },
    { weekly: 0 },
    { action: '__proto__' },
    { action: 'constructor' },
    { id: 'campo' },
  ])
    await post(400, { ...read, ...changes });
  for (const changes of [
    { alias: '<b>' },
    { alias: 'yo@' },
    { key: '' },
    { country: 'ZZ' },
    { proof: null },
    { cs: -3 },
    { cs: 0.5 },
    { frames: [1, 2] },
    { mode: 'guia' },
    { penalty: 0 },
  ])
    await post(400, { ...publish, ...changes });
  assert.equal(attempts.length, 0);
  await post(422, { ...publish, proof: 'incompleta' });
  await post(422, { ...publish, cs: 2012 });
  assert.equal((await post(200, read)).total, 0);
  const posted = await post(200, publish);
  assert(validBoard(posted, publish, CIRCUITS));
  assert.deepEqual(posted.saved, { global: true, weekly: true });
  assert.equal(posted.me.penalty, result.penalty);
  assert.equal(posted.me.cs, 2013);
  assert.equal((await post(200, read)).me, null);
  assert.equal((await post(200, { ...read, key: key(1) })).me.alias, 'Nieve');
  const weekly = await post(200, { ...read, course: 'cogulla', weekly: true });
  assert.equal(weekly.course, 'tempestades');
  assert.equal(weekly.total, 1);
  // Una pestaña con el reto anterior aún puede enviar la bajada a Mundial.
  const former = { ...publish, course: 'ampriu', key: key(2) };
  await post(409, { ...former, weekly: true });
  assert.deepEqual((await post(200, former)).saved, { global: true, weekly: false });
  assert.equal((await post(200, { ...read, weekly: true })).total, 1);
  assert(!validBoard({ ...posted, me: { ...posted.me, alias: '<b>' } }, publish, CIRCUITS));
  assert(!validBoard({ ...posted, entries: [{}] }, publish, CIRCUITS));
  assert(!validBoard({ ...posted, leader: key(42) }, publish, CIRCUITS));
  await post(400, { ...ghost, id: key(1) });
  const challenge = { ...ghost, id: posted.me.id };
  assert.deepEqual((await post(200, challenge)).splits, result.splits);
  await post(404, { ...challenge, course: 'marmotas' });
  await post(200, publish, {}, 'limite');
  await post(429, publish, {}, 'limite');
  instant += 7 * 86400000;
  assert.equal((await post(200, { ...read, weekly: true })).total, 0);
  await post(409, { ...publish, weekly: true });
  const remove = { action: 'remove', rules: RULES, key: key(2) };
  await post(200, remove);
  assert.equal((await post(200, read)).total, 1);
  await post(200, { ...remove, key: key(1) });
  assert.equal((await post(200, read)).total, 0);
  await post(404, challenge);
} finally {
  server.close();
  store.close();
}

// La edición estática no expone la API. Ni siquiera en la web con tabla
// se abre SQLite al visitar la portada. Las primeras consultas pueden coincidir.
async function checkLocalServer(root, enabled) {
  const file = join(root, 'marcas.sqlite');
  const dist = join(root, 'dist');
  const script = fileURLToPath(new URL('../herramientas/servir.mjs', import.meta.url));
  await writeFile(
    join(dist, 'index.html'),
    enabled ? '<script id="clasificacion"></script>' : '<html></html>'
  );
  const child = spawn(process.execPath, [
    script,
    '--dir',
    dist,
    '--port',
    '0',
    '--archivo-clasificacion',
    file,
  ]);
  try {
    const [line] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => assert.fail('Ha fallado el arranque del servidor local')),
    ]);
    const url = new URL(line.toString().trim());
    const home = await fetch(url);
    assert.equal(home.status, 200);
    await home.text();
    await assert.rejects(stat(file), { code: 'ENOENT' });
    const list = async () => {
      const response = await fetch(new URL('/api/clasificacion', url), {
        method: 'POST',
        headers: { Origin: url.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: RULES, action: 'list', course: 'ampriu', weekly: false, page: 0 }),
      });
      assert.equal(response.status, enabled ? 200 : 405);
      if (enabled) assert.equal((await response.json()).total, 0);
    };
    await Promise.all([list(), list()]);
    if (enabled) assert((await stat(file)).isFile());
    else await assert.rejects(stat(file), { code: 'ENOENT' });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
  }
}

const root = await mkdtemp(join(tmpdir(), 'cerler-clasificacion-'));
try {
  await mkdir(join(root, 'dist'));
  await checkLocalServer(root, false);
  await checkLocalServer(root, true);
  const target = await prepare(new Map([['index.html', null]]), 'prueba', root, null, {
    ranking: true,
    business: false,
  });
  assert.deepEqual(await readdir(join(target, 'api')), ['clasificacion.mjs']);
  const config = JSON.parse(await readFile(join(target, 'vercel.json')));
  assert.deepEqual(config.functions, { 'api/clasificacion.mjs': { maxDuration: 40 } });
  assert(
    config.headers.some(
      (rule) =>
        rule.source === '/api/clasificacion' &&
        rule.headers.some((h) => h.key === 'Cache-Control' && h.value === 'private, no-store')
    )
  );
  assert(!config.headers.some((rule) => rule.source === '/api/negocio'));
  const filename = join(target, 'api/clasificacion.mjs');
  const code = await readFile(filename, 'utf8');
  assert(code.includes('CERLER_PG_CLASIFICACION'));
  assert(!/CERLER_PG_LECTURA|CERLER_PG_ESCRITURA|node:sqlite|\.cache\//.test(code));
  const { default: api } = await import(filename);
  let status;
  await api(
    { method: 'GET', headers: {} },
    {
      writeHead(code) {
        status = code;
      },
      end() {},
    }
  );
  assert.equal(status, 405);
} finally {
  await rm(root, { force: true, recursive: true });
}
console.log('Clasificación · identidad, puestos, empates, semana, privacidad, API y función de Vercel.');
