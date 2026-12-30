import { clamp, smooth } from './dem.js';

// Las nubes viajan hacia (+4.7, -1.7). Cerca del suelo las rachas
// avanzan algo más despacio. La normal local de la tela es el eje +Z.
const wx = 4.7 / Math.hypot(4.7, 1.7),
  wz = -1.7 / Math.hypot(4.7, 1.7);

function wave(f, time, fade) {
  const { p, side, nx, nz, delta } = f;
  const pressure = nx * wx + nz * wz,
    along = nz * wx - nx * wz;
  const x = p.x + 0.495 * side * nz,
    z = p.z - 0.495 * side * nx;
  const travel = x * wx + z * wz - time * 3.2;
  const gust =
    0.55 + 0.28 * Math.sin(0.37 * travel) + 0.17 * Math.sin(0.84 * travel + 0.16 * (z * wx - x * wz));
  const phase = 1.8 * travel - 3.4 * time + 1.2 * gust;
  const m = delta.length - 1;
  // La carga normal abomba la lona. Las pequeñas ondas se propagan
  // de un borde al otro según el componente tangencial de la racha.
  for (let j = 1; j < m; j++) {
    const u = j / m;
    const ripple = Math.sin(phase + 10 * along * (u - 0.5));
    delta[j] =
      fade *
      Math.sin(Math.PI * u) *
      gust *
      (0.024 * pressure + (0.003 + 0.009 * Math.abs(pressure)) * ripple);
  }
}

function cloth(b, f) {
  const { edges, ink, folds, delta, nx, nz, rest } = f;
  const m = edges.length - 1;
  let mark = 0;
  for (let j = 0; j < m; j++) {
    const a = delta[j],
      slope = delta[j + 1] - a;
    const shade = (0.39 * m * slope) / (1 + 0.39 * m * (folds[j + 1] - folds[j]));
    for (let i = edges[j]; i < edges[j + 1]; i++) {
      // Tres bandas de cuatro vértices. La tinta usa el mismo peso que
      // se obtuvo al recortar el estampado en esta cara de la lona.
      const local = i - edges[j];
      const w = local >= 12 ? ink[mark++] : +((local & 3) === 1 || (local & 3) === 2);
      const d = a + w * slope,
        at = 7 * i,
        src = 7 * (i - edges[0]);
      b.data[at] = rest[src] + nx * d;
      b.data[at + 2] = rest[src + 2] + nz * d;
      b.data[at + 3] = rest[src + 3] * (1 + shade);
      b.data[at + 4] = rest[src + 4] * (1 + shade);
      b.data[at + 5] = rest[src + 5] * (1 + 0.84 * shade);
    }
  }
}

// Reutilizar la franja proyectada de cada lona. Sólo las cercanas
// añaden columnas interiores en el espacio libre del mismo lote.
function topology(b, flags) {
  const tail = b.j;
  let first = tail,
    last = 0;
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i],
      s = b.panels[i];
    const width = f.fade ? f.edges.length - 2 : 0;
    if (!width && !s.active) continue;
    s.active = width > 0;
    first = Math.min(first, s.first);
    last = s.first + 6 * (s.rows - 1);
    s.extra = b.n;
    b.n += s.rows * width;
    for (let row = 0; row < s.rows - 1; row++) {
      const a = s.start + 2 * row,
        k = s.first + 6 * row;
      const u = s.extra + width * row;
      // El primer tramo usa los dos triángulos originales de Batch.quad.
      // Al salir del radio se restablece su borde derecho.
      b.index[k + 1] = width ? u : a + 1;
      b.index[k + 2] = b.index[k + 4] = width ? u + width : a + 3;
      for (let j = 0; j < width; j++) {
        const left = u + j;
        const last = j === width - 1;
        b.quad(left, last ? a + 1 : left + 1, last ? a + 3 : left + width + 1, left + width);
      }
    }
  }
  b.geo.setDrawRange(0, b.j);
  if (last) upload(b.geo.index, first, last);
  if (tail < b.j) b.geo.index.addUpdateRange(tail, b.j - tail);
}

function shadow(b, f, s, snow) {
  const { nx, nz, side, delta, folds } = f;
  const m = delta.length - 1;
  const sun = b.sun,
    out = b.data;
  // Derivada de la intersección del rayo solar con la pendiente local.
  // Acotarla con el sol rasante evita alargar el pliegue en un cambio de rasante.
  if (s.dx === undefined) {
    const a = (s.start + 2 * (s.rows >> 1)) * 7;
    const x = (out[a] + out[a + 7]) * 0.5,
      z = (out[a + 2] + out[a + 9]) * 0.5;
    const hx = snow.height(x + 0.5, z) - snow.height(x - 0.5, z);
    const hz = snow.height(x, z + 0.5) - snow.height(x, z - 0.5);
    const d = clamp((nx * hx + nz * hz) / Math.max(0.16, sun.y - hx * sun.x - hz * sun.z), -1.5, 1.5);
    // Con el sol casi de canto un pliegue puede tapar el siguiente.
    // Acotar la pendiente proyectada evita pintar dos veces la penumbra
    // translúcida. El 0,17 cubre la pendiente añadida por la racha.
    let slope = 0;
    for (let j = 0; j < m; j++) slope = Math.max(slope, m * Math.abs(folds[j + 1] - folds[j]));
    const normal = Math.abs(nx * sun.x + nz * sun.z);
    const along = Math.abs(nz * sun.x - nx * sun.z);
    const bend = Math.min(1, (0.84 * normal) / Math.max(0.001, along * (slope + 0.17)));
    s.dx = (nx + sun.x * d) * bend;
    s.dz = (nz + sun.z * d) * bend;
  }
  let at = s.extra * 7;
  for (let row = 0; row < s.rows; row++) {
    const a = (s.start + row * 2) * 7;
    for (let j = 1; j < m; j++, at += 7) {
      const k = side < 0 ? m - j : j;
      const d = folds[k] * f.fade + delta[k];
      const x = out[a] + (out[a + 7] - out[a]) * (j / m) + s.dx * d;
      const z = out[a + 2] + (out[a + 9] - out[a + 2]) * (j / m) + s.dz * d;
      out[at] = x;
      out[at + 1] = snow.height(x, z) + 0.022;
      out[at + 2] = z;
      for (let c = 3; c < 7; c++) out[at + c] = out[a + c];
    }
  }
}

// Conservar también una subida completa pendiente al cambiar la luz.
export function upload(buffer, start, end) {
  const range = buffer.updateRanges[0];
  if (range) {
    end = Math.max(end, range.start + range.count);
    range.start = Math.min(range.start, start);
    range.count = end - range.start;
  } else buffer.addUpdateRange(start, end - start);
  buffer.needsUpdate = true;
}

export class GateWind {
  constructor(gates, shadows, snow) {
    this.gates = gates;
    this.shadows = shadows;
    this.snow = snow;
  }
  update(camera, state, renderer) {
    const { gates, shadows } = this,
      { budget } = renderer;
    const enabled =
      renderer.windEnabled !== false &&
      !state.stable &&
      !renderer.constrained &&
      renderer.quality !== 'baja' &&
      !renderer.slow &&
      !budget?.low &&
      !budget?.stalled &&
      !budget?.slowStart;
    if (!enabled && !this.on) return;
    const time = state.seconds || 0;
    const relit = this.layout !== shadows.panels;
    if (!relit && enabled && this.on && time === this.time) return;
    if (relit) {
      this.layout = shadows.panels;
      this.n = shadows.n;
      this.j = shadows.j;
    }
    this.time = time;
    this.on = enabled;
    const eye = this.focus || camera.position;
    let change = false,
      first = gates.n,
      last = 0;
    for (const f of gates.panels) {
      const d2 = (f.p.x - eye.x) ** 2 + (f.p.z - eye.z) ** 2;
      const fade = enabled ? smooth((36 ** 2 - d2) / (36 ** 2 - 18 ** 2)) : 0;
      if (!fade && !f.fade) continue;
      if (!fade || !f.fade || relit) change = true;
      f.fade = fade;
      const start = f.edges[0],
        end = f.edges.at(-1);
      first = Math.min(first, start);
      last = Math.max(last, end);
      // El golpe (palos.js) puede haber guardado ya la lona en reposo.
      f.rest ??= gates.data.slice(7 * start, 7 * end);
      if (!f.delta) {
        f.delta = new Float32Array(f.edges.length);
        f.nx = -Math.sin(f.p.yaw);
        f.nz = Math.cos(f.p.yaw);
      }
      // Una lona golpeada la dibuja palos.js, que suma esta misma racha.
      if (f.struck) {
        if (fade) wave(f, time, fade);
        else f.delta.fill(0);
      } else if (fade) {
        wave(f, time, fade);
        cloth(gates, f);
      } else gates.data.set(f.rest, 7 * start);
    }
    if (!last) return;
    upload(gates.stream, first * 7, last * 7);
    if (change) {
      shadows.n = this.n;
      shadows.j = this.j;
      topology(shadows, gates.panels);
    }
    for (let i = 0; i < gates.panels.length; i++) {
      const f = gates.panels[i];
      if (f.fade) shadow(shadows, f, shadows.panels[i], this.snow);
    }
    if (shadows.n > this.n) upload(shadows.stream, this.n * 7, shadows.n * 7);
  }
}
