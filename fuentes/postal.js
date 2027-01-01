import { distanceParts, height, speed } from './unidades.js';
import { t } from './idioma.js';

const dark = '#071e2d',
  paper = '#f7faf8',
  ice = '#c1e7f2',
  red = '#ff642f';
const measure = (m) => distanceParts(m, { long: true }).join(' ').toUpperCase();
export function visits(log) {
  const arrived = new Set([log.start]);
  for (const entry of log.entries) arrived.add(log.network.byKey.get(entry.key).to);
  return arrived;
}

// El plano registra los ejes de los itinerarios terminados. Se dibujan una
// vez aunque se repitan. Los números inferiores sí incluyen cada repetición.
export function drawPostcard(canvas, map, log) {
  const c = canvas.getContext('2d');
  const stops = log.network.stops;
  const visited = visits(log);
  const routes = Array.from(new Set(log.entries.map((e) => log.network.byKey.get(e.key))));
  const last = log.last;
  if (!last) return;
  const text = (s, x, y, style, tint, width, align = 'left') => {
    c.font = style;
    c.fillStyle = tint;
    c.textAlign = align;
    c.fillText(s, x, y, width);
  };
  const display = (size) => 'italic 800 ' + size + 'px Barlow, sans-serif';
  const small = (size) => '500 ' + size + 'px Mono, monospace';
  const rect = (color, x, y, w, h) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const line = (points, color, size, dash = []) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.setLineDash(dash);
    c.strokeStyle = color;
    c.lineWidth = size;
    c.stroke();
  };
  const dot = (x, y, n, color) => {
    c.beginPath();
    c.arc(x, y, n, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  };
  c.save();
  c.scale(canvas.width / 1600, canvas.height / 1000);
  rect(dark, 0, 0, 1600, 1000);
  c.save();
  c.globalAlpha = 0.1;
  c.drawImage(map, -540, -260, 1800, 1462.5);
  c.restore();

  // Mantener la relación UTM 1:1 en el plano y el norte arriba. El recorte
  // se adapta desde una bajada corta hasta una travesía completa de Cerler.
  const path = routes.flatMap((r) => r.line);
  const xs = path.map((p) => p[0]),
    zs = path.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs);
  const k = Math.min(740 / Math.max(900, x1 - x0), 565 / Math.max(700, z1 - z0));
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const u = (x) => 1110 + (x - cx) * k,
    v = (z) => 422 + (z - cz) * k;
  c.save();
  c.beginPath();
  c.moveTo(709, 0);
  c.lineTo(1600, 0);
  c.lineTo(1600, 780);
  c.lineTo(553, 780);
  c.closePath();
  c.clip();
  rect('#c1d9e0', 540, 0, 1060, 780);
  c.drawImage(map, u(-4000), v(-3250), 8000 * k, 6500 * k);
  // El relieve sólo cubre los 8 × 6,5 km del modelo. Fundir los bordes
  // con el papel deja intacta la escala y mantiene visible toda la línea.
  for (const [x, z, dx, dz] of [
    [u(-4000), 0, 106, 0],
    [u(4000), 0, -106, 0],
    [0, v(-3250), 0, 90],
    [0, v(3250), 0, -90],
  ]) {
    const fade = c.createLinearGradient(x, z, x + dx, z + dz);
    fade.addColorStop(0, '#c1d9e0');
    fade.addColorStop(1, '#c1d9e000');
    rect(fade, 540, 0, 1060, 780);
  }
  rect('#ceeaf438', 540, 0, 1060, 780);
  for (let i = 0; i < 8; i++) {
    line(
      [
        [620 + 140 * i, 0],
        [620 + 140 * i, 780],
      ],
      '#ffffff4d',
      1.8
    );
    line(
      [
        [540, 760 - 140 * i],
        [1600, 760 - 140 * i],
      ],
      '#ffffff4d',
      1.8
    );
  }
  c.lineCap = c.lineJoin = 'round';
  for (const route of routes) {
    const p = route.line.map(([x, z]) => [u(x), v(z)]);
    line(p, paper, 16);
  }
  for (const r of routes)
    line(
      r.line.map(([x, z]) => [u(x), v(z)]),
      r.lift ? dark : '#ff4818',
      r.lift ? 7 : 9,
      r.lift ? [12, 11] : []
    );
  for (const r of routes) {
    const [x, z] = r.line.at(-1);
    dot(u(x), v(z), 9, paper);
    dot(u(x), v(z), 5, dark);
  }
  const [x, z] = last.line.at(-1);
  dot(u(x), v(z), 21, dark);
  dot(u(x), v(z), 17, paper);
  dot(u(x), v(z), 12, red);
  c.restore();

  line(
    [
      [709, 0],
      [553, 780],
    ],
    red,
    12
  );
  rect(dark, 738, 38, 575, 51);
  line(
    [
      [760, 63],
      [800, 63],
    ],
    red,
    7
  );
  text(t('jornada.bajada', { n: 2 }), 816, 72, small(25), paper, 114);
  line(
    [
      [950, 63],
      [994, 63],
    ],
    paper,
    5,
    [9, 8]
  );
  text(t('comun.remontes'), 1010, 72, small(25), paper, 135);
  dot(1160, 63, 10, red);
  text(t('postal.llegada'), 1181, 72, small(25), paper, 120);
  dot(1519, 70, 43, dark);
  text('N', 1519, 66, small(22), paper, 40, 'center');
  const needle = new Path2D('M1519 70 1532 97 1519 91 1506 97Z');
  c.fillStyle = red;
  c.fill(needle);

  c.save();
  c.translate(68, 62);
  c.scale(1.48, 1.48);
  c.fillStyle = red;
  c.fill(
    new Path2D(
      'M.8 38 32 2l5.2 14.6-8.6 9.8-1.6-5.3L12.4 38Z M22 38 47.4 8.6 61.5 38H48.4l-5.1-11.2L33.6 38Z'
    )
  );
  c.restore();
  text(t('jornada.mia').toUpperCase(), 190, 100, small(33), paper, 382);
  text('CERLER', 55, 313, display(231), paper, 565);
  text(t('postal.pirineo'), 69, 364, small(25), ice, 498);
  line(
    [
      [69, 403],
      [572, 403],
    ],
    '#bfe5f471',
    2
  );
  text(measure(log.meters), 59, 550, display(163), red, 480);
  text(t('postal.desde', { lugar: stops[log.start].toUpperCase() }), 70, 621, small(29), ice, 468);
  text(stops[log.stop], 68, 706, '750 53px Inter, sans-serif', paper, 455);
  text(t('postal.ultima'), 70, 742, small(22), ice, 462);

  rect(paper, 0, 780, 1600, 158);
  const data = [
    [height(log.drop), t('postal.desnivel')],
    [log.descents, t('jornada.bajada', { n: log.descents }).toUpperCase()],
    [log.lifts, t('jornada.subida', { n: log.lifts }).toUpperCase()],
    [speed(log.maxSpeed), t('meta.maxima').toUpperCase()],
    [visited.size + ' / ' + Object.keys(stops).length, t('jornada.zonasVisitadas').toUpperCase()],
  ];
  for (const [i, [value, label]] of data.entries()) {
    const x = 62 + i * 306;
    if (i) rect('#a9c5d0', x - 37, 811, 2, 94);
    text(value, x, 866, display(76), dark, 253);
    text(label, x, 907, small(24), dark, 253);
  }
  text(t('postal.simulacion'), 58, 979, small(23), ice, 400);
  text(
    t('postal.creditos'),
    1540,
    979,
    '500 22px Inter, sans-serif',
    ice,
    1050,
    'right'
  );
  c.restore();
}

export function savePostcard(canvas, message, filename) {
  canvas.toBlob((blob) => {
    if (!blob) {
      message(t('postal.fallo'));
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }, 'image/png');
}
