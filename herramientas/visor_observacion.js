import { detail, guidance, mb, number, prior, renderer, status, time } from '../fuentes/lectura.js';
import { metrics, session } from './sesion.mjs';
import { slowLimit } from '../fuentes/registro.js';

const $ = (s) => document.querySelector(s);
function put(node, value) {
  const text = String(value ?? '—');
  if (node.textContent !== text) node.textContent = text;
}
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
// La ventana del juego puede compartir hilo con el visor. Al recibir una
// lectura se conservan las filas ya pintadas. Una puerta añade una fila,
// incluso cuando la cronología ya tiene los 384 sucesos permitidos.
const tables = new WeakMap();
function table(container, headers, rows, filter = '') {
  const signature = headers.join('/');
  let grid = tables.get(container);
  if (grid?.signature !== signature) {
    const t = element('table');
    const head = t.createTHead().insertRow();
    for (const name of headers) head.append(element('th', name));
    const body = t.createTBody();
    const timeline = container.classList.contains('events');
    // La cronología usa filas con rejilla. Conservar su semántica de tabla
    // incluso en navegadores que la infieren del estilo de presentación.
    if (timeline) {
      t.setAttribute('role', 'table');
      t.tHead.setAttribute('role', 'rowgroup');
      body.setAttribute('role', 'rowgroup');
      head.setAttribute('role', 'row');
      for (const th of head.cells) th.setAttribute('role', 'columnheader');
    }
    grid = { signature, t, body, rows: new Map(), empty: element('p'), timeline };
    tables.set(container, grid);
  }
  const { t, body, empty } = grid;
  const keep = new Map();
  let next = body.firstChild;
  for (const [cells, style, source] of rows) {
    if (filter && !cells.join(' ').toLowerCase().includes(filter)) continue;
    const key = source ?? keep.size;
    let item = grid.rows.get(key);
    if (!item) {
      item = { row: element('tr'), values: [] };
      if (grid.timeline) item.row.setAttribute('role', 'row');
    }
    const { row } = item;
    // Los sucesos, recursos y minutos cerrados son inmutables. En las
    // demás tablas se actualizan únicamente las celdas que han cambiado.
    if (!source || item.values !== cells) {
      if (row.className !== (style || '')) row.className = style || '';
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (i < item.values.length && item.values[i] === cell) continue;
        const td = row.cells[i] ?? row.insertCell();
        if (grid.timeline) td.setAttribute('role', 'cell');
        if (cell instanceof HTMLButtonElement) td.replaceChildren(cell);
        else td.textContent = cell ?? '—';
      }
      item.values = cells;
    }
    if (row !== next) body.insertBefore(row, next);
    else next = row.nextSibling;
    keep.set(key, item);
  }
  while (next) {
    const old = next;
    next = next.nextSibling;
    old.remove();
  }
  grid.rows = keep;
  if (!keep.size) put(empty, filter ? 'Sin coincidencias.' : 'Sin muestras.');
  const child = keep.size ? t : empty;
  if (container.firstChild !== child) container.replaceChildren(child);
}
const formatted = new WeakMap();
function eventRow(e) {
  let row = formatted.get(e);
  if (!row) {
    row = [[time(e.ms), e.phase, e.run || '—', e.code, detail(e.data)], e.level, e];
    formatted.set(e, row);
  }
  return row;
}
let lastList;
function history() {
  const r = current;
  if (!r) return;
  const filter = $('#filter').value.toLowerCase();
  const list = (headers, rows) => table($('#entries'), headers, rows, filter);
  const old = Object.entries(r.discarded).map(([k, v]) => k + ' · ' + v);
  put(
    $('#retention'),
    old.length
      ? 'Fuera del historial reciente · ' + old.join('   /   ')
      : 'Los guiones indican que no hay una medición disponible.'
  );
  const entries = tab === 'events' ? r.events : tab === 'resources' ? r.resources : null;
  if (entries) {
    const last = entries.at(-1);
    if (lastList?.tab === tab && lastList.filter === filter && lastList.last === last) return;
    lastList = { tab, filter, last };
  } else lastList = null;
  if (tab === 'events') {
    list(['Tiempo', 'Fase', 'Bajada', 'Suceso', 'Detalle'], r.events.map(eventRow).reverse());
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
      (phases ? r.phases : r.minutes).map((p, i) => [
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
        '',
        !phases && i < r.minutes.length - 1 ? p : null,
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
          x,
        ])
    );
  }
}
// Conservar el instante al cambiar de métrica, incluso si hay intervalos
// sin datos. El índice de la barra cambia entre dos series de la misma sesión.
const contains = (s, at) => s.start <= at && at < s.end;
const measured = (s, key) => Number.isFinite(s[key]);
let momentList = [];
function moments(r) {
  const picker = $('#moments');
  const issues = new Map([...r.incidents, ...r.active].map((e) => [e.seq, e]));
  const points = [...r.events.filter((e) => e.code === 'marca'), ...issues.values()].sort(
    (a, b) => a.ms - b.ms
  );
  if (
    momentList.length !== points.length ||
    points.some(
      (e, i) =>
        e.seq !== momentList[i].seq ||
        e.ms !== momentList[i].ms ||
        e.code !== momentList[i].code ||
        e.phase !== momentList[i].phase ||
        e.data?.index !== momentList[i].data?.index
    )
  ) {
    picker.replaceChildren(new Option('Marcas e incidencias · ' + points.length, ''));
    for (const e of points) {
      const title = e.code === 'marca' ? 'Marca ' + e.data?.index : guidance(e.code)[0];
      picker.add(new Option([time(e.ms), title, e.phase].join(' · '), String(e.seq)));
    }
  }
  momentList = points;
  picker.hidden = !points.length;
  picker.value = position?.code ? String(position.seq) : '';
  picker.onchange = () => {
    position = points.find((e) => String(e.seq) === picker.value);
    if (!r.seconds.some((s) => contains(s, position?.ms) && measured(s, chosenMetric))) chosenMetric = null;
    chart();
  };
}
let chartWidth;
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
  const describe = (e) => [time(e.ms), e.code, detail(e.data)].filter(Boolean).join(' · ');
  if (!available.length) {
    put($('#near'), position?.code ? describe(position) : '');
    put($('#point'), '');
    put($('#legend'), '');
    slider.oninput = null;
    if (box.firstChild?.nodeName !== 'P') box.replaceChildren(element('p'));
    put(
      box.firstChild,
      'Sin muestras de esta métrica.' + (fps ? ' Los FPS se registran durante el movimiento continuo.' : '')
    );
    return;
  }
  const width = (chartWidth ??= Math.max(286, box.clientWidth)),
    height = 190;
  const value = (s) => (metric === 'heap' || metric === 'bytes' ? s[metric] / 1e6 : s[metric]);
  const peak = Math.max(1, ...available.map((s) => Math.max(value(s), fps ? s.target || 0 : 0)));
  const top = Math.ceil(peak / 5) * 5;
  const start = available[0].start,
    end = available.at(-1).end;
  const x = (t) => 38 + ((t - start) / Math.max(1, end - start)) * (width - 51);
  const y = (v) => height - 23 - (v / top) * (height - 38);
  // El número de nodos del gráfico es constante. Las barras de cada
  // color comparten un trazado, incluso con tres minutos de historial.
  let svg = box.querySelector('svg');
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    box.replaceChildren(svg);
  }
  const attr = (node, key, value) => {
    const text = String(value);
    if (node.getAttribute(key) !== text) node.setAttribute(key, text);
  };
  attr(svg, 'viewBox', '0 0 ' + width + ' ' + height);
  let offset = 0;
  function add(tag, props, text) {
    let node = svg.children[offset++];
    if (!node) {
      node = document.createElementNS(svg.namespaceURI, tag);
      svg.append(node);
    }
    for (const [key, val] of Object.entries(props)) attr(node, key, val);
    if (text) put(node, text);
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
  const px = (value) => Math.round(value * 10) / 10;
  let good = '',
    low = '',
    target = '',
    marks = '';
  for (const s of available) {
    const x1 = x(s.start),
      x2 = x(s.end);
    const warning = fps && s.fps < slowLimit(s.target, r.context.renderer);
    const bar =
      'M' +
      px(x1) +
      ' ' +
      px(y(0)) +
      'v-' +
      px(Math.max(0.5, y(0) - y(value(s)))) +
      'h' +
      px(Math.max(1, x2 - x1 - 1)) +
      'V' +
      px(y(0)) +
      'Z';
    if (warning) low += bar;
    else good += bar;
    if (fps && s.target) target += 'M' + px(x1) + ' ' + px(y(s.target)) + 'H' + px(x2);
  }
  for (const e of r.events)
    if (e.code === 'marca' && e.ms >= start && e.ms <= end) {
      marks += 'M' + px(x(e.ms)) + ' 4V' + px(y(0));
    }
  add('path', { d: good, fill: '#128675' });
  add('path', { d: low, fill: '#e15a29' });
  add('path', { d: target, stroke: '#133e60', 'stroke-width': 2 });
  add('path', { d: marks, stroke: '#fcfcfc', 'stroke-width': 4 });
  add('path', { d: marks, stroke: '#b63e10', 'stroke-width': 2 });
  const cursor = line(0, 9, 0, y(0), '#102e4c', 1.5);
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
    put(
      $('#point'),
      [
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
        .join(' · ')
    );
    const nearby = r.events.filter((e) => e.ms >= s.start && e.ms < s.end);
    const relevant = position?.code
      ? position
      : (nearby.find((e) => e.level === 'error') ??
        nearby.find((e) => e.level === 'warn') ??
        nearby.at(-1));
    const extra = nearby.length > 1 && relevant && contains(s, relevant.ms);
    put(
      $('#near'),
      relevant
        ? describe(relevant) + (extra ? ' · +' + (nearby.length - 1) + ' en este intervalo' : '')
        : ''
    );
    attr(slider, 'aria-valuetext', $('#point').textContent);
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
  put(
    $('#legend'),
    (fps ? threshold : '') +
      'Las líneas verticales naranjas son marcas. Los huecos indican periodos sin muestras.'
  );
}
function diagnostics(r) {
  put(
    $('#issueCount'),
    count(r.active.length, 'aviso') + (r.pending.length ? ' · ' + count(r.pending.length, 'tarea') : '')
  );
  const box = $('#issues');
  let index = 0;
  function note(title, text, cls) {
    let art = box.children[index++];
    if (!art) {
      art = element('article');
      art.append(element('b'), element('small'));
      box.append(art);
    }
    const b = art.firstChild;
    if (b.className !== (cls || '')) b.className = cls || '';
    put(b, title);
    put(art.lastChild, text);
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
  if (!index)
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
  while (box.children.length > index) box.lastChild.remove();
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
function show(r, following = false) {
  if (!r) return;
  if (current?.session !== r.session) {
    position = null;
    if (!r.seconds.some((s) => measured(s, chosenMetric))) chosenMetric = null;
  } else if (r === live && !position?.code) position = null;
  current = r;
  if (!following) {
    $('#session').hidden = $('#save').hidden = false;
    $('#empty').hidden = true;
  }
  put($('#name'), headline(r));
  put($('#build'), [r.edition, 'v' + r.version, r.build, time(r.elapsed)].join(' · '));
  put($('#health'), status(r));
  const state = 'pill ' + r.status;
  if ($('#health').className !== state) $('#health').className = state;
  if ($('#freeze').hidden !== (r !== live)) $('#freeze').hidden = r !== live;
  const m = metrics(r);
  const cards = $('#cards');
  let i = 0;
  for (const [title, v, help] of [
    ['Tiempo hasta jugar', seconds(m.ready), 'Primer dibujo · ' + seconds(r.marks.primerDibujo)],
    ['FPS · ' + m.phase, number(m.fps), count(m.stalls, 'intervalo') + ' ≥ 250 ms'],
    ['Intervalo P95', ms(m.p95), 'En ' + m.phase],
    ['Control → dibujo', ms(m.input), 'P95 · ' + count(r.inputs.sent.n, 'muestra')],
    ['Transferencia', mb(m.bytes), count(r.network.requests, 'recurso observado', 'recursos observados')],
  ]) {
    let card = cards.children[i++];
    if (!card) {
      card = element('div');
      card.append(element('small'), element('strong'), element('span'));
      cards.append(card);
    }
    put(card.children[0], title);
    put(card.children[1], v);
    put(card.children[2], help);
  }
  moments(r);
  chart();
  diagnostics(r);
  if (!following) compare();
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
  chartWidth = null;
  if (current) chart();
});
reports.push(...JSON.parse($('#data').textContent).map(session));
select(reports[0]);

// El visor sólo lee la ventana que ha abierto el operador y únicamente si
// ambas siguen en el mismo origen. Las partidas no hacen POST al servidor.
if (local) {
  $('#server').hidden = $('#liveTip').hidden = $('#live').hidden = false;
  // El visor y el juego son del mismo origen. Las lecturas sólo comparten
  // datos ya cerrados. Al cerrar la ventana, separar también esos objetos
  // para no retener el entorno de la partida y sus recursos gráficos.
  function detach() {
    game = null;
    if (!live) return;
    const selected = current === live;
    const saved = globalThis.structuredClone ? structuredClone(live) : JSON.parse(JSON.stringify(live));
    reports.unshift(saved);
    reports.length = Math.min(reports.length, 12);
    live = null;
    const selectedReport = selected || !reports.includes(current) ? saved : current;
    if (position?.code) position = JSON.parse(JSON.stringify(position));
    select(selectedReport);
  }
  function follow() {
    if (!game || fixed || game.closed) return;
    try {
      const recorder = game.cerlerObserva;
      if (!recorder) return;
      const selected = !live || current === live;
      const fresh = live?.session !== recorder.identity.session;
      // Si el observatorio queda detrás del juego basta con conservar la
      // última lectura. Al volver se pinta en una sola actualización.
      live = recorder.view(selected && !document.hidden);
      if (selected && document.hidden) current = live;
      else if (fresh && selected) select(live);
      else if (selected) show(live, true);
    } catch {
      detach();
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
      detach();
      message('Partida cerrada. La última lectura sigue disponible en esta ventana.');
    }
    follow();
  }
  let scheduled = false;
  const idleUpdate = () => {
    scheduled = false;
    updateGame();
  };
  setInterval(() => {
    if (!game || scheduled) return;
    if (game.closed || document.hidden || !globalThis.requestIdleCallback) updateGame();
    else if (!fixed) {
      scheduled = true;
      requestIdleCallback(idleUpdate, { timeout: 350 });
    }
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && live && current === live) select(live);
  });

  const details = $('#server details');
  let requests, shown;
  function showRequests() {
    if (!details.open || !requests) return;
    const last = requests.at(-1);
    const key = last ? last.at + '/' + last.id : '-';
    if (key === shown) return;
    shown = key;
    table(
      $('#requests'),
      ['N.º', 'Hora UTC', 'Método', 'Recurso', 'HTTP', 'Cabeceras', 'Total', 'Respuesta'],
      requests
        .slice()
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
  }
  details.addEventListener('toggle', showRequests);
  async function server() {
    const data = $('#serverData');
    try {
      if (document.hidden) return;
      const res = await fetch('/__cerler/estado', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw Error();
      const state = await res.json();
      const text = state.ready
        ? 'En servicio'
        : state.reason === 'recompilado'
          ? 'Reinicia el servidor tras recompilar'
          : 'Falta la portada en disco';
      if (data.children.length < 2) data.replaceChildren(element('b'));
      const badge = data.firstChild;
      const cls = 'pill' + (state.ready ? '' : ' error');
      if (badge.className !== cls) badge.className = cls;
      put(badge, text);
      let n = 1;
      for (const item of [
        state.build,
        count(state.completed, 'respuesta'),
        number(state.open, ' en curso'),
        mb(state.bytes),
        count(state.errors, 'error HTTP', 'errores HTTP'),
        count(state.aborted, 'corte'),
        'Bucle P95 · ' + ms(state.loopP95Ms),
        'RAM · ' + mb(state.rss),
      ]) {
        if (!item) continue;
        if (!data.children[n]) data.append(element('span'));
        put(data.children[n++], item);
      }
      while (data.children.length > n) data.lastChild.remove();
      requests = state.recent;
      showRequests();
    } catch {
      data.replaceChildren(element('b', 'Sin conexión con el servidor local', 'pill error'));
    } finally {
      setTimeout(server, 2000);
    }
  }
  server();
}
