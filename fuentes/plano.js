import { clamp } from './dem.js';
import { ruler } from './unidades.js';
import { t } from './idioma.js';

// Posiciones tipográficas en el plano completo (724 × 588). La línea
// une cada nombre con su punto proyectado, que siempre procede del trazado.
export const labels = {
  molino: [238, 45],
  rincon: [68, 115],
  robellons: [271, 155],
  mirador: [59, 189],
  cota: [270, 236],
  cielo: [86, 414],
  cogulla: [67, 457],
  sarrau: [332, 273],
  collado: [132, 498],
  gallinero: [389, 463],
  pico: [250, 548],
  ampriu: [433, 294],
  basibe: [517, 361],
  castanesa: [639, 346],
  alto: [555, 509],
};

// El sombreado local y los ejes emplean el mismo UTM que la simulación.
// El plano de detalle se encuadra en la actividad elegida. Al ampliar se
// conserva el norte arriba y se muestra el resto de la jornada.
export function drawDayMap(canvas, map, log, selected, wide = false) {
  const c = canvas.getContext('2d'),
    { width: w, height: h } = canvas;
  const scale = w / 724;
  const stops = log.network.stops;
  const route = Array.isArray(selected) ? selected : [selected];
  const start = route[0],
    end = route.at(-1);
  const coords = route.length === 1 ? start.line : route.flatMap((r) => r.line);
  const x = coords.map((p) => p[0]),
    z = coords.map((p) => p[1]);
  const x0 = Math.min(...x),
    x1 = Math.max(...x),
    z0 = Math.min(...z),
    z1 = Math.max(...z);
  const k = Math.min(
    w / (wide ? 7510 : Math.max(1200, (x1 - x0) * 1.62)),
    h / (wide ? 6220 : Math.max(730, (z1 - z0) * 1.5))
  );
  const cx = wide ? 0 : clamp((x0 + x1) / 2, -4000 + w / (2 * k), 4000 - w / (2 * k));
  const cz = wide ? 0 : clamp((z0 + z1) / 2, -3250 + h / (2 * k), 3250 - h / (2 * k));
  const u = (t) => w / 2 + (t - cx) * k,
    v = (t) => h / 2 + (t - cz) * k;
  c.fillStyle = '#bad0df';
  c.fillRect(0, 0, w, h);
  c.drawImage(map, u(-4000), v(-3250), 8000 * k, 6500 * k);
  c.fillStyle = '#deeaf25c';
  c.fillRect(0, 0, w, h);
  c.lineCap = c.lineJoin = 'round';
  function stroke(path, tint, size, dash = []) {
    c.beginPath();
    for (const [x, z] of path) c.lineTo(u(x), v(z));
    c.lineWidth = size * scale;
    c.setLineDash(dash.map((d) => d * scale));
    c.strokeStyle = tint;
    c.stroke();
  }
  for (const a of log.network.routes) stroke(a.line, '#2165896b', 2.4);
  for (const a of log.network.lifts) stroke(a.line, '#193d57cc', 3.3, [7, 6]);
  const past = new Set(log.entries.map((e) => e.key));
  for (const key of past) stroke(log.network.byKey.get(key).line, '#087a94', 4.6);
  for (const r of route) stroke(r.line, '#fff', 12);
  for (const r of route) stroke(r.line, '#f34c25', 7, r.lift ? [12, 8] : []);
  c.setLineDash([]);
  const points = new Map([
    [start.from, start.line[0]],
    [end.to, end.line.at(-1)],
  ]);
  if (wide) {
    for (const a of log.network.lifts) {
      if (!points.has(a.from)) points.set(a.from, a.line[0]);
      if (!points.has(a.to)) points.set(a.to, a.line.at(-1));
    }
  }
  const marks = [];
  for (const [id, coord] of points) {
    const x = u(coord[0]),
      y = v(coord[1]);
    const priority = id === start.from || id === end.to;
    const size = (wide ? 18.5 : 24) * scale;
    const font = '700 ' + size + 'px Inter, sans-serif';
    c.font = font;
    const width = c.measureText(stops[id]).width + (wide ? 14 : 26) * scale;
    const height = size + (wide ? 14 : 16) * scale;
    const tx = wide ? labels[id][0] * scale : x;
    const px = clamp(tx - width / 2, 8 * scale, w - width - 8 * scale);
    let py;
    if (wide) {
      py = labels[id][1] * scale - height / 2;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(px + width / 2, py + height / 2);
      c.lineWidth = 4 * scale;
      c.strokeStyle = '#ffffffbe';
      c.stroke();
      c.lineWidth = 1.65 * scale;
      c.strokeStyle = priority ? '#12364b' : '#2c5369';
      c.stroke();
    } else {
      const above = y - 21 * scale - height,
        below = y + 21 * scale;
      const candidates = y < h / 2 ? [above, below] : [below, above];
      py = candidates.find(
        (top) =>
          top >= 8 * scale &&
          top + height <= h - 8 * scale &&
          !marks.some(
            (m) =>
              px + width + 5 > m.px &&
              m.px + m.width + 5 > px &&
              top + height + 5 > m.py &&
              m.py + m.height + 5 > top
          )
      );
    }
    marks.push({ id, x, y, px, py, width, height, priority, font });
  }
  // Imprimir al final las paradas de la selección. Hay dos desembarques
  // muy próximos en el extremo de Basibé y Castanesa.
  for (const { id, x, y, px, py, width, height, priority, font } of marks.reverse()) {
    c.beginPath();
    const radius = wide ? (priority ? 7 : 4.5) : 11;
    c.arc(x, y, radius * scale, 0, Math.PI * 2);
    c.fillStyle = id === end.to ? '#f4512c' : priority ? '#18384d' : '#216589';
    c.fill();
    c.strokeStyle = 'white';
    c.lineWidth = (wide ? 2.8 : 5) * scale;
    c.stroke();
    if (py === undefined) continue;
    c.beginPath();
    c.roundRect(px, py, width, height, 9 * scale);
    c.fillStyle = priority ? '#102c41' : '#f9fcffed';
    c.fill();
    c.font = font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = priority ? '#fff' : '#153148';
    c.fillText(stops[id], px + width / 2, py + height / 2);
  }
  c.save();
  c.scale(scale, scale);
  c.fillStyle = '#173046';
  c.font = 'bold 21px Inter';
  c.textAlign = 'center';
  c.fillText('N', 32, 30);
  c.beginPath();
  c.moveTo(32, 45);
  c.lineTo(41, 72);
  c.lineTo(32, 65);
  c.lineTo(23, 72);
  c.closePath();
  c.fill();
  const [interval, name] = ruler([50, 100, 200, 500, 1000], (t) => (k * t) / scale >= 54);
  const base = h / scale - 22;
  c.lineWidth = 4;
  c.strokeStyle = '#173046';
  c.beginPath();
  c.moveTo(24, base - 6);
  c.lineTo(24, base);
  c.lineTo(24 + (interval * k) / scale, base);
  c.lineTo(24 + (interval * k) / scale, base - 6);
  c.stroke();
  c.font = '600 19px Inter';
  c.textAlign = 'left';
  c.fillText(name, 24, base - 22);
  c.restore();
  if (wide) {
    // Centrar la lupa en el recorrido elegido, también si se abre con teclado.
    return [u((x0 + x1) / 2) / w, v((z0 + z1) / 2) / h];
  }
}

export function openPlan(container, map, log, selected, back) {
  const panel = container.querySelector('#dayWindow');
  const canvas = container.querySelector('#dayWide');
  const toggle = container.querySelector('#dayZoom');
  let [x, y] = drawDayMap(canvas, map, log, selected, true);
  const directions = container.querySelector('#wayHome');
  if (directions) {
    directions.ontoggle = () => {
      // El navegador avisa después: si entre tanto se cierra el plano, ya no hay hoja.
      if (!directions.isConnected) return;
      const returning = directions.open;
      const goal = log.network.stops[returning ? log.start : selected.to];
      container.querySelector('header .eyebrow').textContent = log.network.stops[log.stop] + ' · ' + goal;
      container.querySelector('#dayLegend span').textContent = t(returning ? 'jornada.regreso' : 'jornada.seleccion');
      canvas.setAttribute('aria-label', t('jornada.planoVoz', { lugar: goal }));
      [x, y] = drawDayMap(canvas, map, log, returning ? back : selected, true);
      if (panel.classList.contains('zoom')) center();
      if (returning) directions.scrollIntoView({ block: 'nearest' });
      else container.scrollTop = 0;
    };
  }
  function center() {
    panel.scrollLeft = canvas.clientWidth * x - panel.clientWidth / 2;
    panel.scrollTop = canvas.clientHeight * y - panel.clientHeight / 2;
  }
  toggle.onclick = () => {
    const zoom = panel.classList.toggle('zoom');
    toggle.setAttribute('aria-pressed', String(zoom));
    panel.tabIndex = zoom ? 0 : -1;
    if (zoom) {
      center();
      panel.focus({ preventScroll: true });
    }
  };
  // El navegador ya gestiona el arrastre táctil, la rueda y las flechas.
  let start;
  panel.onpointerdown = (e) => {
    if (!panel.classList.contains('zoom')) return;
    e.stopPropagation();
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    panel.setPointerCapture(e.pointerId);
    start = [panel.scrollLeft + e.clientX, panel.scrollTop + e.clientY];
  };
  panel.onpointermove = (e) => {
    if (e.pointerType !== 'mouse' || !panel.hasPointerCapture(e.pointerId)) return;
    panel.scrollLeft = start[0] - e.clientX;
    panel.scrollTop = start[1] - e.clientY;
  };
}
