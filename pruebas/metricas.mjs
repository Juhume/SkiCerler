import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const dir = await mkdtemp(join(tmpdir(), 'cerler-metricas-'));
const program = fileURLToPath(new URL('../herramientas/servir.mjs', import.meta.url));
const build = '019283abcdef';
const index = '<script data-build="' + build + '"></script>';
let server;
try {
  await mkdir(join(dir, 'recursos'));
  await writeFile(join(dir, 'index.html'), index);
  await writeFile(join(dir, 'recursos/estacion.bin'), 'hola');
  await writeFile(join(dir, 'recursos/modelos.bin'), Buffer.alloc(8 * 1024 * 1024));
  server = spawn(process.execPath, [program, '--dir', dir, '--port', '0', '--observar', '--registros'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  createInterface({ input: server.stderr }).on('line', (s) => logs.push(s));
  const [url] = await Promise.race([
    once(createInterface({ input: server.stdout }), 'line'),
    once(server, 'exit').then(() => {
      throw Error(logs.join('\n'));
    }),
  ]);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const api = url + '__cerler/';
  const state = () => fetch(api + 'estado').then((r) => r.json());
  const get = (path, headers = {}, method = 'GET') =>
    new Promise((resolve, reject) => {
      const req = request(url + path, { method, headers }, (res) => {
        res.resume();
        res.once('end', () => resolve(res));
      });
      req.on('error', reject);
      req.end();
    });
  const panel = await fetch(api);
  assert.match(await panel.text(), /Observatorio/);
  assert.equal(panel.headers.get('cache-control'), 'no-store');
  assert.equal((await get('__cerler/estado', { Host: 'equipo.local' })).statusCode, 404);
  assert.equal((await get('__cerler/estado', {}, 'POST')).statusCode, 405);
  assert.equal((await get('__cerler/inexistente')).statusCode, 404);
  assert.equal((await state()).completed, 0);
  assert.equal((await state()).build, build);
  const main = await get('?token=oculto', { 'User-Agent': 'privado', Cookie: 'otro=privado' });
  assert.match(main.headers['server-timing'], /^cerler;dur=[0-9.]+;desc="1"$/);
  assert.equal((await get('', { 'If-None-Match': main.headers.etag })).statusCode, 304);
  assert.equal((await get('recursos/estacion.bin?v=privado')).statusCode, 200);
  assert.equal((await get('recursos/estacion.bin', {}, 'HEAD')).statusCode, 200);
  assert.equal((await get('recursos/privado.bin')).statusCode, 404);
  assert.equal((await get('', {}, 'POST')).statusCode, 405);
  const first = await state();
  assert.equal(first.open, 0);
  assert.equal(first.completed, 6);
  assert.equal(first.errors, 2);
  assert.equal(first.bytes, Buffer.byteLength(index) + 4);
  assert.equal(first.routes.estacion.bytes, 4);
  assert.equal(first.recent[0].id, 1);
  assert.equal(first.recent[1].status, 304);
  assert.doesNotMatch(JSON.stringify(first), /privado|token|oculto|127\.0\.0/);
  assert.equal(logs.length, 6);
  assert.doesNotMatch(logs.join('\n'), /privado|token|oculto|127\.0\.0/);
  assert.equal(JSON.parse(logs[2]).resource, 'estacion.bin');
  const metrics = await (await fetch(api + 'metrics')).text();
  assert.match(metrics, /cerler_ready 1\n/);
  assert.match(metrics, /cerler_http_requests_total\{route="html",method="GET",status="304"\} 1\n/);
  assert.match(metrics, /cerler_http_request_duration_seconds_bucket\{route="estacion",le="\+Inf"\} 2\n/);
  assert.match(metrics, /cerler_http_response_bytes_total\{route="estacion"\} 4\n/);
  assert.equal((await state()).completed, 6);
  await new Promise((resolve, reject) => {
    const req = request(url + 'recursos/modelos.bin', (res) => {
      res.once('data', () => {
        res.destroy();
        resolve();
      });
    });
    req.on('error', reject);
    req.end();
  });
  for (let i = 0; i < 10; i++)
    await Promise.all(Array.from({ length: 11 }, () => get('recursos/estacion.bin')));
  const last = await state();
  assert.equal(last.aborted, 1);
  assert.equal(last.open, 0);
  assert.equal(last.recent.length, 100);
  assert.equal(last.completed, 117);
  assert.equal(last.bytes, first.bytes + 110 * 4);
  assert.equal((await fetch(api + 'salud')).status, 200);
  await writeFile(join(dir, 'index.html'), index + 'otra compilación');
  const stale = await fetch(api + 'salud');
  assert.equal(stale.status, 503);
  assert.equal((await stale.json()).reason, 'recompilado');
  assert.match(await (await fetch(api + 'metrics')).text(), /cerler_ready 0\n/);
  await rm(join(dir, 'index.html'));
  assert.equal((await state()).reason, 'ausente');
  console.log(
    'Servidor observado · identificación, privacidad, métricas, corte, límites y portada obsoleta.'
  );
} finally {
  if (server && server.exitCode === null) {
    const ended = once(server, 'exit');
    server.kill();
    await ended;
  }
  await rm(dir, { recursive: true, force: true });
}
