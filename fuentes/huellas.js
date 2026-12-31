import { clamp, mix, smooth } from './dem.js';

let texture;

// Un cuadrado de 16 metros que encaja también por los bordes. El rojo se
// conserva bit a bit para el ruido de la montaña. En GBA caben las dos
// componentes de la normal y el tono de nieve desplazada por otros esquís.
// Sólo se genera al crear el renderer, nunca al mover al jugador.
export function snowMarks() {
  if (texture) return texture;
  const size = 256,
    count = size * size,
    px = size / 16;
  const rgba = new Uint8Array(4 * count);
  const relief = new Float32Array(count),
    tone = new Float32Array(count);
  let seed = 42736;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const cell = (x, z) => (x & 255) + (z & 255) * size;
  for (let i = 0; i < count; i++) rgba[4 * i] = 256 * random();

  // Roces sueltos de otros cantos: un arañazo corto o un derrape que se abre y
  // desaparece. Los giros encadenados los dibuja el terreno siguiendo la pista
  // (grooming, suelo.glsl). Aquí un arco largo caía en cualquier dirección y,
  // al repetirse cada 16 metros, parecía la rodada de un neumático.
  for (let n = 0; n < 40; n++) {
    const cx = size * random(),
      cz = size * random();
    const angle = n * 2.4 + random() * 0.44,
      dx = Math.cos(angle),
      dz = Math.sin(angle);
    const length = 0.42 + 1.25 * random() ** 1.8,
      bend = 0.05 * (random() - 0.5);
    const drift = n % 3 === 0 ? 0.05 : 0.12 + random() * 0.34;
    // Uno de cada tres apoya los dos esquís.
    const gap = n % 3 === 1 ? 0.13 + random() * 0.07 : 0;
    const force = 0.35 + 0.4 * random();
    const r = Math.ceil((length + 0.9) * px);
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const s = (i * dx + j * dz) / px;
        if (Math.abs(s) > length) continue;
        const t = (j * dx - i * dz) / px - bend * s * s;
        if (t < -0.9 || t > 0.4) continue;
        const k = cell(Math.floor(cx) + i, Math.floor(cz) + j);
        const grit = rgba[4 * k] / 255 - 0.5;
        // El rastro se corta a trozos, donde el canto deja de morder.
        const weight = force * smooth((1 - Math.abs(s) / length) * 1.7 + 0.5 * grit);
        const sweep = drift * smooth(1 - Math.abs(s / length + 0.18));
        const trail = t + 0.03 * grit;
        const track = smooth(1 - Math.abs(Math.abs(trail) - gap) / (0.075 + 0.05 * sweep));
        const lip = trail + gap + 0.071 + sweep;
        const push =
          smooth(1 - Math.abs(lip) / (0.09 + 0.108 * sweep)) * (0.51 + 0.65 * sweep + 0.52 * grit);
        const scrape = smooth((trail + gap + 0.024 + sweep) / 0.15) * smooth((gap + 0.06 - trail) / 0.18);
        const furrow = track * (1 - 0.64 * sweep);
        relief[k] += weight * (0.032 * push - 0.012 * furrow - 0.009 * scrape);
        tone[k] +=
          weight * (0.058 * push - 0.119 * furrow - (0.027 + 0.043 * sweep - 0.048 * grit) * scrape);
      }
    }
  }

  // Los granos se agrupan en terrones con una cara clara y una concavidad
  // en la base. El tamaño se elige en metros para sobrevivir al filtrado.
  for (let n = 0; n < 65; n++) {
    const x = random() * size,
      z = random() * size;
    const amount = 2 + Math.floor(random() * 7);
    for (let b = 0; b < amount; b++) {
      const radius = 0.066 + 0.214 * random() ** 2;
      const r = radius * px,
        cx = Math.floor(x + (random() - 0.5) * 17),
        cz = Math.floor(z + (random() - 0.5) * 10);
      const strength = 0.48 + 0.65 * random();
      const extent = Math.ceil(1.6 * r);
      for (let j = -extent; j <= extent; j++) {
        for (let i = -extent; i <= extent; i++) {
          const k = cell(i + cx, j + cz);
          const d = Math.sqrt(i * i + j * j) / r + 0.39 * (rgba[4 * k] / 255 - 0.5);
          const cap = smooth(1 - d) * strength;
          const base = smooth(1 - Math.abs(d - 0.97) * 1.69) * strength;
          relief[k] += radius * (0.29 * cap - 0.048 * base);
          tone[k] += 0.055 * cap - 0.067 * base;
        }
      }
    }
  }
  const pack = (v) => clamp(Math.round(128 + v * 255), 0, 255);
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const i = cell(x, z);
      rgba[4 * i + 1] = pack((relief[cell(x - 1, z)] - relief[cell(x + 1, z)]) * px * 0.5);
      rgba[4 * i + 2] = pack((relief[cell(x, z - 1)] - relief[cell(x, z + 1)]) * px * 0.5);
      rgba[4 * i + 3] = pack(tone[i] * 2.25);
    }
  texture = rgba;
  return texture;
}

// Promediar el relieve de cada medio metro para el sonido del patín.
// Evita convertir el paso de un único texel en un chasquido.
export function snowTextureSampler() {
  const rgba = snowMarks();
  const roughness = new Float32Array(32 * 32);
  for (let z = 0; z < 256; z++)
    for (let x = 0; x < 256; x++) {
      const k = 4 * (x + z * 256);
      roughness[(x >> 3) + 32 * (z >> 3)] +=
        (Math.abs(rgba[k + 1] - 128) + Math.abs(rgba[k + 2] - 128) + Math.abs(rgba[k + 3] - 128)) /
        (64 * 52);
    }
  const value = (x, z) => roughness[(x & 31) + 32 * (z & 31)];
  const sample = (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z);
    return mix(
      mix(value(i, j), value(i + 1, j), x - i),
      mix(value(i, j + 1), value(i + 1, j + 1), x - i),
      z - j
    );
  };
  return (x, z) => {
    const a = sample(2 * x - 0.5, 2 * z - 0.5);
    const b = sample(
      ((0.676 * x - 0.737 * z) * 32) / 21.7 - 0.5,
      ((0.737 * x + 0.676 * z) * 32) / 21.7 - 0.5
    );
    return Math.min(1, 0.54 * a + 0.46 * b);
  };
}
