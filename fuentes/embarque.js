// Llegada a los tornos, toma de asiento y descarga. Una única fase de
// cable gobierna la silla y sus pasajeros, también al mover la barra de
// tiempo en sentido inverso. La fila es escénica y se renueva por detrás.
import { clamp, mix, smooth } from './dem.js';
import { layout, platformSurface, visitor } from './accesos.js';
import { chairGuest, jackets, SeatedRider } from './visitantes.js';

export const occupied = (load, i, n) =>
  load === 1 ? i === 0 || i === 1 || i === n - 1 : load === 2 && i % 2 === 1;
export const occupancy = (index) => (index % 5 < 3 ? 1 + (index % 2) : 0);
export const paletteFor = (l, index) => ((l.data.id + index * 3) % 4) * 2;
const wrap = (k, n) => k - n * Math.floor(k / n);

// El punto de relevo coincide con un vértice del carril. Entre las
// dos marcas, el movimiento de subida lo dibuja la silla del remonte.
export function platformEvents(line) {
  const straight = line.spans.filter((b) => b.up && !b.turn);
  line.mount = straight.find((b) => b.fromStation >= 2.4).progress;
  line.release = straight.findLast((b) => b.toStation >= 2.4).until;
}

// Inicio, radio y giro de la salida sobre la explanada. En Robellons
// la prolongación recta corta la cafetería. Cogulla y Gallinero giran
// hacia las respectivas pistas antes de llegar al talud de enfrente.
const exits = {
  Robellons: [1.01, 7, -0.76],
  Cogulla: [5.6, 5.25, -1.62],
  Gallinero: [5.77, 5.41, 1.88],
  'Rincón del Cielo': [6.23, 6.52, -1.789],
};

export function landing(line, top, dem) {
  const a = top ? line.supports.at(-1) : line.supports[0];
  const r = layout(dem, line, a, a.yaw + (top ? Math.PI : 0));
  const when = top ? line.release : line.mount;
  const p = line.position(when);
  const c = Math.cos(a.yaw),
    s = Math.sin(a.yaw);
  const zero = (p.x - r.x) * s - (p.z - r.z) * c;
  const cross = (p.x - r.x) * c + (p.z - r.z) * s;
  const speed = line.speed * (line.freeGrip ? 0.232 : 1);
  // El pie está por delante del eje de suspensión cuando el viajero va
  // sentado. Se trabaja en la dirección de subida en ambas cabeceras.
  const toes = 0.079 + 0.569 * 0.97;
  return {
    a,
    dem,
    line,
    r,
    p,
    s,
    c,
    zero,
    cross,
    speed,
    when,
    toes,
    top,
    exit: top && exits[line.data.name],
  };
}

// Distancia al marcador verde del embarque en el plano del andén. El
// grupo se coloca en su fila después del anterior, frena y espera el asiento.
function approach(t, slope) {
  const { zero, speed, toes } = slope;
  const push = zero + toes - 1.92;
  const advance = push - speed * t;
  const seat = smooth((advance + 0.167) / (push - 0.11));
  // En un desembragable la silla recorre el semicírculo lentamente.
  // El grupo ya debe haber cruzado el carril cuando asoma el respaldo.
  const wait = slope.line.freeGrip ? 5.03 / speed : (push + 0.34) / speed + 0.24;
  const u = clamp((t - wait) / 6.58, 0, 1);
  const coming = mix(u, smooth(u), 0.69);
  // En la transición de espera a empuje, redondear el inicio sin
  // interrumpir la velocidad de la silla al pasar al tramo de línea.
  const swept = advance < -0.1 ? 0 : advance < 0.1 ? (advance + 0.1) ** 2 / 0.4 : advance;
  return { along: 1.92 + swept - 12.61 * coming, seat };
}

function departure(t, { zero, speed, toes }) {
  // La persona pasa el peso a las botas y sale por delante del asiento.
  const dt = Math.max(0, t - 0.405 / speed);
  const s = Math.min(1, dt / 1.26);
  const run = (3.91 - speed) * (1.26 * (s * s * s - 0.5 * s ** 4) + Math.max(0, dt - 1.26));
  const along = zero + toes + speed * t + run;
  return { along, seat: 1 - smooth((along + 2.32) / 1.44) };
}

function height({ r, a, dem }, x, z) {
  return platformSurface(a, r, x, z, dem.get(x, z));
}

export function crossing(pass, phase, emit) {
  const { line, when, top, p, r, s, c, zero, cross, a } = pass;
  const { spacing, amount, speed } = line;
  const n = line.data.seats;
  // El paso por cero pertenece a la subida, a ambos extremos.
  const q = (phase - when) / spacing;
  const start = top ? Math.ceil(q - 1e-8) - 1 : Math.floor(q + 1e-8) + 1;
  let previous = Infinity;
  for (let j = 0; j < (top ? 3 : 12); j++) {
    const cycle = start + (top ? -j : j);
    const index = wrap(-cycle, amount);
    const time = Math.abs(phase - when - cycle * spacing) / speed;
    const load = occupancy(index);
    if (!load) continue;
    const { along, seat } = top ? departure(time, pass) : approach(time, pass);
    const distance = top ? along : Math.min(along, previous - 2.59);
    if (top ? distance > 25.4 : distance < -16.9) break;
    previous = distance;
    const palette = paletteFor(line, index);
    for (let i = 0; i < n; i++)
      if (occupied(load, i, n)) {
        const id = (i + load + palette) % jackets.length;
        const slot = i - (n - 1) * 0.5;
        let lateral = slot * mix(0.535, 0.625, smooth((-distance - 3.54) / 4));
        let u = distance;
        let bend = 0;
        if (pass.exit) {
          // Arcos concéntricos. La persona en el exterior recorre un
          // tramo algo más largo y no cruza los esquís de su vecina.
          const [start, radius, turn] = pass.exit,
            dir = Math.sign(turn);
          const length = Math.max(0, u - start);
          bend = dir * Math.min(length / radius, Math.abs(turn));
          const run = Math.max(0, length - radius * Math.abs(turn));
          const d = dir * radius - lateral;
          u = Math.min(start, u) + d * Math.sin(bend) + run * Math.cos(bend);
          lateral = dir * radius - d * Math.cos(bend) + run * Math.sin(bend);
        } else if (top) {
          // Una vez fuera de la rampa, abrirse en abanico y dejar libre
          // la salida de la siguiente silla.
          const far = Math.max(0, u - r.length);
          const dir = slot > 0 ? 1 : -1;
          lateral += (dir * (0.17 + 0.032 * Math.abs(slot)) * far * far) / (4 + far);
        } else if (u < -9.69) {
          const back = smooth((-u - 9.69) / 2.54);
          lateral += 0.033 * back * Math.sin(16 * id + index);
          u += 0.172 * back * Math.sin(2.23 * index + 4.31 * i);
        }
        const attach = smooth((top ? zero + 3.1 - u : u - zero + 2.88) / 2.18);
        const yaw =
          a.yaw +
          attach * (p.yaw - a.yaw) +
          (bend ||
            (top && !pass.exit
              ? Math.sign(slot) * (0.17 + 0.032 * Math.abs(slot)) * smooth((u - r.length) / 5)
              : 0));
        lateral += cross * attach;
        const footX = r.x + u * s + lateral * c,
          footZ = r.z - u * c + lateral * s;
        const center = height(pass, footX, footZ);
        const ground = (d) => height(pass, footX + Math.sin(yaw) * d, footZ - Math.cos(yaw) * d);
        const front = ground(0.674),
          rear = ground(-0.674);
        const grade = clamp((front - rear) / 1.348, -0.53, 0.53);
        const ankle = mix(0.011, 0.569, seat) * 0.97;
        const x = footX - ankle * Math.sin(yaw);
        const z = footZ + ankle * Math.cos(yaw);
        const floor = Math.max(center, (front + rear) * 0.5);
        const lift = smooth((seat - 0.58) / 0.42);
        const y = mix(floor + 0.024 - ankle * grade, p.y - 3.151, lift);
        emit({ top, id, i, index, x, y, z, yaw, grade, seat, time, along: u, footX, footZ });
      }
  }
}

export function transfer(w, pass, phase) {
  crossing(pass, phase, ({ x, y, z, id, yaw, grade, seat, top }) => {
    const d = w.distance(x, y + 0.9, z, 1.96, w.cpu ? 53 : 128);
    if (d < 0) return;
    const g = w.batches;
    if (!top) w.stats.waiting++;
    else w.stats.leaving++;
    const active = seat > 0.001 && seat < 0.999;
    const close = d < (w.cpu ? 6 : w.quality === 0 ? 10 : 22);
    if (close && active && !w.state.skiing && w.renderer && w.camera) {
      const actor = g.use('embarque' + w.stats.sitting++, () => new SeatedRider(), 1, true, true);
      actor.model.ride(w, id, false, x, y, z, yaw, 2.606, seat);
      actor.add(0, 0, 0);
    } else if (close || (seat > 0.17 && d < (w.cpu ? 9 : 35))) {
      const pose = seat > 0.731 ? 1 : seat > 0.195 ? 0.5 : 0;
      const key = pose === 1 ? 'pasajero' + id : 'fila' + pose + '-' + id;
      g.use(key, () => chairGuest(w, id, pose), 6, true, true).add(
        x,
        y,
        z,
        yaw,
        0.91,
        1,
        0.97,
        0.97 * grade,
        1,
        d
      );
    } else {
      const detail = !w.cpu && d < 68;
      const seated = seat > 0.6;
      g.use('torno-persona' + id + detail + seated, () => visitor(id, detail, seated), 6, true, true).add(
        x,
        y,
        z,
        yaw,
        0.89,
        1,
        0.97,
        0.97 * grade,
        1,
        d
      );
    }
  });
}
