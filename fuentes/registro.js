// Registro de una sola navegación. No conoce el DOM, la red ni los guardados.
// Sólo entran códigos de la aplicación y magnitudes escalares. El reloj se
// inyecta para poder reproducir pausas y sesiones de horas en las pruebas.
export const schema = 'cerler.observacion/1';
export const limits = {
  events: 384,
  incidents: 48,
  pending: 64,
  resources: 128,
  seconds: 180,
  minutes: 120,
};
export const round = (n) => Math.round(n * 10) / 10;
const moving = new Set(['bajada', 'travesia', 'remonte', 'repeticion', 'espectador', 'cuenta']);
export const slowLimit = (target, renderer) => (target ? 0.7 * target : renderer === 'CPU' ? 15 : null);

// Una excepción puede contener la URL completa, texto del usuario o incluso
// una textura en base64. Sólo se conserva la clase si es conocida.
const errors = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'ReferenceError',
  'URIError',
  'NetworkError',
  'SecurityError',
  'QuotaExceededError',
  'NotAllowedError',
  'NotSupportedError',
  'AbortError',
  'InvalidStateError',
  'EncodingError',
  'DataError',
  'DataCloneError',
  'CompileError',
  'LinkError',
  'RuntimeError',
  'TimeoutError',
  'OperationError',
  'OutOfMemoryError',
]);
export function errorType(error) {
  try {
    const name = error?.name;
    if (errors.has(name)) return name;
  } catch {
    // Incluso un rechazo con un getter que lanza debe ser observable.
  }
  return 'Desconocido';
}

// Histogramas de coste fijo. El percentil es el extremo superior del cubo.
// Resolución de 1 ms hasta 100 ms y cubos más anchos en la cola.
// El panel sólo importa el umbral de cadencia. No crear una segunda tabla
// de cubos cuando el empaquetador descarta el resto del registro.
const edges = /* @__PURE__ */ (() => [
  ...Array.from({ length: 101 }, (_, i) => i),
  110,
  125,
  150,
  200,
  250,
  350,
  500,
  750,
  1000,
  1500,
  2000,
  3000,
  5000,
  10000,
  Infinity,
])();
class Distribution {
  constructor() {
    this.bins = new Uint32Array(edges.length);
    this.clear();
  }
  clear() {
    this.bins.fill(0);
    this.n = this.sum = this.max = 0;
    this.first = edges.length;
    this.last = -1;
  }
  add(ms) {
    if (!(ms >= 0 && Number.isFinite(ms))) return;
    let bin = Math.min(101, Math.ceil(ms));
    while (ms > edges[bin]) bin++;
    if (!this.bins[bin]++) {
      if (bin < this.first) this.first = bin;
      if (bin > this.last) this.last = bin;
    }
    this.n++;
    this.sum += ms;
    this.max = Math.max(this.max, ms);
  }
  merge(other) {
    if (!other.n) return;
    this.n += other.n;
    this.sum += other.sum;
    this.max = Math.max(this.max, other.max);
    this.first = Math.min(this.first, other.first);
    this.last = Math.max(this.last, other.last);
    for (let i = other.first; i <= other.last; i++) this.bins[i] += other.bins[i];
  }
  at(p) {
    if (!this.n) return null;
    let remaining = Math.ceil(this.n * p);
    for (let i = this.first; i <= this.last; i++) {
      remaining -= this.bins[i];
      if (remaining <= 0) return round(Math.min(this.max, edges[i]));
    }
  }
  // Consultar la ventana abierta sin cerrarla ni sumarla dos veces. Una
  // sola pasada por los cubos ocupados da los tres percentiles del informe.
  stats(open) {
    const n = this.n + (open?.n ?? 0);
    if (!n) return { n, mean: null, p50: null, p95: null, p99: null, max: null };
    const max = Math.max(this.max, open?.max ?? 0);
    const first = Math.min(this.first, open?.first ?? edges.length);
    const last = Math.max(this.last, open?.last ?? -1);
    let count = 0,
      p50,
      p95,
      p99;
    for (let i = first; i <= last; i++) {
      count += this.bins[i] + (open ? open.bins[i] : 0);
      if (count < n * 0.5) continue;
      p50 ??= round(Math.min(max, edges[i]));
      if (count < n * 0.95) continue;
      p95 ??= round(Math.min(max, edges[i]));
      if (count < n * 0.99) continue;
      p99 = round(Math.min(max, edges[i]));
      break;
    }
    return {
      n,
      mean: round((this.sum + (open?.sum ?? 0)) / n),
      p50,
      p95,
      p99,
      max: round(max),
    };
  }
}

class Frames {
  constructor() {
    this.interval = new Distribution();
    this.submission = new Distribution();
    this.cpu = new Distribution();
    this.render = new Distribution();
    this.reset();
  }
  reset() {
    this.cached = null;
    this.interval.clear();
    this.submission.clear();
    this.cpu.clear();
    this.render.clear();
    this.late = this.over50 = this.stalls = this.paced = 0;
  }
  add(gap, cpu, render, target, submission) {
    this.cached = null;
    this.cpu.add(cpu);
    this.render.add(render);
    if (gap <= 0) return;
    this.interval.add(gap);
    this.submission.add(submission);
    if (target > 0) {
      this.paced++;
      if (gap > 1000 / target + 0.5) this.late++;
    }
    if (gap > 50.5) this.over50++;
    if (gap >= 250) this.stalls++;
  }
  merge(w) {
    this.cached = null;
    this.interval.merge(w.interval);
    this.submission.merge(w.submission);
    this.cpu.merge(w.cpu);
    this.render.merge(w.render);
    this.late += w.late;
    this.over50 += w.over50;
    this.stalls += w.stalls;
    this.paced += w.paced;
  }
  stats(open) {
    const w = open?.cpu.n ? open : null;
    if (!w && this.cached) return this.cached;
    const interval = this.interval.stats(w?.interval);
    const sum = this.interval.sum + (w?.interval.sum ?? 0);
    const stats = {
      draws: this.cpu.n + (w?.cpu.n ?? 0),
      fps: sum ? round((interval.n * 1000) / sum) : null,
      paced: this.paced + (w?.paced ?? 0),
      late: this.late + (w?.late ?? 0),
      over50: this.over50 + (w?.over50 ?? 0),
      stalls: this.stalls + (w?.stalls ?? 0),
      interval,
      submission: this.submission.stats(w?.submission),
      cpu: this.cpu.stats(w?.cpu),
      render: this.render.stats(w?.render),
    };
    if (!w) this.cached = stats;
    return stats;
  }
}

// La sesión sólo guarda valores escalares, salvo el tamaño de pantalla y
// los resúmenes de histogramas. Copiar estos dos niveles para la API pública
// evita construir y analizar una cadena JSON de toda la partida.
const copy = (row) => ({ ...row });
const copyContext = (c) => (c.viewport ? { ...c, viewport: [...c.viewport] } : copy(c));
function copyEvent(e) {
  const row = copy(e);
  if (e.data) row.data = copy(e.data);
  if (e.context) row.context = copyContext(e.context);
  return row;
}
const copyFrames = (s) => ({
  ...s,
  interval: copy(s.interval),
  submission: copy(s.submission),
  cpu: copy(s.cpu),
  render: copy(s.render),
});

export class SessionLog {
  constructor(identity, now) {
    this.identity = identity;
    this.now = now;
    this.marks = {};
    this.context = {};
    this.counts = Object.create(null);
    this.operations = Object.create(null);
    this.phases = new Map();
    this.active = new Map();
    this.pending = new Map();
    this.events = [];
    this.resources = [];
    this.incidents = [];
    this.seconds = [];
    this.minutes = [];
    this.discarded = {};
    this.network = { requests: 0, sized: 0, statuses: 0, transferred: 0, encoded: 0, httpErrors: 0 };
    this.tasks = new Distribution();
    this.controls = new Distribution();
    this.recentControls = new Distribution();
    this.queue = new Distribution();
    this.total = new Frames();
    this.window = new Frames();
    this.minute = new Frames();
    this.seq = this.run = this.inputs = this.saves = this.reads = 0;
    this.lastStall = -Infinity;
    this.windowStart = this.minuteStart = 0;
    this.lastBytes = this.lastTasks = 0;
    this.phase = 'cabecera';
    this.moving = false;
    this.entered = 0;
    this.group = this.groupFor(this.phase);
    this.resetClock();
    this.mark('cabecera');
  }
  // Las listas giran a baja frecuencia. El camino de cada fotograma no
  // crea entradas ni conserva referencias a la escena o a los mandos.
  append(key, row) {
    const list = this[key];
    if (list.length >= limits[key]) {
      list.shift();
      this.discarded[key] = (this.discarded[key] || 0) + 1;
    }
    list.push(row);
  }
  groupFor(phase) {
    if (!this.phases.has(phase)) this.phases.set(phase, { ms: 0, frames: new Frames() });
    return this.phases.get(phase);
  }
  event(code, data, level = 'info') {
    const row = {
      seq: ++this.seq,
      ms: round(this.now()),
      phase: this.phase,
      run: this.run,
      code,
      level,
      data,
    };
    this.counts[code] = (this.counts[code] || 0) + 1;
    this.append('events', row);
    return row;
  }
  mark(key) {
    if (this.marks[key] !== undefined) return;
    this.marks[key] = round(this.now());
    this.event('hito', { key });
  }
  problem(code, data, level = 'warn', key = code) {
    const previous = this.active.get(key);
    if (previous) {
      previous.last = round(this.now());
      previous.count++;
      this.counts[code]++;
      return;
    }
    const row = this.event(code, data, level);
    // El historial de incidencias sobrevive a la rotación de la cronología.
    const issue = { ...row, count: 1, last: row.ms, context: { ...this.context } };
    if (this.active.size >= limits.incidents) {
      // Una oleada de avisos de teselas no debe ocultar un error de arranque.
      const oldestWarn = [...this.active].find(([, v]) => v.level === 'warn');
      this.discarded.active = (this.discarded.active || 0) + 1;
      if (!oldestWarn && level !== 'error') return;
      this.active.delete(oldestWarn?.[0] ?? this.active.keys().next().value);
    }
    this.active.set(key, issue);
    this.append('incidents', issue);
    this.checkpoint?.(level);
  }
  resolve(key) {
    const issue = this.active.get(key);
    if (!issue) return;
    this.active.delete(key);
    issue.resolved = round(this.now());
    this.event('recuperacion', {
      issue: issue.seq,
      code: issue.code,
      duration: round(issue.resolved - issue.ms),
    });
  }
  begin(code, data = {}) {
    if (this.pending.size >= limits.pending) {
      this.discarded.pending = (this.discarded.pending || 0) + 1;
      return;
    }
    const id = ++this.seq;
    this.pending.set(id, { id, code, data, start: round(this.now()), phase: this.phase, run: this.run });
    return id;
  }
  end(id, data = {}, failed = false) {
    const item = this.pending.get(id);
    if (!item) return;
    this.pending.delete(id);
    // Un fallo repetido cambia los totales sin añadir otro suceso.
    this.lastOperation = id;
    const { code, start } = item;
    const duration = round(this.now() - start);
    const stats = (this.operations[code] ??= { n: 0, failed: 0, cancelled: 0, total: 0, max: 0 });
    stats.n++;
    stats.total = round(stats.total + duration);
    stats.max = Math.max(stats.max, duration);
    const key = code + '.fallo:' + (item.data.resource ?? '');
    const detail = { ...item.data, ...data, id, start, duration, from: item.phase, originRun: item.run };
    if (data.cancelled) {
      stats.cancelled++;
      this.event(code + '.cancelada', detail);
    } else if (failed) {
      stats.failed++;
      this.problem(code + '.fallo', detail, 'warn', key);
    } else {
      this.resolve(key);
      this.event(code, detail);
    }
    this.resolve('espera:' + id);
  }
  fail(id, error, data) {
    this.end(id, { ...data, error: errorType(error) }, true);
  }
  resource(row) {
    this.network.requests++;
    if (row.transfer != null) this.network.sized++;
    if (row.status != null) this.network.statuses++;
    this.network.transferred += row.transfer ?? 0;
    this.network.encoded += row.encoded ?? 0;
    if (row.status >= 400) this.network.httpErrors++;
    this.append('resources', row);
  }
  resetClock() {
    this.previous = this.inputAt = null;
    this.lastDraw = this.now();
    this.slow = this.good = 0;
  }
  move(phase) {
    if (phase === this.phase) return;
    const now = this.now();
    this.sample(now, true);
    const duration = round(now - this.entered);
    this.group.ms += now - this.entered;
    const from = this.phase;
    this.phase = phase;
    this.moving = moving.has(phase);
    this.entered = now;
    this.group = this.groupFor(phase);
    this.resetClock();
    this.resolve('imagen.detenida');
    this.resolve('cadencia.baja');
    this.event('fase', { from, duration });
  }
  input(time) {
    if (!Number.isFinite(time) || !this.moving || this.phase === 'cuenta') return;
    this.inputs++;
    this.queue.add(Math.max(0, this.now() - time));
    // Primer cambio recogido en el lote que llegará al siguiente dibujo.
    this.inputAt ??= time;
  }
  frame(stamp, cpu, render, target, sent = this.now()) {
    const gap = this.moving && this.previous != null ? stamp - this.previous : 0;
    this.previous = stamp;
    const submission = sent - this.lastDraw;
    this.lastDraw = sent;
    if (this.inputAt != null) {
      const latency = Math.max(0, this.lastDraw - this.inputAt);
      this.controls.add(latency);
      this.recentControls.add(latency);
      this.inputAt = null;
      if (this.marks.primerControl == null) this.mark('primerControl');
    }
    // Un dibujo sólo actualiza cuatro histogramas. Al cerrar la ventana
    // se suman los cubos a las tres escalas, sin promediar percentiles.
    this.window.add(gap, cpu, render, target, submission);
    if (gap >= 250 && this.lastDraw - this.lastStall >= 1000) {
      this.lastStall = this.lastDraw;
      this.event(
        'imagen.tiron',
        { gap: round(gap), submission: round(submission), cpu: round(cpu), render: round(render), target },
        'warn'
      );
    }
    if (this.active.size) this.resolve('imagen.detenida');
  }
  get frames() {
    return this.total.stats(this.window);
  }
  interval(now, partial) {
    let w = this.window;
    if (this.prefix) {
      w = new Frames();
      w.merge(this.prefix);
      w.merge(this.window);
    }
    const bytes = this.network.transferred - this.lastBytes;
    const tasks = this.tasks.n - this.lastTasks;
    if (w.cpu.n || bytes || tasks || (!partial && this.moving)) {
      const dt = w.interval;
      const fps = dt.sum ? round((1000 * dt.n) / dt.sum) : null;
      const { target, heap, level, course, meters, kmh, tiles, blocks, clock, camera, leg, lift, path } =
        this.context;
      return {
        start: round(this.windowStart),
        end: round(now),
        phase: this.phase,
        run: this.run,
        fps,
        target,
        level,
        heap,
        course,
        clock,
        camera,
        leg,
        lift,
        path,
        meters,
        kmh,
        tiles,
        blocks,
        draws: w.cpu.n,
        late: w.late,
        stalls: w.stalls,
        control: this.recentControls.at(0.95),
        bytes: this.network.sized ? bytes : null,
        tasks: this.hasTasks ? tasks : null,
        p95: dt.at(0.95),
        submission: w.submission.at(0.95),
        max: dt.n ? round(dt.max) : null,
        cpu: w.cpu.at(0.95),
        render: w.render.at(0.95),
      };
    }
  }
  sample(now = this.now(), partial = false) {
    const elapsed = now - this.windowStart;
    if (!partial && elapsed < 900 && now - this.minuteStart < 60000) return;
    const w = this.window;
    if (w.cpu.n) {
      this.total.merge(w);
      this.group.frames.merge(w);
      this.minute.merge(w);
    }
    if (now - this.minuteStart >= 60000) {
      this.append('minutes', { start: round(this.minuteStart), end: round(now), ...this.minute.stats() });
      this.minuteStart = now;
      this.minute.reset();
      // Si acabamos de cambiar de fase, el minuto puede terminar a mitad
      // de un intervalo corto. La primera parte ya está en los totales,
      // pero sigue perteneciendo a la misma muestra de FPS y de alertas.
      if (!partial && elapsed < 900) {
        if (w.cpu.n) {
          this.prefix = w;
          this.window = new Frames();
        }
        return;
      }
    }
    const paced = w.paced || this.prefix?.paced;
    const interval = this.interval(now, partial);
    this.prefix = null;
    if (interval) {
      this.append('seconds', interval);
      const { fps, target } = interval;
      const { renderer } = this.context;
      // Evitar falsos positivos en menús, cambios de fase y pestañas ocultas.
      // La ruta de CPU no tiene limitador. Avisar sólo de una caída grave
      // sostenida y esperar a que vuelva a superar 18 FPS para cerrar.
      if (!partial && fps != null && elapsed >= 900 && (paced || renderer === 'CPU')) {
        this.slow = fps < slowLimit(target, renderer) ? this.slow + 1 : 0;
        this.good = fps >= (target ? 0.85 * target : 18) ? this.good + 1 : 0;
        if (this.slow === 2) this.problem('cadencia.baja', { fps, target });
        if (this.good === 2) this.resolve('cadencia.baja');
      }
    }
    this.windowStart = now;
    this.lastBytes = this.network.transferred;
    this.lastTasks = this.tasks.n;
    this.recentControls.clear();
    w.reset();
  }
  pulse() {
    const now = this.now();
    this.sample(now);
    if (this.moving && now - this.lastDraw >= 3000 && !this.active.has('imagen.detenida'))
      this.problem('imagen.detenida', { duration: round(now - this.lastDraw) });
    for (const [id, op] of this.pending) {
      const key = 'espera:' + id;
      if (now - op.start >= 10000 && !this.active.has(key))
        this.problem('carga.lenta', { id, operation: op.code, resource: op.data.resource }, 'warn', key);
    }
  }
  get status() {
    for (const x of this.active.values()) if (x.level === 'error') return 'error';
    return this.active.size ? 'warn' : 'ok';
  }
  // Lectura interna para las dos interfaces. Las filas terminadas nunca se
  // modifican. Basta separar las listas y copiar los contadores aún vivos
  // para que la lectura siga siendo válida incluso después de una rotación.
  view() {
    const now = this.now();
    const active = [...this.active.values()].map(copy);
    const operations = {};
    for (const key of Object.keys(this.operations)) operations[key] = copy(this.operations[key]);
    // Incluir los dibujos más recientes al fijar o descargar, sin interrumpir
    // el intervalo en curso ni alterar los umbrales de alerta.
    const current = this.interval(now, true);
    return {
      schema,
      ...this.identity,
      elapsed: round(now),
      status: this.status,
      phase: this.phase,
      entered: round(this.entered),
      run: this.run,
      context: { ...this.context },
      marks: { ...this.marks },
      previous: this.previousSession ?? null,
      counts: { ...this.counts },
      discarded: { ...this.discarded },
      active,
      incidents: this.incidents.map((e) => (e.resolved == null ? copy(e) : e)),
      operations,
      pending: [...this.pending.values()].map((op) => ({
        ...op,
        duration: round(now - op.start),
      })),
      frames: this.frames,
      inputs: { received: this.inputs, queue: this.queue.stats(), sent: this.controls.stats() },
      storage: { reads: this.reads, writes: this.saves, checkpoint: this.hasStorage ?? false },
      longTasks: this.hasTasks ? this.tasks.stats() : null,
      phases: [...this.phases].map(([key, group]) => ({
        key,
        ms: round(group.ms + (key === this.phase ? now - this.entered : 0)),
        ...group.frames.stats(group === this.group ? this.window : null),
      })),
      network: { ...this.network },
      resources: this.resources.slice(),
      events: this.events.slice(),
      seconds: current ? [...this.seconds.slice(1 - limits.seconds), current] : this.seconds.slice(),
      minutes: [
        ...this.minutes,
        { start: round(this.minuteStart), end: round(now), ...this.minute.stats(this.window) },
      ],
    };
  }
  snapshot() {
    // El llamante puede anotar o transferir la copia sin alterar el registro.
    const r = this.view();
    r.context = copyContext(r.context);
    if (r.previous) r.previous = copy(r.previous);
    r.active = r.active.map(copyEvent);
    r.incidents = r.incidents.map(copyEvent);
    r.pending = r.pending.map(copyEvent);
    r.events = r.events.map(copyEvent);
    r.frames = copyFrames(r.frames);
    r.phases = r.phases.map(copyFrames);
    r.minutes = r.minutes.map(copyFrames);
    r.resources = r.resources.map(copy);
    r.seconds = r.seconds.map(copy);
    return r;
  }
}
