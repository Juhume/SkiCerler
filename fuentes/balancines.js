// En el modelo de Blender la garganta está 25 mm por debajo de la línea
// de centros del cable. Dos ruedas por pieza, en pares separados 1,178 m.
const half = 0.589;
const { sin, cos, atan2, PI, hypot } = Math;

// Las tangentes proceden de las dos parábolas contiguas. Los dos nudos
// sustituyen al vértice anguloso sin mover el punto medido de la pilona.
export function rollerGuide(line, tower, side, center, add) {
  const i = tower.index,
    seq = line.supports;
  function slope(k, exit) {
    const p = seq[k],
      q = seq[k + 1];
    const distance = hypot(q.x - p.x, q.z - p.z);
    const lead = p.terminal || q.terminal ? Math.min(line.data.lead || 0, 0.67 * distance) : 0;
    const run = distance - lead;
    const sag = line.data.sag?.[k] ?? run * run * 0.000145;
    return atan2(q.y - p.y + (exit ? 4 : -4) * sag, run);
  }
  const pitch = (slope(i - 1, true) + slope(i, false)) * 0.5;
  for (const sign of [-1, 1]) {
    const reach = sign * side * half;
    add(
      center.x + sin(tower.yaw) * cos(pitch) * reach,
      center.y + sin(pitch) * reach,
      center.z - cos(tower.yaw) * cos(pitch) * reach,
      side === 1
    );
  }
  (tower.rollers ??= []).push(line.spans.length - 1);
}

function part(x, y, z, yaw, pitch, flip, depth = 1) {
  // Girar el bastidor sobre el eje del cable conserva la dirección de
  // la puntera y permite montar las ruedas por encima del cable.
  return { x, y, z, yaw: flip ? yaw + PI : yaw, pitch: flip ? PI - pitch : pitch, depth };
}
function pivot(p) {
  const reach = -0.286 * sin(p.pitch);
  return { x: p.x - sin(p.yaw) * reach, y: p.y - 0.286 * cos(p.pitch), z: p.z + cos(p.yaw) * reach };
}
function arm(a, b, flip) {
  const u = pivot(a),
    v = pivot(b);
  const x = v.x - u.x,
    y = v.y - u.y,
    z = v.z - u.z;
  return part(u.x, u.y, u.z, atan2(-x, z), atan2(-y, hypot(x, z)), flip, hypot(x, y, z) / (2 * half));
}

// El perfil puede ser diferente en los dos ramales. Usar sus tramos
// efectivos ajusta también la orientación de las parejas exteriores.
export function assembleRollers(spans, k) {
  const a = spans[k - 1],
    m = spans[k],
    b = spans[k + 1];
  const slope = (v) => atan2(v.dy, v.run);
  const overhead = slope(b) > slope(a);
  function pose(v, t, forward, middle = false) {
    return part(
      v.p.x + t * v.dx,
      v.p.y + t * v.dy,
      v.p.z + t * v.dz,
      v.yaw + (forward ? PI : 0),
      slope(v) * (forward ? -1 : 1) + (middle && overhead ? PI : 0),
      !middle && overhead
    );
  }
  const center = pose(m, 0.5, true, true);
  const entry = pose(a, 1 - half / a.len, false);
  const exit = pose(b, half / b.len, true);
  // Los rodillos giran alrededor de ejes fijos en los tres bastidores.
  // El sentido de avance se define en cada ramal, incluida la vuelta.
  const wheels = [];
  for (const [v, p] of [
    [a, entry],
    [m, center],
    [b, exit],
  ]) {
    const theta = slope(v);
    const h = overhead ? 0.222 : -0.222;
    for (const z of [-0.276, 0.276]) {
      const along = h * sin(theta) + z * cos(theta);
      wheels.push({
        x: p.x - sin(v.yaw) * along,
        y: p.y + h * cos(theta) - z * sin(theta),
        z: p.z + cos(v.yaw) * along,
        yaw: v.yaw,
        phase: theta + (v.start + z) * 3.1,
      });
    }
  }
  return {
    wheels,
    center,
    entry,
    exit,
    first: arm(center, entry, overhead),
    last: arm(center, exit, overhead),
    overhead,
    k,
  };
}

export function drawRollers(w, tower, d, moving, speed) {
  const batch = (key, n) => w.batches.use(key, () => w.models.get(key), n);
  const hub = batch('balancines', 8);
  const outer = batch('balancin-extremo', 16);
  const link = batch('biela-balancin', 16);
  function place(target, p) {
    target.hinge(p.x, p.y, p.z, p.yaw, p.pitch, d, 1, p.depth);
  }
  for (const train of tower.trains) {
    moving.push({ wheels: train.wheels, d, rate: (train.overhead ? speed : -speed) / 0.197 });
    place(hub, train.center);
    place(outer, train.entry);
    place(outer, train.exit);
    place(link, train.first);
    place(link, train.last);
  }
  w.stats.sheaves = (w.stats.sheaves || 0) + 12;
}

// El radio de la garganta determina la velocidad angular. La fase absoluta
// conserva el giro al rebobinar y al recuperar la vista de una pilona.
export function spinRollers(w, moving) {
  if (!moving.length) return;
  const group = w.batches.use('rodillo', () => w.models.get('rodillo'), 48, true, true);
  for (const { wheels, d, rate } of moving) {
    const phi = rate * w.state.seconds;
    for (const p of wheels) group.hinge(p.x, p.y, p.z, p.yaw, p.phase + phi, d);
  }
}
