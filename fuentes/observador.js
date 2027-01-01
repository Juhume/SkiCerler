// Primer script de la página, también en las ediciones de archivo. No modifica
// fetch, los prototipos de WebGL ni el reloj de la simulación.
import { resourceName } from './recurso.js';
import { SessionLog, round, errorType } from './registro.js';

const now = () => performance.now();
const directory = location.href.split(/[?#]/, 1)[0].replace(/[^/]*$/, '');
const params = new URLSearchParams(location.search);
const key = 'cerler.observacion.1';
const phases = new Set([
  'cabecera',
  'precarga',
  'datos',
  'texturas',
  'estacion',
  'dibujo',
  'llegada',
  'fallo',
  'oculta',
  'sinImagen',
  'foto',
  'preparacion',
  'pausa',
  'travesia',
  'remonte',
  'repeticion',
  'espectador',
  'meta',
  'vestuario',
  'mapa',
  'menu',
  'jornada',
  'cuenta',
  'bajada',
  'explorar',
  'vuelo',
  'portada',
]);

function asset(url) {
  if (typeof url !== 'string' || url.startsWith('data:') || url.startsWith('blob:')) return;
  const path = url.startsWith(directory) ? url.slice(directory.length) : url;
  return resourceName(path);
}
// Convertir únicamente el primer marco del propio documento. La URL y
// la pila completa se quedan en el navegador, incluso con ?medir.
function position(error) {
  try {
    // WebKit puede ofrecer la posición aunque omita la URL en la pila.
    if (
      typeof error?.sourceURL === 'string' &&
      error.sourceURL.split(/[?#]/, 1)[0] === location.href.split(/[?#]/, 1)[0] &&
      Number.isSafeInteger(error.line) &&
      Number.isSafeInteger(error.column)
    ) {
      return { line: error.line, column: error.column };
    }
    const stack = error?.stack;
    if (typeof stack !== 'string') return;
    const url = location.href.split('#', 1)[0] + ':';
    for (const row of stack.slice(0, 4096).split('\n')) {
      const start = row.lastIndexOf(url);
      if (start < 0) continue;
      const match = /^(\d+):(\d+)\)?$/.exec(row.slice(start + url.length));
      if (match) return { line: +match[1], column: +match[2] };
    }
  } catch {
    // Los rechazos no tienen por qué ser errores de JavaScript.
  }
}

function heapBytes() {
  try {
    return performance.memory?.usedJSHeapSize ?? null;
  } catch {
    return null;
  }
}

function phase(a, hidden = document.hidden) {
  if (hidden) return 'oculta';
  if (a.contextLost) return 'sinImagen';
  if (a.photo.active) return 'foto';
  if (a.journey.active) {
    if (a.journey.pending) return 'preparacion';
    if (a.journey.paused) return 'pausa';
    return a.journey.run ? 'travesia' : 'remonte';
  }
  if (a.replay.active) return a.replay.paused ? 'pausa' : 'repeticion';
  if (a.watch.active) return a.watch.paused ? 'pausa' : 'espectador';
  const dialog = a.dialog.opened;
  if (dialog === 'finish' || dialog === 'practiceEnd') return 'meta';
  if (dialog === 'pause') return 'pausa';
  if (dialog === 'wardrobe') return 'vestuario';
  if (dialog === 'mountain') return 'mapa';
  if (dialog) return 'menu';
  if (a.view === 'day') return a.day.ride ? (a.day.paused ? 'pausa' : 'remonte') : 'jornada';
  if (a.view === 'race') return a.count > 0 ? 'cuenta' : 'bajada';
  if (a.view === 'explore') return 'explorar';
  return a.flight?.active ? 'vuelo' : 'portada';
}

// La selección de la portada puede seguir apuntando a otra pista. En la
// repetición se lee la pose que ya compuso la cámara. Volver a muestrear
// la toma aquí modificaría también el estado de los demás esquiadores.
function scene(a) {
  const { journey, day, watch, replay, mountain } = a;
  let skier = a.view === 'race' ? a.run : null;
  let course = a.course?.def?.slug;
  let mode = a.freeSki ? 'libre' : a.mode;
  let camera = skier ? (a.chase ? 'seguimiento' : 'ojos') : null;
  let clock, chair, leg, path;
  if (journey.active) {
    mode = 'travesia';
    skier = journey.run;
    chair = journey.ride;
    leg = journey.leg?.index;
    course = journey.leg?.route?.key;
    clock = skier?.clock ?? journey.time;
    camera = journey.director.key ?? journey.director.mode;
  } else if (replay.active) {
    mode = 'repeticion';
    skier = replay.take?.pose;
    clock = replay.time;
    camera = ['orbita', 'seguimiento', 'ojos', 'aerea', 'cine'][replay.view];
  } else if (watch.active) {
    mode = 'espectador';
    chair = watch.ride;
    course = watch.course?.slug;
    clock = watch.time;
  } else if (a.dialog.opened === 'mountain') {
    mode = 'mapa';
    course = mountain.point?.trail?.key ?? 'montana';
    skier = camera = null;
  } else if (a.view === 'day') {
    mode = mountain.active ? 'montana' : 'jornada';
    course = day.selected?.key;
    chair = day.ride;
    if (chair) clock = day.time;
  } else if (mountain.active) {
    mode = 'montana';
    course = mountain.startTrail?.key ?? 'montana';
    if (skier?.p?.onPiste) path = skier.p.path?.id;
  } else if (day.active) mode = 'jornada';
  else if (a.view === 'explore') mode = 'explorar';
  const lift = chair?.line?.data?.id;
  if (lift != null) {
    course = 'lift-' + lift;
    if (!journey.active) camera = chair.onboard ? 'asiento' : 'exterior';
  }
  clock ??= skier?.clock;
  return {
    mode,
    course,
    camera,
    leg,
    lift,
    path,
    light: a.render.lighting?.id ?? a.lighting.id,
    clock: Number.isFinite(clock) ? round(clock) : null,
    meters: Number.isFinite(skier?.d) ? round(skier.d) : null,
    kmh: Number.isFinite(skier?.speed) ? round(3.6 * skier.speed) : null,
  };
}

function checkpoint(log) {
  // Una expulsión del proceso puede no emitir pagehide. Guardar una pista
  // pequeña en la pestaña, sin escribir en las partidas ni deducir la causa.
  try {
    const raw = sessionStorage.getItem(key);
    const prev = raw && raw.length < 512 ? JSON.parse(raw) : null;
    const age = Date.now() - prev?.at;
    if (
      age >= 0 &&
      age < 900000 &&
      typeof prev?.build === 'string' &&
      /^[0-9a-f]{12}$/.test(prev.build) &&
      phases.has(prev.phase) &&
      Number.isFinite(prev.ms) &&
      prev.ms >= 0
    ) {
      const file = typeof prev.resource === 'string' ? prev.resource : '';
      log.previousSession = {
        build: prev.build,
        phase: prev.phase,
        ms: prev.ms,
        failed: prev.failed === true,
        ready: prev.ready === true,
        step: phases.has(prev.step) ? prev.step : undefined,
        resource: resourceName('recursos/' + file) ?? resourceName('terreno/' + file),
        status:
          Number.isInteger(prev.status) && prev.status >= 400 && prev.status <= 599
            ? prev.status
            : undefined,
      };
      log.event('sesion.anterior', log.previousSession);
    }
  } catch {
    // Un dato antiguo o ilegible no impide intentar el siguiente punto.
  }
  log.hasStorage = true;
  let latest = 0,
    leaving = false,
    retry = 0,
    pending = false,
    scheduled = false;
  const write = () => {
    pending = false;
    if (leaving || now() < retry) return;
    try {
      latest = now();
      const failure = log.active.get('arranque.fallo');
      let http;
      for (const e of log.active.values()) if (e.data?.status >= 400) http = e;
      sessionStorage.setItem(
        key,
        JSON.stringify({
          at: Date.now(),
          build: log.identity.build,
          session: log.identity.session,
          ms: round(latest),
          phase: log.phase,
          ready: log.marks.listo != null,
          failed: !!failure,
          step: failure?.data.step,
          resource: http?.data.resource,
          status: http?.data.status,
        })
      );
      log.hasStorage = true;
    } catch {
      log.hasStorage = false;
      retry = now() + 15000;
    }
  };
  // sessionStorage es síncrono. Durante la marcha agrupar los avisos y
  // el latido periódico en un solo hueco. Un fallo grave, la carga o el
  // paso a segundo plano sí requieren escribir antes de perder la pestaña.
  const defer = () => {
    if (leaving || now() < retry) return;
    pending = true;
    if (scheduled) return;
    scheduled = true;
    const flush = () => {
      scheduled = false;
      if (pending) write();
    };
    if (globalThis.requestIdleCallback) requestIdleCallback(flush, { timeout: 1000 });
    else setTimeout(flush, 0);
  };
  log.checkpoint = (level) => (level === 'warn' && log.ready && !document.hidden ? defer() : write());
  log.checkpoint();
  addEventListener('pageshow', () => {
    leaving = false;
  });
  addEventListener('pagehide', () => {
    // Chromium puede emitir visibilitychange después de pagehide. No
    // resucitar el punto de una navegación que sí terminó limpiamente.
    leaving = true;
    pending = false;
    if (log.active.has('arranque.fallo')) return;
    try {
      if (JSON.parse(sessionStorage.getItem(key))?.session === log.identity.session)
        sessionStorage.removeItem(key);
    } catch {
      log.hasStorage = false;
    }
  });
  return () => {
    if (now() - latest >= 15000) defer();
  };
}

function observe(type, consume) {
  try {
    if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes(type)) return false;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) consume(entry);
    });
    observer.observe({ type, buffered: true });
    return true;
  } catch {
    return false;
  }
}

function listen(log) {
  const resource = (entry) => {
    const name = entry.entryType === 'navigation' ? 'documento' : asset(entry.name);
    if (!name) return;
    // Una entrada leída de caché puede conservar la cabecera de la petición
    // original. No atribuir al servidor otra petición con ese mismo número.
    const server =
      entry.transferSize === 0 ? null : entry.serverTiming?.find((item) => item.name === 'cerler');
    log.resource({
      request: /^\d{1,12}$/.test(server?.description) ? Number(server.description) : null,
      server: server ? round(server.duration) : null,
      name,
      start: round(entry.startTime),
      duration: round(entry.duration),
      ttfb: entry.responseStart ? round(entry.responseStart - entry.startTime) : null,
      transfer: entry.transferSize ?? null,
      encoded: entry.encodedBodySize ?? null,
      status: entry.responseStatus || null,
    });
  };
  log.context.resourceTiming = observe('resource', resource);
  observe('navigation', resource);
  observe('paint', (e) => {
    if (e.name === 'first-contentful-paint') log.marks.contenido = round(e.startTime);
  });
  let lastTask = -Infinity;
  log.hasTasks = observe('longtask', (e) => {
    log.tasks.add(e.duration);
    if (e.duration >= 200 && e.startTime - lastTask >= 1000) {
      lastTask = e.startTime;
      log.event('hilo.ocupado', { start: round(e.startTime), duration: round(e.duration) });
    }
  });
  addEventListener(
    'error',
    (e) => {
      if (e.target !== window) {
        const resource = asset(e.target?.src || e.target?.href);
        if (resource) log.problem('recurso.fallo', { resource }, 'warn', 'recurso:' + resource);
        return;
      }
      const error = errorType(e.error);
      const local = e.filename && e.filename.split(/[?#]/, 1)[0] === location.href.split(/[?#]/, 1)[0];
      const line = local ? e.lineno : null,
        column = local ? e.colno : null;
      log.problem(
        'pagina.error',
        { error, line, column },
        'error',
        'js:' + [error, line, column].join('/')
      );
      if (!log.ready) log.offer?.();
    },
    true
  );
  addEventListener(
    'load',
    (e) => {
      const resource = asset(e.target?.src || e.target?.href);
      if (resource) log.resolve('recurso:' + resource);
    },
    true
  );
  addEventListener('unhandledrejection', (e) => {
    const error = errorType(e.reason);
    log.problem('promesa.error', { error, ...position(e.reason) }, 'error', 'promesa:' + error);
  });
  const network = () => {
    log.context.online = navigator.onLine !== false;
    if (log.context.online) log.resolve('red.sinConexion');
    else if (location.protocol !== 'file:') log.problem('red.sinConexion');
  };
  network();
  addEventListener('offline', network);
  addEventListener('online', network);
  addEventListener('pagehide', (e) => log.event('pagina.salida', { cached: e.persisted }));
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    log.event('pagina.regreso');
    log.resetClock();
    log.checkpoint?.();
  });
  document.addEventListener('visibilitychange', () => {
    log.event(document.hidden ? 'pagina.oculta' : 'pagina.visible');
    log.resetClock();
    if (log.ready) log.move(phase(log.app));
    log.checkpoint?.();
  });
  // Las excepciones internas de Three.js pueden no llegar a window.error.
  for (const type of ['webglcontextlost', 'webglcontextrestored'])
    document.addEventListener(
      type,
      (e) => {
        if (e.target?.id !== 'vista') return;
        log.resetClock();
        if (type === 'webglcontextlost') {
          log.restoredAt = null;
          log.problem('grafica.perdida', undefined, 'error');
          log.move('sinImagen');
        } else {
          // El evento se recibe antes de que Three reconstruya sus recursos.
          // Mantener la incidencia hasta el primer dibujo de la nueva escena.
          log.restoredAt = round(now());
          log.event('grafica.restaurada');
        }
      },
      true
    );
}

class BrowserLog extends SessionLog {
  fail(id, error, data) {
    super.fail(id, error, { ...data, ...position(error) });
  }
  asset(url, layer) {
    return (
      asset(url) ?? (typeof layer === 'string' && /^[a-zA-Z_]{1,24}$/.test(layer) ? layer : 'integrado')
    );
  }
  boot(step) {
    this.move(step);
    this.mark(step);
    this.checkpoint?.();
  }
  failure(error) {
    const step = this.phase;
    this.move('fallo');
    this.resolve('arranque.lento');
    this.problem('arranque.fallo', { step, error: errorType(error), ...position(error) }, 'error');
    this.offer?.();
  }
  storage(operation, key, error) {
    const code = 'guardado.' + operation;
    if (!error) {
      if (operation === 'lectura') this.reads++;
      else this.saves++;
      if (!this.active.size) return;
    }
    const group = key.split('.')[0];
    const category = ['options', 'device', 'equipo', 'temporada', 'jornada', 'remontes'].includes(group)
      ? group
      : 'marcas';
    const slot = code + ':' + key;
    const denied = code + ':denegado';
    if (error) {
      const type = errorType(error);
      this.problem(code, { category, error: type }, 'warn', type === 'SecurityError' ? denied : slot);
    } else {
      this.resolve(denied);
      this.resolve(slot);
    }
  }
  graphics(hardware, gl, software, boot, preview) {
    const reason = hardware
      ? software
        ? 'emulado'
        : 'webgl'
      : boot.safe
        ? 'compatible'
        : location.hash === '#cpu'
          ? 'manual'
          : !gl
            ? 'noDisponible'
            : software
              ? 'emulado'
              : 'alternativo';
    Object.assign(this.context, { renderer: hardware ? 'WebGL 2' : 'CPU', reason, preview });
    this.event('grafica.motor', { reason, preview });
  }
  beginRun(a, restart, practice) {
    this.sample(now(), true);
    this.resetClock();
    this.run++;
    this.mark('primeraSalida');
    this.event('bajada.salida', {
      course: a.course.def.slug,
      surface: a.surface,
      mode: a.mode,
      free: a.freeSki,
      restart,
      practice,
    });
  }
  raceEvent(type, info, s) {
    if (type === 'pole' || (type === 'land' && !s.wasJump)) return;
    const data = {
      clock: Math.round(s.clock * 1000) / 1000,
      meters: round(s.d),
      kmh: round(3.6 * s.speed),
    };
    if (type === 'gate') Object.assign(data, { gate: info.g.i + 1, passed: info.ok });
    if (type === 'recover') data.cause = s.obstacle;
    if (type === 'split') data.split = info.n + 1;
    if (type === 'finish' || type === 'practiceEnd') {
      Object.assign(data, { ticks: s.ticks, passed: s.pass, recovered: s.recovered, penalty: s.penalty });
    }
    this.event('bajada.' + type, data);
  }
  attach(a) {
    this.app = a;
    a.render.observer = this;
    this.ready = true;
    this.resolve('arranque.lento');
    this.mark('listo');
    this.refresh();
    this.move(phase(a));
    this.checkpoint?.();
  }
  refresh() {
    const a = this.app;
    if (!a) return;
    const r = a.render;
    const visible = scene(a);
    const memory = r.gpu?.info.memory;
    const ctx = this.context;
    const target = a.pacer.active && r.gpu ? a.pacer.target : null;
    const level = r.budget?.level ?? null;
    if (
      ctx.level !== level ||
      ctx.width !== r.canvas.width ||
      ctx.height !== r.canvas.height ||
      ctx.target !== target ||
      ctx.quality !== r.quality
    ) {
      Object.assign(ctx, {
        level,
        target,
        width: r.canvas.width,
        height: r.canvas.height,
        quality: r.quality,
      });
      this.event('imagen.perfil', {
        level,
        target,
        width: ctx.width,
        height: ctx.height,
        quality: ctx.quality,
      });
    }
    if (
      ctx.mode &&
      (visible.mode !== ctx.mode ||
        visible.course !== ctx.course ||
        visible.camera !== ctx.camera ||
        visible.leg !== ctx.leg ||
        visible.light !== ctx.light ||
        visible.path !== ctx.path)
    )
      this.event('escena', visible);
    Object.assign(ctx, visible, {
      view: a.view,
      dialog: a.dialog.opened,
      surface: a.surface,
      sound: !!a.audio.enabled,
      gamepad: !!a.input.active,
      terrain: a.full ? 'valle' : a.dem.detailed ? 'central' : 'inicial',
      tiles: a.dem.tiles.size,
      missingTiles: a.dem.failed.size,
      pendingTiles: a.dem.pending.size,
      blocks: r.stats?.cached ?? null,
      visibleBlocks: r.stats?.blocks ?? null,
      groundTriangles: r.stats?.triangles ?? null,
      programs: r.gpu?.info.programs?.length ?? null,
      textures: memory?.textures ?? null,
      geometries: memory?.geometries ?? null,
      heap: heapBytes(),
      wasm: r.api?.memory?.buffer?.byteLength ?? null,
      viewport: ctx.viewport?.[0] === a.w && ctx.viewport?.[1] === a.h ? ctx.viewport : [a.w, a.h],
      dpr: round(devicePixelRatio),
      touch: !!a.touch,
    });
    return visible;
  }
  tick(stamp) {
    // App.tick ya ha descartado la pestaña oculta y los turnos sin dibujo
    // del limitador. No volver a consultar el DOM en cada fotograma.
    const next = phase(this.app, false);
    if (next !== this.phase) {
      this.move(next);
      this.refresh();
    }
    this.stamp = stamp;
    this.start = now();
  }
  drawn(start) {
    if (this.start == null) return;
    const t = now();
    const pacer = this.app.pacer;
    this.frame(this.stamp, t - this.start, t - start, pacer.active ? pacer.target : null, t);
    this.start = null;
    if (this.restoredAt != null && !this.app.contextLost) {
      this.event('grafica.imagen', { start: this.restoredAt, duration: round(t - this.restoredAt) });
      this.restoredAt = null;
      this.resolve('grafica.perdida');
    }
  }
  view(refresh = true) {
    // El panel se pinta tras el muestreo. Las consultas externas, en
    // cambio, necesitan la pose actual, aunque el segundo aún esté abierto.
    if (refresh) this.refresh();
    return super.view();
  }
  marker() {
    const visible = this.refresh();
    const index = (this.counts.marca || 0) + 1;
    this.event('marca', { index, ...visible });
    return index;
  }
}

function install() {
  const { build, version, edition } = document.currentScript.dataset;
  const session = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) =>
    n.toString(16).padStart(2, '0')
  ).join('');
  const log = new BrowserLog({ version, build, edition, session }, now);
  const save = checkpoint(log);
  listen(log);
  globalThis.cerlerObserva = log;
  let painting = false;
  const paint = () => {
    painting = false;
    log.onPulse?.();
  };
  setInterval(() => {
    if (document.hidden) return;
    if (
      !log.ready &&
      log.phase !== 'fallo' &&
      now() - log.entered > 20000 &&
      !log.active.has('arranque.lento')
    ) {
      log.problem('arranque.lento', { step: log.phase });
      log.offer?.();
    }
    log.refresh();
    log.pulse();
    save();
    if (log.onPulse && !painting) {
      painting = true;
      if (globalThis.requestIdleCallback) requestIdleCallback(paint, { timeout: 250 });
      else paint();
    }
  }, 1000);
}
if (params.get('observar') !== '0') {
  try {
    install();
  } catch {
    // El diagnóstico es opcional, también en una vista con API restringida.
  }
}
