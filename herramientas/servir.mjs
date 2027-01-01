// Servidor de prueba de dist/. Por defecto sólo escucha en este equipo.
// Ejemplo desde la misma wifi: node herramientas/servir.mjs --lan
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { WebMetrics } from './metricas.mjs';

const { values } = parseArgs({
  options: {
    lan: { type: 'boolean' },
    host: { type: 'string' },
    port: { type: 'string', default: '4173' },
    dir: { type: 'string', default: 'dist' },
    observar: { type: 'boolean' },
    registros: { type: 'boolean' },
    'archivo-negocio': { type: 'string' },
    'archivo-clasificacion': { type: 'string' },
    'negocio-remoto': { type: 'boolean' },
  },
});
const root = await realpath(values.dir);
const host = values.host || (values.lan ? '0.0.0.0' : '127.0.0.1');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm',
};
// Comprimir antes de empezar a medir. Evita cobrarle al primer visitante el
// coste de Brotli y permite comparar caché fría y caliente en el mismo origen.
const indexFile = resolve(root, 'index.html');
const indexInfo = await stat(indexFile);
const index = await readFile(indexFile);
// Una visita al juego sin consultar la tabla no abre la base de marcas
// ni necesita cargar la física del servidor. Compartir la primera apertura.
const scores = index.includes('<script id="clasificacion">');
let ranking;
async function openRanking() {
  const { raceReceiver } = await import('./clasificacion/receptor.mjs');
  let store;
  try {
    const { local } = await import('./clasificacion/local.mjs');
    store = local(values['archivo-clasificacion']);
  } catch {
    console.warn('Clasificación sin almacenamiento. Las marcas personales siguen disponibles.');
  }
  return raceReceiver(store);
}
let readBusiness, collect;
if (index.includes('id="difusion" data-negocio="1"')) {
  const { receiver } = await import('./negocio/receptor.mjs');
  let store;
  try {
    const { local } = await import('./negocio/local.mjs');
    store = local(values['archivo-negocio']);
    readBusiness = () => store.read();
  } catch {
    console.warn(
      'Estadísticas sin almacenamiento. El juego sigue disponible y el receptor responderá 503.'
    );
  }
  collect = receiver(store);
}
// Las bajadas locales siempre se escriben en SQLite, incluso si el operador
// está consultando los contadores de producción en el mismo ordenador.
if (values['negocio-remoto']) {
  const { operator } = await import('./negocio/operador.mjs');
  readBusiness = (await operator()).live;
}
const business = readBusiness && {
  read: readBusiness,
  async page() {
    const { dashboard } = await import('./negocio/informe.mjs');
    return dashboard(await readBusiness(), true);
  },
};
let metrics;
if (values.observar || values.registros || values['negocio-remoto']) {
  const { viewer } = await import('./visor.mjs');
  metrics = new WebMetrics({
    index,
    indexFile,
    indexInfo,
    logs: values.registros,
    business,
    dashboard: await viewer([], !!business),
  });
}
// Etiqueta débil común a las tres codificaciones del mismo HTML. Validar
// en cada visita permite actualizar de inmediato sin volver a enviar el juego.
const version = 'W/"' + createHash('sha256').update(index).digest('hex') + '"';
const variants = {
  br: brotliCompressSync(index, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }),
  gzip: gzipSync(index, { level: 6 }),
  identity: index,
};
const server = createServer(async (req, res) => {
  if (scores && req.url === '/api/clasificacion') {
    const handler = await (ranking ??= openRanking());
    return handler(req, res);
  }
  if (collect && req.url === '/api/negocio') return collect(req, res);
  if (metrics && (await metrics.serve(req, res))) return;
  const mark = metrics?.begin(req, res);
  const fail = (status) => {
    mark?.();
    res.writeHead(status).end();
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  try {
    const url = new URL(req.url, 'http://localhost');
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^(?:index\.html|(?:recursos|terreno)\/[\w.-]+)$/.test(name)) return fail(404);
    const type = types[extname(name)];
    const file = await realpath(resolve(root, name));
    if (!type || !file.startsWith(root + sep)) return fail(404);
    const info = await stat(file);
    if (!info.isFile()) return fail(404);
    const page = name === 'index.html';
    const headers = {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': page
        ? 'no-cache'
        : url.searchParams.has('v')
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
    };
    let data;
    if (page) {
      const accepted = req.headers['accept-encoding'] || '';
      const coding = ['br', 'gzip'].find((s) => accepted.split(',').some((item) => item.trim() === s));
      headers.Vary = 'Accept-Encoding';
      headers.ETag = version;
      const tags = (req.headers['if-none-match'] || '').split(',');
      if (tags.some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === version.slice(2))) {
        mark?.();
        return res.writeHead(304, headers).end();
      }
      if (coding) headers['Content-Encoding'] = coding;
      data = variants[coding || 'identity'];
    }
    let status = 200,
      start = 0,
      end = (data?.length ?? info.size) - 1;
    if (!page && name.endsWith('.mp3')) {
      headers['Accept-Ranges'] = 'bytes';
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        start = +range[1];
        if (range[2]) end = Math.min(end, +range[2]);
        if (start > end) return fail(416);
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      }
    }
    headers['Content-Length'] = end - start + 1;
    mark?.();
    res.writeHead(status, headers);
    if (req.method === 'HEAD') return res.end();
    if (data) return res.end(data);
    const stream = createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch {
    fail(404);
  }
});
server.listen(Number(values.port), host, () => {
  const addresses =
    host === '0.0.0.0'
      ? Object.values(networkInterfaces())
          .flat()
          .filter((ip) => ip.family === 'IPv4')
          .map((ip) => ip.address)
      : [host];
  for (const address of addresses) console.log(`http://${address}:${server.address().port}/`);
  if (metrics && ['0.0.0.0', '127.0.0.1', 'localhost'].includes(host)) {
    console.log(`Observatorio local · http://127.0.0.1:${server.address().port}/__cerler/`);
    if (business) {
      const source = values['negocio-remoto'] ? 'lectura remota' : 'datos locales';
      console.log(
        `Audiencia y difusión · ${source} · http://127.0.0.1:${server.address().port}/__cerler/negocio/`
      );
    }
  }
});
