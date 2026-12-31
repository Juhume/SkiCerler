// Telesquís de percha. Las piezas de cerca salen de Blender
// (herramientas/modelado/telesquis.py) con las proporciones de las fotos de
// Ampriu. La rama de subida va a la izquierda y más baja que la de bajada.
import { Model, iron, steel, carbon } from './mallas.js';
import { mix, smooth } from './dem.js';

// Metros desde el eje del mástil y la cota del nodo. Las repite el taller.
export const TOW = {
  up: { x: -1.62, y: -0.5 },
  down: { x: 1.5, y: 1.25 },
  // El volante motriz cuelga por delante del mástil. El del retorno lo corona.
  wheel: { r: 0.62, y: -0.9, ahead: 0.76 },
  sheave: 0.42,
  top: 1.42,
  // Tramo del cable, desde que deja el volante, con las perchas en espera.
  store: { from: 0.74, gap: 0.09, count: 16, clear: 0.25 },
  drop: 0.1,
};
export const FRONT = TOW.store.from + TOW.store.gap * (TOW.store.count - 1);

const enamel = 0x20282a,
  worn = 0x2d393c,
  foam = 0xd9481f,
  rod = 0xb9c1c5,
  tau = 2 * Math.PI;
const mod = (n, d) => n - Math.floor(n / d) * d;

export const wheelLevel = (a) => a.y + TOW.wheel.y;
// Punto del cable en un apoyo. En las estaciones, el centro del volante.
export function hold(a, side) {
  const c = Math.cos(a.yaw),
    s = Math.sin(a.yaw);
  if (!a.terminal) {
    const p = side > 0 ? TOW.up : TOW.down;
    return { x: a.x + c * p.x, z: a.z + s * p.x, y: a.y + p.y };
  }
  const hub = axle(a),
    u = -side * TOW.wheel.r;
  return { x: hub.x + c * u, z: hub.z + s * u, y: hub.y };
}
export function axle(a) {
  const k = a.end ? 0 : TOW.wheel.ahead;
  return { x: a.x - Math.sin(a.yaw) * k, z: a.z + Math.cos(a.yaw) * k, y: wheelLevel(a) };
}

// El cable se apoya en la polea entre sus dos tangentes. Con un pico en el
// eje, la mordaza cortaría la llanta en cada paso.
export function ride(p, before, after, add) {
  const from = Math.atan(before.slope),
    to = Math.atan(after.slope);
  // Donde el cable apenas quiebra hacia arriba, roza la polea en un punto.
  const steps = from - to > 1e-3 ? 4 : 0;
  for (let k = 0; k <= steps; k++) {
    const a = mix(from, to, steps ? k / steps : 0.5),
      way = a > 0 ? before : after,
      u = -TOW.sheave * Math.sin(a);
    add(p.x + way.x * u, p.y - TOW.sheave * (1 - Math.cos(a)), p.z + way.z * u);
  }
}

// Las perchas de Ampriu son desembragables: 630 personas por hora.
export const headway = (data) => (data.kind === 'platter' ? 3600 / 630 : 24 / data.speed);

// La percha llega por la rama de bajada, rodea el volante y se queda en el
// almacén. Otra sale por delante. Entre una y otra no hay nada en el cable.
export const stored = (distance) =>
  distance > TOW.store.from - TOW.store.clear && distance < FRONT + TOW.store.clear;
// En el almacén corre por el raíl, 10 cm bajo el cable.
export const railDrop = (distance) =>
  TOW.drop * smooth((distance - 0.2) / 0.26) * (1 - smooth((distance - FRONT - 0.17) / 0.28));
// Péndulo de 2,1 m. La salida del almacén le da un tirón que se amortigua.
export function sway(distance, travel, seconds, index) {
  const out = distance - FRONT;
  const calm = smooth(out / 2.5) * smooth((travel - distance) / 5);
  return calm * (0.016 + 0.05 * Math.exp(-out / 26)) * Math.sin(2.16 * seconds + 2.4 * index);
}

function pole(sides) {
  const m = new Model();
  m.bar([0, 0, 0], [0, 1, 0], 0.165, enamel, sides, 0.165, sides < 12);
  return m;
}
// Estribos de servicio, repetidos cada 1,20 m.
function rungs() {
  const m = new Model();
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    m.bar([0.05 * s, 0.15 + 0.3 * i, 0.14 * s], [0.05 * s, 0.15 + 0.3 * i, 0.3 * s], 0.012, worn, 5);
  }
  return m;
}
function lightPad() {
  const m = new Model();
  m.bar([0, -0.4, 0], [0, 2.03, 0], 0.337, foam, 10, 0.32);
  return m;
}
// Misma silueta que la cabeza del taller, sin rejillas ni celosía.
function lightHead(detail) {
  const m = new Model();
  for (const [p, bar] of [
    [TOW.up, 0.09],
    [TOW.down, 0.07],
  ]) {
    const y = p.y - TOW.sheave,
      s = Math.sign(p.x);
    m.bar([0.1 * s, y, 0], [p.x - 0.1 * s, y, 0], bar * 0.6, enamel, 4, bar * 0.6, false);
    m.bar([0.1 * s, y - 0.45, 0], [p.x - 0.4 * s, y - 0.04, 0], bar * 0.45, enamel, 4, bar * 0.45, false);
    m.bar([p.x - 0.028, y, 0], [p.x + 0.028, y, 0], TOW.sheave - 0.01, carbon, detail ? 14 : 7);
    if (detail) m.box(p.x - 0.78 * s, y - 0.46, 0, 0.86, 0.035, 0.41, iron);
  }
  return m;
}
function lightWheel() {
  const m = new Model();
  const at = (t) => [(TOW.wheel.r - 0.045) * Math.cos(t), 0, (TOW.wheel.r - 0.045) * Math.sin(t)];
  for (let i = 0; i < 12; i++) {
    m.bar(at((i * tau) / 12), at(((i + 1) * tau) / 12), 0.034, worn, 4, 0.034, false);
    if (i % 3 === 0) m.bar([0, 0, 0], at((i * tau) / 12), 0.022, enamel, 4, 0.022, false);
  }
  return m;
}
function lightDrive(detail) {
  const m = new Model(),
    z = TOW.wheel.ahead;
  m.bar([0, -5.3, 0], [0, -0.8, 0], 0.18, enamel, 8);
  m.bar([0, -0.8, 0], [0, 1.36, 0], 0.116, enamel, 6);
  m.bar([0, 0.24, z], [0, 0.82, z], 0.265, worn, 9, 0.24);
  m.box(0, 0.2, 0.45, 0.33, 0.1, 1.2, enamel);
  // De lejos las varillas del almacén se funden en una cortina clara.
  m.box(-0.79, -0.95, -0.65, 0.05, 1, 1.38, 0x3b4448);
  m.box(-0.79, -2, -0.65, 0.05, 1.1, 1.38, rod);
  m.box(-0.64, -2.9, -0.65, 0.74, 0.08, 1.5, carbon);
  if (!detail) return m;
  for (const [x, y, h] of [
    [1.3, 0.5, 0.03],
    [-1.15, 0.56, -0.4],
  ]) {
    m.bar([0, y, 0], [x, y, h], 0.026, enamel, 4, 0.026, false);
    m.bar([x, y, h], [x, -2.4, h], 0.026, enamel, 4, 0.026, false);
  }
  for (const y of [-1.12, -2.14]) {
    const loop = [1.3, 0.03, 1.2, 1.1, 0.7, 1.8, 0, 1.97, -0.7, 1.8, -1.16, 1.08, -1.15, -0.38];
    for (let i = 2; i < loop.length; i += 2)
      m.bar([loop[i - 2], y, loop[i - 1]], [loop[i], y, loop[i + 1]], 0.021, enamel, 4, 0.021, false);
  }
  m.box(-1.45, -1.24, -0.765, 0.62, 0.05, 0.78, iron);
  for (const x of [-1.69, -1.31]) m.bar([x, -4.7, 1.12], [x, -1.22, -0.37], 0.027, enamel, 4, 0.027, false);
  return m;
}
function lightReturn() {
  const m = new Model();
  m.box(0, 0.22, 0, 2.12, 0.07, 0.05, enamel);
  for (const s of [-1, 1]) m.bar([1.05 * s, 0.22, 0], [1.05 * s, -1.34, 0], 0.024, enamel, 4, 0.024, false);
  for (let i = 0; i < 6; i++) {
    const at = (k) => [1.05 * Math.cos((k * tau) / 12), -1.33, -1.05 * Math.sin((k * tau) / 12)];
    m.bar(at(i), at(i + 1), 0.021, enamel, 4, 0.021, false);
  }
  return m;
}
function lightHanger() {
  const m = new Model();
  m.bar([-0.02, 0.02, 0], [-0.19, -0.1, 0], 0.017, steel, 4, 0.017, false);
  m.bar([-0.19, -0.1, 0], [-0.151, -0.46, 0], 0.017, 0x3b4448, 4, 0.017, false);
  m.bar([-0.151, -0.46, 0], [-0.199, -1.47, 0], 0.019, 0x3b4448, 4, 0.019, false);
  m.bar([-0.199, -1.47, 0], [-0.158, -2.6, 0], 0.013, rod, 4, 0.013, false);
  m.bar([-0.158, -2.6, 0], [-0.03, -2.89, 0], 0.013, rod, 4, 0.013, false);
  m.bar([-0.035, -2.88, 0], [-0.022, -2.91, 0], 0.128, carbon, 8);
  return m;
}

// Lote del almacén a partir de una sola percha. Los platos no caben en fila:
// las varillas se abren en tres columnas, como cuando se apoyan entre sí.
export function bundle(part) {
  const { count, gap } = TOW.store;
  const n = part.n * count,
    j = part.j * count;
  const out = {
    n,
    j,
    data: new Float32Array(7 * n),
    normals: new Float32Array(3 * n),
    index: new Uint16Array(j),
    freeze: () => out,
  };
  for (let k = 0; k < count; k++) {
    const side = [0, 1, -1][k % 3] * 0.25;
    out.data.set(part.data, 7 * part.n * k);
    out.normals.set(part.normals, 3 * part.n * k);
    for (let i = 0; i < part.n; i++) {
      const v = 7 * (k * part.n + i);
      out.data[v] += side * smooth((-out.data[v + 1] - 0.5) / 2.2);
      out.data[v + 2] -= k * gap;
    }
    for (let i = 0; i < part.j; i++) out.index[k * part.j + i] = part.index[i] + k * part.n;
  }
  return out;
}

const reach = (w, near, low, high) =>
  w.cpu ? (w.state.skiing && !w.state.photo ? near : 3.2 * near) : w.quality === 0 ? low : high;

// Un apoyo: pilona de línea, estación motriz o retorno. `turning` recibe lo
// que gira en cada fotograma.
export function drawSupport(w, l, a, limits, turning) {
  const { batches: g, dem } = w;
  const { x, y, z, yaw } = a;
  const d = w.distance(x, y - 4, z, a.terminal ? 15 : 16, limits.range * 0.54);
  if (d < 0) return;
  const floor = dem.get(x, z);
  if (w.cpu && d > 325 && w.hidden(x, y + 5, z)) return;
  const detail = d < limits.fine,
    far = d > limits.mid;
  const close = !!w.models && d < reach(w, 8, 37, 90);
  const part = (key, n = 6, animated = false) => g.use(key, () => w.models.get(key), n, true, animated);
  const mast = (top) =>
    g
      .use('mastil' + detail, () => pole(detail ? 20 : 7), 12)
      .add(x, floor - 0.35, z, yaw, 1, top - floor + 0.35, 1, 0, 1, d);
  const guard = (lift) => {
    if (far) return;
    const group = close ? part('funda-telesqui') : g.use('fundaArrastre', lightPad, 12);
    group.add(x, floor + lift, z, yaw, 1, 1, 1, 0, 1, d);
  };
  if (!a.terminal) {
    w.stats.pylons++;
    mast(y + TOW.top - 0.01);
    guard(0);
    w.banks?.foot(w, x, z, { r: 0.33 }, d);
    if (!close) {
      g.use('cabezaArrastre' + detail, () => lightHead(detail), 12).add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
      return;
    }
    part('cabeza-telesqui').add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
    const sets = Math.floor((y + TOW.up.y - TOW.sheave - 0.7 - floor - 2.3) / 1.2);
    for (let k = 0; k < sets; k++)
      g.use('estribos', rungs, 16).add(x, floor + 2.3 + 1.2 * k, z, yaw, 1, 1, 1, 0, 1, d);
    for (const side of [1, -1]) {
      const p = hold(a, side);
      // La pestaña alta de la polea mira al mástil en las dos ramas.
      turning.push({
        ...p,
        y: p.y - TOW.sheave,
        yaw: side > 0 ? yaw + Math.PI : yaw,
        d,
        speed: l.speed,
        sheave: true,
      });
    }
    w.stats.sheaves += 2;
    return;
  }
  w.stats.terminals++;
  const hub = axle(a);
  if (!far) turning.push({ ...hub, yaw, d, speed: l.speed, close });
  if (a.end) {
    mast(hub.y - 0.04);
    guard(0.42);
    if (close) {
      part('dado-telesqui', 2).add(x, floor, z, yaw, 1, 1, 1, 0, 1, d);
      w.banks?.foot(w, x, z, { half: 0.41, yaw }, d);
      part('retorno-telesqui', 2).add(x, hub.y, z, yaw, 1, 1, 1, 0, 1, d);
    } else if (!far) g.use('retornoArrastre', lightReturn, 4).add(x, hub.y, z, yaw, 1, 1, 1, 0, 1, d);
    return;
  }
  if (!close) {
    g.use('motrizArrastre' + detail, () => lightDrive(detail), 4).add(x, hub.y, z, yaw, 1, 1, 1, 0, 1, d);
    return;
  }
  part('motriz-telesqui', 2).add(x, hub.y, z, yaw, 1, 1, 1, 0, 1, d);
  // El raíl y las perchas en espera siguen el rumbo y la pendiente del cable.
  const b = l.spans[0],
    slope = b.dy / b.run,
    c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  const u = TOW.wheel.r,
    v = -TOW.wheel.ahead;
  part('almacen-telesqui', 2).add(
    b.p.x + c * u - s * v,
    b.p.y - slope * v,
    b.p.z + s * u + c * v,
    b.yaw,
    1,
    1,
    1,
    slope,
    1,
    d
  );
  const { from } = TOW.store;
  g.use('haz-telesqui', () => bundle(w.models.get('percha')), 2).add(
    b.p.x + s * from,
    b.p.y + slope * from - TOW.drop,
    b.p.z - c * from,
    b.yaw,
    1,
    1,
    1,
    slope,
    1,
    d
  );
}

// Volantes y poleas. Con el cable por encima, la polea gira hacia donde va.
export function turn(w, list) {
  for (const p of list) {
    const run = w.state.seconds * p.speed;
    if (p.sheave) {
      w.batches
        .use('polea-telesqui', () => w.models.get('polea-telesqui'), 12, true, true)
        .hinge(p.x, p.y, p.z, p.yaw, mod(run / TOW.sheave, tau), p.d);
      continue;
    }
    const key = p.close ? 'volante-telesqui' : 'volanteArrastre';
    w.batches
      .use(key, () => (p.close ? w.models.get(key) : lightWheel()), 4, true, true)
      .add(p.x, p.y, p.z, p.yaw + mod(run / TOW.wheel.r, tau), 1, 1, 1, 0, 1, p.d);
  }
}

// Perchas de una línea en el instante actual, sobre los tramos a la vista.
export function drawHangers(w, l, visible) {
  const { seconds } = w.state;
  const phase = l.phase(seconds),
    step = l.spacing,
    first = Math.floor(phase / step),
    offset = phase - first * step;
  for (const b of visible) {
    let j = Math.ceil((b.progress - offset) / step);
    if (offset + (j - 1) * step >= b.progress) j--;
    else if (offset + j * step < b.progress) j++;
    const distance = offset + j * step;
    if (distance >= b.until || stored(distance)) continue;
    const t = (distance - b.progress) / b.interval;
    const close = w.models && b.range < reach(w, 8, 26, 78);
    const key = close ? 'percha' : 'perchaLigera';
    w.batches
      .use(key, () => (close ? w.models.get(key) : lightHanger()), 24, true, true)
      .hinge(
        b.p.x + b.dx * t,
        mix(b.y0, b.y1, t) - railDrop(distance),
        b.p.z + b.dz * t,
        b.heading + b.turnBy * t,
        sway(distance, l.travel, seconds, mod(j - first, l.amount)),
        b.range
      );
    w.stats.carriers++;
  }
}
