import { clamp } from './dem.js';
import { labels } from './plano.js';
import { projection, width as w, height as h } from './proyeccion.js';
import { masCercana, puntoEnPista } from './catalogo.js';
import { degrees, roughLength, ruler, spanRange } from './unidades.js';
import { t } from './idioma.js';

const palette = {
  novice: '#0a9762',
  easy: '#166fcf',
  intermediate: '#df4527',
  advanced: '#0e2033',
  itinerary: '#c88a06',
};

// Centros tipográficos en el plano panorámico (800 × 650). Las posiciones
// del esquiador, los remontes y las pistas vienen siempre de su geometría.
const names = {
  pico: [471, 66],
  basibe: [238, 141],
  castanesa: [105, 424],
  ampriu: [360, 401],
  cogulla: [655, 151],
  cielo: [704, 205],
  cota: [516, 383],
  molino: [646, 614],
  mirador: [727, 355],
  rincon: [706, 456],
  robellons: [495, 453],
  sarrau: [489, 340],
  collado: [621, 72],
  gallinero: [347, 203],
  alto: [121, 205],
};
const main = new Set(['molino', 'cota', 'cielo', 'cogulla', 'pico', 'ampriu', 'basibe', 'castanesa']);

function free(boxes, x, y, width, height, d = 5) {
  return (
    x >= 10 &&
    y >= 10 &&
    x + width <= w - 10 &&
    y + height <= h - 10 &&
    !boxes.some(([p, q, r, s]) => x + width + d > p && x - d < r && y + height + d > q && y - d < s)
  );
}

// En pantallas estrechas un control de 44 px puede tapar media pista.
// Buscar una esquina libre antes de situar nombres y cotas a su alrededor.
function zoomCorner(canvas, boxes, north, area) {
  const button = canvas.parentElement.querySelector('#atlasZoom');
  const k = w / canvas.clientWidth;
  const margin = parseFloat(getComputedStyle(button).getPropertyValue('--inset')) * k;
  const bw = button.offsetWidth * k,
    bh = button.offsetHeight * k;
  const bottomFirst = !north && area;
  const corners = [
    [north, bottomFirst],
    [!north, false],
    [false, !bottomFirst],
    [true, true],
  ];
  for (const [right, low] of corners) {
    const x = right ? w - margin - bw : margin,
      y = low ? h - margin - bh : margin;
    if (boxes.some(([a, b, r, t]) => x + bw > a && x < r && y + bh > b && y < t)) continue;
    button.classList.toggle('right', right);
    button.classList.toggle('low', low);
    boxes.push([x, y, x + bw, y + bh]);
    return;
  }
}

// Si la salida está muy próxima a un cruce o a un borde se conserva el
// rótulo en el hueco disponible más cercano.
function nearestBox(boxes, x, y, width, height) {
  let best,
    distance = Infinity;
  for (let b = 10; b <= h - height - 10; b += 15)
    for (let a = 10; a <= w - width - 10; a += 20) {
      const d = (a + width / 2 - x) ** 2 + (b + height / 2 - y) ** 2;
      if (d < distance && free(boxes, a, b, width, height)) {
        best = [a, b];
        distance = d;
      }
    }
  return best;
}

function connector(c, x, y, u, v, active = false) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.lineWidth = 4;
  c.strokeStyle = '#ffffffbd';
  c.stroke();
  c.lineWidth = active ? 2.75 : 1.75;
  c.strokeStyle = active ? '#ce3d0c' : '#143145c9';
  c.stroke();
}

// El tramo se mide sobre la polilínea real antes de proyectar cada metro.
function markPitch(c, trail, project, boxes, short, stroke, segment) {
  const { peak, where, span = 50 } = segment ?? trail.profile;
  const line = Array.from({ length: span + 1 }, (_, i) => puntoEnPista(trail, where + i));
  const [x, y] = project(...line[span / 2]);
  stroke(line, '#102c43', short ? 16 : 13);
  stroke(line, '#ffdb69', short ? 10 : 8, trail.status === 'ausente' ? [7, 5] : []);
  c.setLineDash([]);
  const label = segment ? spanRange(where, where + span) : t('mapa.pala', { grados: degrees(peak), tramo: roughLength(50, ' ') });
  const font = short ? 26 : 19;
  c.font = '720 ' + font + 'px Inter, sans-serif';
  c.textBaseline = 'middle';
  const w = c.measureText(label).width + 24,
    h = font + 17;
  // Primero a un lado de la pala. En una horquilla, ampliar la búsqueda
  // antes de ocupar el corredor o el rótulo de la salida.
  for (const r of [36, 68, 105, 155, 210]) {
    for (const dy of [0, -r, r])
      for (const dx of [1, -1, 0]) {
        if (!dx && !dy) continue;
        const a = x + (dx ? dx * r - (dx < 0 ? w : 0) : -w / 2);
        const b = y + dy - h / 2;
        if (!free(boxes, a, b, w, h)) continue;
        boxes.push([a, b, a + w, b + h]);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(clamp(x, a + 7, a + w - 7), b + h / 2);
        c.lineWidth = 2.5;
        c.strokeStyle = '#102c43';
        c.stroke();
        c.beginPath();
        c.roundRect(a, b, w, h, 8);
        c.fillStyle = '#ffdb69';
        c.fill();
        c.stroke();
        c.fillStyle = '#102c43';
        c.fillText(label, a + 12, b + h / 2 + 1);
        return { id: 'pista-' + trail.key, slope: true, left: a, top: b, width: w, height: h };
      }
  }
}

// Al ampliar una parada, dar prioridad a los ramales cortos próximos al
// centro. En una bajada prima la lectura de la pista y de su pala máxima.
function contextNames(c, network, spots, routes, selected, boxes, hit, short, tiny) {
  const size = tiny ? 34 : short ? 28 : 20;
  const nearby = spots.map((s) => ({ ...s, text: network.stops[s.id] }));
  for (const { trail, line } of routes) {
    if (trail === selected?.trail) continue;
    const [x, y] = line[line.length >> 1];
    nearby.push({ text: trail.name, x, y, id: 'pista-' + trail.key, color: palette[trail.level] });
  }
  if (!selected) {
    const distance = (item) => (item.active ? -1 : (item.x - w / 2) ** 2 + (item.y - h / 2) ** 2);
    nearby.sort((a, b) => distance(a) - distance(b));
    // Los nombres de las pistas cortas pueden quedar unos encima de
    // otros. Conservar un hueco alrededor de sus puntos de referencia.
    for (const { x, y } of [...spots, ...nearby.filter((item) => item.color).slice(0, 3)]) {
      boxes.push([x - 9, y - 9, x + 9, y + 9]);
    }
  }
  c.font = '640 ' + size + 'px Inter, sans-serif';
  c.textBaseline = 'middle';
  const tags = [];
  for (const { id, text, x, y, active, color } of nearby) {
    if (x < 10 || y < 10 || x > w - 10 || y > h - 10) continue;
    const marked = color && !selected;
    const width = c.measureText(text).width + (marked ? 36 : 18),
      height = size + 12;
    const pad = selected ? 9 : active ? 33 : 18;
    const options = [
      [x + pad, y - height / 2],
      [x - width - pad, y - height / 2],
      [x - width / 2, y - height - pad],
      [x - width / 2, y + pad],
    ];
    if (!selected) {
      options.push(
        [x + pad, y - height - pad],
        [x - width - pad, y - height - pad],
        [x + pad, y + pad],
        [x - width - pad, y + pad]
      );
    }
    let pos = options.find(([a, b]) => free(boxes, a, b, width, height, 8));
    if (!pos && !selected && (active || tags.length < 4)) {
      pos = nearestBox(boxes, x, y, width, height);
    }
    if (!pos) continue;
    const [left, top] = pos;
    boxes.push([left, top, left + width, top + height]);
    if (!selected) connector(c, x, y, clamp(x, left + 8, left + width - 8), top + height / 2, active);
    tags.push({ id, left, top, width, height, text, active, marked, color });
    if (tags.length >= (short ? (selected ? 4 : 6) : 8)) break;
  }
  for (const tag of tags) {
    hit.push(tag);
    const { left, top, width, height, text, active, marked, color } = tag;
    c.fillStyle = active ? '#ff6935' : '#f9fcffef';
    c.beginPath();
    c.roundRect(left, top, width, height, 7);
    c.fill();
    if (marked) {
      c.beginPath();
      c.arc(left + 13, top + height / 2, 6, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    }
    c.fillStyle = active ? '#102537' : '#203b50';
    c.fillText(text, left + (marked ? 26 : 9), top + height / 2 + 1);
  }
}

// La misma transformación rige el dibujo, el rumbo y la selección.
export function atlas(canvas, view) {
  const { app, network, stamps, point, stops, north } = view;
  const c = canvas.getContext('2d');
  const short = canvas.clientWidth < 430,
    tiny = canvas.clientWidth < 265;
  const focus = !view.overview;
  const { project, unproject, polyline, zoom, left, top, heading } = projection(
    north,
    focus && (point.trail ?? point)
  );
  const routes = view.trails.map((t) => ({ trail: t, line: polyline(t.line) }));
  const selected = point.trail && routes.find((r) => r.trail.key === point.trail.key);
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  const image = north ? app.map : view.panorama;
  if (image) c.drawImage(image, left, top, w * zoom, h * zoom);
  if (!image || north || focus) {
    c.fillStyle = !image ? '#d9eaf4' : north ? '#e2f0f377' : '#f1f8ff49';
    c.fillRect(0, 0, w, h);
  }
  if (!north && !image) {
    // Marcar el límite de la zona de salida también durante la descarga.
    c.fillStyle = '#85b3d5';
    c.beginPath();
    c.moveTo(left, top);
    for (let x = 4000; x >= -4000; x -= 50) c.lineTo(...project(x, 3250));
    c.lineTo(left + w * zoom, top);
    c.fill();
  }
  c.lineCap = c.lineJoin = 'round';
  function draw(line, color, width, dash = []) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.beginPath();
    for (const [x, y] of line) c.lineTo(x, y);
    c.stroke();
  }
  const stroke = (line, ...args) => draw(polyline(line), ...args);
  c.globalAlpha = focus ? 0.64 : 1;
  const paths = app.data.paths.map((p) => ({ path: p, line: polyline(p.line) }));
  const weight = short ? 3.8 : 2.9;
  for (const { line } of paths) draw(line, '#ffffffcf', weight + 2.6);
  for (const { path, line } of paths)
    if (!path.lift && !path.interpolated)
      draw(line, palette[path.level] ?? '#6e8490', path.type === 'connection' ? 2 : weight);
  for (const { trail: t, line } of routes)
    draw(line, palette[t.level], weight, t.status === 'ausente' ? [3, 4] : []);
  for (const lift of network.lifts) {
    const done = stamps.has(lift.id);
    const line = polyline(lift.line);
    draw(line, '#ffffffaa', done ? 7 : 5.4, [8, 7]);
    draw(line, done ? '#016758' : '#112b3e', done ? 5 : 3.4, [8, 7]);
  }
  c.globalAlpha = 1;
  if (selected) {
    draw(selected.line, '#102d44', short ? 15 : 12);
    draw(selected.line, '#fff', short ? 12 : 9);
    draw(selected.line, '#fa511e', short ? 8 : 6, point.trail.status === 'ausente' ? [10, 8] : []);
  }
  if (point.valley) {
    const { line, gaps } = view.route;
    // Marcar a trazos el enlace aproximado, sin inventar una pista nueva.
    let first = 0;
    for (const { index } of gaps) {
      stroke(line.slice(first, index), '#1c3147', short ? 12 : 9);
      stroke(line.slice(first, index), '#ffd15e', short ? 7 : 5);
      stroke(line.slice(index - 1, index + 1), '#1c3147', 4, [2, 3]);
      first = index;
    }
    stroke(line.slice(first), '#1c3147', short ? 12 : 9);
    stroke(line.slice(first), '#ffd15e', short ? 7 : 5);
  }
  if (view.active && view.trace.length > 1) {
    const trace = view.trace.map(([x, z]) => project(x, z));
    draw(trace, '#fff', 10);
    draw(trace, '#fe5a25', 5);
  }
  c.setLineDash([]);
  function dot(x, y, r, fill, edge = '#fff', width = 3) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.fill();
    c.stroke();
  }
  const hit = [],
    boxes = [];
  if (north) boxes.push([630, 579, w, h]);
  function reserve(x, y, r) {
    boxes.push([x - r, y - r, x + r, y + r]);
  }
  if (view.active || point.current) reserve(...project(app.run.x, app.run.z), short ? 27 : 21);
  if (!point.current) reserve(...project(point.x, point.z), 19);
  if (selected) {
    // Dejar libre el recorrido completo, también entre vértices largos.
    for (let i = 1; i < selected.line.length; i++) {
      const [a, b] = selected.line[i - 1],
        [x, y] = selected.line[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 22));
      for (let j = 0; j <= n; j++) reserve(a + ((x - a) * j) / n, b + ((y - b) * j) / n, 14);
    }
  }
  zoomCorner(canvas, boxes, north, !selected);
  if (point.valley) for (const { x, z } of view.route.stops) reserve(...project(x, z), 14);
  const spots = [...stops].map(([id, p]) => {
    const [x, y] = project(p.x, p.z);
    return { id, x, y, active: point.stop === id };
  });
  if (!focus) {
    for (const { x, y } of spots) reserve(x, y, 8);
    // Prioridad al destino elegido. En pantallas pequeñas y al volver a
    // ver la estación entera, las bases secundarias se quedan como puntos.
    const priority = (s) => (s.active ? 2 : Number(main.has(s.id)));
    for (const { id, x, y, active } of [...spots].sort((a, b) => priority(b) - priority(a))) {
      const major = main.has(id) || active;
      if ((short || selected) && !major) continue;
      const text = network.stops[id];
      const size = tiny ? 31 : short ? 26 : major ? 18 : 16;
      const font = (major ? '700 ' : '620 ') + size + 'px Inter, sans-serif';
      c.font = font;
      const width = c.measureText(text).width + 21,
        height = size + 14;
      const smallNorth = tiny && north && { cielo: [136, 512], cogulla: [90, 569] }[id];
      const [u, v] =
        smallNorth || (north ? [(labels[id][0] * w) / 724, (labels[id][1] * h) / 588] : names[id]);
      const a = clamp(u - width / 2, 10, w - width - 10),
        b = clamp(v - height / 2, 10, h - height - 10);
      let pos = [
        [0, 0],
        [0, -height],
        [0, height],
        [-32, 0],
        [32, 0],
        [0, -height * 2],
        [0, height * 2],
      ]
        .map(([dx, dy]) => [a + dx, b + dy])
        .find(([x, y]) => free(boxes, x, y, width, height));
      if (!pos && (active || (!selected && major))) pos = nearestBox(boxes, u, v, width, height);
      if (!pos) continue;
      const [left, top] = pos;
      boxes.push([left, top, left + width, top + height]);
      connector(c, x, y, clamp(x, left + 10, left + width - 10), top + height / 2, active);
      hit.push({ id, left, top, width, height, text, active, major, font });
    }
  }
  for (const { x, y, active } of spots) {
    if (x < 0 || y < 0 || x > w || y > h) continue;
    dot(x, y, active ? 9 : 5.5, active ? '#ff5926' : '#122e40');
  }
  if (point.valley) {
    const count = point.current ? app.run.itinerary.count : 0;
    view.route.stops.forEach(({ x, z }, i) => {
      dot(...project(x, z), short ? 11 : 8, i < count ? '#52e3b2' : '#ffd15e', '#132336', 3);
    });
  }
  for (const { left, top, width, height, text, active, major, font } of hit) {
    c.font = font;
    c.fillStyle = active ? '#ff6935' : major ? '#0a2235f5' : '#fbfdffef';
    c.beginPath();
    c.roundRect(left, top, width, height, 7);
    c.fill();
    c.fillStyle = active || !major ? '#102537' : '#fff';
    c.textBaseline = 'middle';
    c.fillText(text, left + 10, top + height / 2 + 1);
  }
  if (focus && !selected) contextNames(c, network, spots, routes, null, boxes, hit, short, tiny);
  if (point.current || view.active) {
    const s = app.run;
    c.save();
    c.translate(...project(s.x, s.z));
    c.rotate(heading(s.x, s.z, s.yaw));
    if (short) c.scale(1.3, 1.3);
    dot(0, 0, 19, '#073653', '#fff', 3);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(0, -14);
    c.lineTo(10, 10);
    c.lineTo(0, 5);
    c.lineTo(-10, 10);
    c.closePath();
    c.fill();
    c.restore();
  }
  if (!point.current) {
    if (point.trail) {
      const t = point.trail;
      const end = selected.line.at(-1);
      dot(...end, short ? 12 : 9, '#fff', '#0b2338', 4);
      dot(...end, short ? 5 : 3.5, '#0b2338', '#0b2338', 1);
      const size = short ? 28 : 21;
      c.font = '700 ' + size + 'px Inter, sans-serif';
      const width = c.measureText(t.name).width + 29,
        height = size + 18;
      const [sx, sy] = selected.line[0];
      let left = clamp(sx - width / 2, 10, w - width - 10);
      let top;
      for (const dy of end[1] > sy
        ? [-height - 26, 26, -2 * height - 30, 30 + height]
        : [26, -height - 26, 30 + height, -2 * height - 30]) {
        if (free(boxes, left, sy + dy, width, height)) {
          top = sy + dy;
          break;
        }
      }
      if (top === undefined && focus) {
        const pos = nearestBox(boxes, sx, sy, width, height);
        if (pos) {
          [left, top] = pos;
          connector(c, sx, sy, clamp(sx, left + 10, left + width - 10), top + height / 2);
        }
      }
      if (top !== undefined) boxes.push([left - 8, top - 8, left + width + 8, top + height + 8]);
      if (focus) {
        if (t.profile?.peak != null) {
          const label = markPitch(c, t, project, boxes, short, stroke, point.segment);
          if (label) hit.push(label);
        }
        contextNames(c, network, spots, routes, selected, boxes, hit, short, tiny);
        c.font = '700 ' + size + 'px Inter, sans-serif';
      }
      if (top !== undefined) {
        c.fillStyle = '#102c43';
        c.beginPath();
        c.roundRect(left, top, width, height, 9);
        c.fill();
        c.fillStyle = '#fff';
        c.textBaseline = 'middle';
        c.fillText(t.name, left + 14, top + height / 2 + 1);
      }
    }
    const position = project(point.x, point.z);
    dot(...position, 16, '#ff592644', '#ff5926', 3);
    dot(...position, 8.5, '#ff5926', '#fff', 4);
  }
  if (north) {
    c.fillStyle = '#0c2438';
    c.textBaseline = 'middle';
    c.font = '680 17px Mono, monospace';
    const target = zoom >= 4 ? 200 : zoom >= 2 ? 500 : 1000;
    const [scale, name] = ruler([target], (m) => m >= target * 0.7, (m) => (m === 1000 ? '1 km' : m + ' m'));
    c.fillText(name, 705, 605);
    c.beginPath();
    c.strokeStyle = '#0c2438';
    c.lineWidth = 3;
    c.moveTo(776 - (scale * zoom) / 10, 615);
    c.lineTo(776 - (scale * zoom) / 10, 623);
    c.lineTo(776, 623);
    c.lineTo(776, 615);
    c.stroke();
  }
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * w) / rect.width,
      y = ((e.clientY - rect.top) * h) / rect.height;
    const tag = hit.findLast(
      (b) => x >= b.left && y >= b.top && x <= b.left + b.width && y <= b.top + b.height
    );
    if (tag?.slope) {
      if (!point.segment && !point.from && point.trail.profile.where > 35) view.action('mountainSlope');
      return;
    }
    if (tag) return view.select(tag.id);
    const pos = unproject(x, y);
    if (!pos) return;
    let spot,
      distance = short ? 17 : 11;
    for (const s of spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < distance) {
        spot = s;
        distance = d;
      }
    }
    // Los ramales cortos de Robellons y Ampriu caben enteros en el
    // margen táctil de una parada. Sólo el disco visible tiene prioridad
    // sobre la línea. En la nieve libre se conserva el margen completo.
    if (spot && distance < (spot.active ? 9 : 5.5)) return view.select(spot.id);
    const found = !e.shiftKey && masCercana(routes, x, y, short ? 11.5 : 7, selected);
    if (found) return view.select('pista-' + found.trail.key);
    if (spot) return view.select(spot.id);
    view.pick(...pos);
  };
}
