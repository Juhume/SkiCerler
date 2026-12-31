// Vocabulario compartido por el panel, el informe local y la consola.
// El panel cerrado no necesita crear los textos de ayuda ni sus listas.
const messages = () => ({
  'arranque.fallo': [
    'Arranque interrumpido',
    'Mira la última fase y el recurso que falló. Guarda el informe antes de reintentar.',
  ],
  'arranque.lento': [
    'El juego aún no está listo',
    'Comprueba los trabajos pendientes y las últimas transferencias.',
  ],
  'grafica.perdida': [
    'Se perdió el contexto WebGL',
    'Espera a que vuelva la imagen. Si se repite, abre el modo compatible.',
  ],
  'imagen.detenida': [
    'Sin dibujos durante la marcha',
    'Comprueba el estado de WebGL y los errores de la página.',
  ],
  'cadencia.baja': [
    'Cadencia baja sostenida',
    'Compara el tiempo de CPU con el de dibujo y revisa los cambios de calidad.',
  ],
  'red.sinConexion': ['Navegador sin conexión', 'Las zonas ya descargadas pueden seguir disponibles.'],
  'carga.lenta': [
    'Carga de más de 10 s',
    'Consulta el recurso pendiente y la duración de la transferencia.',
  ],
  'guardado.lectura': [
    'No se pudo leer un guardado',
    'Comprueba los permisos del navegador y la categoría afectada.',
  ],
  'guardado.escritura': [
    'No se pudo guardar',
    'Los cambios pueden perderse al cerrar. Comprueba el espacio y los permisos.',
  ],
  'pagina.error': [
    'Excepción de JavaScript',
    'Conserva el identificador de compilación y la posición del error.',
  ],
  'promesa.error': [
    'Operación sin gestionar',
    'Revisa las acciones y descargas inmediatamente anteriores.',
  ],
  'paquete.fallo': [
    'Paquete no disponible',
    'Comprueba el estado HTTP y si el fallo ocurrió al leer los datos.',
  ],
  'wasm.fallo': ['Falló el motor de CPU', 'Comprueba si el navegador permite compilar WebAssembly.'],
  'panoramica.fallo': ['Vista panorámica no disponible', 'El mapa con el norte arriba sigue disponible.'],
  'jornada.fallo': ['Falló la preparación de la bajada', 'Comprueba la nieve y vuelve a elegir la salida.'],
  'montana.fallo': [
    'Fallo en Montaña libre',
    'Consulta las operaciones de relieve y nieve antes de reintentar.',
  ],
  'travesia.fallo': [
    'Travesía interrumpida',
    'Comprueba el tramo y los recursos que fallaron al cambiar de plano.',
  ],
  'recurso.fallo': [
    'Recurso no disponible',
    'Busca el archivo en la sección de red y comprueba su respuesta.',
  ],
  'relieve.fallo': ['Relieve incompleto', 'Se conserva el detalle anterior. Vuelve a entrar en la zona.'],
  'nieve.fallo': ['Nieve no disponible', 'Vuelve a elegir la salida tras comprobar la conexión.'],
  'tesela.fallo': ['Falta una tesela', 'Comprueba el archivo de la carpeta terreno.'],
  'imagen.fallo': ['No se pudo abrir una imagen', 'Comprueba la textura indicada y la memoria disponible.'],
  'vestuario.fallo': ['Falta una lámina del vestuario', 'El juego intenta reconstruir las miniaturas.'],
  'audio.inicio': ['Audio no disponible', 'Prueba a activar el sonido con un toque.'],
  'audio.travesia': [
    'Reproducción interrumpida',
    'Comprueba el recurso de audio y los permisos de reproducción.',
  ],
});
let advice;
export function guidance(code) {
  advice ??= messages();
  return Object.hasOwn(advice, code)
    ? advice[code]
    : [code, 'Revisa los sucesos cercanos y comprueba si se recuperó.'];
}
export const number = (v, suffix = '') =>
  Number.isFinite(v) ? String(Math.round(v * 10) / 10).replace('.', ',') + suffix : '—';
export const mb = (v) => number(v == null ? null : v / 1e6, ' MB');
export const renderer = (c) =>
  c.renderer === 'WebGL 2' && c.reason === 'emulado' ? 'WebGL 2 emulado' : c.renderer;
export const prior = (p) =>
  [p.step ?? p.phase, p.resource, p.status && 'HTTP ' + p.status, p.build].filter(Boolean).join(' · ');
export const time = (ms) =>
  Math.floor(ms / 60000) +
  '∶' +
  String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
  ',' +
  (Math.floor(ms / 100) % 10);
export const status = (r) =>
  r.status === 'ok' ? 'Sin avisos' : r.status === 'error' ? 'Error' : 'Atención';

let labels;
export function detail(data) {
  if (!data) return '';
  const main = ['resource', 'name', 'course', 'key', 'code', 'step', 'error', 'reason', 'category'];
  labels ??= {
    status: 'HTTP',
    width: 'ancho',
    height: 'alto',
    target: 'objetivo',
    quality: 'calidad',
    view: 'vista',
    camera: 'cámara',
    light: 'luz',
    path: 'trazado',
    to: 'destino',
    task: 'tarea',
    surface: 'nieve',
    mode: 'modo',
    free: 'libre',
    restart: 'reinicio',
    cached: 'en memoria',
    reason: 'motivo',
    count: 'total',
    issue: 'aviso',
    practice: 'práctica',
    cpu: 'CPU',
    render: 'dibujo',
    gap: 'intervalo',
    fallback: 'alternativa',
    line: 'línea',
    column: 'columna',
    gate: 'puerta',
    passed: 'paso',
    clock: 's',
    meters: 'm',
    level: 'nivel',
    operation: 'operación',
    bytes: 'bytes',
    leg: 'tramo',
    lift: 'remonte',
    recovered: 'recolocaciones',
    submission: 'entre envíos',
    enabled: 'activo',
    split: 'parcial',
    penalty: 'penalización',
    cause: 'causa',
    kmh: 'km/h',
    index: 'n.º',
  };
  return Object.entries(data)
    .filter(([k, v]) => !['id', 'start', 'originRun', 'from', 'preload'].includes(k) && v != null)
    .map(([k, v]) =>
      k === 'duration'
        ? number(v, ' ms')
        : main.includes(k)
          ? v
          : (labels[k] ?? k) +
            ' ' +
            (typeof v === 'number'
              ? String(k === 'leg' ? v + 1 : v).replace('.', ',')
              : v === true
                ? 'sí'
                : v === false
                  ? 'no'
                  : v)
    )
    .join(' · ');
}

// El formato de eventos de traza usa microsegundos desde la navegación.
// Los tramos solapados llevan carriles distintos para que se puedan inspeccionar.
export function trace(r) {
  const events = [];
  const lane = (tid, name) =>
    events.push({ pid: 1, tid, name: 'thread_name', ph: 'M', ts: 0, args: { name } });
  events.push({
    pid: 1,
    tid: 1,
    name: 'process_name',
    ph: 'M',
    ts: 0,
    args: { name: 'Cerler · ' + r.build + ' · ' + r.session },
  });
  ['Hitos', 'Fases', 'Sucesos', 'Mediciones'].forEach((name, i) => lane(i + 1, name));
  const us = (ms) => Math.round(ms * 1000);
  const push = (tid, name, ts, duration, args) =>
    events.push({
      pid: 1,
      tid,
      name,
      ts: us(ts),
      args,
      ...(duration > 0 ? { ph: 'X', dur: us(duration) } : { ph: 'i', s: 't' }),
    });
  const ends = [];
  function interval(name, start, duration, args) {
    let i = ends.findIndex((end) => end <= start);
    if (i < 0) {
      i = ends.length;
      lane(10 + i, 'Operaciones y red · ' + (i + 1));
    }
    ends[i] = start + duration;
    push(10 + i, name, start, duration, args);
  }
  for (const [name, ts] of Object.entries(r.marks)) push(1, name, ts, 0, {});
  const spans = [];
  for (const e of r.events) {
    const data = e.data;
    const args = { ...data, seq: e.seq, phase: e.phase, run: e.run, level: e.level };
    if (e.code === 'hito') continue;
    if (e.code === 'fase') push(2, data.from, Math.max(0, e.ms - data.duration), data.duration, args);
    else if (data?.duration != null && data.start != null)
      spans.push({ name: e.code, start: data.start, duration: data.duration, args });
    else push(3, e.code, e.ms, 0, args);
  }
  if (r.entered != null) push(2, r.phase, r.entered, r.elapsed - r.entered, { pending: true, run: r.run });
  for (const op of r.pending)
    spans.push({
      ...op,
      name: op.code,
      args: { ...op.data, id: op.id, phase: op.phase, run: op.run, pending: true },
    });
  for (const row of r.resources) spans.push({ ...row, name: 'Red · ' + row.name, args: { ...row } });
  for (const row of spans.sort((a, b) => a.start - b.start))
    interval(row.name, row.start, row.duration, row.args);
  for (const s of r.seconds) {
    for (const [name, value] of [
      ['FPS', s.fps],
      ['Objetivo (FPS)', s.target],
      ['Intervalo P95 (ms)', s.p95],
      ['Entre envíos P95 (ms)', s.submission],
      ['CPU P95 (ms)', s.cpu],
      ['Dibujo P95 (ms)', s.render],
      ['Control P95 (ms)', s.control],
      ['Heap JS (MB)', s.heap == null ? null : s.heap / 1e6],
      ['Transferencia (B)', s.bytes],
      ['Tareas largas', s.tasks],
      ['Velocidad (km/h)', s.kmh],
      ['Teselas', s.tiles],
      ['Bloques', s.blocks],
    ])
      if (value != null) events.push({ pid: 1, tid: 4, name, ts: us(s.end), ph: 'C', args: { value } });
  }
  return { traceEvents: events.sort((a, b) => a.ts - b.ts), displayTimeUnit: 'ms' };
}
