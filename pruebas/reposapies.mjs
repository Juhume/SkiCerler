import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { Catalogue } from '../fuentes/taller.js';
import { SeatedRider } from '../fuentes/visitantes.js';
import { SkiLifts, armAngle, cabinType } from '../fuentes/remontes.js';
import { footrest, footing, PAD } from '../fuentes/reposapies.js';
import { LIGHTS } from '../fuentes/luz.js';
import { coleccion, conjunto } from '../fuentes/coleccion.js';
import { jackets } from '../fuentes/vestuario.js';

// Pies de la silla seguida frente al reposapiés (reposapies.js). Se recorre
// el ciclo de la barra con el cuerpo real de SeatedRider y las mallas de la
// silla y de la barra, en el marco del pasador: todas las familias y plazas,
// las ocho personas posibles y los seis conjuntos del jugador.

const started = performance.now();
const data = (id) => JSON.parse(readFileSync(new URL('../datos/' + id + '.json', import.meta.url)));
const models = new Catalogue(data('sillas'));
const { lifts, houses } = data('estacion');
const seated = new SkiLifts(lifts, houses).lines.filter((l) => l.data.seats);

// Familias en servicio: plazas y carcasa de cada línea con sillas.
const families = new Map();
for (const l of seated) {
  const n = l.data.seats,
    key = n + '-' + cabinType(l);
  families.set(key, { n, shell: 'silla-' + key });
}
assert.deepEqual([...families.keys()].sort(), ['4-clasica', '4-fija', '4-poma', '6-clasica', '6-nueva']);
const fastest = Math.max(...seated.map((l) => l.speed));

// ---------- geometría ----------
// Un triángulo son nueve coordenadas y su caja en 9..14.
function boxed(T) {
  const out = new Float64Array(15);
  out.set(T);
  for (let a = 0; a < 3; a++) {
    out[9 + a] = Math.min(T[a], T[3 + a], T[6 + a]);
    out[12 + a] = Math.max(T[a], T[3 + a], T[6 + a]);
  }
  return out;
}
// Coordenadas seguidas de los índices [from, to) de una malla y su caja.
function soup(model, from = 0, to = model.j) {
  const { index, data } = model;
  const flat = new Float64Array((to - from) * 3),
    box = new Float64Array(15);
  box.fill(Infinity, 9, 12);
  box.fill(-Infinity, 12, 15);
  for (let k = from, q = 0; k < to; k++) {
    const i = index[k] * 7;
    for (let a = 0; a < 3; a++, q++) {
      const c = (flat[q] = data[i + a]);
      if (c < box[9 + a]) box[9 + a] = c;
      if (c > box[12 + a]) box[12 + a] = c;
    }
  }
  return { flat, box };
}
function triangles(model) {
  const { flat } = soup(model),
    out = [];
  for (let k = 0; k < flat.length; k += 9) out.push(boxed(flat.subarray(k, k + 9)));
  return out;
}
function group(list) {
  const box = new Float64Array(15);
  box.fill(Infinity, 9, 12);
  box.fill(-Infinity, 12, 15);
  for (const T of list)
    for (let a = 0; a < 3; a++) {
      box[9 + a] = Math.min(box[9 + a], T[9 + a]);
      box[12 + a] = Math.max(box[12 + a], T[12 + a]);
    }
  return { list, box };
}
const overlap = (A, B) =>
  A[9] <= B[12] && B[9] <= A[12] && A[10] <= B[13] && B[10] <= A[13] && A[11] <= B[14] && B[11] <= A[14];
// Arista a-b de T contra el triángulo S (Möller–Trumbore).
function pierces(T, a, b, S) {
  const dx = T[b] - T[a],
    dy = T[b + 1] - T[a + 1],
    dz = T[b + 2] - T[a + 2];
  const e1x = S[3] - S[0],
    e1y = S[4] - S[1],
    e1z = S[5] - S[2];
  const e2x = S[6] - S[0],
    e2y = S[7] - S[1],
    e2z = S[8] - S[2];
  const hx = dy * e2z - dz * e2y,
    hy = dz * e2x - dx * e2z,
    hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) < 1e-14) return false;
  const f = 1 / det,
    sx = T[a] - S[0],
    sy = T[a + 1] - S[1],
    sz = T[a + 2] - S[2];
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
function cuts(A, B) {
  for (let i = 0; i < 9; i += 3) {
    const j = (i + 3) % 9;
    if (pierces(A, i, j, B) || pierces(B, i, j, A)) return true;
  }
  return false;
}
// Triángulos de una pieza que entran en una caja. Los demás no se crean.
function within({ flat, box }, B, keep) {
  const out = [];
  if (!overlap(box, B)) return out;
  for (let k = 0; k < flat.length; k += 9) {
    let apart = false;
    for (let a = 0; a < 3 && !apart; a++) {
      const p = flat[k + a],
        q = flat[k + 3 + a],
        r = flat[k + 6 + a];
      apart =
        (p > B[12 + a] && q > B[12 + a] && r > B[12 + a]) || (p < B[9 + a] && q < B[9 + a] && r < B[9 + a]);
    }
    if (!apart && (!keep || keep(flat, k))) out.push(boxed(flat.subarray(k, k + 9)));
  }
  return out;
}
// Llama a `hit(A)` por cada triángulo de la pieza que corta a `other`.
function crossings(piece, other, hit, keep) {
  const body = within(piece, other.box, keep);
  if (!body.length) return;
  const reached = group(body);
  const near = other.list.filter((B) => overlap(B, reached.box));
  for (const A of body) if (near.some((B) => overlap(A, B) && cuts(A, B))) hit(A);
}

// ---------- silla y barra en el marco del pasador ----------
// La barra gira alrededor de la bisagra; su malla tiene el origen en ella.
const HINGE = { y: -2.173, z: 0.245 },
  RIDER = { y: -3.151, z: -0.079 },
  SCALE = { x: 0.91, z: 0.97 };
const seatAt = (i, n) => (i - (n - 1) / 2) * 0.535;
// Sólo lo que queda al alcance de una plaza, desplazado a su origen.
const reach = (list, u) =>
  list
    .filter((T) => T[12] > u - 0.45 && T[9] < u + 0.45)
    .map((T) => boxed([T[0] - u, T[1], T[2], T[3] - u, T[4], T[5], T[6] - u, T[7], T[8]]));
function rotate(list, theta) {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return group(
    list.map((T) => {
      const t = [];
      for (let k = 0; k < 9; k += 3)
        t.push(T[k], HINGE.y + T[k + 1] * c - T[k + 2] * s, HINGE.z + T[k + 1] * s + T[k + 2] * c);
      return boxed(t);
    })
  );
}
// Almohadilla, tubo vertical y resto de la barra, por la posición de cada
// triángulo en la malla del seguro, recortados a cada plaza.
const bars = new Map();
for (const n of [4, 6]) {
  const parts = { almohadilla: [], tubo: [], barra: [] };
  for (const T of triangles(models.get('seguro-' + n + '-clasica'))) {
    const y = (T[1] + T[4] + T[7]) / 3,
      z = (T[2] + T[5] + T[8]) / 3;
    parts[
      y < -0.96 && z < -0.77 && z > -0.9
        ? 'almohadilla'
        : Math.abs(z + 0.81) < 0.035 && y < -0.21
          ? 'tubo'
          : 'barra'
    ].push(T);
  }
  for (let i = 0; i < n; i++)
    bars.set(
      n + '·' + i,
      Object.fromEntries(Object.entries(parts).map(([kind, list]) => [kind, reach(list, seatAt(i, n))]))
    );
}
const shells = new Map();
for (const [key, f] of families) {
  const shell = triangles(models.get(f.shell));
  for (let i = 0; i < f.n; i++) shells.set(key + '·' + i, reach(shell, seatAt(i, f.n)));
}
// Muchas plazas ven las mismas piezas. Cada forma distinta se mide una vez,
// por separado para el jugador (última plaza) y el resto.
function shapes(places, flatten) {
  const own = { player: [], others: [] };
  for (const [place, value] of places) {
    const [key, i] = place.split('·');
    const side = own[+i === parseInt(key) - 1 ? 'player' : 'others'];
    const list = flatten(value);
    const same = (o) =>
      o.list.length === list.length &&
      o.list.every((T, k) => T.every((c, q) => Math.abs(c - list[k][q]) < 1e-5));
    if (!side.some(same)) side.push({ place, value, list });
  }
  return own;
}
const seatShapes = shapes(shells, (list) => list);
const barShapes = shapes(bars, (parts) => Object.values(parts).flat());
for (const side of ['player', 'others'])
  for (const shape of seatShapes[side]) shape.solid = group(shape.value);

// ---------- viajero con sus piezas separadas ----------
const world = {
  renderer: { lighting: LIGHTS[0] },
  camera: { position: new Vector3(0, 0, 10) },
  state: { seconds: 0, still: true },
  cpu: false,
};
function traveller(kit, detail) {
  const rider = new SeatedRider(detail),
    parts = [];
  let mark = 0;
  const close = (name, side, joints) => {
    parts.push({ name, side, from: mark, to: rider.j, joints });
    mark = rider.j;
  };
  // La tabla es lo dibujado justo antes de la bota. Lo demás se salta.
  const o = rider.outfit,
    { boot, trousers, hand } = Object.getPrototypeOf(o);
  o.boot = function (b, side, ...rest) {
    close('tabla', side);
    const r = boot.call(this, b, side, ...rest);
    close('bota', side);
    return r;
  };
  o.trousers = function (b, side, ankle, knee, upper, ...rest) {
    mark = rider.j;
    const r = trousers.call(this, b, side, ankle, knee, upper, ...rest);
    close('pierna', side, [ankle.clone(), knee.clone(), upper.clone()]);
    return r;
  };
  o.hand = function (...a) {
    const r = hand.call(this, ...a);
    mark = rider.j;
    return r;
  };
  return {
    kit,
    detail,
    parts,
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
      assert.equal(parts.map((p) => p.name).join(), 'tabla,bota,pierna,tabla,bota,pierna');
      return parts.map((p) => ({ ...p, ...soup(rider, p.from, p.to) }));
    },
    // Coordenadas de tablas, botas y piernas, en orden fijo.
    coordinates() {
      return parts.map((p) => soup(rider, p.from, p.to).flat);
    },
  };
}
const local = (q) => [SCALE.x * q.x, RIDER.y + q.y, RIDER.z + SCALE.z * q.z];
// Filtro para `crossings`: triángulos más cercanos a la tibia que al muslo.
function shin({ joints }) {
  const [ankle, knee, upper] = joints.map(local);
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

// Tramo sintético a `metres` de la estación, alejándose (cierre) o
// acercándose (apertura).
const span = (metres, leaving) => ({
  fromStation: metres,
  toStation: metres + (leaving ? 1 : -1),
  up: true,
  turn: false,
});
const barAt = (metres, leaving) => armAngle(span(metres, leaving), 0, 1);
const rideAt = (metres, leaving) => footrest(span(metres, leaving), 0, {});

// Acompañantes con su ropa y el jugador con cada conjunto, sin detalle (CPU)
// y con él (GPU). El cuerpo detallado cuesta diez veces más: se muestrea menos.
const people = jackets.length;
assert.equal(people, 8);
const crew = [];
for (let id = 0; id < people; id++)
  crew.push({ id, name: 'acompañante ' + id, body: traveller(null, false) });
coleccion.forEach(({ design }, k) => {
  // Entre los seis conjuntos aparecen las ocho personas.
  crew.push({
    id: (k + 3) % people,
    name: design + ' ' + ((k + 3) % people),
    body: traveller(conjunto(design), false),
  });
  crew.push({ id: k, name: design + ' detallado ' + k, body: traveller(conjunto(design), true) });
});
const light = crew.filter((p) => !p.body.detail);

// ---------- 1. Medidas de la almohadilla ----------
// PAD (reposapies.js) debe coincidir con la malla de la barra cerrada.
for (const [place, parts] of bars) {
  const { box, list } = rotate(parts.almohadilla, 0);
  assert.ok(list.length > 20 && parts.tubo.length && parts.barra.length > 100, place);
  assert.ok(Math.abs(box[13] - RIDER.y - PAD.top) < 0.001, place + ' · tope de la almohadilla');
  assert.ok(
    Math.abs(box[11] - RIDER.z - SCALE.z * PAD.front) < 0.002,
    place + ' · frente de la almohadilla'
  );
  assert.ok(
    Math.abs(box[14] - RIDER.z - SCALE.z * PAD.back) < 0.002,
    place + ' · trasera de la almohadilla'
  );
}

// ---------- 2. Ciclo de la barra ----------
// Nada toca el tubo, la barra ni el asiento. Con la almohadilla, ni botas
// ni piernas. La tabla sí: el arco de la almohadilla corta siempre la parte
// delantera para quedar debajo. Se exige que sea lejos de la bota, en un
// solo instante corto y con la barra todavía en movimiento.
const FINE = 0.025;
const metres = [];
for (let k = 0; 2.4 + k * FINE < 19.6; k++) {
  const m = 2.4 + k * FINE;
  if (k % 8 === 0 || (m > 8.7 && m < 9.8) || (k % 4 === 0 && m > 7 && m < 12)) metres.push({ m, k });
}
const passes = new Map();
let nearest = Infinity;
for (const leaving of [true, false])
  for (const { m, k } of metres) {
    const theta = barAt(m, leaving),
      ride = rideAt(m, leaving);
    const turned = Object.fromEntries(
      Object.entries(barShapes).map(([who, list]) => [
        who,
        list.map(({ place, value }) => ({
          place,
          parts: Object.entries(value).map(([kind, part]) => [kind, rotate(part, theta)]),
        })),
      ])
    );
    for (const { id, name, body } of crew) {
      if (body.detail && k % (m > 8.7 && m < 9.8 ? 8 : 40)) continue;
      const pieces = body.pose(id, theta, ride, 100 + m).pieces(),
        who = body.kit ? 'player' : 'others';
      const fail = (piece, what) =>
        assert.fail(
          piece.name +
            ' atraviesa ' +
            what +
            ' · ' +
            name +
            (leaving ? ' cierre' : ' apertura') +
            ' m ' +
            m.toFixed(3)
        );
      for (const piece of pieces) {
        // El muslo descansa en el asiento; la pantorrilla no lo toca.
        const keep = piece.name === 'pierna' ? shin(piece) : null;
        // Hacia el asiento la pierna va despacio: basta mirar cada 20 cm.
        if (k % 8 === 0)
          for (const { place, solid } of seatShapes[who])
            crossings(piece, solid, () => fail(piece, 'el asiento ' + place), keep);
        for (const { place, parts } of turned[who])
          for (const [kind, bar] of parts)
            crossings(piece, bar, (A) => {
              if (piece.name !== 'tabla' || kind !== 'almohadilla')
                fail(piece, kind + ' en la plaza ' + place);
              const ankle = local(
                pieces.find((p) => p.name === 'pierna' && p.side === piece.side).joints[0]
              );
              nearest = Math.min(nearest, ankle[2] - A[14]);
              assert.ok(theta > 0.12, 'tabla y almohadilla con la barra ya cerrada · ' + name + ' m ' + m);
              const pass = [name, place, piece.side, leaving].join();
              if (!body.detail) (passes.get(pass) ?? passes.set(pass, new Set()).get(pass)).add(k);
            });
      }
    }
  }
let longest = 0;
for (const [pass, seen] of passes) {
  const list = [...seen].sort((a, b) => a - b);
  assert.equal(list.length, list.at(-1) - list[0] + 1, 'la almohadilla cruza dos veces · ' + pass);
  longest = Math.max(longest, list.length * FINE);
}
assert.ok(longest <= 0.26, 'cruce de ' + longest.toFixed(3) + ' m de cable');
assert.ok(nearest > 0.15, 'cruce junto a la bota, a ' + nearest.toFixed(3) + ' m del tobillo');

// ---------- 3. Apoyo con la barra cerrada ----------
// Hora sin gesto: los gestos sólo levantan, así que basta el mínimo.
function calm(id) {
  const ride = { metres: 23, leaving: true };
  let best = 0,
    low = Infinity;
  for (let c = 0; c < 44; c += 0.5) {
    let lift = 0;
    for (const sign of [-1, 1]) lift += footing(ride, id, sign, c, 0, () => 0).lift;
    if (lift < low - 1e-12) ((low = lift), (best = c));
  }
  return best;
}
// Altura de una lista de triángulos en el punto (x, z).
function height(list, x, z, pick, best) {
  for (const T of list) {
    if (x < T[9] || x > T[12] || z < T[11] || z > T[14]) continue;
    const d = (T[5] - T[8]) * (T[0] - T[6]) + (T[6] - T[3]) * (T[2] - T[8]);
    if (Math.abs(d) < 1e-12) continue;
    const a = ((T[5] - T[8]) * (x - T[6]) + (T[6] - T[3]) * (z - T[8])) / d,
      b = ((T[8] - T[2]) * (x - T[6]) + (T[0] - T[6]) * (z - T[8])) / d;
    if (a >= 0 && b >= 0 && a + b <= 1) best = pick(best, a * T[1] + b * T[4] + (1 - a - b) * T[7]);
  }
  return best;
}
// Menor distancia vertical entre la suela y la almohadilla.
function gap(ski, pad) {
  const reachable = new Float64Array(15);
  reachable.set(pad.box);
  reachable[10] = -Infinity;
  reachable[13] = Infinity;
  const sole = within(ski, reachable);
  let least = Infinity,
    points = 0;
  for (let x = Math.max(ski.box[9], pad.box[9]); x <= Math.min(ski.box[12], pad.box[12]); x += 0.005)
    for (let z = pad.box[11]; z <= pad.box[14]; z += 0.005) {
      const g = height(sole, x, z, Math.min, Infinity) - height(pad.list, x, z, Math.max, -Infinity);
      if (Number.isFinite(g)) ((least = Math.min(least, g)), points++);
    }
  return { least, points };
}
const rest = [Infinity, -Infinity];
const cushion = rotate(bars.get('6·5').almohadilla, 0);
for (const { id, name, body } of crew)
  for (const piece of body.pose(id, 0, { metres: 23, leaving: true }, calm(id)).pieces()) {
    if (piece.name !== 'tabla') continue;
    const { least, points } = gap(piece, cushion);
    assert.ok(points > 40, 'tabla fuera de la almohadilla · ' + name);
    assert.ok(least > 0.0005 && least < 0.004, 'apoyo a ' + (least * 1000).toFixed(2) + ' mm · ' + name);
    rest[0] = Math.min(rest[0], least);
    rest[1] = Math.max(rest[1], least);
  }

// Con la suspensión, viajero y barra giran juntos en torno al pasador.
{
  const { id, body } = light.at(-1),
    ride = { metres: 23, leaving: true };
  const still = body.pose(id, 0, ride, 5).coordinates();
  for (const pitch of [-0.09, 0.07]) {
    const c = Math.cos(pitch),
      s = Math.sin(pitch);
    body
      .pose(id, 0, ride, 5, pitch)
      .coordinates()
      .forEach((moved, k) => {
        for (let q = 0; q < moved.length; q += 3) {
          const y = moved[q + 1] * c + moved[q + 2] * s,
            z = moved[q + 2] * c - moved[q + 1] * s;
          const d = Math.hypot(moved[q] - still[k][q], y - still[k][q + 1], z - still[k][q + 2]);
          assert.ok(d < 1e-4, 'la suspensión separa los pies del reposapiés ' + d);
        }
      });
  }
}

// ---------- 4. Saltos a 120 Hz ----------
// A la velocidad máxima del cable, que ninguna silla alcanza todavía con la
// barra en movimiento. `lever` es la distancia de la bota a la espátula.
const dt = 1 / 120,
  advance = fastest * dt,
  lever = 1.2;
const feetAt = (id, m, leaving, clock) =>
  [-1, 1].map((sign) => ({ ...footing(rideAt(m, leaving), id, sign, clock, 0, () => 0) }));
let jump = 0,
  poses = 0;
for (const { id, name, body } of light)
  for (const leaving of [true, false]) {
    const at = (k) => (leaving ? 2.4 + k * advance : 19.6 - k * advance);
    const steps = Math.floor(17.2 / advance);
    // Buscar con los pies solos las imágenes de más movimiento y aquellas en
    // que entra o sale el gesto, y medir ahí las mallas.
    const pace = [];
    let before = feetAt(id, at(0), leaving, 500);
    for (let k = 1; k <= steps; k++) {
      const now = feetAt(id, at(k), leaving, 500 + k * dt);
      let d = 0,
        edge = false;
      for (const f of [0, 1]) {
        const a = before[f],
          b = now[f];
        d = Math.max(
          d,
          Math.hypot(b.lift - a.lift, b.reach - a.reach) +
            lever * (Math.abs(b.pitch - a.pitch) + Math.abs(b.yaw - a.yaw))
        );
        edge ||= a.weight > 0 !== b.weight > 0;
      }
      pace.push({ k, d, edge });
      before = now;
    }
    const chosen = new Set(pace.filter((p) => p.edge || p.k % 40 === 0).map((p) => p.k));
    for (const p of pace.sort((a, b) => b.d - a.d).slice(0, 5)) chosen.add(p.k);
    const pose = (k) =>
      body.pose(id, barAt(at(k), leaving), rideAt(at(k), leaving), 500 + k * dt).coordinates();
    const seen = [];
    for (const k of [...chosen].sort((a, b) => a - b)) {
      const a = pose(k - 1),
        b = pose(k);
      a.forEach((flat, i) => {
        assert.equal(flat.length, b[i].length, 'cambia la malla de ' + name);
        for (let q = 0; q < flat.length; q += 3)
          jump = Math.max(
            jump,
            Math.hypot(flat[q] - b[i][q], flat[q + 1] - b[i][q + 1], flat[q + 2] - b[i][q + 2])
          );
      });
      seen.push([k, b]);
      poses += 2;
    }
    // Rebobinar: cada instante devuelve exactamente la misma postura.
    for (const [k, b] of seen.reverse().filter((_, i) => i % 3 === 0))
      assert.deepEqual(pose(k), b, 'la postura depende del orden · ' + name);
  }
assert.ok(jump < 0.022, 'salto de ' + (jump * 1000).toFixed(1) + ' mm a 120 Hz');

// ---------- 5. Enlace con el embarque y la salida ----------
// embarque.js dibuja a quien sube y baja con la postura de siempre: junto a
// la estación la silla seguida tiene que dar exactamente la misma.
for (const { id, name, body } of light)
  for (const [m, leaving] of [
    [2.3, false],
    [2.6, false],
    [2.3, true],
    [3.9, true],
  ]) {
    const theta = barAt(m, leaving);
    const a = body.pose(id, theta, rideAt(m, leaving), 300 + m).coordinates();
    assert.deepEqual(
      body.pose(id, theta, null, 300 + m).coordinates(),
      a,
      'salto al enlazar · ' + name + ' m ' + m
    );
  }

// ---------- 6. Gestos con la barra cerrada ----------
// Pocos, lentos y sin repetición. Ninguno toca la barra ni la otra tabla, y
// ninguno hunde la tabla en la almohadilla.
let gestures = 0,
  shake = 0;
const minutes = 11,
  ride = { metres: 23, leaving: true };
for (const { id, name, body } of light.filter((p) => p.body.kit || p.id % 2)) {
  const bar = Object.entries(bars.get(body.kit ? '6·5' : '4·0')).map(([kind, list]) => [
    kind,
    rotate(list, 0),
  ]);
  const base = [-1, 1].map((sign) => footing(ride, id, sign, calm(id), 0, () => 0).lift);
  const starts = [],
    moments = [];
  let active = false,
    before = null;
  for (let k = 0; k <= minutes * 60 * 30; k++) {
    const now = [-1, 1].map((sign) => ({ ...footing(ride, id, sign, k / 30, 0, () => 0) }));
    const moving = now.some((f, i) => f.lift > base[i] + 1e-9);
    if (moving && !active) starts.push(k / 30);
    if (moving && k % 20 === 0) moments.push(k / 30);
    if (before)
      now.forEach((f, i) => {
        const p = before[i];
        shake = Math.max(
          shake,
          (Math.abs(f.lift - p.lift) + lever * (Math.abs(f.pitch - p.pitch) + Math.abs(f.yaw - p.yaw))) / 4
        );
      });
    active = moving;
    before = now;
  }
  gestures += starts.length;
  assert.ok(
    starts.length >= minutes * 0.4 && starts.length <= minutes * 3,
    name + ': ' + starts.length + ' gestos'
  );
  // Sin bucle: las pausas entre gestos no se repiten.
  const pauses = starts.slice(1).map((t, i) => (t - starts[i]).toFixed(1));
  assert.ok(new Set(pauses).size > pauses.length * 0.75, 'gestos a intervalos fijos · ' + name);
  for (const c of moments.filter((_, i) => i % 3 === 0)) {
    const pieces = body.pose(id, 0, ride, c).pieces();
    const why = ' en un gesto · ' + name + ' reloj ' + c.toFixed(2);
    for (const piece of pieces)
      for (const [kind, part] of bar)
        crossings(piece, part, () => assert.fail(piece.name + ' atraviesa ' + kind + why));
    const [left, right] = pieces.filter((p) => p.name === 'tabla');
    crossings(left, group(within(right, left.box)), () => assert.fail('las tablas se atraviesan' + why));
  }
}
// La espátula, a 1,2 m del tobillo, no pasa de 1 m/s.
assert.ok(shake < dt, 'gesto brusco: ' + (shake / dt).toFixed(2) + ' m/s');

console.log(
  'reposapiés · ' +
    bars.size +
    ' plazas · la almohadilla cruza la tabla en ' +
    (longest * 100).toFixed(0) +
    ' cm de cable, a ' +
    (nearest * 100).toFixed(0) +
    ' cm del tobillo · apoyo a ' +
    rest.map((v) => (v * 1000).toFixed(1)).join('-') +
    ' mm · mayor paso a 120 Hz ' +
    (jump * 1000).toFixed(1) +
    ' mm · ' +
    gestures +
    ' gestos en ' +
    minutes +
    ' min · ' +
    ((performance.now() - started) / 1000).toFixed(0) +
    ' s'
);
