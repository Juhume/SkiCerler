import { audiences, channels, devices, places, sources } from '../../fuentes/canales.js';

const $ = (id) => document.getElementById(id);
const app = JSON.parse($('data').textContent);
if (app.data.sample) {
  const badge = document.querySelector('.brand small');
  badge.textContent = 'EJEMPLO · DATOS SIMULADOS';
  badge.style.color = 'var(--orange)';
  document.title = 'Ejemplo · ' + document.title;
} else if (app.data.remote) {
  const source = app.data.remote === 'pruebas' ? 'Pruebas' : 'Producción';
  document.querySelector('.brand small').textContent = 'CERLER EN PISTA · ' + source.toUpperCase();
  document.title = source + ' · ' + document.title;
}
let period = 7;
const calendar = $('rangeDay');
const ranges = $('ranges').querySelectorAll('button');
const number = (n) => n.toLocaleString('es-ES');
const quantity = (n, one, many = one + 's') => number(n) + ' ' + (n === 1 ? one : many);
const rate = (n, total) =>
  total ? ((100 * n) / total).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %' : '—';
const day = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Europe/Madrid',
  });
const hour = (i) => String(i).padStart(2, '0');
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};

function totals(days) {
  const values = Object.create(null);
  for (const row of days)
    for (const [key, n] of Object.entries(row.counts)) values[key] = (values[key] || 0) + n;
  return values;
}
function metrics(data, axis = 'total', category = 'todas') {
  const count = (event) => data[axis + ':' + category + ':' + event] || 0;
  return {
    visits: count('visita'),
    starts: count('inicio'),
    goals: count('meta'),
    repeats: count('repite'),
    recommend: count('recomienda'),
    open: count('panel'),
    attempts: count('intento'),
    actions: count('copiado') + count('nativo') + count('salida'),
    cancelled: count('cancelacion'),
    errors: count('error'),
  };
}
const referred = (data, key = 'visits') =>
  Object.keys(channels).reduce((n, c) => n + metrics(data, 'canal', c)[key], 0);

function table(id, headers, rows) {
  const el = node('table');
  el.setAttribute('aria-label', $(id).closest('section').querySelector('h2').textContent);
  const head = el.createTHead().insertRow();
  for (const name of headers) head.append(node('th', name));
  const body = el.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach((v, i) => {
      const cell = node(i ? 'td' : 'th', typeof v === 'number' ? number(v) : v);
      if (i) cell.dataset.label = headers[i];
      else cell.scope = 'row';
      row.append(cell);
    });
  }
  $(id).replaceChildren(el);
}
// Comparar visitas atribuidas. Una acción puede producir muchas visitas o
// ninguna, así que las acciones no sirven de base para estas proporciones.
function conversions(id, header, series) {
  table(
    id,
    [header, 'Visitas', 'Juegan', 'Meta', 'Repiten', 'Difunden'],
    series.map(([name, v]) => [
      name,
      v.visits,
      rate(v.starts, v.visits),
      rate(v.goals, v.starts),
      rate(v.repeats, v.starts),
      rate(v.recommend, v.visits),
    ])
  );
}
function plot(id, detail, points) {
  const chart = $(id);
  const focused = Array.from(chart.children).indexOf(document.activeElement);
  chart.replaceChildren();
  const max = Math.max(1, ...points.map((x) => x.total));
  const uses = points.length;
  const step = Math.max(1, Math.ceil(uses / 7));
  points.forEach(({ label, total, part, description }, i) => {
    const b = node('button');
    b.setAttribute('aria-label', description);
    b.title = description;
    const track = node('span', null, 'track');
    const bar = node('span', null, 'barValue');
    bar.style.height = (100 * total) / max + '%';
    if (part) {
      const area = node('i');
      area.style.height = (100 * part) / total + '%';
      bar.append(area);
    }
    track.append(bar);
    if (uses === 7) {
      const value = node('span', number(total), 'barNumber');
      value.style.bottom = (100 * total) / max + '%';
      track.append(value);
    }
    b.append(track, node('small', i % step === 0 ? label : ''));
    b.onfocus =
      b.onmouseenter =
      b.onclick =
        () => {
          chart.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
          b.setAttribute('aria-pressed', 'true');
          $(detail).textContent = description;
        };
    chart.append(b);
  });
  const selected = points.map((p) => p.total).lastIndexOf(max);
  if (focused >= 0 && chart.children[focused]) chart.children[focused].focus({ preventScroll: true });
  else (chart.children[selected] ?? chart.lastElementChild)?.onclick();
}
function stamp(data) {
  $('fresh').textContent =
    (app.live ? 'Actualizado el ' : 'Informe del ') +
    new Date(data.generated).toLocaleString('es-ES', {
      timeZone: data.zone,
      dateStyle: 'short',
      timeStyle: 'short',
    });
}
function selection() {
  const rows = app.data.days;
  const selected = rows.find((row) => row.day === calendar.value);
  return selected ? [selected] : rows.slice(0, period).reverse();
}
function draw() {
  const data = app.data;
  // Mantener la fecha elegida al actualizar, mientras siga en la ventana.
  if (calendar.dataset.today !== data.days[0].day) {
    const active = calendar.value;
    calendar.dataset.today = data.days[0].day;
    calendar.length = 1;
    for (const row of data.days.slice(1)) calendar.add(new Option(day(row.day), row.day));
    calendar.value = data.days.some((row) => row.day === active) ? active : '';
  }
  const selected = selection();
  const stats = totals(selected);
  const all = metrics(stats);
  const arrivals = referred(stats);
  const start = selected[0].day,
    end = selected.at(-1).day;
  $('period').textContent =
    (start === end ? (calendar.value ? '' : 'Hoy · ') + day(end) : day(start) + ' – ' + day(end)) +
    ' · Hora peninsular';
  stamp(data);
  calendar.dataset.active = !!calendar.value;
  for (const b of ranges)
    b.setAttribute('aria-pressed', String(!calendar.value && Number(b.dataset.range) === period));
  $('empty').hidden = Object.keys(stats).length !== 0;
  $('kpis').replaceChildren();
  for (const [name, value, note] of [
    ['Visitas', all.visits, 'Con estadísticas activadas'],
    ['Con bajada', all.starts, rate(all.starts, all.visits) + ' de las visitas'],
    ['Llegan a meta', all.goals, rate(all.goals, all.starts) + ' de las que juegan'],
    ['Repiten', all.repeats, 'Otra salida en la misma visita'],
    ['Desde enlaces', arrivals, rate(arrivals, all.visits) + ' del total'],
  ]) {
    const item = node('article');
    item.append(node('small', name), node('strong', number(value)), node('span', note));
    $('kpis').append(item);
  }
  $('evolution').textContent = selected.length === 1 ? 'Visitas por hora' : 'Visitas por día';
  const times = Array.from({ length: 24 }, (_, i) => hour(i));
  plot(
    'daily',
    'dateDetail',
    selected.length === 1
      ? times.map((h) => {
          const v = metrics(stats, 'hora', h);
          const part = metrics(stats, 'horaEnlace', h).visits;
          return {
            total: v.visits,
            part,
            label: h,
            description:
              h + ':00 · ' + quantity(v.visits, 'visita') + ' · ' + number(part) + ' desde enlaces',
          };
        })
      : selected.map(({ counts, day: d }) => {
          const v = metrics(counts);
          const part = referred(counts);
          return {
            total: v.visits,
            part,
            label: d.slice(-2) + '/' + d.slice(5, 7),
            description:
              day(d) +
              ' · ' +
              quantity(v.visits, 'visita') +
              ' · ' +
              number(part) +
              ' desde enlaces · ' +
              number(v.starts) +
              ' con bajada',
          };
        })
  );
  const distribution = $('deviceChannel').value;
  const sharing = distribution === 'acciones';
  const origin = sharing ? '' : distribution;
  const dimension = sharing ? 'actions' : 'visits';
  const sample = origin ? metrics(stats, 'canal', origin).visits : all[dimension];
  const items = Object.entries(devices)
    .map(([k, name]) => [
      name,
      origin ? metrics(stats, 'equipoCanal', origin + '.' + k) : metrics(stats, 'equipo', k),
    ])
    .sort((a, b) => b[1][dimension] - a[1][dimension]);
  $('devices').replaceChildren();
  for (const [label, v] of items) {
    const line = node('div', null, 'device');
    const bar = node('i');
    const total = v[dimension];
    bar.style.width = (100 * total) / Math.max(1, sample) + '%';
    const track = node('span');
    track.append(bar);
    line.append(node('b', label), track, node('b', number(total)), node('small', rate(total, sample)));
    if (sharing && (v.actions || v.attempts)) {
      line.append(
        node(
          'small',
          quantity(v.attempts, 'intento') +
            ' · ' +
            quantity(v.cancelled, 'cancelación', 'cancelaciones') +
            ' · ' +
            quantity(v.errors, 'error', 'errores'),
          'deviceDetail'
        )
      );
    } else if (!sharing && v.visits) {
      line.append(
        node(
          'small',
          number(v.starts) +
            ' con bajada (' +
            rate(v.starts, v.visits) +
            ') · ' +
            number(v.goals) +
            ' con meta',
          'deviceDetail'
        )
      );
    }
    $('devices').append(line);
  }
  $('actionCount').textContent =
    quantity(all.actions, 'acción', 'acciones') +
    ' · ' +
    quantity(all.recommend, 'visita') +
    ' con difusión' +
    (all.visits ? ' (' + rate(all.recommend, all.visits) + ')' : '');
  const rows = (labels, axis, fields) =>
    Object.entries(labels).map(([k, name]) => {
      const v = metrics(stats, axis, k);
      return [name, ...fields.map((f) => v[f])];
    });
  const rates = $('channelMode').value === 'conversion';
  $('channels').dataset.rates = rates;
  $('activityNote').hidden = rates;
  $('rateNote').hidden = !rates;
  if (rates)
    conversions(
      'channels',
      'Canal de entrada',
      Object.entries(channels).map(([id, name]) => [name, metrics(stats, 'canal', id)])
    );
  else
    table(
      'channels',
      [
        'Canal',
        'Intentos',
        'Acciones',
        'Cancelaciones',
        'Errores',
        'Visitas',
        'Con bajada',
        'Meta',
        'Repiten',
        'Difunden',
      ],
      rows(channels, 'canal', [
        'attempts',
        'actions',
        'cancelled',
        'errors',
        'visits',
        'starts',
        'goals',
        'repeats',
        'recommend',
      ])
    );
  const plays = referred(stats, 'starts');
  $('conversion').textContent = arrivals
    ? 'Desde enlaces · ' +
      quantity(arrivals, 'visita') +
      ' · ' +
      number(plays) +
      ' con bajada (' +
      rate(plays, arrivals) +
      ') · ' +
      number(referred(stats, 'goals')) +
      ' con meta · ' +
      number(referred(stats, 'recommend')) +
      ' con nueva difusión'
    : 'Todavía no hay visitas atribuidas a enlaces compartidos en este periodo.';
  const channel = $('channel').value;
  const groups = Object.entries(audiences).map(([k, name]) => [
    name,
    channel ? metrics(stats, 'enlace', channel + '.' + k) : metrics(stats, 'publico', k),
  ]);
  const groupRates = $('groupMode').value === 'conversion';
  $('groups').dataset.rates = groupRates;
  $('groupRateNote').hidden = !groupRates;
  if (groupRates) conversions('groups', 'Público', groups);
  else
    table(
      'groups',
      ['Grupo declarado', 'Acciones', 'Visitas', 'Juegan', 'Meta'],
      groups.map(([name, v]) => [name, v.actions, v.visits, v.starts, v.goals])
    );
  const select = $('hourMetric');
  select.querySelector('[value=visita]').disabled = !!channel;
  if (channel && select.value === 'visita') select.value = 'enlaces';
  const metric = select.value;
  plot(
    'hour',
    'hourDetail',
    times.map((h) => {
      const v = channel ? metrics(stats, 'horaCanal', channel + '.' + h) : metrics(stats, 'hora', h);
      const total = {
        acciones: v.actions,
        intento: v.attempts,
        visita: v.visits,
        enlaces: channel ? v.visits : metrics(stats, 'horaEnlace', h).visits,
      }[metric];
      return {
        label: h,
        total,
        description:
          h + ':00 – ' + h + ':59 · ' + $('hourMetric').selectedOptions[0].text + ' · ' + number(total),
      };
    })
  );
  table(
    'sources',
    ['Entrada', 'Visitas', 'Juegan', 'Meta', 'Repiten'],
    rows(sources, 'canal', ['visits', 'starts', 'goals', 'repeats']).concat([
      ['Enlace marcado', ...['visits', 'starts', 'goals', 'repeats'].map((f) => referred(stats, f))],
    ])
  );
  table(
    'places',
    ['Lugar', 'Aperturas', 'Intentos', 'Acciones', 'Visitas'],
    rows(places, 'lugar', ['open', 'attempts', 'actions', 'visits'])
  );
}
for (const [id, name] of Object.entries(channels)) {
  $('channel').add(new Option(name, id));
  $('deviceSources').append(new Option(name, id));
}
for (const button of ranges)
  button.onclick = () => {
    calendar.value = '';
    period = Number(button.dataset.range);
    draw();
  };
calendar.onchange = draw;
for (const id of ['channel', 'hourMetric', 'deviceChannel', 'channelMode', 'groupMode'])
  $(id).onchange = draw;

$('export').onclick = () => {
  const rows = ['fecha;dimension;categoria;evento;cantidad'];
  const selected = selection();
  for (const { day: d, counts } of selected) {
    for (const [k, n] of Object.entries(counts)) {
      if (/^[a-zA-Z]+:[a-z0-9.]+:[a-z]+$/.test(k)) rows.push([d, ...k.split(':'), n].join(';'));
    }
  }
  const link = node('a');
  link.href = URL.createObjectURL(
    new Blob(['\ufeff' + rows.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
  );
  link.download =
    (app.data.sample ? 'ejemplo-simulado-' : 'cerler-' + (app.data.remote || 'local') + '-') +
    selected.at(-1).day +
    '-' +
    selected.length +
    'd.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
if (app.live) {
  const refresh = $('refresh');
  refresh.hidden = false;
  async function reload() {
    if (document.hidden || refresh.disabled) return;
    refresh.disabled = true;
    try {
      const res = await fetch('./datos', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (data.schema !== app.data.schema || data.remote !== app.data.remote) throw Error();
      const changed = JSON.stringify(data.days) !== JSON.stringify(app.data.days);
      app.data = data;
      if (changed) draw();
      else stamp(data);
    } catch {
      $('fresh').textContent = 'Sin conexión. Se conserva el último informe.';
    } finally {
      refresh.disabled = false;
    }
  }
  refresh.onclick = reload;
  setInterval(reload, app.data.remote ? 60000 : 30000);
  document.addEventListener('visibilitychange', reload);
}
draw();
