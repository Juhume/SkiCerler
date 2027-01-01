import { BOUNDS, clamp } from './dem.js';
import { ruler } from './unidades.js';
import { t } from './idioma.js';

// El mismo punto del terreno tiene que servir para dibujar, rotular y tocar.
// El relieve comparte el origen UTM y el norte arriba con el plano de jornada.
const snow = '#eff7fc';
const ink = '#12344e';
const blue = '#0765d9';
const hot = '#f44923';
const tag = '#cf3b18'; // Mayor contraste para la letra blanca en móvil.

function relief(c, map, project, w, h) {
  const [x, y] = project([-BOUNDS[0], -BOUNDS[1]]);
  const [u, v] = project(BOUNDS);
  c.fillStyle = snow;
  c.fillRect(0, 0, w, h);
  if (!map) return;
  c.save();
  c.drawImage(map, x, y, u - x, v - y);
  // Tinta fría sobre el sombreado local. Fundir el borde del recorte con
  // el fondo cuando la pantalla es más ancha que la ventana del MDT.
  c.globalCompositeOperation = 'color';
  c.fillStyle = '#b7d0e0';
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = 'rgba(242, 249, 253, 0.41)';
  c.fillRect(0, 0, w, h);
  function fade(a, b, horizontal) {
    if (a < 0 && b > (horizontal ? w : h)) return;
    const g = horizontal ? c.createLinearGradient(a, 0, b, 0) : c.createLinearGradient(0, a, 0, b);
    g.addColorStop(0, snow);
    g.addColorStop(0.12, 'rgba(239,247,252,0)');
    g.addColorStop(0.88, 'rgba(239,247,252,0)');
    g.addColorStop(1, snow);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  fade(x, u, true);
  fade(y, v, false);
  c.restore();
}

function trace(c, paths, color, width, dash = []) {
  if (!paths.length) return;
  c.beginPath();
  for (const { points } of paths) {
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  }
  c.setLineDash(dash);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function dot(c, [x, y], r, color, outline, weight) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = outline;
  c.lineWidth = weight;
  c.stroke();
}

function lines(c, paths, s) {
  // Cada tramo compartido se pinta primero con el conjunto de los pendientes.
  // El paso de los ya hechos lo cubre y la elección siempre queda por encima.
  for (let layer = 0; layer <= 2; layer++) {
    const group = paths.filter((p) => p.layer === layer);
    for (const lift of [false, true]) {
      const list = group.filter((p) => !!p.item.lift === lift);
      const width = (layer === 2 ? 3.5 : layer ? 2.45 : lift ? 1.8 : 1.45) * s;
      const color = layer === 2 ? hot : layer ? blue : lift ? '#31516b' : '#718ba1';
      trace(c, list, '#ffffff', width + (layer ? 2.1 : 1.55) * s);
      trace(c, list, color, width, lift ? [4.1 * s, (5 + layer) * s] : []);
      c.setLineDash([]);
    }
    for (const { item, points, short } of group) {
      if (!item.lift && layer !== 2) continue;
      if (short) continue;
      for (const p of [points[0], points.at(-1)]) {
        const color = layer === 2 ? hot : layer ? blue : ink;
        dot(c, p, (layer === 2 ? 4.65 : layer ? 3.55 : 3.1) * s, color, 'white', 1.45 * s);
        if (layer === 2) dot(c, p, 1.6 * s, 'white', 'white', 0.5 * s);
      }
    }
  }
}

function distance(x, y, [u, v], [p, q]) {
  const dx = p - u,
    dy = q - v;
  const t = clamp(((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return (x - u - dx * t) ** 2 + (y - v - dy * t) ** 2;
}

function selector(paths, w, h, active) {
  return (u, v) => {
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
    const x = u * w,
      y = v * h;
    let best = (w < 480 ? 12 : 10) ** 2;
    const candidates = [];
    for (const { item, points } of paths) {
      let d = Infinity;
      for (let i = 1; i < points.length; i++) d = Math.min(d, distance(x, y, points[i - 1], points[i]));
      if (d > best + 1e-6) continue;
      if (d < best - 1e-6) candidates.length = 0;
      if (!candidates.includes(item.key)) candidates.push(item.key);
      best = d;
    }
    // Por ejemplo, las dos Nou Fonts sólo difieren al salir de Basibé y
    // del Alto de Castanesa. Repetir un toque en el eje común alterna la ruta.
    if (!candidates.length) return null;
    return candidates[(candidates.indexOf(active) + 1) % candidates.length];
  };
}

// Las líneas guía se abren hacia la ladera libre. En móvil se conservan
// las dos bases y los sectores, además del origen y destino de la selección.
const names = [
  ['molino', 1, 0],
  ['ampriu', 1, -1],
  ['cota', 1, -1],
  ['pico', 1, 0],
  ['castanesa', 0, -1],
  ['basibe', -1, 1],
  ['cielo', -1, 0],
  ['cogulla', -1, 1],
  ['rincon', -1, -1],
  ['sarrau', 1, -1],
  ['robellons', 1, 0],
  ['mirador', -1, 0],
  ['alto', 1, 1],
  ['gallinero', 1, 1],
  ['collado', -1, 1],
];
const bases = new Set(['molino', 'ampriu', 'cota']);
const compactNames = {
  cielo: t('parada.cieloCorto'),
  rincon: t('parada.rinconCorto'),
  collado: t('parada.colladoCorto'),
  alto: t('parada.altoCorto'),
  gallinero: t('parada.gallineroCorto'),
};

function middle(points) {
  const lengths = points.map(([x, y], i) =>
    i ? Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0
  );
  let d = lengths.reduce((a, b) => a + b) / 2;
  for (let i = 1; i < lengths.length; i++) {
    if (d <= lengths[i] && lengths[i]) {
      const [x, y] = points[i - 1];
      return [x + ((points[i][0] - x) * d) / lengths[i], y + ((points[i][1] - y) * d) / lengths[i]];
    }
    d -= lengths[i];
  }
  return points[0];
}

function furniture(c, w, h, k, s) {
  const x = w - 27 * s,
    y = 22 * s;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = ink;
  c.font = '780 ' + 12 * s + 'px Inter, sans-serif';
  c.fillText('N', x, y);
  c.beginPath();
  c.moveTo(x, y + 9 * s);
  c.lineTo(x - 7 * s, y + 30 * s);
  c.lineTo(x, y + 25 * s);
  c.lineTo(x + 7 * s, y + 30 * s);
  c.closePath();
  c.fill();
  const [span, name] = ruler([100, 200, 500, 1000, 2000], (n) => n * k >= 42 * s, (m) => (m === 1000 ? '1 km' : m + ' m'));
  const start = w - 19 * s - span * k,
    base = h - 17 * s;
  c.font = '700 ' + 11.7 * s + 'px Inter, sans-serif';
  c.fillText(name, start + (span * k) / 2, base - 13 * s);
  c.beginPath();
  c.moveTo(start, base - 4 * s);
  c.lineTo(start, base);
  c.lineTo(start + span * k, base);
  c.lineTo(start + span * k, base - 4 * s);
  c.strokeStyle = ink;
  c.lineWidth = 1.7 * s;
  c.stroke();
  return [
    [x - 12 * s, y - 10 * s, x + 12 * s, y + 35 * s],
    [start - 5 * s, base - 22 * s, w, base + 5 * s],
  ];
}

// Una cuadrícula de dos píxeles basta para apartar los textos de los
// trazados y de las guías anteriores sin recorrer cada ruta por cada rótulo.
function occupancy(w, h, paths) {
  const cols = Math.ceil(w / 2);
  const occ = new Uint8Array(cols * Math.ceil(h / 2));
  function line([x, y], [u, v]) {
    const steps = Math.ceil(Math.max(Math.abs(x - u), Math.abs(y - v))) || 1;
    for (let i = 0; i <= steps; i++) {
      const a = (x + ((u - x) * i) / steps) >> 1;
      const b = (y + ((v - y) * i) / steps) >> 1;
      occ[b * cols + a] = 1;
    }
  }
  for (const { points } of paths) for (let i = 1; i < points.length; i++) line(points[i - 1], points[i]);
  function intersects(l, t, r, b) {
    for (let j = t >> 1; j <= b >> 1; j++)
      for (let i = l >> 1; i <= r >> 1; i++) if (occ[j * cols + i]) return true;
    return false;
  }
  return { line, intersects };
}

// Se reservan primero los trazados, luego los rótulos por prioridad. Cada
// candidato debe dejar visible el trazado y caber entero dentro del recorte.
function lettering(c, w, h, s, paths, stops, reserved) {
  const anchors = new Map(),
    marks = [],
    tracks = occupancy(w, h, paths);
  const compact = w < 480 || h < 295;
  const active = paths.find((p) => p.layer === 2);
  for (const { item, points } of paths)
    if (item.lift) {
      anchors.set(item.from, points[0]);
      anchors.set(item.to, points.at(-1));
    }
  const directions = [
    [1, 0],
    [-1, 0],
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
    [0, -1],
    [0, 1],
  ];
  // Los nombres largos pueden desplazarse sobre el borde de la guía.
  // Así Canal del Gallinero cabe también bajo la ladera en una pantalla plana.
  for (const a of [-1, 1]) for (const b of [-1, 1]) directions.push([a * 0.56, b], [a, b * 0.63]);
  function place(name, [x, y], dx, dy, main, focus = false) {
    const size = (main ? 13.5 : 11.6) * (compact ? 0.86 : 1);
    const font = (main ? '780 ' : '690 ') + size + 'px Inter, Arial, sans-serif';
    c.font = font;
    const rx = c.measureText(name).width / 2 + (focus ? 8 : 3) * s;
    const ry = size * 0.55 + (focus ? 5 : 2) * s;
    const options = [[dx, dy], ...directions.filter(([a, b]) => a !== dx || b !== dy)];
    for (const step of [12, 20, 29, 39, 50, 62, 77, 92]) {
      if (!main && step > 45) return;
      for (const [a, b] of options) {
        const tx = clamp(x + a * (rx + step * s), rx + 6, w - rx - 6);
        const ty = clamp(y + b * (ry + step * s * (Math.abs(a) === 1 ? 0.7 : 1)), ry + 6, h - ry - 6);
        const l = tx - rx,
          t = ty - ry,
          r = tx + rx,
          d = ty + ry;
        if (l < 5 || t < 5 || r > w - 5 || d > h - 5) continue;
        if (tracks.intersects(l - 3, t - 3, r + 3, d + 3)) continue;
        const u = clamp(x, l + 3, r - 3),
          v = clamp(y, t + 1, d - 1);
        // Tanto la caja como la guía hasta su borde dejan libres los
        // nombres ya colocados, incluida la etiqueta de la selección.
        const overlaps = ([x0, y0, x1, y1]) => {
          if (l < x1 + 3 && r > x0 - 3 && t < y1 + 3 && d > y0 - 3) return true;
          if (Math.min(x, u) > x1 || Math.max(x, u) < x0 || Math.min(y, v) > y1 || Math.max(y, v) < y0)
            return false;
          const n = Math.ceil(Math.hypot(u - x, v - y) / 2);
          for (let j = 1; j < n; j++) {
            const px = x + ((u - x) * j) / n,
              py = y + ((v - y) * j) / n;
            if (px > x0 && px < x1 && py > y0 && py < y1) return true;
          }
          return false;
        };
        if (reserved.some(overlaps)) continue;
        marks.push({ name, x, y, tx, ty, u, v, rx, ry, font, focus, main });
        reserved.push([l, t, r, d]);
        tracks.line([x, y], [u, v]);
        return true;
      }
    }
  }
  const priority = (id) => bases.has(id) || (active && (active.item.from === id || active.item.to === id));
  if (active) {
    const { item, points } = active;
    if (item.from) anchors.set(item.from, points[0]);
    if (item.to) anchors.set(item.to, points.at(-1));
    place(item.name, middle(points), 1, -1, true, true);
  }
  for (const important of [true, false]) {
    for (const [i, [id, dx, dy]] of names.entries()) {
      if (!!priority(id) !== important || (compact && !important && i >= 8)) continue;
      if (!anchors.has(id) || !stops[id] || active?.item.name === stops[id]) continue;
      const name = compact && id === 'cielo' && !important ? compactNames[id] : stops[id];
      if (!place(name, anchors.get(id), dx, dy, important) && important && compactNames[id])
        place(compactNames[id], anchors.get(id), dx, dy, false);
    }
  }
  for (const { x, y, u, v, focus } of marks) {
    const len = Math.hypot(u - x, v - y);
    const k = ((focus ? 2 : 5) * s) / len;
    c.beginPath();
    c.moveTo(x + (u - x) * k, y + (v - y) * k);
    c.lineTo(u, v);
    c.lineWidth = (focus ? 3.8 : 2.4) * s;
    c.strokeStyle = 'white';
    c.stroke();
    c.lineWidth = (focus ? 1.8 : 1) * s;
    c.strokeStyle = focus ? tag : '#56738c';
    c.stroke();
    if (focus) dot(c, [x, y], 3.7 * s, hot, 'white', 1.45 * s);
  }
  for (const { name, tx, ty, rx, ry, font, focus, main } of marks) {
    c.font = font;
    if (focus) {
      c.beginPath();
      c.roundRect(tx - rx, ty - ry, rx * 2, ry * 2, 6 * s);
      c.fillStyle = tag;
      c.strokeStyle = 'white';
      c.lineWidth = 3 * s;
      c.stroke();
      c.fill();
    } else {
      c.lineWidth = 3.5 * s;
      c.strokeStyle = 'rgba(251,254,255,.97)';
      c.strokeText(name, tx, ty);
    }
    c.fillStyle = focus ? 'white' : main ? ink : '#264b65';
    c.fillText(name, tx, ty);
  }
}

// Devuelve el selector de esta vista. u, v se miden desde la esquina
// superior izquierda, en fracciones del ancho y el alto visibles.
export function dibujarRecorrido(canvas, map, network, hechos, foco = '') {
  const w = canvas.clientWidth || canvas.width / 2,
    h = canvas.clientHeight || canvas.height / 2;
  if (!(w > 0 && h > 0)) return () => null;
  if (canvas.width < w * 2 || canvas.height < h * 2) {
    canvas.width = Math.max(canvas.width, Math.ceil(2 * w));
    canvas.height = Math.max(canvas.height, Math.ceil(2 * h));
    // Sin tamaño CSS explícito, el búfer ampliado haría que el lienzo
    // duplicara otra vez su tamaño visible en cada selección.
    if (canvas.style && canvas.clientWidth > w) canvas.style.width = w + 'px';
    if (canvas.style && canvas.clientHeight > h) canvas.style.height = h + 'px';
  }
  const c = canvas.getContext('2d');
  // El inventario puede incluir pistas todavía sin eje. No fabricar un
  // trazado desde el centro del sector ni incorporarlas a la selección.
  const routes = [...network.routes, ...network.lifts].filter((item) => item.line?.length > 1);
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const { line } of routes)
    for (const [x, z] of line) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
  if (!routes.length) {
    [x1, z1] = BOUNDS;
    x0 = -x1;
    z0 = -z1;
  }
  const s = clamp(Math.min(w / 560, h / 340), 0.8, 1.15);
  const k = Math.min((w - 32 * s) / (x1 - x0), (h - 46 * s) / (z1 - z0));
  const project = ([x, z]) => [w / 2 + (x - (x0 + x1) / 2) * k, h / 2 + (z - (z0 + z1) / 2) * k];
  const paths = routes.map((item) => {
    const points = item.line.map(project);
    const [x, y] = points[0],
      [u, v] = points.at(-1);
    // En un tramo breve, dos círculos de terminal taparían toda la pista.
    const short = !item.lift && Math.hypot(x - u, y - v) < 22 * s;
    return { item, points, short, layer: item.key === foco ? 2 : hechos.has(item.key) ? 1 : 0 };
  });
  c.save();
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  c.lineCap = c.lineJoin = 'round';
  relief(c, map, project, w, h);
  lines(c, paths, s);
  const reserved = furniture(c, w, h, k, s);
  lettering(c, w, h, s, paths, network.stops, reserved);
  c.restore();
  return selector(paths, w, h, foco);
}
