// Trazos de la maqueta de carga. El primer vértice ocupa cuatro caracteres y
// los demás dos, con el salto desde el anterior. La herramienta y el juego
// comparten el mismo alfabeto, sin comillas ni signos que deban escaparse.
const alphabet = '!#$%()*+,-./0123456789:;=?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~';
const half = alphabet.length >> 1;

const base = alphabet.length;

export function pack(points) {
  let [x, z] = points[0];
  const far = (n) => alphabet[Math.floor(n / base) + half] + alphabet[n - Math.floor(n / base) * base];
  let text = far(x) + far(z);
  for (const [u, v] of points.slice(1)) {
    // Un salto largo se reparte en varios vértices alineados.
    const n = Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - z)) / half);
    for (let i = n; i > 0; i--) {
      const a = Math.round((u - x) / i),
        b = Math.round((v - z) / i);
      text += alphabet[a + half] + alphabet[b + half];
      x += a;
      z += b;
    }
  }
  return text;
}

export function unpack(text) {
  const at = (i) => alphabet.indexOf(text[i]);
  let x = (at(0) - half) * base + at(1),
    z = (at(2) - half) * base + at(3);
  const points = [[x, z]];
  for (let i = 4; i < text.length; i += 2) points.push([(x += at(i) - half), (z += at(i + 1) - half)]);
  return points;
}

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

// La misma proyección que la cámara del juego, escrita como matriz de CSS.
// Lleva a la pantalla un punto de la maqueta: este y sur en unidades de papel
// desde el centro del disco y la cota también en unidades. `x`, `y`, `z` es el
// punto que mira la cámara, en metros, y `r` la distancia hasta él.
export function lens({ center, unit }, { x, y, z, yaw, pitch, r, focal, cx, cy }) {
  const sy = Math.sin(yaw),
    ny = Math.cos(yaw),
    sp = Math.sin(pitch),
    cp = Math.cos(pitch);
  const forward = [sy * cp, sp, -ny * cp],
    right = [ny, 0, sy],
    up = [-sy * sp, cp, ny * sp];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const column = (v, depth) => {
    const d = dot(forward, v);
    return [cx * d + focal * dot(right, v), cy * d - focal * dot(up, v), depth, d].map((n) => n / r);
  };
  const origin = [center[0] - x, -y, center[1] - z].map((d, i) => d + forward[i] * r);
  return [
    ...column([unit, 0, 0], 0),
    ...column([0, 0, unit], 0),
    ...column([0, unit, 0], 0),
    ...column(origin, focal * r),
  ];
}

// Encuadre de la maqueta. En vertical se corta por los lados para que las
// láminas se lean también en un teléfono.
export function still({ center, radius, floor, step }, w, h, yaw) {
  const tall = w < h * 1.1;
  const size = tall ? Math.min(w * 1.3, h * 0.7) : Math.min(w * 0.6, h * 0.99);
  const focal = h * 2.1;
  // En horizontal, la cota y el aviso ocupan una columna a la izquierda.
  const column = clamp(w * 0.042, 20, 118) + 14.5 * clamp(h * 0.018, 14, 18);
  return {
    x: center[0],
    y: floor + step * 7,
    z: center[1],
    yaw,
    pitch: -0.56,
    r: (focal * 2 * radius) / size,
    focal,
    cx: tall ? w / 2 : Math.max(w / 2, Math.min(column + size * 0.46, w - size / 2)),
    cy: h * (tall ? 0.53 : 0.58),
  };
}

// Entre dos cámaras se gira por el lado corto y se acerca a ritmo constante.
export function travel(a, b, t) {
  const k = ease(clamp(t, 0, 1));
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  const view = { yaw: a.yaw + turn * k };
  for (const key of ['x', 'y', 'z', 'pitch', 'cx', 'cy']) view[key] = mix(a[key], b[key], k);
  for (const key of ['r', 'focal']) view[key] = a[key] * (b[key] / a[key]) ** k;
  return view;
}
