// Nieve trabajada: los taludes de los andenes, la explanada de Sarrau y lo
// poco que se amontona al pie de lo que sale de la nieve. Con GPU se dibuja
// con el mismo programa que el suelo, así que la unión no se ve: la luz, el
// grano y las sombras son los suyos. La forma sale de los triángulos por los
// que se anda (accesos.js) y sólo se redondea donde toca la ladera.
import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
} from 'three';
import { smooth } from './dem.js';
import { flatY, platformSlopes, platformSurface, profile, shelf, shelfHeight } from './accesos.js';
import { seeded } from './mallas.js';

// Metros de desnivel en los que se funden las dos superficies, lo que el borde
// se mete bajo la ladera y hasta dónde sigue bajando: mientras llega el relieve
// fino, la ladera dibujada puede quedar unos centímetros más abajo.
const BLEND = 0.2,
  SINK = 0.03,
  DEEP = 0.16;
// Cómo cae la nieve pasado el final de la rampa: avance y desnivel.
const TAIL = [
  [0.4, 0.26],
  [0.95, 0.9],
  [1.7, 2.1],
];
// Y cómo muere bajo el talud en el extremo cerrado de la tarima: avance,
// desnivel y lo que bajan además las esquinas.
const HEAD = [
  [-0.1, 0.014, 0.06],
  [-0.25, 0.04, 0.05],
  [-0.45, 0.085, 0.04],
];
// Grueso de la nieve pisada sobre la chapa de la rampa y lo que baja en el
// canto donde no hay perfil naranja.
const COVER = 0.006,
  BROW = 0.012;
const STRIDE = 7;

// La más alta de dos superficies con el rincón relleno: en el cruce sube una
// cuarta parte de k.
const fillet = (a, b, k) => Math.max(a, b) + (k / 4) * Math.max(0, 1 - Math.abs(a - b) / k) ** 2;

// Cota que se dibuja con la nieve añadida a h y la ladera a g.
export function drape(h, g) {
  const over = h - g;
  if (over <= -BLEND) return g - Math.min(DEEP, SINK - BLEND - over);
  return fillet(h, g, BLEND) - SINK * smooth((-0.3 * BLEND - over) / (0.7 * BLEND));
}

// Malla en coordenadas de la estación con los atributos del suelo. El cuarto
// valor de `relief`, negativo, dice cuánta nieve hay añadida (vert.glsl).
class Sheet {
  constructor(ground) {
    this.ground = ground;
    this.p = [];
    this.over = [];
    this.added = [];
    this.i = [];
  }
  pt(x, z, h) {
    const g = this.ground(x, z);
    this.p.push(x, drape(h, g), z);
    this.over.push(h - g);
    this.added.push(smooth((h - g + 0.03) / 0.34));
    return this.over.length - 1;
  }
  // Una capa de h metros sobre la ladera.
  put(x, z, h) {
    const g = this.ground(x, z);
    this.p.push(x, g + h - 0.02 * smooth(1 - h / 0.02), z);
    this.over.push(h);
    this.added.push(smooth(h / 0.06));
    return this.over.length - 1;
  }
  tri(a, b, c) {
    const { over } = this;
    const buried = SINK - BLEND - DEEP;
    if (over[a] <= buried && over[b] <= buried && over[c] <= buried) return;
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  // Tira de filas con el mismo número de nudos.
  strip(rows) {
    for (let j = 1; j < rows.length; j++)
      for (let k = 1; k < rows[j].length; k++)
        this.quad(rows[j - 1][k - 1], rows[j - 1][k], rows[j][k], rows[j][k - 1]);
  }
  // Tras cada `yield` se puede seguir en otro fotograma.
  *bake() {
    const { p, i, over, added } = this,
      n = over.length,
      slope = new Float32Array(3 * n);
    for (let t = 0; t < i.length; t += 3) {
      if (t % 1536 === 0) yield;
      const a = 3 * i[t],
        b = 3 * i[t + 1],
        c = 3 * i[t + 2];
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      // Las caras miran hacia arriba, sea cual sea el sentido de la tira.
      if (y < 0) {
        i[t + 1] = c / 3;
        i[t + 2] = b / 3;
        x = -x;
        y = -y;
        z = -z;
      }
      for (const k of [a, b, c]) {
        slope[k] += x;
        slope[k + 1] += y;
        slope[k + 2] += z;
      }
    }
    const out = new Float32Array(STRIDE * n);
    for (let k = 0; k < n; k++) {
      if (k % 256 === 0) yield;
      const x = p[3 * k],
        z = p[3 * k + 2],
        y = Math.max(1e-6, slope[3 * k + 1]);
      // En el borde manda la pendiente de la ladera, medida como en su malla.
      const own = smooth(0.5 + over[k] / BLEND);
      let sx = slope[3 * k] / y,
        sz = slope[3 * k + 2] / y;
      if (own < 1) {
        const e = 0.5;
        sx = own * sx + (1 - own) * (this.ground(x - e, z) - this.ground(x + e, z));
        sz = own * sz + (1 - own) * (this.ground(x, z - e) - this.ground(x, z + e));
      }
      let at = STRIDE * k;
      out[at++] = x;
      out[at++] = p[3 * k + 1];
      out[at++] = z;
      out[at++] = sx;
      out[at++] = sz;
      out[at + 1] = -Math.max(1e-4, added[k]);
    }
    return { data: out, index: new Uint16Array(i) };
  }
}

// Termina de una vez una pieza que se puede hacer por partes.
export function whole(work) {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

const lerp = (a, b, t) => a + (b - a) * t;
const inside = ({ x, z, c, s }, u, v) => [(u - x) * c + (v - z) * s, (v - z) * c - (u - x) * s];

// La explanada, sin recorrer sus triángulos en la parte llana ni fuera de ella.
function shelfAt(u, v) {
  const { top, foot } = shelf;
  let flat = true;
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    const side = (p) => (p[j][0] - p[i][0]) * (v - p[i][1]) - (p[j][1] - p[i][1]) * (u - p[i][0]);
    if (side(foot) < 0) return -Infinity;
    flat &&= side(top) >= 0;
  }
  return flat ? 0 : shelfHeight(u, v);
}

// Punto de una fila a `run` metros del canto de la tarima. Más allá del perfil
// sigue la misma cuesta, por si la ladera cae más.
function along(row, run, out) {
  let k = 1;
  while (k < profile.length - 1 && profile[k][0] < run) k++;
  const a = profile[k - 1][0],
    t = Math.max(0, (run - a) / (profile[k][0] - a)),
    p = row[k - 1],
    q = row[k];
  for (let d = 0; d < 3; d++) out[d] = lerp(p[d], q[d], t);
  return out;
}

// Talud de un andén. Una sola tira lo rodea: sube por un lado de la rampa, da
// la vuelta a la tarima y baja por el otro. Otra cubre la chapa de la rampa.
export function* embankment(dem, plan, a, detail = 2) {
  const { local, deck, start, length, base, joint, n, top, width } = plan;
  const flat = a.apron ? flatY(a) : 0;
  const ground = a.apron
    ? (x, z) => Math.max(dem.get(x, z), flat + shelfAt(...inside(plan, x, z)))
    : (x, z) => dem.get(x, z);
  const [bank, flank] = platformSlopes(n, top);
  const size = profile.length;
  const take = (model, first, count, place) =>
    Array.from({ length: count }, (_, j) =>
      Array.from({ length: size }, (_, k) => {
        const i = 7 * ((first + j) * size + k);
        return place(model.v[i], model.v[i + 1], model.v[i + 2]);
      })
    );
  // De la salida hacia abajo. Donde la rampa se quiebra son dos tramos.
  const parts = joint
    ? [
        { v: joint.v, h: joint.h, long: joint.v - start, rise: deck - joint.h },
        { v: length, h: base, long: length - joint.v, rise: joint.h - base },
      ]
    : [{ v: length, h: base, long: length - start, rise: deck - base }];
  const sides = [[], []];
  for (const [j, { v, h, long, rise }] of parts.entries())
    for (const side of [0, 1]) {
      const rows = take(flank, 13 * side, 13, (x, y, z) => [x, v + z * long, h + y - rise * z]);
      // A la bajada no hay canto: la nieve de la rampa dobla hacia el talud.
      if (top)
        for (const [j, row] of rows.entries()) {
          const lip = h - (rise * (j - 12)) / 12 + COVER - BROW - row[0][2];
          for (const [k, p] of row.entries()) p[2] += lip * (1 - smooth(profile[k][0] / 0.5));
        }
      // El final se hunde en la ladera para no dejar un canto.
      if (j === parts.length - 1)
        for (const [d, drop] of TAIL) rows.push(rows[12].map(([u, v, h]) => [u, v + d, h - drop]));
      sides[side].push(...rows.slice(j || side ? 1 : 0, j < parts.length - 1 ? -1 : undefined));
    }
  const round = take(bank, 0, bank.v.length / 7 / size, (x, y, z) => [x, z, deck + y]);
  const rows = [...sides[0].reverse(), ...round.slice(sides[0].length ? 1 : 0), ...sides[1]];

  const sheet = new Sheet(ground);
  const place = (u, v, h) => sheet.pt(...local(u, v), h);
  const count = detail > 1 ? 20 : 12,
    first = profile[0][0],
    end = profile.at(-1)[0] + 2.4;
  const reach = [],
    p = [0, 0, 0],
    q = [0, 0, 0];
  for (const row of rows) {
    // De fuera adentro, hasta que el talud asoma de la ladera.
    let far = end;
    for (; far > 0.4; far -= 0.15) {
      along(row, far, p);
      if (p[2] - ground(...local(p[0], p[1])) > -BLEND) break;
    }
    reach.push(Math.min(end, Math.max(0.4, far) + 0.3));
    if (reach.length % 8 === 0) yield;
  }
  const wide = reach.map((r, j) => Math.max(r, reach[j - 1] ?? 0, reach[j + 1] ?? 0));
  const lines = [];
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j],
      next = rows[j + 1] ?? row;
    const cuts = next === row || detail < 2 ? 1 : 2;
    for (let i = 0; i < cuts; i++) {
      const t = i / cuts,
        far = lerp(wide[j], wide[j + 1] ?? wide[j], t),
        line = [];
      for (let k = 0; k < count; k++) {
        const run = lerp(first, far, k / (count - 1));
        along(row, run, p);
        along(next, run, q);
        line.push(place(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)));
      }
      lines.push(line);
      yield;
    }
  }
  sheet.strip(lines);

  // Nieve pisada sobre la chapa, entre los cantos y las líneas amarillas.
  const half = width / 2;
  const cover = (steps, edge, lip, at, tail = []) => {
    const rows = [];
    for (let j = 0; j <= steps + tail.length; j++) {
      const [v0, y0] = at(Math.min(1, j / steps));
      const [far, drop, corner = lip] = tail[j - steps - 1] ?? [0, 0];
      const v = v0 + far,
        y = y0 - drop;
      rows.push(
        [-1, -0.95, -0.5, 0, 0.5, 0.95, 1].map((s) => place(s * edge, v, Math.abs(s) < 1 ? y : y - corner))
      );
    }
    sheet.strip(rows);
  };
  for (const { v, h, long, rise } of parts)
    cover(
      detail > 1 ? 24 : 12,
      half - 0.034,
      top ? BROW : 0,
      (t) => [v + (t - 1) * long, h - rise * (t - 1) + COVER],
      v === length ? TAIL.slice(0, 2) : []
    );
  cover(8, half - 0.034, 0, (t) => [lerp(start, -4.808, t), deck + 0.004], HEAD);
  yield;
  return yield* sheet.bake();
}

// La nieve que arropa el pilar de la estación. Llega a su funda por todo el
// contorno y muere dentro del círculo en el que no se puede entrar.
export function* plinth(dem, plan, a, detail = 2) {
  const floor = (x, z) => platformSurface(a, plan, x, z, dem.get(x, z));
  const sheet = new Sheet(floor),
    sectors = detail > 1 ? 44 : 24,
    rows = [];
  for (let j = 0; j < sectors; j++) {
    const t = (j / sectors) * 2 * Math.PI;
    rows.push(
      [0.84, 1, 1.09, 1.18, 1.28, 1.4, 1.54, 1.7].map((r) => {
        const [x, z] = plan.local(r * Math.cos(t) - plan.center, r * Math.sin(t)),
          g = floor(x, z);
        const h = plan.deck - 0.47 - 1.25 * Math.max(0, r - 1.05) - 1.3 * Math.max(0, r - 1.2);
        const i = sheet.put(
          x,
          z,
          r > 1.6 ? 0 : Math.max(0, fillet(h - g, 0, 0.22) - 0.055 * smooth((r - 1.3) / 0.3))
        );
        sheet.added[i] = Math.max(sheet.added[i], smooth((g - dem.get(x, z) + 0.03) / 0.34));
        return i;
      })
    );
    if (j % 6 === 0) yield;
  }
  rows.push(rows[0]);
  sheet.strip(rows);
  return yield* sheet.bake();
}

// La explanada de Sarrau es un polígono llano con faldón. Los nudos próximos a
// un canto se llevan a él para no achaflanarlo.
export function* esplanade(dem, plan, a, detail = 2) {
  const sheet = new Sheet((x, z) => dem.get(x, z)),
    level = flatY(a),
    step = detail > 1 ? 0.6 : 1.2;
  const range = (k) => shelf.foot.map((p) => p[k]);
  const [u0, u1, v0, v1] = [0, 1].flatMap((k) => [Math.min(...range(k)), Math.max(...range(k))]);
  const snap = (u, v) => {
    let best = step / 2,
      at = [u, v];
    for (const [i, a] of shelf.top.entries()) {
      const b = shelf.top[(i + 1) % shelf.top.length],
        x = b[0] - a[0],
        z = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((u - a[0]) * x + (v - a[1]) * z) / (x * x + z * z)));
      const p = [a[0] + t * x, a[1] + t * z],
        d = Math.hypot(u - p[0], v - p[1]);
      if (d < best) [best, at] = [d, p];
    }
    return at;
  };
  const rows = [];
  for (let v = v0; v < v1 + step; v += step) {
    const row = [];
    for (let u = u0; u < u1 + step; u += step) {
      const p = snap(u, v);
      row.push(sheet.pt(...plan.local(...p), level + shelfAt(...p)));
    }
    rows.push(row);
    yield;
  }
  sheet.strip(rows);
  return yield* sheet.bake();
}

// Lo que se amontona al pie de un poste, a t entre el poste y el borde: junto
// a la funda se deshiela, sube a un palmo y se deshace en la ladera.
const mound = [
  [0, 0.3],
  [0.12, 0.74],
  [0.25, 1],
  [0.4, 0.82],
  [0.58, 0.45],
  [0.78, 0.14],
  [1, 0],
];
const SECTORS = 26;
export const FOOT = { vertices: SECTORS * mound.length, indices: 6 * SECTORS * (mound.length - 1) };

// El pie de un poste redondo (r) o de una base cuadrada (half, yaw). Ninguno
// es una rosquilla: la nieve se queda en el lado de arriba, el que recibe la
// que baja, y se corta por donde el viento la limpia.
export function footing(dem, x, z, { r = 0, half = 0, yaw = 0 }, id) {
  const ground = (x, z) => dem.get(x, z);
  const sheet = new Sheet(ground),
    random = seeded(id);
  for (let i = 0; i < 3; i++) random();
  const size = r || half;
  const dx = ground(x + 1, z) - ground(x - 1, z),
    dz = ground(x, z + 1) - ground(x, z - 1);
  // En un cortado no se sostiene nada: la funda entra en la roca tal cual.
  const steep = Math.min(1, Math.hypot(dx, dz) / 0.5),
    keep = 1 - smooth((Math.hypot(dx, dz) / 2 - 0.7) / 0.25),
    up = Math.atan2(dz, dx) * steep + (1 - steep) * 6.28 * random();
  const wave = [2, 3, 5].map((n) => [n, 6.28 * random(), 0.6 + 0.4 * random()]);
  const noise = (t, k) =>
    wave.reduce((sum, [n, p, a], i) => sum + (a * Math.sin(n * t + p + k * (i + 1))) / (i + 1.4), 0);
  const tall = (0.085 + 0.065 * random()) * (0.5 + 0.75 * Math.min(1, size)),
    wide = (0.34 + 0.3 * random()) * (0.7 + 0.8 * Math.min(1, size)),
    level = ground(x, z) - 0.05;
  const rows = [];
  for (let j = 0; j < SECTORS; j++) {
    const t = (j / SECTORS) * 2 * Math.PI,
      c = Math.cos(t),
      s = Math.sin(t);
    const edge = r || half / Math.max(0.78, Math.abs(Math.cos(t - yaw)), Math.abs(Math.sin(t - yaw)));
    const h = tall * Math.min(1.25, Math.max(0.06, 0.45 + 0.5 * Math.cos(t - up) + 0.42 * noise(t, 0)));
    // En ladera se rellena el lado de abajo hasta la funda, para que no quede
    // al aire. El relleno muere donde ya no se puede pisar.
    const fill = Math.min(0.5, level - ground(x + edge * c, z + edge * s));
    const w = Math.max(0.12, 1.1 * fill, wide * (0.95 + 0.3 * Math.cos(t - up) + 0.25 * noise(t, 2)));
    rows.push(
      mound.map(([k, y]) => {
        const at = edge - 0.03 + k * w;
        return sheet.put(
          x + at * c,
          z + at * s,
          k === 1 ? 0 : keep * fillet(h * y, fill - 0.95 * k * w, 0.05)
        );
      })
    );
  }
  rows.push(rows[0]);
  sheet.strip(rows);
  return whole(sheet.bake());
}

// Lo que se ve de todo ello. Las mallas viven en la escena del terreno.
const PAGE = 48,
  REACH = 62;
export class SnowBanks {
  constructor(render, dem) {
    this.render = render;
    this.terrain = render.batches;
    this.fine = !render.compact;
    this.dem = dem;
    this.decks = new Map();
    this.feet = new Map();
    this.slots = new Array(PAGE).fill(null);
    this.stats = { built: 0, feet: 0 };
  }
  begin() {
    for (const { meshes } of this.decks.values()) for (const m of meshes) m.visible = false;
    for (const f of this.feet.values()) f.used = false;
  }
  mesh(data, index) {
    const g = new BufferGeometry(),
      stream = new InterleavedBuffer(data, STRIDE);
    stream.onUpload(() => stream.clearUpdateRanges());
    g.setIndex(new BufferAttribute(index, 1));
    g.setAttribute('position', new InterleavedBufferAttribute(stream, 3, 0));
    g.setAttribute('relief', new InterleavedBufferAttribute(stream, 4, 3));
    return this.terrain.adopt(new Mesh(g, this.render.heaped));
  }
  // La nieve de un andén se hace una vez, y se rehace sólo si cambia su
  // ladera. Devuelve si ya se puede ver.
  platform(w, l, a, plan, d) {
    const key = l.data.id + (a.end ? '+' : '-');
    let item = this.decks.get(key);
    if (!item) this.decks.set(key, (item = { meshes: [] }));
    item.d = d;
    if (item.revision !== w.revision) {
      item.revision = w.revision;
      const level = [plan.deck, plan.base];
      for (const u of [-5, -2.5, 0, 2.5, 5])
        for (let v = -7; v <= 14; v += 3.5) level.push(this.dem.get(...plan.local(u, v)));
      if (level.some((y, i) => !(Math.abs(y - item.level?.[i]) < 0.001))) {
        item.level = level;
        item.work = this.shape(plan, a, item);
      }
    }
    if (w.departing && d < 40 && item.work && this.render.prepareHeaps(w.camera)) {
      whole(item.work);
      item.work = null;
      this.render.budget?.hold();
    }
    for (const m of item.meshes) m.visible = true;
    return item.meshes.length > 0;
  }
  *shape(plan, a, item) {
    const detail = this.fine ? 2 : 1;
    const parts = [yield* embankment(this.dem, plan, a, detail), yield* plinth(this.dem, plan, a, detail)];
    if (a.apron) parts.push(yield* esplanade(this.dem, plan, a, detail));
    for (const m of item.meshes) this.terrain.release(m);
    item.meshes = parts.map(({ data, index }) => {
      const mesh = this.mesh(data, index);
      mesh.geometry.computeBoundingSphere();
      return mesh;
    });
    this.stats.built++;
  }
  // Hasta `limit` milisegundos de trabajo pendiente. Devuelve si hay algún
  // andén nuevo, para volver a repartir las piezas de la estación.
  work(w, limit) {
    if (!w.camera || !(this.decks.size || this.feet.size) || !this.render.prepareHeaps(w.camera))
      return false;
    const end = performance.now() + limit;
    let fresh = false;
    // Los pies cuestan poco y están cerca. Después, el andén más próximo.
    for (const f of this.feet.values()) {
      if (f.revision === w.revision || f.slot < 0) continue;
      if (performance.now() >= end) break;
      this.write(f.slot, footing(this.dem, f.x, f.z, f.shape, f.id));
      f.revision = w.revision;
      this.page.visible = true;
    }
    for (let item; performance.now() < end;) {
      if (!item?.work) {
        item = null;
        for (const o of this.decks.values()) if (o.work && !(item?.d <= o.d)) item = o;
        if (!item) break;
      }
      if (item.work.next().done) {
        item.work = null;
        fresh = true;
      }
    }
    return fresh;
  }
  foot(w, x, z, shape, d) {
    if (!this.fine || !w.quality || d > REACH || w.state.style !== 1) return;
    const key = Math.round(x * 50) * 1e6 + Math.round(z * 50);
    let item = this.feet.get(key);
    if (!item) this.feet.set(key, (item = { x, z, shape, id: Math.abs(key % 99991) }));
    item.used = true;
  }
  // Cada pie conserva su hueco del búfer mientras siga cerca.
  finish() {
    const { feet, slots } = this;
    for (const [key, f] of feet)
      if (!f.used) {
        feet.delete(key);
        if (!(f.slot >= 0)) continue;
        slots[f.slot] = null;
        this.write(f.slot, null);
      }
    for (const f of feet.values())
      if (!(f.slot >= 0)) {
        f.slot = slots.indexOf(null);
        if (f.slot >= 0) slots[f.slot] = f;
      }
    this.stats.feet = feet.size;
    if (this.page) this.page.visible = feet.size > 0;
  }
  hide() {
    this.begin();
    if (this.page) this.page.visible = false;
  }
  write(slot, piece) {
    if (!this.page) {
      const data = new Float32Array(PAGE * FOOT.vertices * STRIDE),
        index = new Uint16Array(PAGE * FOOT.indices);
      this.page = this.mesh(data, index);
      this.page.frustumCulled = false;
    }
    const { index, attributes } = this.page.geometry,
      { data } = attributes.position,
      first = slot * FOOT.vertices,
      at = slot * FOOT.indices;
    if (piece) {
      data.array.set(piece.data, first * STRIDE);
      data.addUpdateRange(first * STRIDE, FOOT.vertices * STRIDE);
      data.needsUpdate = true;
    }
    for (let i = 0; i < FOOT.indices; i++) index.array[at + i] = piece ? first + piece.index[i] : 0;
    index.addUpdateRange(at, FOOT.indices);
    index.needsUpdate = true;
  }
}
