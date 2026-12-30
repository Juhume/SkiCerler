// Piezas rígidas y secciones de las prendas del esquiador. Se construyen
// una vez en metros. Sólo las bases de los huesos cambian en cada fotograma.
import { Vector3 } from 'three';
import { clothes } from './vestuario.js';
import { mix, smooth } from './dem.js';
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const black = 0x101923,
  ink = 0x192c43,
  deep = 0x0d1b2c,
  navy = 0x294760,
  carbon = 0x2d3b49,
  petrol = 0x416478,
  grey = 0x7d919e,
  steel = 0xcad4d7,
  ivory = 0xfcf9ee,
  ember = 0xf3421b,
  vivid = 0xff5924,
  red = 0xc82f18,
  rust = 0x932314,
  gold = 0xffab29;
const tau = Math.PI * 2;
const light = (x) => Math.min(1.33, Math.max(0.49, x));
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Horizonte de la ladera visto desde las gafas. Una banda de 128 azimuts
// basta para una lente de 29 cm. Se calcula sólo al mirar de cerca al casco.
function skyline(b, head) {
  const o = head.clone().applyMatrix4(b.transform);
  if (b.appearance || !b.survey || !b.photograph) return null;
  if (b.skyEye && b.skyEye.distanceToSquared(o) < 0.16 && b.ridge) return b.ridge;
  const profile = (b.ridge ??= new Float32Array(129));
  b.skyEye = o;
  for (let i = 0; i < 128; i++) {
    const sn = Math.sin((i * tau) / 128),
      cs = Math.cos((i * tau) / 128);
    let rise = -1;
    for (let d = 3; d < 14400; d *= 1.285) {
      rise = Math.max(rise, (b.survey.base(o.x + sn * d, o.z - cs * d) - o.y) / d);
    }
    profile[i] = rise;
  }
  profile[128] = profile[0];
  return profile;
}

function lens(out, k, mat, x, y, z, profile, cosine, lighting, lit, filter) {
  // Reflejar la dirección del observador, no la normal del casco. El tono
  // cambia con el ángulo de incidencia en el tratamiento multicapa.
  const dx = mat[0] * x + mat[4] * y + mat[8] * z;
  const dy = mat[1] * x + mat[5] * y + mat[9] * z;
  const dz = mat[2] * x + mat[6] * y + mat[10] * z;
  let horizon = 0.105;
  if (profile) {
    const az = ((Math.atan2(dx, -dz) / tau + 1) * 128) % 128;
    const a = Math.floor(az);
    horizon = mix(profile[a], profile[a + 1], az - a);
  }
  const altitude = dy - Math.hypot(dx, dz) * horizon;
  const sky = smooth((altitude + 0.04) / 0.097);
  const fire = smooth((dy + 0.42) / 0.92);
  const ice = smooth((dy + 0.801) / 0.997);
  const sun = lighting.sun;
  const reflected = Math.max(0, sun.x * dx + sun.y * dy + sun.z * dz);
  const rim = (1 - cosine) ** 3;
  const flash = (0.51 * reflected ** 38 + 1.65 * reflected ** 265) * (1 - 0.96 * lighting.cloudy) * lit;
  const glow = 0.171 * Math.exp(-altitude * altitude * 113);
  let red = mix(0.046 + 0.227 * ice, 1 - 0.48 * fire, sky);
  let green = mix(0.223 + 0.472 * ice, 0.521 - 0.418 * fire, sky);
  let blue = mix(0.323 + 0.629 * ice, 0.151 + 0.062 * fire, sky);
  if (filter < 0) [red, green, blue] = [blue, 0.84 * green + 0.084, 0.161 * blue + 0.416 * red];
  if (filter > 0)
    [red, green, blue] = [0.675 * blue + 0.218 * red, 0.552 * green, 0.899 * blue + 0.257 * red];
  out[k + 3] = mix(red, 0.31, rim) + flash + glow;
  out[k + 4] = mix(green, 0.636, rim) + flash * 0.88 + glow;
  out[k + 5] = mix(blue, 0.86, rim) + flash * 0.71 + glow * 0.84;
  out[k + 6] = 1;
}

class Garment {
  constructor(paint) {
    this.paint = paint;
    this.vertices = [];
    this.index = [];
    this.count = 0;
  }
  pt([x, y, z], normal, col, ao = 1, gloss = 0) {
    if (this.paint) col = this.paint(col, x, y, z);
    this.vertices.push(
      x,
      y,
      z,
      normal.x,
      normal.y,
      normal.z,
      ((col >> 16) * ao) / 255,
      (((col >> 8) & 255) * ao) / 255,
      ((col & 255) * ao) / 255,
      gloss
    );
    return this.count++;
  }
  quad(a, b, c, d) {
    this.index.push(a, b, c, c, d, a);
  }
  face(a, b, c, d, col, ao = 1, gloss = 0) {
    const n = sub(b, a).cross(sub(c, a)).normalize();
    const k = this.pt(a, n, col, ao, gloss);
    this.pt(b, n, col, ao, gloss);
    this.pt(c, n, col, ao, gloss);
    if (d) {
      this.pt(d, n, col, ao, gloss);
      this.quad(k, k + 1, k + 2, k + 3);
    } else this.index.push(k, k + 1, k + 2);
  }
  slab(x, y, z, w, h, d, col, gloss = 0) {
    const a = x - w / 2,
      b = x + w / 2,
      i = y - h / 2,
      j = y + h / 2,
      k = z - d / 2,
      l = z + d / 2;
    this.face([a, i, l], [b, i, l], [b, j, l], [a, j, l], col, 1, gloss);
    this.face([a, i, k], [a, i, l], [a, j, l], [a, j, k], col, 1, gloss);
    this.face([b, i, l], [b, i, k], [b, j, k], [b, j, l], col, 1, gloss);
    this.face([b, i, k], [a, i, k], [a, j, k], [b, j, k], col, 1, gloss);
    this.face([a, j, k], [a, j, l], [b, j, l], [b, j, k], col, 1, gloss);
    this.face([b, i, k], [b, i, l], [a, i, l], [a, i, k], col, 0.88, gloss);
  }
  // y, semiancho, fondo, tejido, desplazamiento longitudinal, luz, lateral.
  rings(rows, n = 16, gloss = 0.02, shape) {
    const start = this.count;
    for (let j = 0; j < rows.length; j++) {
      const [y, w, d, c, z = 0, ao = 1, x = 0] = rows[j];
      const a = rows[Math.max(j - 1, 0)],
        b = rows[Math.min(rows.length - 1, j + 1)];
      const height = Math.max(0.002, b[0] - a[0]);
      for (let i = 0; i < n; i++) {
        const t = (tau * i) / n,
          cs = Math.cos(t),
          sn = Math.sin(t);
        const slope = (cs * cs * (a[1] - b[1]) + sn * sn * (a[2] - b[2])) / height;
        const normal = V(
          cs,
          Math.min(gloss > 0.18 ? 5 : 0.86, Math.max(-0.74, slope)),
          sn * Math.min(1.74, w / d)
        ).normalize();
        const p = [x + w * cs, y, z + d * sn];
        const tone = shape ? shape(p, cs, sn, j, c) : c;
        const k = this.pt(p, normal, tone ?? c, ao, gloss);
        if (j) {
          const o = k + (i === n - 1 ? 1 - n : 1);
          this.quad(k - n, k, o, o - n);
        }
      }
    }
    const last = this.count - n;
    for (let i = 1; i < n - 1; i++)
      this.index.push(start, start + i, start + i + 1, last, last + i + 1, last + i);
  }
  strip(points, r, col, gloss = 0, n = 4) {
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j],
        u = sub(b, a).normalize();
      const x = V()
          .crossVectors(u, Math.abs(u.z) > 0.95 ? V(0, 1, 0) : V(0, 0, 1))
          .normalize(),
        z = V().crossVectors(u, x);
      const p = this.count;
      for (let i = 0; i < n; i++) {
        const normal = V()
          .addScaledVector(x, Math.cos((i * tau) / n))
          .addScaledVector(z, Math.sin((i * tau) / n));
        for (const q of [a, b])
          this.pt([q[0] + r * normal.x, q[1] + r * normal.y, q[2] + r * normal.z], normal, col, 1, gloss);
        const k = p + 2 * i,
          o = p + ((2 * (i + 1)) % (n * 2));
        this.quad(k, k + 1, o + 1, o);
      }
    }
  }
  // Marca de montaña bordada. Orientada hacia la espalda o hacia la cámara.
  peaks(x, y, z, w, color = ivory) {
    const p = (u, v) => [x + u * w, y + v * Math.abs(w), z];
    this.face(p(-0.51, -0.244), p(-0.05, 0.31), p(0.049, 0.113), p(-0.074, 0.005), color, 1.08);
    this.face(p(-0.51, -0.244), p(-0.071, 0.014), p(-0.279, -0.244), null, color, 1.08);
    this.face(p(-0.17, -0.244), p(0.23, 0.243), p(0.48, -0.244), p(0.26, -0.244), color, 1.08);
  }
  lod() {
    this.coarse = [this.count, this.index.length];
  }
  done() {
    this.vertices = new Float32Array(this.vertices);
    this.index = new Uint16Array(this.index);
    this.coarse ??= [this.count, this.index.length];
    return this;
  }
  // Las normales se iluminan en coordenadas del segmento. Se aprovecha la
  // matriz global del esquiador también en el camino sin aceleración gráfica.
  apply(b, p, right, up, back, sign = 1, scale = 1) {
    if (b.rigging) return b.rigging.place(b, this, p, right, up, back, sign, scale);
    const ax = sign * right.x,
      ay = sign * right.y,
      az = sign * right.z;
    const ux = up.x * scale,
      uy = up.y * scale,
      uz = up.z * scale;
    const lx = b.light.dot(right) * sign,
      ly = b.light.dot(up),
      lz = b.light.dot(back);
    const a = this.vertices;
    const compact = b.ghost || b.compact;
    const n = compact ? this.coarse[0] : this.count;
    const j = compact ? this.coarse[1] : this.index.length;
    const first = b.n,
      base = b.j;
    const out = b.data,
      mat = b.transform.elements;
    const material = b.appearance;
    const { sky: fill, key, cloudy } = b.lighting;
    const sunlit = b.exposure ?? 1;
    const v = b.eye;
    const vx = v.dot(right) * sign,
      vy = v.dot(up),
      vz = v.dot(back);
    for (let k = 0; k < n; k++) {
      const i = k * 10,
        x = a[i],
        y = a[i + 1],
        z = a[i + 2];
      const u = p.x + ax * x + ux * y + back.x * z,
        h = p.y + ay * x + uy * y + back.y * z,
        t = p.z + az * x + uz * y + back.z * z;
      const o = (first + k) * 7;
      out[o] = mat[0] * u + mat[4] * h + mat[8] * t + mat[12];
      out[o + 1] = mat[1] * u + mat[5] * h + mat[9] * t + mat[13];
      out[o + 2] = mat[2] * u + mat[6] * h + mat[10] * t + mat[14];
      const X = a[i + 3],
        Y = a[i + 4],
        Z = a[i + 5];
      if (material) {
        // Normal en el mundo y punto en el patrón original de cada prenda.
        // Al flexionar la rodilla la trama acompaña a la pernera.
        const nx = ax * X + up.x * Y + back.x * Z;
        const ny = ay * X + up.y * Y + back.y * Z;
        const nz = az * X + up.z * Y + back.z * Z;
        material[o] = mat[0] * nx + mat[4] * ny + mat[8] * nz;
        material[o + 1] = mat[1] * nx + mat[5] * ny + mat[9] * nz;
        material[o + 2] = mat[2] * nx + mat[6] * ny + mat[10] * nz;
        material[o + 3] = a[i + 9] < 0 ? -1 + 0.259 * (b.filter || 0) : a[i + 9];
        material[o + 4] = x;
        material[o + 5] = y;
        material[o + 6] = z;
        out[o + 3] = a[i + 6];
        out[o + 4] = a[i + 7];
        out[o + 5] = a[i + 8];
        out[o + 6] = 1;
        continue;
      }
      const d = X * lx + Y * ly + Z * lz;
      const direct = Math.max(0, d);
      const sky = 0.081 * (X * ay + Y * up.y + Z * back.y);
      const l = light(0.798 + 0.092 * d + 0.317 * direct + sky);
      if (b.ghost) {
        out[o + 3] = 0.1 * l;
        out[o + 4] = 0.72 * l;
        out[o + 5] = 0.94 * l;
        out[o + 6] = 0.37;
      } else if (a[i + 9] < 0) {
        const dot = X * vx + Y * vy + Z * vz;
        const rx = 2 * dot * X - vx,
          ry = 2 * dot * Y - vy,
          rz = 2 * dot * Z - vz;
        lens(
          out,
          o,
          mat,
          ax * rx + up.x * ry + back.x * rz,
          ay * rx + up.y * ry + back.y * rz,
          az * rx + up.z * ry + back.z * rz,
          b.profile,
          Math.abs(dot),
          b.lighting,
          b.exposure ?? 1,
          b.filter
        );
      } else {
        const f = 1 - Math.abs(X * vx + Y * vy + Z * vz);
        const power = direct * direct * direct * direct;
        const spec = a[i + 9] * (f * f * f * 0.44 + power * power * 0.54 * sunlit * (1 - cloudy));
        const sun = (0.078 + 0.96 * direct) * sunlit;
        const bounce = 0.324 - 2.82 * sky;
        const dome = 1.008 + 3.46 * sky;
        out[o + 3] = a[i + 6] * Math.sqrt(fill[0] * dome + bounce + key[0] * sun) + spec;
        out[o + 4] = a[i + 7] * Math.sqrt(fill[1] * dome + bounce + key[1] * sun) + spec;
        out[o + 5] = a[i + 8] * Math.sqrt(fill[2] * dome + bounce + key[2] * sun) + spec * 1.08;
        out[o + 6] = 1;
      }
    }
    for (let k = 0; k < j; k++) b.index[base + k] = first + this.index[k];
    b.n += n;
    b.j += j;
  }
}

// El bajo, el refuerzo de los costados y el canesú comparten el contorno
// para que al agacharse no se abra un hueco entre el pantalón y la chaqueta.
// Las variantes se confeccionan una vez. Sólo se cambian tejidos concretos.
// Los brillos de las lentes, los guantes, las fijaciones y la chapa de las
// botas conservan su propio material con independencia del color del anorak.
function shade(col, k) {
  const byte = (v) => Math.min(255, Math.round(v * k));
  return (byte(col >> 16) << 16) | (byte((col >> 8) & 255) << 8) | byte(col & 255);
}

function cloth(style, shoulder) {
  if (!style) return null;
  return (c, x, y) => {
    if (c === ivory) return style.trim;
    if (c !== ember && c !== red && c !== vivid && c !== rust) return c;
    const base = y > shoulder ? style.shoulder : style.coat;
    return shade(base, c === rust ? 0.66 : c === red ? 0.86 : c === vivid ? 1.055 : 1);
  };
}

function baffles(a) {
  // El cosido de un chaquetón hunde el tejido entre dos cámaras de
  // relleno. Las normales de cada fila siguen también este relieve.
  const profile = [
    [0.002, 0.204, 0.16],
    [0.08, 0.187, 0.15],
    [0.159, 0.179, 0.137],
    [0.244, 0.182, 0.145],
    [0.324, 0.203, 0.15],
    [0.391, 0.215, 0.156],
    [0.454, 0.222, 0.143],
    [0.516, 0.214, 0.132],
    [0.571, 0.13, 0.115],
  ];
  const rows = [[-0.012, 0.193, 0.155, deep]];
  for (let i = 1; i < profile.length; i++) {
    const [y0, w0, d0] = profile[i - 1];
    const [y1, w1, d1] = profile[i];
    for (const [t, p] of [
      [0, 0],
      [0.12, 0.008],
      [0.46, 0.014],
      [0.875, 0.0075],
    ]) {
      rows.push([
        mix(y0, y1, t),
        mix(w0, w1, t) + p,
        mix(d0, d1, t) + p,
        t === 0 ? red : ember,
        0,
        t === 0 ? 0.84 : 1,
      ]);
    }
  }
  rows.push([...profile.at(-1), deep]);
  a.rings(rows, 20, 0.058, (p, x, z, i, c) => {
    p[1] += 0.012 * Math.sin(2.94 * x + z + 0.072 * i) - Math.max(0, z) * Math.max(0, 0.05 - p[1] * 0.55);
    return Math.abs(z) < 0.27 && i < 24 ? ink : c;
  });
}

function panel(a, s) {
  // Costuras sobre el canesú y las pinzas laterales de la espalda.
  const line = (f) => f.map(([x, y, z]) => [x * s, y, z]);
  a.strip(
    line([
      [0, 0.364, 0.163],
      [0.052, 0.363, 0.158],
      [0.103, 0.369, 0.143],
      [0.144, 0.384, 0.123],
      [0.172, 0.415, 0.101],
    ]),
    0.0028,
    red
  );
  a.strip(
    line([
      [0.111, 0.054, 0.141],
      [0.106, 0.114, 0.123],
      [0.109, 0.15, 0.114],
      [0.111, 0.231, 0.117],
      [0.119, 0.329, 0.128],
      [0.144, 0.387, 0.123],
    ]),
    0.0039,
    red
  );
  a.strip(
    line([
      [0.107, 0.398, -0.133],
      [0.097, 0.444, -0.138],
      [0.082, 0.498, -0.132],
    ]),
    0.0058,
    ink
  );
  a.slab(0.083 * s, 0.49, -0.139, 0.009, 0.03, 0.009, steel);
  a.strip(
    line([
      [0.143, 0.433, 0.12],
      [0.172, 0.416, 0.101],
      [0.209, 0.403, 0.054],
      [0.225, 0.414, 0],
      [0.212, 0.421, -0.051],
    ]),
    0.0038,
    red
  );
}

function shell(style, pack = true) {
  const a = new Garment(cloth(style, 0.399));
  a.rings(
    [
      [-0.099, 0.164, 0.125, ink, 0.012, 0.74],
      [-0.045, 0.186, 0.142, ink, 0.012],
      [0.068, 0.165, 0.136, navy],
      [0.123, 0.133, 0.123, deep],
    ],
    20
  );
  if (style?.quilt) baffles(a);
  else
    a.rings(
      [
        [-0.012, 0.197, 0.159, deep, 0.001, 0.85],
        [0.001, 0.206, 0.164, red, 0.003],
        [0.014, 0.204, 0.161, ember, 0.005],
        [0.028, 0.19, 0.153, red, 0.009, 0.9],
        [0.049, 0.201, 0.161, ember, 0.008],
        [0.074, 0.192, 0.15, vivid, 0.009],
        [0.107, 0.181, 0.137, red, 0.007, 0.84],
        [0.117, 0.181, 0.143, ember, 0.006, 0.98],
        [0.145, 0.179, 0.137, ember, 0],
        [0.23, 0.177, 0.142, ember, 0.001],
        [0.318, 0.199, 0.155, vivid, 0.002],
        [0.352, 0.204, 0.153, ember, 0.003],
        [0.375, 0.21, 0.157, ivory, 0.005],
        [0.395, 0.216, 0.158, ivory, 0.005],
        [0.404, 0.219, 0.154, red, 0.005],
        [0.465, 0.229, 0.145, vivid, 0.003],
        [0.516, 0.216, 0.132, ember],
        [0.553, 0.172, 0.12, red],
        [0.58, 0.106, 0.101, ink],
      ],
      24,
      0.021,
      (p, x, z, i, col) => {
        if (i < 5) p[1] += (1 - i * 0.2) * (0.032 * Math.max(0, -z) - 0.055 * Math.max(0, z));
        if (i > 2 && i < 10) p[1] += 0.008 * Math.sin(x * 3 + z * 2 + i * 0.49);
        if (i < 11 && Math.abs(z) < 0.31) return i === 8 ? petrol : ink;
        if (i < 16 && Math.abs(x) < 0.1 && z < 0) return red;
        return col;
      }
    );
  if (pack) {
    // Mochila técnica estrecha, con costura perimetral y bolsillo exterior.
    a.rings(
      [
        [0.082, 0.072, 0.026, deep, 0.148, 0.64],
        [0.096, 0.11, 0.053, deep, 0.153],
        [0.123, 0.132, 0.068, ink, 0.16],
        [0.208, 0.133, 0.077, ink, 0.163],
        [0.386, 0.142, 0.074, ink, 0.158],
        [0.45, 0.124, 0.063, navy, 0.154],
        [0.48, 0.081, 0.05, deep, 0.155],
        [0.49, 0.044, 0.032, deep, 0.155],
      ],
      16,
      0.055
    );
    a.rings(
      [
        [0.145, 0.086, 0.016, deep, 0.229, 0.8],
        [0.168, 0.108, 0.031, carbon, 0.225],
        [0.279, 0.116, 0.039, navy, 0.218],
        [0.32, 0.114, 0.036, petrol, 0.221],
        [0.331, 0.112, 0.033, carbon, 0.222],
        [0.354, 0.096, 0.037, navy, 0.214],
        [0.411, 0.073, 0.02, navy, 0.214],
      ],
      14,
      0.045
    );
  }
  // Capucha recogida, acolchada por encima de los tirantes.
  a.rings(
    [
      [0.418, 0.058, 0.031, rust, 0.176],
      [0.456, 0.117, 0.077, red, 0.146],
      [0.504, 0.15, 0.088, ember, 0.124],
      [0.559, 0.147, 0.115, vivid, 0.074],
      [0.586, 0.137, 0.111, red, 0.066],
      [0.596, 0.118, 0.098, deep, 0.064],
    ],
    18,
    0.023
  );
  if (pack) a.peaks(0, 0.375, 0.254, 0.105);
  a.lod();
  for (const s of [-1, 1]) {
    const f = (x, y, z) => [x * s, y, z];
    if (!pack) panel(a, s);
    else {
      a.strip(
        [
          f(0.089, 0.12, 0.204),
          f(0.121, 0.15, 0.209),
          f(0.129, 0.39, 0.2),
          f(0.1, 0.449, 0.201),
          f(0.06, 0.466, 0.206),
        ],
        0.0066,
        grey,
        0.1
      );
      a.strip([f(0.076, 0.19, 0.252), f(0.008, 0.23, 0.265), f(0.084, 0.276, 0.25)], 0.0046, steel, 0.16);
      a.strip(
        [
          f(0.106, 0.133, 0.166),
          f(0.16, 0.149, 0.106),
          f(0.186, 0.153, 0),
          f(0.154, 0.136, -0.092),
          f(0.1, 0.112, -0.124),
        ],
        0.019,
        deep
      );
      a.strip(
        [
          f(0.118, 0.387, 0.162),
          f(0.164, 0.454, 0.12),
          f(0.161, 0.534, 0.077),
          f(0.15, 0.55, -0.03),
          f(0.139, 0.501, -0.108),
          f(0.147, 0.409, -0.119),
          f(0.168, 0.286, -0.091),
          f(0.17, 0.18, -0.045),
        ],
        0.027,
        ink,
        0.045,
        7
      );
      a.strip([f(0.113, 0.364, -0.134), f(0.129, 0.427, -0.142), f(0.126, 0.489, -0.124)], 0.0052, grey);
    }
    a.strip([f(0.075, 0.082, -0.14), f(0.14, 0.226, -0.09)], 0.0054, deep);
    a.slab(0.132 * s, 0.206, -0.103, 0.012, 0.041, 0.013, black);
    a.slab(0.127 * s, 0.225, -0.113, 0.009, 0.021, 0.015, ivory);
    if (pack) {
      a.slab(0.089 * s, 0.186, 0.252, 0.023, 0.02, 0.014, ember);
      a.slab(0.096 * s, 0.273, 0.247, 0.023, 0.02, 0.014, ember);
      a.slab(0.112 * s, 0.322, 0.232, 0.021, 0.012, 0.014, steel);
    }
    a.strip([f(0.113, 0.477, 0.194), f(0.119, 0.519, 0.185), f(0.061, 0.55, 0.183)], 0.0037, red);
  }
  if (pack) {
    a.strip(
      [
        [-0.1, 0.328, 0.241],
        [0, 0.338, 0.26],
        [0.1, 0.328, 0.241],
      ],
      0.0048,
      deep
    );
    a.slab(0.067, 0.321, 0.259, 0.011, 0.036, 0.01, gold);
  }
  a.strip(
    [
      [0, 0.032, -0.165],
      [0, 0.058, -0.158],
      [0, 0.142, -0.142],
      [0, 0.339, -0.157],
      [0, 0.449, -0.153],
      [0, 0.557, -0.124],
    ],
    0.006,
    black
  );
  a.slab(0, 0.039, -0.166, 0.021, 0.022, 0.008, carbon);
  if (pack) {
    a.slab(0, 0.4, -0.157, 0.19, 0.024, 0.021, ink);
    a.slab(0.023, 0.4, -0.171, 0.051, 0.041, 0.013, grey, 0.16);
    a.slab(0.023, 0.4, -0.178, 0.029, 0.026, 0.008, black);
  }
  a.slab(0.02, 0.488, -0.161, 0.012, 0.047, 0.009, steel);
  a.peaks(-0.069, 0.449, -0.154, -0.065);
  return a.done();
}

function leg(top, style) {
  const a = new Garment(
    style
      ? (c) =>
          c === navy
            ? style.pants
            : c === ink
              ? shade(style.pants, 0.815)
              : c === petrol
                ? shade(style.pants, 1.14)
                : c
      : null
  );
  if (top) {
    a.rings(
      [
        [-0.045, 0.068, 0.071, navy, -0.006, 0.84],
        [0.002, 0.08, 0.096, ink, -0.006],
        [0.042, 0.084, 0.093, navy],
        [0.052, 0.08, 0.085, ink, 0, 0.81],
        [0.073, 0.091, 0.095, navy],
        [0.095, 0.087, 0.099, ink],
        [0.151, 0.092, 0.102, navy],
        [0.258, 0.102, 0.117, ink],
        [0.352, 0.103, 0.119, ink, 0, 0.83],
        [0.414, 0.108, 0.121, ink, 0.006],
        [0.493, 0.093, 0.113, deep, 0.01],
      ],
      14,
      0.025,
      (p, x, z, i) => (x > 0.84 && i > 4 ? carbon : undefined)
    );
    a.lod();
    a.strip(
      [
        [0.089, 0.099, 0],
        [0.102, 0.242, 0.007],
        [0.108, 0.397, 0],
      ],
      0.0045,
      grey
    );
    a.slab(0.103, 0.263, -0.019, 0.009, 0.129, 0.072, ink);
    a.slab(0.109, 0.313, -0.018, 0.005, 0.014, 0.073, black);
    a.slab(0.112, 0.304, -0.032, 0.004, 0.027, 0.008, vivid);
  } else {
    a.rings(
      [
        [0.074, 0.087, 0.092, deep],
        [0.085, 0.087, 0.091, black],
        [0.089, 0.088, 0.091, steel],
        [0.098, 0.094, 0.097, ink],
        [0.147, 0.096, 0.095, navy],
        [0.167, 0.089, 0.091, ink, 0, 0.83],
        [0.178, 0.098, 0.096, navy],
        [0.22, 0.086, 0.087, ink],
        [0.293, 0.08, 0.085, navy],
        [0.347, 0.087, 0.09, ink, 0, 0.87],
        [0.358, 0.085, 0.092, navy],
        [0.38, 0.077, 0.081, ink, 0, 0.79],
        [0.401, 0.081, 0.092, navy, -0.004],
        [0.455, 0.08, 0.095, ink, -0.006],
        [0.493, 0.062, 0.07, ink, -0.002],
      ],
      14,
      0.036,
      (p, x, z, i) => {
        if (i > 3 && i < 13) p[1] += 0.009 * (i < 9 ? -x : z);
        if (i < 6 && x < -0.65) return black;
        if (i > 8 && z < -0.65) return carbon;
      }
    );
    a.lod();
    a.strip(
      [
        [0.091, 0.119, 0],
        [0.099, 0.168, 0.002],
        [0.089, 0.214, 0.015],
        [0.082, 0.302, 0.016],
        [0.08, 0.389, 0],
      ],
      0.0047,
      petrol
    );
    a.strip(
      [
        [0.072, 0.22, 0.036],
        [0.071, 0.248, 0.041],
      ],
      0.005,
      ember
    );
  }
  return a.done();
}
function sleeve(upper, style) {
  const a = new Garment(cloth(style, upper ? 0.192 : 1));
  const rows = upper
    ? [
        [-0.037, 0.064, 0.071, navy],
        [-0.004, 0.074, 0.078, ink],
        [0.018, 0.074, 0.08, navy],
        [0.04, 0.079, 0.077, ink, 0, 0.86],
        [0.055, 0.084, 0.079, navy],
        [0.089, 0.076, 0.081, ink],
        [0.118, 0.084, 0.081, ink],
        [0.127, 0.084, 0.082, red],
        [0.148, 0.086, 0.085, ember],
        [0.156, 0.086, 0.085, ivory],
        [0.19, 0.088, 0.088, ivory],
        [0.194, 0.089, 0.089, vivid],
        [0.227, 0.095, 0.089, ember],
        [0.285, 0.1, 0.101, vivid],
        [0.33, 0.094, 0.092, ember],
        [0.363, 0.069, 0.073, vivid],
        [0.384, 0.024, 0.052, red],
      ]
    : [
        [0.072, 0.066, 0.062, black],
        [0.092, 0.069, 0.065, ink],
        [0.114, 0.07, 0.07, red],
        [0.133, 0.076, 0.072, vivid],
        [0.152, 0.073, 0.073, ember],
        [0.163, 0.075, 0.069, rust, 0, 0.88],
        [0.182, 0.081, 0.075, vivid],
        [0.234, 0.079, 0.074, ember],
        [0.242, 0.077, 0.072, ivory],
        [0.25, 0.078, 0.073, ivory],
        [0.256, 0.079, 0.076, navy],
        [0.29, 0.078, 0.082, ink],
        [0.315, 0.077, 0.077, navy],
        [0.341, 0.064, 0.066, ink],
      ];
  a.rings(rows, 14, 0.034, (p, x, z, i) => {
    p[1] += 0.009 * z;
    if (!upper && i > 2 && i < 11 && x < -0.61) return ink;
    return undefined;
  });
  a.lod();
  if (upper) {
    a.slab(0.097, 0.255, 0.002, 0.013, 0.087, 0.087, deep, 0.06);
    a.slab(0.106, 0.256, 0.003, 0.008, 0.013, 0.067, ivory);
    a.slab(0.106, 0.234, 0.003, 0.008, 0.011, 0.067, vivid);
  } else {
    a.strip(
      [
        [0.066, 0.12, 0.026],
        [0.073, 0.164, 0.032],
        [0.074, 0.219, 0.029],
      ],
      0.0054,
      ink
    );
    a.slab(0.076, 0.188, 0.021, 0.01, 0.028, 0.011, black);
  }
  return a.done();
}

function helmet(style) {
  const a = new Garment(
    style
      ? (c, x, y, z) =>
          c === ivory
            ? style.helmet
            : c === 0xe6eced
              ? shade(style.helmet, 0.84)
              : c === ember || c === vivid
                ? style.trim
                : c === ink && Math.abs(y) < 0.018 && z > 0
                  ? style.shoulder
                  : c
      : null
  );
  // Pasamontañas y orejeras bajo la calota.
  a.rings(
    [
      [-0.148, 0.067, 0.077, ink, -0.02],
      [-0.103, 0.087, 0.108, navy, -0.019],
      [-0.073, 0.099, 0.12, ink, -0.023],
      [-0.061, 0.102, 0.127, carbon, -0.021],
      [-0.035, 0.112, 0.127, deep, -0.012],
      [0.051, 0.109, 0.114, ink],
    ],
    20
  );
  for (const side of [-1, 1]) {
    a.rings(
      [
        [-0.097, 0.018, 0.024, ink, 0.021, 1, side * 0.098],
        [-0.077, 0.026, 0.046, black, 0.014, 1, side * 0.105],
        [-0.016, 0.031, 0.053, carbon, 0.01, 1, side * 0.106],
        [0.029, 0.025, 0.052, deep, 0.005, 1, side * 0.102],
      ],
      12,
      0.054
    );
  }
  a.rings(
    [
      [-0.048, 0.119, 0.133, black, 0.008],
      [-0.038, 0.128, 0.145, ink, 0.007],
      [-0.026, 0.129, 0.15, ember, 0.006],
      [-0.015, 0.131, 0.151, vivid, 0.007],
      [0.003, 0.132, 0.153, ivory, 0.005],
      [0.065, 0.126, 0.148, ivory, 0.004],
      [0.094, 0.111, 0.134, ivory, 0.01],
      [0.119, 0.09, 0.102, ivory, 0.012],
      [0.135, 0.062, 0.074, ivory, 0.017],
      [0.143, 0.041, 0.046, ivory, 0.017],
      [0.146, 0.012, 0.014, ivory, 0.017],
    ],
    24,
    0.23,
    (p, x, z, i) => {
      if (i < 6) p[1] += 0.088 * Math.max(0, -z) * (1 - i / 6);
      if (x * x < 0.18 && z > 0.25 && i > 4 && i < 8) return 0xe6eced;
    }
  );
  // Cinta elástica detrás del casco, con ribetes y cierre.
  a.rings(
    [
      [-0.023, 0.133, 0.154, deep, 0.009],
      [-0.018, 0.135, 0.155, grey, 0.009],
      [-0.014, 0.136, 0.156, ink, 0.009],
      [0.016, 0.135, 0.155, ink, 0.009],
      [0.021, 0.135, 0.155, navy, 0.009],
      [0.023, 0.134, 0.154, deep, 0.009],
    ],
    24,
    0.027
  );
  a.slab(0, 0.005, 0.165, 0.046, 0.069, 0.014, black, 0.08);
  a.slab(0, 0.002, 0.175, 0.028, 0.034, 0.011, ember);
  // Montura y lente doble con reflejo de la nieve, horizonte y cielo.
  const N = 36;
  for (const [rim, rows] of [
    [
      true,
      [
        [0, ink],
        [0.14, deep],
        [0.69, black],
        [1, ink],
      ],
    ],
    [false, [...Array.from({ length: 18 }, (_, i) => [0.077 + (i * 0.849) / 17, 0x317ba6])]],
  ]) {
    for (let j = 0; j < rows.length; j++) {
      const [t, col] = rows[j];
      for (let i = 0; i <= N; i++) {
        const s = (2 * i) / N - 1,
          theta = (rim ? 1.276 : 1.209) * s,
          cs = Math.cos(theta),
          sn = Math.sin(theta);
        const notch = 0.028 * Math.max(0, 1 - Math.abs(s) * 5);
        const h = 0.046 - (0.103 - 0.045 * s ** 4 - notch) * (1 - t) + 0.003 * cs;
        const r = rim ? 0.157 : 0.163;
        const p = [r * sn * 0.896, h, -0.024 - r * cs - 0.009 * Math.sin(t * Math.PI)];
        const normal = V(sn, 0.784 * (t - 0.5), -cs).normalize();
        const f = a.pt(p, normal, col, 1, rim ? 0.21 : -1);
        if (i && j) a.quad(f - N - 2, f - N - 1, f, f - 1);
      }
    }
  }
  a.lod();
  for (const side of [-1, 1]) {
    const f = (x, y, z) => [x * side, y, z];
    a.strip(
      [f(0.053, 0.081, 0.139), f(0.044, 0.094, 0.139), f(0.039, 0.108, 0.122)],
      0.0078,
      carbon,
      0.125,
      6
    );
    a.strip(
      [f(0.079, 0.093, 0.104), f(0.069, 0.116, 0.087), f(0.062, 0.129, 0.066)],
      0.0067,
      carbon,
      0.15,
      6
    );
    a.strip(
      [f(0.042, 0.142, 0.051), f(0.042, 0.144, 0.009), f(0.046, 0.124, -0.061), f(0.062, 0.107, -0.09)],
      0.0067,
      ink,
      0.11,
      6
    );
    a.strip([f(0.088, 0.097, -0.065), f(0.1, 0.078, -0.065)], 0.0074, black, 0.085, 6);
    a.strip([f(0.128, -0.051, 0.023), f(0.093, -0.126, -0.045), f(0.031, -0.132, -0.099)], 0.009, black);
    a.slab(side * 0.128, 0.005, -0.05, 0.021, 0.044, 0.027, black);
    a.slab(side * 0.13, 0, 0.043, 0.01, 0.024, 0.044, ember);
    a.slab(side * 0.132, -0.057, 0.012, 0.009, 0.016, 0.026, grey, 0.18);
    a.strip([f(0.012, -0.11, -0.129), f(0.064, -0.09, -0.116)], 0.003, petrol);
  }
  a.peaks(0, 0.06, 0.154, 0.052, ink);
  a.slab(0, -0.077, -0.146, 0.045, 0.009, 0.007, navy);
  return a.done();
}

function boot(style) {
  const a = new Garment(style ? (c) => (c === red || c === ember || c === vivid ? style.ski : c) : null);
  a.rings(
    [
      [0.032, 0.052, 0.149, black, -0.023],
      [0.055, 0.066, 0.164, carbon, -0.026],
      [0.068, 0.067, 0.161, steel, -0.023],
      [0.073, 0.066, 0.156, black, -0.023],
      [0.11, 0.064, 0.148, ivory, -0.021],
      [0.129, 0.065, 0.127, ink, -0.017],
      [0.159, 0.069, 0.098, deep, 0.005],
      [0.174, 0.066, 0.093, ember, 0.013],
      [0.213, 0.063, 0.078, vivid, 0.006],
      [0.226, 0.07, 0.084, black, 0.003],
      [0.243, 0.073, 0.092, ivory],
      [0.267, 0.073, 0.091, ivory, -0.001],
      [0.28, 0.078, 0.093, black, -0.003],
      [0.32, 0.072, 0.089, ink, -0.005],
    ],
    16,
    0.135
  );
  // Fijación delantera y talonera, con sus carriles sobre el patín.
  a.slab(0, 0.023, 0, 0.083, 0.024, 0.53, black);
  for (const s of [-1, 1]) {
    const z = s * 0.194;
    a.slab(0, 0.042, z, 0.101, 0.031, 0.105, steel, 0.14);
    a.slab(0, 0.063, z, 0.097, 0.022, 0.09, black);
    a.slab(0, 0.082, z, 0.077, 0.028, 0.056, ink);
    a.slab(0, 0.095, z - s * 0.028, 0.081, 0.024, 0.033, ember, 0.061);
  }
  a.slab(0, 0.084, 0.229, 0.077, 0.042, 0.044, carbon);
  a.slab(0, 0.13, 0.245, 0.068, 0.071, 0.036, deep);
  a.slab(0, 0.163, 0.257, 0.069, 0.023, 0.05, steel, 0.12);
  a.lod();
  a.slab(0, 0.159, 0.095, 0.055, 0.139, 0.034, deep);
  a.slab(0, 0.197, 0.115, 0.035, 0.038, 0.015, ember);
  for (const [h, z] of [
    [0.118, -0.124],
    [0.149, -0.079],
    [0.201, -0.033],
    [0.259, -0.029],
  ]) {
    const k = h < 0.16 ? 0.009 : 0;
    a.strip(
      [
        [-0.057, h - 0.021, z],
        [0, h + k, z - 0.024],
        [0.054, h - 0.006, z],
        [0.067, h - 0.019, z + 0.021],
      ],
      0.0083,
      steel,
      0.38,
      5
    );
    a.slab(0.066, h - 0.012, z + 0.013, 0.019, 0.016, 0.047, ink, 0.22);
    a.slab(0.074, h - 0.008, z + 0.016, 0.01, 0.009, 0.031, ivory, 0.147);
  }
  for (const s of [-1, 1]) {
    a.slab(s * 0.068, 0.171, 0.02, 0.018, 0.037, 0.036, grey, 0.21);
    a.slab(s * 0.068, 0.171, 0.021, 0.024, 0.018, 0.018, black, 0.115);
  }
  return a.done();
}

function mitten() {
  const a = new Garment();
  // Palma acolchada al exterior de la empuñadura. El pulgar abraza el mango
  // por arriba. Los otros cuatro dedos se curvan por delante, hacia dentro.
  a.rings(
    [
      [-0.066, 0.022, 0.034, deep, 0, 0.89, 0.032],
      [-0.046, 0.043, 0.057, ink, 0, 1, 0.022],
      [-0.013, 0.048, 0.067, carbon, -0.003, 1, 0.025],
      [0.029, 0.048, 0.065, ink, -0.004, 1, 0.025],
      [0.052, 0.043, 0.054, navy, -0.007, 1, 0.024],
      [0.063, 0.033, 0.039, ink, -0.009, 1, 0.026],
      [0.073, 0.014, 0.026, black, -0.006, 1, 0.026],
    ],
    16,
    0.085
  );
  a.rings(
    [
      [-0.027, 0.027, 0.039, carbon, 0.041, 1, -0.016],
      [0.011, 0.032, 0.047, ink, 0.028, 1, -0.024],
      [0.043, 0.028, 0.04, black, 0.009, 1, -0.031],
      [0.059, 0.024, 0.027, navy, -0.008, 1, -0.031],
      [0.065, 0.015, 0.013, carbon, -0.012, 1, -0.029],
    ],
    11,
    0.057
  );
  a.slab(0.039, 0.039, 0.037, 0.039, 0.025, 0.016, ember);
  a.lod();
  for (let i = 0; i < 4; i++) {
    const h = -0.049 + 0.029 * i,
      z = 0.004 * Math.abs(2 - i);
    const p = [
      [0.041, h, -0.034 + z],
      [0.023, h + 0.001, -0.059 + z],
      [-0.004, h, -0.055 + z],
      [-0.03, h, -0.036 + z],
      [-0.033, h, -0.013 + z],
    ];
    a.strip(p, 0.0153, deep, 0.09, 7);
    a.strip([p[1], p[2]], 0.0158, carbon, 0.12, 7);
    a.strip(
      [
        [0.042, h + 0.003, -0.046],
        [0.057, h + 0.001, -0.021],
      ],
      0.0062,
      petrol,
      0.05
    );
  }
  a.strip(
    [
      [-0.049, 0.045, 0.009],
      [-0.038, 0.057, 0.024],
      [-0.024, 0.049, 0.043],
      [-0.016, 0.03, 0.063],
    ],
    0.0033,
    grey,
    0.045
  );
  a.strip(
    [
      [0.025, 0.067, 0.017],
      [0.053, 0.052, 0.025],
      [0.066, 0.039, 0.019],
      [0.072, 0.013, 0.011],
      [0.07, -0.023, 0.01],
    ],
    0.0048,
    vivid,
    0.071
  );
  for (let i = 0; i < 3; i++) {
    let x = 0.006 + i * 0.014;
    a.strip(
      [
        [x, 0.065, 0.016],
        [x + 0.004, 0.043, 0.044],
        [x + 0.006, 0.021, 0.063],
      ],
      0.004,
      petrol,
      0.12,
      5
    );
  }
  return a.done();
}
function cuff() {
  const a = new Garment();
  a.rings(
    [
      [0.012, 0.041, 0.046, black],
      [0.029, 0.049, 0.053, carbon],
      [0.053, 0.055, 0.057, ink],
      [0.082, 0.061, 0.061, carbon],
      [0.09, 0.064, 0.065, deep],
      [0.096, 0.064, 0.064, grey],
      [0.099, 0.066, 0.067, black],
      [0.117, 0.067, 0.067, ink],
      [0.12, 0.069, 0.069, vivid],
      [0.128, 0.07, 0.07, ember],
      [0.135, 0.069, 0.068, black],
    ],
    14,
    0.061
  );
  a.lod();
  a.slab(0.054, 0.095, 0.026, 0.031, 0.048, 0.02, black, 0.11);
  a.slab(0.063, 0.093, 0.027, 0.022, 0.031, 0.024, grey, 0.17);
  a.slab(0.065, 0.092, 0.028, 0.022, 0.019, 0.02, ink);
  a.slab(0, 0.069, 0.061, 0.051, 0.035, 0.01, ink);
  a.peaks(0, 0.066, 0.067, 0.029);
  return a.done();
}
function stick() {
  const a = new Garment();
  a.pole = true;
  a.rings(
    [
      [-1.24, 0.002, 0.002, black],
      [-1.222, 0.005, 0.005, steel],
      [-1.172, 0.006, 0.006, black],
      [-1.151, 0.008, 0.008, carbon],
      [-1.135, 0.007, 0.007, 0xb5c4c9],
      [-0.588, 0.008, 0.008, grey],
      [-0.577, 0.009, 0.009, deep],
      [-0.496, 0.01, 0.01, ink],
      [-0.49, 0.011, 0.011, ivory],
      [-0.457, 0.01, 0.01, ivory],
      [-0.449, 0.011, 0.011, ember],
      [-0.207, 0.011, 0.011, vivid],
      [-0.2, 0.012, 0.012, black],
      [-0.123, 0.013, 0.013, carbon],
      [-0.119, 0.022, 0.022, black],
      [-0.1, 0.023, 0.023, grey],
      [-0.093, 0.022, 0.022, black],
      [0.068, 0.022, 0.023, black],
      [0.075, 0.024, 0.025, ember],
      [0.079, 0.024, 0.025, vivid],
      [0.084, 0.025, 0.025, black],
      [0.099, 0.025, 0.024, carbon],
      [0.105, 0.023, 0.022, ink],
      [0.108, 0.019, 0.018, grey],
      [0.11, 0.012, 0.012, deep],
    ],
    10,
    0.156
  );
  a.rings(
    [
      [-1.159, 0.022, 0.022, black],
      [-1.15, 0.048, 0.048, carbon],
      [-1.143, 0.047, 0.047, ink],
      [-1.138, 0.014, 0.014, black],
    ],
    10
  );
  a.lod();
  a.slab(0, 0.112, 0, 0.009, 0.004, 0.014, ember);
  a.strip(
    [
      [-0.012, 0.077, 0.005],
      [-0.015, 0.093, 0.027],
      [-0.012, 0.071, 0.072],
      [0.014, 0.046, 0.09],
      [0.042, 0.016, 0.076],
      [0.063, -0.012, 0.041],
    ],
    0.0072,
    black,
    0.052,
    6
  );
  a.strip(
    [
      [0.013, 0.088, 0.015],
      [0.019, 0.091, 0.029],
      [0.03, 0.076, 0.061],
      [0.046, 0.047, 0.087],
      [0.065, 0.01, 0.056],
    ],
    0.006,
    navy
  );
  return a.done();
}

let kit;
const sets = new Map();
const xAxis = V(1, 0, 0);
function basis(up, axis = xAxis) {
  const z = V().crossVectors(axis, up).normalize();
  return [V().crossVectors(up, z).normalize(), up, z];
}
function axis(a, b, axis) {
  return basis(b.clone().sub(a).normalize(), axis);
}

export class Equipment {
  constructor() {
    kit ??= {
      shell: shell(),
      helmet: helmet(),
      thigh: leg(true),
      shin: leg(false),
      sleeve: sleeve(true),
      arm: sleeve(false),
      glove: mitten(),
      cuff: cuff(),
      boot: boot(),
      pole: stick(),
    };
    this.kit = kit;
  }
  dress(id, skiing = false) {
    const style = clothes(id);
    let set = sets.get(style);
    if (!set) {
      set = {
        ...kit,
        shell: shell(style, false),
        shin: leg(false, style),
        thigh: leg(true, style),
        sleeve: sleeve(true, style),
        arm: sleeve(false, style),
        helmet: helmet(style),
        boot: boot(style),
      };
      sets.set(style, set);
    }
    this.kit = set;
    this.ski = style.ski;
    this.jacketMesh = skiing && style.pack ? (set.loaded ??= shell(style, true)) : set.shell;
  }
  jacket(b, hip, up, right) {
    (this.jacketMesh || kit.shell).apply(b, hip, ...basis(up, right));
  }
  head(b, head, s, flex) {
    if (b.localViewer) b.eye.copy(b.localViewer).sub(head).normalize();
    b.profile = skyline(b, head);
    const turn = -0.23 * s.edge + 0.15 * s.skiAngle + 0.075 * s.bank + (b.gesture?.turn ?? 0);
    const gaze = V(0.067 * s.bank, 1, 0.154 * flex - 0.13 + (b.gesture?.nod ?? 0)).normalize();
    this.kit.helmet.apply(b, head, ...basis(gaze, V(Math.cos(turn), -0.086 * s.bank, Math.sin(turn))));
  }
  trousers(b, side, ankle, knee, upper, pelvis) {
    this.kit.shin.apply(b, ankle, ...axis(ankle, knee, pelvis), side);
    this.kit.thigh.apply(b, knee, ...axis(knee, upper, pelvis), side);
  }
  sleeve(b, side, root, elbow) {
    this.kit.sleeve.apply(b, elbow, ...axis(elbow, root), side);
  }
  hand(b, side, elbow, hand, tip, grip = 0) {
    const arm = axis(hand, elbow);
    this.kit.arm.apply(b, hand, ...arm, side);
    kit.cuff.apply(b, hand, ...arm, side);
    const phi = grip * side * Math.PI * 0.5;
    const pole = tip
      ? axis(tip, hand)
      : [V(Math.cos(phi), Math.sin(phi), 0), V(-Math.sin(phi), Math.cos(phi), 0), V(0, 0, 1)];
    if (tip) kit.pole.apply(b, hand, ...pole, side);
    kit.glove.apply(b, hand, ...pole, side);
  }
  carry(b, side, hand, lean) {
    // Los dos bastones pasan bajo el antebrazo por el lado exterior de
    // la rodilla. La manopla rodea los tubos por debajo de los puños.
    for (const k of [-1, 1]) {
      const up = V(-0.048 * side, 1, lean + 0.051 * k).normalize();
      const at = hand.clone().addScaledVector(up, 0.356 + 0.012 * k);
      at.z += k * 0.018;
      kit.pole.apply(b, at, ...basis(up), side);
    }
  }
  boot(b, side, transform) {
    const p = transform(0, 0, 0);
    const right = transform(1, 0, 0).sub(p).normalize();
    const back = transform(0, 0, -0.1).sub(p).normalize();
    const up = V().crossVectors(back, right).normalize();
    this.kit.boot.apply(b, p, right, up, V().crossVectors(right, up).normalize(), side);
  }
}
