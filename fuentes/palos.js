import { clamp, smooth } from './dem.js';
import { STEP } from './dinamica.js';
import { GATE, gatePanels, replayPanel } from './golpes.js';
import { upload } from './lonas.js';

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
// Pasado este tiempo sin moverse, la bandera vuelve a su geometría original.
const MEMORY = 1.8;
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
    this.time = null;
  }
  // Índice por bandera de los golpes que se van añadiendo a la bajada.
  index(hits) {
    if (hits !== this.list) {
      for (const key of [...this.live.keys()]) this.restore(key);
      this.list = hits;
      this.seen = 0;
      this.byKey = new Map();
      this.cache = new Map();
      this.time = null;
    }
    if (!hits) return;
    for (; this.seen < hits.length; this.seen++) {
      const h = hits[this.seen];
      let list = this.byKey.get(h.key);
      if (!list) this.byKey.set(h.key, (list = []));
      list.push(h);
    }
  }
  // Estado a una hora cualquiera, interpolado entre dos pasos de 120 Hz.
  state(key, list, clock) {
    const at = clock / STEP + 1e-7;
    const tick = Math.floor(at),
      frac = at - 1e-7 - tick;
    const geo = this.geo[key];
    const st = replayPanel(geo, list, tick, this.cache.get(key));
    if (st) this.cache.set(key, st);
    else this.cache.delete(key);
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
    const clock = pose.clock ?? 0;
    const before = this.time;
    const forward = dt > 0 && before !== null && clock > before && clock - before < 0.5;
    this.time = clock;
    const events = (this.events ??= []);
    events.length = 0;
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
      if (!st || (st.idle && clock - list.at(-1).t > MEMORY)) {
        if (this.live.has(key)) this.restore(key);
        if (!st) continue;
      } else this.draw(key, list, st, clock);
      if (!forward) continue;
      const geo = this.geo[key];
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
  draw(key, list, st, clock) {
    const saved = this.prepare(key);
    const g = this.gates,
      geo = this.geo[key],
      f = g.panels[key];
    f.struck = true;
    // Latigazo del tubo: tras el impulso la punta se queda atrás y luego
    // adelanta a la base. Se suma por golpes, como cualquier vibración.
    const bend = (this.bend ??= [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ]);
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
    for (let k = 0; k < 2; k++) {
      // Ni el golpe más fuerte curva la punta más de un palmo.
      const b = bend[k],
        l = Math.hypot(b.x, b.y, b.z);
      if (l > BOW) ((b.x *= BOW / l), (b.y *= BOW / l), (b.z *= BOW / l));
      const [start, rest] = saved.rest[k];
      this.pole(rest, start, geo.x[k], geo.y, geo.z[k], st.poles[k], b, GATE.tops[k]);
      upload(g.stream, 7 * start, 7 * start + rest.length);
    }
    this.cloth(f, geo, st, list, clock, bend);
    upload(g.stream, 7 * f.edges[0], 7 * f.edges.at(-1));
    if (saved.shade.length) this.shade(saved.shade, geo, st, bend);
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
      rest = f.rest;
    const start = f.edges[0];
    const [a, b] = st.poles;
    const W = GATE.width;
    // Normal de la lona deformada, de la de reposo hacia la subida.
    const mid = 0.5 * (GATE.low + GATE.high);
    let lx = geo.x[1] + b.ux * mid - geo.x[0] - a.ux * mid,
      ly = (b.uy - a.uy) * mid,
      lz = geo.z[1] + b.uz * mid - geo.z[0] - a.uz * mid;
    const ll = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
    lx /= ll;
    ly /= ll;
    lz /= ll;
    const vx = 0.5 * (a.ux + b.ux),
      vy = 0.5 * (a.uy + b.uy),
      vz = 0.5 * (a.uz + b.uz);
    let nx = ly * vz - lz * vy,
      ny = lz * vx - lx * vz,
      nz = lx * vy - ly * vx;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (nx * geo.nx + nz * geo.nz < 0) ((nx = -nx), (ny = -ny), (nz = -nz));
    // Velocidad de la lona según su normal: el aire la deja atrás.
    const tip = (p) =>
      (p.wy * p.uz - p.wz * p.uy) * nx +
      (p.wz * p.ux - p.wx * p.uz) * ny +
      (p.wx * p.uy - p.wy * p.ux) * nz;
    const trail = -clamp(0.8 * (tip(a) + tip(b)), -1, 1);
    // Golpes que aún se notan en la tela.
    const marks = (this.marks ??= []);
    marks.length = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      const age = clock - h.t;
      if (age > MEMORY) break;
      if (age < 0) continue;
      const centre = h.piece === 2 ? h.a : h.piece === 0 ? 0.15 : 0.85;
      const height = clamp(h.h, GATE.low + 0.1, GATE.high - 0.1);
      const push = h.nx * nx + h.nz * nz;
      const strength = h.piece === 2 ? 1 : 0.35;
      const wrap =
        strength * Math.min(0.3, 0.035 * h.approach) * smooth(age / 0.02) * Math.exp(-age / WRAP) * push;
      const flap = Math.min(0.11, 0.012 * h.approach) * smooth(age / 0.05) * Math.exp(-age / FLAP);
      if (Math.abs(wrap) + flap > 0.002) marks.push({ centre, height, wrap, flap, age });
    }
    const delta = f.fade ? f.delta : null;
    for (let i = 0, n = f.across.length; i < n; i++) {
      const q = 7 * i,
        at = 7 * (start + i);
      const u = f.across[i],
        h = f.height[i];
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
      // Lo que sobra de tela cuando los palos se acercan se va hacia atrás.
      const slack = span < W ? 0.5 * Math.sqrt(W * W - span * span) * Math.sin(Math.PI * u) * trail : 0;
      let lift = f.depth[i] + slack;
      if (delta) {
        const j = f.column[i];
        lift += delta[j] + f.weight[i] * (delta[j + 1] - delta[j]);
      }
      const edge = Math.sin(Math.PI * u);
      for (const m of marks) {
        const du = (u - m.centre) / 0.38,
          dh = (h - m.height) / 0.42;
        // Los bordes cosidos a los palos no se separan de ellos.
        const near =
          Math.exp(-du * du - dh * dh) * (1 - Math.exp(-u / 0.07)) * (1 - Math.exp(-(1 - u) / 0.07));
        lift -= m.wrap * near;
        lift +=
          m.flap *
          edge *
          Math.sin(2 * Math.PI * (FLAP_HZ * m.age - Math.abs(u - m.centre) / 0.7)) *
          (0.55 + 0.45 * near);
      }
      out[at] = px + dx * u + nx * lift;
      out[at + 1] = py + dy * u + ny * lift;
      out[at + 2] = pz + dz * u + nz * lift;
      out[at + 3] = rest[q + 3];
      out[at + 4] = rest[q + 4];
      out[at + 5] = rest[q + 5];
    }
  }
  // La sombra acompaña al palo. Cada fila de la franja corresponde a una
  // altura del palo: se desplaza lo que se mueve la proyección de ese punto
  // sobre el plano de la ladera, y vuelve a apoyarse en la nieve.
  shade(saved, geo, st, bend) {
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
    for (let piece = 0; piece < 3; piece++) {
      const [start, rest] = saved[piece];
      const rows = rest.length / 14;
      if (rows < 2) continue;
      for (let i = 0; i < rows; i++) {
        const f = i / (rows - 1);
        if (piece < 2) {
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
