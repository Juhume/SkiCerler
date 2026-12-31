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

function graph(r) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 300 60');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const points = r.seconds.filter((s) => s.fps != null && s.end > r.elapsed - 60000);
  const ceiling = Math.max(60, ...points.map((s) => Math.max(s.fps, s.target || 0)));
  const line = (x, y, w, h, color) => {
    const rect = document.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, fill: color }))
      rect.setAttribute(k, v);
    svg.append(rect);
  };
  for (const y of [2, 30, 58]) line(0, y, 300, 0.6, '#accbd54d');
  for (const s of points) {
    const x = 300 - (r.elapsed - s.start) / 200;
    const h = (s.fps / ceiling) * 55;
    line(
      x,
      58 - h,
      Math.max(1, (s.end - s.start) / 200 - 1),
      h,
      s.fps < slowLimit(s.target, r.context.renderer) ? '#ff9067' : '#67ebbc'
    );
  }
  return svg;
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
  let tab = 0,
    frozen,
    previous;
  const place = () => (document.fullscreenElement || document.body).append(panel);
  place();
  document.addEventListener('fullscreenchange', place);
  const title = (text) => body.append(element('h3', text));
  const note = (text) => body.append(element('p', text));
  const row = (name, value, extra, level) => {
    const line = element('div', null, 'line ' + (level || ''));
    const label = element('span', name);
    if (extra) label.append(element('small', extra));
    line.append(label, element('b', value));
    body.append(line);
  };
  function incident(e) {
    const [label, hint] = guidance(e.code);
    const resolved = e.resolved != null;
    const state = resolved ? 'Recuperado en ' + ms(e.resolved - e.ms) : hint;
    row(
      label + (e.count > 1 ? ' × ' + e.count : ''),
      time(e.ms),
      [e.phase, detail(e.data), state].filter(Boolean).join(' · '),
      resolved ? '' : e.level
    );
  }
  function overview(r, last) {
    const c = r.context;
    const grid = element('div', null, 'grid');
    for (const [key, value] of [
      ['FPS recientes', last?.fps],
      ['P95 · ms', last?.p95],
      ['CPU P95 · ms', last?.cpu],
    ]) {
      const field = element('div');
      field.append(element('strong', number(value)), element('small', key));
      grid.append(field);
    }
    body.append(grid);
    if (r.seconds.some((s) => s.fps != null && s.end > r.elapsed - 60000)) {
      body.append(graph(r));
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
      const label =
        e.code === 'fase' ? '→ ' + e.phase : e.code === 'marca' ? '◆ Marca ' + e.data.index : e.code;
      row(
        label,
        time(e.ms),
        [e.data?.from ?? e.phase, detail(e.data)].filter(Boolean).join(' · '),
        e.level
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
    for (const op of r.pending) row(op.code, ms(op.duration), detail(op.data));
    title('Operaciones · tiempo máximo');
    for (const [name, op] of Object.entries(r.operations))
      row(
        name,
        ms(op.max),
        op.n + ' en total · ' + op.failed + ' fallidas · ' + op.cancelled + ' canceladas'
      );
    title('Recursos recientes');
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
          .join(' · ')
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
      panel.dataset.state = log.status;
      const last = log.seconds.at(-1);
      $('#obsAbrir b').textContent = log.active.size
        ? log.active.size + (log.active.size > 1 ? ' avisos' : ' aviso')
        : last?.fps && log.now() - last.end < 2000 && last.phase === log.phase
          ? fps(last.fps)
          : log.phase;
      return;
    }
    const r = frozen || log.view();
    panel.dataset.state = r.status;
    $('#obsAbrir b').textContent = (frozen ? 'Fijado' : status(r)) + ' · ' + time(r.elapsed);
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === tab)));
    tabs[3].textContent = r.active.length ? 'Avisos ' + r.active.length : 'Avisos';
    body.replaceChildren();
    const last = r.seconds.at(-1);
    [overview, activity, network, issues][tab](
      r,
      last && r.elapsed - last.end < 2000 && last.phase === r.phase ? last : null
    );
    $('.note').textContent = 'Sólo local · v' + r.version + ' · ' + r.edition + ' · ' + r.build;
  }
  function display(show, focus = false) {
    if (show && content.hidden) previous = document.activeElement;
    content.hidden = !show;
    panel.classList.toggle('compacta', !show && !log.active.has('arranque.fallo'));
    toggle.setAttribute('aria-expanded', String(show));
    panel.hidden = !show && !pinned && !log.active.has('arranque.fallo');
    if (!show) fix(false);
    paint();
    if (show && focus) toggle.focus({ preventScroll: true });
    if (!show && previous?.isConnected && !panel.contains(previous))
      previous.focus({ preventScroll: true });
  }
  function fix(on) {
    frozen = on ? log.snapshot() : null;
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
  $('#obsJson').onclick = () => download(frozen || log.snapshot(), 'sesion');
  $('#obsTraza').onclick = () => download(trace(frozen || log.snapshot()), 'traza');
  // Las flechas de la partida siguen funcionando al observar en vivo.
  // Los botones del panel conservan su propio foco y las teclas de activación.
  panel.addEventListener('keydown', (e) => {
    if (['Tab', 'Enter', 'Space'].includes(e.code)) e.stopPropagation();
  });
  setInterval(() => {
    if (!frozen) paint();
  }, 1000);
  return {
    display,
    toggle: () => display(content.hidden, true),
    visible: () => !content.hidden,
    offer() {
      panel.hidden = false;
      if (content.hidden) tab = 3;
      paint();
    },
  };
}

if (log) {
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
