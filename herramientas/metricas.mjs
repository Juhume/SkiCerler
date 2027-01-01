// Sólo para servir.mjs --observar. La ruta original, la consulta, las
// cabeceras y la dirección del cliente nunca entran en los registros.
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { stat } from 'node:fs/promises';
import { resourceName } from '../fuentes/recurso.js';

const thresholds = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, Infinity];
const ms = (n) => Math.round(n * 100) / 100;
function group(name) {
  if (name === 'documento') return 'html';
  if (!name) return 'otros';
  if (name.endsWith('.webp')) return 'imagen';
  if (name.endsWith('.woff2')) return 'fuente';
  if (name.endsWith('.mp3')) return 'audio';
  if (name.endsWith('.js')) return 'tesela';
  if (name.startsWith('pista-')) return 'pista';
  if (name === 'estacion.bin' || name === 'modelos.bin') return 'estacion';
  return 'terreno';
}

export class WebMetrics {
  constructor({ index, indexFile, indexInfo, logs, dashboard, business }) {
    this.indexFile = indexFile;
    this.indexInfo = indexInfo;
    this.build = index.toString('utf8', 0, 2048).match(/data-build="([a-f0-9]{12})"/)?.[1] ?? null;
    this.dashboard = dashboard;
    this.business = business;
    this.logs = logs;
    this.next = this.open = this.bytes = this.errors = this.completed = this.aborted = this.dropped = 0;
    this.history = [];
    this.methods = new Map();
    this.routes = new Map();
    this.loop = monitorEventLoopDelay({ resolution: 20 });
    this.loop.enable();
    this.started = performance.now();
  }
  begin(req, res) {
    const start = performance.now();
    const id = ++this.next;
    this.open++;
    const method = ['GET', 'HEAD'].includes(req.method) ? req.method : 'OTHER';
    const path = req.url.split('?', 1)[0];
    const resource = ['/', '/index.html'].includes(path) ? 'documento' : resourceName(path.slice(1));
    const route = group(resource);
    let elapsed;
    const mark = () => {
      elapsed = ms(performance.now() - start);
      res.setHeader('Server-Timing', 'cerler;dur=' + elapsed + ';desc="' + id + '"');
    };
    res.once('close', () => {
      this.open--;
      const duration = performance.now() - start;
      const status = res.writableFinished ? res.statusCode : 0;
      const bytes = status && method === 'GET' ? Number(res.getHeader('Content-Length') || 0) : 0;
      this.completed++;
      if (!status) this.aborted++;
      if (status >= 400) this.errors++;
      this.bytes += bytes;
      const series = 'route="' + route + '",method="' + method + '",status="' + status + '"';
      this.methods.set(series, (this.methods.get(series) || 0) + 1);
      if (!this.routes.has(route))
        this.routes.set(route, {
          count: 0,
          bytes: 0,
          errors: 0,
          sum: 0,
          max: 0,
          buckets: thresholds.map(() => 0),
        });
      const row = this.routes.get(route);
      row.count++;
      row.bytes += bytes;
      if (status >= 400) row.errors++;
      row.sum += duration;
      row.max = Math.max(row.max, duration);
      for (let i = 0; i < thresholds.length; i++) if (duration / 1000 <= thresholds[i]) row.buckets[i]++;
      const item = {
        id,
        at: new Date().toISOString(),
        method,
        route,
        resource,
        status,
        bytes,
        headerMs: elapsed ?? null,
        durationMs: ms(duration),
      };
      if (this.history.length === 100) this.history.shift();
      this.history.push(item);
      if (this.logs) {
        if (process.stderr.writableNeedDrain) this.dropped++;
        else process.stderr.write(JSON.stringify({ build: this.build, ...item }) + '\n');
      }
    });
    return mark;
  }
  async state() {
    // servir.mjs prepara la portada comprimida al iniciar. Indicar si la
    // copia en disco acaba de cambiar y hay que reiniciar el servidor.
    const current = await stat(this.indexFile).catch(() => null);
    const fresh =
      current?.mtimeMs === this.indexInfo.mtimeMs &&
      current?.ino === this.indexInfo.ino &&
      current?.size === this.indexInfo.size;
    return {
      ready: fresh,
      reason: fresh ? null : current ? 'recompilado' : 'ausente',
      build: this.build,
      uptimeSeconds: ms((performance.now() - this.started) / 1000),
      rss: process.memoryUsage().rss,
      loopP95Ms: this.loop.count ? ms(this.loop.percentile(95) / 1e6) : null,
      open: this.open,
      completed: this.completed,
      bytes: this.bytes,
      errors: this.errors,
      aborted: this.aborted,
      droppedLogs: this.dropped,
      routes: Object.fromEntries(
        [...this.routes].map(([key, r]) => [
          key,
          {
            count: r.count,
            bytes: r.bytes,
            errors: r.errors,
            meanMs: ms(r.sum / r.count),
            maxMs: ms(r.max),
          },
        ])
      ),
      recent: this.history,
    };
  }
  prometheus(state) {
    const lines = [];
    const metric = (name, kind, value) => {
      const key = 'cerler_' + name;
      lines.push('# TYPE ' + key + ' ' + kind);
      if (value != null) lines.push(key + ' ' + value);
    };
    metric('ready', 'gauge', Number(state.ready));
    metric('uptime_seconds', 'gauge', state.uptimeSeconds);
    metric('process_resident_memory_bytes', 'gauge', state.rss);
    metric(
      'event_loop_delay_p95_seconds',
      'gauge',
      state.loopP95Ms == null ? null : state.loopP95Ms / 1000
    );
    metric('http_in_flight', 'gauge', state.open);
    metric('http_aborted_total', 'counter', state.aborted);
    metric('logs_dropped_total', 'counter', state.droppedLogs);
    metric('http_requests_total', 'counter');
    for (const [labels, n] of this.methods) lines.push('cerler_http_requests_total{' + labels + '} ' + n);
    metric('http_response_bytes_total', 'counter');
    for (const [route, row] of this.routes)
      lines.push('cerler_http_response_bytes_total{route="' + route + '"} ' + row.bytes);
    metric('http_request_duration_seconds', 'histogram');
    const key = 'cerler_http_request_duration_seconds';
    for (const [route, row] of this.routes) {
      const label = 'route="' + route + '"';
      for (const [i, t] of thresholds.entries()) {
        const bucket = t === Infinity ? '+Inf' : t;
        lines.push(key + '_bucket{' + label + ',le="' + bucket + '"} ' + row.buckets[i]);
      }
      lines.push(key + '_sum{' + label + '} ' + row.sum / 1000, key + '_count{' + label + '} ' + row.count);
    }
    return lines.join('\n') + '\n';
  }
  async serve(req, res) {
    const path = req.url.split('?', 1)[0];
    if (!path.startsWith('/__cerler/')) return false;
    const reply = (code, body = '', type = 'application/json; charset=utf-8') => {
      res.writeHead(code, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Length': Buffer.byteLength(body),
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    };
    // Incluso con --lan, sólo el operador de esta máquina ve el diagnóstico.
    if (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(req.headers.host)
    )
      return reply(404);
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405);
    if (path === '/__cerler/') return reply(200, this.dashboard, 'text/html; charset=utf-8');
    if (this.business && path.startsWith('/__cerler/negocio/')) {
      try {
        if (path === '/__cerler/negocio/')
          return reply(200, await this.business.page(), 'text/html; charset=utf-8');
        if (path === '/__cerler/negocio/datos')
          return reply(200, JSON.stringify(await this.business.read()));
      } catch {
        return reply(
          503,
          'No se han podido leer los contadores. Comprueba el acceso al almacén y vuelve a intentarlo.',
          'text/plain; charset=utf-8'
        );
      }
      return reply(404);
    }
    const state = await this.state();
    if (path === '/__cerler/salud')
      return reply(
        state.ready ? 200 : 503,
        JSON.stringify({ ready: state.ready, build: state.build, reason: state.reason })
      );
    if (path === '/__cerler/estado') return reply(200, JSON.stringify(state));
    if (path === '/__cerler/metrics')
      return reply(200, this.prometheus(state), 'text/plain; version=0.0.4; charset=utf-8');
    return reply(404);
  }
}
