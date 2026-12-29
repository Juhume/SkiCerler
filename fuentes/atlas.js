import { clamp } from './dem.js';
import { labels } from './plano.js';

const palette = {
  novice: '#0a9762',
  easy: '#166fcf',
  intermediate: '#df4527',
  advanced: '#0e2033',
};

// Proyección isótropa del rectángulo 8 × 6,5 km, con el norte arriba.
// Las etiquetas son pulsables y comparten la misma selección que el teclado.
export function atlas(canvas, view) {
  const { app, network, stamps, point, stops } = view;
  const c = canvas.getContext('2d');
  const w = 800,
    h = 650,
    short = canvas.clientWidth < 430;
  const u = (x) => 400 + x / 10,
    v = (z) => 325 + z / 10;
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  c.drawImage(app.map, 0, 0, w, h);
  c.fillStyle = '#e2f0f3' + '77';
  c.fillRect(0, 0, w, h);
  c.lineCap = c.lineJoin = 'round';
  function stroke(line, color, width, dash = []) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.beginPath();
    for (const [x, z] of line) c.lineTo(u(x), v(z));
    c.stroke();
  }
  for (const { line } of app.data.paths) stroke(line, '#ffffffbb', 5.5);
  for (const path of app.data.paths)
    if (!path.lift) stroke(path.line, palette[path.level] ?? '#6e8490', short ? 3.7 : 2.9);
  for (const lift of network.lifts) {
    const done = stamps.has(lift.id);
    stroke(lift.line, done ? '#016758' : '#112b3e', done ? 5 : 3.4, [8, 7]);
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
    stroke(view.trace, '#fff', 10);
    stroke(view.trace, '#fe5a25', 5);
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
  const hit = [];
  const compact = new Set(['molino', 'cota', 'cielo', 'cogulla', 'pico', 'ampriu', 'basibe', 'castanesa']);
  for (const [id, p] of stops) {
    const x = u(p.x),
      y = v(p.z),
      active = point.stop === id;
    const show = !short || compact.has(id) || active;
    const size = short ? 25 : 18;
    if (show) {
      const text = network.stops[id];
      c.font = '680 ' + size + 'px Inter, sans-serif';
      const width = c.measureText(text).width + 21,
        height = size + 14;
      const left = clamp((labels[id][0] * w) / 724 - width / 2, 10, w - width - 10);
      const top = clamp((labels[id][1] * h) / 588 - height / 2, 10, h - height - 10);
      c.strokeStyle = active ? '#e55122' : '#203848ad';
      c.lineWidth = active ? 3 : 1.75;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(left + width / 2, top + height / 2);
      c.stroke();
      hit.push({ id, left, top, width, height, text, active });
    }
    dot(x, y, active ? 9 : 5.5, active ? '#ff5926' : '#122e40');
  }
  if (point.valley) {
    const count = point.current ? app.run.itinerary.count : 0;
    view.route.stops.forEach(({ x, z }, i) => {
      dot(u(x), v(z), short ? 11 : 8, i < count ? '#52e3b2' : '#ffd15e', '#132336', 3);
    });
  }
  for (const { left, top, width, height, text, active } of hit) {
    c.fillStyle = active ? '#ff602b' : '#0a2235eb';
    c.beginPath();
    c.roundRect(left, top, width, height, 7);
    c.fill();
    c.fillStyle = active ? '#142231' : '#fff';
    c.textBaseline = 'middle';
    c.fillText(text, left + 10, top + height / 2 + 1);
  }
  if (point.current || view.active) {
    const s = app.run;
    c.save();
    c.translate(u(s.x), v(s.z));
    c.rotate(s.yaw);
    c.fillStyle = '#092035';
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(0, -18);
    c.lineTo(12, 13);
    c.lineTo(0, 7);
    c.lineTo(-12, 13);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }
  if (!point.current) {
    dot(u(point.x), v(point.z), 16, '#ff592644', '#ff5926', 3);
    dot(u(point.x), v(point.z), 8.5, '#ff5926', '#fff', 4);
  }
  c.fillStyle = '#0c2438';
  c.font = '750 20px Inter, sans-serif';
  c.fillText('N', 755, 51);
  c.beginPath();
  c.moveTo(762, 14);
  c.lineTo(773, 39);
  c.lineTo(762, 34);
  c.lineTo(751, 39);
  c.closePath();
  c.fill();
  c.font = '680 17px Mono, monospace';
  c.fillText('1 km', 708, 605);
  c.beginPath();
  c.strokeStyle = '#0c2438';
  c.lineWidth = 3;
  c.moveTo(676, 615);
  c.lineTo(676, 623);
  c.lineTo(776, 623);
  c.lineTo(776, 615);
  c.stroke();
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * w) / rect.width,
      y = ((e.clientY - rect.top) * h) / rect.height;
    const tag = hit.findLast(
      (b) => x >= b.left && y >= b.top && x <= b.left + b.width && y <= b.top + b.height
    );
    if (tag) return view.select(tag.id);
    const spot = Array.from(stops.values()).find(
      (p) => Math.hypot(u(p.x) - x, v(p.z) - y) < (short ? 17 : 11)
    );
    if (spot) return view.select(spot.stop);
    view.pick(x * 10 - 4000, y * 10 - 3250);
  };
}
