// Elementos escenográficos de embarque. Cada posición se expresa respecto al
// eje del remonte y se apoya en el relieve que está dibujando el navegador.
import { Model, carbon, iron, steel, ember, ice, stripe, wood, seeded } from './mallas.js';
import { guest } from './visitantes.js';
import { jackets, clothes } from './vestuario.js';

const yellow = 0xf5c12b,
  red = 0xc3332c,
  navy = 0x143550;

export function visitor(id, detail = true, seated = false, wedge = false, pack = false, afoot = false) {
  const m = new Model(),
    { coat, pants, helmet, shoulder, ski } = clothes(id);
  const face = ((id % 3) - 1) * 0.063;
  const post = (a, b, r, t, c) => m.bar(a, b, r, c, detail ? 8 : 5, t);
  const down = seated ? 0.375 : 0;
  for (const side of [-1, 1]) {
    const x = side * 0.144,
      z = side * (id % 2 ? 0.052 : -0.064);
    if (seated) {
      m.box(x, 0.121, z - 0.47, 0.142, 0.197, 0.297, carbon);
      m.box(x, 0.219, z - 0.439, 0.146, 0.145, 0.16, id % 2 ? red : ice);
      post([x, 0.212, z - 0.451], [x * 0.86, 0.564, -0.417], 0.097, 0.108, pants);
      post([x * 0.86, 0.547, -0.417], [x * 0.69, 0.583, 0.069], 0.109, 0.122, pants);
    } else {
      const boot = m.v.length;
      if (!afoot) m.box(x, 0.027, z - 0.071, 0.098, 0.044, 1.53, side > 0 ? carbon : iron);
      if (detail && !afoot) {
        m.box(x, 0.056, z - 0.573, 0.088, 0.015, 0.431, ski);
        post([x, 0.061, z - 0.829], [x, 0.112, z - 0.953], 0.05, 0.037, carbon);
        for (const k of [-0.22, 0.155]) m.box(x, 0.088, z + k, 0.133, 0.079, 0.094, steel);
      }
      m.box(x, 0.157, z - 0.034, 0.142, 0.197, 0.297, carbon);
      m.box(x, 0.261, z, 0.146, 0.145, 0.16, id % 2 ? red : ice);
      if (wedge) {
        // En cuña, orientar los esquís y las botas hacia el interior.
        const c = Math.cos(0.103),
          s = -side * Math.sin(0.103);
        for (let j = boot; j < m.v.length; j += 7) {
          const a = m.v[j] - x,
            b = m.v[j + 2] - z;
          m.v[j] = x + a * c - b * s;
          m.v[j + 2] = z + a * s + b * c;
        }
      }
      post([x, 0.263, z], [x * 0.86, 0.577, z - 0.094], 0.097, 0.108, pants);
      post([x * 0.86, 0.554, z - 0.094], [x * 0.69, 0.958, 0.069], 0.109, 0.122, pants);
    }
    const first = m.v.length;
    const a = side * 0.189,
      hand = side * (0.275 + (id % 2) * 0.066);
    post([a, 1.359, -0.03], [a * 1.41, 1.105, 0.019], 0.091, 0.081, shoulder);
    post([a * 1.41, 1.105, 0.019], [hand, 1.066, -0.226], 0.082, 0.071, coat);
    m.box(hand, 1.061, -0.249, 0.108, 0.124, 0.129, carbon);
    if (detail && !seated && !afoot) {
      post([hand, 1.159, -0.254], [hand * 1.25, 0, 0.197], 0.012, 0.011, steel);
      post([hand, 1.155, -0.257], [hand, 1.005, -0.223], 0.029, 0.025, carbon);
      post([hand * 1.23, 0.078, 0.167], [hand * 1.23, 0.059, 0.17], 0.064, 0.061, carbon);
    }
    if (seated) for (let k = first + 1; k < m.v.length; k += 7) m.v[k] -= down;
  }
  const start = m.v.length;
  post([0, 0.863, 0.069], [0, 1.452, -0.051], 0.188, 0.221, coat);
  post([0, 1.375, -0.04], [0, 1.526, -0.057], 0.211, 0.117, shoulder);
  post([0, 1.48, -0.063], [0, 1.615, -0.082], 0.128, 0.106, iron);
  post([0, 1.55, -0.076], [0, 1.738, -0.082], 0.132, 0.127, helmet);
  post([0, 1.73, -0.081], [0, 1.787, -0.082], 0.129, 0.065, helmet);
  m.box(face, 1.643, -0.198, 0.205, 0.083, 0.061, id % 2 ? 0x227bac : 0xe98e35);
  if (detail) {
    post([0, 0.932, 0.051], [0, 0.979, 0.046], 0.199, 0.197, carbon);
    if (pack) {
      m.box(0, 1.206, 0.207, 0.265, 0.368, 0.113, navy);
      m.box(0, 1.26, 0.267, 0.207, 0.137, 0.054, steel);
      for (const s of [-1, 1])
        post([s * 0.126, 1.435, 0.101], [s * 0.14, 0.981, 0.18], 0.029, 0.024, carbon);
    }
  }
  if (seated) for (let k = start + 1; k < m.v.length; k += 7) m.v[k] -= down;
  return m;
}

// El puesto de acceso y la fila pueden mostrar a la vez la misma postura.
// Cada lote conserva su propia instancia y comparte sólo los datos estáticos.
export function accessGuest(w, id, detail, seated) {
  const ready = detail && !seated && w.passengers?.get(id + '/acceso');
  return ready ? Object.assign(new Model(), ready) : visitor(id, detail, seated);
}

function reader(folding = false) {
  const m = new Model();
  m.box(0, 0.353, 0, 0.198, 1.11, 0.705, steel);
  m.box(0, 0.966, 0, 0.229, 0.291, 0.721, iron);
  m.box(0, 1.189, 0.099, 0.098, 0.494, 0.084, steel);
  m.box(0, 1.409, 0.119, 0.342, 0.417, 0.108, navy);
  m.box(0, 1.417, 0.181, 0.261, 0.266, 0.024, carbon);
  m.box(0, 1.435, 0.202, 0.152, 0.04, 0.021, 0x45e495);
  m.box(0, 1.666, 0.126, 0.382, 0.128, 0.139, red, 1, 0.77);
  m.bar([-0.012, 0.764, 0], [0.143, 0.764, 0], 0.118, iron, 10);
  if (folding) return m;
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    m.bar([0.126, 0.764, 0], [0.652, 0.764 + 0.386 * Math.cos(a), 0.386 * Math.sin(a)], 0.027, steel);
  }
  return m;
}

// Los tres tubos y sus topes son las únicas piezas del torno de Blender
// que sobresalen más de 20 cm. Separar componentes enteras por sus caras
// al crear el lote, sin depender de la numeración ni modificar el catálogo.
function foldingReader(source) {
  const { data, normals, index, n } = source;
  const part = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (data[7 * i] > 0.2) part[i] = data[7 * i + 1] > 0.79 ? 2 : 1;
  let changed;
  do {
    changed = false;
    for (let j = 0; j < index.length; j += 3) {
      const a = index[j],
        b = index[j + 1],
        c = index[j + 2];
      if (part[a] === part[b] && part[a] === part[c]) continue;
      part[a] = part[b] = part[c] = part[a] || part[b] || part[c];
      changed = true;
    }
  } while (changed);
  // Reutilizar la varilla superior con su remate de goma para las tres
  // bisagras. El eje del tubo queda en -Z local y mide 45 cm entre postes.
  const shell = new Model(),
    arm = new Model(),
    ids = new Uint16Array(n);
  const length = Math.hypot(0.506, 0.308),
    c = 0.506 / length,
    s = 0.308 / length;
  const scale = 0.45 / length;
  const fixed = [],
    rotating = [];
  for (let i = 0; i < n; i++) {
    if (part[i] === 1) continue;
    const k = 7 * i,
      j = 3 * i;
    if (!part[i]) {
      ids[i] = shell.v.length / 7;
      shell.v.push(...data.subarray(k, k + 7));
      fixed.push(...normals.subarray(j, j + 3));
    } else {
      ids[i] = arm.v.length / 7;
      const x = data[k] - 0.15,
        y = data[k + 1] - 0.812;
      arm.v.push(
        scale * data[k + 2],
        scale * (c * y - s * x),
        -scale * (c * x + s * y),
        ...data.subarray(k + 3, k + 7)
      );
      const a = normals[j],
        b = normals[j + 1];
      rotating.push(normals[j + 2], c * b - s * a, -c * a - s * b);
    }
  }
  for (const i of index) {
    if (part[i] === 0) shell.i.push(ids[i]);
    else if (part[i] === 2) arm.i.push(ids[i]);
  }
  shell.normals = new Float32Array(fixed);
  arm.normals = new Float32Array(rotating);
  shell.arm = arm;
  return shell;
}

function simpleArm() {
  const arm = new Model();
  arm.bar([0, 0, 0], [0, 0, -0.45], 0.02, steel);
  return arm;
}
function rail() {
  const m = new Model();
  for (const h of [0.46, 0.97]) m.box(0, h, -0.5, 0.037, 0.053, 1, red);
  m.box(0, 0.94, -0.5, 0.04, 0.016, 1, ice);
  return m;
}
function marker() {
  const m = new Model();
  m.bar([0, -0.285, 0], [0, 1.25, 0], 0.041, steel);
  m.bar([0, 0.926, 0], [0, 1.27, 0], 0.049, ember);
  m.bar([0, 1.179, 0], [0, 1.223, 0], 0.052, ice);
  return m;
}
// Perfil del talud: metros desde el canto de la tarima y altura sobre ella.
export const profile = [
  [-0.034, -0.066],
  [0.069, -0.051],
  [0.305, -0.036],
  [0.582, -0.058],
  [0.904, -0.153],
  [1.328, -0.324],
  [1.885, -0.628],
  [2.65, -1.093],
  [3.62, -1.783],
  [5.16, -3.015],
  [6.62, -5.491],
];
// Nieve acumulada por la máquina en el borde de los andenes. Se usa una
// tira en U para cerrar el extremo y dos laterales que siguen la rampa.
// El perfil continúa hasta hundirse en la ladera original. La cámara a pie
// consulta estos mismos triángulos, sin retocar la cota consultable del MDT.
export function snowBank(n, top, rampPart = false) {
  const m = new Model(),
    half = n * 0.2675 + 0.227;
  const start = top ? 0.438 : 2.147;
  const strip = (points) => {
    let prev = null;
    for (const [x, z, nx, nz, q] of points) {
      const row = profile.map(([run, h], j) => {
        const wobble =
          Math.sin(7.451 * q + run) +
          0.47 * Math.cos(23.843 * q - 4.1 * run) +
          0.62 * Math.sin((rampPart ? start + (z + 1) * 6.5 : z) * 1.72 + x * 2.56);
        const u = Math.max(0, run);
        const t = run + 0.031 * u * wobble;
        const y = h - (rampPart ? 0.153 * (z + 1) ** 4 : 0) + (0.011 + 0.031 * Math.min(u, 2)) * wobble;
        const light = 0.92 + 0.063 * Math.sin(j + q * 0.5);
        return m.pt(x + nx * t, y, z + nz * t, 0xb1bdc6, light, 0.918);
      });
      if (prev)
        for (let k = 1; k < row.length; k++) {
          if (nz === 0 && nx < 0 && rampPart) m.quad(prev[k - 1], prev[k], row[k], row[k - 1]);
          else m.quad(prev[k - 1], row[k - 1], row[k], prev[k]);
        }
      prev = row;
    }
  };
  if (rampPart) {
    for (const d of [-1, 1]) {
      const flank = [];
      for (let j = 0; j <= 12; j++) {
        const s = j / 12;
        flank.push([d * half, s - 1, d, 0, d > 0 ? 3 + s : -s]);
      }
      strip(flank);
    }
  } else {
    const bank = [];
    for (let i = 0; i <= 12; i++) bank.push([-half, start - ((start + 4.808) * i) / 12, -1, 0, i / 12]);
    for (let i = 1; i <= 5; i++) {
      const a = (i * Math.PI) / 10;
      bank.push([-half, -4.808, -Math.cos(a), -Math.sin(a), 1 + i / 20]);
    }
    for (let i = 1; i <= 8; i++) bank.push([half * (i / 4 - 1), -4.808, 0, -1, 1.25 + i / 16]);
    for (let i = 1; i <= 5; i++) {
      const a = (i * Math.PI) / 10;
      bank.push([half, -4.808, Math.sin(a), -Math.cos(a), 1.75 + i / 20]);
    }
    for (let i = 1; i <= 12; i++) bank.push([half, -4.808 + ((start + 4.808) * i) / 12, 1, 0, 2 + i / 12]);
    strip(bank);
  }
  return m;
}
export function podium(seats, top, bare = false) {
  const m = new Model(),
    width = seats * 0.535 + 0.454,
    c = width * 0.5;
  const len = top ? 5.27 : 6.99,
    mid = -4.808 + len * 0.5;
  // Enterrada bajo la nieve de taludes.js, la chapa le echaría su sombra a
  // rayas a la que tiene encima. Queda sólo la que sujeta cada canto.
  if (!bare) {
    m.box(0, -0.117, mid, width, 0.197, len, steel);
    m.box(0, -0.052, mid, width + 0.042, 0.104, len, iron, 1, 0.82);
  }
  for (const side of [-1, 1]) {
    const x = side * (c - 0.075);
    if (bare) m.box(x, -0.1, mid, 0.12, 0.2, len, steel);
    m.box(x, 0.022, mid, 0.129, 0.044, len, yellow);
    for (let i = 0; i < 8; i++) {
      const z = mid + ((i - 3.5) * len) / 8;
      m.bar([x, 0.043, z], [x, 0.05, z], 0.017, iron, 6);
    }
  }
  m.box(0, 0.021, -1.92, width - 0.22, 0.039, 0.127, top ? stripe : 0x33ad65);
  if (!top) {
    for (let i = 0; i < seats; i++) {
      const x = (i - (seats - 1) * 0.5) * 0.535;
      m.box(x, 0.014, 1, 0.416, 0.019, 1.82, carbon);
      m.box(x, 0.027, 1.18, 0.102, 0.009, 0.22, yellow);
      m.face([x - 0.119, 0.032, 1.076], [x, 0.032, 0.877], [x + 0.119, 0.032, 1.076], null, yellow);
      for (let j = 0; j < 21; j++)
        if (j < 9 || j > 14) m.box(x, 0.024, 0.146 + j * 0.085, 0.398, 0.008, 0.01, iron);
    }
  }
  return m;
}
// A la bajada los cantos solo acompañan los dos primeros metros. Más allá la
// rampa se abre a la nieve y cada grupo gira hacia su pista.
// Con GPU la nieve de la chapa va con la del talud (taludes.js): bare la quita.
export function ramp(top, bare = false) {
  const m = new Model(),
    edge = top ? 0.27 : 1,
    mid = edge / 2 - 1;
  if (!bare) {
    m.box(0, -0.112, -0.5, 1, 0.204, 1, iron);
    m.box(0, -0.041, -0.5, 1, 0.082, 1, steel, 1, 0.95);
  }
  for (const x of [-0.481, 0.481]) {
    m.box(x, 0.029, mid, 0.032, 0.064, edge, ember);
    if (!top || !bare) m.box(x, -0.116, -0.52, 0.053, 0.169, 0.96, steel);
  }
  // Sin cantos, un chaflán de nieve lleva la tarima hasta el talud.
  if (top && !bare) {
    const deck = [0.5, 0, 0],
      snow = [0.565, -0.075, 0];
    const back = ([x, y]) => [x, y, -1],
      left = ([x, y, z]) => [-x, y, z];
    m.face(deck, snow, back(snow), back(deck), 0xb1bdc6, 0.95, 0.918);
    m.face(left(back(deck)), left(back(snow)), left(snow), left(deck), 0xb1bdc6, 0.95, 0.918);
  }
  return m;
}

// El MDT de 2023 precede a las obras de Sarrau. Una explanada de nieve
// enlaza el embarque con la ladera del lado alto sin retocar la topografía
// consultable ni la nieve de competición.
export const shelf = {
  top: [
    [-6.59, -4.7],
    [9.7, -4.7],
    [17.31, 18.86],
    [10.23, 22.64],
    [-6.59, 20.05],
  ],
  foot: [
    [-15.96, -14.62],
    [15.27, -15],
    [23.97, 24.31],
    [9.46, 33.68],
    [-17.46, 29.3],
  ],
};
// Reparte cada lado en tramos: visit(lado, tramo, tramos, punto).
function around(visit) {
  const { top, foot } = shelf;
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    const [a, b, c, d] = [top[i], top[j], foot[j], foot[i]];
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.68));
    const pt = (p, q, y, k) => [p[0] + ((q[0] - p[0]) * k) / n, y, p[1] + ((q[1] - p[1]) * k) / n];
    for (let q = 0; q < n; q++) visit(i, q, n, (k, low) => (low ? pt(d, c, -10.11, k) : pt(a, b, 0, k)));
  }
}
export function apron() {
  const m = new Model(),
    tint = 0xb1bdc6;
  around((i, q, n, at) => {
    if (!q) m.face(at(0), at(n), [0.3, 0, 6.167], null, tint, 0.95, 0.918);
    const v = at(q),
      u = at(q + 1),
      r = at(q, true),
      s = at(q + 1, true);
    const mid = (p, r, k) => [
      p[0] + (r[0] - p[0]) * 0.291,
      -1.23 - 0.45 * Math.sin(k * 2.7),
      p[2] + (r[2] - p[2]) * 0.291,
    ];
    const h = mid(v, r, q === 0 ? 0 : q),
      g = mid(u, s, q === n - 1 ? 0 : q + 1);
    m.face(v, u, g, h, tint, 0.94, 0.918);
    m.face(h, g, s, r, tint, 0.92, 0.918);
  });
  return m;
}
// La valla sólo cierra los dos lados que dan al desnivel.
function apronRail() {
  const m = new Model();
  around((i, q, n, at) => {
    if (i !== 3 && i !== 4) return;
    const v = at(q),
      u = at(q + 1);
    m.bar([v[0], -0.4, v[2]], [v[0], 1.27, v[2]], 0.053, wood);
    for (const y of [0.48, 1.08]) m.bar([v[0], y, v[2]], [u[0], y, u[2]], 0.059, wood);
  });
  return m;
}

export const flatY = (a) => a.y - 4.148;
function bench() {
  const m = new Model();
  for (const s of [-1, 1]) {
    const x = s * 0.698;
    m.bar([x, -0.285, -0.564], [x, 0.79, 0.263], 0.063, wood);
    m.bar([x, -0.285, 0.564], [x, 0.79, -0.263], 0.063, wood);
    m.box(x, 0.345, 0, 0.121, 0.113, 1.739, wood);
  }
  for (let i = 0; i < 5; i++) m.box(0, 0.81, 0.156 * (i - 2), 2.1, 0.089, 0.147, wood, 1, 0.25);
  for (const s of [-1, 1])
    for (const z of [0.63, 0.784]) m.box(0, 0.442, z * s, 2.1, 0.074, 0.142, wood, 1, 0.13);
  return m;
}
function skiStand(id) {
  const m = new Model(),
    rand = seeded(6885 * id + 379);
  for (const x of [-1.34, 1.34]) {
    m.bar([x, -0.26, -0.33], [x, 1.23, 0], 0.054, wood);
    m.bar([x, -0.26, 0.33], [x, 1.23, 0], 0.054, wood);
  }
  m.box(0, 1.185, 0, 2.91, 0.158, 0.146, wood, 1, 0.44);
  for (let i = 0; i < 7; i++) {
    if (rand() < 0.24) continue;
    const x = (i - 3) * 0.361,
      h = 1.33 + 0.522 * rand();
    const c = jackets[Math.floor(rand() * 8)];
    for (const s of [-1, 1]) {
      const a = x + s * 0.058;
      m.box(a, h * 0.5, 0.118, 0.103, h, 0.036, c);
      m.box(a, h - 0.21, 0.14, 0.099, 0.12, 0.021, i % 3 ? ice : navy);
      m.box(a, 0.67, 0.176, 0.104, 0.125, 0.095, carbon);
      m.box(a, 1, 0.175, 0.1, 0.132, 0.093, iron);
      m.bar([a, h - 0.035, 0.129], [a, h + 0.079, 0.177], 0.05, carbon, 5, 0.037);
    }
  }
  return m;
}

// No superponer a la huella de las casetas que ya figuran en la cartografía.
export function clearOfBuildings(houses, x, z, radius) {
  for (const h of houses) {
    const u = x - h.center[0],
      v = z - h.center[1];
    if (Math.abs(u) > 100 + radius || Math.abs(v) > 100 + radius) continue;
    let inside = false;
    for (let j = 0; j < h.base.length; j++) {
      const [a, b] = h.base[j],
        [q, r] = h.base[(j + 1) % h.base.length],
        dx = q - a,
        dz = r - b;
      const t = Math.max(0, Math.min(1, ((u - a) * dx + (v - b) * dz) / (dx * dx + dz * dz || 1)));
      if ((a + dx * t - u) ** 2 + (b + dz * t - v) ** 2 < radius * radius) return false;
      if (b > v !== r > v && u < a + (dx * (v - b)) / dz) inside = !inside;
    }
    if (inside) return false;
  }
  return true;
}

export function amenity(w, kind, x, z, yaw, d, id = 0, h = 1, platform) {
  const visitorHere = kind === 'persona';
  const close = visitorHere && inReach(w, x, z);
  const detail = !w.cpu || d < 33;
  const key = close ? 'ropa' + id : visitorHere ? kind + id + detail : kind + id;
  const make = close
    ? () => guest('cola', id)
    : visitorHere
      ? () => accessGuest(w, id, detail)
      : kind === 'mesa'
        ? bench
        : () => skiStand(id);
  const y = platform ?? w.dem.get(x, z);
  const pitch =
    visitorHere
      ? (w.dem.get(x + Math.sin(yaw) * 0.74, z - Math.cos(yaw) * 0.74) -
          w.dem.get(x - Math.sin(yaw) * 0.74, z + Math.cos(yaw) * 0.74)) /
        1.48
      : 0;
  w.batches.use(key, make, 14).add(x, y + 0.024, z, yaw, h, h, h, pitch * h, 1, d);
  if (visitorHere) w.stats.visitors++;
}

export function inReach(w, x, z) {
  if (!w.near || !w.camera) return false;
  const p = w.camera.position;
  const range = w.cpu ? 5.5 : w.quality === 2 ? 27 : w.quality === 0 ? 7 : 16;
  return (x - p.x) ** 2 + (z - p.z) ** 2 < range * range && w.clearance < range + 4;
}

// El andén está ligado a la altura de las sillas. El otro extremo de la
// rampa y la cola se apoyan individualmente en la nieve de cada edición.
export function layout(dem, l, a, yaw) {
  const top = a.end,
    n = l.data.seats;
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    center = (top ? -1 : 1) * l.r;
  const local = (u, v) => [a.x + (u + center) * c - s * v, a.z + (u + center) * s + c * v];
  const [x, z] = local(0, 0),
    deck = a.y - (l.freeGrip ? 0.947 : 0) - 3.285;
  const length = top
    ? l.data.name === 'Cogulla'
      ? 6.15
      : 7.45
    : l.data.name === 'Gallinero'
      ? 10.47
      : 8.44;
  const [px, pz] = local(0, length);
  const half = n * 0.2675 + 0.18;
  const base = a.apron
    ? flatY(a) - 0.041
    : Math.min(
        dem.get(px, pz),
        dem.get(px + c * half, pz + s * half),
        dem.get(px - c * half, pz - s * half)
      ) - 0.064;
  // El relieve fino conserva un resalte transversal a la entrada de
  // Gallinero. Apoyar la rampa en su cresta sin alterar las cotas del MDT.
  const start = top ? 0.438 : 2.147;
  let joint = null;
  if (!top && l.data.name === 'Gallinero') {
    const v = 6.911;
    const h = Math.min(
      deck - 0.14,
      Math.max(...[-0.88, -0.43, 0, 0.43, 0.88].map((u) => dem.get(...local(u, v)))) + 0.013
    );
    if (h > deck + ((base - deck) * (v - start)) / (length - start) + 0.112)
      joint = { v, h, point: local(0, v) };
  }
  return {
    x,
    z,
    deck,
    joint,
    c,
    s,
    local,
    center,
    top,
    n,
    px,
    pz,
    base,
    start,
    length,
    width: n * 0.535 + 0.454,
  };
}

export function boarding(w, l, a, yaw, d, moving = false) {
  const g = w.batches;
  const plan = layout(w.dem, l, a, yaw);
  const { x, z, deck, local, top, n, px, pz, base, start, length, width, joint } = plan;
  // Con GPU la nieve es del suelo (taludes.js). Aquí queda la que da sombra,
  // algo hundida para que no se la dé a sí misma.
  const drawn = !!w.banks?.platform(w, l, a, plan, d);
  g.use('anden' + n + top + drawn, () => podium(n, top, drawn), 8).add(x, deck, z, yaw, 1, 1, 1, 0, 1, d);
  const snow = (key, model, x, y, ...rest) =>
    (drawn ? g.cast('sombra-' + key, model, 4) : g.use(key, model, 4)).add(x, y - drawn * 0.12, ...rest);
  snow('nieveAnden' + n + top, () => snowBank(n, top), x, deck, z, yaw, 1, 1, 1, 0, 1, d);
  const join = (x, z, base, length, dy) => {
    snow('nieveRampa' + n + top, () => snowBank(n, top, true), x, base, z, yaw, 1, 1, length, dy, 1, d);
    const plate = g.use('rampa' + top + drawn, () => ramp(top, drawn), 8);
    plate.add(x, base, z, yaw, width, 1, length, dy, 1, d);
  };
  if (joint) {
    join(joint.point[0], joint.point[1], joint.h, joint.v - start, deck - joint.h);
    join(px, pz, base, length - joint.v, joint.h - base);
  } else join(px, pz, base, length - start, deck - base);
  w.stats.platforms++;
  const level = (x, z) => platformSurface(a, plan, x, z, w.dem.get(x, z));
  if (a.apron) {
    snow('explanada', apron, x, flatY(a), z, yaw, 1, 1, 1, 0, 1, d);
    g.use('vallaExplanada', apronRail, 1).add(x, flatY(a), z, yaw, 1, 1, 1, 0, 1, d);
  }
  if (top || d > (w.cpu ? 85 : 218)) return;
  const detailed = w.models && d < (w.cpu ? 17 : 59);
  const gate = detailed
    ? moving
      ? g.use('tornoAbatible', () => foldingReader(w.models.get('torno')), 12)
      : g.use('torno', () => w.models.get('torno'), 12)
    : g.use(moving ? 'lectorAbatible' : 'lector', () => reader(moving), 32);
  // El lector es fijo. Sólo las varillas vuelven a enviarse al cambiar
  // el reloj con la cámara quieta. Hay un lector más que carriles.
  const pass = moving && l.lower;
  if (pass) {
    pass.arms = detailed
      ? g.use('varillaTorno', () => gate.model.arm, 36, true, true)
      : g.use('varillaLector', simpleArm, 36, true, true);
    pass.gates = l.gates ??= new Float64Array(4 * n);
    pass.range = d;
  }
  for (let j = 0; j <= n; j++) {
    const [x, z] = local((j - 0.5 * n) * 0.625, 8.85);
    const y = level(x, z);
    gate.add(x, y, z, yaw, pass ? 0.68 : 1, 1, 1, 0, 1, d);
    if (pass && j < n) {
      pass.gates[j * 4] = x + 0.046 * plan.c;
      pass.gates[j * 4 + 1] = y + 0.759;
      pass.gates[j * 4 + 2] = z + 0.046 * plan.s;
    }
  }
  const edge = n * 0.32 + 0.38;
  for (const side of [-1, 1]) {
    let prev;
    for (let i = 0; i < 5; i++) {
      const k = i === 0 ? 7.84 : 8.93 + 2.49 * (i - 1);
      const [x, z] = local(side * (edge + 0.084 * i), k);
      const y = level(x, z);
      g.use('vallaPoste', marker, 36).add(x, y, z, yaw, 1, 1, 1, 0, 1, d);
      if (prev) {
        const dx = prev.x - x,
          dz = prev.z - z;
        g.use('valla', rail, 36).add(
          x,
          y,
          z,
          Math.atan2(dx, -dz),
          1,
          1,
          Math.hypot(dx, dz),
          prev.y - y,
          1,
          d
        );
      }
      prev = { x, y, z };
    }
  }
  if (d > (w.cpu ? 55 : 139)) return;
  if (moving) return;
  // Se deja libre el eje de la fila. Los figurantes son decorativos y no
  // entran en la simulación del corredor ni en las puertas de cronometraje.
  for (const [u, k, h, turn, number] of [
    [-0.89, 10.36, 1, -0.12, 0],
    [0.58, 10.73, 0.91, 0.05, 1],
    [-0.34, 12.85, 0.94, 0.18, 2],
    [0.645, 13.33, 0.68, -0.085, 3],
    [-0.76, 15.35, 1.04, 0.054, 4],
    [1.21, 15.91, 0.96, -0.13, 5],
  ]) {
    const [x, z] = local(u, k);
    amenity(w, 'persona', x, z, yaw + turn, d, (l.data.id + number) % 8, h, a.apron ? flatY(a) : undefined);
  }
}

// Misma triangulación que la nieve añadida al pie del Sarrau.
function heightOn(mesh, x, z) {
  const v = mesh.v,
    ids = mesh.i;
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i] * 7,
      b = ids[i + 1] * 7,
      c = ids[i + 2] * 7;
    const dx = x - v[a],
      dz = z - v[a + 2],
      bx = v[b] - v[a],
      bz = v[b + 2] - v[a + 2],
      cx = v[c] - v[a],
      cz = v[c + 2] - v[a + 2];
    const det = bx * cz - cx * bz;
    if (Math.abs(det) < 0.00001) continue;
    const u = (dx * cz - dz * cx) / det,
      w = (bx * dz - bz * dx) / det;
    if (u < -0.00001 || w < -0.00001 || u + w > 1.00001) continue;
    return v[a + 1] * (1 - u - w) + v[b + 1] * u + v[c + 1] * w;
  }
  return -Infinity;
}

const slopes = new Map();
let snowShelf;

// Altura de la explanada de Sarrau, en metros sobre su parte llana.
export const shelfHeight = (u, v) => heightOn((snowShelf ??= apron()), u, v);
export function platformSlopes(n, top) {
  const key = n + '-' + top;
  if (!slopes.has(key)) slopes.set(key, [snowBank(n, top), snowBank(n, top, true)]);
  return slopes.get(key);
}

export function platformSurface(a, plan, x, z, ground) {
  const { c, s, deck, width, start, length, base, n, top } = plan;
  const u = (x - plan.x) * c + (z - plan.z) * s,
    v = (z - plan.z) * c - (x - plan.x) * s;
  const pair = platformSlopes(n, top);
  let y = ground;
  if (v < start && v >= -11.7) {
    const rel = Math.abs(u) <= width * 0.5 && v >= -4.808 ? 0 : heightOn(pair[0], u, v);
    y = Math.max(y, deck + rel);
  } else if (v >= start && v <= length) {
    const { joint } = plan;
    const begin = joint && v > joint.v;
    const end = joint && v <= joint.v;
    const t0 = begin ? joint.v : start,
      t1 = end ? joint.v : length;
    const h0 = begin ? joint.h : deck,
      h1 = end ? joint.h : base;
    const t = (v - t1) / (t1 - t0);
    const rel = Math.abs(u) <= width * 0.5 ? 0 : heightOn(pair[1], u, t);
    y = Math.max(y, h1 + (h1 - h0) * t + rel);
  }
  if (a.apron) y = Math.max(y, flatY(a) + shelfHeight(u, v));
  return y;
}
