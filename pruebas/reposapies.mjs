import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Vector3 } from 'three';
import { Catalogue } from '../fuentes/taller.js';
import { Batches } from '../fuentes/mallas.js';
import { SeatedRider, chairGuest, chairLegs, guest } from '../fuentes/visitantes.js';
import { SkiLifts, armAngle, cabinType } from '../fuentes/remontes.js';
import { occupancy, occupied, paletteFor } from '../fuentes/embarque.js';
import {
  footrest,
  footing,
  gather,
  landings,
  packFoot,
  stride as legProgram,
  tubeSide,
  BAR,
  HIP,
  KNEE,
  LIMB,
  SEATED,
  WEDGE,
} from '../fuentes/reposapies.js';
import { eyes } from '../fuentes/telesilla.js';
import { LIGHTS } from '../fuentes/luz.js';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { jackets } from '../fuentes/vestuario.js';
import { crowdTailored, tailorCrowd } from '../fuentes/equipo.js';

// Quien viaja en la silla seguida frente a la barra y su reposapiés
// (reposapies.js). Se recorre el ciclo con el cuerpo real de SeatedRider y las
// mallas de la silla y de la barra, en el marco del pasador, y no se admite
// ni un triángulo cruzado: tablas, botas, piernas, bastones, brazos y cabeza
// contra la barra, el tubo, el apoyo y el asiento, y contra el vecino. En las
// demás sillas se exige lo mismo a las instancias que mueve el programa de
// vértices.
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
        // El muslo y el faldón descansan en el cojín. Nada más toca la silla.
        if (p.name !== 'chaqueta') {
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
      const { mate } = footrest(line, line.shut, i);
      assert.equal(mate, taken.includes(i + 1) ? 1 : taken.includes(i - 1) ? -1 : 0);
    }
    // Bastones junto al tubo en la T y por el lado libre en Castanesa. También
    // en las sillas a medio llenar, con una persona en cada par de plazas.
    for (let index = 0; index < 20; index++) {
      const load = occupancy(index);
      for (let i = 0; i < n; i++) {
        if (!occupied(load, i, n)) continue;
        const palette = paletteFor(line, index);
        assert.equal(palette % 2, line.single || load === 2 ? 1 : 0);
        const side = (i + load + palette) % 2 ? 1 : -1,
          free = i === 0 || load === 2 ? -1 : 1;
        assert.equal(side, line.single ? free : tubeSide(line, i), name + ' · mano de los bastones');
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

// ---------- 9. Las demás sillas ----------
// Sus pasajeros son instancias de una postura horneada y las piernas las mueve
// la GPU. Aquí se ejecuta el mismo texto del programa (`stride`, reposapies.js), con los
// números que el lote le manda.
const GLSL = {
  floor: Math.floor,
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  max: Math.max,
  min: Math.min,
  mix: (a, b, k) => a + (b - a) * k,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
};
const move = new Function(
  ...Object.keys(GLSL),
  'return ' +
    legProgram
      .trim()
      .replace(/^void stride\(.*\)\{/, 'function(p,limb,left,right){')
      .replace(/\bfloat /g, 'let ')
)(...Object.values(GLSL));
const station = { cpu: false, renderer: {}, state: { seconds: 0 } };
const lot = new Batches({
  api: { memory: { buffer: new ArrayBuffer(12 * 2048 * 4) }, transforms: () => 0 },
});
const bake = (id) =>
  lot.use('pasajero' + id + (crowdTailored() ? '-medida' : ''), () => chairGuest(station, id), 1);
// Vértices de esa persona en el marco del pasador. Null si no aparta los pies.
function carried(line, phase, i, id, clock) {
  station.state.seconds = clock;
  const group = bake(id),
    { model } = group;
  group.used = 0;
  group.hinge(0, 0, 0, 0, 0, 3, SCALE.x, SCALE.z);
  const legs = chairLegs(station, line, phase, i, id);
  if (legs) group.legs(legs);
  const { arr } = group,
    { data, n } = model;
  const left = { x: arr[3] - 2, y: arr[8] },
    right = { x: arr[9], y: arr[10] };
  const at = new Float64Array(3 * n),
    p = {};
  for (let k = 0, q = 0; q < at.length; k += 7, q += 3) {
    p.x = data[k];
    p.y = data[k + 1];
    p.z = data[k + 2];
    if (legs && data[k + 6] >= LIMB) move(p, data[k + 6], left, right);
    at[q] = SCALE.x * p.x;
    at[q + 1] = RIDER.y + p.y;
    at[q + 2] = RIDER.z + SCALE.z * p.z;
  }
  return { at, model, moved: !!legs };
}
// Reparto de los índices por la marca del primer vértice de cada triángulo.
const shares = new Map();
function share(model) {
  const { data, index } = model,
    parts = new Map();
  for (let k = 0; k < index.length; k += 3) {
    const mark = data[7 * index[k] + 6] - LIMB,
      group = Math.floor(mark / 4),
      weight = mark - 4 * group;
    const name =
      mark < 0 ? 'cuerpo' : group > 1 ? 'bastones' : weight >= 2 ? 'tabla' : weight >= 1 ? 'caña' : 'muslo';
    const side = mark < 0 ? 0 : group % 2 ? 1 : -1;
    if (!parts.has(name + side)) parts.set(name + side, { name, side, list: [] });
    parts.get(name + side).list.push(index[k], index[k + 1], index[k + 2]);
  }
  shares.set(model, [...parts.values()]);
  return shares.get(model);
}
const limbs = ({ at, model }) =>
  (shares.get(model) ?? share(model)).map(({ name, side, list }) => {
    const flat = new Float64Array(3 * list.length);
    for (let k = 0, q = 0; k < list.length; k++) {
      const e = 3 * list[k];
      flat[q++] = at[e];
      flat[q++] = at[e + 1];
      flat[q++] = at[e + 2];
    }
    return { name, side, ...piece(flat) };
  });
// El mismo ciclo de `cycle`, con los ocho repartos de una silla cualquiera: dos
// maneras de llenarla y cuatro paletas. En cada línea se dan cuatro de ellos.
const crews = [0, 1, 2, 3].flatMap((palette) => [1, 2].map((load) => ({ load, palette: 2 * palette })));
function neighbours({ name, from, to, step, closing }) {
  const line = seated.find((l) => l.data.name === name),
    n = line.data.seats;
  const shell = shape('silla-' + n + '-' + cabinType(line)),
    parts = split(barKey(line));
  const seats = Array.from({ length: n }, (_, i) => ({
    solid: new Grid([reach(shell, seatAt(i, n))]),
    bar: parts.map((part) => reach(part, seatAt(i, n))),
  }));
  const found = new Map();
  let poses = 0;
  const count = Math.round((to - from) / step);
  for (let k = 0; k < count; k++) {
    const s = from + k * step,
      phase = (closing ? line.shut : line.unlock) + s * line.speed;
    if (phase < line.mount || phase >= line.release) continue;
    const theta = line.restraint(phase),
      turned = seats.map(({ bar }) => new Grid(bar.map((part) => rotate(part, theta))));
    for (const { load, palette } of FINE ? crews : [crews[(3 * k) % crews.length]]) {
      const crew = [];
      for (let i = 0; i < n; i++) {
        if (!occupied(load, i, n)) continue;
        // Pares o impares, como los reparte paletteFor (lo exige `measures`).
        const id = (i + load + palette + (line.single || load === 2 ? 1 : 0)) % people;
        const pieces = limbs(carried(line, phase, i, id, 100 + s));
        const note = (a, b, hit) => {
          const what = a.name + ' × ' + b;
          if (!hit) return;
          const seen = found.get(what),
            spot = [hit.at[0], hit.at[1] - RIDER.y, hit.at[2]].map((v) => v.toFixed(3)).join(' ');
          if (seen) ((seen.n += 1), (seen.last = s));
          else
            found.set(what, {
              n: 1,
              first: s,
              last: s,
              who: 'vecina, plaza ' + i + ' persona ' + id,
              at: spot,
              theta,
            });
        };
        poses++;
        const poles = pieces.find((p) => p.name === 'bastones');
        for (const p of pieces) {
          const hit = turned[i].crossing(p);
          if (hit) note(p, PARTS[hit.piece], hit);
          if (p.name === 'cuerpo') continue;
          // El muslo descansa en el cojín y la mano sujeta los bastones.
          if (p.name !== 'muslo') note(p, 'asiento', seats[i].solid.crossing(p));
          if (p !== poles) note(poles, p.name + ' propia', meeting(poles, p));
        }
        const legs = pieces.filter((p) => ['tabla', 'caña'].includes(p.name));
        for (const a of legs)
          for (const b of legs) if (a.side < b.side) note(a, b.name + ' de la otra pierna', meeting(a, b));
        crew.push({ i, pieces, note });
      }
      for (const a of crew) {
        const b = crew.find((c) => c.i === a.i + 1);
        if (!b) continue;
        for (const { flat, box } of b.pieces) {
          for (let e = 0; e < flat.length; e += 3) flat[e] += NEXT;
          box[0] += NEXT;
          box[3] += NEXT;
        }
        for (const p of a.pieces)
          for (const q of b.pieces) a.note(p, q.name + ' del vecino', meeting(p, q));
      }
    }
  }
  return { name, closing, poses, found: [...found] };
}
function instances() {
  // La postura horneada tiene las articulaciones que supone el programa.
  const body = traveller(null, false);
  for (let id = 0; id < people; id++) {
    for (const { side, joints } of body.pose(id, 2.606, null, null).pieces()) {
      if (!joints) continue;
      const [ankle, knee, upper] = joints,
        near = (p, q, z = 0.001) =>
          Math.hypot(p.x - side * q.x, p.y - q.y) < 0.001 && Math.abs(p.z - q.z) < z;
      assert.ok(near(knee, KNEE) && near(upper, HIP), 'rodilla y cadera de la persona ' + id);
      // Cada persona adelanta un pie menos de dos centímetros.
      assert.ok(
        near(ankle, { x: SEATED.x, y: SEATED.y + 0.17, z: SEATED.z + 0.02 }, 0.0185),
        'tobillo de la persona ' + id
      );
    }
    // Sin nada que esquivar el programa deja cada vértice donde estaba.
    const { data } = bake(id).model,
      p = {};
    const [x, y] = packFoot([], 0, { aside: 0, lift: 0, pitch: 0, yaw: 0, spread: 0 }, 0);
    for (let k = 0; k < data.length; k += 7) {
      if (data[k + 6] < LIMB) continue;
      [p.x, p.y, p.z] = data.subarray(k, k + 3);
      move(p, data[k + 6], { x, y }, { x, y });
      const d = Math.hypot(p.x - data[k], p.y - data[k + 1], p.z - data[k + 2]);
      assert.ok(d < 1e-5, 'el reposo mueve la pierna ' + d);
    }
  }
  const range = [Infinity, -Infinity];
  let jump = 0;
  for (const line of [kinds.get('4 fija 2.3'), kinds.get('6 nueva 5')]) {
    const pads = split(barKey(line))[0],
      n = line.data.seats,
      half = (line.shut + line.unlock) / 2;
    for (let id = 0; id < people; id++)
      for (const i of [0, 1]) {
        const where = line.data.name + ' · vecina, plaza ' + i + ' persona ' + id;
        // Al subir y al bajar la dibuja embarque.js con la postura de siempre.
        for (const phase of [line.mount, line.release - 1e-3])
          assert.equal(chairLegs(station, line, phase, i, id), null, 'salto al enlazar · ' + where);
        // Con la barra cerrada las tablas pisan el apoyo.
        const pad = rotate(reach(pads, seatAt(i, n)), 0),
          clock = calm(footrest(line, half, i), id);
        for (const ski of limbs(carried(line, half, i, id, clock)).filter((p) => p.name === 'tabla')) {
          const { least, points } = gap(ski, pad);
          assert.ok(points > 25, 'tabla fuera del apoyo · ' + where);
          assert.ok(
            least > 0.0003 && least < 0.0045,
            'apoyo a ' + (least * 1000).toFixed(2) + ' mm · ' + where
          );
          range[0] = Math.min(range[0], least);
          range[1] = Math.max(range[1], least);
        }
        // Todas las imágenes a 120 Hz, con uno de cada cuarenta vértices.
        const { data } = bake(id).model,
          some = [];
        for (let k = 0; k < data.length; k += 7) if (data[k + 6] >= LIMB) some.push(k);
        const chosen = some.filter((_, q) => q % 40 === 0);
        for (const [ref, a, b] of [
          [line.shut, -5.3, 6],
          [line.unlock, -4, 5.3],
        ]) {
          let before = null;
          for (let k = 0; k <= (b - a) / dt; k++) {
            const s = a + k * dt,
              phase = ref + s * line.speed;
            if (phase < line.mount || phase >= line.release) continue;
            station.state.seconds = 500 + s;
            const legs = chairLegs(station, line, phase, i, id);
            const left = legs && { x: legs[0], y: legs[1] },
              right = legs && { x: legs[2], y: legs[3] };
            const now = chosen.map((v) => {
              const p = { x: data[v], y: data[v + 1], z: data[v + 2] };
              if (legs) move(p, data[v + 6], left, right);
              return p;
            });
            if (before)
              now.forEach((p, q) => {
                const o = before[q];
                jump = Math.max(jump, Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z));
              });
            before = now;
          }
        }
      }
  }
  assert.ok(jump < 0.022, 'salto de ' + (jump * 1000).toFixed(1) + ' mm en una silla vecina');
  // Los pies van y vuelven por la instancia sin perder ni un paso, tampoco en
  // los extremos, donde ocupan los 24 bits de un flotante.
  for (const aside of [-0.4, -0.0004, 0, 0.4])
    for (const lift of [-0.04, 0, 0.16])
      for (const pitch of [0, 0.0015, 0.375])
        for (const yaw of [-0.125, 0, 0.125]) {
          const code = packFoot([], 0, { aside, lift, pitch, yaw, spread: 0 }, 0);
          assert.ok(code.every((v) => Math.fround(v + 2) === v + 2));
          const boot = { x: SEATED.x, y: SEATED.y, z: SEATED.z };
          move(boot, LIMB + 6, {}, { x: code[0], y: code[1] });
          const d = Math.hypot(boot.x - SEATED.x - aside, boot.y - SEATED.y - lift, boot.z - SEATED.z);
          assert.ok(d < 1e-6, 'el pie llega a ' + d + ' m de su sitio');
        }
  // El móvil mueve las mismas piernas, con las marcas que hornea el ayudante de
  // fondo. La CPU conserva la postura fija, sin marcas que interpretar.
  const line = kinds.get('4 fija 2.3'),
    phone = { ...station, renderer: { compact: true } },
    cpu = { ...station, cpu: true };
  assert.deepEqual(
    [...chairLegs(phone, line, line.shut, 0, 1)],
    [...chairLegs(station, line, line.shut, 0, 1)]
  );
  assert.equal(chairLegs(cpu, line, line.shut, 0, 1), null);
  const marked = guest('silla', 1).freeze();
  assert.ok(marked.data.some((v, k) => k % 7 === 6 && v >= LIMB));
  assert.deepEqual(chairGuest(phone, 1).freeze().data, marked.data);
  const plain = chairGuest(cpu, 1).freeze();
  assert.deepEqual(plain.index, marked.index);
  plain.data.forEach((v, k) => assert.equal(v, k % 7 === 6 ? 0 : marked.data[k]));
  return { range, jump };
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
  neighbours,
  instances,
  resting: () => resting(everyone()),
  continuity: ({ part }) => continuity(everyone().filter((_, k) => k % 3 === part)),
  handover: () => handover(everyone()),
  gestures: () => gestures(everyone()),
};
if (!isMainThread) {
  parentPort.on('message', (task) => {
    tailorCrowd(!!task.tailored);
    parentPort.postMessage([task.check, CHECKS[task.check](task)]);
  });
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
      ]) {
        const task = { name: line.data.name, closing, from: from + late, to, step };
        tasks.push({ check: 'cycle', ...task });
        // Las instancias comparten postura en las cuatro sillas con T: entre
        // todas completan el paso más fino.
        const wide = FINE ? (line.single ? 1 : shared.length) : 2;
        // Con la ropa sencilla del móvil y con la de colección del ordenador,
        // que abulta más: unas gafas rozaban la barra sólo en la segunda.
        for (const tailored of [false, true])
          tasks.push({ check: 'neighbours', ...task, tailored, from: from + wide * late, step: wide * step });
      }
    }
  }
  for (const part of [0, 1, 2]) tasks.push({ check: 'continuity', part });
  for (const check of ['resting', 'handover', 'gestures', 'instances']) tasks.push({ check });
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
  for (const { name, closing, found } of [...of('cycle'), ...of('neighbours')])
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
  const poses = of('cycle').reduce((a, r) => a + r.poses, 0),
    others = of('neighbours').reduce((a, r) => a + r.poses, 0);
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
  const [{ range, jump: hop }] = of('instances');
  console.log(
    'Sillas vecinas ·',
    others,
    'posturas sin un cruce · apoyo a',
    range.map((d) => (d * 1000).toFixed(1)).join('-'),
    'mm · salto máximo',
    (hop * 1000).toFixed(1),
    'mm a 120 Hz'
  );
}
