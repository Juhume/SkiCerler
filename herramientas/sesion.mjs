import { schema, limits } from '../fuentes/registro.js';

const object = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const quantity = (v) => Number.isFinite(v) && v >= 0;
const text = (v) => typeof v === 'string' && v.length <= 256 && !/[\u0000-\u001f]/.test(v);
const scalar = (v) => v == null || typeof v === 'boolean' || Number.isFinite(v) || text(v);
const fields = (data) =>
  object(data) &&
  Object.entries(data).every(
    ([k, v]) =>
      text(k) &&
      (scalar(v) || (k === 'viewport' && Array.isArray(v) && v.length === 2 && v.every(quantity)))
  );
const distribution = (v) =>
  object(v) &&
  quantity(v.n) &&
  ['mean', 'p50', 'p95', 'p99', 'max'].every((k) => v[k] === null || quantity(v[k]));
const frames = (v) =>
  object(v) &&
  quantity(v.draws) &&
  quantity(v.stalls) &&
  (v.fps === null || quantity(v.fps)) &&
  (v.submission == null || distribution(v.submission)) &&
  [v.interval, v.cpu, v.render].every(distribution);
const range = (v) => quantity(v.start) && quantity(v.end) && v.start <= v.end;
const chartFields = [
  'fps',
  'target',
  'p95',
  'submission',
  'cpu',
  'render',
  'control',
  'heap',
  'bytes',
  'tasks',
  'kmh',
  'blocks',
];
const sample = (v) =>
  fields(v) && range(v) && text(v.phase) && chartFields.every((k) => v[k] == null || quantity(v[k]));
const event = (v) =>
  Number.isSafeInteger(v.seq) &&
  v.seq > 0 &&
  quantity(v.ms) &&
  text(v.phase) &&
  text(v.code) &&
  quantity(v.run) &&
  ['info', 'warn', 'error'].includes(v.level) &&
  (v.data == null || fields(v.data)) &&
  (v.code !== 'fase' || (text(v.data?.from) && quantity(v.data.duration)));
const incident = (v) =>
  event(v) &&
  quantity(v.count) &&
  (v.source == null || text(v.source)) &&
  (v.resolved == null || quantity(v.resolved));

// El JSON de ?medir conserva además los campos del banco de rendimiento.
// El visor toma sólo la parte del diagnóstico común a ambas modalidades.
export function session(value) {
  const r = value?.observation ?? value;
  const rows = (name, check, max = limits[name]) =>
    Array.isArray(r[name]) && r[name].length <= max && r[name].every((item) => object(item) && check(item));
  if (
    r?.schema !== schema ||
    !quantity(r.elapsed) ||
    !text(r.build) ||
    !/^[a-f0-9]{12}$/.test(r.build) ||
    !['local', 'web', 'travesia', 'ligero', 'vista'].includes(r.edition) ||
    !text(r.session) ||
    !text(r.version) ||
    !text(r.phase) ||
    !['ok', 'warn', 'error'].includes(r.status) ||
    !fields(r.context) ||
    !fields(r.marks) ||
    !Object.values(r.marks).every(quantity) ||
    !fields(r.network) ||
    !quantity(r.network.requests) ||
    !quantity(r.network.transferred) ||
    !object(r.operations) ||
    !Object.entries(r.operations).every(
      ([key, v]) => text(key) && object(v) && [v.n, v.failed, v.cancelled, v.max, v.total].every(quantity)
    ) ||
    !fields(r.discarded) ||
    !frames(r.frames) ||
    !distribution(r.inputs?.sent) ||
    (r.longTasks != null && !distribution(r.longTasks)) ||
    (r.previous != null && !fields(r.previous)) ||
    !rows('events', event) ||
    !rows('active', incident, limits.incidents) ||
    !rows('incidents', incident) ||
    !rows('phases', (v) => text(v.key) && quantity(v.ms) && frames(v), 64) ||
    !rows('minutes', (v) => range(v) && frames(v), limits.minutes + 1) ||
    !rows('seconds', sample) ||
    !rows('resources', (v) => fields(v) && text(v.name) && quantity(v.start) && quantity(v.duration)) ||
    !rows('pending', (v) => fields(v.data) && text(v.code) && quantity(v.start) && quantity(v.duration))
  ) {
    throw Error('Se necesita el JSON de una sesión de Cerler. Las trazas se abren en un visor de trazas.');
  }
  return r;
}

export function metrics(r) {
  const race = r.phases.find((p) => p.key === 'bajada' && p.interval?.n);
  const frames = race ?? r.frames;
  return {
    ready: r.marks.listo ?? null,
    fps: frames.fps,
    p95: frames.interval.p95,
    input: r.inputs.sent.p95,
    stalls: frames.stalls,
    bytes: r.context.resourceTiming && r.network.sized !== 0 ? r.network.transferred : null,
    phase: race ? 'bajada' : 'movimiento',
    errors: r.active.filter((e) => e.level === 'error').length,
    active: r.active.length,
  };
}
