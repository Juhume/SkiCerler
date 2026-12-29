// Peto de alta visibilidad. El patrón se construye en milímetros alrededor
// de la chaqueta elegida. Sus dos delanteros, espalda y hombros comparten
// los cantos, pero el peto se puede exponer por separado.
import { Vector3 } from 'three';

const lime = 0xb9ef35, tape = 0x9ca9b9, ink = 0x141920;
const rad = Math.PI / 180;
const vec = (p) => new Vector3(...p);
const mix = (a, b, t) => a + (b - a) * t;
const fade = (v) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
const bell = (v, width) => Math.exp(-((v / width) ** 2));

const cuts = [
  { center: 2, stripe: 1, side: 2, arch: 2, levels: [0, 7, 63, 104, 173, 214, 231, 262, 314, 401, 515] },
  { center: 4, stripe: 2, side: 4, arch: 5, levels: [
    0, 7, 27, 44, 63, 104, 138, 173, 214, 231, 238, 250, 272, 307, 345, 386, 431, 474, 500, 515,
  ] },
  { center: 9, stripe: 4, side: 7, arch: 10, levels: [
    0, 7, 14, 23, 35, 50, 63, 67, 83, 100, 104, 118, 138, 157, 173, 177, 191, 210, 214, 222,
    231, 234, 239, 249, 265, 283, 303, 324, 348, 373, 398, 421, 446, 469, 489, 503, 515,
  ] },
];

// La tela cruza las hendiduras de una costura o una cámara de plumas sin
// calcar sus valles. Se conserva holgura delante de los bolsillos y tiradores.
function surface(style, at) {
  const flat = style.bibOnly, down = style.design === 'duna';
  return (angle, h) => {
    const t = rad * angle, x = Math.sin(t), z = Math.cos(t);
    const front = Math.max(0, -z), side = Math.abs(x);
    const loose = 1 - fade((h - 225) / 210);
    const hem = flat ? 9 : 11 + 12 * x*x + 46 * front**3;
    const wave = 6 * Math.sin(3*t + h / 106) + 3 * Math.sin(5*t - h / 97);
    const y = 10 + h + (hem - 10) * loose + wave * (0.32 + 0.53 * loose);
    const high = at.edge(-1, angle) - 0.7, low = at.edge(0, angle) + 0.7;
    const point = h => vec(at(angle, Math.max(low, Math.min(high, h)), 0)).multiplyScalar(1000);
    const q = point(y);
    let fill = 0;
    for (const delta of [-35, 35]) {
      const neighbor = point(y + delta);
      fill = Math.max(fill, (neighbor.x - q.x) * x + (neighbor.z - q.z) * z);
    }
    const ripple = Math.sin(9*t + h / 64) * 3.8 + Math.sin(5*t - h / 32) * 2.8;
    const fold = bell(h - 46 - 27*x, 22) - bell(h - 74 - 27*x, 17);
    const extra = (style.studio ? 13 : style.detail ? 17 : 26) + (down ? 4 : 0);
    const lift = extra + 0.59 * Math.min(fill, 27) + 8 * front**4
      + loose * (5 + ripple + 5 * fold) + 5 * side * Math.sin(4*t - h / 41);
    q.x += x * lift;
    q.z += z * lift;
    q.y = y;
    const ao = 0.99 - 0.13 * side**6 + loose * (0.008 * ripple + 0.046 * fold);
    return { point: q.multiplyScalar(0.001), ao };
  };
}

function panel(cut, sample, front, sign) {
  const { center, stripe, side, levels } = cut;
  const rows = levels.map((h) => {
    const tilt = fade((h - 231) / 72);
    const w = h < 232 ? 90 : 54 + 36 * Math.exp(-(h - 231) / 17) + 2 * tilt + 3 * Math.max(0, (h - 482) / 33) ** 2.5;
    const radius = Math.max(0, 1 - h / 51);
    // Las esquinas inferiores son redondeadas. El escote empieza en la
    // parte alta del cierre y se abre hasta el hombro.
    const neck = front ? 12 * (1 - Math.sqrt(1 - radius * radius))
      + 22 * Math.max(0, (h - 309) / 206) ** 1.24 : 0;
    const inner = 30 + 0.6 * fade((h - 320) / 195) + 2.8 * Math.max(0, (h - 480) / 35) ** 2.4;
    const outer = inner + 13.4;
    return Array.from({ length: center + stripe + side + 1 }, (_, i) => {
      const d = i <= center ? mix(neck, inner, i / center)
        : i <= center + stripe ? mix(inner, outer, (i - center) / stripe)
        : mix(outer, w, (i - center - stripe) / side);
      const node = sample(sign * (front ? 180 - d : d), h);
      if (!front) {
        const rise = fade((h - 430) / 85) * fade((51 - d) / 25);
        node.point.y += rise * (0.024 + 0.013 * fade((d - 9) / 15));
        node.point.z -= rise * 0.012;
      }
      return node;
    });
  });
  // La sisa se tensa entre la axila y el hombro. Suavizamos los pequeños
  // cambios de anchura que introduciría cada costura de la prenda inferior.
  for (let i = 1; i < rows[0].length; i++) {
    const x = rows.map(row => row[i].point.x);
    for (let j = levels.indexOf(231) + 1; j < levels.length - 1; j++) {
      if (levels[j] > 280) rows[j][i].point.x = 0.46 * x[j] + 0.27 * (x[j - 1] + x[j + 1]);
    }
  }
  const color = (j, i) => {
    const h = levels[j];
    if (h < 7) return ink;
    if (h >= 63 && h < 104 || h >= 173 && h < 214) return tape;
    return h >= 214 && i >= center && i < center + stripe ? tape : lime;
  };
  return { rows, color, forward: front !== (sign > 0) };
}

// Al coser las piezas, las uniones conservan una normal común incluso en
// los cambios de material. Sólo se comparten índices del mismo acabado.
function join(cloths) {
  const edges = new Map();
  for (const { rows } of cloths) rows.forEach((row, j) => {
    row.forEach((node, i) => {
      node.normal = new Vector3();
      if (!i || !j || i === row.length - 1 || j === rows.length - 1) {
        const key = node.point.toArray().map(x => Math.round(x * 1e6)).join('/');
        const seam = edges.get(key);
        if (seam) {
          row[i] = seam;
          return;
        }
        edges.set(key, node);
      }
      node.ids = {};
    });
  });
  // Las dos esquinas redondeadas del delantero son cortes muy oblicuos.
  // El área del triángulo evita que un extremo corto deforme la iluminación.
  const u = new Vector3(), v = new Vector3();
  function add(p, q, r, sign) {
    u.subVectors(q.point, p.point).cross(v.subVectors(r.point, p.point)).multiplyScalar(sign);
    for (const node of [p, q, r]) node.normal.add(u);
  }
  for (const { rows, forward } of cloths) {
    const sign = forward ? 1 : -1;
    for (let j = 1; j < rows.length; j++) for (let i = 1; i < rows[j].length; i++) {
      const p = rows[j - 1][i - 1], q = rows[j][i];
      add(p, rows[j - 1][i], q, sign);
      add(p, q, rows[j][i - 1], sign);
    }
  }
  for (const { rows } of cloths) for (const row of rows) for (const node of row) node.normal.normalize();
}

function sew(a, cloth) {
  const { rows, color, forward } = cloth;
  function vertex(j, i, tint) {
    const node = rows[j][i];
    return node.ids[tint] ??= a.pt(node.point.toArray(), node.normal, tint, node.ao,
      tint === tape ? 0.31 : tint === ink ? 0.025 : 0.044);
  }
  for (let j = 0; j + 1 < rows.length; j++) {
    for (let i = 0; i + 1 < rows[j].length; i++) {
      const c = color(j, i);
      const p = vertex(j, i, c), q = vertex(j, i + 1, c);
      const r = vertex(j + 1, i + 1, c), s = vertex(j + 1, i, c);
      if (forward) a.quad(p, q, r, s);
      else a.quad(p, s, r, q);
    }
  }
}

function shoulder(cut, back, front, sign) {
  const { center, stripe, arch } = cut;
  const rear = back.rows.at(-1), chest = front.rows.at(-1);
  const start = center - Math.max(1, Math.round(center / 3));
  const rows = Array.from({ length: arch + 1 }, (_, j) => {
    const t = j / arch, lift = Math.sin(Math.PI * t);
    return chest.map(({ point: p }, i) => {
      const k = i < center ? mix(start, center, i / center) : i;
      const lo = Math.floor(k), hi = Math.ceil(k);
      const q = rear[lo].point.clone().lerp(rear[hi].point, k - lo);
      const u = i / (chest.length - 1);
      const x = i <= center ? mix(94, 129, i / center)
        : i <= center + stripe ? mix(129, 171, (i - center) / stripe)
        : mix(171, 196, (i - center - stripe) / cut.side);
      const crest = new Vector3(sign * x / 1000, 0.591 - 0.029 * u, 0.003);
      const offset = crest.sub(q.clone().lerp(p, 0.5));
      const point = q.lerp(p, (1 - Math.cos(Math.PI * t)) / 2).addScaledVector(offset, lift);
      return { point, ao: 1 - 0.08 * (1 - u) };
    });
  });
  return { rows, start, forward: sign > 0, color: (j, i) => i >= center && i < center + stripe ? tape : lime };
}

// El estampado se apoya en el triángulo exacto de la tela. U es la fracción
// entre centro y banda vertical. H se mide desde el bajo.
function onCloth(cut, cloth, u, h, lift = 1.6) {
  const { levels, center } = cut, rows = cloth.rows;
  const f = u * center, i = Math.min(center - 1, Math.floor(f)), x = f - i;
  const j = Math.max(0, levels.findIndex(y => y >= h) - 1);
  const y = (h - levels[j]) / (levels[j + 1] - levels[j]);
  const p = rows[j][i], q = rows[j + 1][i + 1], r = x > y ? rows[j][i + 1] : rows[j + 1][i];
  const sum = (key) => p[key].clone().multiplyScalar(1 - Math.max(x, y))
    .addScaledVector(q[key], Math.min(x, y)).addScaledVector(r[key], Math.abs(x - y));
  const normal = sum('normal').normalize();
  return { p: sum('point').addScaledVector(normal, lift / 1000).toArray(), normal };
}

// Galón de punto negro doblado en la sisa y en el escote. En la vista de
// producto se ve también el canto de vuelta cuando se gira la prenda.
function binding(a, style, pairs, width = 7) {
  const shape = style.studio ? [[1, -2], [-1, -1], [0, 1], [2, 1.5], [width, 1]]
    : style.detail ? [[0, -1], [0, 1], [width, 1]] : [[0, 1], [width, 1]];
  edging(a, pairs, shape, ink);
}

function edging(a, pairs, shape, tint) {
  let last;
  for (const [node, other] of pairs) {
    const { point, normal } = node;
    const across = other.point.clone().sub(point).normalize();
    const row = shape.map(([w, d, shade]) => {
      const p = point.clone().addScaledVector(across, w * 0.001).addScaledVector(normal, d * 0.001);
      if (tint === tape) return a.pt(p.toArray(), normal, tape, node.ao * shade, 0.071);
      const n = normal.clone().multiplyScalar(d > 0 ? 1 : -1).addScaledVector(across, w <= 0 ? -1 : 0).normalize();
      return a.pt(p.toArray(), n, ink, d > 1 ? 1.17 : 0.88, 0.045);
    });
    if (last) {
      const ccw = across.cross(point.clone().sub(last.point)).dot(normal) > 0;
      for (let k = 1; k < row.length; k++) {
        const [i, j] = ccw ? [k - 1, k] : [k, k - 1];
        a.quad(last.row[i], last.row[j], row[j], row[i]);
      }
    }
    last = { point, row };
  }
}

function trim(a, style, cut, back, front, strap) {
  const start = cut.levels.indexOf(231);
  const arm = row => [row.at(-1), row.at(-2)];
  const neck = row => [row[0], row[1]];
  for (const cloth of [back, front]) binding(a, style, cloth.rows.slice(start).map(arm));
  binding(a, style, strap.rows.map(arm));
  binding(a, style, strap.rows.map(neck));
  binding(a, style, front.rows.map(neck), 5);
  binding(a, style, back.rows.at(-1).slice(0, strap.start + 1).map((node, i) => [node, back.rows.at(-2)[i]]));
}

// El pespunte gris mate y el pequeño vuelto de la cinta rompen el reflejo
// justo en la costura, incluso cuando la banda atraviesa un pliegue.
function topstitch(a, style, cut, back, front, strap) {
  const shape = style.studio ? [[0, 0.4, 0.71], [1.1, 0.93, 0.9], [2, 0.55, 1.06]]
    : [[0, 0.5, 0.71], [1.7, 0.6, 0.96]];
  const edge = pairs => edging(a, pairs, shape, tape);
  for (const { rows } of [back, front]) {
    for (const h of [63, 104, 173, 214]) {
      const j = cut.levels.indexOf(h);
      const inner = rows[j + (h === 63 || h === 173 ? 1 : -1)];
      edge(rows[j].map((node, i) => [node, inner[i]]));
    }
    if (style.studio) binding(a, style, rows[0].map((node, i) => [node, rows[1][i]]), 2.8);
  }
  const start = cut.levels.indexOf(214);
  const rows = [...back.rows.slice(start), ...strap.rows.slice(1, -1), ...front.rows.slice(start).reverse()];
  for (const k of [cut.center, cut.center + cut.stripe]) {
    const inner = k + (k === cut.center ? 1 : -1);
    edge(rows.map(row => [row[k], row[inner]]));
  }
}

// Letras de plantilla trazadas con dos bordes por pincelada. La I tiene
// un avance menor. Se conservan puentes de tela en las contraformas.
function stencil(a, cut, style, left, right) {
  const fine = style.detail, steps = style.studio ? 7 : fine ? 3 : 1;
  const scale = 1.17, gap = 3.6;
  const drop = !style.bibOnly && (style.design === 'arista' || style.design === 'bruma') ? 45 : 0;
  let base, pen;
  function paint(x, y) {
    const s = scale * (pen + x);
    const { p, normal } = onCloth(cut, s < 0 ? left : right, Math.abs(s) / 123,
      base + y * scale, fine ? 1.45 : 3.5);
    return a.pt(p, normal, ink, 0.94, 0.027);
  }
  function stroke(...rows) {
    let last;
    for (const row of rows) {
      const [x, y, u, v] = row, m = paint(x, y), n = paint(u, v);
      if (last) {
        const { p, q, i, j } = last;
        if ((u - x) * (y - q) - (v - y) * (x - p) > 0) a.quad(i, j, n, m);
        else a.quad(i, m, n, j);
      }
      last = { p: x, q: y, i: m, j: n };
    }
  }
  function bar(x, y, w, h, dx = 0) {
    const n = Math.ceil(steps * h / 34);
    stroke(...Array.from({ length: n + 1 }, (_, i) => {
      const p = x + dx * i / n, q = y + h * i / n;
      return [p, q, p + w, q];
    }));
  }
  function loop(x, y, w, h, sign, open) {
    const end = open ? 0 : 1;
    const r = Math.min(9, h / 2);
    function arc(base, dir) {
      return Array.from({ length: steps + 1 }, (_, i) => {
        const t = i * Math.PI / (2 * steps);
        const u = Math.sin(t) * sign, v = Math.cos(t) * dir;
        const cx = x + sign * (w - r), cy = base + r * dir;
        return [cx + r * u, cy - r * v, cx + (r - 7) * u, cy - (r - 6) * v];
      });
    }
    const p = [x + sign * end, y, x + sign * end, y + 6];
    const q = [x + sign * end, y + h, x + sign * end, y + h - 6];
    const start = arc(y, 1), finish = arc(y + h, -1).reverse();
    if (open) {
      stroke(p, ...start, [x + w, y + 11, x + w - 7, y + 11]);
      stroke([x + w, y + h - 11, x + w - 7, y + h - 11], ...finish, q);
    } else stroke(p, ...start, ...finish, q);
  }
  function round(points) {
    if (!fine) return points;
    const curve = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      for (const k of [i - 1, i + 1]) curve.push(points[i].map((x, j) => mix(x, points[k][j], 0.23)));
    }
    curve.push(points.at(-1));
    return curve;
  }
  function letter(c) {
    switch (c) {
      case 'I': return bar(0, 0, 8, 34);
      case 'T':
        bar(0, 28, 24, 6);
        return bar(8, 0, 8, fine ? 26.4 : 28);
      case 'A':
        bar(0, 0, 6.7, 34, 7.6);
        bar(17.3, 0, 6.7, 34, -7.6);
        return bar(6, 8, 12, 6);
      case 'H':
        bar(0, 0, 7.5, 34);
        bar(16.5, 0, 7.5, 34);
        return bar(fine ? 9 : 7.5, 14, fine ? 7.5 : 9, 6);
      case 'O':
      case 'C':
        loop(12, 0, 12, 34, -1, false);
        return loop(12, 0, 12, 34, 1, c === 'C');
      case 'U':
        for (const d of [-1, 1]) {
          const X = t => 12 + d * t;
          stroke(...round([[X(1), 0, X(1), 6], [X(8), 0, X(4), 6],
            [X(12), 5, X(5), 9], [X(12), 34, X(5), 34]]));
        }
        break;
      case 'N':
        bar(0, 0, 7, 34);
        bar(17, 0, 7, 34);
        return bar(16, 0, 7, 34, -15);
      case 'K':
        bar(0, 0, 7.5, 34);
        bar(fine ? 9 : 7, 13, 7, 21, 8);
        return bar(16, 0, 8, 17, -8);
      case 'E':
        bar(0, 0, 7.5, 34);
        for (const y of [0, 14, 28]) bar(fine ? 9 : 7.5, y, y === 14 ? 12 : 15, 6);
        break;
      case 'R':
        bar(0, 0, 7.5, 34);
        loop(9, 13, 15, 21, 1, false);
        return bar(16, 0, 8, 16, -5);
      case 'S':
        for (let k = 0; k < 2; k++) {
          const side = points => round(k ? points.map(([x, y, u, v]) => [24 - x, 34 - y, 24 - u, 34 - v]) : points);
          stroke(...side([[11, 34, 11, 28], [4, 34, 8, 28], [0, 30, 7, 26], [0, 22, 7, 24],
            [3, 18, 9, 22], [12, 13, 12, 21]]));
          stroke(...side([[13, 34, 13, 28], [20, 34, 16, 28], [24, 30, 17, 26], [24, 24, 17, 24]]));
        }
    }
  }
  const width = c => c === 'I' ? 8 : 24;
  for (const [j, word] of ['CAUTION', 'SHIT', 'SKIER'].entries()) {
    base = 391 - j * 53 - drop;
    pen = -([...word].reduce((w, c) => w + width(c) + gap, 0) - gap) / 2;
    for (const c of word) {
      letter(c);
      pen += width(c) + gap;
    }
  }
}

function badge(a, cut, style, front, insignia) {
  // El canto interior se desplaza por el escote. Compensarlo impide que
  // el distintivo circular se incline con la V al cerrarse el peto.
  const at = (u, v) => {
    const h = 339 + v * 1.08;
    const edge = x => -1000 * onCloth(cut, front, x, h).p[0];
    const x0 = edge(0), x1 = edge(1);
    return onCloth(cut, front, (62 + u - x0) / (x1 - x0), h, 2.4);
  };
  if (style.detail) {
    const steps = style.studio ? 44 : 22;
    const start = a.count;
    for (let i = 0; i < steps; i++) {
      const t = 2 * Math.PI * i / steps;
      for (const r of [27, 29]) {
        const { p, normal } = at(r * Math.cos(t), r * Math.sin(t));
        a.pt(p, normal, ink, 0.93, 0.03);
      }
      const k = start + i * 2, l = start + ((i + 1) % steps) * 2;
      a.quad(k, k + 1, l + 1, l);
    }
  }
  insignia(a, style, (u, v) => at(u * 39, v * 39).p, ink);
}

export function montarPeto(a, style, at, { insignia }) {
  const cut = cuts[style.studio ? 2 : style.detail ? 1 : 0];
  const sample = surface(style, at);
  const halves = [-1, 1].map((sign) => {
    const back = panel(cut, sample, false, sign), front = panel(cut, sample, true, sign);
    const strap = shoulder(cut, back, front, sign);
    return { back, front, strap };
  });
  const panels = halves.flatMap(({ back, front, strap }) => [back, front, strap]);
  join(panels);
  for (const piece of panels) sew(a, piece);
  for (const { back, front, strap } of halves) {
    trim(a, style, cut, back, front, strap);
    if (style.detail) topstitch(a, style, cut, back, front, strap);
  }
  badge(a, cut, style, halves[0].front, insignia);
  stencil(a, cut, style, halves[0].back, halves[1].back);
  a.lod();
}
