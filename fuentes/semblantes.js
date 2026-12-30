// Cabezas de quien descansa: cara al aire, gafas de sol y gorro o casco sin
// máscara. Mismo origen y mismo frente (-Z) que el casco de esquiar.
const skins = [0xdca27b, 0xe7b08c, 0xc98d66, 0xeab996, 0xa8704d, 0xd79c74, 0xe2aa84];
const hairs = [0x2a1c14, 0x54361f, 0x1b1512, 0x8f6a3c, 0x7d7a76, 0x3b2618];
const frames = [0x16181d, 0xe9e6de, 0x5b2f1c];
const lips = 0xa75a4c;

// Triángulos sueltos de la nariz, simétricos y con el tabique a la vista.
function nose(a, skin) {
  const bridge = [0, -0.006, -0.111],
    tip = [0, -0.054, -0.138],
    base = [0, -0.066, -0.113];
  for (const s of [-1, 1]) {
    const wing = [0.018 * s, -0.062, -0.106];
    const [p, q] = s < 0 ? [wing, tip] : [tip, wing];
    a.face(bridge, q, p, null, skin, s < 0 ? 0.95 : 1, 0.06);
    a.face(tip, ...(s < 0 ? [wing, base] : [base, wing]), null, skin, 0.8, 0.06);
  }
}

function sunglasses(a, color) {
  const N = 14,
    top = [];
  for (let i = 0; i <= N; i++) {
    const s = (2 * i) / N - 1,
      t = 1.06 * s,
      sn = Math.sin(t),
      cs = Math.cos(t);
    const x = 0.0835 * sn,
      z = -0.015 - 0.106 * cs;
    const high = 0.01 - 0.007 * s * s,
      low = -0.037 + 0.021 * Math.max(0, 1 - Math.abs(s) * 4.2) + 0.016 * s ** 4;
    const lean = { x: sn, y: 0, z: -cs };
    const k = a.pt([x, low, z + 0.004], { ...lean, y: -0.22 }, 0x317ba6, 1, -1);
    a.pt([x, high, z], { ...lean, y: 0.24 }, 0x317ba6, 1, -1);
    if (i) a.quad(k - 2, k - 1, k + 1, k);
    top.push([1.015 * x, high + 0.001, z - 0.0015]);
  }
  a.strip(top, 0.0036, color, 0.24);
  for (const s of [-1, 1]) a.strip([[0.076 * s, 0.002, -0.066], [0.087 * s, 0, 0.035]], 0.0034, color, 0.24);
}

// Punto grueso con vuelta. Por delante sube sobre las cejas.
function beanie(a, wool, band, pompom) {
  a.rings(
    [
      [-0.041, 0.083, 0.102, band, 0.002],
      [-0.038, 0.092, 0.113, band, 0.001],
      [0.012, 0.094, 0.115, band],
      [0.017, 0.088, 0.108, band],
      [0.02, 0.089, 0.109, wool, 0.001],
      [0.066, 0.087, 0.106, wool, 0.004],
      [0.1, 0.071, 0.087, wool, 0.009],
      [0.122, 0.046, 0.057, wool, 0.014],
      [0.132, 0.015, 0.019, wool, 0.017],
    ],
    20,
    0,
    (p, x, z, row) => {
      if (row < 5) p[1] += 0.052 * Math.max(0, -z) ** 1.5;
    }
  );
  if (pompom)
    a.rings(
      [
        [0.126, 0.012, 0.012, band, 0.017],
        [0.137, 0.028, 0.028, band, 0.017],
        [0.155, 0.034, 0.034, band, 0.017],
        [0.173, 0.027, 0.027, band, 0.017],
        [0.184, 0.008, 0.008, band, 0.017],
      ],
      9
    );
}

export function restingHead(a, n, style, crown) {
  const skin = skins[(n * 3) % skins.length],
    hair = hairs[(n * 5 + 1) % hairs.length];
  const beard = n % 4 === 1,
    mane = n % 4 === 2 || n % 7 === 4;
  a.rings(
    [
      [-0.139, 0.03, 0.034, skin, -0.052, 0.78],
      [-0.131, 0.045, 0.055, skin, -0.044, 0.88],
      [-0.111, 0.059, 0.075, skin, -0.033, 0.96],
      [-0.093, 0.0655, 0.084, skin, -0.027],
      [-0.087, 0.067, 0.087, skin, -0.0265],
      [-0.079, 0.069, 0.0865, skin, -0.025],
      [-0.05, 0.074, 0.092, skin, -0.02],
      [-0.012, 0.078, 0.096, skin, -0.016, 0.97],
      [0.032, 0.08, 0.099, skin, -0.012, 0.86],
      [0.07, 0.076, 0.094, skin, -0.009, 0.8],
    ],
    20,
    0.06,
    (p, x, z, row) => {
      // Pómulos y mentón, sin pasar de una forma suave.
      if (z < -0.5 && row > 4 && row < 8) p[2] += 0.004 * Math.abs(x);
      if (z > 0.3 || (Math.abs(x) > 0.93 && row > 6)) return hair;
      if (row === 4 && z < 0 && Math.abs(x) < 0.27) return beard ? 0x8b4a3e : lips;
      if (beard && row < 6 && z < 0.4 && !(row === 5 && Math.abs(x) < 0.1)) return hair;
    }
  );
  nose(a, skin);
  sunglasses(a, frames[n % frames.length]);
  if (mane)
    a.rings(
      [
        [-0.205, 0.028, 0.017, hair, 0.075, 0.8],
        [-0.17, 0.058, 0.027, hair, 0.07, 0.9],
        [-0.09, 0.075, 0.038, hair, 0.058],
        [-0.01, 0.078, 0.046, hair, 0.045],
      ],
      12,
      0.08
    );
  if (n % 3 === 0) crown(a);
  else beanie(a, n % 2 ? style.coat : style.shoulder, n % 2 ? style.shoulder : style.trim, n % 5 !== 1);
  return a.done();
}
