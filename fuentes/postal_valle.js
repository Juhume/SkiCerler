import { raceTime, speedText } from './esqui.js';
import { clamp } from './dem.js';

const dark = '#092333',
  paper = '#f9fbf8',
  ice = '#b9e8ef',
  orange = '#ff662c';
// Vista desde el norte. Un píxel horizontal por nodo de 4 m. El plano se
// inclina hacia la vertical al acercarse a El Molino, como en un mapa de
// pistas. Así se ven las curvas del valle sin perder el perfil de la cresta.
const u = (x) => 540 - (x + 1720) * 0.25;
const v = (z, h) => {
  const near = clamp((1200 - z) / 3200, 0, 1);
  return 286 + (2200 - z) * (0.102 + 0.028 * near) + (2650 - h) * (0.23 - 0.121 * near);
};

// Dibujar una sola vez al pedir la postal. Cada columna avanza desde el
// valle hasta la cresta. Un punto sólo rellena lo que asoma por encima del
// horizonte actual. Sin lecturas de WebGL ni otra descarga cartográfica.
function panorama(c, { h, n, extent, step }) {
  const w = 1080,
    height = 1116;
  const bitmap = c.createImageData(w, height),
    pixels = bitmap.data;
  const horizon = new Int16Array(w).fill(height);
  // El anillo de 4 m cubre toda la postal hasta 29 píxeles por debajo
  // del borde inferior. No es necesario leer las teselas exteriores.
  const inverse = 1 / (step * 2);
  const x0 = (extent + 440) / step;
  for (let row = 1; row < n - 1; row++) {
    const z = row * step - extent;
    const origin = row * n + x0;
    const fog = 0.07 + clamp((z - 550) / 3900, 0, 1) * 0.47;
    for (let i = 0; i < w; i++) {
      const index = origin - i;
      const y = h[index];
      const top = Math.max(0, Math.round(v(z, y)));
      const last = horizon[i];
      if (top >= last) continue;
      horizon[i] = top;
      const dx = (h[index + 1] - h[index - 1]) * inverse;
      const dz = (h[index + n] - h[index - n]) * inverse;
      const normal = 1 / Math.sqrt(1 + dx * dx + dz * dz);
      const lit = clamp(normal * (0.56 - 0.74 * dx + 0.39 * dz), 0, 1);
      const snow = clamp((normal - 0.6) * 3.2, 0, 1);
      const tint = clamp((y - 1490) * 0.0014, 0, 1);
      const b = clamp(0.19 + 0.23 * snow + 0.69 * lit + 0.118 * tint - 0.13 * Math.abs(dx), 0, 1);
      const light = b * (1 - fog);
      const red = 23 + 228 * light + fog * 140;
      const green = 55 + 195 * light + fog * 135;
      const blue = 82 + 160 * light + fog * 127;
      for (let j = top, k = 4 * (top * w + i); j < last; j++, k += 4 * w) {
        pixels[k] = red;
        pixels[k + 1] = green;
        pixels[k + 2] = blue;
        pixels[k + 3] = 255;
      }
    }
  }
  c.putImageData(bitmap, 0, 0);
  c.save();
  c.globalCompositeOperation = 'destination-over';
  const air = c.createLinearGradient(0, 0, 0, 316);
  air.addColorStop(0, '#183b59');
  air.addColorStop(0.51, '#5989a1');
  air.addColorStop(1, '#ffdbb0');
  c.fillStyle = air;
  c.fillRect(0, 0, w, height);
  c.restore();
}

export function drawValleyCard(canvas, grid, card) {
  const c = canvas.getContext('2d');
  c.save();
  panorama(c, grid);
  const write = (text, x, y, font, color = paper, align = 'left', width = 1000) => {
    c.font = font;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(text, x, y, width);
  };
  const headline = (size) => 'italic 800 ' + size + 'px Barlow, sans-serif';
  const number = (size) => '600 ' + size + 'px Mono, monospace';
  const body = (size) => '740 ' + size + 'px Inter, sans-serif';
  const end = card.passages.at(-1),
    first = card.passages[0];
  const gradient = c.createLinearGradient(0, 0, 0, 260);
  gradient.addColorStop(0, '#082437e6');
  gradient.addColorStop(1, '#0e334800');
  c.fillStyle = gradient;
  c.fillRect(0, 0, 1080, 260);
  c.save();
  c.translate(49, 44);
  c.scale(1.47, 1.47);
  c.fillStyle = orange;
  for (const path of document.querySelectorAll('#brand .mark path'))
    c.fill(new Path2D(path.getAttribute('d')));
  c.restore();
  write('CERLER', 157, 103, headline(96));
  write('MONTAÑA LIBRE', 1027, 61, number(23), ice, 'right');
  write('Mi bajada al valle', 1027, 110, body(44), paper, 'right');

  // Los saltos al recuperar la posición no forman parte del recorrido.
  c.lineJoin = c.lineCap = 'round';
  c.save();
  c.beginPath();
  c.rect(0, 155, 1080, 961);
  c.clip();
  c.beginPath();
  let previous;
  for (const [x, z, height, recovered] of card.trace) {
    const X = u(x),
      Y = v(z, height);
    if (previous === recovered) c.lineTo(X, Y);
    else c.moveTo(X, Y);
    previous = recovered;
  }
  for (const [tone, thickness] of [
    ['#0624398c', 18],
    [paper, 13],
    [orange, 8],
  ]) {
    c.strokeStyle = tone;
    c.lineWidth = thickness;
    c.stroke();
  }
  c.restore();
  for (let i = 0; i < card.passages.length; i++) {
    const station = card.passages[i],
      x = u(station.x),
      y = v(station.z, station.y);
    const right = i === 1 || i === 4;
    const offset = [-14, -12, -32, -5, 37, 0][i];
    const labelX = right ? x + 43 : x - (i === 2 ? 356 : 300),
      labelY = clamp(y + offset, 194, 1056);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(right ? labelX + 4 : labelX + 254, labelY);
    c.lineWidth = 4;
    c.strokeStyle = dark;
    c.stroke();
    c.beginPath();
    c.arc(x, y, 13, 0, Math.PI * 2);
    c.fillStyle = dark;
    c.fill();
    c.beginPath();
    c.arc(x, y, 8, 0, Math.PI * 2);
    c.fillStyle = i === 5 ? orange : '#ffca5b';
    c.fill();
    c.beginPath();
    c.roundRect(labelX, labelY - 45, 258, 90, 16);
    c.fillStyle = '#092333f2';
    c.fill();
    write(station.name, labelX + 17, labelY - 5, body(31), paper, 'left', 222);
    write(
      raceTime(station.clock, false) + ' · ' + Math.round(station.y) + ' m',
      labelX + 17,
      labelY + 28,
      number(23),
      ice,
      'left',
      222
    );
  }
  c.fillStyle = dark;
  c.fillRect(0, 1116, 1080, 234);
  c.fillStyle = orange;
  c.fillRect(0, 1116, 1080, 6);
  const stats = [
    ['DISTANCIA', (card.meters / 1000).toFixed(2).replace('.', ',') + ' km'],
    ['DESNIVEL', Math.round(first.y - end.y) + ' m'],
    ['TIEMPO', raceTime(end.clock)],
  ];
  for (let i = 0; i < stats.length; i++) {
    const x = [50, 391, 727][i];
    write(stats[i][0], x, 1165, number(23), ice);
    write(stats[i][1], x, 1241, headline(78), paper, 'left', 300);
  }
  write(
    '5/5 PASOS   ·   ' +
      (card.recovered
        ? card.recovered + (card.recovered === 1 ? ' RESCATE' : ' RESCATES')
        : 'SIN RESCATES') +
      '   ·   MÁXIMA ' +
      speedText(card.maxSpeed) +
      ' km/h',
    51,
    1288,
    number(24),
    '#ffb490',
    'left',
    978
  );
  write(
    'Simulación de esquí   /   Relieve IGN · PNOA   /   © OpenStreetMap   /   Cerler',
    51,
    1325,
    '500 20px Inter, sans-serif',
    ice,
    'left',
    978
  );
  c.restore();
}
