import { CanvasTexture } from 'three';
import fichas from '../datos/catalogo.json' with { type: 'json' };
import { Model } from './mallas.js';
import plan from '../datos/balizas.json' with { type: 'json' };
import { t } from './idioma.js';

const white = '#fbfdfe',
  navy = '#102c43';
export const levels = { novice: '#087c4e', easy: '#075aa6', intermediate: '#c32826', advanced: '#131b24', itinerary: '#ffb918' };
// Zona que firma el cartel de salida de cada contrarreloj. Sin entrada
// propia, el cartel lleva el nombre de la estación.
export const sectors = {
  ampriu: 'Debutantes',
  labert: 'Rincón del Cielo',
  cogulla: 'Cota 2000',
  marmotas: 'Gallinero',
  tempestades: 'Gallinero',
  quebrantahuesos: 'Cogulla',
};
// Los nombres van como en la estación. Lo que sólo dice qué hay dentro, en el
// idioma del juego.
export const places = {
  30820634: 'Colladeta Burger',
  98601333: 'Ampriu · 1900',
  98601334: 'Cafetería Ampriu',
  98602084: 'El Molino · 1500',
  116919991: 'Pizzería El Bosque',
  574819600: 'Cota 2000',
  574819604: t('rotulo.escuela'),
  1409766842: 'Deportes Güerri',
  1424637404: 'Bar Remascaro',
};

function text(c, name, x, y, h, color, maxW, heavy = false) {
  c.font = heavy ? 'italic 800 ' + h + 'px Barlow, sans-serif' : '750 ' + h + 'px Inter, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(name, x, y + h * 0.016, maxW);
}
function arrow(c, x, y, size, angle, color = white) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(-size * 0.51, -0.08 * size);
  c.lineTo(0, -size * 0.61);
  c.lineTo(0.51 * size, -size * 0.08);
  c.moveTo(0, -0.61 * size);
  c.lineTo(0, size * 0.58);
  c.strokeStyle = color;
  c.lineWidth = 0.225 * size;
  c.lineCap = 'square';
  c.lineJoin = 'miter';
  c.stroke();
  c.restore();
}
// Placa apaisada de cruce, dibujada en unidades de 450 × 60. Las dos
// casillas son independientes del texto para mantener su proporción
// incluso en «Diagonal del Royero».
function board(name, level, turn) {
  return (c) => {
    const ink = levels[level] ?? navy;
    const h = 60, w = 450;
    c.fillStyle = ink;
    c.fillRect(0, 0, w, h);
    c.fillStyle = white;
    c.fillRect(3,3,54,54);
    if(level) c.fillRect(61,3,54,54);
    arrow(c, 30, 30, 30, turn * Math.PI / 4, '#091628');
    if(level) {
      c.fillStyle = ink;
      c.beginPath();
      if(level === 'novice') c.arc(88,30,17,0,Math.PI*2);
      else if(level === 'easy') c.rect(71,13,34,34);
      else {
        c.moveTo(88,9);
        c.lineTo(109,30);
        c.lineTo(88,51);
        c.lineTo(67,30);
      }
      c.fill();
    }
    const start = level ? 129 : 73;
    c.save();
    c.translate(start, 31);
    c.scale(0.65,1);
    c.font = '765 46px Inter, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = white;
    c.fillText(name.toUpperCase(),0,0,(w-start-11)/0.65);
    c.restore();
  };
}
function emblems(c, x, y, s) {
  c.fillStyle = white;
  c.beginPath();
  c.moveTo(x - 0.67 * s, y + 0.39 * s);
  c.lineTo(x + 0.03 * s, y - 0.51 * s);
  c.lineTo(x + 0.21 * s, y - 0.132 * s);
  c.lineTo(x - 0.02 * s, y + 0.094 * s);
  c.lineTo(x - 0.08 * s, y - 0.012 * s);
  c.lineTo(x - 0.413 * s, y + 0.39 * s);
  c.fill();
  c.beginPath();
  c.moveTo(x - 0.244 * s, y + 0.39 * s);
  c.lineTo(x + 0.398 * s, y - 0.393 * s);
  c.lineTo(x + 0.754 * s, y + 0.39 * s);
  c.lineTo(x + 0.432 * s, y + 0.39 * s);
  c.lineTo(x + 0.301 * s, y + 0.114 * s);
  c.lineTo(x + 0.094 * s, y + 0.39 * s);
  c.fill();
}
function finish(c) {
  c.fillStyle = navy;
  c.fillRect(0, 0, 1008, 136);
  c.fillStyle = '#fa5125';
  c.fillRect(0, 125, 1008, 11);
  emblems(c, 127, 62, 70);
  emblems(c, 879, 62, 70);
  text(c, t('comun.meta').toUpperCase(), 491, 61, 110, white, 483, true);
  for (const x of [204, 761]) {
    c.fillStyle = '#557286';
    c.fillRect(x, 27, 3, 68);
  }
}

// Cada cara de cartel son dos piezas contiguas del mismo plano. La flecha
// depende sólo del color y del giro; el rótulo, del nombre y la dificultad.
// Un nombre con varias flechas ocupa así una sola pieza: con una cara por
// giro, seis contrarrelojes ya no cabían en la mitad del atlas. El corte
// cae en la franja de color entre la flecha y la casilla de dificultad.
const CUT = 61,
  ARROW = 53,
  NAME = 390 - ARROW;
export const arrowKey = (level, turn) => 'flecha-' + (levels[level] ?? navy) + '-' + turn;
export const faceKey = (name, level) => 'cara-' + name + '-' + (level ?? '');
export const sectorKey = (sector) => 'sector-' + (sectors[sector] ?? 'Cerler');
const piece = (draw, from, to, width) => (c) => {
  c.scale(width / (to - from), 51 / 60);
  c.translate(-from, 0);
  draw(c);
};

export function paintLabels(c, data) {
  const tiles = [];
  const printed = new Set();
  const once = (key, width, draw) => {
    if (printed.has(key)) return;
    printed.add(key);
    tiles.push([key, width, 51, draw]);
  };
  for (const [, , , sector, name, level, turn] of plan.boards) {
    once(arrowKey(level, turn), ARROW, piece(board('', level, turn), 0, CUT, ARROW));
    once(faceKey(name, level), NAME, piece(board(name, level, 0), CUT, 450, NAME));
    if (!sector) continue;
    once(arrowKey(null, turn), ARROW, piece(board('', null, turn), 0, CUT, ARROW));
    once(sectorKey(sector), NAME, piece(board(sectors[sector] ?? 'Cerler', null, 0), CUT, 450, NAME));
  }
  // Sólo la tinta de los hitos. Un mismo número sirve en toda la estación
  // y el nombre se repite sin volver a reservar una cara completa.
  const dark = new Set(fichas.filter(p=>p.level==='itinerary').map(p=>p.key));
  for (const prefix of ['numero-', 'natural-']) {
    let count = 0;
    for(const [,key,values] of plan.poles) {
      if(dark.has(key) !== (prefix === 'natural-')) continue;
      for(let i=5;i<values.length;i+=6) count=Math.max(count,values[i]);
    }
    for (let n = 1; n <= count; n++)
      tiles.push([prefix + n, 54, 42, (c) => text(c, String(n), 27, 21, 43, prefix==='natural-' ? navy : white, 47)]);
  }
  for (const {key,name} of fichas)
    tiles.push(['nombre-' + key, 100, 19, (c) => text(c, name.toUpperCase(), 50, 9.5, 16, dark.has(key)?navy:white, 94)]);
  for (const line of data.resort.lifts) {
    if (!line.seats) {
      const carpet = line.kind === 'magic_carpet';
      tiles.push([
        'lift' + line.id,
        244,
        50,
        (c) => {
          c.fillStyle = navy;
          c.fillRect(0, 0, 244, 50);
          c.fillStyle = carpet ? '#087c4e' : '#016eae';
          c.fillRect(0, 0, 46, 50);
          c.beginPath();
          c.strokeStyle = white;
          c.lineWidth = 3.1;
          c.lineCap = 'round';
          if (carpet) {
            c.moveTo(9, 38);
            c.lineTo(37, 25);
            c.moveTo(24, 30);
            c.lineTo(20, 21);
            c.lineTo(23, 16);
            c.moveTo(22, 18);
            c.lineTo(28, 18);
            c.moveTo(14, 32);
            c.lineTo(30, 25);
            c.moveTo(22, 10);
            c.lineTo(22, 11);
          } else {
            // Cable, varilla y plato de la percha de una plaza.
            c.fillStyle = white;
            c.ellipse(18.5, 37.5, 8, 3.2, 0.32, 0, 7);
            c.fill();
            c.beginPath();
            c.moveTo(8, 16);
            c.lineTo(38, 8);
            c.moveTo(27, 11);
            c.lineTo(24, 31);
            c.lineTo(19, 37);
          }
          c.stroke();
          text(c, line.name, 127, 24, 28, white, 147);
          arrow(c, 222, 25, 21, 0);
        },
      ]);
      continue;
    }
    tiles.push([
      'lift' + line.id,
      336,
      50,
      (c) => {
        c.fillStyle = '#102939';
        c.fillRect(0, 0, 336, 50);
        emblems(c, 32, 25, 31);
        text(c, line.name, 171, 24, 33, white, 210);
        c.fillStyle = white;
        c.fillRect(284, 7, 2, 36);
        text(c, String(line.seats), 310, 24, 33, white, 39);
      },
    ]);
  }
  for (const [key, name] of [
    ['cafeteria', t('rotulo.cafeteria')],
    ['elMolino', 'El Molino'],
  ]) {
    tiles.push([
      key,
      310,
      55,
      (c) => {
        c.fillStyle = '#efd4aa';
        c.fillRect(0, 0, 310, 55);
        c.font = 'italic 700 47px Georgia, serif';
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        c.fillStyle = '#392d2b';
        c.fillText(name, 155, 27, 281);
      },
    ]);
  }
  tiles.push([
    'viniloMolino',
    480,
    94,
    (c) => {
      c.font = '400 86px Inter, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#fffef6';
      c.fillText('El Molino', 240, 49, 460);
    },
  ]);
  tiles.push(['meta', 1008, 136, finish]);
  for (const [id, title] of Object.entries(places)) {
    if (id === '98601334') {
      // Letras independientes sobre el revestimiento de la esquina de Ampriu.
      tiles.push(
        [
          'place' + id,
          140,
          48,
          (c) => {
            c.font = '500 43px Inter, sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = white;
            c.fillText('cerler', 70, 24, 132);
          },
        ],
        [
          'cafeteriaAmpriu',
          48,
          48,
          (c) => {
            c.fillStyle = '#9fb526';
            c.beginPath();
            c.arc(24, 24, 22.64, 0, Math.PI * 2);
            c.fill();
            text(c, 'ampriu', 24, 19, 12, '#233126', 40);
            text(c, '& café', 24, 31, 12, white, 37);
          },
        ],
        [
          'entradaAmpriu',
          89,
          17,
          (c) => {
            text(c, t('rotulo.restaurante'), 32, 8, 11.8, white, 60);
            text(c, '& café', 74, 8, 11.8, '#c8dc50', 25);
          },
        ]
      );
      continue;
    }
    tiles.push([
      'place' + id,
      297,
      48,
      (c) => {
        c.fillStyle = id === '574819600' ? '#a92c20' : id === '98602084' ? '#57392a' : navy;
        c.fillRect(0, 0, 297, 48);
        emblems(c, 28, 24, 27);
        text(c, title, 169, 24, 32, white, 229);
      },
    ]);
  }
  tiles.push([
    'red',
    496,
    136,
    (c) => {
      c.beginPath();
      c.strokeStyle = '#e84813';
      c.lineWidth = 2.1;
      for (let i = 0; i < 502; i += 12) {
        c.moveTo(i, 0);
        c.lineTo(i, 136);
      }
      for (let j = 0; j < 137; j += 12) {
        c.moveTo(0, j);
        c.lineTo(496, j);
      }
      c.stroke();
      c.fillStyle = '#ff5a14';
      c.fillRect(0, 0, 496, 8);
      c.fillRect(0, 129, 496, 7);
    },
  ]);
  // Separadores para que la mipmap de un rótulo no contamine el adyacente.
  tiles.sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  // Reutilizar el espacio libre de las filas altas para las señales
  // pequeñas. Conserva la resolución de lectura sin ampliar la textura.
  const rows = [];
  let next = 0;
  const atlas = new Map();
  for (const [key, width, height, draw] of tiles) {
    const w = Math.round(width * 0.94),
      h = Math.round(height * 0.94);
    let row = rows.find((r) => r.x + w + 8 <= 2048);
    if (!row) {
      if (next + h + 8 > 1024) throw Error('Demasiados rótulos para el atlas');
      row = { x: 0, y: next };
      next += h + 8;
      rows.push(row);
    }
    const { x, y } = row;
    c.save();
    c.translate(x + 4, y + 4);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    c.scale(w / width, h / height);
    draw(c);
    c.restore();
    atlas.set(key, [x + 5, y + 5, w - 2, h - 2]);
    row.x += w + 8;
  }
  return atlas;
}

export class Labels {
  constructor(batches, data, pines) {
    this.batches = batches;
    const canvas = document.createElement('canvas');
    // Mantener las coordenadas del dibujo y las UV normalizadas. En un
    // teléfono el atlas de pinos ya llega a 1536 px. Evitar ampliarlo.
    const size = batches.gpu && batches.render.compact && pines.width === 1536 ? 1536 : 2048;
    if (size < 2048) this.labelData = data;
    canvas.width = canvas.height = size;
    const c = canvas.getContext('2d', { willReadFrequently: !batches.gpu });
    c.scale(size / 2048, size / 2048);
    this.tiles = paintLabels(c, data);
    c.drawImage(pines, 0, 1024, 2048, 1024);
    if (batches.gpu) {
      const t = new CanvasTexture(canvas);
      t.flipY = false;
      t.anisotropy = Math.min(4, batches.gpu.capabilities.getMaxAnisotropy());
      batches.material.uniforms.designs.value = t;
    } else {
      const api = batches.render.api;
      new Uint8Array(api.memory.buffer, api.letters(), 2048 * 2048 * 4).set(
        c.getImageData(0, 0, 2048, 2048).data
      );
      canvas.width = canvas.height = 0;
    }
  }
  upgradePines(image) {
    const atlas = this.batches.material.uniforms.designs.value;
    const canvas = atlas.image;
    const ctx = canvas.getContext('2d');
    // Al elegir Alta, recuperar también el tamaño original de los rótulos.
    // Las coordenadas de las balizas siguen siendo las mismas.
    if (this.labelData) {
      atlas.dispose();
      canvas.width = canvas.height = 2048;
      paintLabels(ctx, this.labelData);
      this.labelData = null;
    } else ctx.clearRect(0, 1024, 2048, 1024);
    ctx.drawImage(image, 0, 1024, 2048, 1024);
    atlas.needsUpdate = true;
  }
  // La lámina de El Molino va sobre los paños inclinados de Blender.
  // El origen y las dos secciones corresponden a trapezoid() en terminales.py.
  molino(x, y, z, yaw, scale) {
    const [u, v, w, h] = this.tiles.get('viniloMolino');
    this.batches
      .use(
        'viniloMolino',
        () => {
          const m = new Model();
          const depth = -3.759,
            corner = 1.035,
            face = 1.252;
          for (const side of [-1, 1]) {
            const end = (t, height) => {
              const r = 2.77 - ((height - 0.178) * 0.456) / 0.973 + 0.019;
              const i = Math.sign(t);
              return [
                side * i * (corner + Math.abs(t) * r * 0.5),
                height,
                depth + side * (face - depth + r * (1 - Math.abs(t) * (1 - Math.sqrt(0.75)))),
              ];
            };
            const stripe = [-1, 0, 0, 1];
            const pts = (j, y) =>
              j === 1
                ? [-corner * side, y, end(0, y)[2]]
                : j === 2
                  ? [corner * side, y, end(0, y)[2]]
                  : end(stripe[j], y);
            const edges = [0, 0.279, 0.721, 1];
            for (let i = 0; i < 3; i++)
              m.print(pts(i, 1.103), pts(i + 1, 1.103), pts(i + 1, 0.219), pts(i, 0.219), [
                u + edges[i] * w,
                v,
                (edges[i + 1] - edges[i]) * w,
                h,
              ]);
            const wall = (t, height) => [
              side * (3.805 - ((height - 0.178) * 0.456) / 0.973 + 0.019),
              height,
              depth - side * t,
            ];
            m.print(wall(-2.44, 1.103), wall(2.44, 1.103), wall(2.44, 0.219), wall(-2.44, 0.219), [
              u,
              v,
              w,
              h,
            ]);
          }
          return m;
        },
        2,
        false
      )
      .add(x, y, z, yaw, scale);
  }
  // Cara de cartel de 3,156 × 0,414 m: la flecha a la izquierda y el
  // rótulo a la derecha, con el mismo reparto que en board().
  panel(arrow, face, x, y, z, yaw) {
    const w = 3.156,
      left = (w * CUT) / 450,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const a = (left - w) / 2,
      b = left / 2;
    this.add(arrow, x + a * c, y, z + a * s, yaw, left, 0.414);
    this.add(face, x + b * c, y, z + b * s, yaw, w - left, 0.414);
  }
  add(key, x, y, z, yaw, w, h) {
    const rect = this.tiles.get(key);
    if (!rect) return;
    this.batches
      .use(
        'placa' + key,
        () => {
          const m = new Model();
          m.print([-0.5, 0.5, 0], [0.5, 0.5, 0], [0.5, -0.5, 0], [-0.5, -0.5, 0], rect);
          return m;
        },
        4,
        false
      )
      .add(x, y, z, yaw, w, h);
  }
}
