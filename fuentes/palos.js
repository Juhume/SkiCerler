import { clamp, smooth } from './dem.js';
import { STEP } from './dinamica.js';
import { GATE, gatePanels, replayPanel } from './golpes.js';
import { upload } from './lonas.js';
import { CLEAR, LooseCloth, NU, NV, ripple, sheetGrid } from './tela.js';

// Lo que se ve de un golpe: el palo que se tumba desde el muelle y vuelve,
// el latigazo del tubo, la lona que envuelve y sacude, su sombra, el ruido y
// la nieve. Todo sale de la lista de golpes que grabó la bajada y del reloj,
// así que la bajada, «Ver bajada» y «Ver puerta» enseñan exactamente lo mismo.

// Primer modo de flexión de un tubo de 2,25 m: unos 5 Hz, muy amortiguado.
const WHIP = 2 * Math.PI * 5.1,
  WHIP_DECAY = 3.8,
  WHIP_GAIN = 0.011,
  BOW = 0.25;
// La lona envuelve el cuerpo durante unas centésimas y sacude casi un segundo.
const WRAP = 0.14,
  FLAP = 0.5,
  FLAP_HZ = 6.5;
// La tela que sobra cuando los palos se juntan cuelga del lado contrario al
// que se mueven. Sigue su recorrido de las últimas centésimas, no su
// velocidad del instante, que cambia de golpe con cada impulso.
const LAG = 0.04;
// Peso de la cara de reposo en la normal de una lona sin ancho, y ancho por
// debajo del cual se aplana lo que se separa de ella.
const TWIST = 0.2,
  FLAT = 0.4;
// Los dos palos antes del primer golpe.
const UPRIGHT = [
  { ux: 0, uy: 1, uz: 0, wx: 0, wy: 0, wz: 0 },
  { ux: 0, uy: 1, uz: 0, wx: 0, wy: 0, wz: 0 },
];
// Pasado este tiempo sin moverse, la bandera vuelve a su geometría original.
const MEMORY = 1.8;
// Lo que tardan en aplanarse los pliegues de la lona suelta. Después su
// forma ya no depende del reloj y se dibuja una sola vez.
const FLATTEN = 0.8;
// Lo que la tela se queda como mínimo sobre la nieve, cosida o suelta.
const ABOVE = 0.018;
// Solo en la CPU: la lona que roza la cámara se pliega contra el palo.
const VEIL = 0.45;

// Gesto del brazo que da contra un palo: sale hacia atrás en unas centésimas
// y vuelve en un tercio de segundo. Solo depende de los golpes y del reloj.
export function armKnock(s, side) {
  const hits = s.hits;
  if (!hits?.length) return 0;
  const clock = s.clock ?? 0;
  let k = 0;
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i],
      age = clock - h.t;
    if (age > 0.7) break;
    if (age < 0 || h.arm !== side) continue;
    k = Math.max(k, clamp(h.approach / 6, 0.2, 1) * smooth(age / 0.03) * Math.exp(-age / 0.14));
  }
  return k;
}

// Tirón de la cámara cuando el golpe llega al tronco o a la cabeza. Breve,
// hacia el lado del empujón y sin memoria, para que la repetición coincida.
export function gateJolt(s, chase) {
  const hits = s.hits;
  if (!hits?.length) return null;
  const clock = s.clock ?? 0;
  let pitch = 0,
    yaw = 0,
    roll = 0;
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i],
      age = clock - h.t;
    if (age > 0.5) break;
    if (age < 0) continue;
    const body = h.part === 3 ? 1.3 : h.part === 2 ? 1 : h.part === 1 ? 0.5 : 0.3;
    const wave = (1 - Math.exp(-age / 0.012)) * Math.exp(-age / 0.09) * Math.cos(2 * Math.PI * 6 * age);
    const force = (chase ? 0.006 : 0.011) * body * Math.min(1, h.impulse / 5) * wave;
    // across y ahead son el empuje sobre la puerta: el esquiador va al revés.
    yaw -= force * h.across;
    roll += 1.4 * force * h.across;
    pitch += 0.5 * force * h.ahead;
  }
  return yaw || roll || pitch ? { pitch, yaw, roll } : null;
}

function copyState(st) {
  return {
    key: st.key,
    first: st.first,
    last: st.last,
    tick: st.tick,
    next: st.next,
    idle: st.idle,
    loose: st.loose,
    slaps: [],
    poles: st.poles.map((p) => ({ ...p })),
  };
}

export class GateHits {
  constructor(gates, shadows, course, gpu = true) {
    this.gates = gates;
    this.shadows = shadows;
    this.course = course;
    this.snow = course.snow;
    this.gpu = gpu;
    this.geo = course.route ? [] : gatePanels(course);
    this.live = new Map();
    this.veiled = new Set();
    this.reset();
  }
  reset() {
    for (const key of [...this.live.keys()]) this.restore(key);
    for (const key of [...this.veiled]) this.unveil(key);
    this.list = null;
    this.seen = 0;
    this.byKey = new Map();
    this.cache = new Map();
    this.behind = new Map();
    // Golpe que soltó cada lona y su tela ya integrada.
    this.tears = new Map();
    this.cloths = new Map();
    this.time = null;
  }
  // Índice por bandera de los golpes que se van añadiendo a la bajada.
  index(hits) {
    if (hits !== this.list) {
      // Otra bajada: las lonas vuelven a su sitio.
      for (const key of [...this.live.keys()]) this.restore(key);
      this.list = hits;
      this.seen = 0;
      this.byKey = new Map();
      this.cache = new Map();
      this.behind = new Map();
      this.tears = new Map();
      this.cloths = new Map();
      this.time = null;
    }
    if (!hits) return;
    for (; this.seen < hits.length; this.seen++) {
      const h = hits[this.seen];
      let list = this.byKey.get(h.key);
      if (!list) this.byKey.set(h.key, (list = []));
      list.push(h);
      if (h.loose && !this.tears.has(h.key)) this.tears.set(h.key, h);
    }
  }
  // Estado a una hora cualquiera, interpolado entre dos pasos de 120 Hz. Cada
  // reloj que se sigue lleva su propia copia integrada.
  state(key, list, clock, cache = this.cache) {
    const at = clock / STEP + 1e-7;
    const tick = Math.floor(at),
      frac = at - 1e-7 - tick;
    const geo = this.geo[key];
    const st = replayPanel(geo, list, tick, cache.get(key));
    if (st) cache.set(key, st);
    else cache.delete(key);
    if (!st) return null;
    const out = {
      idle: st.idle,
      slaps: st.slaps,
      poles: st.poles.map((p) => ({ ...p })),
    };
    if (frac > 1e-4 && !(st.idle && list[st.next]?.tick !== tick + 1)) {
      const next = replayPanel(geo, list, tick + 1, copyState(st));
      for (let k = 0; k < 2; k++) {
        const a = out.poles[k],
          b = next.poles[k];
        a.ux += (b.ux - a.ux) * frac;
        a.uy += (b.uy - a.uy) * frac;
        a.uz += (b.uz - a.uz) * frac;
        const l = Math.sqrt(a.ux * a.ux + a.uy * a.uy + a.uz * a.uz);
        a.ux /= l;
        a.uy /= l;
        a.uz /= l;
        a.wx += (b.wx - a.wx) * frac;
        a.wy += (b.wy - a.wy) * frac;
        a.wz += (b.wz - a.wz) * frac;
      }
      out.idle = st.idle && next.idle;
    }
    return out;
  }
  // Dibuja las banderas golpeadas y devuelve lo que ha sonado desde la
  // imagen anterior: golpes y palos que dan contra la nieve. Solo al avanzar;
  // al saltar o rebobinar, silencio.
  update(pose, camera, dt) {
    const hits = pose.hits;
    this.index(hits);
    // Tras la meta el crono queda quieto; la frenada lleva su propio reloj.
    const clock = pose.scene ?? pose.clock ?? 0;
    const before = this.time;
    const forward = dt > 0 && before !== null && clock > before && clock - before < 0.5;
    this.time = clock;
    const events = (this.events ??= []);
    events.length = 0;
    (this.torn ??= new Set()).clear();
    if (this.shadows.panels !== this.layout) {
      // La luz ha cambiado y las sombras se han rehecho en reposo.
      this.layout = this.shadows.panels;
      for (const saved of this.live.values()) saved.shade = null;
    }
    for (const [key, list] of this.byKey) {
      if (list[0].t > clock + STEP) {
        if (this.live.has(key)) this.restore(key);
        continue;
      }
      const st = this.state(key, list, clock);
      // Una lona suelta se queda en la nieve hasta la próxima bajada.
      const tear = this.tears.get(key);
      const torn = tear && clock / STEP + 1e-7 >= tear.tick ? tear : null;
      if (torn) this.torn.add(key);
      if (!torn && (!st || (st.idle && clock - list.at(-1).t > MEMORY))) {
        if (this.live.has(key)) this.restore(key);
        if (!st) continue;
      } else this.draw(key, list, st, clock, torn);
      if (!forward) continue;
      const geo = this.geo[key];
      if (torn && tear.t > before && tear.t <= clock) {
        const k = tear.a < 0.5 ? 0 : 1;
        events.push({ kind: 'suelta', hit: tear, x: geo.x[k], y: geo.y + tear.h, z: geo.z[k] });
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        if (h.t <= before) break;
        if (h.t > clock || !(h.first || h.approach > 1.2)) continue;
        const k = h.piece === 2 ? (h.a < 0.5 ? 0 : 1) : h.piece;
        events.push({ kind: 'golpe', hit: h, x: geo.x[k], y: geo.y + h.h, z: geo.z[k] });
      }
      for (const s of st.slaps) {
        const t = s.tick * STEP;
        if (t <= before || t > clock) continue;
        const p = st.poles[s.pole],
          top = GATE.tops[s.pole];
        events.push({
          kind: 'nieve',
          speed: s.speed,
          seed: (s.tick * 31 + key * 7919 + s.pole) | 0,
          x: geo.x[s.pole],
          y: geo.y,
          z: geo.z[s.pole],
          dx: p.ux * top,
          dz: p.uz * top,
        });
      }
    }
    if (!this.gpu) this.veil(camera);
    return events;
  }
  // Volver a la geometría original de la bandera y de su sombra.
  restore(key) {
    const saved = this.live.get(key);
    if (!saved) return;
    const g = this.gates;
    for (const [start, data] of saved.rest) {
      g.data.set(data, 7 * start);
      upload(g.stream, 7 * start, 7 * start + data.length);
    }
    if (saved.shade) {
      const b = this.shadows;
      for (const [start, data] of saved.shade) {
        b.data.set(data, 7 * start);
        upload(b.stream, 7 * start, 7 * start + data.length);
      }
    }
    const f = g.panels[key];
    if (f) f.struck = false;
    this.live.delete(key);
    this.veiled.delete(key);
    this.cloths.delete(key);
  }
  // Datos fijos de una bandera: copias en reposo y coordenadas de la lona.
  prepare(key) {
    let saved = this.live.get(key);
    if (!saved) {
      const g = this.gates,
        flag = g.flags[key],
        f = g.panels[key];
      saved = { rest: [], shade: null };
      for (const [start, end] of [flag.inner, flag.outer])
        saved.rest.push([start, g.data.slice(7 * start, 7 * end)]);
      // La copia de la lona la comparte el viento. Si aún no existía, se toma
      // ahora, antes de deformarla por primera vez.
      f.rest ??= g.data.slice(7 * f.edges[0], 7 * f.edges.at(-1));
      saved.rest.push([f.edges[0], f.rest]);
      if (!f.across) this.measure(f, this.geo[key]);
      this.live.set(key, saved);
    }
    if (!saved.shade) {
      const b = this.shadows,
        flag = b.flags?.[key];
      saved.shade = flag
        ? [flag.inner, flag.outer, flag.cloth].map(([start, end]) => [
            start,
            b.data.slice(7 * start, 7 * end),
          ])
        : [];
    }
    return saved;
  }
  // Coordenadas de cada vértice de la lona respecto a los dos palos.
  measure(f, geo) {
    const start = f.edges[0],
      n = f.edges.at(-1) - start;
    f.across = new Float32Array(n);
    f.height = new Float32Array(n);
    f.depth = new Float32Array(n);
    f.column = new Uint8Array(n);
    f.weight = new Float32Array(n);
    const m = f.edges.length - 1;
    let mark = 0;
    for (let j = 0; j < m; j++)
      for (let i = f.edges[j]; i < f.edges[j + 1]; i++) {
        const local = i - f.edges[j],
          q = 7 * (i - start);
        const dx = f.rest[q] - geo.x[0],
          dz = f.rest[q + 2] - geo.z[0];
        f.across[i - start] = clamp((dx * geo.lx + dz * geo.lz) / GATE.width, 0, 1);
        f.height[i - start] = f.rest[q + 1] - geo.y;
        f.depth[i - start] = dx * geo.nx + dz * geo.nz;
        f.column[i - start] = j;
        // El mismo peso con el que el viento reparte su onda entre columnas.
        f.weight[i - start] = local >= 12 ? f.ink[mark++] : +((local & 3) === 1 || (local & 3) === 2);
      }
  }
  draw(key, list, st, clock, torn = null) {
    const saved = this.prepare(key);
    const g = this.gates,
      geo = this.geo[key],
      f = g.panels[key];
    f.struck = true;
    const bend = this.bendAt(list, st, clock, (this.bend ??= [{}, {}]));
    // Con los palos quietos y sin latigazo no hace falta volver a escribirlos:
    // a partir de ahí su forma es la misma en cualquier fotograma.
    const settled = st.idle && clock - list.at(-1).t > MEMORY;
    if (!(torn && settled && saved.upright)) {
      for (let k = 0; k < 2; k++) {
        const [start, rest] = saved.rest[k];
        this.pole(rest, start, geo.x[k], geo.y, geo.z[k], st.poles[k], bend[k], GATE.tops[k]);
        upload(g.stream, 7 * start, 7 * start + rest.length);
      }
      saved.upright = settled;
    }
    let grid = null,
      lying = false;
    if (torn) {
      let cloth = this.cloths.get(key);
      if (!cloth) this.cloths.set(key, (cloth = this.loosen(geo, list, torn)));
      grid = this.grid ??= new Float64Array(3 * NU * NV);
      lying = cloth.sample(clock, grid);
      // Tendida, aplanada y sin viento que la mueva, basta con dibujarla una
      // vez. Antes, cada fotograma, o la forma dependería de cuál fue el último.
      const still = lying && settled && clock - torn.t >= FLATTEN && !this.ripple;
      if (still && saved.lying) return;
      saved.lying = still;
      this.lay(f, geo, grid, clock - torn.t, lying && this.ripple ? clock : null);
    } else {
      saved.lying = false;
      this.cloth(f, geo, st, list, clock, bend);
    }
    upload(g.stream, 7 * f.edges[0], 7 * f.edges.at(-1));
    if (saved.shade.length) this.shade(saved.shade, geo, st, bend, grid);
  }
  // Latigazo del tubo: tras el impulso la punta se queda atrás y luego
  // adelanta a la base. Se suma por golpes, como cualquier vibración.
  bendAt(list, st, clock, bend) {
    for (const b of bend) b.x = b.y = b.z = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      const age = clock - h.t;
      if (age > 1.4) break;
      if (age < 0) continue;
      const k = h.kicks;
      for (let m = 0; m < k.length; m += 4) {
        const p = st.poles[k[m]];
        // Dirección en la que salió la punta con este impulso: ω × u.
        const vx = k[m + 2] * p.uz - k[m + 3] * p.uy,
          vy = k[m + 3] * p.ux - k[m + 1] * p.uz,
          vz = k[m + 1] * p.uy - k[m + 2] * p.ux;
        const amount = -WHIP_GAIN * Math.exp(-WHIP_DECAY * age) * Math.sin(WHIP * age);
        const b = bend[k[m]];
        b.x += vx * amount;
        b.y += vy * amount;
        b.z += vz * amount;
      }
    }
    for (const b of bend) {
      // Ni el golpe más fuerte curva la punta más de un palmo.
      const l = Math.hypot(b.x, b.y, b.z);
      if (l > BOW) ((b.x *= BOW / l), (b.y *= BOW / l), (b.z *= BOW / l));
    }
    return bend;
  }
  // La tela que acaba de soltarse parte de la misma forma que tenía cosida
  // en el paso del golpe y con la velocidad que llevaba en el anterior.
  loosen(geo, list, hit) {
    const f = this.gates.panels[geo.key];
    const at = (tick) => {
      const st = replayPanel(geo, list, tick) ?? { poles: UPRIGHT };
      const clock = tick * STEP;
      const bend = this.bendAt(list, st, clock, [{}, {}]);
      const frame = this.frame(geo, st, list, clock);
      return sheetGrid(
        (u, h, out, i) => this.point(geo, st, bend, frame, u, h, 0, out, i),
        new Float64Array(3 * NU * NV)
      );
    };
    if (!f.across) this.measure(f, geo);
    return new LooseCloth(geo, list, hit, this.snow, at(hit.tick), at(hit.tick - 1));
  }
  // Girar el palo alrededor del muelle, a ras de nieve. Lo enterrado no se mueve.
  pole(rest, start, bx, by, bz, p, bend, top) {
    const out = this.gates.data;
    const { ux, uy, uz } = p;
    const t = Math.sqrt(ux * ux + uz * uz);
    // Rodrigues: el eje horizontal k lleva la vertical hasta u.
    const kx = t > 1e-9 ? uz / t : 0,
      kz = t > 1e-9 ? -ux / t : 0;
    const c = uy,
      s = t;
    for (let q = 0; q < rest.length; q += 7) {
      const at = 7 * start + q;
      const rx = rest[q] - bx,
        ry = rest[q + 1] - by,
        rz = rest[q + 2] - bz;
      if (ry <= 1e-4) {
        out[at] = rest[q];
        out[at + 1] = rest[q + 1];
        out[at + 2] = rest[q + 2];
        continue;
      }
      // El radio horizontal también gira: k × r solo tiene componente vertical.
      const dot = kx * rx + kz * rz;
      const gx = rx * c + kx * dot * (1 - c),
        gy = (kz * rx - kx * rz) * s,
        gz = rz * c + kz * dot * (1 - c);
      const f = (ry / top) ** 2;
      out[at] = bx + ux * ry + gx + bend.x * f;
      out[at + 1] = by + uy * ry + gy + bend.y * f;
      out[at + 2] = bz + uz * ry + gz + bend.z * f;
    }
  }
  // La lona va de un palo a otro. Se pliega si se acercan, envuelve donde
  // entra el cuerpo y sacude con una onda que corre hacia el borde libre.
  cloth(f, geo, st, list, clock, bend) {
    const out = this.gates.data,
      rest = f.rest,
      snow = this.snow;
    const start = f.edges[0];
    const frame = this.frame(geo, st, list, clock);
    const delta = f.fade ? f.delta : null;
    for (let i = 0, n = f.across.length; i < n; i++) {
      const q = 7 * i,
        at = 7 * (start + i);
      let lift = f.depth[i];
      if (delta) {
        const j = f.column[i];
        lift += delta[j] + f.weight[i] * (delta[j + 1] - delta[j]);
      }
      this.point(geo, st, bend, frame, f.across[i], f.height[i], lift, out, at);
      // Con los palos tumbados, la tela se apoya en la nieve.
      out[at + 1] = Math.max(out[at + 1], snow.height(out[at], out[at + 2]) + ABOVE);
      out[at + 3] = rest[q + 3];
      out[at + 4] = rest[q + 4];
      out[at + 5] = rest[q + 5];
    }
  }
  // Lo que es común a toda la lona en este instante: dónde estaban los palos
  // hace unas centésimas y los golpes que aún se notan.
  frame(geo, st, list, clock) {
    const back = this.state(geo.key, list, clock - LAG, this.behind)?.poles ?? UPRIGHT;
    const marks = (this.marks ??= []);
    marks.length = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      const age = clock - h.t;
      if (age > MEMORY) break;
      if (age < 0) continue;
      const centre = h.piece === 2 ? h.a : h.piece === 0 ? 0.15 : 0.85;
      const height = clamp(h.h, GATE.low + 0.1, GATE.high - 0.1);
      const strength = h.piece === 2 ? 1 : 0.35;
      const wrap =
        strength * Math.min(0.3, 0.035 * h.approach) * smooth(age / 0.02) * Math.exp(-age / WRAP);
      const flap = Math.min(0.11, 0.012 * h.approach) * smooth(age / 0.05) * Math.exp(-age / FLAP);
      if (wrap + flap > 0.002) marks.push({ centre, height, wrap, flap, age, nx: h.nx, nz: h.nz });
    }
    const frame = (this.frameState ??= {});
    frame.back = back;
    frame.marks = marks;
    return frame;
  }
  // Un punto de la lona cosida: a lo ancho u, a la altura h y separado lift
  // de la tela según su normal.
  point(geo, st, bend, frame, u, h, lift, out, at) {
    const [a, b] = st.poles,
      [c, d] = frame.back;
    const W = GATE.width;
    const fi = (h / GATE.tops[0]) ** 2,
      fo = (h / GATE.tops[1]) ** 2;
    const px = geo.x[0] + a.ux * h + bend[0].x * fi,
      py = geo.y + a.uy * h + bend[0].y * fi,
      pz = geo.z[0] + a.uz * h + bend[0].z * fi;
    const qx = geo.x[1] + b.ux * h + bend[1].x * fo,
      qy = geo.y + b.uy * h + bend[1].y * fo,
      qz = geo.z[1] + b.uz * h + bend[1].z * fo;
    const dx = qx - px,
      dy = qy - py,
      dz = qz - pz;
    const span = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // Normal de la tela en este punto: la dirección de palo a palo por la de
    // los palos. Con ellos torcidos, cada parte de la lona mira a un sitio.
    // El sentido es el de reposo y se conserva aunque gire más de un cuarto
    // de vuelta, o saltaría de cara entre dos fotogramas.
    const vx = a.ux + (b.ux - a.ux) * u,
      vy = a.uy + (b.uy - a.uy) * u,
      vz = a.uz + (b.uz - a.uz) * u;
    const ax = geo.side * (dy * vz - dz * vy),
      ay = geo.side * (dz * vx - dx * vz),
      az = geo.side * (dx * vy - dy * vx);
    const area = Math.sqrt(ax * ax + ay * ay + az * az);
    // Con los palos cruzados o tumbados de canto la lona se queda sin ancho y
    // su cara no está definida: se inclina hacia la de reposo y todo lo que
    // se separa de ella se aplana. Con el cuadrado, lo que se separa se
    // encoge antes de lo que gira la normal y nada salta de lado.
    let nx = ax + TWIST * geo.nx,
      ny = ay,
      nz = az + TWIST * geo.nz;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const facing = Math.min(1, area / FLAT) ** 2;
    // Lo que sobra de tela cuando los palos se acercan se queda detrás de lo
    // que ha avanzado este punto en las últimas centésimas. Sin recortes: de
    // canto al aire no se va a ningún lado, y al cambiar de sentido pasa por
    // el medio en vez de saltar al otro.
    if (span < W) {
      const moved =
        2 *
        (((1 - u) * (a.ux - c.ux) + u * (b.ux - d.ux)) * nx +
          ((1 - u) * (a.uy - c.uy) + u * (b.uy - d.uy)) * ny +
          ((1 - u) * (a.uz - c.uz) + u * (b.uz - d.uz)) * nz);
      lift -=
        0.5 * Math.sqrt(W * W - span * span) * Math.sin(Math.PI * u) * Math.tanh((0.12 * moved) / LAG);
    }
    const edge = Math.sin(Math.PI * u);
    for (const m of frame.marks) {
      const du = (u - m.centre) / 0.38,
        dh = (h - m.height) / 0.42;
      // Los bordes cosidos a los palos no se separan de ellos.
      const near =
        Math.exp(-du * du - dh * dh) * (1 - Math.exp(-u / 0.07)) * (1 - Math.exp(-(1 - u) / 0.07));
      lift -= m.wrap * (m.nx * nx + m.nz * nz) * near;
      lift +=
        m.flap *
        edge *
        Math.sin(2 * Math.PI * (FLAP_HZ * m.age - Math.abs(u - m.centre) / 0.7)) *
        (0.55 + 0.45 * near);
    }
    lift *= facing;
    out[at] = px + dx * u + nx * lift;
    out[at + 1] = py + dy * u + ny * lift;
    out[at + 2] = pz + dz * u + nz * lift;
  }
  // La lona suelta: cada vértice se coloca sobre la rejilla de la tela por su
  // posición a lo ancho y a lo alto. Los pliegues de fábrica se aplanan al
  // caer, la tinta sigue sobre su cara y nada baja de la nieve. Con time, el
  // viento levanta y ondea los bordes de la lona tendida.
  lay(f, geo, grid, age, time) {
    const out = this.gates.data,
      rest = f.rest,
      snow = this.snow;
    const start = f.edges[0];
    const normal = (this.gridNormal ??= new Float64Array(3 * NU * NV));
    // Normal de la rejilla, con el mismo sentido que la de la lona cosida.
    for (let j = 0; j < NV; j++)
      for (let k = 0; k < NU; k++) {
        const r = 3 * (j * NU + Math.min(NU - 1, k + 1)),
          l = 3 * (j * NU + Math.max(0, k - 1)),
          t = 3 * (Math.min(NV - 1, j + 1) * NU + k),
          d = 3 * (Math.max(0, j - 1) * NU + k);
        const ax = grid[r] - grid[l],
          ay = grid[r + 1] - grid[l + 1],
          az = grid[r + 2] - grid[l + 2];
        const bx = grid[t] - grid[d],
          by = grid[t + 1] - grid[d + 1],
          bz = grid[t + 2] - grid[d + 2];
        const nx = ay * bz - az * by,
          ny = az * bx - ax * bz,
          nz = ax * by - ay * bx;
        const s = geo.side / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        const i = 3 * (j * NU + k);
        normal[i] = nx * s;
        normal[i + 1] = ny * s;
        normal[i + 2] = nz * s;
      }
    const relax = 0.3 + 0.7 * (1 - Math.min(1, age / FLATTEN)) ** 2;
    const span = GATE.high - GATE.low;
    for (let i = 0, n = f.across.length; i < n; i++) {
      const q = 7 * i,
        at = 7 * (start + i);
      const u = f.across[i],
        v = clamp((f.height[i] - GATE.low) / span, 0, 1);
      const gu = u * (NU - 1),
        gv = v * (NV - 1);
      const k = Math.min(NU - 2, Math.floor(gu)),
        j = Math.min(NV - 2, Math.floor(gv));
      const su = gu - k,
        sv = gv - j;
      const c00 = 3 * (j * NU + k),
        c10 = c00 + 3,
        c01 = c00 + 3 * NU,
        c11 = c01 + 3;
      const w00 = (1 - su) * (1 - sv),
        w10 = su * (1 - sv),
        w01 = (1 - su) * sv,
        w11 = su * sv;
      const mixed = (a, o) => a[c00 + o] * w00 + a[c10 + o] * w10 + a[c01 + o] * w01 + a[c11 + o] * w11;
      let nx = mixed(normal, 0),
        ny = mixed(normal, 1),
        nz = mixed(normal, 2);
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      // Pliegue de fábrica de esta columna, el de sus vértices de tela a cada
      // lado; lo que sobra es la tinta.
      const c = f.edges[f.column[i]] - start,
        fold = f.depth[c] + f.weight[i] * (f.depth[c + 1] - f.depth[c]);
      let lift = f.depth[i] - fold + fold * relax;
      const x = mixed(grid, 0),
        z = mixed(grid, 2);
      let y = mixed(grid, 1);
      if (time !== null) y += ripple(x, z, u, v, time);
      const px = x + nx * lift,
        pz = z + nz * lift;
      out[at] = px;
      out[at + 1] = Math.max(y + ny * lift, snow.height(px, pz) + ABOVE);
      out[at + 2] = pz;
      out[at + 3] = rest[q + 3];
      out[at + 4] = rest[q + 4];
      out[at + 5] = rest[q + 5];
    }
  }
  // La sombra acompaña al palo. Cada fila de la franja corresponde a una
  // altura del palo: se desplaza lo que se mueve la proyección de ese punto
  // sobre el plano de la ladera, y vuelve a apoyarse en la nieve.
  shade(saved, geo, st, bend, grid = null) {
    const b = this.shadows,
      out = b.data,
      sun = b.sun,
      snow = this.snow;
    const bx = geo.x[0],
      bz = geo.z[0];
    const y0 = snow.height(bx, bz);
    const gx = snow.height(bx + 0.5, bz) - snow.height(bx - 0.5, bz),
      gz = snow.height(bx, bz + 0.5) - snow.height(bx, bz - 0.5);
    const down = Math.max(0.05, sun.y - gx * sun.x - gz * sun.z);
    const shift = (k, h, o) => {
      const p = st.poles[k],
        e = bend[k],
        f = (h / GATE.tops[k]) ** 2;
      const x = geo.x[k] + p.ux * h + e.x * f,
        y = geo.y + p.uy * h + e.y * f,
        z = geo.z[k] + p.uz * h + e.z * f;
      // Proyección del punto deformado menos la del punto en reposo.
      const t = (y - y0 - gx * (x - bx) - gz * (z - bz)) / down;
      const r = (geo.y + h - y0 - gx * (geo.x[k] - bx) - gz * (geo.z[k] - bz)) / down;
      o.x = x - sun.x * t - (geo.x[k] - sun.x * r);
      o.z = z - sun.z * t - (geo.z[k] - sun.z * r);
      return o;
    };
    const move = (at, rest, q, d) => {
      const x = rest[q] + d.x,
        z = rest[q + 2] + d.z;
      out[at] = x;
      out[at + 1] = snow.height(x, z) + 0.022;
      out[at + 2] = z;
    };
    const d = (this.offset ??= [{}, {}]);
    // La sombra de la lona suelta: cada fila une la proyección de sus dos
    // bordes por la luz del sol. Tendida queda debajo de la tela.
    const cast = (u, f, o) => {
      const gv = f * (NV - 1),
        j = Math.min(NV - 2, Math.floor(gv)),
        s = gv - j;
      const a = 3 * (j * NU + u * (NU - 1)),
        c = a + 3 * NU;
      const x = grid[a] + (grid[c] - grid[a]) * s,
        y = grid[a + 1] + (grid[c + 1] - grid[a + 1]) * s,
        z = grid[a + 2] + (grid[c + 2] - grid[a + 2]) * s;
      const t = Math.max(0, y - snow.height(x, z)) / Math.max(0.15, sun.y);
      o.x = x - sun.x * t;
      o.z = z - sun.z * t;
      return o;
    };
    const lie = (at, p) => {
      out[at] = p.x;
      out[at + 1] = snow.height(p.x, p.z) + 0.012;
      out[at + 2] = p.z;
    };
    for (let piece = 0; piece < 3; piece++) {
      const [start, rest] = saved[piece];
      const rows = rest.length / 14;
      if (rows < 2) continue;
      for (let i = 0; i < rows; i++) {
        const f = i / (rows - 1);
        if (piece === 2 && grid) {
          lie(7 * (start + 2 * i), cast(0, f, d[0]));
          lie(7 * (start + 2 * i + 1), cast(1, f, d[1]));
        } else if (piece < 2) {
          shift(piece, (piece ? 2 : 2.25) * f, d[0]);
          move(7 * (start + 2 * i), rest, 14 * i, d[0]);
          move(7 * (start + 2 * i + 1), rest, 14 * i + 7, d[0]);
        } else {
          const h = GATE.low + (GATE.high - GATE.low) * f;
          move(7 * (start + 2 * i), rest, 14 * i, shift(0, h, d[0]));
          move(7 * (start + 2 * i + 1), rest, 14 * i + 7, shift(1, h, d[1]));
        }
      }
      upload(b.stream, 7 * start, 7 * start + rest.length);
    }
  }
  // Sin sombreado en la GPU no hay tramado: la lona que roza la cámara se
  // pliega contra el palo interior hasta que la cámara se aleja.
  veil(camera) {
    const eye = camera.position,
      g = this.gates;
    for (const geo of this.geo) {
      const cx = 0.5 * (geo.x[0] + geo.x[1]) - eye.x,
        cz = 0.5 * (geo.z[0] + geo.z[1]) - eye.z;
      const key = geo.key;
      // La lona suelta ya no está entre los palos.
      if (this.torn.has(key)) {
        this.veiled.delete(key);
        continue;
      }
      let close = false;
      if (cx * cx + cz * cz < 1.6 * 1.6) {
        const dx = eye.x - geo.x[0],
          dy = eye.y - geo.y,
          dz = eye.z - geo.z[0];
        const u = clamp((dx * geo.lx + dz * geo.lz) / GATE.width, 0, 1);
        const ex = dx - u * GATE.width * geo.lx,
          ez = dz - u * GATE.width * geo.lz;
        close = Math.hypot(ex, dy - clamp(dy, GATE.low, GATE.high), ez) < VEIL;
      }
      if (!close) {
        if (this.veiled.has(key)) this.unveil(key);
        continue;
      }
      const f = g.panels[key],
        start = f.edges[0],
        end = f.edges.at(-1);
      f.rest ??= g.data.slice(7 * start, 7 * end);
      this.veiled.add(key);
      // Todos los vértices de la tela en un mismo punto: no queda superficie.
      for (let i = start; i < end; i++) {
        g.data[7 * i] = geo.x[0];
        g.data[7 * i + 1] = geo.y + GATE.low;
        g.data[7 * i + 2] = geo.z[0];
      }
      upload(g.stream, 7 * start, 7 * end);
    }
  }
  unveil(key) {
    this.veiled.delete(key);
    // Una bandera golpeada se vuelve a dibujar entera en la próxima imagen.
    if (this.live.has(key)) return;
    const g = this.gates,
      f = g.panels[key];
    if (!f?.rest) return;
    g.data.set(f.rest, 7 * f.edges[0]);
    upload(g.stream, 7 * f.edges[0], 7 * f.edges.at(-1));
  }
}
