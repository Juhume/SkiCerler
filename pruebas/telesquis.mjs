// Telesquís de percha: medidas compartidas con Blender, recorrido del cable
// y ni un solo cruce entre lo que se mueve y lo que está quieto.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Catalogue } from '../fuentes/taller.js';
import { Survey } from '../fuentes/dem.js';
import { SkiLifts } from '../fuentes/remontes.js';
import {
  FRONT,
  TOW,
  axle,
  bundle,
  drawHangers,
  drawSupport,
  hold,
  railDrop,
  stored,
  sway,
  turn,
} from '../fuentes/telesquis.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { lifts, houses } = get('estacion');
const models = new Catalogue(get('telesquis'));
const dem = new Survey(get('niveles'));
const network = new SkiLifts(lifts, houses);
const lines = network.lines.filter((l) => l.tow);
assert.deepEqual(
  lines.map((l) => l.data.name),
  ['Puentet', 'Terrain Park', 'Ampriu I', 'Ampriu II']
);

// Dibujar cada línea y guardar qué piezas pide y con qué transformación.
function draw(l, { seconds = 0, d = 5, ...rest } = {}) {
  const calls = [];
  const w = {
    cpu: false,
    quality: 2,
    near: true,
    models,
    dem,
    stats: { pylons: 0, terminals: 0, sheaves: 0, carriers: 0 },
    state: { seconds, skiing: true },
    distance: () => d,
    hidden: () => false,
    batches: {
      use(key, make) {
        const model = make();
        const row =
          (kind) =>
          (...a) => {
            assert.ok(a.every(Number.isFinite), key);
            calls.push({ key, kind, a, model });
          };
        return { add: row('add'), hinge: row('hinge') };
      },
    },
    ...rest,
  };
  const turning = [];
  for (const a of l.supports) drawSupport(w, l, a, { fine: 157, mid: 315, range: 2390 }, turning);
  turn(w, turning);
  const visible = l.spans.map((b) => Object.assign(b, { range: d }));
  drawHangers(w, l, visible);
  return { calls, w };
}

// La misma cuenta que place() en el sombreador.
function world({ kind, a, model }) {
  if (!model.data) model.freeze();
  let [x, y, z, yaw, w = 1, h = 1, length = 1, dy = 0] = a;
  let sn = 0,
    cs = 1;
  if (kind === 'hinge') {
    sn = Math.sin(a[4]);
    cs = Math.cos(a[4]);
    w = h = length = 1;
    dy = 0;
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const out = new Float64Array(3 * model.n);
  for (let i = 0; i < model.n; i++) {
    const px = model.data[7 * i] * w,
      py = model.data[7 * i + 1],
      pz = model.data[7 * i + 2];
    const v = kind === 'hinge' ? sn * py + cs * pz : pz * length;
    const u = kind === 'hinge' ? cs * py - sn * pz : h * py - dy * pz;
    out[3 * i] = x + c * px - s * v;
    out[3 * i + 1] = y + u;
    out[3 * i + 2] = z + s * px + c * v;
  }
  return { p: out, i: model.index, j: model.j };
}

// Caras de una malla repartidas en celdas de 25 cm.
class Solid {
  constructor(name, shapes) {
    this.name = name;
    this.cells = new Map();
    this.faces = [];
    for (const { p, i, j } of shapes)
      for (let k = 0; k < j; k += 3) {
        const t = [i[k], i[k + 1], i[k + 2]].map((v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]);
        const lo = [0, 1, 2].map((d) => Math.floor(4 * Math.min(t[0][d], t[1][d], t[2][d]))),
          hi = [0, 1, 2].map((d) => Math.floor(4 * Math.max(t[0][d], t[1][d], t[2][d])));
        const id = this.faces.push(t) - 1;
        for (let x = lo[0]; x <= hi[0]; x++)
          for (let y = lo[1]; y <= hi[1]; y++)
            for (let z = lo[2]; z <= hi[2]; z++) {
              const key = x + ',' + y + ',' + z;
              if (!this.cells.has(key)) this.cells.set(key, []);
              this.cells.get(key).push(id);
            }
      }
  }
}
function pierces(a, b, [p, q, r]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
    f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const hx = d[1] * f[2] - d[2] * f[1],
    hy = d[2] * f[0] - d[0] * f[2],
    hz = d[0] * f[1] - d[1] * f[0];
  const det = e[0] * hx + e[1] * hy + e[2] * hz;
  if (Math.abs(det) < 1e-14) return false;
  const g = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const u = (g[0] * hx + g[1] * hy + g[2] * hz) / det;
  if (u < 0 || u > 1) return false;
  const kx = g[1] * e[2] - g[2] * e[1],
    ky = g[2] * e[0] - g[0] * e[2],
    kz = g[0] * e[1] - g[1] * e[0];
  const v = (d[0] * kx + d[1] * ky + d[2] * kz) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (f[0] * kx + f[1] * ky + f[2] * kz) / det;
  return t >= 0 && t <= 1;
}
// Dos mallas se cruzan si una arista de una atraviesa una cara de la otra.
function crossing(solid, other) {
  for (const [key, mine] of other.cells) {
    const theirs = solid.cells.get(key);
    if (!theirs) continue;
    for (const i of mine)
      for (const j of theirs) {
        const s = other.faces[i],
          t = solid.faces[j];
        for (let k = 0; k < 3; k++)
          if (pierces(s[k], s[(k + 1) % 3], t) || pierces(t[k], t[(k + 1) % 3], s))
            return s[k].map((v) => +v.toFixed(3));
      }
  }
  return null;
}

let tested = 0;
for (const l of lines) {
  const name = l.data.name;
  // Una plaza en las cuatro. La capacidad conocida es la de Ampriu.
  const { calls, w } = draw(l, { seconds: 7 });
  const keys = new Set(calls.map((c) => c.key));
  assert.ok(keys.has('percha') && keys.has('haz-telesqui') && keys.has('motriz-telesqui'), name);
  assert.ok(
    ![...keys].some((k) => /silla|yugo|volante\d|cajaMotor|Ligera/.test(k)),
    name + ' ' + [...keys]
  );
  if (name.startsWith('Ampriu')) assert.ok(Math.abs((3600 * l.speed) / l.spacing - 630) < 20, name);
  let held = 0;
  for (let i = 0; i < l.amount; i++) if (stored((l.phase(7) + i * l.spacing) % l.travel)) held++;
  assert.equal(w.stats.carriers, l.amount - held, name + ' pierde perchas');
  assert.equal(w.stats.sheaves, 2 * (l.supports.length - 2));

  // El cable se apoya en las poleas y abraza los volantes.
  for (const a of l.supports) {
    if (a.terminal) {
      const hub = axle(a);
      const rim = l.spans.filter((b) => b.turn && Math.hypot(b.x - hub.x, b.z - hub.z) < 1);
      assert.equal(rim.length, 16);
      for (const b of rim) {
        assert.ok(Math.abs(Math.hypot(b.x - hub.x, b.z - hub.z) - TOW.wheel.r) < 1e-6);
        assert.ok(Math.abs(b.y - hub.y) < 1e-9);
      }
      continue;
    }
    for (const side of [1, -1]) {
      const p = hold(a, side);
      const touch = l.spans.filter(
        (b) =>
          b.up === side > 0 &&
          Math.abs(Math.hypot(b.x - p.x, b.z - p.z, b.y - p.y + TOW.sheave) - TOW.sheave) < 1e-6
      );
      assert.ok(touch.length >= 1, name + ' no se apoya en la polea');
      // La subida va a la izquierda de quien mira ladera arriba.
      const across = (p.x - a.x) * Math.cos(a.yaw) + (p.z - a.z) * Math.sin(a.yaw);
      assert.ok(side * across < -1.4);
    }
  }

  // Todo lo quieto, pieza a pieza, sin el raíl que la mordaza sí agarra.
  const still = calls.filter((c) => !['percha', 'polea-telesqui', 'volante-telesqui'].includes(c.key));
  const spinning = calls.filter((c) => ['polea-telesqui', 'volante-telesqui'].includes(c.key));
  const solids = [...still, ...spinning].map((c) => new Solid(c.key, [world(c)]));
  const percha = models.get('percha');
  const carry = (distance, seconds, index) => {
    const p = l.position(distance);
    const a = [p.x, p.y - railDrop(distance), p.z, p.yaw, sway(distance, l.travel, seconds, index), 5];
    return new Solid('percha', [world({ kind: 'hinge', a, model: percha })]);
  };
  const near = (distance) => {
    const p = l.position(distance);
    return l.supports.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < 3.2);
  };
  for (let t = 0; t < l.travel; t += 0.09) {
    if (stored(t) || !near(t)) continue;
    const s = carry(t, 3 * t, 2);
    for (const solid of solids) {
      // La mordaza corre sobre el raíl al entrar y al salir del almacén.
      if (solid.name === 'almacen-telesqui' && t < FRONT + 0.8) continue;
      const hit = crossing(solid, s);
      assert.equal(
        hit,
        null,
        name + ': la percha corta ' + solid.name + ' a ' + t.toFixed(2) + ' m, ' + hit
      );
      tested++;
    }
  }
  // Las varillas del almacén tampoco tocan la estación, ni una a otra.
  const pack = solids.find((s) => s.name === 'haz-telesqui');
  for (const solid of solids) {
    if (['haz-telesqui', 'almacen-telesqui'].includes(solid.name)) continue;
    assert.equal(crossing(solid, pack), null, name + ': el almacén corta ' + solid.name);
  }

  // Nada salta de sitio entre fotogramas, salvo al entrar y salir del almacén.
  for (let i = 0; i < l.amount; i += 5) {
    let last;
    for (let t = 0; t < 22; t += 1 / 60) {
      const distance = (l.phase(t) + i * l.spacing) % l.travel;
      const p = l.position(distance);
      const now = stored(distance)
        ? null
        : [p.x, p.y - railDrop(distance), p.z, 3 * sway(distance, l.travel, t, i)];
      if (now && last)
        assert.ok(Math.hypot(...now.map((v, k) => v - last[k])) < 0.06, name + ' da un tirón');
      last = now;
    }
  }

  // Rutas ligeras: calidad baja, móvil, CPU y lejanía sin piezas de Blender.
  for (const far of [{ d: 60, quality: 0 }, { d: 9, cpu: true }, { d: 120 }, { d: 400 }]) {
    const light = draw(l, far);
    assert.ok(
      light.calls.length && !light.calls.some((c) => c.key.includes('telesqui') || c.key === 'percha')
    );
    const faces = light.calls.reduce((n, c) => n + (world(c).j ?? 0) / 3, 0);
    assert.ok(faces < 9000, name + ' ligero con ' + faces + ' caras');
  }
}

// Las 16 perchas en espera, una por una.
{
  const part = models.get('percha');
  const pack = bundle(part);
  const one = (k) => {
    const p = new Float64Array(3 * part.n);
    for (let i = 0; i < part.n; i++)
      for (let d = 0; d < 3; d++) p[3 * i + d] = pack.data[7 * (k * part.n + i) + d];
    return new Solid('percha ' + k, [{ p, i: part.index, j: part.j }]);
  };
  const all = Array.from({ length: TOW.store.count }, (_, k) => one(k));
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++)
      assert.equal(
        crossing(all[i], all[j]),
        null,
        'Se cortan las perchas ' + i + ' y ' + j + ' del almacén'
      );
}
console.log(
  'Telesquís ·',
  lines.map((l) => l.data.name + ' ' + l.amount).join(', '),
  'perchas de una plaza ·',
  tested,
  'pasos junto a poleas, volantes y guías sin un cruce'
);
