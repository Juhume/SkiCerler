import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

const dir = await mkdtemp(join(tmpdir(), 'cerler-web-'));
const root = join(dir, 'dist');
const program = fileURLToPath(new URL('../herramientas/servir.mjs', import.meta.url));
const doc = '<!doctype html><title>Cerler en el teléfono</title>';
let server;
try {
  await mkdir(join(root, 'recursos'), { recursive: true });
  await writeFile(join(root, 'index.html'), doc);
  await writeFile(join(root, 'recursos', 'nieve.bin'), 'abc');
  await writeFile(join(root, 'recursos', 'altura.mp3'), '0123456789');
  await writeFile(join(root, 'privado.bin'), 'local');
  await writeFile(join(dir, 'fuera.bin'), 'local');
  if (process.platform !== 'win32')
    await symlink(join(dir, 'fuera.bin'), join(root, 'recursos', 'fuera.bin'));
  server = spawn(process.execPath, [program, '--dir', root, '--port', '0'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const ready = Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('El servidor no pudo arrancar');
    }),
  ]);
  const [line] = await ready;
  const url = line.toString().trim();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const read = (name = '', headers = {}, method = 'GET') =>
    new Promise((resolve, reject) => {
      const call = request(url + name, { method, headers }, (response) => {
        const data = [];
        response.on('data', (x) => data.push(x));
        response.on('end', () =>
          resolve({ code: response.statusCode, h: response.headers, body: Buffer.concat(data) })
        );
        response.on('error', reject);
      });
      call.on('error', reject);
      call.end();
    });
  const first = await read('', { 'accept-encoding': 'gzip, br' });
  assert.equal(first.code, 200);
  assert.equal(first.h['content-encoding'], 'br');
  assert.equal(first.h['cache-control'], 'no-cache');
  assert.equal(brotliDecompressSync(first.body).toString(), doc);
  const etag = first.h.etag;
  assert.ok(etag);
  const warm = await read('index.html', { 'if-none-match': '"anterior", ' + etag });
  assert.equal(warm.code, 304);
  assert.equal(warm.body.length, 0);
  assert.equal(warm.h.etag, etag);
  const update = await read('?medir=1', { 'if-none-match': '"anterior"', 'accept-encoding': 'gzip' });
  assert.equal(update.code, 200);
  assert.equal(gunzipSync(update.body).toString(), doc);
  assert.equal((await read()).body.toString(), doc);
  const cached = await read('recursos/nieve.bin?v=0123456789abcdef', {}, 'HEAD');
  assert.equal(cached.h['content-type'], 'application/octet-stream');
  assert.ok(cached.h['cache-control'].includes('immutable'));
  assert.equal(cached.h['content-length'], '3');
  assert.equal(cached.body.length, 0);
  const part = await read('recursos/altura.mp3', { range: 'bytes=3-5' });
  assert.equal(part.code, 206);
  assert.equal(part.h['content-range'], 'bytes 3-5/10');
  assert.equal(part.body.toString(), '345');
  assert.equal((await read('recursos/altura.mp3', { range: 'bytes=11-' })).code, 416);
  for (const name of ['privado.bin', 'recursos/fuera.bin', 'datos/circuitos.json', 'recursos/falta.bin'])
    assert.equal((await read(name)).code, 404);
  assert.equal((await read('', {}, 'POST')).code, 405);
  console.log(
    'Servidor de prueba · HTML, caché 304, Brotli, gzip, recursos inmutables, audio parcial y archivos privados.'
  );
} finally {
  if (server && server.exitCode === null) {
    const ended = once(server, 'exit');
    server.kill();
    await ended;
  }
  await rm(dir, { recursive: true, force: true });
}
