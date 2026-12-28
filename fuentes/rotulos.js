import { CanvasTexture } from 'three';
import { Model } from './mallas.js';
import { CIRCUITS } from './circuitos.js';

const white = '#fbfdfe',
  navy = '#102c43';
export const levels = { novice: '#087c4e', easy: '#075aa6', intermediate: '#c32826', advanced: '#1a252f' };
export const colors = {
  ampriu: levels.novice,
  labert: levels.easy,
  cogulla: levels.intermediate,
  marmotas: levels.advanced,
};
export const sectors = {
  ampriu: 'Debutantes',
  labert: 'Rincón del Cielo',
  cogulla: 'Cota 2000',
  marmotas: 'Gallinero',
};
export const junctions = [
  'Rincón del Cielo',
  'Ampriu',
  'Basibé',
  'Cresta',
  'Pinar',
  'Abedules',
  'Barranco',
  'Sarrau',
  'Robellons',
  'Farnuserals',
  'Fontanals',
  'Els Salineras',
  'El Royero',
  'Urogallo',
  'La Rabosa',
  'Nou Fonts',
  'Perdiz Blanca',
  'Canal del Gallinero',
  'Les Pllanes',
  'Las Codornices',
];
export const turns = { ampriu: -Math.PI * 0.375, marmotas: Math.PI * 0.25 };
export const places = {
  30820634: 'Colladeta Burger',
  98601333: 'Ampriu · 1900',
  98601334: 'Cafetería Ampriu',
  98602084: 'El Molino · 1500',
  116919991: 'Pizzería El Bosque',
  574819600: 'Cota 2000',
  574819604: 'Escuela de esquí',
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
function arrow(c, x, y, size, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(-size * 0.51, -0.08 * size);
  c.lineTo(0, -size * 0.61);
  c.lineTo(0.51 * size, -size * 0.08);
  c.moveTo(0, -0.61 * size);
  c.lineTo(0, size * 0.58);
  c.strokeStyle = white;
  c.lineWidth = 0.195 * size;
  c.lineCap = 'square';
  c.lineJoin = 'miter';
  c.stroke();
  c.restore();
}
function board(name, color, w, h, angle = 0) {
  return (c) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#e8f4fc';
    c.lineWidth = 2.3;
    c.beginPath();
    c.roundRect(5, 5, w - 10, h - 10, 6);
    c.stroke();
    text(c, name, (w - h * 0.75) / 2, h * 0.505, h * 0.615, white, w - h * 1.35);
    arrow(c, w - h * 0.55, h * 0.5, h * 0.465, angle);
    for (const x of [12, w - 12]) {
      c.fillStyle = '#b9ccdb';
      c.beginPath();
      c.arc(x, h * 0.5, 2.1, 0, 6.29);
      c.fill();
    }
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
function badge(c, name, n, color) {
  c.beginPath();
  c.arc(40, 40, 37.5, 0, 6.29);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = white;
  c.lineWidth = 2.4;
  c.stroke();
  text(c, String(n), 40, 36, 43, white, 56);
  text(c, name.toUpperCase(), 40, 59, 9, white, 55);
}
function finish(c) {
  c.fillStyle = navy;
  c.fillRect(0, 0, 1008, 136);
  c.fillStyle = '#fa5125';
  c.fillRect(0, 125, 1008, 11);
  emblems(c, 127, 62, 70);
  emblems(c, 879, 62, 70);
  text(c, 'META', 491, 61, 110, white, 483, true);
  for (const x of [204, 761]) {
    c.fillStyle = '#557286';
    c.fillRect(x, 27, 3, 68);
  }
}

export function paintLabels(c, data) {
  const tiles = [];
  for (const a of CIRCUITS) {
    tiles.push([a.slug, 496, 96, board(a.title, colors[a.slug], 496, 96)]);
    tiles.push([a.slug + '-sector', 496, 96, board(sectors[a.slug], navy, 496, 96)]);
    if (turns[a.slug]) {
      tiles.push([a.slug + '-turn', 496, 96, board(a.title, colors[a.slug], 496, 96, turns[a.slug])]);
      tiles.push([a.slug + '-turn-sector', 496, 96, board(sectors[a.slug], navy, 496, 96, turns[a.slug])]);
    }
    for (let n = 1; n <= (a.slug === 'ampriu' ? 2 : 12); n++)
      tiles.push([a.slug + n, 80, 80, (c) => badge(c, a.title, n, colors[a.slug])]);
  }
  for (const name of junctions) {
    const path = data.paths.find((p) => p.name === name && !p.lift && p.level);
    if (path) tiles.push(['run' + name, 320, 64, board(name, levels[path.level], 320, 64)]);
  }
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
            c.moveTo(9, 15);
            c.lineTo(36, 9);
            c.moveTo(23, 12);
            c.lineTo(23, 32);
            c.moveTo(15, 35);
            c.lineTo(31, 35);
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
    ['cafeteria', 'Cafetería'],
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
            text(c, 'restaurante', 32, 8, 11.8, white, 60);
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
    canvas.width = canvas.height = 2048;
    const c = canvas.getContext('2d', { willReadFrequently: !batches.gpu });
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
    }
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
