import { clamp, smooth } from './dem.js';
import { STEP } from './dinamica.js';
import { GATE, replayPanel, tearLoad } from './golpes.js';

// La lona que se suelta. Es solo dibujo: la bajada ya decidió en golpes.js
// cuándo cede el velcro, y aquí la tela sale despedida, cae, resbala por la
// nieve y se queda tendida. Se integra a 120 Hz desde el golpe que la soltó,
// con los mismos datos en la bajada y en la repetición, así que a cualquier
// cadencia y al saltar en el tiempo se ve la misma caída.

// Rejilla de partículas: columnas de un palo al otro y filas de abajo arriba.
export const NU = 9,
  NV = 7;
// Malla de poliéster con dobladillos y velcro: unos 250 g en 0,88 m².
const MASS = 0.25;
// Arrastre del aire, en 1/m. La malla deja pasar el aire: de cara frena como
// una placa con la mitad de superficie, de canto casi nada. Cae plana a unos
// 2,5 m/s y ladeada resbala por el aire, que es lo que la hace aletear.
const RHO = 1.0,
  FACE = 0.7,
  EDGE = 0.4;
// La malla apenas se estira, se cizalla con facilidad y no tiene cuerpo.
const SHEAR = 0.3,
  FOLD = 0.06,
  PASSES = 8;
// Poliéster sobre nieve pisada: se agarra sobre la pana y resbala poco.
const STICK = 0.9,
  SLIDE = 0.7;
// Separación sobre la nieve: la sombra va 2,2 cm por encima de la nieve.
export const CLEAR = 0.03;
// El cuerpo arrastra la zona golpeada unas centésimas antes de dejarla atrás.
const CARRY = 0.06,
  REACH = 0.3;
// Viento a ras de nieve, hacia donde viajan las nubes.
const WIND = 1.4,
  wx = 4.7 / Math.hypot(4.7, 1.7),
  wz = -1.7 / Math.hypot(4.7, 1.7);
// Quieta medio segundo, se da por tendida. Nunca se integra más de 8 s.
const REST = 0.0004,
  QUIET = 60,
  LONGEST = 8 / STEP;

export function gust(x, z, time) {
  const travel = x * wx + z * wz - time * 3.2;
  return 0.55 + 0.28 * Math.sin(0.37 * travel) + 0.17 * Math.sin(0.84 * travel + 0.16 * (z * wx - x * wz));
}

// Pseudoaleatorio fijo por partícula y por golpe: la tela no cae simétrica.
function hash(n) {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

const heights = (j) => GATE.low + ((GATE.high - GATE.low) * j) / (NV - 1);

// Restricciones de distancia de la rejilla: pares, longitud y rigidez.
function links() {
  const out = [];
  const W = GATE.width / (NU - 1),
    H = (GATE.high - GATE.low) / (NV - 1);
  const id = (k, j) => j * NU + k;
  const add = (a, b, l, k) => out.push(a, b, l, k);
  for (let j = 0; j < NV; j++)
    for (let k = 0; k < NU; k++) {
      if (k + 1 < NU) add(id(k, j), id(k + 1, j), W, 1);
      if (j + 1 < NV) add(id(k, j), id(k, j + 1), H, 1);
      if (k + 1 < NU && j + 1 < NV) {
        const d = Math.hypot(W, H);
        add(id(k, j), id(k + 1, j + 1), d, SHEAR);
        add(id(k + 1, j), id(k, j + 1), d, SHEAR);
      }
      if (k + 2 < NU) add(id(k, j), id(k + 2, j), 2 * W, FOLD);
      if (j + 2 < NV) add(id(k, j), id(k, j + 2), 2 * H, FOLD);
    }
  return Float64Array.from(out);
}
const LINKS = links();

export class LooseCloth {
  // geo: la bandera; list: sus golpes; hit: el que la soltó; snow: la nieve.
  // start y before: la tela cosida en el paso del golpe y en el anterior.
  constructor(geo, list, hit, snow, start, before) {
    this.geo = geo;
    this.list = list;
    this.hit = hit;
    this.snow = snow;
    this.first = hit.tick;
    const n = NU * NV;
    this.start = Float64Array.from(start);
    this.before = Float64Array.from(before);
    this.pos = new Float64Array(3 * n);
    this.old = new Float64Array(3 * n);
    this.last = new Float64Array(3 * n);
    this.normal = new Float64Array(3 * n);
    this.weight = new Float64Array(n);
    this.pin = new Float64Array(3 * 4);
    this.fixed = new Int8Array(n);
    this.touch = new Uint8Array(n);
    // Paso en que la tela quedó tendida. Como todo es determinista, al volver
    // atrás y repetir la integración se llega al mismo.
    this.asleep = Infinity;
    // Se suelta primero la esquina más cercana al golpe, luego la otra del
    // mismo palo y, cuando el cuerpo ya ha tirado de la tela, las del otro.
    const near = hit.a < 0.5 ? 0 : 1;
    const low = hit.h < 0.5 * (GATE.low + GATE.high);
    const load = tearLoad(hit.part, hit.approach, hit.a, hit.lean);
    const pull = clamp(0.075 - 0.00025 * load, 0.025, 0.07);
    const corner = (k, j) => j * NU + k * (NU - 1);
    this.corners = [
      { k: near, top: !low, at: 0 },
      { k: near, top: low, at: 0.012 },
      { k: 1 - near, top: !low, at: pull },
      { k: 1 - near, top: low, at: pull + 0.015 },
    ].map((c) => ({ ...c, index: corner(c.k, c.top ? NV - 1 : 0), tick: Math.round(c.at / STEP) }));
    // Cuánto arrastra el cuerpo cada partícula: la zona golpeada, entera.
    for (let j = 0; j < NV; j++)
      for (let k = 0; k < NU; k++) {
        const du = (k / (NU - 1) - hit.a) * GATE.width,
          dh = heights(j) - hit.h;
        this.weight[j * NU + k] = Math.exp(-(du * du + dh * dh) / (REACH * REACH));
      }
    this.reset();
  }
  reset() {
    const { pos, old, start, before } = this;
    const n = NU * NV;
    pos.set(start);
    this.touch.fill(0);
    const h = this.hit;
    for (let i = 0; i < n; i++) {
      // La tela cosida ya se movía con los palos; la zona del golpe sale
      // además con el cuerpo, algo desordenada.
      const g = 0.55 * this.weight[i];
      const jitter = 0.08 * (hash(h.tick * 0.37 + this.geo.key * 7.1 + i) - 0.5);
      for (let a = 0; a < 3; a++) {
        const own = (start[3 * i + a] - before[3 * i + a]) / STEP;
        const body = a === 0 ? h.vx : a === 1 ? h.vy : h.vz;
        const v = own + (body * (1 + jitter) - own) * g;
        old[3 * i + a] = pos[3 * i + a] - v * STEP;
      }
    }
    this.last.set(pos);
    this.tick = this.first;
    this.calm = 0;
    this.panel = null;
  }
  // Puntos de cosido de las esquinas que aún no han cedido.
  pins() {
    const age = this.tick - this.first;
    let any = false;
    for (let c = 0; c < 4; c++) any ||= age < this.corners[c].tick;
    if (!any) return false;
    // Los palos siguen su muelle: se reproducen a la par que la tela.
    this.panel = replayPanel(this.geo, this.list, this.tick, this.panel);
    const geo = this.geo;
    for (let c = 0; c < 4; c++) {
      const { k, top } = this.corners[c];
      const p = this.panel.poles[k],
        foot = k ? (geo.rise ?? 0) : 0,
        h = (top ? GATE.high : GATE.low) - foot;
      this.pin[3 * c] = geo.x[k] + p.ux * h;
      this.pin[3 * c + 1] = geo.y + foot + p.uy * h;
      this.pin[3 * c + 2] = geo.z[k] + p.uz * h;
    }
    return true;
  }
  // Normal de cada partícula a partir de sus vecinas.
  normals() {
    const { pos, normal } = this;
    for (let j = 0; j < NV; j++)
      for (let k = 0; k < NU; k++) {
        const i = j * NU + k;
        const r = j * NU + Math.min(NU - 1, k + 1),
          l = j * NU + Math.max(0, k - 1),
          u = Math.min(NV - 1, j + 1) * NU + k,
          d = Math.max(0, j - 1) * NU + k;
        const ax = pos[3 * r] - pos[3 * l],
          ay = pos[3 * r + 1] - pos[3 * l + 1],
          az = pos[3 * r + 2] - pos[3 * l + 2];
        const bx = pos[3 * u] - pos[3 * d],
          by = pos[3 * u + 1] - pos[3 * d + 1],
          bz = pos[3 * u + 2] - pos[3 * d + 2];
        let nx = ay * bz - az * by,
          ny = az * bx - ax * bz,
          nz = ax * by - ay * bx;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        normal[3 * i] = nx / nl;
        normal[3 * i + 1] = ny / nl;
        normal[3 * i + 2] = nz / nl;
      }
  }
  step() {
    const { pos, old, last, normal } = this;
    const n = NU * NV;
    const pinned = this.pins();
    const age = (this.tick - this.first) * STEP;
    const time = this.tick * STEP;
    last.set(pos);
    this.normals();
    const area = (GATE.width * (GATE.high - GATE.low)) / ((NU - 1) * (NV - 1));
    const k = (0.5 * RHO * area) / (MASS / n);
    const carry = age < CARRY ? 0.35 * (1 - age / CARRY) : 0;
    const h = this.hit;
    for (let i = 0; i < n; i++) {
      const x = pos[3 * i],
        y = pos[3 * i + 1],
        z = pos[3 * i + 2];
      let vx = (x - old[3 * i]) / STEP,
        vy = (y - old[3 * i + 1]) / STEP,
        vz = (z - old[3 * i + 2]) / STEP;
      // El cuerpo sigue empujando la zona golpeada durante unas centésimas.
      if (carry) {
        const g = carry * this.weight[i];
        vx += (h.vx - vx) * g;
        vy += (h.vy - vy) * g;
        vz += (h.vz - vz) * g;
      }
      const breeze = WIND * gust(x, z, time);
      const rx = vx - breeze * wx,
        ry = vy,
        rz = vz - breeze * wz;
      const nx = normal[3 * i],
        ny = normal[3 * i + 1],
        nz = normal[3 * i + 2];
      const vn = rx * nx + ry * ny + rz * nz;
      const speed = Math.sqrt(rx * rx + ry * ry + rz * rz);
      // De cara frena con el cuadrado de la velocidad; de canto, poco.
      let ax = -k * (FACE * vn * Math.abs(vn) * nx + EDGE * speed * (rx - vn * nx)),
        ay = -k * (FACE * vn * Math.abs(vn) * ny + EDGE * speed * (ry - vn * ny)),
        az = -k * (FACE * vn * Math.abs(vn) * nz + EDGE * speed * (rz - vn * nz));
      // En un paso el aire no puede más que parar la tela respecto al viento.
      const drag = Math.sqrt(ax * ax + ay * ay + az * az) * STEP;
      if (drag > speed) {
        const f = speed / drag;
        ax *= f;
        ay *= f;
        az *= f;
      }
      old[3 * i] = x;
      old[3 * i + 1] = y;
      old[3 * i + 2] = z;
      pos[3 * i] = x + (vx + ax * STEP) * STEP;
      pos[3 * i + 1] = y + (vy + (ay - 9.81) * STEP) * STEP;
      pos[3 * i + 2] = z + (vz + az * STEP) * STEP;
    }
    const fixed = this.fixed.fill(-1);
    if (pinned)
      for (let c = 0; c < 4; c++) {
        const i = this.corners[c].index;
        if (this.tick - this.first >= this.corners[c].tick) continue;
        fixed[i] = c;
        pos[3 * i] = this.pin[3 * c];
        pos[3 * i + 1] = this.pin[3 * c + 1];
        pos[3 * i + 2] = this.pin[3 * c + 2];
      }
    for (let pass = 0; pass < PASSES; pass++) {
      for (let m = 0; m < LINKS.length; m += 4) {
        const a = LINKS[m],
          b = LINKS[m + 1];
        const dx = pos[3 * b] - pos[3 * a],
          dy = pos[3 * b + 1] - pos[3 * a + 1],
          dz = pos[3 * b + 2] - pos[3 * a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-9) continue;
        // Una cuerda: solo tira. Comprimida, la malla se arruga sin empujar,
        // salvo los pliegues, que le dan algo de cuerpo.
        const stiff = LINKS[m + 3];
        if (d < LINKS[m + 2] && stiff === 1) continue;
        const fa = fixed[a] < 0,
          fb = fixed[b] < 0;
        if (!fa && !fb) continue;
        const share = fa && fb ? 0.5 : 1;
        const c = (stiff * (d - LINKS[m + 2])) / d;
        if (fa) {
          pos[3 * a] += dx * c * share;
          pos[3 * a + 1] += dy * c * share;
          pos[3 * a + 2] += dz * c * share;
        }
        if (fb) {
          pos[3 * b] -= dx * c * share;
          pos[3 * b + 1] -= dy * c * share;
          pos[3 * b + 2] -= dz * c * share;
        }
      }
      this.ground(pass === PASSES - 1);
    }
    let moved = 0;
    for (let i = 0; i < 3 * n; i++) moved = Math.max(moved, Math.abs(pos[i] - last[i]));
    this.tick++;
    this.calm = moved < REST && !pinned ? this.calm + 1 : 0;
    if (this.calm >= QUIET || this.tick - this.first >= LONGEST) this.asleep = this.tick;
  }
  // La nieve sostiene la tela. Al final del paso se aplica el rozamiento: se
  // queda pegada si resbala menos de lo que se hunde y si no, frena.
  ground(friction) {
    const { pos, old, snow, touch } = this;
    const n = NU * NV;
    for (let i = 0; i < n; i++) {
      const x = pos[3 * i],
        z = pos[3 * i + 2];
      const floor = snow.height(x, z) + CLEAR;
      if (pos[3 * i + 1] <= floor) {
        pos[3 * i + 1] = floor;
        touch[i] = 1;
      }
      // El rozamiento, una vez por paso, si en algún momento tocó la nieve.
      if (!friction || !touch[i]) continue;
      touch[i] = 0;
      // Normal de la ladera y desplazamiento de este paso.
      const gx = (snow.height(x + 0.2, z) - snow.height(x - 0.2, z)) / 0.4,
        gz = (snow.height(x, z + 0.2) - snow.height(x, z - 0.2)) / 0.4;
      const nl = Math.sqrt(gx * gx + 1 + gz * gz);
      const nx = -gx / nl,
        ny = 1 / nl,
        nz = -gz / nl;
      let dx = pos[3 * i] - old[3 * i],
        dy = pos[3 * i + 1] - old[3 * i + 1],
        dz = pos[3 * i + 2] - old[3 * i + 2];
      const dn = dx * nx + dy * ny + dz * nz;
      // Sin rebote: la tela se posa.
      const keep = Math.max(0, dn);
      let tx = dx - dn * nx,
        ty = dy - dn * ny,
        tz = dz - dn * nz;
      const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
      // Lo que se hunde en este paso: al posarse frena mucho, apoyada poco.
      const press = Math.max(-dn, 9.81 * STEP * STEP * ny);
      const f = t < STICK * press ? 0 : Math.max(0, 1 - (SLIDE * press) / t);
      tx *= f;
      ty *= f;
      tz *= f;
      old[3 * i] = pos[3 * i] - (tx + keep * nx);
      old[3 * i + 1] = pos[3 * i + 1] - (ty + keep * ny);
      old[3 * i + 2] = pos[3 * i + 2] - (tz + keep * nz);
    }
  }
  // Integrar hasta el paso pedido. Hacia atrás se vuelve a empezar.
  advance(tick) {
    if (this.frozen && tick >= this.asleep) return;
    if (tick < this.tick) this.reset();
    while (this.tick < tick && this.tick < this.asleep) this.step();
    if (this.tick >= this.asleep && !this.frozen) {
      this.frozen = Float64Array.from(this.pos);
      this.normals();
      this.rested = Float64Array.from(this.normal);
    }
  }
  // Posiciones a una hora cualquiera, interpoladas entre dos pasos.
  sample(clock, out) {
    const at = clock / STEP + 1e-7;
    const tick = Math.max(this.first, Math.floor(at));
    const frac = clamp(at - 1e-7 - tick, 0, 1);
    if (this.frozen && tick >= this.asleep) {
      out.set(this.frozen);
      return true;
    }
    this.advance(tick + 1);
    if (this.tick !== tick + 1) {
      out.set(this.pos);
      return this.tick >= this.asleep;
    }
    for (let i = 0; i < out.length; i++) out[i] = this.last[i] + (this.pos[i] - this.last[i]) * frac;
    return false;
  }
}

// Rejilla de la tela todavía cosida, con la misma geometría que el dibujo.
export function sheetGrid(point, out) {
  for (let j = 0; j < NV; j++)
    for (let k = 0; k < NU; k++) point(k / (NU - 1), heights(j), out, 3 * (j * NU + k));
  return out;
}

// Viento sobre la tela tendida: levanta un poco los bordes libres y los hace
// ondear. Solo es dibujo y solo depende de la hora.
export function ripple(x, z, u, v, time) {
  const edge = Math.max(0, 1 - Math.min(u, 1 - u, v, 1 - v) / 0.22);
  if (!edge) return 0;
  const g = gust(x, z, time);
  const travel = x * wx + z * wz - time * 3.2;
  return 0.022 * smooth(edge) * g * (0.5 + 0.5 * Math.sin(1.8 * travel - 3.4 * time + 9 * (u + v)));
}
