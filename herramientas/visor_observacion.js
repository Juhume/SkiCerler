import { detail, guidance, mb, number, prior, renderer, status, time } from '../fuentes/lectura.js';
import { metrics, session } from './sesion.mjs';
import { slowLimit } from '../fuentes/registro.js';

const $ = (s) => document.querySelector(s);
const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const ms = (n) => number(n, ' ms');
const count = (n, one, many = one + 's') => number(n) + ' ' + (n === 1 ? one : many);
const seconds = (n) => (n == null ? '—' : number(n / 1000, ' s'));
const reports = [];
let current,
  tab = 'events',
  position,
  chosenMetric,
  game,
  live,
  fixed = false;
const local = location.protocol === 'http:' && location.pathname === '/__cerler/';
const headline = (r) => [r.context.course, r.context.mode, r.phase].filter(Boolean).join(' · ');
const label = (r) =>
  [r.session.slice(0, 6), r.context.course, renderer(r.context) ?? r.phase, time(r.elapsed)]
    .filter(Boolean)
    .join(' · ');
function message(text) {
  $('#message').textContent = text || '';
  $('#message').hidden = !text;
}
function table(container, headers, rows, filter = '') {
  const t = element('table');
  const head = t.createTHead().insertRow();
  for (const name of headers) head.append(element('th', name));
  const body = t.createTBody();
  for (const [cells, style] of rows) {
    if (filter && !cells.join(' ').toLowerCase().includes(filter)) continue;
    const row = body.insertRow();
    if (style) row.className = style;
    for (const cell of cells) {
      const td = row.insertCell();
      if (cell instanceof HTMLButtonElement) td.append(cell);
      else td.textContent = cell ?? '—';
    }
  }
  container.replaceChildren(
    body.rows.length ? t : element('p', filter ? 'Sin coincidencias.' : 'Sin muestras.')
  );
}
function history() {
  const r = current;
  if (!r) return;
  const list = (headers, rows) => table($('#entries'), headers, rows, $('#filter').value.toLowerCase());
  if (tab === 'events') {
    list(
      ['Tiempo', 'Fase', 'Bajada', 'Suceso', 'Detalle'],
      [...r.events]
        .reverse()
        .map((e) => [[time(e.ms), e.phase, e.run || '—', e.code, detail(e.data)], e.level])
    );
  }
  if (tab === 'marks') {
    const names = {
      cabecera: 'Inicio del registro',
      precarga: 'Precarga de la estación',
      contenido: 'Primer contenido visible',
      datos: 'Lectura de datos',
      datosListos: 'Datos listos',
      texturas: 'Carga de texturas',
      estacion: 'Preparación de la estación',
      dibujo: 'Preparación del dibujo',
      primerDibujo: 'Primera imagen',
      llegada: 'Llegada a la montaña',
      listo: 'Juego listo',
      visible: 'Salida de la pantalla de carga',
      primeraSalida: 'Primera salida',
      primerControl: 'Primer control en marcha',
      central: 'Relieve central',
      valle: 'Valle completo',
    };
    const marks = Object.entries(r.marks).sort((a, b) => a[1] - b[1]);
    list(
      ['Hito', 'Desde el inicio', 'Desde el anterior', 'Código'],
      marks.map(([key, at], i) => [
        [Object.hasOwn(names, key) ? names[key] : key, ms(at), i ? ms(at - marks[i - 1][1]) : '—', key],
      ])
    );
  }
  if (tab === 'operations') {
    const rows = Object.entries(r.operations).sort((a, b) => b[1].total - a[1].total);
    list(
      ['Operación', 'Terminadas', 'Con fallo', 'Canceladas', 'Media', 'Máximo', 'Tiempo acumulado'],
      rows.map(([code, v]) => [
        [code, v.n, v.failed, v.cancelled, ms(v.total / v.n), ms(v.max), ms(v.total)],
        v.failed ? 'warn' : '',
      ])
    );
  }
  if (tab === 'phases' || tab === 'minutes') {
    const phases = tab === 'phases';
    list(
      [
        phases ? 'Fase' : 'Desde',
        'Duración',
        'Dibujos',
        'FPS',
        'P50',
        'P95',
        'P99',
        'Entre envíos P95',
        'CPU P95',
        'Dibujo P95',
        '≥ 250 ms',
      ],
      (phases ? r.phases : r.minutes).map((p) => [
        [
          phases ? p.key : time(p.start),
          seconds(phases ? p.ms : p.end - p.start),
          p.draws,
          number(p.fps),
          ms(p.interval.p50),
          ms(p.interval.p95),
          ms(p.interval.p99),
          ms(p.submission?.p95),
          ms(p.cpu.p95),
          ms(p.render.p95),
          p.stalls,
        ],
      ])
    );
  }
  if (tab === 'resources') {
    list(
      [
        'Petición',
        'Recurso',
        'HTTP',
        'Inicio',
        'Cabeceras del servidor',
        'Primer byte',
        'Total',
        'Transferencia',
      ],
      [...r.resources]
        .sort((a, b) => b.duration - a.duration)
        .map((x) => [
          [
            x.request,
            x.name,
            x.status,
            time(x.start),
            ms(x.server),
            ms(x.ttfb),
            ms(x.duration),
            x.transfer == null ? '—' : x.transfer.toLocaleString('es') + ' B',
          ],
          x.status >= 400 ? 'error' : '',
        ])
    );
  }
  const old = Object.entries(r.discarded).map(([k, v]) => k + ' · ' + v);
  $('#retention').textContent = old.length
    ? 'Fuera del historial reciente · ' + old.join('   /   ')
    : 'Los guiones indican que no hay una medición disponible.';
}
// Conservar el instante al cambiar de métrica, incluso si hay intervalos
// sin datos. El índice de la barra cambia entre dos series de la misma sesión.
const contains = (s, at) => s.start <= at && at < s.end;
const measured = (s, key) => Number.isFinite(s[key]);
function moments(r) {
  const picker = $('#moments');
  const issues = new Map([...r.incidents, ...r.active].map((e) => [e.seq, e]));
  const points = [...r.events.filter((e) => e.code === 'marca'), ...issues.values()].sort(
    (a, b) => a.ms - b.ms
  );
  picker.hidden = !points.length;
  picker.replaceChildren(new Option('Marcas e incidencias · ' + points.length, ''));
  for (const e of points) {
    const title = e.code === 'marca' ? 'Marca ' + e.data?.index : guidance(e.code)[0];
    picker.add(new Option([time(e.ms), title, e.phase].join(' · '), String(e.seq)));
  }
  picker.value = position?.code ? String(position.seq) : '';
  picker.onchange = () => {
    position = points.find((e) => String(e.seq) === picker.value);
    if (!r.seconds.some((s) => contains(s, position?.ms) && measured(s, chosenMetric))) chosenMetric = null;
    chart();
  };
}
function chart() {
  const r = current;
  const sample = position?.code && r.seconds.find((s) => contains(s, position.ms));
  const candidates = sample ? [sample] : r.seconds;
  const metric =
    chosenMetric ??
    ['fps', 'bytes', 'tasks', 'cpu', 'heap', 'blocks'].find((key) =>
      candidates.some((s) => measured(s, key))
    ) ??
    'fps';
  $('#metric').value = metric;
  const box = $('#chart');
  const fps = metric === 'fps';
  const unit =
    { fps: ' FPS', heap: ' MB', bytes: ' MB', tasks: ' tareas', kmh: ' km/h', blocks: ' bloques' }[
      metric
    ] ?? ' ms';
  const available = r.seconds.filter((s) => measured(s, metric));
  const slider = $('#cursor');
  slider.hidden = !available.length;
  box.replaceChildren();
  $('#point').textContent = $('#legend').textContent = '';
  const describe = (e) => [time(e.ms), e.code, detail(e.data)].filter(Boolean).join(' · ');
  $('#near').textContent = position?.code ? describe(position) : '';
  if (!available.length) {
    box.append(
      element(
        'p',
        'Sin muestras de esta métrica.' +
          (fps ? ' Los FPS se registran durante el movimiento continuo.' : '')
      )
    );
    return;
  }
  const width = Math.max(286, box.clientWidth),
    height = 190;
  const value = (s) => (metric === 'heap' || metric === 'bytes' ? s[metric] / 1e6 : s[metric]);
  const peak = Math.max(1, ...available.map((s) => Math.max(value(s), fps ? s.target || 0 : 0)));
  const top = Math.ceil(peak / 5) * 5;
  const start = available[0].start,
    end = available.at(-1).end;
  const x = (t) => 38 + ((t - start) / Math.max(1, end - start)) * (width - 51);
  const y = (v) => height - 23 - (v / top) * (height - 38);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('aria-hidden', 'true');
  function add(tag, props, text) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, val] of Object.entries(props)) node.setAttribute(key, val);
    if (text) node.textContent = text;
    svg.append(node);
    return node;
  }
  const line = (x1, y1, x2, y2, stroke, weight = 1) =>
    add('line', { x1, y1, x2, y2, stroke, 'stroke-width': weight });
  const caption = (x, y, text, anchor) =>
    add(
      'text',
      { x, y, fill: '#45647b', 'font-size': 11, 'font-family': 'Mono', 'text-anchor': anchor },
      text
    );
  for (const v of [0, top / 2, top]) {
    line(38, y(v), width - 12, y(v), '#d9e7ee');
    caption(33, y(v) + 4, number(v), 'end');
  }
  caption(38, height - 3, time(start), 'start');
  caption(width - 12, height - 3, time(end), 'end');
  for (const s of available) {
    const x1 = x(s.start),
      x2 = x(s.end);
    const warning = fps && s.fps < slowLimit(s.target, r.context.renderer);
    add('rect', {
      x: x1,
      y: y(value(s)),
      width: Math.max(1, x2 - x1 - 1),
      height: Math.max(0.5, y(0) - y(value(s))),
      fill: warning ? '#e15a29' : '#128675',
    });
    if (fps && s.target) line(x1, y(s.target), x2, y(s.target), '#133e60', 2);
  }
  for (const e of r.events)
    if (e.code === 'marca' && e.ms >= start && e.ms <= end) {
      line(x(e.ms), 4, x(e.ms), y(0), '#fcfcfc', 4);
      line(x(e.ms), 4, x(e.ms), y(0), '#b63e10', 2);
    }
  const cursor = line(0, 9, 0, y(0), '#102e4c', 1.5);
  box.append(svg);
  slider.max = available.length - 1;
  let index = available.length - 1;
  if (position) {
    const at = position.ms;
    const distance = (s) => Math.max(s.start - at, 0, at - s.end);
    index = available.findIndex((s) => contains(s, at));
    if (index < 0)
      index = available.reduce((best, s, i) => (distance(s) < distance(available[best]) ? i : best), 0);
  }
  slider.value = index;
  function show() {
    const s = available[slider.valueAsNumber];
    const px = x((s.start + s.end) / 2);
    cursor.setAttribute('x1', px);
    cursor.setAttribute('x2', px);
    $('#point').textContent = [
      position && !contains(s, position.ms) && 'Muestra más cercana',
      time(s.end),
      s.phase,
      s.run ? 'n.º ' + s.run : '',
      s.course,
      s.leg != null && 'tramo ' + (s.leg + 1),
      s.camera,
      s.clock != null && number(s.clock, ' s'),
      s.meters != null && number(s.meters, ' m'),
      number(value(s), unit),
      s.target && fps ? 'objetivo ' + s.target : '',
      s.cpu != null && metric !== 'cpu' && 'CPU ' + ms(s.cpu),
      s.render != null && metric !== 'render' && 'dibujo ' + ms(s.render),
    ]
      .filter(Boolean)
      .join(' · ');
    const nearby = r.events.filter((e) => e.ms >= s.start && e.ms < s.end);
    const relevant = position?.code
      ? position
      : (nearby.find((e) => e.level === 'error') ??
        nearby.find((e) => e.level === 'warn') ??
        nearby.at(-1));
    const extra = nearby.length > 1 && relevant && contains(s, relevant.ms);
    $('#near').textContent = relevant
      ? describe(relevant) + (extra ? ' · +' + (nearby.length - 1) + ' en este intervalo' : '')
      : '';
    slider.setAttribute('aria-valuetext', $('#point').textContent);
  }
  slider.oninput = () => {
    const s = available[slider.valueAsNumber];
    position = { ms: (s.start + s.end) / 2 };
    $('#moments').value = '';
    show();
  };
  svg.onpointermove = svg.onpointerdown = (e) => {
    const b = svg.getBoundingClientRect();
    const px = ((e.clientX - b.left) * width) / b.width;
    const pos = available.findIndex((s) => x(s.end) >= px);
    slider.value = pos < 0 ? slider.max : pos;
    slider.oninput();
  };
  show();
  const threshold =
    r.context.renderer === 'CPU'
      ? 'Naranja · menos de 15 FPS. '
      : 'Azul · objetivo de FPS. Naranja · menos del 70 % del objetivo. ';
  $('#legend').textContent =
    (fps ? threshold : '') +
    'Las líneas verticales naranjas son marcas. Los huecos indican periodos sin muestras.';
}
function diagnostics(r) {
  $('#issueCount').textContent =
    count(r.active.length, 'aviso') + (r.pending.length ? ' · ' + count(r.pending.length, 'tarea') : '');
  const box = $('#issues');
  box.replaceChildren();
  function note(title, text, cls) {
    const art = element('article');
    art.append(element('b', title, cls), element('small', text));
    box.append(art);
  }
  if (r.previous)
    note('Carga anterior sin cierre limpio', prior(r.previous) + ' · ' + time(r.previous.ms), 'warn');
  for (const e of [...r.active].reverse()) {
    const [title, help] = guidance(e.code);
    note(
      title + (e.count > 1 ? ' × ' + e.count : ''),
      [time(e.ms), e.phase, detail(e.data), e.source, help].filter(Boolean).join(' · '),
      e.level
    );
  }
  for (const op of r.pending)
    note('En curso · ' + op.code, [detail(op.data), ms(op.duration)].filter(Boolean).join(' · '));
  for (const e of [...r.incidents].reverse())
    if (e.resolved != null)
      note(
        'Recuperado · ' + guidance(e.code)[0],
        [time(e.ms), ms(e.resolved - e.ms), detail(e.data), e.source].filter(Boolean).join(' · ')
      );
  if (!box.childNodes.length)
    note(
      'Sin incidencias registradas',
      'El registro no ha detectado fallos ni hay operaciones pendientes.'
    );
  const c = r.context;
  if (c.renderer)
    note(
      'Escena · ' + renderer(c),
      [
        c.quality,
        c.width && c.width + ' × ' + c.height,
        c.terrain,
        number(c.tiles, ' teselas'),
        c.wasm ? 'WASM ' + mb(c.wasm) : number(c.textures, ' texturas'),
      ]
        .filter(Boolean)
        .join(' · ')
    );
  if (r.longTasks)
    note(
      'Hilo principal',
      count(r.longTasks.n, 'tarea larga', 'tareas largas') + ' · máxima de ' + ms(r.longTasks.max)
    );
}
function compare() {
  $('#comparison').hidden = reports.length < 2;
  if (reports.length < 2) return;
  table(
    $('#comparison .scroll'),
    [
      'Sesión',
      'Compilación',
      'Escena',
      'Motor',
      'Medida',
      'Jugable',
      'FPS',
      'P95',
      'Control P95',
      'Transferencia',
      'Avisos',
    ],
    reports.map((r) => {
      const m = metrics(r);
      const link = element('button', r.session.slice(0, 6), 'pick');
      link.setAttribute('aria-label', 'Abrir sesión ' + label(r));
      link.onclick = () => {
        select(r);
        $('#sessions').focus();
      };
      return [
        [
          link,
          r.build,
          r.context.course ?? r.phase,
          renderer(r.context),
          m.phase,
          ms(m.ready),
          number(m.fps),
          ms(m.p95),
          ms(m.input),
          mb(m.bytes),
          m.active,
        ],
        r === current ? 'selected' : '',
      ];
    })
  );
}
function show(r) {
  if (!r) return;
  if (current?.session !== r.session) {
    position = null;
    if (!r.seconds.some((s) => measured(s, chosenMetric))) chosenMetric = null;
  } else if (r === live && !position?.code) position = null;
  current = r;
  $('#session').hidden = $('#save').hidden = false;
  $('#empty').hidden = true;
  $('#name').textContent = headline(r);
  $('#build').textContent = [r.edition, 'v' + r.version, r.build, time(r.elapsed)].join(' · ');
  $('#health').textContent = status(r);
  $('#health').className = 'pill ' + r.status;
  $('#freeze').hidden = r !== live;
  const m = metrics(r);
  const cards = $('#cards');
  cards.replaceChildren();
  for (const [title, v, help] of [
    ['Tiempo hasta jugar', seconds(m.ready), 'Primer dibujo · ' + seconds(r.marks.primerDibujo)],
    ['FPS · ' + m.phase, number(m.fps), count(m.stalls, 'intervalo') + ' ≥ 250 ms'],
    ['Intervalo P95', ms(m.p95), 'En ' + m.phase],
    ['Control → dibujo', ms(m.input), 'P95 · ' + count(r.inputs.sent.n, 'muestra')],
    ['Transferencia', mb(m.bytes), count(r.network.requests, 'recurso observado', 'recursos observados')],
  ]) {
    const card = element('div');
    card.append(element('small', title), element('strong', v), element('span', help));
    cards.append(card);
  }
  moments(r);
  chart();
  diagnostics(r);
  compare();
  history();
}
function select(r) {
  const picker = $('#sessions');
  picker.replaceChildren();
  if (live) picker.add(new Option('En directo · ' + live.session.slice(0, 6), 'live'));
  reports.forEach((v, i) => picker.add(new Option(label(v), String(i))));
  picker.value = r === live ? 'live' : String(reports.indexOf(r));
  picker.hidden = picker.options.length < 2;
  show(r);
}
async function load(files) {
  try {
    if (files.length > 12) throw Error('Selecciona hasta 12 sesiones por vez.');
    const incoming = [];
    for (const file of files) {
      if (file.size > 16 * 1024 * 1024) throw Error('El límite por informe es 16 MiB.');
      incoming.push(session(JSON.parse(await file.text())));
    }
    message('');
    reports.push(...incoming);
    if (reports.length > 12) reports.splice(0, reports.length - 12);
    select(incoming[0]);
  } catch (e) {
    message(
      'No se pudo leer el informe. ' +
        (e instanceof SyntaxError ? 'Comprueba que sea un JSON válido.' : e.message)
    );
  }
}
$('#open').onclick = () => $('#files').click();
$('#files').onchange = async (e) => {
  await load(e.target.files);
  e.target.value = '';
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  load(e.dataTransfer.files);
};
$('#sessions').onchange = (e) => show(e.target.value === 'live' ? live : reports[e.target.value]);
$('#metric').onchange = (e) => {
  chosenMetric = e.target.value;
  chart();
};
$('#filter').oninput = history;
for (const b of document.querySelectorAll('nav button'))
  b.onclick = () => {
    tab = b.dataset.tab;
    $('#entries').className = 'scroll ' + tab;
    for (const other of document.querySelectorAll('nav button'))
      other.setAttribute('aria-pressed', String(b === other));
    $('#filter').value = '';
    history();
  };
$('nav button').click();
$('#save').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(current)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cerler-sesion-' + current.session + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
window.addEventListener('resize', () => {
  if (current) chart();
});
reports.push(...JSON.parse($('#data').textContent).map(session));
select(reports[0]);

// El visor sólo lee la ventana que ha abierto el operador y únicamente si
// ambas siguen en el mismo origen. Las partidas no hacen POST al servidor.
if (local) {
  $('#server').hidden = $('#liveTip').hidden = $('#live').hidden = false;
  function follow() {
    if (!game || fixed || game.closed) return;
    try {
      const recorder = game.cerlerObserva;
      if (!recorder) return;
      const selected = !live || current === live;
      const fresh = live?.session !== recorder.identity.session;
      live = recorder.snapshot();
      if (fresh && selected) select(live);
      else if (selected) show(live);
    } catch {
      game = null;
      message('La ventana ha dejado de estar disponible. Se conserva la última lectura.');
    }
  }
  $('#live').onclick = () => {
    if (game && !game.closed) {
      if (live) select(live);
      game.focus();
      return;
    }
    game = window.open('/', '_blank', 'popup,width=1080,height=760');
    if (!game) return message('Permite abrir la ventana del juego para seguir la partida.');
    fixed = false;
    live = null;
    $('#freeze').textContent = 'Fijar lectura';
    message('');
  };
  $('#freeze').onclick = () => {
    fixed = !fixed;
    $('#freeze').textContent = fixed ? 'Reanudar lectura' : 'Fijar lectura';
    follow();
  };
  function updateGame() {
    if (game?.closed) {
      game = null;
      if (live) {
        const selected = current === live;
        reports.unshift(live);
        reports.length = Math.min(reports.length, 12);
        live = null;
        select(selected ? reports[0] : current);
      }
      message('Partida cerrada. La última lectura sigue disponible en esta ventana.');
    }
    follow();
  }
  setInterval(updateGame, 1000);

  async function server() {
    const data = $('#serverData');
    try {
      const res = await fetch('/__cerler/estado', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw Error();
      const state = await res.json();
      const text = state.ready
        ? 'En servicio'
        : state.reason === 'recompilado'
          ? 'Reinicia el servidor tras recompilar'
          : 'Falta la portada en disco';
      data.replaceChildren(element('b', text, 'pill' + (state.ready ? '' : ' error')));
      for (const item of [
        state.build,
        count(state.completed, 'respuesta'),
        number(state.open, ' en curso'),
        mb(state.bytes),
        count(state.errors, 'error HTTP', 'errores HTTP'),
        count(state.aborted, 'corte'),
        'Bucle P95 · ' + ms(state.loopP95Ms),
        'RAM · ' + mb(state.rss),
      ])
        if (item) data.append(element('span', item));
      table(
        $('#requests'),
        ['N.º', 'Hora UTC', 'Método', 'Recurso', 'HTTP', 'Cabeceras', 'Total', 'Respuesta'],
        state.recent
          .reverse()
          .map((x) => [
            [
              x.id,
              x.at.slice(11, 23),
              x.method,
              x.resource || x.route,
              x.status || 'corte',
              ms(x.headerMs),
              ms(x.durationMs),
              x.bytes + ' B',
            ],
            !x.status || x.status >= 400 ? 'error' : '',
          ])
      );
    } catch {
      data.replaceChildren(element('b', 'Sin conexión con el servidor local', 'pill error'));
    } finally {
      setTimeout(server, 2000);
    }
  }
  server();
}
