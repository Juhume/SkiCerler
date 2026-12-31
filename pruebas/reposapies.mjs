import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Vector3 } from 'three';
import { Catalogue } from '../fuentes/taller.js';
import { SeatedRider } from '../fuentes/visitantes.js';
import { SkiLifts, armAngle, cabinType } from '../fuentes/remontes.js';
import { occupied, paletteFor } from '../fuentes/embarque.js';
import { footrest, footing, gather, landings, tubeSide, BAR, WEDGE } from '../fuentes/reposapies.js';
import { eyes } from '../fuentes/telesilla.js';
import { LIGHTS } from '../fuentes/luz.js';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { jackets } from '../fuentes/vestuario.js';

// Quien viaja en la silla seguida frente a la barra y su reposapiés
// (reposapies.js). Se recorre el ciclo con el cuerpo real de SeatedRider y las
// mallas de la silla y de la barra, en el marco del pasador, y no se admite
// ni un triángulo cruzado: tablas, botas, piernas, bastones, brazos y cabeza
// contra la barra, el tubo, el apoyo y el asiento, y contra el vecino.
//
//   node pruebas/reposapies.mjs            batería
//   node pruebas/reposapies.mjs --fino     todas las personas con cada conjunto

const FINE = process.argv.includes('--fino') || workerData?.fine;
const data = (id) => JSON.parse(readFileSync(new URL('../datos/' + id + '.json', import.meta.url)));
const models = new Catalogue(data('sillas'));
const { lifts, houses } = data('estacion');
const seated = new SkiLifts(lifts, houses).lines.filter((l) => l.data.seats);
const people = jackets.length;

// ---------- geometría ----------
// Una pieza es una lista seguida de triángulos, nueve coordenadas cada uno, y
// su caja [mínimos, máximos].
const bounds = (flat) => {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = 0; k < flat.length; k += 3)
    for (let a = 0; a < 3; a++) {
      const c = flat[k + a];
      if (c < box[a]) box[a] = c;
      if (c > box[3 + a]) box[3 + a] = c;
    }
  return box;
};
const piece = (flat) => ({ flat, box: bounds(flat) });
// Coordenadas de los índices [from, to) de una malla.
function soup(model, from = 0, to = model.j) {
  const { index, data } = model,
    flat = new Float64Array((to - from) * 3);
  for (let k = from, q = 0; k < to; k++) {
    const i = index[k] * 7;
    flat[q++] = data[i];
    flat[q++] = data[i + 1];
    flat[q++] = data[i + 2];
  }
  return piece(flat);
}
const apart = (a, b) =>
  a[0] > b[3] || b[0] > a[3] || a[1] > b[4] || b[1] > a[4] || a[2] > b[5] || b[2] > a[5];
// Arista a-b de T contra el triángulo que empieza en S[s] (Möller–Trumbore).
function pierces(T, a, b, S, s) {
  const dx = T[b] - T[a],
    dy = T[b + 1] - T[a + 1],
    dz = T[b + 2] - T[a + 2];
  const e1x = S[s + 3] - S[s],
    e1y = S[s + 4] - S[s + 1],
    e1z = S[s + 5] - S[s + 2];
  const e2x = S[s + 6] - S[s],
    e2y = S[s + 7] - S[s + 1],
    e2z = S[s + 8] - S[s + 2];
  const hx = dy * e2z - dz * e2y,
    hy = dz * e2x - dx * e2z,
    hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-14) return false;
  const f = 1 / det,
    sx = T[a] - S[s],
    sy = T[a + 1] - S[s + 1],
    sz = T[a + 2] - S[s + 2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y,
    qy = sz * e1x - sx * e1z,
    qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < 0 || u + v > 1) return false;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  return t >= 0 && t <= 1;
}
function cuts(A, a, B, b) {
  for (let q = 0; q < 3; q++) {
    const u = A[a + q],
      v = A[a + 3 + q],
      w = A[a + 6 + q],
      x = B[b + q],
      y = B[b + 3 + q],
      z = B[b + 6 + q];
    if (
      (u < x && u < y && u < z && v < x && v < y && v < z && w < x && w < y && w < z) ||
      (u > x && u > y && u > z && v > x && v > y && v > z && w > x && w > y && w > z)
    )
      return false;
  }
  for (let i = 0; i < 9; i += 3) {
    const j = (i + 3) % 9;
    if (pierces(A, a + i, a + j, B, b) || pierces(B, b + i, b + j, A, a)) return true;
  }
  return false;
}
// Triángulos repartidos en celdas de 3 cm. Casi todas quedan vacías y descartan
// de un vistazo la pieza que pasa por ellas. `clip` limita la zona.
const CELL = 0.03;
class Grid {
  constructor(pieces, clip) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of pieces)
      for (let a = 0; a < 3; a++) {
        box[a] = Math.min(box[a], p.box[a]);
        box[3 + a] = Math.max(box[3 + a], p.box[3 + a]);
      }
    if (clip)
      for (let a = 0; a < 3; a++) {
        box[a] = Math.max(box[a], clip[a]);
        box[3 + a] = Math.min(box[3 + a], clip[3 + a]);
      }
    this.box = box;
    this.pieces = pieces;
    this.size = [0, 1, 2].map((a) => Math.max(1, Math.ceil((box[3 + a] - box[a]) / CELL)));
    this.head = new Int32Array(this.size[0] * this.size[1] * this.size[2]).fill(-1);
    // Cada entrada: siguiente de la celda, pieza y triángulo.
    this.list = [];
    pieces.forEach(({ flat }, p) => this.sweep(flat, p, null));
  }
  // Sin `keep`, anota los triángulos en sus celdas. Con él, devuelve el primero
  // que corta a uno anotado.
  sweep(flat, piece, keep) {
    const { head, list, box, pieces } = this,
      [X0, Y0, Z0, X1, Y1, Z1] = box,
      [nx, ny, nz] = this.size;
    for (let k = 0; k < flat.length; k += 9) {
      const ax = flat[k],
        bx = flat[k + 3],
        cx = flat[k + 6];
      const x0 = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx,
        x1 = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
      if (x0 > X1 || x1 < X0) continue;
      const ay = flat[k + 1],
        by = flat[k + 4],
        cy = flat[k + 7];
      const y0 = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy,
        y1 = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
      if (y0 > Y1 || y1 < Y0) continue;
      const az = flat[k + 2],
        bz = flat[k + 5],
        cz = flat[k + 8];
      const z0 = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz,
        z1 = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
      if (z0 > Z1 || z1 < Z0) continue;
      const i0 = x0 > X0 ? ((x0 - X0) / CELL) | 0 : 0,
        i1 = Math.min(nx - 1, ((x1 - X0) / CELL) | 0);
      const j0 = y0 > Y0 ? ((y0 - Y0) / CELL) | 0 : 0,
        j1 = Math.min(ny - 1, ((y1 - Y0) / CELL) | 0);
      const h0 = z0 > Z0 ? ((z0 - Z0) / CELL) | 0 : 0,
        h1 = Math.min(nz - 1, ((z1 - Z0) / CELL) | 0);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++)
          for (let h = h0; h <= h1; h++) {
            const cell = (i * ny + j) * nz + h;
            if (!keep) {
              list.push(head[cell], piece, k);
              head[cell] = list.length - 3;
              continue;
            }
            for (let e = head[cell]; e >= 0; e = list[e]) {
              const p = list[e + 1];
              if (cuts(flat, k, pieces[p].flat, list[e + 2]) && keep(flat, k))
                return { piece: p, at: flat.slice(k, k + 3) };
            }
          }
    }
    return null;
  }
  // Primer cruce con una pieza: el punto y con cuál de las de la rejilla.
  // `keep` elige qué triángulos de la pieza cuentan.
  crossing({ flat, box }, keep) {
    return apart(box, this.box) ? null : this.sweep(flat, 0, keep ?? every);
  }
}
const every = () => true;
// Cruce entre dos piezas del viajero.
function meeting(a, b, keepA, keepB) {
  if (apart(a.box, b.box)) return null;
  if (a.flat.length > b.flat.length) return meeting(b, a, keepB, keepA);
  let small = a;
  if (keepA) {
    const flat = [];
    for (let k = 0; k < a.flat.length; k += 9)
      if (keepA(a.flat, k)) flat.push(...a.flat.subarray(k, k + 9));
    small = piece(Float64Array.from(flat));
  }
  return new Grid([small], b.box).crossing(b, keepB);
}

// ---------- silla y barra ----------
// Bisagra de la barra y origen del viajero en el marco del pasador, y escala
// de la plaza (SeatedRider.place).
const HINGE = { y: -2.173, z: 0.245 },
  RIDER = { y: -3.151, z: -0.079 },
  SCALE = { x: 0.91, z: 0.97 };
const NEXT = 0.535;
const seatAt = (i, n) => (i - (n - 1) / 2) * NEXT;
// Trozo de una malla al alcance de una plaza, con el origen en ella.
function reach({ flat }, u) {
  const out = [];
  for (let k = 0; k < flat.length; k += 9) {
    const x = [flat[k] - u, flat[k + 3] - u, flat[k + 6] - u];
    if (Math.max(...x) < -0.62 || Math.min(...x) > 0.62) continue;
    for (let q = 0; q < 9; q++) out.push(q % 3 ? flat[k + q] : flat[k + q] - u);
  }
  return piece(Float64Array.from(out));
}
function rotate({ flat }, theta) {
  const c = Math.cos(theta),
    s = Math.sin(theta),
    out = new Float64Array(flat.length);
  for (let k = 0; k < flat.length; k += 3) {
    out[k] = flat[k];
    out[k + 1] = HINGE.y + flat[k + 1] * c - flat[k + 2] * s;
    out[k + 2] = HINGE.z + flat[k + 1] * s + flat[k + 2] * c;
  }
  return piece(out);
}
// La barra en tres partes: lo que se pisa, el tubo que baja y el resto.
const PARTS = ['apoyo', 'tubo', 'barra'];
function split(key) {
  const { flat } = shape(key),
    parts = [[], [], []];
  for (let k = 0; k < flat.length; k += 9) {
    const y = (flat[k + 1] + flat[k + 4] + flat[k + 7]) / 3;
    parts[y < -0.965 ? 0 : y < -0.2 ? 1 : 2].push(...flat.subarray(k, k + 9));
  }
  return parts.map((list) => piece(Float64Array.from(list)));
}
const shape = (key) => soup(models.get(key));
const barKey = (l) => 'seguro-' + l.data.seats + (l.single ? '-nueva' : '-clasica');

// ---------- viajero con sus piezas separadas ----------
const world = {
  renderer: { lighting: LIGHTS[0] },
  camera: { position: new Vector3(0, 0, 10) },
  state: { seconds: 0, still: true },
  cpu: false,
};
// `whole` separa también el cuerpo. Sin él sólo se dibujan las piernas.
function traveller(kit, detail, whole = false) {
  const rider = new SeatedRider(detail),
    parts = [];
  let mark = 0;
  const close = (name, side, joints) => {
    parts.push({ name, side, from: mark, to: rider.j, joints });
    mark = rider.j;
  };
  const o = rider.outfit,
    own = Object.getPrototypeOf(o);
  // La tabla es lo dibujado justo antes de la bota.
  o.boot = function (b, side, ...rest) {
    close('tabla', side);
    const r = own.boot.call(this, b, side, ...rest);
    close('bota', side);
    return r;
  };
  const watch = (method, name, joints) => {
    o[method] = function (b, side, ...rest) {
      mark = rider.j;
      const r = own[method].call(this, b, side, ...rest);
      close(name, side, joints && rest.slice(0, 3).map((p) => p.clone()));
      return r;
    };
  };
  watch('trousers', 'pierna', true);
  if (whole) {
    watch('carry', 'bastones');
    watch('sleeve', 'manga');
    watch('hand', 'mano');
    watch('jacket', 'chaqueta');
    watch('head', 'cabeza');
  } else {
    o.hand = () => (mark = rider.j);
    o.jacket = o.head = o.sleeve = o.carry = () => {};
  }
  return {
    kit,
    detail,
    // Postura en la plaza central (u = 0), con la barra en `theta` y los
    // pies según `ride` (null: la postura de siempre).
    pose(id, theta, ride, clock, pitch = 0) {
      parts.length = mark = 0;
      world.state.seconds = clock;
      const c = Math.cos(pitch),
        s = Math.sin(pitch);
      rider.ride(
        world,
        id,
        false,
        0,
        RIDER.y * c - RIDER.z * s,
        RIDER.y * s + RIDER.z * c,
        0,
        theta,
        1,
        pitch,
        kit,
        ride
      );
      return this;
    },
    pieces() {
      return parts.map((p) => ({ ...p, ...soup(rider, p.from, p.to) }));
    },
    // Todo el cuerpo, en orden fijo.
    coordinates() {
      return soup(rider).flat;
    },
  };
}
// Filtro para `crossing`: triángulos más cercanos a la tibia que al muslo.
function shin({ joints }) {
  const [ankle, knee, upper] = joints.map((q) => [SCALE.x * q.x, RIDER.y + q.y, RIDER.z + SCALE.z * q.z]);
  const bone = (a, b) => {
    const ex = b[0] - a[0],
      ey = b[1] - a[1],
      ez = b[2] - a[2],
      long = ex * ex + ey * ey + ez * ez;
    return (x, y, z) => {
      const dx = x - a[0],
        dy = y - a[1],
        dz = z - a[2],
        t = Math.max(0, Math.min(1, (ex * dx + ey * dy + ez * dz) / long));
      return Math.hypot(dx - t * ex, dy - t * ey, dz - t * ez);
    };
  };
  const calf = bone(ankle, knee),
    thigh = bone(knee, upper);
  return (T, k) => {
    const x = (T[k] + T[k + 3] + T[k + 6]) / 3,
      y = (T[k + 1] + T[k + 4] + T[k + 7]) / 3,
      z = (T[k + 2] + T[k + 5] + T[k + 8]) / 3;
    return calf(x, y, z) < thigh(x, y, z);
  };
}
const lower = (piece) => (piece.name === 'pierna' ? shin(piece) : null);

// ---------- 1. Nada se atraviesa ----------
// Un tramo del ciclo en una línea. Cada instante lleva a las tres personas
// que viajan a la vez en la silla seguida, con una de las cuatro paletas.
const CLOSING = [-3.6, 5.2],
  OPENING = [-3.4, 3.6];
const LEG = new Set(['tabla', 'bota', 'pierna']);
function cycle({ name, from, to, step, closing }) {
  const line = seated.find((l) => l.data.name === name),
    n = line.data.seats;
  const shell = shape('silla-' + n + '-' + cabinType(line)),
    parts = split(barKey(line));
  const seats = [0, 1, n - 1].map((i) => ({
    i,
    solid: new Grid([reach(shell, seatAt(i, n))]),
    bar: parts.map((part) => reach(part, seatAt(i, n))),
  }));
  const friends = [traveller(null, false, true), traveller(null, false, true)];
  // El jugador, con el cuerpo de la CPU y, más espaciado, con el detallado.
  const player = new Map();
  const dressed = (q, detail) => {
    const key = coleccion[q].design + (detail ? ' detallado' : '');
    if (!player.has(key)) player.set(key, traveller(conjunto(coleccion[q].design), detail, true));
    return [player.get(key), key];
  };
  const found = new Map();
  let poses = 0;
  const count = Math.round((to - from) / step);
  for (let k = 0; k < count; k++) {
    const s = from + k * step,
      phase = (closing ? line.shut : line.unlock) + s * line.speed;
    if (phase < line.mount || phase >= line.release) continue;
    const theta = line.restraint(phase);
    const turned = seats.map(({ bar }) => new Grid(bar.map((part) => rotate(part, theta))));
    const body = (who, id, seat, label) => {
      const pieces = who.pose(id, theta, footrest(line, phase, seats[seat].i), 100 + s).pieces();
      poses++;
      const note = (a, b, { at }) => {
        const what = a + ' × ' + b,
          seen = found.get(what);
        if (seen) ((seen.n += 1), (seen.last = s));
        else {
          const spot = [at[0], at[1] - RIDER.y, at[2]].map((v) => v.toFixed(3)).join(' ');
          found.set(what, { n: 1, first: s, last: s, who: label, at: spot, theta });
        }
      };
      const poles = pieces.find((p) => p.name === 'bastones');
      const left = pieces.filter((p) => LEG.has(p.name) && p.side < 0),
        right = pieces.filter((p) => LEG.has(p.name) && p.side > 0);
      for (const p of pieces) {
        const hit = turned[seat].crossing(p);
        // La mano libre se cierra sobre la barra: es la única que la toca.
        const holding = p.name === 'mano' && p.side !== poles.side && theta < 0.3;
        if (hit && !(holding && PARTS[hit.piece] === 'barra')) note(p.name, PARTS[hit.piece], hit);
        // El muslo descansa en el asiento; la pantorrilla no lo toca.
        if (LEG.has(p.name) || p === poles) {
          const T = seats[seat].solid.crossing(p, lower(p));
          if (T) note(p.name, 'asiento', T);
        }
        if (LEG.has(p.name) || p.name === 'chaqueta' || p.name === 'cabeza') {
          const T = meeting(poles, p);
          if (T) note('bastones', p.name + ' propia', T);
        }
      }
      for (const a of left)
        for (const b of right) {
          const T = meeting(a, b, lower(a), lower(b));
          if (T) note(a.name, b.name + ' de la otra pierna', T);
        }
      return { pieces, note };
    };
    const palette = 2 * (k % 4) + (line.single ? 1 : 0);
    const pair = friends.map((who, i) => {
      const id = (i + 1 + palette) % people;
      return body(who, id, i, 'plaza ' + i + ' persona ' + id);
    });
    // El vecino de la plaza de al lado está a 53,5 cm.
    for (const { flat, box } of pair[1].pieces) {
      for (let q = 0; q < flat.length; q += 3) flat[q] += NEXT;
      box[0] += NEXT;
      box[3] += NEXT;
    }
    // Al tomar la silla van hombro con hombro, como en las demás sillas de la
    // línea: hasta que se acomodan sólo se admite el roce de las mangas.
    const settled = gather(theta) === 1;
    for (const a of pair[0].pieces)
      for (const b of pair[1].pieces) {
        if (!settled && a.name === 'manga' && b.name === 'manga') continue;
        const T = meeting(a, b);
        if (T) pair[0].note(a.name, b.name + ' del vecino', T);
      }
    const id = (n + palette) % people,
      sets = coleccion.length;
    const wear = (q, detail) => {
      const [who, label] = dressed(q, detail);
      body(who, id, 2, label + ' persona ' + id);
    };
    if (FINE) for (let q = 0; q < sets; q++) wear(q, false);
    else wear(Math.floor(k / 4) % sets, false);
    if (k % 12 === 0) wear((k / 12) % sets, true);
  }
  return { name, closing, poses, found: [...found] };
}

// ---------- 2. Medidas del apoyo ----------
// BAR y WEDGE (reposapies.js) deben coincidir con las mallas, y la silla
// seguida debe seguir llevando a quien supone la postura.
function measures() {
  for (const line of kinds.values()) {
    const n = line.data.seats,
      name = line.data.name;
    const pad = line.single ? WEDGE : BAR;
    const { flat, box } = rotate(split(barKey(line))[0], 0);
    // El taco se estrecha por detrás: la tabla sólo pisa su mitad delantera.
    assert.ok(Math.abs(box[4] - RIDER.y - pad.top) < 0.0015, name + ' · tope del apoyo');
    assert.ok(Math.abs(box[2] - RIDER.z - SCALE.z * pad.front) < 0.004, name + ' · frente del apoyo');
    const behind = box[5] - RIDER.z - SCALE.z * pad.back;
    assert.ok(behind > -0.002 && behind < (line.single ? 0.07 : 0.002), name + ' · trasera del apoyo');
    // Ancho de cada apoyo en torno a su tubo.
    for (let i = 0; i < n; i++) {
      const centre = seatAt(i, n) + (tubeSide(line, i) * NEXT) / 2;
      let reach = 0;
      for (let k = 0; k < flat.length; k += 3) {
        const d = Math.abs(flat[k] - centre);
        if (d < (line.single ? NEXT / 2 : NEXT)) reach = Math.max(reach, d);
      }
      // `reach` es lo que hay que librar: puede sobrar hasta un centímetro.
      assert.ok(
        reach < pad.reach + 0.001 && reach > pad.reach - 0.012,
        name + ' · ancho del apoyo ' + reach
      );
    }
    // Van juntas las dos primeras plazas y el jugador, solo en la última.
    // En la T, cuatro piernas apartadas no cabrían entre dos tubos.
    const taken = [...Array(n).keys()].filter((i) => occupied(1, i, n));
    assert.deepEqual(taken, [0, 1, n - 1], name);
    for (const i of taken) {
      const { mate, tube } = footrest(line, line.shut, i);
      assert.equal(mate, taken.includes(i + 1) ? 1 : taken.includes(i - 1) ? -1 : 0);
      for (let index = 0; index < 8; index++) {
        // Bastones junto al tubo en la T y por el lado libre en Castanesa.
        const side = (i + 1 + paletteFor(line, index)) % 2 ? 1 : -1;
        assert.equal(side, line.single ? (i === 0 ? -1 : 1) : tube, name + ' · mano de los bastones');
      }
    }
  }
}

// ---------- 3. Apoyo con la barra cerrada ----------
// Mitad del trayecto: todos han posado ya los esquís.
const midway = (line, i, out) => footrest(line, (line.shut + line.unlock) / 2, i, out);
// Hora sin gesto: los gestos sólo levantan, así que basta el mínimo.
function calm(ride, id) {
  let best = 0,
    low = Infinity;
  for (let c = 0; c < 44; c += 0.5) {
    let lift = 0;
    for (const sign of [-1, 1]) lift += footing(ride, id, sign, c, 0, () => 0).lift;
    if (lift < low - 1e-12) ((low = lift), (best = c));
  }
  return best;
}
// Altura de una pieza en cada punto de una cuadrícula de 5 mm.
function relief({ flat }, box, pick, start) {
  const D = 0.005,
    nx = Math.ceil((box[3] - box[0]) / D),
    nz = Math.ceil((box[5] - box[2]) / D);
  const out = new Float64Array(nx * nz).fill(start);
  for (let k = 0; k < flat.length; k += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = flat.subarray(k, k + 9);
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - box[0]) / D)),
      i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - box[0]) / D));
    const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - box[2]) / D)),
      j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - box[2]) / D));
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const x = box[0] + i * D,
          z = box[2] + j * D;
        const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
          b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        if (a >= 0 && b >= 0 && a + b <= 1)
          out[i * nz + j] = pick(out[i * nz + j], a * ay + b * by + (1 - a - b) * cy);
      }
  }
  return out;
}
// Menor distancia vertical entre la suela y el apoyo, y puntos encima de él.
function gap(ski, pad) {
  const sole = relief(ski, pad.box, Math.min, Infinity),
    top = relief(pad, pad.box, Math.max, -Infinity);
  let least = Infinity,
    points = 0;
  sole.forEach((y, k) => {
    const g = y - top[k];
    if (Number.isFinite(g)) ((least = Math.min(least, g)), points++);
  });
  return { least, points };
}
function resting(crew) {
  const range = [Infinity, -Infinity];
  for (const line of [kinds.get('4 fija 2.3'), kinds.get('6 nueva 5')]) {
    const n = line.data.seats,
      pads = split(barKey(line))[0];
    for (const { id, kit, name, body } of crew) {
      // Cada persona en una plaza que le toca por su número.
      const i = kit ? n - 1 : (id + line.single) % 2 ? 0 : 1,
        ride = midway(line, i);
      const pad = rotate(reach(pads, seatAt(i, n)), 0);
      const skis = body
        .pose(id, 0, ride, calm(ride, id))
        .pieces()
        .filter((p) => p.name === 'tabla');
      assert.equal(skis.length, 2);
      for (const ski of skis) {
        const { least, points } = gap(ski, pad);
        const where = line.data.name + ' · ' + name;
        assert.ok(points > 25, 'tabla fuera del apoyo · ' + where + ' · ' + points);
        assert.ok(
          least > 0.0005 && least < 0.004,
          'apoyo a ' + (least * 1000).toFixed(2) + ' mm · ' + where
        );
        range[0] = Math.min(range[0], least);
        range[1] = Math.max(range[1], least);
      }
    }
  }
  // Con la suspensión, viajero y barra giran juntos en torno al pasador.
  const { id, body } = crew.at(-1),
    ride = midway(kinds.get('4 fija 2.3'), 3);
  const still = body.pose(id, 0, ride, 5).coordinates();
  for (const pitch of [-0.09, 0.07]) {
    const c = Math.cos(pitch),
      s = Math.sin(pitch),
      moved = body.pose(id, 0, ride, 5, pitch).coordinates();
    for (let q = 0; q < moved.length; q += 3) {
      const y = moved[q + 1] * c + moved[q + 2] * s,
        z = moved[q + 2] * c - moved[q + 1] * s;
      const d = Math.hypot(moved[q] - still[q], y - still[q + 1], z - still[q + 2]);
      assert.ok(d < 1e-4, 'la suspensión separa los pies del reposapiés ' + d);
    }
  }
  return range;
}

// ---------- 4. Saltos a 120 Hz ----------
// Ciclo completo a la velocidad real de cada cable. `lever` es la distancia
// de la bota a la espátula.
const dt = 1 / 120,
  lever = 1.2;
const soles = (ride, id, clock) =>
  [-1, 1].map((sign) => ({ ...footing(ride, id, sign, clock, 0, () => 0) }));
const stride = (a, b) =>
  Math.hypot(b.aside - a.aside, b.lift - a.lift, b.reach - a.reach) +
  lever * (Math.abs(b.pitch - a.pitch) + Math.abs(b.yaw - a.yaw));
function continuity(crew) {
  let jump = 0,
    poses = 0;
  for (const line of kinds.values()) {
    const n = line.data.seats;
    for (const { id, kit, name, body } of crew) {
      if (kit ? id % 2 !== +line.single : line.data.name !== 'Cogulla' && !line.single) continue;
      const i = kit ? n - 1 : (id + line.single) % 2 ? 0 : 1;
      for (const [ref, from, to] of [
        [line.shut, Math.max(-5.3, (line.mount - line.shut) / line.speed), 6],
        [line.unlock, -4, Math.min(5.3, (line.release - line.unlock) / line.speed)],
      ]) {
        const at = (k) => ref + (from + k * dt) * line.speed,
          steps = Math.floor((to - from) / dt) - 1;
        // Buscar con los pies solos las imágenes de más movimiento y aquellas
        // en que entra o sale el gesto, y medir ahí las mallas.
        const pace = [],
          ride = {};
        let before = soles(footrest(line, at(0), i, ride), id, 500);
        for (let k = 1; k <= steps; k++) {
          const now = soles(footrest(line, at(k), i, ride), id, 500 + k * dt);
          const d = Math.max(...now.map((b, f) => stride(before[f], b)));
          pace.push({ k, d, edge: now.some((b, f) => b.weight > 0 !== before[f].weight > 0) });
          before = now;
        }
        const chosen = new Set(pace.filter((p) => p.edge || p.k % 90 === 0).map((p) => p.k));
        for (const p of pace.sort((a, b) => b.d - a.d).slice(0, 4)) chosen.add(p.k);
        const pose = (k) =>
          body.pose(id, line.restraint(at(k)), footrest(line, at(k), i), 500 + k * dt).coordinates();
        const seen = [];
        for (const k of [...chosen].sort((a, b) => a - b)) {
          const a = pose(k - 1),
            b = pose(k);
          assert.equal(a.length, b.length, 'cambia la malla de ' + name);
          for (let q = 0; q < a.length; q += 3) {
            const d = Math.hypot(a[q] - b[q], a[q + 1] - b[q + 1], a[q + 2] - b[q + 2]);
            if (d > jump) jump = d;
          }
          seen.push([k, b]);
          poses += 2;
        }
        // Rebobinar: cada instante devuelve exactamente la misma postura.
        for (const [k, b] of seen.reverse().filter((_, q) => q % 5 === 0))
          assert.deepEqual(pose(k), b, 'la postura depende del orden · ' + name);
      }
    }
  }
  assert.ok(jump < 0.022, 'salto de ' + (jump * 1000).toFixed(1) + ' mm a 120 Hz');
  return { jump, poses };
}

// ---------- 5. Enlace con el embarque y la salida ----------
// embarque.js dibuja a quien sube y baja con la postura de siempre: junto a
// la estación la silla seguida tiene que dar exactamente la misma.
function handover(crew) {
  for (const line of kinds.values()) {
    const near = (up, metres) => {
      const span = line.spans.find(
        (b) =>
          b.up &&
          !b.turn &&
          (up
            ? b.fromStation <= metres && metres < b.toStation
            : b.toStation <= metres && metres < b.fromStation)
      );
      return (
        span.progress + ((metres - span.fromStation) / (span.toStation - span.fromStation)) * span.interval
      );
    };
    for (const phase of [line.mount, near(true, 2.6), near(false, 2.6), line.release - 1e-3])
      for (const { id, kit, name, body } of crew) {
        const i = kit ? line.data.seats - 1 : id % 2,
          theta = line.restraint(phase);
        const a = body.pose(id, theta, footrest(line, phase, i), 300).coordinates();
        assert.deepEqual(
          body.pose(id, theta, null, 300).coordinates(),
          a,
          'salto al enlazar · ' + line.data.name + ' · ' + name
        );
      }
  }
}

// ---------- 6. Gestos con la barra cerrada ----------
// Pocos, lentos y sin repetición. Ninguno toca la barra ni la otra tabla, y
// ninguno hunde la tabla en el apoyo.
function gestures(crew) {
  let count = 0,
    shake = 0;
  const minutes = 11;
  for (const line of [kinds.get('4 fija 2.3'), kinds.get('6 nueva 5')]) {
    const n = line.data.seats,
      parts = split(barKey(line));
    for (const { id, kit, name, body } of crew) {
      const i = kit ? n - 1 : (id + line.single) % 2 ? 0 : 1,
        ride = midway(line, i);
      const bar = new Grid(parts.map((part) => rotate(reach(part, seatAt(i, n)), 0)));
      const base = soles(ride, id, calm(ride, id)).map((f) => f.lift);
      const starts = [],
        moments = [];
      let active = false,
        before = null;
      for (let k = 0; k <= minutes * 60 * 30; k++) {
        const now = soles(ride, id, k / 30);
        const moving = now.some((f, q) => f.lift > base[q] + 1e-9);
        if (moving && !active) starts.push(k / 30);
        if (moving && k % 40 === 0) moments.push(k / 30);
        if (before) now.forEach((f, q) => (shake = Math.max(shake, stride(before[q], f) / 4)));
        active = moving;
        before = now;
      }
      count += starts.length;
      const who = line.data.name + ' · ' + name;
      assert.ok(
        starts.length >= minutes * 0.4 && starts.length <= minutes * 3,
        who + ': ' + starts.length + ' gestos'
      );
      const waits = new Set(starts.slice(1).map((t, q) => Math.round((t - starts[q]) * 10)));
      assert.ok(waits.size > (starts.length - 1) * 0.6, 'gestos a compás · ' + who);
      for (const clock of moments) {
        const pieces = body.pose(id, 0, ride, clock).pieces(),
          legs = pieces.filter((p) => LEG.has(p.name));
        for (const p of legs) assert.ok(!bar.crossing(p), p.name + ' contra la barra en un gesto · ' + who);
        for (const a of legs)
          for (const b of legs)
            if (a.side < b.side)
              assert.ok(!meeting(a, b, lower(a), lower(b)), a.name + ' contra la otra pierna · ' + who);
      }
    }
  }
  assert.ok(shake < 0.012, 'gesto de ' + (shake * 1000).toFixed(1) + ' mm por imagen');
  return count;
}

// ---------- 7. Cada cual a su ritmo ----------
// Primero un esquí y luego el otro, y nadie a la vez que su vecino.
function rhythm() {
  for (const line of kinds.values())
    for (let palette = +line.single; palette < people; palette += 2) {
      const [a, b] = [0, 1].map((i) => landings(tubeSide(line, i), (i + 1 + palette) % people));
      for (const [first, second] of [a, b])
        assert.ok(
          first > 0.8 && second - first > 0.35 && second < 5.2,
          'orden al posar ' + first + ' ' + second
        );
      assert.ok(Math.abs(a[0] - b[0]) > 0.05 && Math.abs(a[1] - b[1]) > 0.05, 'dos personas al compás');
    }
}

// ---------- 8. Los ojos a bordo ----------
// La barra pasa por delante de la cara sin entrar en el plano cercano de la
// cámara (0,16 m, y más en las esquinas): si entra, se ve hueca.
function sight() {
  let least = Infinity;
  for (const line of kinds.values()) {
    const n = line.data.seats,
      parts = split(barKey(line)).map((part) => reach(part, seatAt(n - 1, n)));
    for (let theta = 0; theta <= 2.606; theta += 0.02) {
      const [y, z] = eyes(theta);
      for (const { flat } of parts.map((part) => rotate(part, theta)))
        for (let k = 0; k < flat.length; k += 9)
          for (let e = 0; e < 9; e += 3) {
            // Distancia a cada arista del triángulo.
            const a = k + e,
              b = k + ((e + 3) % 9);
            const d = [flat[b] - flat[a], flat[b + 1] - flat[a + 1], flat[b + 2] - flat[a + 2]],
              o = [-flat[a], y - flat[a + 1], z - flat[a + 2]];
            const t = Math.max(
              0,
              Math.min(
                1,
                (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1)
              )
            );
            least = Math.min(least, Math.hypot(o[0] - t * d[0], o[1] - t * d[1], o[2] - t * d[2]));
          }
    }
  }
  assert.ok(least > 0.19, 'la barra a ' + least.toFixed(3) + ' m de los ojos');
}

// Una línea por cada número de plazas, silla y velocidad: lo demás se repite.
const kinds = new Map();
for (const l of seated) {
  const key = [l.data.seats, cabinType(l), l.speed].join(' ');
  if (!kinds.has(key)) kinds.set(key, l);
}
// Acompañantes con su ropa y el jugador con cada conjunto.
function everyone() {
  const crew = [];
  for (let id = 0; id < people; id++)
    crew.push({ id, name: 'persona ' + id, body: traveller(null, false) });
  coleccion.forEach(({ design }, k) =>
    crew.push({ id: k, kit: true, name: design + ' ' + k, body: traveller(conjunto(design), false) })
  );
  return crew;
}
const CHECKS = {
  cycle,
  resting: () => resting(everyone()),
  continuity: ({ part }) => continuity(everyone().filter((_, k) => k % 3 === part)),
  handover: () => handover(everyone()),
  gestures: () => gestures(everyone()),
};
if (!isMainThread) {
  parentPort.on('message', (task) => parentPort.postMessage([task.check, CHECKS[task.check](task)]));
} else {
  const started = performance.now();
  assert.deepEqual([...kinds.keys()].sort(), [
    '4 clasica 5',
    '4 fija 2.3',
    '4 poma 4.2',
    '6 clasica 5',
    '6 nueva 5',
  ]);
  assert.equal(people, 8);
  measures();
  rhythm();
  sight();
  // Las cuatro sillas con T comparten apoyo y postura: cada una mira instantes
  // intercalados con los de las otras.
  const shared = [...kinds.values()].filter((l) => !l.single);
  const tasks = [];
  for (const line of kinds.values()) {
    const step = FINE ? 1 / 40 : line.single ? 1 / 24 : 1 / 12,
      late = line.single ? 0 : (step * shared.indexOf(line)) / shared.length;
    for (const closing of [true, false]) {
      const [a, b] = closing ? CLOSING : OPENING,
        half = a + step * Math.round((b - a) / 2 / step);
      for (const [from, to] of [
        [a, half],
        [half, b],
      ])
        tasks.push({ check: 'cycle', name: line.data.name, closing, from: from + late, to, step });
    }
  }
  for (const part of [0, 1, 2]) tasks.push({ check: 'continuity', part });
  for (const check of ['resting', 'handover', 'gestures']) tasks.push({ check });
  tasks.reverse();
  const results = [];
  await Promise.all(
    Array.from({ length: Math.min(6, availableParallelism()) }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { fine: FINE } });
      return new Promise((done, fail) => {
        const next = () => {
          const task = tasks.shift();
          if (task) worker.postMessage(task);
          else worker.terminate().then(done);
        };
        worker.on('message', (r) => (results.push(r), next()));
        worker.on('error', fail);
        next();
      });
    })
  );
  const of = (check) => results.filter((r) => r[0] === check).map((r) => r[1]);
  let crossed = 0;
  for (const { name, closing, found } of of('cycle'))
    for (const [what, e] of found) {
      crossed++;
      console.log(
        name.padEnd(10),
        closing ? 'cierre  ' : 'apertura',
        what.padEnd(34),
        String(e.n).padStart(4),
        e.first.toFixed(2) + '..' + e.last.toFixed(2) + ' s',
        'barra ' + e.theta.toFixed(2),
        e.who,
        '(' + e.at + ')'
      );
    }
  assert.equal(crossed, 0, 'algo atraviesa la silla, la barra, al vecino o a uno mismo');
  const poses = of('cycle').reduce((a, r) => a + r.poses, 0);
  const jump = Math.max(...of('continuity').map((r) => r.jump));
  const [low, high] = of('resting')[0].map((d) => (d * 1000).toFixed(1));
  console.log(
    'Reposapiés ·',
    poses,
    'posturas sin un cruce en cinco sillas · apoyo a',
    low + '-' + high,
    'mm · salto máximo',
    (jump * 1000).toFixed(1),
    'mm a 120 Hz ·',
    of('gestures')[0],
    'gestos ·',
    ((performance.now() - started) / 1000).toFixed(1) + ' s'
  );
}
