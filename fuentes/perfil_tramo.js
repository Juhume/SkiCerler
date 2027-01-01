import { puntoEnPista } from './catalogo.js';
import { clamp } from './dem.js';
import { t } from './idioma.js';
import { length, number as figure, roughLength, span, spanRange } from './unidades.js';

const number = (v, places = 0) => {
  const text = figure(v, places);
  return +v.toFixed(places) === 0 ? text.replace('-', '') : text.replace('-', '−');
};

// En el mapa interesa lo que va a pisar el esquiador. Leer solo el
// trazado abierto de la rejilla que ya está cargada para la partida.
export function sectionModel(trail, snow) {
  const height = (d) => snow.contactHeight(...puntoEnPista(trail, d));
  const length = trail.length;
  const scale = 320 / length;
  const levels = Array.from({ length: 321 }, (_, i) => height(i / scale));
  const top = Math.max(...levels);
  const x = (d) => d * scale;
  const y = (h) => 7 + (top - h) * scale;
  // Los dos ejes tienen la misma escala. Dejar aire debajo de las
  // pistas casi planas sin estirar la pendiente hasta llenar el panel.
  const depth = Math.max(50, Math.ceil(y(Math.min(...levels))) + 9);
  return {
    length,
    depth,
    x,
    y,
    path: levels.map((h, i) => i + ',' + y(h).toFixed(2)).join(' '),
    start: levels[0],
    end: levels.at(-1),
    read(d, span) {
      const where = clamp(d, 0, length - span);
      const first = height(where),
        last = height(where + span);
      const grade = (first - last) / span;
      return { where, span, first, last, grade, degrees: (Math.atan(grade) * 180) / Math.PI };
    },
  };
}

export const sectionPanel = () => `
  <section id="sectionProfile">
    <div class="sectionEnds"><span></span><span></span></div>
    <svg id="sectionGraph" aria-hidden="true">
      <defs><linearGradient id="sectionSnow" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#b3e8fa" stop-opacity=".4"/><stop offset="1" stop-color="#83d7f7" stop-opacity=".06"/>
      </linearGradient></defs>
      <polygon fill="url(#sectionSnow)"/>
      <polyline stroke="#e9f8ff" stroke-width="1.8" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <g fill="#ffb28a">
        <rect fill-opacity=".26"/><line stroke="#ffb28a" stroke-dasharray="3 3"/>
        <path stroke="#ff7a36" fill="none" stroke-linecap="round" stroke-width="3" vector-effect="non-scaling-stroke"/>
        <circle r="3.6" stroke="#502f23"/>
      </g>
    </svg>
    <div class="sectionTravel">
      <button type="button" data-shift="-1" aria-label="${t('corte.retroceder')}" title="${t('corte.retroceder')}">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M13 4 7 10 13 16"/></svg>
      </button>
      <input id="sectionDistance" type="range" min="0" step="1" aria-label="${t('corte.inicio')}">
      <button type="button" data-shift="1" aria-label="${t('corte.avanzar')}" title="${t('corte.avanzar')}">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 4 13 10 7 16"/></svg>
      </button>
    </div>
    <div class="sectionPick">
      <span id="sectionBounds"></span>
      <div role="group" aria-label="${t('corte.longitud')}">
        <button type="button" value="10">${roughLength(10, ' ')}</button><button type="button" value="50">${roughLength(50, ' ')}</button>
      </div>
    </div>
    <output for="sectionDistance" id="sectionMeasure"><b></b><span></span></output>
    <button type="button" id="sectionChoose" class="primary">${t('corte.ver')}</button>
  </section>`;

export function mountSection(panel, point, snow, commit) {
  const model = sectionModel(point.trail, snow);
  const svg = panel.querySelector('#sectionGraph');
  const range = panel.querySelector('input');
  const options = panel.querySelectorAll('button[value]');
  const shifts = panel.querySelectorAll('button[data-shift]');
  const [start, end] = panel.querySelectorAll('.sectionEnds span');
  const bounds = panel.querySelector('#sectionBounds');
  const degrees = panel.querySelector('output b');
  const drop = panel.querySelector('output span');
  const set = (selector, attrs) => {
    const el = svg.querySelector(selector);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  };
  start.textContent = t('corte.arriba', { cota: span(model.start) });
  end.textContent = t('corte.abajo', { cota: span(model.end) });
  svg.setAttribute('viewBox', '-4 0 328 ' + model.depth);
  set('polyline', { points: model.path });
  set('polygon', { points: '0,' + model.depth + ' ' + model.path + ' 320,' + model.depth });

  let segment;
  const show = (d, span) => {
    const { where, first, last, grade, degrees: angle } = model.read(d, span);
    segment = { where, span };
    const x = model.x(where),
      y = model.y(first),
      w = model.x(span);
    set('rect', { x, width: w, height: model.depth });
    set('line', { x1: x, x2: x, y2: model.depth });
    set('path', { d: 'M' + x + ',' + y + 'L' + (x + w) + ',' + model.y(last) });
    set('circle', { cx: x, cy: y });
    for (const b of options) b.setAttribute('aria-pressed', String(+b.value === span));
    range.max = Math.ceil(model.length - span);
    range.value = where === model.length - span ? range.max : Math.round(where);
    for (const b of shifts) b.disabled = +b.dataset.shift < 0 ? where <= 0 : where >= model.length - span;
    const interval = spanRange(where, where + span);
    bounds.textContent = interval;
    range.setAttribute('aria-valuetext', t('corte.desdeSalida', { tramo: interval }));
    degrees.textContent = t('corte.lectura', { grados: number(angle, 2) + '°', porcentaje: number(grade * 100, 1) });
    drop.textContent = t(grade < 0 ? 'corte.subida' : 'corte.caida', { desnivel: length(Math.abs(first - last)) });
  };
  const entry = point.segment ?? point.trail.profile;
  show(entry.where, entry.span ?? 50);
  for (const b of options) b.onclick = () => show(segment.where, +b.value);
  for (const b of shifts) b.onclick = () => show(range.valueAsNumber + Number(b.dataset.shift), segment.span);
  range.oninput = () => show(range.valueAsNumber, segment.span);
  const pick = (event) => {
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    show(Math.round((local.x * model.length) / 320), segment.span);
  };
  svg.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    svg.setPointerCapture(e.pointerId);
    pick(e);
  };
  svg.onpointermove = (e) => {
    if (svg.hasPointerCapture(e.pointerId)) pick(e);
  };
  panel.querySelector('#sectionChoose').onclick = () => commit(segment);
}
