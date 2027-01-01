import css from './panel_observacion.css';
import { detail, guidance, mb, number, prior, renderer, status, time, trace } from './lectura.js';
import { slowLimit } from './registro.js';

const log = globalThis.cerlerObserva;
const mode = new URLSearchParams(location.search).get('observar');
const pinned = mode === '1' || mode === 'mini';
const ms = (v) => number(v, ' ms');
const fps = (v) => number(v, ' FPS');
const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

function put(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function graph() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 300 60');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = (color) => {
    const node = document.createElementNS(ns, 'path');
    node.setAttribute('fill', color);
    svg.append(node);
    return node;
  };
  path('#accbd54d').setAttribute('d', 'M0 2h300v.6H0ZM0 30h300v.6H0ZM0 58h300v.6H0Z');
  const good = path('#67ebbc'),
    low = path('#ff9067');
  return {
    node: svg,
    update(points, r) {
      const ceiling = Math.max(60, ...points.map((s) => Math.max(s.fps, s.target || 0)));
      let normal = '',
        slow = '';
      for (const s of points) {
        const x = 300 - (r.elapsed - s.start) / 200;
        const h = (s.fps / ceiling) * 55;
        const width = Math.max(1, (s.end - s.start) / 200 - 1);
        const bar = 'M' + x.toFixed(1) + ' 58v-' + h.toFixed(1) + 'h' + width.toFixed(1) + 'V58Z';
        if (s.fps < slowLimit(s.target, r.context.renderer)) slow += bar;
        else normal += bar;
      }
      if (good.getAttribute('d') !== normal) good.setAttribute('d', normal);
      if (low.getAttribute('d') !== slow) low.setAttribute('d', slow);
    },
  };
}

function download(data, kind) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.download = 'cerler-' + kind + '-' + log.identity.session + '.json';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function mount() {
  const sheet = element('style', css);
  document.head.append(sheet);
  const panel = element('aside');
  panel.id = 'observacion';
  panel.setAttribute('aria-label', 'Diagnóstico de esta sesión');
  panel.innerHTML = `
    <button id="obsAbrir" aria-expanded="false" aria-controls="obsContenido" aria-keyshortcuts="O">
      <span>Diagnóstico</span><b></b>
    </button>
    <div id="obsContenido" hidden>
      <nav aria-label="Secciones del diagnóstico">
        <button>Estado</button><button>Sucesos</button><button>Red</button><button>Avisos</button>
      </nav>
      <div id="obsCuerpo" tabindex="0" role="region" aria-label="Datos del diagnóstico"></div>
      <footer>
        <button id="obsMarca" aria-keyshortcuts="Shift+O" title="Marcar sin abrir el panel con Mayús + O">Marcar</button>
        <button id="obsPausa" aria-pressed="false">Fijar</button>
        <button id="obsTraza">Traza</button>
        <button id="obsJson">JSON ↓</button>
      </footer>
      <p class="note"></p>
    </div>`;
  const $ = (s) => panel.querySelector(s);
  const toggle = $('#obsAbrir'),
    content = $('#obsContenido'),
    body = $('#obsCuerpo');
  const tabs = [...panel.querySelectorAll('nav button')];
  const badge = $('#obsAbrir b');
  const { version, edition, build } = log.identity;
  $('.note').textContent = 'Sólo local · v' + version + ' · ' + edition + ' · ' + build;
  let tab = 0,
    frozen,
    previous;
  const place = () => (document.fullscreenElement || document.body).append(panel);
  place();
  document.addEventListener('fullscreenchange', place);
  // Mantener los nodos y el desplazamiento del panel. Una marca nueva
  // inserta una línea al principio y conserva las 59 anteriores.
  let parts = new Map(),
    next,
    retained,
    lastTab,
    lastEvent,
    lastNetwork;
  const use = (key, create) => {
    const part = parts.get(key) ?? create();
    if (part.node !== next) body.insertBefore(part.node, next);
    else next = next.nextSibling;
    retained.set(key, part);
    return part;
  };
  const title = (text) => use('h:' + text, () => ({ node: element('h3', text) }));
  const note = (text) => use('p:' + text, () => ({ node: element('p', text) }));
  const makeRow = () => {
    const node = element('div');
    const label = element('span'),
      name = document.createTextNode('');
    const extra = element('small'),
      value = element('b');
    label.append(name, extra);
    node.append(label, value);
    return { node, name, extra, value };
  };
  const row = (name, value, extra, level, key = name) => {
    const part = use(key, makeRow);
    const cls = 'line ' + (level || '');
    if (part.node.className !== cls) part.node.className = cls;
    put(part.name, name);
    put(part.value, value);
    if (part.extra.hidden !== !extra) part.extra.hidden = !extra;
    put(part.extra, extra || '');
  };
  function incident(e) {
    const [label, hint] = guidance(e.code);
    const resolved = e.resolved != null;
    const state = resolved ? 'Recuperado en ' + ms(e.resolved - e.ms) : hint;
    row(
      label + (e.count > 1 ? ' × ' + e.count : ''),
      time(e.ms),
      [e.phase, detail(e.data), state].filter(Boolean).join(' · '),
      resolved ? '' : e.level,
      'aviso:' + e.seq
    );
  }
  function overview(r, last) {
    const c = r.context;
    const grid = use('resumen', () => {
      const node = element('div', null, 'grid');
      const values = ['FPS recientes', 'P95 · ms', 'CPU P95 · ms'].map((key) => {
        const field = element('div'),
          value = element('strong');
        field.append(value, element('small', key));
        node.append(field);
        return value;
      });
      return { node, values };
    });
    put(grid.values[0], number(last?.fps));
    put(grid.values[1], number(last?.p95));
    put(grid.values[2], number(last?.cpu));
    const points = r.seconds.filter((s) => s.fps != null && s.end > r.elapsed - 60000);
    if (points.length) {
      use('gráfico', graph).update(points, r);
      note(
        'FPS de los últimos 60 s · En naranja, menos ' +
          (c.renderer === 'CPU' ? 'de 15 FPS.' : 'del 70 % del objetivo.')
      );
    } else note('Los FPS se miden en bajada, remonte, travesía y repetición.');
    if (r.active.length) incident(r.active.at(-1));
    row('Fase actual', r.phase, [c.course, c.mode, c.surface, c.camera].filter(Boolean).join(' · '));
    if (c.meters != null)
      row(
        c.mode === 'repeticion'
          ? 'Repetición'
          : c.leg != null
            ? 'Tramo ' + (c.leg + 1)
            : 'Bajada ' + (r.run || ''),
        number(c.kmh, ' km/h'),
        number(c.meters, ' m') + ' · Reloj de pista ' + number(c.clock, ' s')
      );
    else if (c.clock != null)
      row(c.lift != null ? 'Tiempo en el remonte' : 'Tiempo de escena', number(c.clock, ' s'));
    if (c.renderer)
      row(
        renderer(c) + ' · ' + (c.quality || c.reason),
        c.width ? c.width + ' × ' + c.height : '—',
        c.target
          ? 'Objetivo de ' + fps(c.target) + ' · Nivel ' + number(c.level)
          : 'Sin objetivo de cadencia activo'
      );
    row('Hasta poder jugar', ms(r.marks.listo), 'Primer dibujo en ' + ms(r.marks.primerDibujo));
    row('Control → dibujo · P95', ms(r.inputs.sent.p95), 'Cambios de entrada · ' + r.inputs.received);
    row('Intervalos ≥ 250 ms', r.frames.stalls, 'Máximo en movimiento · ' + ms(r.frames.interval.max));
    row(
      'Entre envíos · P95',
      ms(r.frames.submission.p95),
      'Al terminar de dibujar cada imagen en movimiento'
    );
    row(
      'Terreno · ' + (c.terrain || 'cargando'),
      number(c.tiles, ' teselas'),
      number(c.blocks, ' bloques') +
        ' · ' +
        number(c.pendingTiles, ' pendientes') +
        ' · ' +
        number(c.missingTiles, ' fallidas')
    );
    if (c.groundTriangles != null)
      row(
        'Relieve en escena',
        number(c.visibleBlocks, ' bloques'),
        number(c.groundTriangles, ' triángulos del terreno')
      );
    row(
      'Memoria JS',
      mb(c.heap),
      c.wasm
        ? 'WebAssembly · ' + mb(c.wasm)
        : number(c.textures, ' texturas') + ' · ' + number(c.geometries, ' geometrías')
    );
    row('Tareas largas', number(r.longTasks?.n), 'Máxima · ' + ms(r.longTasks?.max));
    row(
      'Guardados correctos',
      r.storage.writes,
      r.storage.checkpoint ? 'Recuperación de pestaña disponible' : 'Sin memoria de pestaña'
    );
    title('Tiempo por fase');
    for (const p of r.phases)
      row(
        p.key,
        number(p.ms / 1000, ' s'),
        p.draws ? fps(p.fps) + ' · ' + p.draws + ' dibujos · CPU P95 ' + ms(p.cpu.p95) : ''
      );
  }
  function activity(r) {
    title('Sucesos más recientes');
    note('Fija la lectura para recorrerla. Marcar añade una referencia a la cronología.');
    for (const e of r.events.slice(-60).reverse()) {
      // Un suceso publicado ya no cambia. Ahorrar también su formato.
      if (parts.has(e.seq)) {
        use(e.seq);
        continue;
      }
      const label =
        e.code === 'fase' ? '→ ' + e.phase : e.code === 'marca' ? '◆ Marca ' + e.data.index : e.code;
      row(
        label,
        time(e.ms),
        [e.data?.from ?? e.phase, detail(e.data)].filter(Boolean).join(' · '),
        e.level,
        e.seq
      );
    }
  }
  function network(r) {
    row(
      r.context.online ? 'Con conexión' : 'Sin conexión',
      r.network.sized ? mb(r.network.transferred) : '—',
      r.network.requests +
        ' transferencias observadas · ' +
        (r.network.statuses ? r.network.httpErrors + ' con error HTTP' : 'Sin estados HTTP disponibles')
    );
    if (!r.context.resourceTiming) note('El navegador no expone las transferencias.');
    title('En curso · ' + r.pending.length);
    for (const op of r.pending) row(op.code, ms(op.duration), detail(op.data), '', 'pendiente:' + op.id);
    title('Operaciones · tiempo máximo');
    for (const [name, op] of Object.entries(r.operations))
      row(
        name,
        ms(op.max),
        op.n + ' en total · ' + op.failed + ' fallidas · ' + op.cancelled + ' canceladas'
      );
    title('Recursos recientes');
    let i = 0;
    for (const x of r.resources.slice(-40).reverse())
      row(
        x.name,
        ms(x.duration),
        [
          x.request && 'N.º ' + x.request,
          x.status && 'HTTP ' + x.status,
          mb(x.transfer),
          x.ttfb != null && 'Primer byte ' + ms(x.ttfb),
          'Inicio ' + time(x.start),
        ]
          .filter(Boolean)
          .join(' · '),
        '',
        i++
      );
  }
  function issues(r) {
    if (r.previous)
      row(
        'Sesión anterior sin cierre limpio',
        time(r.previous.ms),
        'Última fase registrada · ' + prior(r.previous),
        'warn'
      );
    title('Activos · ' + r.active.length);
    if (!r.active.length) note('Sin incidencias activas en esta sesión.');
    for (const e of [...r.active].reverse()) incident(e);
    const resolved = r.incidents.filter((e) => e.resolved != null);
    title('Recuperados · ' + resolved.length);
    for (const e of resolved.reverse()) incident(e);
    if (r.discarded.incidents)
      note('Incidencias anteriores fuera del historial · ' + r.discarded.incidents);
  }
  function paint() {
    if (panel.hidden || document.hidden) return;
    if (content.hidden) {
      const state = log.status;
      if (panel.dataset.state !== state) panel.dataset.state = state;
      const last = log.seconds.at(-1);
      put(
        badge,
        log.active.size
          ? log.active.size + (log.active.size > 1 ? ' avisos' : ' aviso')
          : last?.fps && log.now() - last.end < 2000 && last.phase === log.phase
            ? fps(last.fps)
            : log.phase
      );
      return;
    }
    const state = frozen || log;
    const active = frozen ? frozen.active.length : log.active.size;
    if (panel.dataset.state !== state.status) panel.dataset.state = state.status;
    put(badge, (frozen ? 'Fijado' : status(log)) + ' · ' + time(frozen ? frozen.elapsed : log.now()));
    put(tabs[3], active ? 'Avisos ' + active : 'Avisos');
    if (tab !== lastTab) {
      tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === tab)));
      lastTab = tab;
      parts.clear();
      body.replaceChildren();
      lastEvent = lastNetwork = null;
    }
    if (tab === 1) {
      const seq = state.events.at(-1)?.seq;
      if (seq === lastEvent) return;
      lastEvent = seq;
    }
    if (tab === 2) {
      const busy = frozen ? frozen.pending.length : log.pending.size;
      const key = [state.network.requests, log.lastOperation, state.context.online].join('/');
      if (!frozen && !busy && lastNetwork === key) return;
      lastNetwork = busy || frozen ? null : key;
    }
    const r = frozen || (tab === 1 ? log : log.view(false));
    next = body.firstChild;
    retained = new Map();
    const last = r.seconds.at(-1);
    [overview, activity, network, issues][tab](
      r,
      last && r.elapsed - last.end < 2000 && last.phase === r.phase ? last : null
    );
    while (next) {
      const old = next;
      next = next.nextSibling;
      old.remove();
    }
    parts = retained;
  }
  function display(show, focus = false) {
    if (show && content.hidden) previous = document.activeElement;
    content.hidden = !show;
    panel.classList.toggle('compacta', !show && !log.active.has('arranque.fallo'));
    toggle.setAttribute('aria-expanded', String(show));
    panel.hidden = !show && !pinned && !log.active.has('arranque.fallo');
    if (!show) fix(false);
    else if (!frozen) {
      log.refresh();
      log.onPulse = paint;
    }
    paint();
    if (show && focus) toggle.focus({ preventScroll: true });
    if (!show && previous?.isConnected && !panel.contains(previous))
      previous.focus({ preventScroll: true });
  }
  function fix(on) {
    frozen = on ? log.view() : null;
    log.onPulse = panel.hidden || frozen ? null : paint;
    $('#obsPausa').setAttribute('aria-pressed', String(on));
    $('#obsPausa').textContent = on ? 'En vivo' : 'Fijar';
    $('#obsMarca').disabled = !!on;
  }
  tabs.forEach(
    (b, i) =>
      (b.onclick = () => {
        tab = i;
        body.scrollTop = 0;
        paint();
      })
  );
  toggle.onclick = () => display(content.hidden);
  $('#obsMarca').onclick = () => {
    log.marker();
    tab = 1;
    body.scrollTop = 0;
    paint();
  };
  $('#obsPausa').onclick = () => {
    fix(!frozen);
    paint();
  };
  const report = () => frozen || log.view();
  $('#obsJson').onclick = () => download(report(), 'sesion');
  $('#obsTraza').onclick = () => download(trace(report()), 'traza');
  // Las flechas de la partida siguen funcionando al observar en vivo.
  // Los botones del panel conservan su propio foco y las teclas de activación.
  panel.addEventListener('keydown', (e) => {
    if (['Tab', 'Enter', 'Space'].includes(e.code)) e.stopPropagation();
  });
  return {
    display,
    toggle: () => display(content.hidden, true),
    visible: () => !content.hidden,
    offer() {
      panel.hidden = false;
      if (!frozen) log.onPulse = paint;
      if (content.hidden) tab = 3;
      paint();
    },
  };
}

// El panel es para quien desarrolla y está sólo en español. En la web publicada
// hay que pedirlo con ?observar; en local se abre también con la tecla O.
const local =
  location.protocol === 'file:' ||
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(location.hostname);
if (log && (local || mode)) {
  let panel;
  const get = () => (panel ??= mount());
  log.open = () => get().display(true, true);
  log.offer = () => get().offer();
  addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return;
      const close = e.code === 'Escape' && panel?.visible();
      if (!close && (e.code !== 'KeyO' || e.target.closest?.('input, textarea, select, [contenteditable]')))
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!close && e.shiftKey) {
        const index = log.marker();
        if (document.querySelector('#notice')?.hidden)
          log.app?.message('Marca ' + index + ' en el diagnóstico', 1000);
        return;
      }
      get().toggle();
    },
    true
  );
  if (pinned) get().display(mode === '1');
  else if (log.status === 'error' || log.active.has('arranque.lento')) log.offer();
}
