// Piezas rígidas y secciones de las prendas del esquiador. Se construyen
// una vez en metros. Sólo las bases de los huesos cambian en cada fotograma.
import { Vector3 } from 'three';
import { clothes } from './vestuario.js';
import { tailoredGlove, tailoredCuff } from './guantes.js';
import { apoyo, empunadura } from './agarre.js';
import { bisagra } from './cierres.js';
import { montarPeto } from './peto.js';
import { letter } from './tablas.js';
import { emblema, modelo, pantalla } from './coleccion.js';
import { montarGafas, tinteGafas } from './gafas.js';
import { restingHead } from './semblantes.js';
import { clamp, mix, smooth } from './dem.js';
import { MIDDLE, SPAN, SUMMITS } from './logo.js';

// Con flip a -1 el dibujo sale del revés y sus caras siguen mirando hacia fuera.
function stamp(a, style, point, color, flip) {
  for (const polygon of emblema(style.design)) {
    const corners = polygon.map(([u, v]) => point(flip * u, v));
    if (flip < 0) corners.reverse();
    const [p, q, r, s] = corners;
    a.face(p, q, r, s, color, 1.04, 0.07);
  }
}
function insignia(a, style, point, color) {
  a.imprint((flip) => stamp(a, style, point, color, flip));
}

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

function lens(out, k, mat, x, y, z, profile, cosine, lighting, lit, filter, glasses) {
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
  if (glasses) return tinteGafas(out,k,glasses,cosine,dy,sky,flash,glow);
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
  // El logo bordado. Mira hacia la espalda o, con el ancho negativo, hacia la cámara.
  peaks(x, y, z, w, color = ivory) {
    const k = Math.abs(w) / SPAN,
      turn = Math.sign(w),
      normal = V(0, 0, turn);
    for (const summit of SUMMITS) {
      const [foot, top, far, tip, notch, heel] = summit.map(([u, v]) =>
        this.pt([x + turn * k * (u - MIDDLE[0]), y + k * (MIDDLE[1] - v), z], normal, color, 1.08)
      );
      this.quad(foot, heel, notch, top);
      this.quad(top, notch, tip, far);
    }
  }
  // La pieza izquierda es la derecha reflejada, y con ella se reflejarían los
  // nombres y los emblemas. Lo impreso se guarda también del revés, en los
  // mismos vértices, para que se lea en las dos.
  imprint(draw) {
    const first = this.count;
    draw(1);
    const { count } = this,
      faces = this.index.length;
    draw(-1);
    (this.prints ??= []).push([first, this.vertices.splice(10 * count)]);
    this.count = count;
    this.index.length = faces;
  }
  // Qué vértices escribir, y desde cuál: la pieza entera y, en la izquierda,
  // sus rótulos encima.
  layers(sign) {
    const whole = [0, this.vertices];
    return sign < 0 && this.prints ? [whole, ...this.prints] : [whole];
  }
  lod() {
    this.coarse = [this.count, this.index.length];
  }
  done() {
    this.vertices = new Float32Array(this.vertices);
    for (const print of this.prints ?? []) print[1] = new Float32Array(print[1]);
    this.index = new Uint16Array(this.index);
    this.coarse ??= [this.count, this.index.length];
    return this;
  }
  // Las normales se iluminan en coordenadas del segmento. Se aprovecha la
  // matriz global del esquiador también en el camino sin aceleración gráfica.
  apply(b, p, right, up, back, sign = 1, scale = 1, flex = null) {
    if (b.rigging) return b.rigging.place(b, this, p, right, up, back, sign, scale, flex);
    const ax = sign * right.x,
      ay = sign * right.y,
      az = sign * right.z;
    const ux = up.x * scale,
      uy = up.y * scale,
      uz = up.z * scale;
    const lx = b.light.dot(right) * sign,
      ly = b.light.dot(up),
      lz = b.light.dot(back);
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
    for (const [from, a] of this.layers(sign)) for (let k = 0, end = Math.min(n - from, a.length / 10); k < end; k++) {
      const i = k * 10,
        y = a[i + 1],
        bend = flex && y > flex.pivot ? y - flex.pivot : 0,
        x = bend ? a[i] + bend * flex.x : a[i],
        z = bend ? a[i+2] + bend * flex.z : a[i + 2];
      const u = p.x + ax * x + ux * y + back.x * z,
        h = p.y + ay * x + uy * y + back.y * z,
        t = p.z + az * x + uz * y + back.z * z;
      const o = (first + from + k) * 7;
      out[o] = mat[0] * u + mat[4] * h + mat[8] * t + mat[12];
      out[o + 1] = mat[1] * u + mat[5] * h + mat[9] * t + mat[13];
      out[o + 2] = mat[2] * u + mat[6] * h + mat[10] * t + mat[14];
      const X = a[i + 3],
        Z = a[i + 5],
        Y = bend ? a[i+4] - X*flex.x - Z*flex.z : a[i+4];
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
        material[o + 4] = a[i];
        material[o + 5] = y;
        material[o + 6] = a[i+2];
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
          b.filter, this.glasses
        );
      } else {
        const f = 1 - Math.abs(X * vx + Y * vy + Z * vz);
        const power = direct * direct * direct * direct;
        const spec = (a[i + 9] % 1) * (f * f * f * 0.44 + power * power * 0.54 * sunlit * (1 - cloudy));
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
    // El color se funde entre columnas. Un costado de otra tela se correría.
    return Math.abs(z) < 0.27 && i && i < 24 ? red : c;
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

// Patronaje de las seis prendas seleccionables. Las cotas del patrón se
// expresan en mm y los ángulos en grados desde la espalda hacia la derecha.
// La última columna opcional oscurece la costura, no la cámara de relleno.
const rad = tau / 360;
const metres = (p) => p.map((v) => v * 0.001);

// La percha de estudio admite curvas más finas que la malla de descenso.
// En cada meridiano se interpolan las tangentes de la tela a ambos lados
// del corte. Se anulan en un extremo para no hinchar los cantos ni atravesar
// las costuras de un plumífero.
function meridian(prev, lo, hi, next, t) {
  const y = hi[1] - lo[1];
  const slope = (p, q, d) => (q[d] - p[d]) / Math.max(0.01, q[1] - p[1]);
  const tangent = (a, b) => a * b <= 0 ? 0 : 2 * a * b / (a + b);
  return lo.map((v, d) => {
    if (d === 1) return v + y * t;
    const main = slope(lo, hi, d);
    const left = prev ? tangent(slope(prev, lo, d), main) : main;
    const right = next ? tangent(main, slope(hi, next, d)) : main;
    return mix(v, hi[d], smooth(t)) + y * t * (1 - t) * (left * (1 - t) - right * t);
  });
}

function sewn(a, rows, n, gloss, fit, drape, spacing = 21, lining) {
  // Cada celda pertenece a una sola pieza de tela. En la unión de dos
  // colores se comparte posición y normal, pero cada pieza lleva su tinte.
  const sections = rows.map(([height, w, d, fabric, dz = 0, ao = 1], j) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i * tau) / n,
        x = Math.sin(t),
        z = Math.cos(t);
      const h = typeof height === 'function' ? height(x, z) : height;
      const p = [x * w, h, z * d + dz];
      if (fit) fit(p, x, z, j);
      const mid = t + Math.PI / n;
      const c = typeof fabric === 'function' ? fabric(Math.sin(mid), Math.cos(mid)) : fabric;
      return { p, c, ao, ids: {} };
    })
  );
  // La versión de cerca admite arrugas intermedias sin alterar el corte ni
  // el color de las franjas, incluso si un canesú está cortado al bies.
  const rings = drape ? [] : sections;
  if (drape) {
    for (let j = 0; j + 1 < sections.length; j++) {
      const lo = sections[j], hi = sections[j + 1];
      const span = lo.map(({ p }, i) => hi[i].p[1] - p[1]);
      const mean = span.reduce((sum, h) => sum + h, 0) / n;
      const steps = Math.max(1, Math.ceil(Math.max(mean, Math.max(...span) * 0.6) / spacing));
      rings.push(lo);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        rings.push(lo.map(({ p, c, ao }, i) => ({
          p: a.studio ? meridian(sections[j - 1]?.[i].p, p, hi[i].p, sections[j + 2]?.[i].p, t)
            : p.map((v, d) => mix(v, hi[i].p[d], t)),
          c, ao: mix(ao, hi[i].ao, t), ids: {},
        })));
      }
    }
    rings.push(sections.at(-1));
    for (const ring of rings)
      for (let i = 0; i < n; i++) {
        const t = i * tau / n;
        drape(ring[i], Math.sin(t), Math.cos(t), t);
      }
  }
  function vertex(j, i, c) {
    const row = rings[j],
      node = row[i];
    if (node.ids[c] !== undefined) return node.ids[c];
    const across = sub(row[(i + 1) % n].p, row[(i + n - 1) % n].p);
    const along = sub(rings[Math.min(j + 1, rings.length - 1)][i].p, rings[Math.max(0, j - 1)][i].p);
    const normal = node.normal ?? across.cross(along).normalize();
    return (node.ids[c] = a.pt(metres(node.p), normal, c, node.ao, gloss));
  }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < n; i++) {
      if (rings[j][i].open) continue;
      const k = (i + 1) % n,
        c = rings[j][i].c;
      a.quad(vertex(j, i, c), vertex(j, k, c), vertex(j + 1, k, c), vertex(j + 1, i, c));
    }
  for (const j of [0, rings.length - 1]) {
    if (drape?.open === (j ? 'top' : 'bottom')) continue;
    if (j && lining?.waist) {
      lining.waist(a, n, (i) => vertex(j, i, rings[j][i].c));
      continue;
    }
    let cap = rings[j].map(({ c }, i) => vertex(j, i, c));
    // En el expositor hay una boca real con forro vuelto. Una tapa plana
    // se vería desde abajo en el faldón y desde arriba dentro del cuello.
    const recess = j ? lining?.top : lining?.bottom;
    if (recess) {
      const direction = j ? 1 : -1;
      const center = rings[j].reduce((z, { p }) => z + p[2] / n, 0);
      const fold = lining.crown ? [[0.92, 0.04, 0.78], [0.81, 0.48, 0.57], [0.52, 1, 0.29]]
        : [[0.92, 0.025, 0.7], [0.83, 1, 0.22]];
      for (const [radius, depth, ao] of fold) {
        const inner = rings[j].map(({ p }, i) => {
          const t = i * tau / n;
          const normal = V(-Math.sin(t), (1.3 - depth) * direction, -Math.cos(t)).normalize();
          const end = lining.crown ? recess : p[1] - recess * direction;
          const q = metres([p[0] * radius, mix(p[1], end, depth), mix(center, p[2], radius)]);
          return a.pt(q, normal, lining.color, ao, 0.021);
        });
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n;
          if (j) a.quad(cap[k], cap[i], inner[i], inner[k]);
          else a.quad(cap[i], cap[k], inner[k], inner[i]);
        }
        cap = inner;
      }
    }
    for (let i = 1; i < n - 1; i++)
      if (!j) a.index.push(cap[0], cap[i + 1], cap[i]);
      else a.index.push(cap[0], cap[i], cap[i + 1]);
  }

  // Intersección con el triángulo exacto de la prenda. Un tirador, una
  // cremallera o un bordado se apoyan así incluso en el pliegue de una manga.
  const at = (deg, y, lift = 3) => {
    const t = (((deg % 360) + 360) % 360) * n / 360,
      i = Math.floor(t), k = (i + 1) % n, u = t - i;
    const h = (j) => mix(rings[j][i].p[1], rings[j][k].p[1], u);
    let j = 0;
    while (j + 2 < rings.length && h(j + 1) < y) j++;
    const ll = rings[j][i].p, lr = rings[j][k].p;
    const ul = rings[j + 1][i].p, ur = rings[j + 1][k].p;
    const seam = mix(ll[1], ur[1], u);
    const below = y <= seam;
    const a = below ? lr : ll, b = below ? ur : ul;
    const v = (y - (below ? h(j) : seam)) / (b[1] - a[1]);
    const axis = (c) => mix(ll[c], below ? lr[c] : ur[c], u) + v * (b[c] - a[c]);
    return metres([axis(0) + lift * Math.sin(deg * rad), y, axis(2) + lift * Math.cos(deg * rad)]);
  };
  at.levels = rings.map((row) => row[n / 2].p[1]);
  at.sides = n;
  // Cota exacta de cada unión para colocar el vivo sobre la línea de corte.
  at.edge = (j, deg) => {
    const k = (((deg % 360) + 360) % 360) * n / 360, i = Math.floor(k);
    const row = sections.at(j);
    return mix(row[i].p[1], row[(i + 1) % n].p[1], k - i);
  };
  return at;
}

// Galón, tapeta o bolsillo sobre el patrón. Los paños anchos se subdividen
// también en sentido horizontal para abrazar la forma de la prenda.
function facing(a, at, rows, c, lift = 3, steps = 1, gloss = 0.034) {
  const grid = rows.map(([deg, y, half, tilt = 0]) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const k = (2 * i) / steps - 1;
      return at(deg + half * k, y + tilt * k, lift);
    })
  );
  for (const [j, row] of grid.entries()) {
    for (let i = 0; i <= steps; i++) {
      const across = sub(row[Math.min(steps, i + 1)], row[Math.max(0, i - 1)]);
      const along = sub(grid[Math.min(grid.length - 1, j + 1)][i], grid[Math.max(0, j - 1)][i]);
      const k = a.pt(row[i], across.cross(along).normalize(), c, 1, gloss);
      if (i && j) a.quad(k - steps - 2, k - steps - 1, k, k - 1);
    }
  }
}

// El máximo del relleno queda justo por debajo del pliegue. Su cara
// entrante recibe menos luz difusa, también al ver la prenda a contraluz.
const bell = (d, w) => Math.exp(-((d / w) ** 2));
const fold = (d, w) => bell(d + w * 0.62, w) - 0.91 * bell(d - w * 0.8, w * 0.72);
function gather(node, x, z, amount) {
  node.p[0] += amount * x;
  node.p[2] += amount * z;
  node.ao *= 1 + Math.max(-0.2, Math.min(0.026, amount * 0.013));
}

// Retícula de puntos en la superficie. La normal cambia en el borde y en
// el pliegue de una tapeta aunque todo el paño lleve el mismo tinte.
function weave(a, grid, color, gloss) {
  const size = grid[0].length;
  for (const [j, row] of grid.entries()) {
    for (const [i, [p, ao, dye = color]] of row.entries()) {
      const across = sub(row[Math.min(size - 1, i + 1)][0], row[Math.max(0, i - 1)][0]);
      const along = sub(grid[Math.min(grid.length - 1, j + 1)][i][0], grid[Math.max(0, j - 1)][i][0]);
      const k = a.pt(p, across.cross(along).normalize(), dye, ao, gloss);
      if (i && j) a.quad(k - size - 1, k - size, k, k - 1);
    }
  }
}

function spaced(rows, length) {
  const out = [rows[0]];
  for (let j = 1; j < rows.length; j++) {
    const lo = rows[j - 1], hi = rows[j];
    const n = Math.max(1, Math.ceil(length(lo, hi)));
    for (let i = 1; i <= n; i++) out.push(lo.map((v, k) => mix(v, hi[k], i / n)));
  }
  return out;
}

// Un vivo o una cinta siguen una curva en coordenadas del patrón. El ancho
// físico se mantiene en mm midiendo el arco local en vez del ángulo.
const piping = [[-1, 0, 0.59], [0, 1, 1.04], [1, 0, 0.76]];
const tape = [[-1, 0, 0.57], [-0.76, 1, 1], [0.76, 1, 1], [1, 0, 0.68]];
function welt(a, at, path, width, color, lift = 2, gloss = 0.038, profile = piping, step = 18) {
  if (a.studio) step *= 0.68;
  const points = spaced(path, (p, q) => sub(at(...p), at(...q)).length() * 1000 / step);
  const grid = points.map(([d, y], i) => {
    const mm = Math.max(0.4, sub(at(d + 0.5, y), at(d - 0.5, y)).length() * 1000);
    const p = points[Math.max(0, i - 1)], q = points[Math.min(points.length - 1, i + 1)];
    const dx = (q[0] - p[0]) * mm, dy = q[1] - p[1];
    const scale = width / (2 * Math.hypot(dx, dy));
    return profile.map(([u, h, ao, dye]) =>
      [at(d + u * dy * scale / mm, y - u * dx * scale, lift + h), ao, dye]);
  });
  weave(a, grid, color, gloss);
  return grid.at(-1);
}

// Fuelle con cantos abatidos y remate curvo. Las coordenadas de la tapeta
// son las del paño base para poder coser encima broches, bandas y bolsillos.
function flap(a, at, rows, color, rise, steps = 7, gloss = 0.034, base = 1.5) {
  if (a.studio) steps = Math.ceil(steps * 1.4);
  const path = spaced(rows, (p, q) => (q[1] - p[1]) / (a.studio ? 13 : 17));
  const grid = path.map(([d, y, half, slope = 0], j) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const u = 2 * i / steps - 1;
      const edge = Math.min(i, steps - i, j, path.length - 1 - j);
      const h = edge ? rise * (1 - 0.19 * u * u) * (a.studio && edge === 1 ? 0.84 : 1) : 0;
      return [at(d + u * half, y + slope * u, base + h), !edge ? 0.61 : edge === 1 ? 0.96 : 1];
    })
  );
  weave(a, grid, color, gloss);
}

function pullTab(a, at, d, y, color, lift = 6, s = 1) {
  const pin = (t, h, z) => at(d + t * s, y + h, lift + z);
  // El cursor está embutido en la cremallera y el lazo queda suelto
  // unos milímetros por delante de la prenda.
  a.strip([pin(0, 4, 0), pin(0, -9, 0)], 0.0058, steel, 0.54, 6);
  a.strip([pin(0, 1, 2), pin(1, -8, 6), pin(1.7, -16, 5)], 0.0032, carbon, 0.37, 5);
  a.strip([pin(0, -10, 7), pin(2.4, -26, 6), pin(3.2, -40, 4),
    pin(4.5, -25, 6), pin(1, -10, 7)], 0.0019, color, 0.046, 4);
  a.strip([pin(3.2, -36, 4), pin(3, -47, 5)], 0.0036, color, 0.097, 5);
}

function zipper(a, at, path, cloth, teeth, pull, width = 13, lift = 2, side = 1) {
  const track = [
    [-1, 0, 0.61], [-0.82, 1.6, 1.05], [-0.29, 1.4, 0.83],
    [0, 2.8, 1, teeth], [0.29, 1.4, 0.78], [0.82, 1.6, 1], [1, 0, 0.57],
  ];
  welt(a, at, path, width, cloth, lift, 0.096, track, 15);
  if (pull !== undefined) pullTab(a, at, ...path.at(-1), pull, lift + 5, side);
}

function label(a, style, at, deg, y, span, size, c, lift = 5) {
  if (!a.studio) {
    insignia(a, style, (u, v) => at(deg + u * span, y + v * size, lift), c);
    return;
  }
  // En primer plano la serigrafía debe seguir incluso la doble curvatura
  // del casco. Se proyecta cada triángulo del mismo emblema en el patrón.
  const steps = size > 80 ? 4 : 3;
  const relief = lift > 8 ? lift : Math.min(lift, 2.2);
  function print(p, q, r, color, ao, gloss) {
    let previous;
    for (let j = 0; j <= steps; j++) {
      const row = [];
      for (let i = 0; i + j <= steps; i++) {
        const axis = (k) => p[k] + (i * (q[k] - p[k]) + j * (r[k] - p[k])) / steps;
        const d = deg + span * axis(0), h = y + size * axis(1);
        const u = sub(at(d + 0.3, h), at(d - 0.3, h));
        const v = sub(at(d, h + 1), at(d, h - 1));
        row.push(a.pt(at(d, h, relief), u.cross(v).normalize(), color, ao, gloss));
        if (j) {
          a.index.push(previous[i], previous[i + 1], row[i]);
          if (i) a.index.push(previous[i], row[i], row[i - 1]);
        }
      }
      previous = row;
    }
  }
  const press = {
    face(p, q, r, s, color, ao, gloss) {
      print(p, q, r, color, ao, gloss);
      if (s) print(p, r, s, color, ao, gloss);
    },
  };
  a.imprint((flip) => stamp(press, style, (u, v) => [u, v], c, flip));
}

function snap(a, at, deg, y, c, lift = 7) {
  const centre = at(deg, y, lift);
  for (let i = 0; i < 8; i++) {
    const theta = i * tau / 8;
    const k = a.pt([
      centre[0] + 0.007 * Math.cos(deg * rad) * Math.cos(theta),
      centre[1] + 0.007 * Math.sin(theta),
      centre[2] - 0.007 * Math.sin(deg * rad) * Math.cos(theta),
    ], V(Math.sin(deg * rad), 0.22 * Math.sin(theta), Math.cos(deg * rad)).normalize(), c, 1, 0.3);
    if (i > 1) a.index.push(k - i, k - 1, k);
  }
}

// El forro se hunde en la línea de pespunte. El ancho de cada cámara y su
// relleno se interpolan por separado en el cuerpo y en las dos mangas.
function downRows(rows, fill) {
  const result = [];
  for (let j = 1; j < rows.length; j++) {
    const [y, w, d, c] = rows[j - 1];
    const [top, W, D] = rows[j];
    const puff = Math.min(fill, (top - y) * 0.24);
    for (const [t, r, ao] of [[0, 0, 0.78], [0.17, 0.73, 1], [0.54, 1, 1.02], [0.86, 0.68, 0.97]])
      result.push([mix(y, top, t), mix(w, W, t) + puff * r, mix(d, D, t) + puff * r, c, 0, ao]);
  }
  result.push(rows.at(-1));
  return result;
}

function jacketPattern(style) {
  const { design, coat, shoulder, trim, accent, dark } = style;
  switch (design) {
    case 'arista': {
      // Faldón trasero largo y hombro impermeable de una pieza.
      const seam = (offset) => (x, z) => 352 + 44 * Math.abs(x) - 13 * z + offset;
      return [
        [-31, 212, 165, dark], [-19, 215, 169, trim], [-3, 210, 165, trim, 3, 0.84],
        [21, 217, 171, trim, 4], [(x) => 72 + Math.abs(x) * 55, 202, 156, coat, 3],
        [144, 194, 149, coat, 4, 0.93], [181, 193, 148, coat],
        [272, 201, 155, coat], [seam(0), 215, 160, trim], [seam(13), 218, 160, shoulder],
        [seam(33), 221, 158, coat], [seam(44), 222, 157, shoulder],
        [478, 234, 151, shoulder], [514, 220, 138, shoulder], [548, 177, 123, shoulder],
        [577, 111, 102, dark],
      ];
    }
    case 'bruma': {
      const yoke = (x, z) => 361 + 67 * x - 27 * z + 36 * Math.abs(x - 0.4);
      const side = (x) => Math.abs(x) > 0.92 ? shoulder : coat;
      return [
        [-15, 194, 155, dark], [-5, 202, 160, side], [37, 197, 153, side, 5],
        [67, 192, 149, side, 3, 0.94], [93, 185, 143, side],
        [149, 178, 136, side], [190, 182, 138, side], [264, 188, 145, side],
        [yoke, 208, 155, trim], [(x, z) => yoke(x, z) + 10, 211, 155, shoulder],
        [485, 225, 146, shoulder], [508, 218, 134, shoulder],
        [549, 177, 122, shoulder], [576, 115, 101, dark],
      ];
    }
    case 'umbra': {
      // Los paneles laterales de elastano remontan hasta la clavícula.
      const flank = (x) => Math.abs(x) > 0.83 ? dark : coat;
      const line = (h) => (x) => h - 157 * Math.abs(x);
      return [
        [-19, 189, 147, dark], [5, 191, 148, flank], [63, 180, 134, flank],
        [120, 166, 124, flank], [183, 162, 124, flank], [233, 172, 132, flank],
        [line(434), 194, 146, accent], [line(461), 202, 149, dark],
        [line(469), 204, 148, trim], [line(481), 208, 148, shoulder],
        [(x) => 514 - 55 * Math.abs(x), 215, 135, shoulder],
        [(x) => 540 - 25 * Math.abs(x), 204, 125, shoulder],
        [556, 153, 111, shoulder], [578, 101, 98, dark],
      ];
    }
    case 'ritmo': {
      // Cortavientos de media cremallera con faldón bajo el elástico.
      // El quiebro del rayo pasa de un costado al otro por ambos paños.
      const slash = (h) => (x) => h + 79 * x + 24 * Math.sin(2.7 * Math.PI * x);
      return [
        [-19, 209, 161, accent], [-6, 216, 167, shoulder], [35, 213, 164, accent],
        [98, 184, 145, dark], [110, 180, 139, shoulder, 0, 0.85],
        [124, 184, 146, coat], [141, 212, 162, coat], [164, 213, 160, coat],
        [slash(267), 214, 164, dark], [slash(277), 216, 164, trim],
        [slash(297), 216, 162, accent], [slash(356), 221, 161, shoulder],
        [slash(396), 224, 159, coat], [510, 234, 145, coat],
        [542, 196, 131, shoulder], [579, 122, 114, shoulder],
      ];
    }
    case 'duna':
      return [
        [1, 183, 145, dark], [14, 192, 146, shoulder], [47, 189, 145, shoulder],
        ...downRows([
          [56, 189, 146, coat], [160, 181, 140, coat], [258, 186, 142, coat],
          [355, 202, 151, trim], [383, 209, 153, accent], [410, 214, 154, shoulder],
          [442, 218, 152, coat], [511, 211, 137, coat], [572, 117, 106, dark],
        ], 14),
      ];
    case 'orbita': {
      const arrow = (offset) => (x, z) => 333 + 91 * Math.abs(x + 0.19 * z) + offset;
      return [
        [2, 184, 140, dark], [14, 190, 146, shoulder], [41, 186, 143, dark],
        [51, 185, 142, shoulder, 0, 0.81], [65, 209, 159, shoulder],
        [87, 211, 161, shoulder], [125, 201, 150, shoulder, 2, 0.94],
        [189, 195, 146, shoulder], [278, 205, 151, shoulder],
        [arrow(0), 219, 158, trim], [arrow(53), 223, 157, dark], [arrow(63), 225, 155, coat],
        [509, 226, 142, coat], [544, 188, 127, coat], [576, 113, 108, trim],
      ];
    }
  }
}

function jacketDrape(style, pack) {
  const race = style.design === 'umbra', quilt = style.design === 'duna';
  const fit = race ? 0.24 : quilt ? 0.69 : style.retro ? 1.24 : 1;
  return (node, x, z, t) => {
    const y = node.p[1], side = Math.abs(x), front = Math.max(0, -z), back = Math.max(0, z);
    // Pecho, omóplatos y hueco de las axilas. Un impermeable se apoya en
    // el pecho y cae recto hacia el cinturón, sin ceñirse a cada costilla.
    const chest = bell(y - 394, 107), shoulder = bell(y - 466, 77);
    node.p[0] += x * (13 * z*z - 21 * chest * side**5 - 8 * shoulder);
    node.p[2] += z * (12 * x*x + 7 * front * chest + 16 * back * shoulder * bell(side - 0.52, 0.28));
    // El canesú cubre la cabeza del húmero. El tejido puentea la sisa
    // hasta el deltoides, antes de hundirse bajo la axila.
    const yoke = bell(y - 452, 69) * smooth((side - .43) / .42);
    node.p[0] += x * 14 * yoke;
    node.p[2] += z * (front > 0 ? 21 : 12) * yoke;
    node.p[2] += 9 * bell(y - 130, 180) * z*z;
    // Compresión bajo la axila y tracción entre la cremallera y el bajo.
    const underarm = fold(y - 311 - 84 * side + 19 * z, 27) * side**3;
    const ribs = fold(y - 310 + 99 * side - 14 * z, 25) * side;
    const belt = fold(y - 118 - 40 * side + 28 * z + 11 * x, 20);
    const hem = fold(y - 47 + 15 * x - 31 * front - 21 * Math.sin(4 * t), 18);
    const pinch = bell(y - 105 + z * 39, 82) * Math.sin(15 * t + y / 72 + Math.sin(5 * t));
    const dart = bell(side - 0.63 - 0.00052 * (y - 270), 0.075) * bell(y - 218, 192);
    const tension = 1 - 0.81 * front**12;
    gather(node, x, z, fit * tension * (13 * underarm + 8 * ribs + 9 * belt + 7 * hem + 6 * pinch - 5 * dart));
    node.ao *= 1 - (0.26 - .14*yoke) * side ** 6 * chest - 0.15 * back * shoulder;
    if (pack) node.ao *= 1 - 0.29 * back**4 - 0.18 * front * bell(side - 0.7, 0.19);
  };
}

function linedCollar(a, style) {
  const { design, coat, shoulder, trim, dark, accent } = style;
  const hood = design === 'arista' || design === 'bruma';
  const shell = design === 'arista' ? coat : shoulder;
  if (hood) {
    // Capucha en reposo. El fuelle apoya sobre la espalda y la visera
    // acolchada se dobla sobre sí misma dejando el forro a la vista.
    const turn = (h) => (x, z) => h + 18 * z - 23 * x*x;
    const pouch = sewn(a, [
      [409, 52, 39, shade(shell, 0.78), 156, 0.68],
      [425, 93, 52, shell, 167, 0.9], [457, 128, 77, shell, 156],
      [483, 143, 89, shell, 141], [518, 157, 111, shell, 102],
      [turn(561), 162, 124, shell, 76], [turn(580), 156, 121, shell, 63, 0.87],
      [turn(597), 161, 122, shell, 61], [turn(623), 148, 112, trim, 63],
      [turn(629), 144, 106, dark, 61], [turn(632), 125, 97, dark, 58, 0.59],
    ], a.studio ? 52 : 32, 0.032, null, (node, x, z) => {
      const y = node.p[1];
      // La visera plegada termina detrás del cuello. Al exponer la prenda
      // vacía el ribete tampoco cruza la abertura del forro.
      node.p[1] -= 59 * Math.max(0, -z)**3 * smooth((y - 414) / 132);
      gather(node, x, z, 7 * fold(y - 483 + z * 35 + x * 12, 17)
        - 9 * bell(Math.abs(x) - 0.54, 0.15) * bell(y - 495, 60));
    }, a.studio ? 17 : 28);
    for (const s of [-1, 1]) {
      const seam = [[47, 436], [41, 466], [36, 501], [39, 547], [34, 580], [36, 626]];
      welt(a, pouch, seam.map(([d, y]) => [s * d, y]), 6, shade(shell, 0.85));
      snap(a, pouch, 9 * s, 577, black, 5);
      a.strip([pouch(9 * s, 576, 6), pouch(6 * s, 566, 9), pouch(3 * s, 555, 10)], 0.0025, dark, 0.035);
    }
    const [x, y, z] = pouch(0, 555, 11);
    a.slab(x, y, z, 0.031, 0.016, 0.011, carbon, 0.25);
    a.slab(x, y + 0.003, z + 0.006, 0.016, 0.011, 0.006, accent, 0.2);
  }
  const short = design === 'umbra', down = design === 'duna';
  const color = hood ? shell : design === 'ritmo' ? shoulder : down ? trim : short ? dark : coat;
  const piping = design === 'ritmo' ? accent : down ? shoulder : trim;
  const h = short ? 599 : down ? 621 : hood ? 618 : 631;
  const neck = sewn(a, [
    [496, 108, 121, color, -12], [519, 136, 138, color, -11],
    [538, down ? 157 : 141, 146, color, -13],
    [554, down ? 154 : 136, 140, color, -15, 0.87],
    [571, down ? 151 : 137, 145, color, -14],
    [h - 17, short ? 106 : 134, 139, piping, -11],
    [h - 7, short ? 103 : 132, 135, piping, -11],
    [h - 3, short ? 100 : 126, 128, dark, -11],
    [h, short ? 93 : 109, 113, dark, -12, 0.66],
  ], a.studio ? 56 : 32, down ? 0.062 : 0.038, (p, x, z, j) => {
    p[1] += (short ? 6 : 13) * z - 11 * x*x;
    if (down && j <= 1) p[1] -= 29 * Math.max(0, -z) * Math.abs(x);
  }, (node, x, z) => {
    gather(node, x, z, (short ? 3 : 8) * fold(node.p[1] - 543 + 36 * x + 17 * z, 17) * x*x);
  }, a.studio ? 13 : 21, style.display && { top: 32, color: dark });
  for (const s of [-1, 1]) {
    const path = [[89, 521], [108, 539], [115, 560], [118, h - 36]];
    welt(a, neck, path.map(([d, y]) => [s * d, y]), 5, shade(color, 0.86));
    if (hood) {
      snap(a, neck, s * 134, 577, dark, 4);
      a.strip([neck(s * 134, 577, 5), neck(s * 136, 560, 10), neck(s * 136, 538, 9)], 0.0024, dark, 0.043, 6);
      a.strip([neck(s * 136, 544, 9), neck(s * 136, 533, 10)], 0.0045, accent, 0.22, 6);
    }
  }
  return neck;
}

function collar(a, style) {
  if (style.detail) return linedCollar(a, style);
  const { design, coat, shoulder, trim, dark, accent } = style;
  if (design === 'arista' || design === 'bruma') {
    // Capucha doblada con fuelle, jareta superior y dos pinzas.
    const outer = design === 'arista' ? coat : shoulder;
    const at = sewn(a, [
      [426, 61, 38, shade(outer, 0.77), 166, 0.76],
      [458, 119, 68, outer, 154], [503, 153, 94, outer, 124],
      [552, 153, 116, outer, 78], [574, 146, 115, trim, 68],
      [582, 144, 114, outer, 65], [595, 138, 108, dark, 61], [603, 117, 91, dark, 58, 0.79],
    ], 16, 0.028);
    for (const s of [-1, 1]) {
      facing(a, at, [[52*s, 459, 1.5], [44*s, 503, 1.4], [36*s, 552, 1.4], [33*s, 572, 1.4]], shade(outer, 0.72));
      snap(a, at, s * 59, 548, dark, 3);
    }
    // Cuello de tormenta por delante del fuelle, ajustado a la barbilla.
    return sewn(a, [
      [501, 111, 130, outer, -7], [531, 130, 142, outer, -9],
      [551, 133, 141, outer, -18], [582, 124, 134, trim, -19],
      [592, 118, 126, dark, -18], [595, 105, 110, dark, -15, 0.79],
    ], 16, 0.028, null, null, 21, style.display && { top: 26, color: dark });
  }
  const short = design === 'umbra', down = design === 'duna';
  const base = design === 'ritmo' ? shoulder : down ? trim : short ? dark : coat;
  const h = short ? 594 : down ? 613 : 623;
  const top = design === 'ritmo' ? accent : down ? shoulder : trim;
  return sewn(a, [
    [509, 112, 107, base], [538, down ? 158 : 125, 127, base, 4],
    [566, down ? 150 : 128, 124, base, 7],
    [h - 14, short ? 101 : 130, 120, top, 5],
    [h - 3, short ? 98 : 129, 116, top, 2],
    [h, short ? 92 : 108, 99, dark, 2, 0.81],
  ], 20, short ? 0.061 : 0.036, (p, x, z, j) => {
    p[1] += (short ? 7 : 19) * z;
    if (down && j <= 1) p[1] -= 29 * Math.max(0, -z) * Math.abs(x);
  }, null, 21, style.display && { top: 26, color: dark });
}

function harness(a, style, torso, bag, body, cord) {
  const { dark, accent, light } = style;
  const webbing = shade(dark, 1.48);
  const lip = [[-1, 0, 0.6], [-0.86, 5, 1.15], [-0.52, 7, 0.92], [0.52, 7, 0.92], [0.86, 5, 1.15], [1, 0, 0.59]];
  for (const s of [-1, 1]) {
    const follow = (path) => path.map(([d, y]) => [s * d, y]);
    const outer = follow([[23, 116], [40, 138], [53, 185], [57, 284], [57, 365], [49, 420], [39, 447], [19, 469]]);
    welt(a, bag, outer, 15, black, 3, 0.081, tape);
    welt(a, bag, outer.map(([d, y]) => [d - 4 * s, y]), 4, shade(body, 1.94), 4);
    pullTab(a, bag, s * 56, s > 0 ? 348 : 331, cord, 8, s);
    const web = follow([[70, 117], [66, 197], [71, 278], [73, 356], [69, 412], [55, 454]]);
    welt(a, bag, web, 6, webbing, 3);
    const strap = follow([[103, 119], [115, 173], [126, 238], [132, 301], [136, 373], [136, 450],
      [134, 488], [131, 514], [128, 532]]);
    const end = welt(a, torso, strap, 46, dark, 8, 0.031, lip, 16);
    welt(a, torso, strap.slice(2, 6), 15, webbing, 16, 0.027, tape);
    // El tirante conserva el último canto del peto y el mismo perfil de
    // espuma al rodear el hombro hasta la presilla de la mochila.
    const bridge = [[165, 549, -68], [159, 561, -33], [154, 566, -4], [146, 562, 54],
      [139, 550, 99], [126, 531, 144], [112, 488, 176], [93, 440, 184]];
    const curve = a.studio ? stitchCurve(bridge, 2) : bridge;
    weave(a, [end, ...curve.map(([x, y, z]) => lip.map(([u, h, ao]) => {
      const rear = smooth((z - 64) / 84);
      return [metres([s * x - 23 * u, y + (h + 6 * s * u) * (1 - rear), z + h * rear]), ao];
    }))], dark, 0.031);
    for (const y of [239, 419]) {
      welt(a, torso, [[s * 131, y], [s * 131, y + 22]], 31, carbon, 20, 0.229, tape);
      facing(a, torso, [[s * 131, y + 5, 3], [s * 131, y + 17, 3]], black, 23);
    }
    // Cintas de compresión, pasador exterior y cinta suelta.
    for (const y of [185, 383]) {
      const band = follow([[39, y + 7], [58, y + 6], [75, y], [99, y - 9]]);
      welt(a, bag, band, 18, webbing, 6, 0.033, tape);
      welt(a, bag, [[54*s, y - 8], [54*s, y + 18]], 24, black, 10, 0.244, tape);
      facing(a, bag, [[54*s, y - 3, 4], [54*s, y + 12, 4]], accent, 14);
    }
    welt(a, bag, follow([[38, 129], [26, 163], [24, 178]]), 11, black, 5, 0.042, tape);
  }
  for (const [y, span, width] of [[121, 160, 41], [350, 45, 20]]) {
    const strap = Array.from({ length: 11 }, (_, i) => [180 + span * (i / 5 - 1), y]);
    const belt = (d, h, lift = 3) => torso(d, h, lift * (0.63 - 0.37 * Math.cos(d * rad)));
    welt(a, y === 121 ? belt : torso, strap, width, dark, 19, 0.031, tape, 22);
    const [x, h, z] = torso(180, y, 24);
    const size = width + 15;
    a.slab(x, h, z, size * 0.0014, size * 0.001, 0.014, carbon, 0.19);
    a.slab(x, h, z - 0.01, size * 0.00094, size * 0.00065, 0.011, black, 0.22);
    for (const s of [-1, 1])
      a.slab(x + s * size * 0.0005, h, z - 0.014, 0.006, size * 0.00059, 0.006, grey, 0.26);
  }
  const patch = [[0, 108, 13, 0], [0, 117, 18, 0], [0, 167, 22, -9], [0, 173, 21, -9]];
  flap(a, bag, patch, webbing, 5, 7);
  for (const y of [206, 243, 280]) {
    welt(a, bag, [[-7, y], [0, y - 1], [7, y]], 17, dark, 6, 0.038, tape);
    facing(a, bag, [[0, y - 4, 4], [0, y + 4, 4]], webbing, 9);
  }
  label(a, style, bag, 0, 366, 34, 86, light, 9);
}

function rucksack(a, style, torso) {
  // Respaldo plano, esquinas redondeadas, fondo de refuerzo y compresión
  // lateral. El arnés sigue el cuerpo en vez de atravesar los hombros.
  const { design, dark, trim, coat, light, shoulder, accent } = style;
  const body = {
    arista: trim, bruma: shoulder, umbra: coat, ritmo: shoulder,
    duna: shade(dark, 1.65), orbita: trim,
  }[design];
  const cord = design === 'arista' ? coat : design === 'orbita' ? light : trim;
  const bag = sewn(a, [
    [59, 82, 36, dark, 156, 0.72], [70, 114, 55, dark, 168], [93, 127, 66, dark, 176],
    [(x) => 105 + Math.abs(x) * 55, 131, 73, body, 180],
    [217, 134, 74, body, 179], [365, 143, 74, body, 172], [434, 133, 63, body, 166],
    [477, 103, 53, dark, 161], [491, 64, 34, dark, 160],
  ], a.studio ? 44 : style.detail ? 28 : 20, 0.044, (p, x) => {
    p[0] *= 1 + 0.18 * (1 - x * x);
    p[2] += 12 * x * x;
  }, style.detail && ((node, x, z) => {
    const y = node.p[1];
    gather(node, x, z, 4 * x*x * (fold(y - 188 - 29 * z, 27) + fold(y - 381 + 23 * z, 31)));
    node.ao *= 1 - 0.28 * bell(y - 455, 44);
  }), a.studio ? 23 : 31);
  if (style.detail) return harness(a, style, torso, bag, body, cord);
  for (const s of [-1, 1]) {
    const path = [[32, 132], [47, 161], [54, 220], [54, 365], [46, 434], [25, 474]];
    facing(a, bag, path.map(([angle, y]) => [s * angle, y, 3]), black, 4);
    facing(a, bag, path.map(([angle, y]) => [s * (angle - 4), y, 1.1]), shade(body, 1.85), 5);
    facing(a, bag, [[54*s, 305, 3], [54*s, 351, 2]], cord, 9);
    facing(a, bag, [[34*s, 122, 2], [25*s, 186, 3]], black, 5);
    facing(a, torso, [[117*s, 115, 3], [124*s, 192, 4], [129*s, 302, 7], [134*s, 401, 8],
      [138*s, 485, 8], [129*s, 529, 9], [99*s, 555, 11]], dark, 10, 2);
    a.strip([[0.11*s,0.432,0.177],[0.148*s,0.51,0.108],[0.16*s,0.551,0.038],[0.15*s,0.55,-0.05],[0.149*s,0.519,-0.11]], 0.024, dark, 0.042, 6);
    facing(a, torso, [[134*s, 407, 2], [138*s, 482, 2]], grey, 14);
    facing(a, torso, [[102*s, 99, 69], [102*s, 138, 69]], dark, 13, 10);
  }
  facing(a, torso, [[180, 99, 14], [180, 138, 14]], dark, 13, 3);
  facing(a, torso, [[180, 364, 47], [180, 384, 47]], dark, 16, 8);
  const [x, y, z] = torso(175, 374, 19);
  a.slab(x, y, z, 0.049, 0.033, 0.013, grey, 0.13);
  a.slab(x, y, z - 0.008, 0.031, 0.021, 0.008, dark);
  a.slab(...torso(180, 118, 17), 0.06, 0.044, 0.013, shade(dark, 1.5), 0.13);
  a.slab(...torso(180, 118, 25), 0.036, 0.025, 0.006, black, 0.115);
  facing(a, bag, [[0, 181, 7], [0, 285, 7]], shade(body, 1.5), 3, 2);
  for (const y of [195, 234, 273]) facing(a, bag, [[0, y, 8], [0, y + 13, 8]], dark, 5, 2);
  // Funda del piolet y cintas de compresión sujetas en el lateral.
  facing(a, bag, [[-19, 151, 6, 8], [-15, 174, 4, 6]], cord, 7, 2);
  for (const s of [-1, 1]) for (const h of [184, 382]) {
    facing(a, bag, [[67*s, h, 22, -9*s], [67*s, h + 18, 22, -9*s]], dark, 7, 4);
    facing(a, bag, [[52*s, h+4, 5], [52*s, h+25, 5]], accent, 10);
  }
  label(a, style, bag, 0, 352, 36, 90, light, 6);
}

function shellDetails(a, style, at, collar, pack) {
  const { design, coat, trim, dark, shoulder, accent, light } = style;
  const race = design === 'umbra', quilt = design === 'duna';
  const anorak = design === 'ritmo', block = design === 'orbita';
  const base = block ? shoulder : coat, plain = shade(base, 0.79);
  // Solape con el cuello de tormenta, también en la cremallera oblicua.
  const closure = (d, y, lift) => {
    if (y < 508) return at(d, y, lift);
    const neck = collar(d, y, lift);
    if (y > 538) return neck;
    const body = at(d, y, lift);
    return neck[2] < body[2] ? neck : body;
  };
  const zip = (y) => [design === 'bruma' ? 180 + Math.max(0, y - 280) * 0.072 : 180, y];
  const start = anorak ? 292 : at.levels[0] + 4;
  const stop = race ? 577 : anorak || block ? 601 : 590;
  const path = [start, ...at.levels.filter((y) => y > start + 5 && y < 505),
    509, 519, 538, 554, 569, stop].map(zip);
  if (quilt) {
    welt(a, closure, path, 41, shade(coat, 0.91), 3, 0.054, tape, 13);
    welt(a, closure, path.map(([d, y]) => [d + 4, y]), 3, plain, 5);
    for (const y of [83, 183, 285, 394, 482]) {
      snap(a, at, 180, y, dark, 6);
      snap(a, at, 180, y + 1, 0xe7be71, 8);
    }
    const p = closure(180, 553, 13);
    a.strip([closure(180, 584, 10), p], 0.005, steel, 0.55, 6);
    const ring = Array.from({ length: 15 }, (_, i) =>
      [p[0] + 0.014 * Math.cos(i * tau / 14), p[1] - 0.013 + 0.014 * Math.sin(i * tau / 14), p[2] - 0.003]);
    a.strip(ring, 0.0026, 0xe7be71, 0.62, 5);
  } else {
    zipper(a, closure, path, dark, race ? trim : steel, race ? trim : accent, anorak ? 21 : 16, 3);
    if (anorak) {
      // Canguro bajo el dibujo del cortavientos noventero.
      const pouch = [[180, 134, 30, -1], [180, 141, 32, -3], [180, 166, 32, -6],
        [180, 211, 31, -10], [180, 217, 29, -10]];
      flap(a, at, pouch, coat, 5, 16, 0.057);
      zipper(a, at, [[157, 211], [179, 201], [203, 193]], shoulder, trim, trim, 14, 8);
    }
  }
  const seam = { arista: 8, bruma: 8, umbra: 6, ritmo: 8, orbita: 9 }[design];
  if (!quilt) {
    const yoke = Array.from({ length: at.sides + 1 }, (_, i) => {
      const d = 360 * i / at.sides - 180;
      return [d, at.edge(seam, d) - 2];
    });
    welt(a, at, yoke, 4, plain, 1.8, 0.042, piping, 33);
  }
  const hem = Array.from({ length: at.sides + 1 }, (_, i) => {
    const d = 360 * i / at.sides;
    return [d, at.edge(0, d) + 7];
  });
  welt(a, at, hem, 4, dark, 1.7, 0.039, piping, 34);
  for (const s of [-1, 1]) {
    const edge = [[51, 53], [44, 129], [42, 199], [46, 247], [50, 304], [52, 347]];
    const last = race || anorak ? 4 : 6;
    if (!quilt) welt(a, at, edge.slice(0, last).map(([d, y]) => [s * d, y]), race ? 7 : 5, plain);
    if (!race && !anorak) {
      const low = pack ? 159 : 84, high = pack ? 278 : 229;
      const pocket = [[s * 130, low], [s * 135, low + 42], [s * 145, high - 24], [s * 146, high]];
      zipper(a, at, pocket, quilt ? plain : dark, quilt ? trim : grey, style.retro ? trim : accent, 12, 3, -s);
      welt(a, at, pocket.map(([d, y]) => [d - s * 3, y]), 9, base, 4, 0.038, tape);
    }
    if (!style.retro && !race && (design !== 'bruma' || s < 0)) {
      const chest = [[s * 166, 255], [s * 167, 327], [s * 169, pack ? 428 : 401]];
      zipper(a, at, chest, dark, grey, accent, 12, 3, s);
    }
    if (block) snap(a, at, 180 + s * 24, 74, steel, 5);
  }
  if (!pack) {
    const y = quilt ? 305 : race ? 342 : anorak ? 191 : 271;
    const color = block ? trim : quilt || anorak || design === 'bruma' ? dark : light;
    label(a, style, at, 0, y, block ? 34 : quilt ? 21 : 26, block ? 119 : quilt ? 61 : 74, color, 9);
  }
  const frontColor = design === 'arista' || quilt || block ? dark : light;
  const angle = design === 'bruma' ? 156 : 204;
  label(a, style, at, angle, block ? 491 : quilt ? 479 : 465, 14, 52, frontColor, 7);
}

function tailoredShell(style, pack) {
  const { design, coat, trim, dark, accent, light } = style;
  const a = new Garment();
  a.studio = style.studio;
  const race = design === 'umbra', down = design === 'duna';
  // La cinturilla tapa la articulación aun en la postura de descenso.
  if (!style.display) a.rings([
    [-0.057, 0.066, 0.048, dark, 0.003, 0.8],
    [-0.034, 0.105, 0.057, dark, 0.004],
    [0.012, 0.135, 0.077, dark, 0.006],
    [0.058, 0.148, 0.099, dark],
    [0.123, 0.133, 0.123, dark],
  ], 16);
  const gloss = style.detail ? race || style.retro ? 0.058 : 0.032 : race ? 0.088 : down ? 0.056 : 0.032;
  const at = sewn(a, jacketPattern(style), a.studio ? 80 : style.detail ? 40 : 24, gloss, (p, x, z, j) => {
    const waist = p[1] < 152;
    const hem = Math.max(0, 1 - p[1] / 150);
    if (!style.display && waist && !style.retro && !race)
      p[1] -= hem * 34 * Math.max(0, z);
    // El bajo se recoge por delante al apoyar el torso sobre los muslos.
    // Los lados mantienen la longitud, incluso con las caderas en flexión.
    if (!style.display && waist && z < 0) {
      // Quien charla de pie sólo necesita que caiga recto.
      const gather = style.cut ? 22 : design === 'arista' ? 61 : race || design === 'ritmo' ? 65 : 56;
      p[1] += hem * Math.min(1, -1.65 * z) * gather;
      p[2] += hem * z * 6;
    }
    // Holgura de la prenda sobre los omóplatos y pequeñas pinzas al fruncir.
    const tuck = race ? 1 : waist ? 5 : 2;
    const wave = tuck * Math.sin(17 * x + 1.8 * z + 0.37 * j);
    p[0] += x * wave;
    p[2] += z * wave + (z > 0 ? 5 : 0);
    p[1] += (down ? 5 : 3) * Math.sin(3 * x + z + 0.19 * j);
  }, style.detail && jacketDrape(style, pack), a.studio ? 12 : 17, style.display && { bottom: 69, color: dark });
  if (style.bibOnly) {
    const vest = new Garment();
    vest.studio = a.studio;
    montarPeto(vest, style, at, { weave, insignia });
    return vest.done();
  }
  const neck = collar(a, style);
  if (pack) rucksack(a, style, at);
  a.lod();
  if (style.detail) {
    shellDetails(a, style, at, neck, pack);
    if (style.bib) montarPeto(a, style, at, { weave, insignia });
    return a.done();
  }

  // La cremallera de Ritmo se detiene en el pecho. En Duna la tapa es
  // ancha y se abrocha sobre el relleno con corchetes de latón.
  const min = design === 'ritmo' ? 294 : at.levels[0] + 4;
  const front = (y) => design === 'bruma' ? 180 + Math.max(0, y - 280) * 0.076 : 180;
  const zip = [min, ...at.levels.filter((y) => y > min + 2 && y < 505), 509, 530, 551, 572];
  const closure = (angle, y, lift) => {
    const body = at(angle, Math.min(534, y), lift);
    if (y < 510) return body;
    const collar = neck(angle, y, lift);
    return y > 534 || collar[2] < body[2] ? collar : body;
  };
  const edge = zip.map((y) => [front(y), y, down ? 6.7 : 2.8]);
  facing(a, closure, edge, down ? shade(coat, 0.84) : dark, 3);
  if (down) {
    for (const y of [83, 183, 285, 394, 482]) snap(a, at, 180, y, 0xa47446, 7);
  } else {
    facing(a, closure, zip.map((y) => [front(y), y, race ? 1 : 0.7]), race ? trim : grey, 4.7);
  }
  const pull = down ? at(180, 501, 10) : closure(front(548), 548, 8);
  a.slab(...pull, 0.012, 0.038, 0.008, race ? trim : steel, 0.19);
  if (down) {
    const ring = Array.from({ length: 11 }, (_, i) =>
      [pull[0] + 0.014 * Math.cos(i * tau / 10), pull[1] - 0.026 + 0.014 * Math.sin(i * tau / 10), pull[2] - 0.005]);
    a.strip(ring, 0.0026, steel, 0.28);
  }
  if (!race) for (const s of [-1, 1]) {
    const low = design === 'ritmo' ? 69 : pack ? 164 : 92;
    const high = design === 'ritmo' ? 113 : pack ? 262 : 229;
    const stops = [low, ...at.levels.filter((y) => y > low + 5 && y < high - 5), high];
    const path = stops.map((y) => [180 + s * mix(48, 34, (y - low) / (high - low)), y, down ? 2.7 : 2.2]);
    facing(a, at, path, down ? shade(coat, 0.72) : dark, 5);
    facing(a, at, [[180 + 37*s, high - 27, 1.7], [180 + 34*s, high, 1.7]], style.retro ? steel : accent, 8);
    if (!style.retro && (design !== 'bruma' || s > 0)) {
      facing(a, at, [[180 + s * 17, 256, 1.4], [180 + s * 16, 337, 1.4], [180 + s * 14, 414, 1.4]], dark, 5);
      facing(a, at, [[180 + s * 16, 384, 1.7], [180 + s * 14, 414, 1.8]], accent, 9);
    }
  }
  if (!pack && !down && design !== 'ritmo') {
    // Pinzas traseras. Se interrumpen en el corte del canesú.
    const colour = design === 'orbita' ? style.shoulder : coat;
    for (const s of [-1, 1]) {
      const end = race ? 275 : 315;
      facing(a, at, [[46*s, 67, 0.9], [42*s, 193, 0.8], [48*s, end, 0.7]], shade(colour, 0.82), 4);
    }
  }
  if (design === 'orbita') {
    // Bordado amplio en el paño azul bajo el canesú, sin atravesar el pliegue.
    label(a, style, at, 0, 259, 38, 135, trim, 9);
    for (const s of [-1, 1]) snap(a, at, 180 + s * 24, 74, steel, 5);
  } else if (!pack) {
    const y = down ? 305 : race ? 342 : design === 'ritmo' ? 210 : 282;
    label(a, style, at, 0, y, down ? 21 : 26, down ? 63 : 76, down || design === 'ritmo' || design === 'bruma' ? dark : light);
  }
  const frontColor = design === 'arista' || down || design === 'orbita' ? dark : light;
  const angle = design === 'bruma' ? 156 : 204;
  label(a, style, at, angle, design === 'orbita' ? 491 : down ? 479 : 465, 14, 52, frontColor);
  if (style.bib) montarPeto(a, style, at, { weave, insignia });
  return a.done();
}

function shell(style, pack = true, display = false) {
  if (style?.design) return tailoredShell(style, pack);
  const a = new Garment(cloth(style, 0.399));
  if (!display) a.rings(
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
        [0.367, 0.208, 0.156, ember, 0.004],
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
        if (i < 11 && Math.abs(z) < 0.31) return style ? (i ? red : deep) : i === 8 ? petrol : ink;
        if (i < 16 && Math.abs(x) < 0.1 && z < 0 && !(style && col === ivory)) return red;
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

// En la vista de producto la postura es fija. Las dos mitades comparten
// el plano que biseca el ángulo de la articulación. El mismo anillo, con
// idénticas normales, se expresa en la base de cada hueso. En juego se
// conserva el solape flexible para admitir cualquier ángulo de descenso.
function jointCut(rows, upper, sleeve, style, drape) {
  if (!style.studio || !style.display) return drape;
  const top = sleeve ? V(-90, 294, -10) : V(-42, 440, 83);
  const bottom = sleeve ? V(-47, 266, 120) : V(-10, 450, -83);
  const length = bottom.length(), end = sleeve ? 300 : 460;
  const u = top.normalize(), v = bottom.normalize();
  const local = basis(upper ? u : v);
  const [right, axis, back] = basis(u.clone().add(v).normalize());
  const race = style.design === 'umbra', loose = style.design === 'ritmo';
  const radius = sleeve ? race ? 69 : loose ? 83 : 77 : race ? 75 : loose ? 91 : 84;
  const depth = radius + (sleeve ? 3 : 9);
  if (upper) rows.splice(0, 3, [0, radius, depth, rows[2][3]]);
  else {
    const first = rows.findIndex(([y]) => y > end - 20);
    const color = rows[first - 1][3];
    rows.splice(first, rows.length, [end, radius, depth, color]);
  }
  function fit(node, x, z, t) {
    const distance = node.p[1] - (upper ? 0 : end);
    drape(node, x, z, t);
    if (Math.abs(distance) >= 89) return;
    const k = smooth(Math.abs(distance) / 89);
    const bend = sleeve ? z : -z;
    const crease = (race ? 1 : 4) * fold(distance - 17 * x + 12 * z, 15) * (1 - 0.6 * bend);
    const wrinkle = crease + 1.8 * Math.sin(4 * t + distance / 37);
    const bulge = (sleeve ? 1 : -1) * (6 + 7 * Math.max(0, bend)**3);
    const offset = axis.clone().multiplyScalar(distance)
      .addScaledVector(right, (radius + wrinkle) * x)
      .addScaledVector(back, (depth + wrinkle) * z + bulge);
    for (let d = 0; d < 3; d++) {
      const position = offset.dot(local[d]) + (!upper && d === 1 ? length : 0);
      node.p[d] = mix(position, node.p[d], k);
    }
    node.ao = mix(0.96 - 0.11 * Math.max(0, -bend) + wrinkle * 0.013, node.ao, k);
    if (distance === 0) {
      const normal = right.clone().multiplyScalar(x / radius).addScaledVector(back, z / depth);
      node.normal = V(...local.map((axis) => axis.dot(normal))).normalize();
    }
  }
  fit.open = upper ? 'bottom' : 'top';
  return fit;
}

function trouserDrape(style, top) {
  const race = style.design === 'umbra', down = style.design === 'duna';
  const ease = race ? 0.26 : down ? 0.52 : style.design === 'ritmo' ? 1.24 : 1;
  return (node, x, z, t) => {
    const y = node.p[1], inner = Math.max(0, -x);
    const back = Math.max(0, z), front = Math.max(0, -z);
    if (top) {
      // La curva del tiro une los dos paños bajo la pelvis. La pinza
      // oblicua orienta la tela del muslo hacia la rótula.
      const seat = bell(y - 428, 89), quad = bell(y - 237, 129), knee = bell(y - 12, 72);
      // Por detrás la tela cuelga entre las dos perneras. Sin este relleno el
      // tiro se hunde y el pantalón de esquí parece una malla ceñida.
      const span = inner * back * bell(y - 409, 118);
      node.p[0] += seat * (6 * x - 13 - 24 * inner * z*z) - quad * 3 * inner - 37 * span;
      node.p[1] += 9 * inner * bell(y - 501, 57);
      node.p[2] += seat * (12 * back + 33 * inner * z) - 13 * quad * front + 47 * span;
      node.p[2] -= 10 * knee * front**4 - 6 * knee * back;
      const dart = fold(y - 362 - 34 * x - 25 * z, 17) * (0.32 + 0.68 * inner);
      const thigh = fold(y - 288 - 81 * x + 13 * z, 20) * (1 - 0.88 * Math.max(0, x));
      const bend = fold(y - 103 + 33 * x + 26 * z, 17) + 0.8 * fold(y - 145 - 36 * x + 9 * z, 15);
      const tension = Math.sin(6 * t + y / 75) * quad;
      gather(node, x, z, ease * (13 * dart + 7 * thigh + 10 * bend + 3.8 * tension));
      node.ao *= 1 - 0.32 * inner**3 * (1 - 0.7 * back) - 0.18 * bell(y - 438, 54) - 0.14 * bell(y + 39, 27);
    } else {
      const calf = bell(y - 271, 88), boot = bell(y - 143, 59);
      node.p[2] += 13 * back * calf - 7 * front**5 * calf;
      node.p[0] += 3 * x * calf - 5 * bell(y - 429, 38) * x;
      // Cuando las dos pinzas se cruzan la tela forma un único resalte.
      const pleats = 12 * fold(y - 351 + 31 * x, 17) + 10 * fold(y - 384 - 24 * x, 16);
      const knee = 11 * Math.tanh(pleats / 11);
      const wrinkle = Math.sin(7 * t - y / 61 + Math.cos(3 * t)) * boot;
      const crease = fold(y - 191 - 19 * z + 28 * x, 15) + 0.75 * fold(y - 244 + 38 * z + 8 * x, 21);
      gather(node, x, z, ease * (knee * (0.65 + 0.35 * z) + 5.3 * wrinkle + 8 * crease));
      node.ao *= 1 - 0.25 * bell(y - 433, 46) - 0.15 * inner * inner;
    }
  };
}

function trouserDetails(a, at, style, top) {
  const { design, pants, dark, coat, trim, accent, light } = style;
  const race = design === 'umbra', down = design === 'duna', block = design === 'orbita';
  const cargo = design === 'arista', loose = design === 'ritmo';
  const thread = shade(pants, 0.68), stripe = down ? light : block || race ? trim : cargo ? shade(pants, 1.89) : accent;
  if (top) {
    // Recorte sobre la rodilla. La costura sube al aproximarse a la rótula.
    const join = style.display && a.studio ? 3 : 5;
    const arc = Array.from({ length: 19 }, (_, i) => [45 + 15 * i, at.edge(join, 45 + 15 * i)]);
    welt(a, at, arc, 6, thread, 2, 0.042, piping, 26);
    welt(a, at, [[-63, 84], [-66, 175], [-73, 293], [-76, 366]], 4, thread);
    welt(a, at, [[72, 81], [71, 158], [69, 269], [69, 345], [76, 412]], 6, stripe);
    if (race) {
      flap(a, at, [[124, 115, 11], [126, 158, 19], [126, 285, 16], [122, 329, 9]], dark, 6, 6, 0.058);
      for (const y of [145, 183, 221])
        welt(a, at, [[111, y - 11], [125, y], [141, y + 11]], 10, trim, 8, 0.061, tape);
    } else {
      // Cremallera de ventilación con tapeta sobre el borde de la cadera.
      const vent = [[81, 137], [82, 221], [81, 333], [88, 385]];
      zipper(a, at, vent, dark, grey, down ? trim : accent, 12, 3);
      if (cargo || loose || design === 'bruma') {
        const panel = loose ? coat : shade(pants, cargo ? 1.34 : 1.18);
        const pocket = [[121, 139, 23, -4], [124, 146, 28, -5], [128, 267, 35, -7],
          [129, 301, 36, -7], [129, 312, 34, -6]];
        flap(a, at, pocket, panel, cargo || loose ? 11 : 7, 9);
        welt(a, at, [[98, 151], [98, 213], [97, 283]], 8, shade(panel, 0.77), 9);
        zipper(a, at, [[101, 298], [126, 294], [159, 288]], dark, grey, accent, 13, 14);
        if (cargo || loose) {
          flap(a, at, [[129, 276, 31, -8], [129, 282, 36, -7], [129, 309, 36, -6], [129, 316, 35, -6]],
            loose ? dark : pants, 5, 9, 0.033, 15);
          for (const d of [106, 151]) snap(a, at, d, d === 106 ? 295 : 289, accent, 22);
        }
        label(a, style, at, 120, 225, 28, 52, loose ? dark : light, 19);
      } else {
        zipper(a, at, [[121, 229], [124, 313], [137, 364]], thread, steel, stripe, 9);
      }
    }
    label(a, style, at, 45, 271, 28, 52, race || down ? trim : light, 8);
  } else {
    const seam = Array.from({ length: 13 }, (_, i) => [15 * i - 90, at.edge(10, 15 * i - 90) - 2]);
    welt(a, at, seam, 6, thread, 2, 0.035, piping, 28);
    if (race) {
      flap(a, at, [[180, 163, 16], [180, 205, 34], [180, 312, 39], [180, 355, 33], [180, 362, 27]],
        dark, 13, 9, 0.213);
      for (const s of [-1, 1])
        welt(a, at, [[180 + s*9, 197], [180 + s*24, 311], [180 + s*22, 353]], 8, trim, 15, 0.26, tape);
    } else {
      // Parche anticorte en la cara interior. El bajo tiene una segunda
      // costura y una abertura exterior para pasar el empeine de la bota.
      flap(a, at, [[-85, 94, 31, 0], [-83, 106, 32, 1], [-84, 166, 25, 16], [-84, 183, 16, 11]],
        shade(dark, 1.12), 5, 7, 0.067);
      const path = [[71, 94], [72, 155], [72, 205], [73, 271], [72, 339]];
      welt(a, at, path, down || block ? 10 : 6, stripe, 3, 0.04, tape);
      zipper(a, at, [[84, 91], [85, 154], [83, 221]], dark, grey, stripe, 11, 3);
      const hem = Array.from({ length: 17 }, (_, i) => [i * 22.5, at.edge(2, i * 22.5)]);
      welt(a, at, hem, 5, thread, 2, 0.039, piping, 28);
      snap(a, at, 98, 113, steel, 6);
    }
  }
}

function trouserRack(style, rows, drape) {
  // En la postura de producto de maniqui.js cada pierna tiene una base
  // inclinada distinta. Ambos medios patrones llegan al mismo cinturón
  // horizontal pasando las cotas del expositor a la base del muslo.
  const up = V(-42, 440, 83).normalize(), back = V(0, -83, 440).normalize();
  const right = V().crossVectors(up, back).normalize();
  const local = (x, y, z) => {
    const p = V(x - 140, y - 450, z + 83);
    return [p.dot(right), p.dot(up), p.dot(back)];
  };
  const { design, dark, pants, accent, trim } = style;
  const belt = shade(pants, design === 'duna' ? 0.75 : 0.82);
  rows.splice(11, rows.length, [447, 101, 114, pants], [454, 102, 115, dark],
    [461, 102, 115, belt], [499, 102, 115, belt], [505, 101, 113, dark], [510, 100, 112, dark]);
  function waist(x, z, y, lift) {
    const tuck = smooth((y - 814) / 81), rim = smooth((y - 879) / 15);
    const w = 195 - 24 * tuck + 5 * rim + lift, d = 146 - 13 * tuck + 5 * rim + lift;
    return local(x * w - 0.71, y, z * d + 6);
  }
  function fit(node, x, z, t) {
    const h = node.p[1];
    if (drape) drape(node, x, z, t);
    if (h < 287) return;
    const k = smooth((h - 287) / 119);
    const arc = (t + Math.PI / 4) % tau;
    const cut = arc <= tau * 0.75;
    // La entrepierna acaba bajo la cintura y las dos mitades comparten
    // una sola abertura para el torso.
    if (h >= 390 && arc >= tau * 0.75 - 1e-8) node.open = true;
    const u = cut ? Math.sin(arc * 2 / 3) : -0.024 * Math.sin((arc - tau * 0.75) * 2);
    const v = cut ? Math.cos(arc * 2 / 3) : -Math.cos((arc - tau * 0.75) * 2);
    const p = waist(u, v, 450 + 0.955 * h, 0);
    for (let i = 0; i < 3; i++) node.p[i] = mix(node.p[i], p[i], k);
    node.ao = mix(node.ao, cut ? 1 : 0.61, k);
  }
  function lining(a, sides, vertex) {
    const steps = sides * 3 / 4;
    let rim = Array.from({ length: steps + 1 }, (_, i) => vertex((i + sides * 7 / 8) % sides));
    for (const [y, lift, ao] of [[935, -7, 0.66], [901, -19, 0.45], [851, -48, 0.13]]) {
      const inner = rim.map((_, i) => {
        const t = Math.PI * i / steps, x = Math.sin(t), z = Math.cos(t);
        const p = metres(waist(x, z, y, lift));
        const normal = V(-x, y === 935 ? 1 : 0.19, -z).normalize();
        return a.pt(p, V(normal.dot(right), normal.dot(up), normal.dot(back)), dark, ao, 0.026);
      });
      for (let i = 0; i < steps; i++) a.quad(rim[i + 1], rim[i], inner[i], inner[i + 1]);
      rim = inner;
    }
    for (let i = 1; i < steps; i++) a.index.push(rim[0], rim[i], rim[i + 1]);
  }
  function finish(a) {
    const at = (deg, y, lift = 3) => metres(waist(Math.sin(deg * rad), Math.cos(deg * rad), y, lift));
    const loops = design === 'umbra' ? [63, 135] : [21, 76, 136];
    for (const angle of loops) {
      welt(a, at, [[angle, 879], [angle, 893], [angle, 919], [angle, 933]], 21, pants, 5, 0.041, tape);
      for (const y of [886, 925]) facing(a, at, [[angle, y - 1, 3], [angle, y + 1, 3]], dark, 8);
    }
    const fastener = style.retro ? trim : accent;
    welt(a, at, [[178, 806], [178, 844], [178, 882]], 6, dark, 4);
    welt(a, at, [[169, 907], [175, 907], [180, 907]], 29, dark, 6, 0.213, tape);
    snap(a, at, 174, 907, fastener, 11);
    if (style.detail) {
      const strip = Array.from({ length: 10 }, (_, i) => [i * 20, 891]);
      welt(a, at, strip, 4, dark, 3, 0.039, piping, 31);
      welt(a, at, [[13, 858], [28, 852], [48, 833]], 13, dark, 5, 0.069, tape);
      welt(a, at, [[14, 863], [29, 857], [48, 838]], 5, pants, 6);
    }
  }
  return { fit, finish, lining };
}

function tailoredLeg(top, style) {
  const a = new Garment();
  a.studio = style.studio;
  const { design, pants, dark, coat, trim, accent, light } = style;
  const race = design === 'umbra', down = design === 'duna';
  const cargo = design === 'arista', loose = design === 'ritmo';
  const guard = (x) => x < -0.62 ? dark : pants;
  const flank = (x) => {
    if (design === 'orbita' && x > 0.91) return coat;
    if (loose && x > 0.91) return style.shoulder;
    if (race && x > 0.9) return accent;
    if (x > 0.91 && !down) return shade(pants, 1.22);
    return pants;
  };
  const reinforcement = shade(pants, race ? 0.76 : cargo || loose ? 0.91 : 0.965);
  const knee = (x, z) => z < -0.32 ? reinforcement : pants;
  const thigh = [
    [-51, 65, 74, knee, -4, 0.9], [-26, 79, 91, knee, -6], [7, 83, 95, knee, -6],
    [(x, z) => 46 - 16*z, 84, 94, knee, -4],
    [(x, z) => 70 - 23*z, 84, 94, knee, -3, 0.93],
    [(x, z) => 92 - 21*z, 88, 98, flank, -1],
    [134, 89, 100, flank], [172, 92, 103, flank],
    [264, 100, 112, flank], [346, 103, 119, flank, 0, 0.93],
    [412, 106, 121, pants, 5], [459, 103, 116, pants, 7],
    [496, 94, 103, pants, 8], [521, 77, 89, pants, 7],
    [546, 49, 59, pants, 5], [555, 22, 32, pants],
  ];
  const shin = [
    [74, 84, 89, dark], [87, 89, 91, dark], [98, 91, 93, guard],
    [139, 94, 97, guard], [163, 91, 91, guard, 0, 0.84], [184, 96, 95, guard],
    [(x,z) => 217 + (loose ? 33 : 11)*z, 87, 89, loose ? accent : flank],
    [(x,z) => 247 + (loose ? 33 : 11)*z, 83, 87, loose ? coat : flank],
    [(x,z) => 277 + (loose ? 33 : 11)*z, 83, 87, flank],
    [324, 84, 88, flank], [(x,z) => 352 + 16*z, 85, 90, knee],
    [(x,z) => 375 + 15*z, 82, 86, knee, 0, 0.94],
    [(x,z) => 396 + 10*z, 85, 91, knee, -4], [438, 83, 95, knee, -6],
    [464, 79, 93, knee, -5], [484, 73, 87, knee, -3], [504, 47, 63, knee],
  ];
  const gleam = race ? style.detail ? 0.061 : 0.081 : 0.032;
  const drape = style.detail && trouserDrape(style, top);
  const rack = top && style.display && trouserRack(style, thigh, drape);
  const rows = top ? thigh : shin;
  const fit = jointCut(rows, top, false, style, rack ? rack.fit : drape);
  const at = sewn(a, rows, a.studio ? 40 : style.detail ? 24 : 16, gleam, (p, x, z, j) => {
    if (fit?.open && j === (top ? 0 : rows.length - 1)) return;
    const y = p[1];
    // Entrepierna estrecha, volumen exterior en el pantalón suelto. El
    // elástico de carreras entra en la bota y la campana de Duna la tapa.
    const extra = cargo ? 6 : loose ? 9 : race ? -9 : down ? -5 : design === 'bruma' ? -2 : 1;
    const cuff = top ? 0 : Math.max(0, 1 - (y - 74) / 135);
    const add = extra + cuff * (race ? -12 : down ? 21 : loose ? -12 : 0);
    if (down && cuff > 0) {
      // El pantalón de campana cubre la caña vintage y se recoge hacia
      // la puntera, con algo de holgura en el lado de las palancas.
      p[1] -= cuff * (42 + 13 * z);
      p[2] -= cuff * 8 * Math.max(0, -z);
    }
    const ripple = race ? 0 : 2.4 * Math.sin(x * 5 + z * 2 + j);
    p[0] += x * ((x < 0 && add > 0 ? 0.25 : 1) * add + ripple);
    if (top) p[0] -= Math.max(0, y - 445) * 0.37;
    p[2] += z * (add + ripple);
    if (!rack || y < 406) p[1] += (race ? 2 : 5) * Math.sin(2.6*x + 1.8*z + j * 0.44);
  }, fit, a.studio ? 13 : style.detail ? 17 : Infinity,
    style.display && (top ? { waist: rack.lining } : { bottom: 69, color: dark }));
  a.lod();
  if (rack) rack.finish(a);
  if (style.detail) {
    trouserDetails(a, at, style, top);
    return a.done();
  }
  if (!top && !race) {
    // Pinza de flexión detrás de la rodilla y refuerzo anticorte del bajo.
    facing(a, at, [[0, 359, 54, 6], [0, 364, 54, 6]], shade(pants, 0.8), 3, 7);
    facing(a, at, [[-85, 100, 25], [-85, 142, 25], [-85, 167, 16, 8]], shade(dark, 1.12), 4, 4);
  }
  if (top) {
    if (cargo || loose) {
      // Bolsillo de fuelle con solapa inclinada y broche de presión.
      const cloth = cargo ? shade(pants, 1.43) : coat;
      facing(a, at, [[92, 154, 23, -8], [92, 174, 33, -8], [92, 264, 32, -8], [92, 298, 31, -8]], cloth, 8, 4);
      facing(a, at, [[92, 265, 33, -11], [92, 308, 32, -6]], dark, 13, 4);
      snap(a, at, 75, 287, accent, 15);
      snap(a, at, 110, 279, accent, 15);
      label(a, style, at, 91, 217, 31, 57, cargo ? light : dark, 14);
    } else {
      if (race) {
        facing(a, at, [[122, 114, 13], [126, 179, 17], [126, 284, 15], [122, 337, 9]], dark, 6, 2);
        for (const y of [145, 183, 221])
          facing(a, at, [[125, y, 15, 11], [125, y + 9, 15, 11]], trim, 9, 2);
      } else {
        const color = design === 'orbita' ? trim : down ? light : accent;
        facing(a, at, [[74, 94, 3], [72, 179, 3], [68, 274, 3], [63, 374, 3]], color);
        facing(a, at, [[116, 218, 3], [116, 277, 3], [123, 357, 3]], dark, 4);
        facing(a, at, [[120, 316, 3], [123, 348, 3]], color, 6);
      }
      label(a, style, at, 46, 265, 31, 58, race || down ? trim : light);
    }
  } else if (race) {
    // Protector precurvado, con dos nervios a media caña.
    facing(a, at, [[180, 161, 17], [180, 211, 34], [180, 312, 39], [180, 360, 32]], dark, 9, 5, 0.156);
    for (const s of [-1, 1])
      facing(a, at, [[180 + s*9, 192, 2], [180 + s*24, 315, 3], [180 + s*22, 355, 2]], trim, 12, 1, 0.17);
  } else {
    const color = design === 'orbita' ? trim : down ? light : cargo ? shade(pants, 1.75) : accent;
    facing(a, at, [[74, 106, 3], [73, 139, 3], [73, 164, 3], [73, 185, 3],
      [72, 217, 3], [72, 278, 3], [72, 346, 3]], down || design === 'orbita' ? color : dark, 4);
    facing(a, at, [[72, 286, 4], [72, 322, 4]], color, 6);
  }
  return a.done();
}

function leg(top, style) {
  if (style?.design) return tailoredLeg(top, style);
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
      (p, x, z, i) => (style && i > 9 ? ink : x > 0.84 && i > 4 ? (style ? petrol : carbon) : undefined)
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
        if (style && i < 4) return ink;
        if (i < 6 && x < -0.65) return style ? ink : black;
        if (i > 8 && z < -0.65) return style ? ink : carbon;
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
function sleeveDrape(style, upper) {
  const race = style.design === 'umbra', down = style.design === 'duna';
  const fullness = race ? 0.36 : down ? 0.52 : style.retro ? 0.91 : 0.82;
  return (node, x, z, t) => {
    const y = node.p[1];
    if (upper) {
      // La copa sigue el deltoides y el forro se hunde bajo el brazo. El
      // codo sobresale por detrás, con dos pinzas en la cara opuesta.
      const cap = bell(y - 278, 86), armpit = bell(y - 232, 93);
      const shoulder = smooth((y - 314) / 78);
      node.p[0] += 8 * cap - 18 * bell(y - 365, 46) + 10 * armpit * Math.max(0, -x);
      node.p[1] -= shoulder * (20 + 6 * z);
      node.p[2] += 11 * bell(y - 14, 53) + 6 * z * cap - 7 * bell(y - 183, 76);
      const inset = bell(y - 296, 64) * Math.max(0, -x);
      node.p[0] -= 18 * inset;
      node.p[2] += 14 * z * inset;
      const flex = 0.59 - 0.41 * z;
      const crease = fold(y - 61 - 35 * x - 14 * z, 15) + 0.8 * fold(y - 104 + 33 * x + 27 * z, 17);
      const tension = fold(y - 212 - 78 * x + 31 * z, 25) * (1 - 0.65 * x);
      const long = Math.sin(7 * t + y / 75) * bell(y - 200, 125);
      gather(node, x, z, fullness * (10.4 * flex * crease + 6 * tension + 3 * long));
      node.ao *= 1 - 0.38 * Math.max(0, -x) ** 2 * armpit - 0.13 * bell(y - 9, 44);
    } else {
      const cuff = bell(y - 177, 42);
      const wrinkle = Math.sin(10 * t + y / 45) * cuff + 0.48 * Math.cos(5 * t - y / 37);
      const bend = fold(y - 227 - 36 * z + 33 * x, 14) + fold(y - 259 + 19 * z - 29 * x, 16);
      gather(node, x, z, fullness * (5 * wrinkle + 9 * bend * (0.74 - 0.24 * z)));
      node.p[2] += 6 * bell(y - 287, 61) - 5 * bell(y - 180, 39);
      node.ao *= 1 - 0.12 * bell(y - 295, 36) - 0.21 * bell(y - 125, 30);
    }
  };
}

function sleeveDetails(a, at, style, upper) {
  const { design, coat, shoulder, trim, accent, dark, light } = style;
  const race = design === 'umbra', down = design === 'duna';
  const block = design === 'orbita', loose = design === 'ritmo';
  const technical = design === 'bruma' || design === 'arista';
  const ground = block || loose ? shoulder : coat;
  if (upper) {
    // Costura raglán y pinza curva desde el tríceps hasta el codo.
    const tip = block || design === 'arista' ? coat : shoulder;
    const seam = [[20, 33], [29, 66], [34, 111], [30, 159], [17, 200]];
    welt(a, at, seam, 5, shade(ground, 0.77));
    welt(a, at, [[9, 212], [2, 255], [6, 289], [17, 318], [41, 337], [76, 349]], 5,
      shade(design === 'arista' ? shoulder : tip, 0.77));
    if (!down) {
      const join = style.display && a.studio ? 5 : 7;
      const hem = Array.from({ length: 19 }, (_, i) => [i * 15 - 60, at.edge(join, i * 15 - 60) - 1]);
      welt(a, at, hem, 4, shade(ground, 0.77), 2, 0.041, piping, 26);
    }
    const y = down ? 280 : block ? 290 : 261;
    const color = design === 'arista' || block || down || loose ? dark : race ? trim : light;
    if (loose) {
      flap(a, at, [[81, 212, 2], [81, 229, 9], [81, 279, 29], [81, 286, 30]], trim, 4, 6);
      label(a, style, at, 82, 261, 24, 35, color, 9);
    } else label(a, style, at, 82, y, down ? 27 : 33, down ? 42 : 55, color, 6);
    if (technical) zipper(a, at, [[113, 159], [116, 218], [121, 296]], dark, grey, accent, 10, 4);
    if (race) {
      flap(a, at, [[84, 26, 19], [84, 51, 32], [84, 102, 27], [84, 121, 15]], dark, 6, 7, 0.076);
      for (const h of [61, 82, 103]) welt(a, at, [[64, h - 9], [83, h], [104, h + 8]], 8, trim, 8);
    }
  } else {
    welt(a, at, [[20, 153], [24, 191], [23, 243], [19, 269], [8, 294]], 5, shade(ground, 0.78));
    if (race) {
      flap(a, at, [[81, 156, 17], [79, 181, 32], [76, 261, 28], [76, 291, 13]], dark, 10, 8, 0.19);
      for (const y of [187, 217, 247])
        welt(a, at, [[56, y + 10], [80, y], [104, y - 10]], 10, accent, 12, 0.2, tape);
    } else if (technical) {
      flap(a, at, [[73, 176, 21], [73, 185, 29], [71, 258, 27], [71, 269, 20]], shade(coat, 0.94), 6, 8);
      zipper(a, at, [[96, 188], [94, 219], [91, 255]], design === 'arista' ? trim : dark, grey, accent, 9, 7);
    } else if (block) {
      welt(a, at, [[89, 141], [92, 176], [101, 236]], 21, trim, 5, 0.039, tape);
    }
    // Cierre de la bocamanga. La lengüeta pisa la cinta ajustable.
    const base = technical || race ? dark : shoulder;
    welt(a, at, [[-7, 141], [23, 141], [72, 143], [118, 143], [152, 144]], 25, base, 5, 0.042, tape, 15);
    flap(a, at, [[65, 130, 23], [69, 135, 27], [70, 154, 28], [67, 159, 24]], shade(base, 1.54), 5, 7, 0.077, 7);
    if (style.retro) snap(a, at, 79, 144, steel, 14);
    else facing(a, at, [[84, 135, 4], [84, 153, 4]], accent, 14);
  }
}

function tailoredSleeve(upper, style) {
  const { design, coat, shoulder, trim, accent, dark, light } = style;
  const a = new Garment();
  a.studio = style.studio;
  const race = design === 'umbra', down = design === 'duna';
  const block = design === 'orbita', loose = design === 'ritmo';
  const technical = design === 'bruma' || design === 'arista';
  const panel = (x, z) => {
    if (block) return z < -0.35 ? coat : shoulder;
    if (race) return x > 0.7 ? dark : coat;
    if (loose) return shoulder;
    if (x < -0.72) return design === 'arista' ? trim : shoulder;
    return coat;
  };
  // Con el brazo en jarras el refuerzo interior asomaría por el codo a trozos.
  const elbow = style.cut && technical ? coat : panel;
  let rows;
  if (down) {
    rows = upper ? downRows([
      [-38, 63, 67, coat], [21, 72, 74, coat], [99, 76, 78, coat],
      [170, 80, 79, trim], [198, 83, 81, accent], [223, 85, 84, shoulder],
      [255, 88, 85, coat], [307, 90, 92, coat], [353, 70, 75, coat], [382, 24, 43, coat],
    ], 8) : downRows([
      [119, 53, 53, shoulder], [151, 68, 66, coat], [212, 74, 69, coat],
      [275, 73, 72, coat], [340, 62, 65, coat],
    ], 8);
  } else if (upper) {
    const stripe = (y) => (x, z) => y - (loose ? 39 : block ? 28 : race ? 54 : 17) * x + (loose ? 27 : 8) * z;
    let bands;
    if (design === 'arista') {
      bands = [[stripe(176), 88, 86, trim], [stripe(189), 89, 87, shoulder],
        [stripe(209), 90, 88, coat], [stripe(220), 92, 89, shoulder]];
    } else if (design === 'bruma') {
      bands = [[stripe(172), 84, 83, trim], [stripe(182), 85, 84, shoulder]];
    } else if (race) {
      bands = [[stripe(165), 79, 81, accent], [stripe(189), 81, 82, trim],
        [stripe(201), 83, 84, shoulder]];
    } else if (block) {
      bands = [[stripe(202), 92, 91, trim], [stripe(250), 93, 92, dark], [stripe(260), 95, 92, coat]];
    } else {
      bands = [[stripe(154), 94, 90, accent], [stripe(205), 96, 93, trim],
        [stripe(223), 98, 94, coat], [stripe(252), 99, 97, shoulder]];
    }
    const crown = block ? coat : shoulder;
    const w = race ? 90 : loose || block ? 106 : 100;
    rows = [
      [-49, 38, 43, elbow], [-32, 57, 64, elbow], [-12, 71, 77, elbow], [18, 75, 79, elbow],
      [34, 73, 74, elbow, 1, 0.84], [54, 82, 81, panel], [88, 79, 80, panel, 1, 0.9],
      ...bands, [304, w, w - 3, crown], [336, w - 9, w - 11, crown],
      [363, 68, 72, crown], [383, 26, 43, crown],
    ];
  } else {
    const cuff = technical || race ? dark : shoulder;
    const stripe = (y) => (x, z) => y + (loose ? 28 : 11) * z;
    const w = race ? 69 : loose || block ? 85 : design === 'bruma' ? 74 : 79;
    const wrist = loose ? coat : panel;
    rows = [
      [113, 56, 55, cuff], [132, 61, 60, cuff], [143, 72, 70, wrist],
      [151, w - 3, w - 5, wrist], [161, w - 7, w - 8, wrist, 0, 0.85],
      [178, w + 1, w - 2, wrist], [stripe(216), w, w - 4, loose ? accent : panel],
      [stripe(245), w - 1, w - 4, loose ? trim : panel], [stripe(260), w, w - 2, panel],
      [298, w, w, elbow], [319, w - 4, w - 5, elbow, 0, 0.97],
      [338, 56, 59, elbow], [352, 32, 35, elbow],
    ];
  }
  const gloss = style.detail ? race || style.retro ? 0.057 : 0.033 : race ? 0.083 : down ? 0.057 : 0.033;
  const fit = jointCut(rows, upper, true, style, style.detail && sleeveDrape(style, upper));
  const at = sewn(a, rows, a.studio ? 40 : style.detail ? 24 : down ? 12 : 14, gloss, (p, x, z, j) => {
    if (fit?.open && j === (upper ? 0 : rows.length - 1)) return;
    p[1] += (upper ? 1 : Math.min(1, Math.max(0, (p[1] - 140) / 45))) * (down ? 5 : 8) * z;
    if (!race) {
      const t = Math.sin(4.3 * x + 1.7 * z + 0.69 * j) * (loose ? 4 : 2);
      p[0] += t * x;
      p[2] += t * z;
    }
  }, fit, a.studio ? 11 : 14, style.display && !upper && { bottom: 40, color: dark });
  a.lod();
  if (style.detail) {
    sleeveDetails(a, at, style, upper);
    return a.done();
  }
  if (upper) {
    const y = down ? 280 : block ? 290 : 261;
    const color = design === 'arista' || block || down || loose ? dark : race ? trim : light;
    if (loose) {
      facing(a, at, [[82, 212, 2], [82, 285, 28]], trim, 5, 4);
      label(a, style, at, 82, 261, 24, 35, color, 9);
    } else label(a, style, at, 82, y, down ? 27 : 33, down ? 42 : 55, color, 6);
    if (technical) {
      facing(a, at, [[114, 157, 2.8], [116, 218, 2.8], [118, 294, 2.8]], dark, 6);
      facing(a, at, [[117, 258, 3.6], [118, 286, 3.6]], accent, 8);
    }
  } else if (race) {
    facing(a, at, [[81, 156, 17], [79, 202, 32], [76, 273, 28], [76, 298, 13]], dark, 7, 4, 0.133);
    for (const y of [187, 217, 247]) facing(a, at, [[80, y, 24, -10], [80, y + 10, 24, -10]], accent, 9, 3);
  } else if (style.retro) {
    if (block) facing(a, at, [[89, 141, 9], [92, 176, 12], [101, 236, 11]], trim, 4, 2);
    snap(a, at, 72, 151, steel, 8);
  } else {
    facing(a, at, [[60, 144, 30], [60, 164, 29]], dark, 6, 4);
    facing(a, at, [[75, 149, 7], [75, 161, 7]], accent, 8);
    if (design === 'arista') {
      // Funda para el forfait, con la boca en el canto del antebrazo.
      facing(a, at, [[70, 181, 18], [68, 196, 24], [65, 245, 23], [64, 261, 20]], shade(coat, 0.88), 6, 3);
      facing(a, at, [[87, 190, 2], [85, 247, 2]], trim, 8);
      facing(a, at, [[85, 230, 3], [85, 248, 3]], light, 10);
    }
  }
  return a.done();
}

function sleeve(upper, style) {
  if (style?.design) return tailoredSleeve(upper, style);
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
        [0.1, 0.07, 0.068, red],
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
    if (!upper && i > 2 && i < 11 && x < -0.61) return style ? red : ink;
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

// Las dos cúpulas de Duna tienen ejes ópticos distintos. Se cosen las
// secciones concéntricas de vidrio a un aro grueso con junta interior.
function stitchCurve(rows, steps = 3) {
  // Interpolación local sin rebasar los extremos de una hebilla o tobera.
  const path = [rows[0]];
  for (let j = 1; j < rows.length; j++) {
    const p = rows[j - 1], q = rows[j], left = rows[j - 2], right = rows[j + 1];
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      path.push(p.map((v, i) => {
        const f = q[i] - v, l = left ? v - left[i] : f, r = right ? right[i] - q[i] : f;
        const a = l * f > 0 ? 2 * l * f / (l + f) : 0;
        const b = r * f > 0 ? 2 * r * f / (r + f) : 0;
        return mix(v, q[i], smooth(t)) + t * (1 - t) * (a * (1 - t) - b * t);
      }));
    }
    path.push(q);
  }
  return path;
}

function bubbleGoggles(a, style) {
  const n = a.studio ? 72 : style.detail ? 40 : 24;
  for (const s of [-1, 1]) {
    const eye = (x, y, d) => metres([s * (66 + 0.5 * d) + 0.866 * x, y - 3, -146 + s * 0.5 * x - 0.866 * d]);
    const normal = (x, y) => V(s * 0.5 + 0.73 * x, 0.88 * y, -0.866 + s * 0.42 * x).normalize();
    const centre = a.pt(eye(0, 0, 26), normal(0, 0), style.lens, 1, -1);
    function ring(r, d, c, gloss, join) {
      const start = a.count;
      for (let i = 0; i < n; i++) {
        const x = r * Math.cos(i * tau / n), y = r * Math.sin(i * tau / n);
        const next = start + (i + 1) % n;
        const k = a.pt(eye(66 * x, 59 * y, d), normal(x, y), c, 1, gloss);
        if (join) a.quad(k - n, next - n, next, k);
        else if (gloss < 0) a.index.push(centre, next, k);
      }
    }
    const panes = a.studio ? 14 : 8;
    for (let j = 1; j <= panes; j++) {
      const r = 0.824 * j / panes;
      ring(r, 26 - 23 * r * r, style.lens, -1, j > 1);
    }
    if (a.studio) {
      const { trim, lens, light, dark } = style;
      function rim(sections, gloss) {
        weave(a, sections.map(([r, d, color]) => Array.from({ length: n + 1 }, (_, i) => {
          const t = tau * i / n;
          return [eye(66 * r * Math.cos(t), 59 * r * Math.sin(t), d), 1, color];
        })), trim, gloss);
      }
      rim([[0.824, 26 - 23 * 0.824**2, lens], [0.846, 12, trim], [0.88, 13, light],
        [0.955, 11, light], [0.997, 7, trim], [1.03, 1, trim], [1.026, -7, trim], [1, -21, dark]], 0.245);
      rim([[1, -21, dark], [1, -29, black], [0.96, -35, black], [0.89, -38, dark],
        [0.73, -38, black], [0.69, -34, black], [0.69, -26, black]], 0.045);
    } else {
      ring(0.824, 26 - 23 * 0.824 ** 2, style.lens, 0.17, false);
      ring(0.87, 12, style.trim, 0.19, true);
      ring(0.983, 8, style.light, 0.21, true);
      ring(1.03, -3, style.trim, 0.2, true);
      ring(1, -26, style.dark, 0.11, true);
    }
    if (style.detail || style.display) {
      if (!a.studio) {
        ring(0.93, -34, black, 0.041, true);
        ring(0.78, -38, black, 0.041, true);
        ring(0.69, -26, black, 0.04, true);
      }
      a.strip([eye(s * 58, 0, -4), [s * 0.139, 0, -0.081], [s * 0.139, 0, -0.036]], 0.015, style.trim, 0.19, 8);
      a.strip([[s * 0.146, -0.018, -0.078], [s * 0.146, 0.018, -0.078]], 0.008, style.shoulder, 0.26, 8);
    } else a.strip([eye(s * 59, 0, -6), [s * 0.136, 0, -0.038]], 0.018, style.trim, 0.12, 6);
  }
  if (style.detail || style.display) {
    const bridge = [[-20, -7, -172], [-10, 4, -176], [0, 7, -178], [10, 4, -176], [20, -7, -172]];
    a.strip(bridge.map(metres), 0.012, style.trim, 0.19, 8);
    a.strip(bridge.map(([x, y, z]) => metres([x, y - 9, z + 4])), 0.009, black, 0.081, 7);
    a.strip([[-0.014, 0.006, -0.188], [0, 0.011, -0.192], [0.014, 0.006, -0.188]], 0.003, style.lens, 0.38, 6);
    return;
  }
  a.slab(0, 0.004, -0.172, 0.048, 0.041, 0.022, style.trim, 0.16);
  a.slab(0, 0.005, -0.185, 0.026, 0.009, 0.006, style.lens, 0.2);
}

function visor(a, style) {
  const { design, lens, dark, accent, trim } = style;
  const round = design === 'ritmo', square = design === 'orbita', race = design === 'umbra';
  const frame = round ? trim : square ? style.light : design === 'arista' ? style.trim : dark;
  const wide = style.retro ? 1 : race ? 0.76 : 0.51;
  const crown = square ? 5.5 : race ? 6 : round ? 14 : design === 'bruma' ? 5 : 10;
  const nx = a.studio ? 92 : style.detail ? 48 : 30, ny = a.studio ? 22 : style.detail ? 14 : 9;
  // La lámina y todos los labios del aro comparten el contorno, incluido el
  // rebaje nasal. La capa de espuma queda abierta por la cara interior.
  function point(i, j, spread = 0, depth = 0) {
    const s = 2 * i / nx - 1, t = 2 * j / ny - 1;
    // Más muestras en la curvatura del puente y las esquinas de la lente.
    const u = a.studio ? s - 0.036 * Math.sin(tau * s) : s;
    const v = a.studio ? t + 0.12 * Math.sin(Math.PI * t) : t;
    const corner = Math.abs(u) ** (round ? 2 : square ? 8 : 5);
    const roll = a.studio ? 1 - Math.sqrt(Math.max(0, 1 - v**6)) : v**4;
    const theta = u * (1.25 - (round ? 0.116 : 0.058) * roll + spread * 0.073);
    const nose = (square ? 24 : race ? 29 : 26) * (1 - smooth((Math.abs(u) - 0.048) / 0.186));
    const low = (race ? -47 : -53) + corner * (square ? 16 : 27) + nose - 7 * spread;
    const high = (round ? 48 : race ? 43 : 46) - corner * (round ? 13 : 7) + 7 * spread;
    const x = (145 + 4 * spread - depth * 0.43) * Math.sin(theta);
    const y = mix(low, high, (v + 1) / 2);
    const z = -24 - (158 - depth) * Math.cos(theta) - crown * (1 - v*v) + 0.29 * depth;
    return metres([x, y, z]);
  }
  weave(a, Array.from({ length: ny + 1 }, (_, j) =>
    Array.from({ length: nx + 1 }, (_, i) => [point(nx - i, j), 1])
  ), lens, -1);

  const edge = [];
  for (let i = 0; i < nx; i++) edge.push([i, 0]);
  for (let j = 0; j < ny; j++) edge.push([nx, j]);
  for (let i = nx; i > 0; i--) edge.push([i, ny]);
  for (let j = ny; j >= 0; j--) edge.push([0, j]);
  function rim(sections, gloss) {
    weave(a, sections.map(([spread, depth, dye, ao]) =>
      edge.map(([i, j]) => [point(i, j, spread, depth), ao, dye])
    ), frame, gloss);
  }
  if (a.studio) {
    rim([[0, 0, lens, 0.64], [0.12 * wide, -1.4, frame, 0.93], [0.32 * wide, -2, frame, 1.07],
      [0.67 * wide, -1.9, frame, 1], [1.06 * wide, -0.3, frame, 1], [1.24 * wide, 1.8, frame, 0.96],
      [1.35 * wide, 6, frame, 0.87], [1.36 * wide, 17, dark, 0.89]], 0.24);
    rim([[1.36 * wide, 17, dark, 0.88], [1.44 * wide, 21, dark, 0.84], [1.2 * wide, 28, carbon, 0.93],
      [0.92 * wide, 32, black, 0.77], [0.52, 34, black, 0.75], [-0.47, 35, black, 0.59],
      [-0.91, 33, black, 0.58], [-1.12, 24, black, 0.46]], 0.046);
  } else {
    rim([[0, 0, lens, 0.69], [0.19 * wide, -2, frame, 1.07], [0.94 * wide, 0, frame, 1],
      [1.32 * wide, 6, frame, 0.87], [1.36 * wide, 17, dark, 0.89]], 0.224);
    rim([[1.36 * wide, 17, dark, 0.88], [1.2 * wide, 28, carbon, 0.93], [0.62, 34, black, 0.75],
      [-0.73, 34, black, 0.59], [-1.12, 24, black, 0.46]], 0.046);
  }
  for (const s of [-1, 1]) {
    const clip = (u, v, r) => metres([s * (130 + r - u * 0.22), v, -55 + u]);
    const height = [[-24, 10], [-21, 14], [-15, 16], [15, 16], [22, 13], [24, 10]];
    const width = [[-18, -6], [-13, 0], [0, 0], [12, 0], [17, -6]];
    const side = a.studio ? stitchCurve(width, 2) : width;
    const grid = (a.studio ? stitchCurve(height, 2) : height).map(([v, r]) =>
      side.map(([u, f]) =>
        [clip(-s * u, v, r + f), f ? 0.71 : 1])
    );
    weave(a, grid, frame, 0.204);
    a.strip([clip(0, -13, 17), clip(0, 13, 17)], 0.0043, accent, 0.247, a.studio ? 12 : 6);
  }
}

function panorama(a, style) {
  if (style.detail || style.display) return visor(a, style);
  const { design, lens, dark, accent, trim } = style;
  const race = design === 'umbra', round = design === 'ritmo', square = design === 'orbita';
  const rim = style.retro ? 0.118 : race ? 0.082 : 0.048;
  const frame = round ? trim : square ? style.light : dark;
  const crown = square ? 2 : race ? 6 : round ? 15 : design === 'bruma' ? 5 : 10;
  const n = 32;
  // La lámina de vidrio conserva el acabado -1. Su curvatura y el perfil
  // nasal cambian por modelo, incluido el ángulo visto desde el costado.
  function row(t, span, r, color, gloss, stitch) {
    for (let i = 0; i <= n; i++) {
      const s = ((2 * i) / n - 1) * span;
      const theta = s * (1.32 - (round ? 0.081 : 0.021) * (2 * t - 1) ** 2);
      const sn = Math.sin(theta), cs = Math.cos(theta);
      const notch = (square ? 21 : race ? 32 : 27) * Math.max(0, 1 - Math.abs(s) * 5);
      const side = Math.abs(s) ** (round ? 2 : 5);
      const high = (round ? 53 : race ? 44 : 48) - side * (round ? 16 : 8);
      const low = (race ? -47 : -57) + side * (square ? 23 : 37) + notch;
      const h = mix(low, high, t);
      const p = metres([r * sn * 0.898, h, -26 - r * cs - crown * Math.sin(t * Math.PI)]);
      const normal = V(sn, (0.27 + 0.058 * crown) * (t - 0.5), -cs).normalize();
      const f = a.pt(p, normal, color, 1, gloss);
      if (i && stitch) a.quad(f - n - 2, f - n - 1, f, f - 1);
    }
  }
  row(0, 1, 109, black, 0.041, false);
  row(0, 1, 154, dark, 0.14, true);
  row(rim * 0.49, 1, 159, frame, 0.16, true);
  row(rim, 1, 160, lens, 0.18, true);
  row(1 - rim, 1, 160, lens, 0.18, true);
  row(1 - 0.49 * rim, 1, 159, frame, 0.16, true);
  row(1, 1, 154, dark, 0.14, true);
  row(1, 1, 115, black, 0.041, true);
  for (let j = 0; j < 14; j++) row(mix(rim, 1 - rim, j / 13), 1 - rim * 0.62, 164, lens, -1, j);
  for (const s of [-1, 1]) {
    a.slab(0.135 * s, 0, -0.059, 0.021, 0.048, 0.047, frame, 0.143);
    a.slab(0.146 * s, 0, -0.055, 0.006, 0.031, 0.014, accent, 0.145);
  }
}

function faceCover(a, style) {
  const { dark } = style;
  const weaveColor = shade(dark, 1.27);
  const at = sewn(a, [
    [-154, 60, 67, dark, -15], [-137, 65, 77, dark, -25],
    [-123, 77, 89, dark, -30], [-108, 88, 98, weaveColor, -31],
    [-95, 92, 102, dark, -30, 0.91], [-78, 99, 110, dark, -25],
    [-64, 101, 114, weaveColor, -23], [-49, 106, 119, dark, -18],
    [-31, 110, 122, dark, -11, 0.73], [24, 108, 116, dark, -10],
  ], a.studio ? 42 : 28, 0.022, null, (node, x, z) => {
    const y = node.p[1], front = Math.max(0, -z);
    // El tejido se tensa en la nariz y en la barbilla. La costura central
    // queda alojada en el recorte de la máscara.
    node.p[2] -= front**8 * (23 * bell(y + 45, 28) + 10 * bell(y + 111, 21));
    gather(node, x, z, 5 * fold(y + 108 + 28 * x, 11) * x*x);
    node.ao *= 1 - 0.23 * bell(y + 51, 22) - 0.21 * x*x;
  });
  welt(a, at, [[180, -127], [180, -109], [180, -77], [180, -52], [180, -31]], 4, dark);
  for (const s of [-1, 1]) {
    const seam = [[99, -106], [121, -96], [143, -87], [157, -71], [169, -55]];
    welt(a, at, seam.map(([d, y]) => [s * d, y]), 4, shade(dark, 1.44));
  }
}

function earPads(a, style, padded) {
  const n = a.studio ? 34 : style.detail ? 18 : 10;
  const cloth = shade(style.dark, 1.44);
  const pad = padded ? style.trim : style.dark;
  for (const s of [-1, 1]) {
    const rings = [
      [0.36, 82, black, 0.48], [0.78, 81, black, 0.68], [0.94, 94, cloth, 0.86],
      [1, 117, cloth, 1], [0.94, 130, pad, 0.99], [0.82, 133, black, 0.76],
      [0.76, 134, cloth, 1], [0.31, 137, cloth, 0.98],
    ];
    const grid = rings.map(([r, d, color, ao]) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i * tau / n, u = Math.cos(t), v = Math.sin(t);
      const y = -44 + r * 63 * v, z = 9 - s * r * 51 * u + 0.13 * (y + 44);
      const x = s * (d + 0.07 * (y + 40) - (padded ? 14 : 0));
      return [metres([x, y, z]), ao, color];
    }));
    const first = a.count;
    weave(a, grid, cloth, 0.048);
    const last = first + (n + 1) * (grid.length - 1);
    for (let i = 1; i < n - 1; i++)
      a.index.push(first, first + i + 1, first + i, last, last + i, last + i + 1);
  }
}

function chinStrap(a, style, binding) {
  const edge = shade(style.dark, 1.34);
  // El ramal posterior y el delantero se encuentran justo bajo la orejera.
  // Al girar bajo el mentón aumenta el acolchado. El recorrido se cierra
  // realmente en la hebilla, también en la vista sin pasamontañas.
  for (const s of [-1, 1]) {
    function ribbon(rows, half, color, gloss) {
      const shape = a.studio ? stitchCurve(rows) : rows;
      weave(a, shape.map(([x, y, z, pad = 2]) =>
        [[-1, 0], [-0.75, 1], [0.75, 1], [1, 0]].map(([u, f]) => {
          const tilt = Math.max(0, (92 - x) / 92);
          const p = [s * (x + (1 - tilt) * f * pad), y - f * pad * tilt, z + u * s * half];
          return [metres(p), f ? 1 : 0.63];
        })
      ), color, gloss);
    }
    const front = [[134, -21, -22], [139, -57, -25], [128, -84, -34], [108, -108, -52],
      [79, -133, -72], [52, -148, -86], [19, -152, -88], [0, -152, -88]];
    const rear = [[120, -23, 64], [134, -57, 48], [135, -75, 14], [125, -92, -27], [108, -108, -52]];
    ribbon(front, 10, black, 0.042);
    ribbon(rear, 9, edge, 0.036);
    ribbon([[113, -105, -49], [99, -121, -62], [83, -134, -73], [64, -145, -84]], 16, edge, 0.061);
    ribbon([[125, -90, -39], [118, -101, -45], [111, -111, -55]], 15, carbon, 0.235);
    if (style.design !== 'umbra' && style.design !== 'orbita')
      a.strip([[s * 0.136, -0.076, 0.011], [s * 0.14, -0.067, 0.028]], 0.0043, binding, 0.194, 6);
  }
  a.rings([
    [-0.168, 0.026, 0.015, black, -0.088], [-0.164, 0.037, 0.019, carbon, -0.088],
    [-0.156, 0.038, 0.02, black, -0.088], [-0.15, 0.037, 0.018, black, -0.088],
    [-0.147, 0.029, 0.016, edge, -0.088], [-0.142, 0.025, 0.014, edge, -0.088],
  ], a.studio ? 28 : 14, 0.182);
  a.slab(-0.006, -0.157, -0.107, 0.034, 0.009, 0.005, grey, 0.331);
  a.slab(0.016, -0.157, -0.109, 0.014, 0.011, 0.009, binding, 0.235);
}

function elastic(a, style, strap, border) {
  const angle = 117, n = a.studio ? 92 : style.detail ? 44 : 26;
  const point = (d, y, lift = 0) => {
    const t = d * rad;
    return metres([(138 + lift) * Math.sin(t), y - Math.cos(t) * 3, 8 + (156 + lift) * Math.cos(t)]);
  };
  const bands = [[-24, -6, black], [-24, 0, black], [-22, 2, border], [-17, 3, border], [-15, 3, strap],
    [15, 3, strap], [17, 3, border], [22, 2, border], [24, 0, black], [24, -6, black]];
  weave(a, bands.map(([y, h, color]) => Array.from({ length: n + 1 }, (_, i) =>
    [point((2 * i / n - 1) * angle, y, h), 1, color])
  ), strap, 0.034);
  const dark = style.dark;
  // Los bordes de la hebilla vuelven a entrar en el caucho. Al mirar
  // tangencialmente nunca queda una tira de metal suspendida en el aire.
  const bar = [[-1, -6.5, 0.59], [-1, -0.6, 0.84], [-0.75, 0.8, 1.08],
    [0.75, 0.8, 1], [1, -0.6, 0.78], [1, -6.5, 0.53]];
  for (const s of [-1, 1]) {
    const d = 48 * s;
    for (const u of [d - 4, d + 4])
      welt(a, point, [[u, -24], [u, 24]], 7, dark, 6, 0.21, bar, 22);
    for (const h of [-24, 24]) welt(a, point, [[d - 5, h], [d + 5, h]], 5, carbon, 7, 0.226, bar);
    welt(a, point, [[d, -19], [d, 19]], 11, strap, 8, 0.032, bar);
  }
  // Pinza articulada que retiene la goma por detrás.
  const clip = [[-40, 10], [-38, 17], [-31, 20], [-26, 22], [22, 22], [31, 18], [40, 13]];
  weave(a, clip.map(([y, w]) => [-1.17, -1, -0.82, 0, 0.82, 1, 1.17].map((u) =>
    [metres([u * w / 2, y, 176 - 4 * u**8 - 27 * (y / 40) ** 6]), 1 - 0.32 * u*u])
  ), dark, 0.223);
  a.slab(0, -0.012, 0.176, 0.014, 0.026, 0.005, carbon, 0.263);
  a.slab(0, -0.018, 0.18, 0.009, 0.006, 0.004, border, 0.211);
}

function napeAdjustment(a, style, binding) {
  // Respaldo de espuma suspendido de la calota. El tensor dentado asoma
  // justo por debajo del enganche de la máscara.
  const pad = shade(style.dark, 1.31);
  a.rings([
    [-0.086, 0.029, 0.019, black, 0.104], [-0.081, 0.055, 0.029, pad, 0.105],
    [-0.063, 0.08, 0.04, pad, 0.101], [-0.052, 0.093, 0.045, black, 0.095],
    [-0.035, 0.101, 0.047, black, 0.092], [-0.019, 0.102, 0.051, black, 0.087],
  ], 18, 0.035);
  const rows = [[18, 131, black], [23, 137, black], [23, 145, carbon],
    [20, 152, carbon], [15, 154, black], [8, 156, black]];
  const steps = 30;
  const last = a.count + (rows.length - 1) * (steps + 1);
  weave(a, rows.map(([r, z, c]) => Array.from({ length: steps + 1 }, (_, i) => {
    const t = tau * i / steps;
    const d = r - (r > 18 && i % 2 ? 2 : 0);
    return [metres([Math.cos(t) * d, Math.sin(t) * d - 64, z]), d < r ? 0.68 : 1, c];
  })), carbon, 0.232);
  for (let i = 1; i < steps - 1; i++) a.index.push(last, last + i, last + i + 1);
  for (const s of [-1, 1]) a.strip([[0.004*s, -0.066, 0.157], [0.009*s, -0.058, 0.157]], 0.0016, binding, 0.28);
}

function airSlots(a, at, style, s) {
  // Cada tobera tiene su labio exterior y una garganta sombreada entre dos
  // labios elevados. Las aberturas se estrechan antes de llegar al extremo.
  const tone = style.helmet;
  const profile = [
    [-1, 0.6, tone, 0.74], [-0.74, 3.4, tone, 1.07], [-0.51, 2.6, carbon, 0.69],
    [-0.39, 1.2, black, 0.44], [0.39, 1.2, black, 0.42],
    [0.51, 2.1, black, 0.71], [0.74, 2.9, tone, 1.02], [1, 0.6, tone, 0.86],
  ];
  function vent(path) {
    const shape = a.studio ? stitchCurve(path, 3) : path;
    weave(a, shape.map(([angle, height, dx, dy]) => profile.map(([w, lift, c, ao]) =>
      [at(s * angle + dx * w, height + s * dy * w, lift), ao, c])
    ), tone, 0.195);
  }
  vent([[123, 61, 0, -0.8], [128, 64, 0, -4], [135, 67, 0, -5], [141, 68, 0, -4], [144, 68, 0, -0.6]]);
  vent([[46, 109, 0, -0.4], [56, 111, 0, -2.7], [68, 114, 0, -3.4],
    [82, 116, 0, -3.5], [96, 116, 0, -3.5], [110, 113, 0, -3], [121, 106, 0, -0.7]]);
  for (const [d, h] of [[30, 65], [48, 61], [143, 95], [161, 98]])
    vent([[d + 4, h, 0.54, 0], [d + 3, h + 6, 3.1, 0], [d + 1, h + 15, 4.1, 0],
      [d - 4, h + 27, 3.6, 0], [d - 8, h + 31, 0.74, 0]]);
}

function tailoredHelmet(style, glasses) {
  const a = new Garment();
  a.studio = style.studio;
  const { design, dark, light, helmet, shoulder, trim, coat, accent } = style;
  const race = design === 'umbra', down = design === 'duna';
  const modern = design === 'arista' || design === 'bruma';
  const padded = race || design === 'orbita';
  const binding = down || design === 'arista' ? coat : design === 'ritmo' ? shoulder : trim;
  const fitted = style.detail || style.display;
  // Pasamontañas de punto y orejeras bajo la calota.
  if (style.detail && !style.display) faceCover(a, style);
  if (!fitted) a.rings([
    [-0.154, 0.066, 0.077, dark, -0.018],
    [-0.11, 0.085, 0.103, dark, -0.023], [-0.088, 0.098, 0.113, shade(dark, 1.33), -0.024],
    [-0.062, 0.104, 0.128, dark, -0.019], [-0.039, 0.11, 0.127, shade(dark, 1.29), -0.011],
    [0.048, 0.11, 0.117, dark],
  ], 16);
  if (fitted) earPads(a, style, padded);
  else for (const s of [-1, 1])
    a.rings([
      [-0.102, 0.018, 0.026, dark, 0.02, 0.8, 0.098*s],
      [-0.079, 0.026, 0.047, dark, 0.015, 1, 0.104*s],
      [-0.024, 0.031, 0.054, shade(dark, 1.4), 0.011, 1, 0.105*s],
      [0.028, 0.027, 0.052, dark, 0.005, 1, 0.102*s],
    ], 10, down ? 0.096 : 0.043);

  // La calota de velocidad baja hasta las orejeras rígidas. La de travesía
  // recorta los laterales y deja sitio para pads flexibles desmontables.
  const skirt = (y, k) => (x, z) => y + k * (93 * Math.max(0, -z) ** 1.5 - (padded ? 46 : 4) * x * x);
  const band = (x, z) => {
    if (design === 'ritmo' && x > 0.36 && z > 0) return coat;
    if (design === 'orbita' && Math.abs(x) > 0.7) return shoulder;
    if (down && x < -0.26 && x > -0.55) return shoulder;
    return helmet;
  };
  const top = race ? 141 : down ? 153 : design === 'bruma' ? 143 : 148;
  const crown = a.studio ? [
    [top - 13, 69, 76, band, 13], [top - 9, 59, 66, band, 13.5], [top - 6, 50, 56, band, 13.8],
    [top - 4, 42, 48, band, 14], [top - 1.6, 29, 32, band, 14], [top, 14, 17, band, 14],
    [top + 0.35, 7, 8, band, 14], [top + 0.48, 2, 2.4, helmet, 14],
  ] : [[top - 13, 69, 76, band, 13], [top - 4, 42, 48, band, 14], [top, 14, 17, helmet, 14]];
  const at = sewn(a, [
    [skirt(-46, 1), 121, 136, black, 6],
    [skirt(-39, 0.96), padded ? 136 : 129, 147, binding, 7],
    [skirt(-27, 0.86), padded ? 136 : 131, 151, band, 6],
    [skirt(1, 0.62), 133, 153, band, 6],
    [skirt(34, 0.31), 132, 153, band, 6],
    [skirt(66, 0.078), 127, 147, band, 7],
    [94, 114, 132, band, 9], [116, 94, 106, band, 12],
    ...crown,
    ], a.studio ? 88 : style.detail ? 44 : 24, 5 + (design === 'bruma' ? style.detail ? 0.19 : 0.129 : style.retro ? 0.275 : 0.209),
    null, style.detail && ((node, x, z) => {
      const y = node.p[1];
      const brow = Math.max(0, -z) ** 4 * bell(y - 55, 10);
      node.p[2] -= (style.retro ? 7 : race ? 8 : 13) * brow;
      node.p[2] += z * (5 * x*x + 5 * bell(y - 102, 41));
      node.p[0] += x * (5 * z*z - 4 * bell(y - 53, 14) * Math.max(0, -z));
      node.ao *= 1 - 0.16 * bell(y - 18, 19);
    }), a.studio ? 9 : 16, style.display && { bottom: 84, color: black, crown: true });
  const strap = down ? dark : design === 'arista' ? trim : shoulder;
  const border = design === 'ritmo' ? trim : binding;
  if (glasses) montarGafas(a,style,glasses);
  else if (fitted) elastic(a, style, strap, border);
  else {
    sewn(a, [
      [-23, 137, 156, black, 9], [-19, 138, 157, border, 9], [-13, 139, 158, strap, 9],
      [13, 139, 158, border, 9], [19, 138, 157, dark, 9], [23, 137, 156, dark, 9],
    ], 20, 0.041);
    a.slab(0, 0.002, 0.168, 0.033, 0.058, 0.012, dark, 0.12);
    a.slab(0, -0.003, 0.176, 0.021, 0.022, 0.008, binding, 0.14);
  }
  if (!glasses) {
    if (down) bubbleGoggles(a, style);
    else panorama(a, style);
  }
  if (fitted) chinStrap(a, style, binding);
  a.lod();
  if (style.detail && !style.retro) napeAdjustment(a, style, binding);
  for (const s of [-1, 1]) {
    if (!fitted) a.strip([[s * 0.125, -0.052, 0.013], [s * 0.098, -0.112, -0.036], [s * 0.027, -0.131, -0.091]], 0.009, black);
    if (padded && fitted) {
      welt(a, at, [[s*69, -44], [s*81, -52], [s*92, -57]], 12, binding, 4, 0.232, tape);
      snap(a, at, s*83, -51, carbon, 9);
    } else if (padded) {
      facing(a, at, [[s*89, -65, 8], [s*81, -51, 15], [s*78, -31, 12]], binding, 5, 3, 0.174);
      snap(a, at, s * 83, -48, dark, 10);
    } else if (!fitted) {
      a.slab(s * 0.132, -0.058, 0.011, 0.011, 0.021, 0.026, down ? 0xbf9963 : grey, 0.16);
    }
    if (modern && style.detail) airSlots(a, at, style, s);
    else if (modern) {
      for (const t of [32, 63, 117]) {
        const angle = s*t;
        facing(a, at, [[angle, 81, 1.5], [angle, 94, 4], [angle, 115, 5], [angle, 125, 3]], black, 3, 1, 0.106);
      }
    }
  }
  const print = design === 'arista' || down || design === 'orbita' ? dark : light;
  const lift = fitted ? 2.8 : 4;
  label(a, style, at, 0, 66, 23, 53, print, lift);
  if (!modern) label(a, style, at, 90, 62, 20, 47, design === 'orbita' ? light : print, lift);
  return a.done();
}

// Tonos del casco de cada percha y calota sin máscara.
const helmetPaint = (style) =>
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
    : null;
function crown(a) {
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
}
function helmet(style, glasses, original) {
  if (style?.design) return tailoredHelmet(style, glasses);
  const a = new Garment(helmetPaint(style));
  // Pasamontañas bajo las orejeras y la calota.
  if (!original?.display) a.rings(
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
  crown(a);
  if (glasses) montarGafas(a,original,glasses);
  else {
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
    if(!glasses){
      a.slab(side * 0.128, 0.005, -0.05, 0.021, 0.044, 0.027, black);
      a.slab(side * 0.13, 0, 0.043, 0.01, 0.024, 0.044, ember);
    }
    a.slab(side * 0.132, -0.057, 0.012, 0.009, 0.016, 0.026, grey, 0.18);
    if(!original?.display) a.strip([f(0.012, -0.11, -0.129), f(0.064, -0.09, -0.116)], 0.003, petrol);
  }
  a.peaks(0, 0.06, 0.154, 0.052, ink);
  if(!original?.display) a.slab(0, -0.077, -0.146, 0.045, 0.009, 0.007, navy);
  return a.done();
}

function boot(style, withBindings = true) {
  if (style?.design) return alpineBoot(style, withBindings);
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
    0.135,
    // De un solo color y con la suela negra. Las franjas del par clásico se
    // funden en un degradado cuando no se ven los ganchos.
    style && ((p, x, z, i) => (i < 2 ? black : i > 11 ? ink : shade(style.ski, [0.86, 0.8][[3, 9].indexOf(i)] ?? 1)))
  );
  if (withBindings) classicBindings(a);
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

// Las tablas personalizadas ya traen sus fijaciones. Con las originales,
// conservar la misma puntera y la misma talonera en el segmento de la bota.
function classicBindings(a) {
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
}

// Cotas de herrajes en milímetros. El eje +x siempre es la cara exterior
// del pie o de la mano. Garment refleja toda la pieza al cambiar de lado.
const gearPoint = (x, y, z) => [x * 0.001, y * 0.001, z * 0.001];

// Secciones con centros desplazados. La normal recoge la inclinación del
// empeine, el talón y la caña, incluso en los extremos de una misma fila.
function gearSkin(a, rows, n, section, gloss, cap = true, soften = null) {
  let mesh = rows.map((row, j) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i * tau) / n;
      return section(row, Math.cos(t), Math.sin(t), j, i);
    })
  );
  // El probador redondea únicamente los tramos elásticos. Se conservan
  // las filas de molde, las aristas de las solapas y los cambios de material.
  if (a.studio && soften) mesh = mesh.flatMap((row, j) => {
    if (j === mesh.length - 1 || !soften(j)) return [row];
    const next = mesh[j + 1], lo = mesh[j - 1] ?? row, hi = mesh[j + 2] ?? next;
    return [row, row.map((p, i) => [...gearMiddle(lo[i], p, next[i], hi[i]),
      p[3], 0.5 * ((p[4] ?? 1) + (next[i][4] ?? 1)), p[5]])];
  });
  for (let j = 0; j < mesh.length; j++) {
    const row = mesh[j], lower = mesh[j - 1] ?? row, upper = mesh[j + 1] ?? row;
    for (let i = 0; i < n; i++) {
      const [x, y, z, color, ao, shine] = row[i];
      const next = (i + 1) % n;
      const normal = sub(upper[i], lower[i]).cross(sub(row[next], row[(i + n - 1) % n])).normalize();
      const k = a.pt(gearPoint(x, y, z), normal, color, ao, shine ?? gloss);
      if (j) {
        const o = k - i + next;
        a.quad(k - n, k, o, o - n);
      }
    }
  }
  if (cap) {
    const end = a.count - n, start = a.count - n * mesh.length;
    for (let i = 1; i < n - 1; i++) a.index.push(start, start + i, start + i + 1, end, end + i + 1, end + i);
  }
}

// Punto medio cúbico con tangentes monótonas. No rebasa el labio de
// la fijación ni abomba los apoyos planos al suavizar los giros.
function gearMiddle(prev, p, q, next) {
  const slope = (x, y) => x * y > 0 ? 2 * x * y / (x + y) : 0;
  const mid = (i) => {
    const h = q[i] - p[i];
    return (p[i] + q[i]) * 0.5 + 0.125 * (slope(p[i] - prev[i], h) - slope(h, next[i] - q[i]));
  };
  return [mid(0), mid(1), mid(2)];
}

function gearCurve(path) {
  return path.flatMap((p, i) => {
    const q = path[i + 1];
    if (!q || sub(q, p).lengthSq() < 49) return [p];
    return [p, gearMiddle(path[i - 1] ?? p, p, q, path[i + 2] ?? q)];
  });
}

// Una cinta plana también sirve para la pletina de los ganchos. El ancho
// y la dirección pueden variar en cada sección de la dragonera.
function gearBand(a, path, width, color, gloss = 0.12) {
  for (let i = 0; i < path.length; i++) {
    const [x, y, z, w = width, c = color] = path[i];
    const axis = sub(path[i + 1] ?? path[i], path[i - 1] ?? path[i]);
    const normal = V(...w).cross(axis).normalize();
    const k = a.count;
    for (const t of [-0.5, 0.5]) {
      a.pt(gearPoint(x + t * w[0], y + t * w[1], z + t * w[2]), normal, c, 1, gloss);
    }
    if (i) a.quad(k - 2, k - 1, k + 1, k);
  }
}

// Al construir la pieza de cerca, la cincha y las palancas necesitan
// canto y dorso incluso al girar el conjunto completo en el probador.
function gearWeb(a, path, width, thickness, color, gloss) {
  const section = a.studio
    ? [[1, 0.61], [0.96, 0.89], [0.85, 1], [-0.85, 1], [-0.96, 0.89], [-1, 0.61],
      [-1, -0.61], [-0.96, -0.89], [-0.85, -1], [0.85, -1], [0.96, -0.89], [1, -0.61]]
    : [[1, 0.48], [0.83, 1], [-0.83, 1], [-1, 0.48],
      [-1, -0.48], [-0.83, -1], [0.83, -1], [1, -0.48]];
  const rows = path.map(([x, y, z, w = width, c = color, d = thickness], i) => {
    const axis = sub(path[i + 1] ?? path[i], path[i - 1] ?? path[i]).normalize();
    const u = V(...w).multiplyScalar(0.5);
    const v = u.clone().cross(axis).normalize().multiplyScalar(d * 0.5);
    return [V(x, y, z), u, v, c];
  });
  gearSkin(a, rows, section.length, ([p, u, v, c], cs, sn, j, i) => {
    const [s, t] = section[i];
    return [...p.clone().addScaledVector(u, s).addScaledVector(v, t).toArray(), c,
      Math.abs(t) < 1 ? (Math.abs(t) > 0.8 ? 0.93 : 0.81) : 1];
  }, gloss);
}

// Los alambres siguen una única curva con secciones compartidas. Proyectar
// la normal de cada tramo sobre el siguiente evita pliegues en los codos.
function gearWire(a, path, r, color, gloss, n = 6) {
  if (a.studio) {
    n = Math.max(n, r > 2.8 ? 14 : r > 1.1 ? 9 : 6);
    if (path.length > 3 && path.length < 20 && r > 1.3) path = gearCurve(path);
  }
  let cross;
  const rows = path.map(([x, y, z], i) => {
    const axis = sub(path[i + 1] ?? path[i], path[i - 1] ?? path[i]).normalize();
    if (!cross || Math.abs(cross.dot(axis)) > 0.98) cross = Math.abs(axis.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    cross = cross.clone().addScaledVector(axis, -cross.dot(axis)).normalize();
    return [V(x, y, z), cross, cross.clone().cross(axis)];
  });
  gearSkin(a, rows, n, ([p, u, v], cs, sn) =>
    [...p.clone().addScaledVector(u, r * cs).addScaledVector(v, r * sn).toArray(), color], gloss);
}

// Casquillo, bisel de acero y alojamiento de la llave de ajuste.
function gearBolt(a, p, normal, radius, color = steel, n = 10) {
  const axis = V(...normal).normalize();
  const u = V(0, 1, 0).cross(axis);
  if (u.lengthSq() < 0.1) u.copy(V(1, 0, 0)).cross(axis);
  u.normalize();
  const v = u.clone().cross(axis);
  const rows = [[-4.1, 1.12, black], [-0.3, 1.08, color], [1, 0.85, color],
    [1.2, 0.43, steel], [0, 0.34, black]];
  if (a.studio) n = radius > 9 ? 30 : radius > 5 ? 18 : 12;
  gearSkin(a, rows, n, ([h, r, c], cs, sn, j, i) => {
    // Los dos anillos interiores forman una cavidad Allen de seis caras,
    // aunque la cabeza exterior del remache tenga contorno circular.
    const facet = a.studio && j >= 3
      ? Math.cos(tau / 12) / Math.cos(((6 * i / n) % 1 - 0.5) * tau / 6) : 1;
    return [...V(...p).addScaledVector(axis, h).addScaledVector(u, cs * r * radius * facet)
      .addScaledVector(v, sn * r * radius * facet).toArray(), c];
  }, 0.56, !a.studio);
  if (a.studio) {
    // Los puntos intermedios de cada cara hexagonal son colineales. Un
    // vértice central evita triángulos de área cero en el fondo del vaso.
    const end = a.count - n, start = a.count - rows.length * n;
    const lo = a.pt(gearPoint(...V(...p).addScaledVector(axis, rows[0][0]).toArray()),
      axis.clone().negate(), black, 1, 0.15);
    const hi = a.pt(gearPoint(...p), axis, black, 0.38, 0.12);
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      a.index.push(lo, start + i, start + next, hi, end + next, end + i);
    }
  }
}

// Los nombres usan los mismos trazos que en las tablas. La función point
// pliega la serigrafía sobre las superficies curvas de la bota y del tubo.
function gearName(a, style, point, color, curve = false) {
  a.imprint((flip) => brandName(a, style, (u, v) => point(flip * u, v), color, curve, flip));
}
function brandName(a, style, point, color, curve, flip) {
  const name = style.brand.toUpperCase();
  let pen = 1 - 5 * name.length;
  for (const glyph of name) {
    const p = (x, y) => point((pen + x + (5 - y) * 0.08) / (10 * name.length), 0.5 - y * 0.1);
    for (const [x, y, u, v, lean = 0] of letter(glyph)) {
      // En un tubo de 14 mm un trazo vertical plano quedaría enterrado.
      // Se subdividen sólo los palos largos de la tipografía.
      const count = curve ? Math.max(1, Math.ceil(Math.abs(y - v) / 4)) : 1;
      const edge = (s, i) => p(s + lean * i / count, mix(y, v, i / count));
      for (let i = 0; i < count; i++) {
        const corners = [edge(x, i), edge(x, i + 1), edge(u, i + 1), edge(u, i)];
        if (flip < 0) corners.reverse();
        a.face(...corners, color, 1.02, 0.15);
      }
    }
    pen += 10;
  }
}

function bootPivot(a, x, y, z, radius, color) {
  const side = Math.sign(x);
  const rows = radius < 9
    ? [[-6, 1, carbon], [2, 1, color], [2.4, 0.42, black]]
    : [[-7, 1.05, carbon], [2, 1, color], [3, 0.57, color], [3.4, 0.42, black]];
  gearSkin(a, rows, radius < 9 ? 6 : 8,
    ([h, r, c], u, v) => [x + h * side, y + radius * r * u, z - side * radius * r * v, c], 0.38);
}

// Dos tacos independientes dejan libre el puente de la suela. Los labios de
// la carcasa apoyan sobre las mordazas a 51 mm delante y 62 mm detrás.
function bootPads(a, style, tread) {
  const rubber = style.retro ? style.dark : black;
  for (const front of [true, false]) {
    const w = front ? 52 : 44, d = front ? 67 : 46, z = front ? -121 : 90;
    const height = front ? 50 : 57;
    const compound = tread ? (style.design === 'arista' ? 0x9a784a : 0x668181) : rubber;
    const sole = style.detail
      ? [[35, 0.92, compound], [36, 0.98, compound], [41, 1, compound], [42, 0.99, rubber],
        [44, 1, rubber], [height, 1, rubber]]
      : [[32, 0.94, rubber], [39, 1, tread ? carbon : rubber], [height, 1, rubber]];
    gearSkin(a, sole, style.studio ? 48 : style.detail ? 28 : 16, ([h, r, c], u, v) => {
      const rock = style.detail && tread ? Math.max(0, v * (front ? -1 : 1)) ** 4 * (46 - h) * 0.59 : 0;
      return [w * r * Math.sign(u) * Math.abs(u) ** 0.51, h + Math.max(0, rock),
        z + d * r * Math.sign(v) * Math.abs(v) ** 0.62, c];
    }, style.detail ? 0.093 : 0.035);
    if (!style.detail) continue;
    // Los tacos llegan al plano de contacto. Entre ellos se ve la suela
    // de otro compuesto y en el puente queda libre la guía de la fijación.
    const count = front ? 7 : 5;
    for (let j = 0; j < count; j++) {
      const t = 2 * (j + 0.5) / count - 1;
      const x = w * (0.972 - 0.38 * t ** 4);
      const y = 35 + (tread ? Math.max(0, t * (front ? -1 : 1)) ** 4 * 5 : 0);
      const k = z + 0.94 * t * d;
      gearWeb(a, [[-x, y, k], [0, y, k + (tread ? (front ? 6 : -6) : 0)], [x, y, k]],
        [0, 0, tread ? 13 : 15], 6, tread && j % 3 !== 1 ? compound : rubber, 0.094);
    }
    if (tread) for (const side of [-1, 1]) {
      gearBolt(a, [side * w * 0.56, 33.25, z], [0, -1, 0], 4.5, grey, 6);
    }
  }
}

// El rig toma estos mismos puntos de la línea central para flexionar
// la caña. Las cotas del rig van en metros y las de taller en milímetros.
export function bootAxis(style) {
  const design = style?.design;
  if (!design) return { lowY: 0.17, lowZ: 0.011, highY: 0.28, highZ: -0.003 };
  const race = design === 'umbra', old = design === 'duna', rear = design === 'orbita';
  const lean = race ? 0.31 : old ? 0.1 : rear ? 0.14 : 0.22;
  const highY = old ? 0.237 : race ? 0.289 : rear ? 0.263 : 0.276;
  return { lowY: 0.17, lowZ: 0.021, highY, highZ: 0.021 - (highY - 0.17) * lean };
}

// Enfoque inicial del detalle de cierres en la bota derecha. El frente
// se alcanza a 180 grados, la cara externa de las palancas a 90 grados.
export function bootFocus(style) {
  const aperture = (x, y, z, angle, elevation, span) => ({ x, y, z, angle, elevation, span });
  switch (style?.design) {
    case 'arista': return aperture(0.049, 0.163, -0.044, 99, 28, 0.249);
    case 'bruma': return aperture(0.049, 0.175, -0.039, 103, 23, 0.231);
    case 'umbra': return aperture(0.049, 0.162, -0.046, 99, 29, 0.248);
    case 'ritmo': return aperture(0.049, 0.163, -0.044, 99, 27, 0.249);
    case 'duna': return aperture(0.049, 0.144, -0.048, 99, 25, 0.237);
    case 'orbita': return aperture(0.049, 0.179, -0.016, 84, 22, 0.224);
    default: return aperture(0.048, 0.176, -0.054, 119, 17, 0.247);
  }
}

function alpineBoot(style, withBindings) {
  const a = new Garment();
  a.studio = !!style.studio;
  const { design, boot: shell, dark, trim, ski, retro } = style;
  const free = design === 'arista', dial = design === 'bruma', race = design === 'umbra';
  const flex = design === 'ritmo', old = design === 'duna', rear = design === 'orbita';
  const tread = free || dial;
  const piping = flex ? style.pole : rear ? style.shoulder : dial ? ski : old ? trim : dark;
  const sole = retro ? dark : tread ? carbon : shade(shell, 0.65);
  const waist = race ? 54 : old ? 58 : free ? 61 : 59;
  const { lowY, lowZ, highY, highZ } = bootAxis(style);
  const center = (y) => 1000 * lowZ + (y - 1000 * lowY) * (highZ - lowZ) / (highY - lowY);
  const collar = Math.round(highY * 1000);
  const shaft = race ? 59 : old ? 65 : 63;
  const { detail } = style;
  const plastic = detail ? (race || old ? 0.31 : flex ? 0.29 : 0.247)
    : old || rear ? 0.23 : flex || race ? 0.175 : 0.12;
  bootPads(a, style, tread);

  // Horma más ancha en los metatarsos que en el talón. La punta de la
  // carcasa se retira de la repisa de la fijación y sube sobre los dedos.
  const last = [
    [46, 52, -190, 138, sole], [51, 53, -190, 138, sole],
    [52, waist - 5, -172, 120, shell], [61, waist - 2, -174, 122, shell],
    [85, waist, old ? -169 : -175, 122, shell],
    [104, waist, old ? -159 : -168, 119, shell],
    [117, waist, old ? -138 : -147, 116, shell],
    [140, waist - 1, rear ? -108 : -99, 112, shell],
    [163, waist - 4, rear ? -79 : -68, 96, shell],
    [181, shaft - 10, center(181) - 68, center(181) + 69, shell],
  ];
  if (detail) {
    // Los resaltes para la fijación tienen un labio horizontal. La caja
    // de los dedos se redondea hacia dentro y se ensancha en los metatarsos.
    last.splice(2, 0, [51.3, 52, -188, 136, sole]);
    last.splice(4, 0, [54, waist - 3, -173, 120, shade(shell, 0.8)]);
    last.splice(7, 0, [95, waist, old ? -167 : -174, 122, shell]);
    last.splice(9, 0, [111, waist, old ? -151 : -161, 117, shell]);
    last.splice(11, 0, [127, waist, rear ? -132 : -126, 117, shell]);
    last.splice(13, 0, [151, waist, rear ? -93 : -82, 107, shell]);
  }
  const shellStart = a.index.length;
  gearSkin(a, last, style.studio ? 64 : detail ? 36 : 20, ([h, w, toe, heel, color], u, v, j) => {
    const z = (toe + heel + (heel - toe) * v) / 2;
    const heelLift = smooth((z - 10) / 98);
    if (detail) {
      const base = h < 52;
      const pad = 1 - smooth((h - 73) / 60);
      const width = w - (base ? 8 : 9 * pad + 2) * heelLift;
      const metatarsus = Math.exp(-(((z + 96) / 51) ** 2));
      const x = (width + (base ? 0 : (6 * metatarsus - 2) * pad)) * Math.sign(u)
        * Math.abs(u) ** (base ? 0.39 : h < 110 ? 0.58 : 0.77);
      const arch = Math.max(0, 1 - ((z + 7) / 58) ** 2);
      const y = h + (h <= 54 ? 11 : h === 61 ? 7 : 0) * heelLift
        + arch * (h <= 54 ? (tread ? 11 : 7) : h === 61 ? 4 : 0);
      const outer = x - (base ? 0 : 4 * Math.max(0, -v) ** 4 * pad);
      // Alojar la base del dial en un rebaje de la horma. La cara del
      // tobillo no debe asomar entre los dientes de la rueda al girar.
      if (dial && style.studio && outer > 0) {
        const dx = outer - (waist - 5), dy = y - 129;
        const radius = Math.hypot(0.8 * dy - 0.6 * dx, z + 62);
        const cut = Math.max(0, 0.8 * dx + 0.6 * dy + 8) * (1 - smooth((radius - 28) / 14));
        if (cut > 0) return [outer - 0.8 * cut, y - 0.6 * cut, z, color];
      }
      return [outer, y, z, color,
        h < 48 ? 0.65 : h < 54 ? 0.87 : h < 61 ? 0.82 : 1, base ? 0.113 : plastic];
    }
    const width = w - (j < 2 ? 8 : j < 8 ? 6 : 1) * heelLift;
    const x = width * Math.sign(u) * Math.abs(u) ** (j < 2 ? 0.39 : j < 6 ? 0.58 : 0.77);
    const y = h + (j < 3 ? 11 : j === 3 ? 7 : 0) * heelLift;
    return [x, y, z, color, j < 1 ? 0.64 : j === 2 ? 0.82 : 1];
  }, plastic, true, (j) => j >= 5);

  // La caña baja por los laterales hasta los dos ejes de canting. El
  // volumen del botín asoma por encima hasta esconderse bajo la pernera.
  const cuff = flex ? ski : dial ? dark : old ? style.coat : detail && free ? style.pole : shell;
  const belt = flex ? trim : rear ? shell : old || (race && detail) ? trim : dark;
  const top = collar - (old || rear ? 19 : 38);
  const collarRows = [
    [139, shaft - 1, 80, shade(cuff, 0.61)], [146, shaft + 1, 83, cuff],
    [177, shaft + 1, 83, cuff], [190, shaft - 1, 82, cuff],
    [top - 8, shaft + 3, 83, cuff], [top, shaft + 4, 85, cuff],
    [top + 2, shaft + 6, 86, belt], [collar - 3, shaft + 8, 87, belt],
    [collar, shaft + 6, 85, belt], [collar + 1, shaft + 1, 81, dark],
    [collar + 22, shaft + 1, 79, dark], [collar + 30, shaft - 3, 74, old ? trim : piping],
    [collar + 31, shaft - 9, 69, dark], [collar + 24, shaft - 16, 61, black],
    [collar - 38, shaft - 22, 50, black],
  ];
  if (detail) {
    collarRows.splice(0, 2, [132, shaft - 5, 76, shade(cuff, 0.6)],
      [134, shaft + 0.5, 82, shade(cuff, 0.73)], [140, shaft + 2, 84, cuff], [155, shaft + 3, 84.5, cuff]);
    collarRows.splice(6, 0, [194, shaft - 2, 81, shade(cuff, 0.79)], [198, shaft - 1, 82, cuff]);
    collarRows.splice(11, 0, [top + 5, shaft + 7, 87, belt]);
    collarRows.splice(15, 5, [collar + 5, shaft + 1, 81, dark],
      [collar + 18, shaft + 1, 81, dark], [collar + 28, shaft - 1, 78, dark],
      [collar + 32, shaft - 4, 75, old ? trim : piping],
      [collar + 34, shaft - 9, 70, old ? trim : piping],
      [collar + 31, shaft - 15, 64, dark], [collar + 23, shaft - 18, 60, black],
      [collar + 8, shaft - 19, 58, black], [collar - 38, shaft - 23, 50, black]);
  }
  gearSkin(a, collarRows, style.studio ? 56 : detail ? 32 : 16, ([h, w, d, c], u, v, j) => {
    if (detail) {
      const lining = j >= 14;
      const collarLift = Math.max(0, v) ** 2 * (rear ? 34 : race ? 25 : 17);
      const tongueLift = -4 * Math.max(0, -v) ** 5;
      const cut = (Math.abs(v) ** 1.53 * (v < 0 ? 34 : free ? 44 : 26)) * Math.max(0, 1 - j / 4);
      const y = h + cut + (lining ? (collarLift + tongueLift) * Math.min(1, (j - 14) / 3)
        : (free || race ? v * 6 : v * 3) * Math.min(1, Math.max(0, (j - 5) / 5)));
      const color = rear && !lining && v > 0.36 ? piping : race && j >= 10 && j <= 13 && v < -0.5 ? dark : c;
      return [w * u, y, center(y) + d * v, color, j > 21 ? 0.44 : j === 14 ? 0.62 : 1,
        lining ? 0.037 : j > 9 && !rear ? 0.043 : plastic];
    }
    const y = h + (j < 2 ? v * v * (v < 0 ? 27 : 21) : j > 9 ? v * v * (v > 0 ? 12 : 7) : 0);
    const color = j > 8 ? c : rear && v > 0.36 ? piping : flex && v < -0.5 ? trim : c;
    const ao = j > 12 ? 0.32 : j === 9 ? 0.62 : 1;
    return [w * u, y, center(y) + d * v, color, ao, j > 5 && !rear ? 0.038 : plastic];
  }, plastic, true, (j) => (j > 1 && j < 9) || j === 11 || (j >= 15 && j < 22));
  // Solapa del empeine. La pieza flotante de los modelos de tres piezas
  // incluye los pliegues que comprimen al flexionar la tibia.
  if (!rear) {
    const fluted = flex || free;
    const tongue = fluted ? (free ? dark : style.pole) : old ? style.coat : shade(shell, 0.81);
    const flap = [[old ? 104 : 110, -160, 0.5], [old ? 119 : 123, -141, 0.95],
      [145, -101, 1], [162, -76, 1]];
    if (style.studio && fluted) {
      flap[0] = [115, -158, 0.62];
      flap.unshift([110, -161, 0.42, 0.72]);
    }
    if (fluted) {
      for (let i = 0; i < (flex ? 5 : 3); i++) {
        const h = 173 + i * (flex ? 10 : 14);
        flap.push([h, center(h) - 84, 1.18, 0.71], [h + 5, center(h) - 92, 1.21]);
      }
    }
    flap.push([top, center(top) - 84, 1.19]);
    gearSkin(a, flap, style.studio ? 32 : detail ? 20 : 8, ([h, z, width, ao], u, v, j) => {
      const depth = style.studio && fluted ? 4.7 * v + 6.5 * u * u : 4 * v + 9 * u * u;
      const slope = j < (style.studio && fluted ? 4 : 3) ? 0.85 : 0.11;
      return [(fluted ? 33 : 22) * width * u, h - depth * slope, z + depth * (1.2 - slope), tongue, ao];
    }, detail ? 0.17 : plastic, true, (j) => j < 3);
  }
  const side = detail && bootSurface(a, shellStart);
  if (withBindings) classicBindings(a);
  a.lod();
  if (detail) bootFinish(a, style, shaft, center, collar, top, piping, side);
  else if (!old && !rear) {
    // Tirador textil en el borde del botín y cierre de la cincha de caña.
    const z = center(collar + 33);
    gearBand(a, [[0, collar + 17, z + 82], [0, collar + 46, z + 83],
      [0, collar + 54, z + 78], [0, collar + 51, z + 70], [0, collar + 26, z + 64]],
      [16, 0, 0], flex ? style.pole : dark, 0.025);
    const h = top + 19;
    const clip = (x, w, c) => gearBand(a, [[x - 3, h - 17, center(h)],
      [x, h - 15, center(h)], [x, h + 15, center(h)], [x - 3, h + 17, center(h)]],
      [0, 0, -w], c, 0.24);
    clip(shaft + 10, 28, race ? trim : steel);
    clip(shaft + 11, 19, dark);
  }
  if (!detail) {
    for (const sign of [-1, 1]) bootPivot(a, sign * (shaft + 2), 153, 28, old ? 10 : 14, race ? steel : trim);
    bootTrim(a, style, waist, shaft, center, piping);
  }
  bootClosures(a, style, waist, shaft, center, side);
  return a.done();
}

// Para apoyar los herrajes sobre la horma y seguir el talón al imprimir,
// interpolamos la envolvente lateral de los triángulos ya generados. Sólo
// se considera la carcasa, nunca los accesorios colocados anteriormente.
function bootSurface(a, start) {
  const end = a.index.length, v = a.vertices;
  // Dividir el plano yz en celdas de 16 mm evita recorrer miles de
  // triángulos por cada apoyo. Esta tabla sólo existe al fabricar la bota.
  const cells = new Map(), cell = (x) => Math.floor(x * 64);
  for (let k = start; k < end; k += 3) {
    const i = a.index[k] * 10, j = a.index[k + 1] * 10, l = a.index[k + 2] * 10;
    const y0 = cell(Math.min(v[i + 1], v[j + 1], v[l + 1]));
    const y1 = cell(Math.max(v[i + 1], v[j + 1], v[l + 1]));
    const z0 = cell(Math.min(v[i + 2], v[j + 2], v[l + 2]));
    const z1 = cell(Math.max(v[i + 2], v[j + 2], v[l + 2]));
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const key = y * 64 + z;
      const list = cells.get(key);
      if (list) list.push(k);
      else cells.set(key, [k]);
    }
  }
  return (y, z, sign = 1) => {
    let outer = 0;
    const h = y * 0.001, depth = z * 0.001;
    for (const k of cells.get(cell(h) * 64 + cell(depth)) ?? []) {
      const i = a.index[k] * 10, j = a.index[k + 1] * 10, l = a.index[k + 2] * 10;
      const u = v[j + 1] - v[i + 1], w = v[j + 2] - v[i + 2];
      const s = v[l + 1] - v[i + 1], t = v[l + 2] - v[i + 2];
      const det = u * t - s * w;
      if (Math.abs(det) < 1e-12) continue;
      const dy = h - v[i + 1], dz = depth - v[i + 2];
      const p = (dy * t - dz * s) / det, q = (dz * u - dy * w) / det;
      if (p >= -1e-6 && q >= -1e-6 && p + q <= 1.000001)
        outer = Math.max(outer, sign * (v[i] + p * (v[j] - v[i]) + q * (v[l] - v[i])));
    }
    return 1000 * outer;
  };
}

// Hebilla de la cincha de caña. La cinta sale del alerón trasero,
// pasa por el rodillo, vuelve sobre sí misma y se recoge en la presilla.
function bootCinch(a, style, x, y, z) {
  const { design, dark, trim, studio } = style;
  const race = design === 'umbra', flex = design === 'ritmo';
  const face = flex ? style.ski : race ? style.ski : shade(dark, 1.44);
  const accent = race || flex ? trim : style.accent;
  const thread = flex ? dark : race ? shade(trim, 0.63) : shade(style.light, 0.48);
  const metal = race || flex ? steel : grey;
  const width = [0, 27, -5];
  const fold = [[x - 23, y + 3, z + 66], [x - 12, y + 2.5, z + 48],
    [x - 6, y + 2, z + 34], [x - 1, y + 1, z + 21], [x + 1, y, z + 13],
    [x + 5, y, z + 10], [x + 8, y, z + 13], [x + 6.3, y + 1, z + 20],
    [x + 2.5, y + 2, z + 32], [x - 6, y + 2.5, z + 47], [x - 17, y + 3, z + 61]];
  const belt = race || flex ? trim : shade(dark, 1.21);
  gearWeb(a, studio ? gearCurve(fold) : fold, width, 3.8, belt, 0.046);
  const frame = [[x + 3, y - 18, z - 11], [x + 4, y - 18, z + 12], [x + 5, y - 15, z + 15],
    [x + 5, y + 14, z + 13], [x + 4, y + 17, z + 10], [x + 3, y + 17, z - 13],
    [x + 3, y + 14, z - 16], [x + 3, y - 15, z - 14], [x + 3, y - 18, z - 11]];
  gearWire(a, frame, 2.3, metal, 0.65, 7);
  const paddle = [[x + 4, y, z - 13], [x + 8, y, z - 10], [x + 11, y, z - 5],
    [x + 11.6, y, z + 4], [x + 8, y, z + 8]];
  gearWeb(a, paddle, [0, 25, -2.7], 4.7, face, 0.26);
  for (const i of [-1, 0, 1]) {
    const t = z - 0.4 + i * 3.8;
    gearWire(a, [[x + 13.9, y - 10, t + 0.6], [x + 13.9, y + 10, t - 0.6]],
      1.04, i ? carbon : accent, 0.19, 5);
  }
  if (!studio) return;
  const cylinder = V(0, 1, -0.07).normalize().toArray();
  bootAxle(a, [x + 5, y - 0.2, z - 8], cylinder, 18.5, 2.8, steel);
  bootAxle(a, [x + 3.5, y - 0.2, z + 12], cylinder, 17.4, 2.1, grey);
  gearWeb(a, [[x - 7, y, z - 39], [x - 3, y, z - 29],
    [x + 2, y, z - 18], [x + 4, y, z - 11]], [0, 29, -5], 4.1, belt, 0.039);
  // Costuras paralelas y refuerzo en aspa donde la correa sale del tensor.
  for (const sign of [-1, 1]) {
    const seam = fold.slice(6).map(([a, b, d]) => [a + 1.94, b + sign * 10.1, d - sign * 2]);
    gearWire(a, gearCurve(seam), 0.51, thread, 0.05, 5);
    gearWire(a, [[x + 7, y + 9 * sign, z + 21 - sign * 1.8],
      [x + 3, y + 2, z + 31], [x - 1.8, y + 2 - 9 * sign, z + 44 + sign * 1.8]],
      0.59, thread, 0.054, 5);
    gearWeb(a, [[x + 3, y + 16 * sign, z - 14], [x + 8, y + 16 * sign, z - 11],
      [x + 8, y + 16 * sign, z + 2], [x + 5, y + 16 * sign, z + 9]],
      [0, 3.5, 0], 5.2, face, 0.29);
  }
  const keeper = [[x - 14, y - 15, z + 58], [x - 9, y - 12, z + 55],
    [x - 5, y - 10, z + 52], [x - 2, y + 15, z + 48], [x - 8, y + 19, z + 44]];
  gearWeb(a, gearCurve(keeper), [-7, 0, 8], 3.8, face, 0.16);
  gearBolt(a, [x - 15, y + 3, z + 63], [0.73, 0, 0.69], 4, metal, 8);
}

function bootFinish(a, style, shaft, center, collar, top, piping, side) {
  const { design, dark, accent, trim, light } = style;
  const old = design === 'duna', rear = design === 'orbita', flex = design === 'ritmo';
  const race = design === 'umbra', free = design === 'arista';
  const border = race ? trim : old ? style.coat : rear ? style.shoulder : flex ? style.pole : accent;
  // El refuerzo acolchado del gemelo y el frente del botín se solapan por
  // dentro de la carcasa. Cada borde tiene su propia sección de espuma.
  const padding = [[-7, 37, 6], [8, 46, 16], [27, 44, 18], [39, 39, 16],
    [45, 37, 13], [50, 30, 9], [52, 23, 6]];
  if (style.studio) padding.push([53.7, 12, 3.2], [54, 2.7, 0.8]);
  gearSkin(a, padding, style.studio ? 32 : 18, ([h, w, d], u, v, j) => {
    const across = style.studio ? (u * w / 42) ** 2 : u * u;
    const y = collar + h - across * Math.max(0, h) * 0.25;
    return [w * u, y, center(y) - 70 + d * v + 12 * across,
      j > 4 ? border : shade(dark, j === 4 ? 1.53 : 1.14), j === 0 ? 0.7 : 1];
  }, 0.048, true, (j) => j !== 4);
  if (!rear && !old) {
    const z = center(collar + 33);
    const h = collar + (race ? 68 : 59);
    const pull = [[0, collar + 6, z + 87], [0, h - 13, z + 84], [0, h - 4, z + 81],
      [0, h, z + 74], [0, h - 4, z + 66], [0, h - 11, z + 63], [0, collar + 31, z + 62]];
    gearWeb(a, style.studio ? gearCurve(pull) : pull,
      [17, 0, 0], 2.3, race || flex ? border : dark, 0.035);
    // Hebilla de la cincha de 38 mm, marco metálico y lengüeta con
    // relieve antideslizante. El cierre queda junto a la cara exterior.
    const y = top + 19, x = shaft + 10, c = center(y);
    bootCinch(a, style, x, y, c);
    // El parche sigue la curvatura del frontal y deja el borde cosido visible.
    const front = (u, v, r = 89) => {
      const t = u * 1.53, h = y + v * 20 - (race || free ? 6 : 3);
      return gearPoint(-(shaft + 8.8) * Math.sin(t), h, center(h) - r * Math.cos(t));
    };
    gearName(a, style, front, flex ? dark : race ? trim : light);
    // Dos vivos rematados en el cierre. Los cantos siguen la caída
    // de la cincha hacia la espinilla, igual que el parche tipográfico.
    for (const sign of [-1, 1]) {
      const edge = Array.from({ length: 22 }, (_, i) => {
        const t = 0.14 + (tau - 0.28) * i / 21, v = Math.sin(t);
        const h = y + sign * 14.5 + (race || free ? 6 : 3) * v;
        return [(shaft + 7.8) * Math.cos(t), h, center(h) + 87.4 * v];
      });
      gearWire(a, edge, 0.94, shade(race || flex ? trim : dark, 0.72), 0.045, 4);
    }
  }

  for (const sign of [-1, 1]) {
    const width = sign * (shaft + 3);
    const radius = old ? 11 : rear ? 13 : 16;
    gearBolt(a, [width, 151, 28], [sign, 0, 0], radius,
      old || race ? steel : flex || rear ? trim : dark, 16);
    gearBolt(a, [width + sign * 2, 151, 28], [sign, 0, 0], 6.5, steel, 8);
    if (free) gearBolt(a, [sign * 39, 48, -176], [sign * 0.87, 0, -0.5], 5.5, steel, 10);
  }
  if (style.studio && (free || flex)) {
    const foot = [[0, 116, -155], [0, 120, -152], [0, 127, -140], [0, 130, -132]];
    gearWeb(a, gearCurve(foot), [22, 0, 0], 5.2, free ? style.pole : style.ski, 0.36);
    for (const [h, d] of [[121.8, -153], [125.2, -147]]) {
      gearWire(a, [[-7, h, d], [7, h, d]], 1.1, free ? dark : trim, 0.22, 5);
    }
  }
  bootMoulding(a, style, center, top, piping, side);
}

function bootMoulding(a, style, center, top, piping, side) {
  const { design, dark, light, trim, boot, accent } = style;
  const old = design === 'duna', rear = design === 'orbita', flex = design === 'ritmo';
  const race = design === 'umbra', free = design === 'arista', dial = design === 'bruma';

  // El perfil se proyecta en la superficie curva, incluido el bisel
  // a cada lado. Los extremos de cada nervio se pierden en el molde.
  const mould = (path, depth, color, sign = 1) => {
    const section = [[0.5, -2], [0.5, 0.1], [0.37, 1], [-0.37, 1], [-0.5, 0.1], [-0.5, -2]];
    const sections = path.map(([h, z, width], i) => {
      const lo = path[i - 1] ?? path[i], hi = path[i + 1] ?? path[i];
      const dh = hi[0] - lo[0], dz = hi[1] - lo[1];
      const s = width * sign / Math.hypot(dh, dz);
      return [h, z, s * dz, -s * dh];
    });
    gearSkin(a, sections, 6, ([h, z, dy, dz], u, v, j, i) => {
      const [w, k] = section[i];
      const y = h + dy * w, d = z + dz * w;
      const cap = j === 0 || j === sections.length - 1;
      return [sign * (side(y, d, sign) + k * (k < 0 ? 1 : cap ? 0.26 : depth)),
        y, d, color, k < 0 ? 0.57 : k < 1 ? 0.82 : 1];
    }, 0.28);
  };
  for (const sign of [-1, 1]) {
    const sidewall = old ? boot : free ? dark : dial ? style.ski : rear ? style.shoulder : flex ? style.pole : style.ski;
    const rib = [[56, -122, 3], [60, -104, 8], [62, -64, 13], [69, -22, 18],
      [72, 10, 21], [74, 44, 21], [81, 64, 17], [94, 88, 8], [98, 97, 2]];
    if (flex || rear) {
      rib[5] = [77, 44, 24];
      rib[6] = [88, 64, 26];
      rib[7] = [112, 82, 19];
      rib[8] = [129, 83, 3];
    }
    mould(rib, old ? 2 : 3.2, sidewall, sign);
    if (sign === 1 || old || flex || rear) {
      const line = old ? [[62, -138, 2], [64, -114, 4], [65, -91, 4], [66, -26, 4], [69, 15, 4],
        [74, 46, 4], [79, 72, 4], [80, 87, 3], [80, 97, 2]]
        : [[58, -124, 1], [63, -87, 2], [68, -46, 3], [76, -10, 4], [79, 20, 4],
          [84, 48, 5], [94, 71, 4], [102, 83, 3], [108, 89, 1]];
      mould(line, 4.1, dial ? accent : rear ? trim : free ? light : trim, sign);
    }
    // Contrafuerte del talón y costillas de la caña. En las de tres
    // piezas, un brazo exterior conecta la articulación con el alerón.
    const heel = old ? style.coat : rear ? piping : flex ? style.ski : shade(boot, dial ? 1.32 : 0.79);
    mould([[89, 84, 3], [111, 77, 12], [126, 62, 16], [137, 46, 13], [149, 30, 5]], 3, heel, sign);
    if (!old) {
      const rib = free || flex ? [[151, 34, 8], [170, 45, 28], [196, 56, 35],
        [219, 52, 33], [top - 2, 39, 8]]
        : [[151, 34, 5], [174, 47, 14], [194, 59, 18], [top - 20, 60, 16], [top - 2, 51, 4]];
      mould(rib, 4.3, rear ? piping : flex ? boot : free ? dark : dial ? shade(dark, 1.5) : style.ski, sign);
      if (!rear) mould([[167, 47, 2], [186, 55, 4], [201, 60, 6], [218, 58, 1]],
        5.2, flex ? trim : free || dial ? accent : trim, sign);
    }
  }
  // Impresión sobre la pared de la carcasa, por encima de la banda de
  // protección y a salvo del giro de la palanca de la hebilla diagonal.
  const mark = rear ? dark : old || flex ? trim : light;
  const print = (y, z) => gearPoint(side(y, z) + 1.95, y, z);
  const cabrio = free || flex;
  insignia(a, style, (u, v) => print((cabrio ? 179 : 111) + 22 * v,
    (cabrio ? -6 : 28) - 23 * u), mark);
  const word = (u, v) => print((old ? 82 : cabrio ? 86 : 88) + 10.4 * v - 7 * u,
    (race ? -2 : cabrio ? -18 : -14) - u * (race ? 53 : cabrio ? 57 : 63));
  gearName(a, style, word, old || flex || rear ? mark : dial ? style.ski : light);

  const plate = rear ? dark : free ? carbon : flex ? style.ski : old ? boot : piping;
  const width = rear ? 27 : free ? 22 : old ? 15 : 21;
  const rise = old ? 214 : rear ? 232 : top - 4;
  const back = (y) => y < 145 ? 123 - (y - 88) * 0.21 : center(y) + 83;
  gearSkin(a, [[79, 0.31], [91, 0.67], [106, 0.92], [120, 0.89], [144, 0.78],
    [158, 0.91], [171, 1], [186, 1], [rise - 12, 1.02], [rise, 0.78]],
    14, ([y, w], u, v) => [width * w * Math.sign(u) * Math.abs(u) ** 0.46, y,
      back(y) + 7 * v - 2 * u * u, plate], 0.26);
  if (rear) {
    rearBootLock(a, style, center, side);
    return;
  }
  const h = free ? 219 : old ? 176 : 174;
  insignia(a, style, (u, v) => {
    const y = h + v * (old ? 20 : 24);
    return gearPoint(u * (old ? 20 : 24), y, back(y) + 7.7 - 3.5 * u * u);
  }, old || flex ? trim : light);
  if (free) {
    // Palanca de marcha de doble brazo. El seguro atraviesa el puente.
    for (const sign of [-1, 1]) {
      const x = 14 * sign;
      gearWeb(a, [[x, 118, 120], [x, 127, 124], [x, 141, 121], [x, 170, 119], [x, 187, 120],
        [x, 196, 115]], [7, 0, 0], 8, steel, 0.68);
      gearBolt(a, [x, 127, 128], [0, 0.16, 1], 4.1, steel, 8);
      gearBolt(a, [x, 188, 123], [0, 0.16, 1], 4.1, steel, 8);
    }
    gearWeb(a, [[0, 147, 113], [0, 160, 122], [0, 188, 121], [0, 201, 112]],
      [21, 0, 0], 11, dark, 0.31);
    gearWeb(a, [[0, 155, 125], [0, 178, 126], [0, 190, 125]],
      [10, 0, 0], 4, accent, 0.25);
    gearWire(a, [[-19, 189, 121], [19, 189, 121]], 3.8, dark, 0.32, 8);
  } else {
    for (const y of old ? [123] : [133, 207]) {
      gearBolt(a, [0, y, back(y) + 7.8], [0, 0.2, 1], old ? 5 : 8, race ? trim : steel, 10);
    }
  }
}

// Cierre de entrada trasera. El rodillo se tensa desde el costado,
// con una maneta calada articulada en ambos extremos y dos guías de cable.
function rearCam(a, style, mount) {
  const { dark, accent, studio } = style;
  const x = mount(208, 4, 12)[0];
  const p = (s, r, h = 0) => [x + r - s * 0.082, 208 + h, 5 - s];
  const button = (s, r, w) => [...p(s, r), [0, w, 0]];
  gearWeb(a, [button(-14, -9, 25), button(-8, -4.5, 37), button(-2, -4.5, 35),
    button(4, -8, 29)], [0, 30, 0], 8, dark, 0.32);
  for (const sign of [-1, 1]) {
    const h = 12 * sign;
    const start = a.count;
    const cheek = [p(-2, 1.6, h), p(0, 2.8, h), p(6, 3.8, h),
      p(20, 3.6, h), p(29, 4.7, h), p(36, 7.3, h)];
    gearWeb(a, studio ? gearCurve(cheek) : cheek, [0, 7, 0], 8, dark, 0.32);
    gearWeb(a, [p(0, 7, h), p(8, 8, h), p(28, 8.6, h), p(34, 11.2, h)],
      [0, 3, 0], 1.7, accent, 0.3);
    bisagra(a,start,p(0,2),[0,1,0],-68);
    const y = 208 + h;
    const eye = [mount(y, 17, 7.5), mount(y, 10, 11.5), p(0, 1.5, h)];
    gearWire(a, eye, 3.4, steel, 0.61, 8);
    if (studio) {
      gearBolt(a, mount(208 + sign * 20.5, 4, 6.7), [1, 0, 0], 3.9, grey);
      gearBolt(a, p(-0.2, 6.6, h), [1, 0, 0], 3.1, steel);
      bootTurn(a, eye[0], sub(eye[1], eye[0]).toArray(), [[-3, 3.6, dark], [-1, 4.4, dark],
        [0, 4.5, steel], [1, 4.6, grey], [3, 4.5, dark], [5, 3.8, dark]], 12);
    }
  }
  bootAxle(a, p(0, 2), [0, 1, 0], 17.5, 3.63);
  // El tornillo central remacha la placa por detrás del eje y deja el
  // espacio necesario para que el rodillo salga al levantar la maneta.
  gearBolt(a, p(-10, 1.3), [1, 0, 0], 3.9, steel);
  const start = a.count;
  bootAxle(a, p(32, 6.3), [0, 1, 0], 17.4, 3.8);
  const peg = p(1, 3.6), ends = p(32, 6.3);
  gearWire(a, [peg, ends], 2.4, grey, 0.66, 7);
  const axis = sub(ends, peg).normalize().toArray();
  if (studio) {
    const spool = [[3.8, 4.3, dark], [4.5, 5.4, dark], [5.3, 6.1, accent]];
    for (let i = 0; i < 6; i++)
      spool.push([6 + 1.9 * i, 6.4, accent], [6.8 + 1.9 * i, 5.15, shade(accent, 0.39)]);
    spool.push([17.6, 6.2, accent], [18.9, 5.5, dark], [19.9, 4.5, grey]);
    bootTurn(a, peg, axis, spool, 24, 0.27);
    bootTurn(a, peg, axis, [[20, 3.3, grey], [21, 3.8, steel], [22.1, 3.1, grey],
      [23, 3.8, steel], [24.1, 3.1, grey], [25, 3.8, steel], [26, 3.2, grey]], 12);
  } else {
    bootTurn(a, peg, axis, [[3, 5, dark], [5, 7, accent], [16, 7, accent], [19, 5, dark]], 12, 0.31);
  }
  const pad = [button(28, 1.5, 17), button(31, 5, 18), button(35, 7, 22),
    button(40, 8.7, 23), button(47, 11, 29), button(51, 11, 25)];
  gearWeb(a, pad, [0, 23, 0], 7.8, accent, 0.29);
  for (const t of [39, 43, 47]) {
    const h = 12.65 + (t - 39) * 0.3;
    gearWire(a, [p(t, h, -8), p(t, h + 0.45), p(t, h, 8)], 1.12, shade(accent, 0.56), 0.31);
  }
  bisagra(a,start,p(0,2),[0,1,0],-68);
}

// El selector corre en dirección al empeine. La pieza de plástico se
// desliza entre dos carriles, sobre una cremallera de paso corto.
function rearSlide(a, style, arch) {
  const { dark, shoulder, accent, studio } = style;
  const p = (s, r, d = 0) => [d, 139 + 0.573 * s + 0.82 * r, -126 + 0.82 * s - 0.573 * r];
  const normal = [0, 0.82, -0.573];
  const rail = (w) => [w, 0, 0];
  gearWeb(a, [p(-17, -4), p(-15, 0), p(8, 0), p(20, -2)], rail(32), 9, shoulder, 0.3);
  gearWeb(a, [p(-15, 3.7), p(-13, 5), p(13, 5), p(17, 3)], rail(21), 4, dark, 0.28);
  for (const d of [-12, 12])
    gearWeb(a, [p(-16, 3, d), p(-13, 6, d), p(14, 6, d), p(16, 4, d)], rail(4), 6, dark, 0.34);
  for (let i = 0; i < 5; i++) {
    const s = -11 + 5.6 * i;
    gearWire(a, [p(s, 7, -9), p(s, 7, 9)], 1.24, steel, 0.62, 6);
  }
  gearWeb(a, [p(-6, 8.5), p(-5, 11), p(6.7, 11), p(11, 7.7)], rail(19), 5, accent, 0.3);
  bootAxle(a, p(7.5, 9), [1, 0, 0], 12.4, 2.6);
  for (const s of [-3.6, -0.2, 3.2])
    gearWire(a, [p(s, 13.5, -7), p(s, 13.5, 7)], 1.06, shade(accent, 0.57), 0.3);
  // El perfil se ajusta al ángulo exacto de cada tramo del arco.
  const raised = arch.map((point, i) => {
    const dir = sub(arch[i + 1] ?? point, arch[i - 1] ?? point);
    const n = V(0, 18, 30).cross(dir).normalize();
    return { point, n };
  });
  const piece = (i, h) => V(...raised[i].point).addScaledVector(raised[i].n, h).toArray();
  gearWeb(a, raised.map((_, i) => piece(i, 5.2)), [0, 4, 6.7], 2.4, shoulder, 0.29);
  const n = raised.length - 1;
  for (const i of [n / 4, 3 * n / 4])
    gearBolt(a, piece(i, 7.2), raised[i].n.toArray(), 4.4, steel);
  if (!studio) return;
  for (const sign of [-1, 1]) {
    gearBolt(a, [sign * 61.5, 120, -59], [sign, 0.24, -0.31], 7, steel, 12);
    gearBolt(a, p(-11, 9.5, sign * 12), normal, 2.1, grey);
    for (const y of [-6.5, -3, 0.5, 4.1, 7.6]) {
      gearWire(a, [p(y, 9, sign * 10.8), p(y, 9, sign * 13.1)], 0.59, steel, 0.63);
    }
  }
  const lip = [[-41, 106, -139], [-31, 112, -145], [-15, 117, -149],
    [0, 118, -151], [15, 117, -149], [31, 112, -145], [41, 106, -139]];
  const edge = gearCurve(lip);
  gearWeb(a, edge, [0, 7, 12], 7, dark, 0.25);
  gearWeb(a, edge.map(([x, h, z]) => [x, h + 3, z - 2]), [0, 2.4, 4.4], 1.5, black, 0.27);
}

function rearBootLock(a, style, center, side) {
  const { dark, accent, shoulder, trim, light } = style;
  // Los dos cables abrazan sólo el alerón trasero. El frontal queda
  // despejado, con el selector de flexión separado del cierre de caña.
  for (const h of [196, 220]) {
    const cable = Array.from({ length: 19 }, (_, i) => {
      const t = Math.PI * i / 18;
      const y = h + 1.8 * Math.sin(t);
      return [69 * Math.cos(t), y, center(y) + 94 * Math.sin(t)];
    });
    gearWire(a, cable, 2.3, dark, 0.39);
    for (const sign of [-1, 1]) {
      const x = 68 * sign;
      gearWire(a, [[x, h, center(h) + 3], [x, h, center(h) - 13]], 3.4, steel, 0.67, 8);
    }
  }
  for (const sign of [-1, 1]) {
    const mount = (y, z, offset) => [sign * (side(y, z, sign) + offset), y, z];
    gearWeb(a, [mount(181, 3, 0), mount(188, 3, 3.3), mount(226, 3, 3.8), mount(234, 3, 0)],
      [0, 0, 27], 8, dark, 0.33);
    if (sign > 0) rearCam(a, style, mount);
    else gearBolt(a, mount(208, 5, 9.5), [sign, 0, 0], 5.2, steel, 8);
  }
  // Corredera del empeine en una garganta moldeada sobre la puntera.
  const arch = [[-58, 117, -56], [-51, 135, -72], [-34, 152, -85], [-13, 158, -91],
    [0, 161, -91], [13, 158, -91], [34, 152, -85], [51, 135, -72], [58, 117, -56]];
  const bridge = style.studio ? gearCurve(arch) : arch;
  gearWeb(a, bridge, [0, 18, 30], 9.5, style.boot, 0.17);
  rearSlide(a, style, bridge);
  gearWeb(a, [[0, 175, center(175) - 82], [0, 187, center(187) - 85],
    [0, 224, center(224) - 86], [0, 232, center(232) - 84]], [49, 0, 0], 9, dark, 0.31);
  insignia(a, style, (u, v) => {
    const y = 206 + v * 31;
    return gearPoint(-33 * u, y, center(y) - 91);
  }, light);
  // Tensor posterior de la sirga del empeine, con mando estriado.
  gearWeb(a, [[0, 95, 119], [0, 113, 122], [0, 148, 117], [0, 180, 110]],
    [37, 0, 0], 17, dark, 0.25);
  gearSkin(a, [[-9, 23, dark], [-4, 25, dark], [2, 22, steel], [5, 22, dark], [12, 20, dark],
    [15, 17, accent], [16, 13, trim], [15, 9, dark]], style.studio ? 72 : 36,
    ([h, radius, c], u, v, j, i) => {
    const notch = style.studio ? [0, 0.63, 2, 0.63][i % 4] : (i % 2) * 2;
    const r = radius + (j > 2 && j < 5 ? notch : 0);
    return [r * u, 146 + h * 0.2 - v * r, 117 + h + 0.2 * v * r, c];
  }, 0.23);
  gearBolt(a, [0, 149, 132.7], [0, 0.2, 1], 6.7, steel, 12);
}

function bootTrim(a, style, waist, shaft, center, piping) {
  const { design, accent, trim, dark, light } = style;
  const old = design === 'duna', rear = design === 'orbita';
  const free = design === 'arista', flex = design === 'ritmo';
  const mark = rear ? dark : old || flex ? trim : light;

  // Serigrafía en el lateral a la altura de la bóveda plantar. La tira
  // sigue el estrechamiento de la talonera, con el vivo de cada serie.
  const stripe = (z, w, c) => {
    const y = old ? 0 : rear ? -6 : free || flex ? 2 : 7;
    const points = [[-53, 78], [-25, 86], [0, 94], [28, 102], [54, 110], [79, 118]];
    gearBand(a, points.map(([d, h], i) => [
      waist + [0.2, 1, 0.9, 0.0, -3.4, -11.2][i],
      old ? h - (d + 53) * 0.29 + z : h + z + y * (d / 70) - (free || flex ? 8 : 0), d,
    ]), [0, w, 0], c);
  };
  if (design !== 'bruma') {
    stripe(-12, old ? 9 : 12, piping);
    stripe(-3, flex ? 5 : 3, rear || free ? accent : trim);
  }
  const diagonal = free || flex;
  insignia(a, style, (u, v) => gearPoint(waist + (diagonal ? -0.7 + 4.5 * u : 2 + u),
    (diagonal ? 119 : 116) + 28 * v, (diagonal ? 47 : 4) - 30 * u), mark);

  // Nervio posterior en relieve. En la de travesía es la palanca de
  // desbloqueo y en la de entrada trasera el tensor de la talonera.
  const lock = free || rear;
  const plate = rear ? dark : free ? carbon : flex ? style.ski : old ? style.boot : piping;
  const w = rear ? 25 : free ? 16 : 21;
  gearSkin(a, [
    [103, w * 0.72, 118, plate], [116, w, 117, plate],
    [156, w, 110, plate], [180, w - 1, center(180) + 82, plate],
    [220, w, center(220) + 84, plate], [235, w * 0.82, center(235) + 83, plate],
  ], 8, ([h, width, d, c], u, v) => [
    width * Math.sign(u) * Math.abs(u) ** 0.4, h, d + (lock ? 8 : 5) * v, c,
  ], 0.16);
  if (lock) {
    gearSkin(a, [[117, 12, 122, steel], [128, w - 2, 125, dark], [154, w - 3, 119, plate],
      [181, w - 1, 116, accent], [193, w + 1, 112, rear ? light : steel]],
      8, ([y, width, z, c], u, v) => [width * u, y, z + 7 * v, c], 0.28);
    gearBand(a, [[0, 129, 133], [0, 152, 127], [0, 177, 124]], [13, 0, 0], accent);
  }
  const h = lock ? 211 : 180;
  insignia(a, style, (u, v) => {
    const y = h + v * 26;
    return gearPoint(u * 26, y, center(y) + (lock ? 94 : 91));
  }, old || flex ? trim : light);
  if (free || design === 'bruma') {
    // Muescas entre tacos de goma. Se ven de lado incluso sobre el patín.
    for (const [x, z] of [[52, -148], [52, -122], [52, -96], [44, 71], [44, 91], [44, 111]]) {
      gearBand(a, [[x - 3, 32, z], [x + 1, 39, z + 3], [x + 1, 46, z + 5]], [0, 0, -6], black);
    }
  }
  if (rear) {
    // Dos sirgas continuas sujetan el alerón de la bota de entrada trasera.
    for (const y of [195, 220]) {
      const points = Array.from({ length: 17 }, (_, i) => {
        const angle = tau * i / 16;
        return gearPoint((shaft + 6) * Math.cos(angle), y, center(y) + 89 * Math.sin(angle));
      });
      a.strip(points, 0.002, dark, 0.25, 3);
    }
    a.slab(0, 0.207, (center(207) - 89) * 0.001, 0.067, 0.034, 0.012, dark, 0.14);
    a.slab(0, 0.207, (center(207) - 96) * 0.001, 0.044, 0.017, 0.008, accent, 0.19);
    // Corredera del ajuste de flexión sobre la carcasa sin hebillas.
    gearBand(a, [[0, 129, -133], [0, 139, -115], [0, 150, -102]],
      [-31, 0, 0], dark, 0.14);
    gearBand(a, [[0, 131, -132], [0, 138, -120]], [-19, 0, 0], accent);
  }
}

// Sección de revolución. El eje de los casquillos puede ser oblicuo en
// las palancas del empeine y el tensor de la sirga.
function bootTurn(a, p, axis, shape, radial, gloss = 0.62) {
  const d = V(...axis).normalize();
  const u = (Math.abs(d.y) < 0.91 ? V(0, 1, 0) : V(1, 0, 0)).cross(d).normalize();
  const v = u.clone().cross(d);
  gearSkin(a, shape, radial, ([t, r, color], cs, sn) => [
    ...V(...p).addScaledVector(d, t).addScaledVector(u, r * cs).addScaledVector(v, r * sn).toArray(), color,
  ], gloss);
}

// Los pasadores atraviesan las dos orejetas. Los extremos del eje quedan
// expuestos por encima del brazo y se remachan contra un casquillo.
function bootAxle(a, p, axis, half, r, color = steel) {
  if (!a.studio) {
    gearWire(a, [-half, half].map((h) => V(...p).addScaledVector(V(...axis), h).toArray()), r, color, 0.61, 7);
    return;
  }
  const cap = [[half - 2, 0.86 * r, grey], [half - 1.8, 1.17 * r, color],
    [half - 0.5, 1.17 * r, color], [half + 0.1, 0.87 * r, steel],
    [half + 0.25, 0.54 * r, color], [half - 0.4, 0.28 * r, black]];
  bootTurn(a, p, axis, [...cap.map(([t, r, c]) => [-t, r, c]).reverse(), ...cap], 12);
}

// El estribo recorre la caña hasta la cremallera interior. La luz entre
// los dos alambres y el vástago se mantiene incluso al doblar el tobillo.
function bootBail(a, style, points, strap, eye, span, cuff, side) {
  const { design, dark, trim } = style;
  const old = design === 'duna', flex = design === 'ritmo', race = design === 'umbra';
  const narrow = old || flex, teeth = flex ? 5 : race ? 6 : 7;
  const base = old ? steel : race ? trim : flex ? style.ski : dark;
  const tooth = race ? trim : flex ? style.pole : old ? steel : grey;
  const [A, B, C, D] = points;
  const normal = strap.clone().cross(D.clone().sub(A)).normalize();
  const across = (w) => strap.clone().multiplyScalar(w).toArray();
  const height = cuff ? 9.6 : 8.5;
  const last = D.clone().lerp(points[4], cuff ? 0.84 : 0.25);
  const first = B.clone().lerp(A, cuff ? 0.08 : 0.57);
  const medial = old ? [A, B, C] : [first, first.clone().lerp(C, 0.5), C, C.clone().lerp(last, 0.5), last];
  // Tomar la envolvente a lo ancho de la pletina. El cierre oblicuo
  // cruza la articulación y el borde de la lengüeta, de manera que la
  // superficie de apoyo no coincide con la del centro de la cremallera.
  const support = (p, d) => {
    const foot = p.clone().addScaledVector(strap, d);
    let lo = -21, hi = 13;
    for (let step = 0; step < 8; step++) {
      const t = (lo + hi) / 2;
      const q = foot.clone().addScaledVector(normal, t);
      if (Math.abs(q.x) < side(q.y, q.z, Math.sign(q.x) || 1)) lo = t;
      else hi = t;
    }
    return hi;
  };
  const heightAt = medial.map((p) => old ? support(p, 0)
    : Math.max(support(p, 0), support(p, span), support(p, -span)));
  for (let i = 0; i < medial.length; i++) {
    const k = heightAt[i];
    const end = i === 0 || i === medial.length - 1;
    const lift = old || end ? k : Math.max(k, (heightAt[i - 1] + heightAt[i + 1]) / 2);
    medial[i] = medial[i].clone().addScaledVector(normal, 1.6 + lift);
  }
  const ramp = (t, h = 0, offset = 0) => {
    const u = (medial.length - 1) * t;
    const i = Math.max(0, Math.min(medial.length - 2, Math.floor(u)));
    const p = medial[i].clone().lerp(medial[i + 1], u - i);
    // El peine apoya en el plástico. Los dientes se elevan sobre el
    // mismo perfil que sirve de pista a las varillas del cierre.
    return p.addScaledVector(normal, h).addScaledVector(strap, offset).toArray();
  };
  const full = 2 * span + 7;
  const plate = old
    ? [[...ramp(-0.15, -3), across(11)], ramp(-0.02, 0), ramp(0.22, 1), [...ramp(0.35, -1), across(9)]]
    : [[...ramp(-0.19, -3), across(full * 0.6)], ramp(0), ramp(0.25), ramp(0.5), ramp(0.75), ramp(1, -3)];
  gearWeb(a, plate, across(full), 6.4, base, old ? 0.66 : 0.3);
  if (!old) {
    const saw = [];
    for (let i = 0; i < teeth; i++) {
      const t = i * 0.9 / teeth, d = 0.9 / teeth;
      if (a.studio) saw.push([t, 3.2], [t + d * 0.1, height - 1.1],
        [t + d * 0.19, height], [t + d * 0.43, height],
        [t + d * 0.54, height - 0.78], [t + d * 0.95, 3.4]);
      else saw.push([t, 3.2], [t + d * 0.1, height], [t + d * 0.37, height]);
    }
    saw.push([0.9, 3.2]);
    const pitch = a.studio ? [[1, 1.6], [1, 0.66], [0.84, 0], [-0.84, 0], [-1, 0.66], [-1, 1.6]]
      : [[1, 1.6], [1, 0], [-1, 0], [-1, 1.6]];
    gearSkin(a, saw, pitch.length, ([t, h], u, v, j, i) => {
      const [k, d] = pitch[i];
      const low = d > 1, c = h < 4 ? shade(tooth, 0.36) : tooth;
      return [...ramp(t, low ? 1 : h - d, k * (span + 1)), low ? dark : c, d ? 0.74 : 1];
    }, 0.46);
    if (a.studio) for (const sign of [-1, 1]) {
      const channel = [0, 0.25, 0.5, 0.75, 0.92].map((t) => ramp(t, 3.2, sign * (span + 2.2)));
      gearWeb(a, channel, across(1.9), 2.8, base, 0.4);
    }
  }
  gearBolt(a, ramp(old ? 0.06 : -0.12, 3.5), normal.toArray(), 3.6, steel, 6);
  const seat = old ? 0.2 : 0.9 * (teeth - 2.18) / teeth;
  const d = old ? span : span - 0.7;
  const h = old ? 5.6 : height - 2.3;
  const wire = flex ? dark : steel, r = flex ? 1.65 : old ? 1.9 : 2.15;
  const run = old ? points.slice(1, -2) : points.slice(4, -2);
  for (const sign of [-1, 1]) {
    const offset = d * sign;
    const arc = run.map((p, i) => {
      const clearance = old ? 0 : i === 0 ? 2.8 : 0;
      return p.clone().addScaledVector(strap, offset).addScaledVector(normal, clearance).toArray();
    });
    const seatPath = old ? [ramp(seat, h, offset)] : [ramp(seat, h, offset), ramp(0.91, height + 0.6, offset)];
    const end = V(...eye.p).addScaledVector(eye.axis, sign * span).toArray();
    const loop = [...seatPath, ...arc, end];
    gearWire(a, loop, r, wire, 0.65, 5);
    // La funda de acero pintado deja visibles los dobleces y el travesaño.
    if (!narrow) {
      const strip = loop.slice(1);
      const coat = race ? trim : design === 'arista' ? style.light : shade(style.ski, 1.14);
      const cover = a.studio ? gearCurve(strip) : strip;
      gearWeb(a, cover, across(race ? 6.9 : 4.7), 4.45, coat, 0.43);
      if (a.studio && sign === 1) {
        // Rayas de ajuste grabadas junto al casquillo del tensor.
        const end = V(...cover.at(-1)), step = sub(cover.at(-2), cover.at(-1));
        const up = step.clone().cross(strap).normalize();
        const stop = Math.min(step.length(), 19);
        step.normalize();
        for (let j = 0; j < 4; j++) {
          const c = end.clone().addScaledVector(step, 5 + (stop - 5) * (j + 0.5) / 4)
            .addScaledVector(up, 2.24);
          const half = j ? 0.8 : 1.65;
          gearWire(a, [-half, half].map((s) => c.clone().addScaledVector(strap, s).toArray()),
            0.36, dark, 0.29);
        }
      }
    }
  }
  gearWire(a, [ramp(seat, h, -d), ramp(seat, h, d)], r, wire, 0.64, 6);
  if (old && a.studio) {
    for (const sign of [-1, 1]) {
      gearWeb(a, [ramp(0.05, 2, sign * d), ramp(0.2, 7, sign * d), ramp(0.3, 2, sign * d)],
        across(4.5), 3.5, grey, 0.6);
    }
  }
}

// Casquillo roscado entre el estribo y el eje basculante. Las dos tuercas
// y el alma de acero pulido permanecen visibles con la palanca cerrada.
function bootLink(a, style, eye, pivot, span, finish) {
  const { dark, design } = style;
  const old = design === 'duna';
  const axis = sub(pivot, eye.p);
  const length = axis.length();
  axis.normalize();
  const color = old ? steel : design === 'umbra' ? style.trim : dark;
  if (a.studio) {
    const thread = [[-0.8, 2.45, steel], [1.5, 2.45, steel]];
    for (let i = 0; i < 5; i++) {
      const t = 2.1 + i * 1.24;
      thread.push([t, 2.44, grey], [t + 0.46, 2.85, steel], [t + 0.98, 2.61, steel]);
    }
    thread.push([8.5, 2.44, grey], [9.4, 2.49, steel], [length, 2.49, steel]);
    bootTurn(a, eye.p, axis.toArray(), thread, 12);
    bootTurn(a, eye.p, axis.toArray(), [[8.9, 3.4, steel], [9.5, 4.1, finish],
      [11.4, 4.1, finish], [11.8, 3.45, steel]], 6);
  } else gearWire(a, [eye.p, pivot], 2.55, steel, 0.61, 6);
  // El eje del estribo gira con las patillas durante el cierre.
  bootAxle(a, eye.p, eye.axis.toArray(), span + 2.4, old ? 2.7 : 3.4, old ? grey : steel);
  if (!old) {
    const ferrule = (s) => V(...eye.p).addScaledVector(axis, s).toArray();
    const w = eye.axis.clone().multiplyScalar(2 * span - 0.5).toArray();
    gearWeb(a, [[...ferrule(-3.3), w], ferrule(-2), ferrule(2.4), [...ferrule(4), w]],
      eye.axis.clone().multiplyScalar(2 * span + 2.6).toArray(), 9.5, color, 0.33);
    if (a.studio) {
      const across = (s) => V(...eye.p).addScaledVector(eye.axis, s).add(V(5.2, 0, 0)).toArray();
      gearWire(a, [across(-5), across(5)], 1.04, finish, 0.54);
    }
  }
}

// Bastidor de dos brazos, pasador transversal y palanca basculante.
// El estribo es independiente del peine y se asienta entre sus dientes.
function bootRatchet(a, style, path, width, cuff, side) {
  const { design, dark, accent, trim, studio } = style;
  const old = design === 'duna', flex = design === 'ritmo', race = design === 'umbra';
  const free = design === 'arista', diag = !cuff && width[1] > 8;
  const points = path.map((p) => V(...p));
  const A = points[0], B = points[1], P = points.at(-1);
  A.x = -side(A.y, A.z, -1) - 1;
  B.x = -(side(B.y, B.z, -1) || -B.x) - 1.5;
  if (cuff) P.z -= 9;
  if (!cuff && !diag) P.y += old ? 3 : 6;
  // Coordenadas locales del cierre. s es la distancia desde el pasador
  // principal, d la posición entre las alas y h la separación del casco.
  const length = cuff ? (old ? 46 : 56) : diag ? 45 : old ? 36 : race ? 42 : 44;
  const slope = cuff ? (old ? -0.07 : -0.1) : diag ? -0.39 : old ? -0.67 : -0.76;
  const axis = V(0, 1, -slope).normalize(), tangent = V(0, slope, 1).normalize();
  const span = old ? 7.3 : flex ? 8.6 : cuff ? 10.1 : 9;
  const dye = old ? steel : flex ? style.pole : race ? trim : free ? style.light : steel;
  const handle = old ? steel : flex ? style.pole : race ? trim : free ? dark : shade(style.ski, 0.81);
  const trimColor = old ? grey : flex ? trim : race ? dark : accent;
  const W = (w) => axis.clone().multiplyScalar(w).toArray();
  const shoe = (s) => {
    const p = P.clone().addScaledVector(tangent, s);
    return side(p.y, p.z);
  };
  // Las orejetas sí siguen la curvatura. La maneta es rígida, con el
  // extremo ligeramente vuelto hacia arriba para agarrarlo con el guante.
  const bodyX = shoe(0), arc = (shoe(length) - bodyX) / length;
  const at = (s, h, d = 0, fixed = false) => {
    const p = P.clone().addScaledVector(tangent, s).addScaledVector(axis, d);
    p.x = h + (fixed ? side(p.y, p.z) : bodyX + arc * s);
    return p.toArray();
  };
  const pad = (s, h, w) => [...at(s, h, 0, true), W(w)];
  const base = old ? grey : race ? dark : flex ? style.ski : carbon;
  const pin = old ? 9.4 : race ? 10.1 : flex ? 11.6 : 12.2;
  const pivot = at(0, pin);
  const strap = V(...width).normalize();
  const eye = { p: at(old ? -14.5 : -18.3, pin + 0.8), axis: strap.clone().lerp(axis, 0.65).normalize() };
  bootBail(a, style, points, strap, eye, span, cuff, side);
  bootLink(a, style, eye, pivot, span, dye);

  // Base remachada y dos orejetas. El puente inferior se estrecha detrás
  // del eje principal para poder ver la carcasa a través de la maneta.
  const baseWidth = 2 * span + (old ? 5 : 10);
  const foot = [pad(-8, -0.8, baseWidth - 7), pad(-5, 2, baseWidth), pad(4, 3.2, baseWidth),
    pad(12, 2.3, baseWidth - 3), pad(19, -0.4, baseWidth - 10)];
  gearWeb(a, foot, W(baseWidth), 6.7, base, old ? 0.51 : 0.33);
  for (const sign of [-1, 1]) {
    const d = sign * (span - 2);
    gearWeb(a, [at(-5, 4, d), at(-3.7, pin - 2, d), at(2, pin, d), at(7.5, 4, d)],
      W(4.5), 6.2, old ? grey : steel, 0.58);
  }
  gearAxleAndHandle(a, style, { at, W, length, pin, axis, handle, trimColor, dye, span, cuff });
  gearBolt(a, at(11.9, 6.5, 0, true), [1, 0, 0], old ? 3.8 : 4.4, steel, 6);
  if (studio) {
    for (const s of [-1, 1]) {
      const d = s * (span - 0.7);
      gearBolt(a, at(-5.4, 5.2, d, true), [1, 0, 0], 2.4, old ? steel : grey, 6);
    }
  }
}

function gearAxleAndHandle(a, style, joint) {
  const { at, W, length: L, pin, axis, handle, trimColor, dye, span, cuff } = joint;
  const { studio, design, dark } = style;
  const old = design === 'duna', flex = design === 'ritmo', race = design === 'umbra';
  const narrow = old || flex;
  const lift = old ? 6.6 : race ? 6.5 : flex ? 7.5 : 8.4;
  const throat = old ? 4.2 : 5.3;
  const depth = old ? 5 : 6.9;
  const finger = old ? 15 : span * 2 + 11;
  const h = pin + lift;
  const gloss = old ? 0.66 : race ? 0.48 : 0.39;
  const pivot = at(0, pin);
  bootAxle(a, pivot, axis.toArray(), span + throat * 0.5 + 2.4, old ? 3.2 : 4.1);
  // El tirante central pivota dentro de la ventana en U. Las caras de
  // aluminio del brazo rodean el eje y terminan en una uña de goma.
  gearWeb(a, [at(-8, pin + 0.3), at(0, pin + 0.9), at(L * 0.23, pin + 1.4),
    [...at(L * 0.39, pin + 3.4), W(4.5)]], W(old ? 7.1 : 9.6), 7, old ? grey : dark, 0.33);
  // El cierre de los setenta usa tornillo de ranura y acero cromado.
  const head = at(0.12 * L, pin + 5.3);
  if (studio && old) {
    bootTurn(a, head, [1, 0, 0], [[-2.8, 3.15, grey], [-1.4, 3.46, steel],
      [0.4, 3.46, steel], [1.1, 2.69, steel], [1.2, 1.95, grey]], 16);
    gearWire(a, [-2.16, 2.16].map((d) => at(0.12 * L + 0.36 * d, pin + 6.41, d)),
      0.53, dark, 0.24);
  } else gearBolt(a, head, [1, 0, 0], old ? 3.1 : 3.8, steel, 6);
  // Interpolar simultáneamente el eje de la palanca y el ancho de cada
  // sección para que la abertura siga la curva del canto de aluminio.
  const first=a.count;
  const smooth = (rows) => !studio ? rows : rows.flatMap((p, i) => {
    const q = rows[i + 1];
    if (!q) return [p];
    const lo = rows[i - 1] ?? p, hi = rows[i + 2] ?? q;
    return [p, [...gearMiddle(lo, p, q, hi), gearMiddle(lo[3], p[3], q[3], hi[3])]];
  });
  for (const sign of [-1, 1]) {
    const d = sign * span;
    const wall = (s, x, f, w) => [...at(s, x, d * f), W(w)];
    const arm = smooth([wall(-3, pin - 1.7, 1, throat + 1.5), wall(-1, pin + 2.2, 1, throat + 1.5),
      wall(L * 0.16, h - 1.4, 1.1, throat), wall(L * 0.41, h, old ? 0.95 : 1.12, throat + 1.4),
      wall(L * 0.57, h - 1.7, old ? 0.64 : 1.13, throat + 2.1),
      wall(L * 0.71, h - 2, old ? 0.43 : 0.85, throat + 2.7)]);
    gearWeb(a, arm, W(throat), depth, handle, gloss);
    if (studio) {
      // Una línea de anodizado sólo en el borde del brazo, sin cegar
      // el vacío del mecanismo ni tapar la cabeza del remache.
      const rail = arm.slice(1).map(([x, y, z]) => [x + depth * 0.53, y, z]);
      gearWeb(a, rail, W(old ? 1.9 : 2.6), 1.14, old ? steel : dye, 0.63);
      if (old) for (const fraction of [0.26, 0.42, 0.58]) {
        const s = L * fraction;
        gearWeb(a, [at(s - 2.7, h - 2, d * 0.79), at(s, h - 6, d * 0.79), at(s + 1.4, h - 4.8, d * 0.79)],
          W(3.1), 2.7, steel, 0.63);
      }
    }
  }
  const pull = (s, rise, width, offset = 0) => [...at(L * s, h + rise, offset), W(width)];
  const turn = narrow ? 0 : (cuff ? 3.5 : 4.1);
  gearWeb(a, smooth([pull(0.6, -2, finger * 0.67), pull(0.72, -2, finger),
    pull(0.84, -0.5, finger, turn * 0.31), pull(0.97, 3.9, finger - 2, turn),
    pull(1.02, 4.7, finger - 5, turn)]), W(finger), depth, handle, gloss);
  const lip = old ? grey : flex ? style.ski : dark;
  gearWeb(a, [pull(0.78, 1.6, finger - 4), pull(0.95, 6.3, finger - 3, turn),
    pull(1.025, 7.3, finger - 6, turn)], W(finger - 3), 2.4, lip, 0.12);
  if (studio) {
    for (const [t, lift] of [[0.81, 3.8], [0.9, 6.31], [0.98, 8.21]]) {
      const w = finger * 0.34;
      const offset = turn * (t - 0.72) * 3.6;
      gearWire(a, [at(L * t, h + lift, -w + offset), at(L * t, h + lift, w + offset)],
        old ? 0.87 : 1.14, t === 0.9 ? (race ? dye : trimColor) : old ? steel : shade(lip, 1.75), 0.22, 6);
    }
    gearWeb(a, [pull(0.643, 1.5, finger * 0.6), pull(0.72, 1.7, finger * 0.83),
      pull(0.78, 2.1, finger * 0.79)], W(finger - 5), 1.62, trimColor, 0.34);
  } else {
    gearBand(a, [at(0.83 * L, h + 4.55), at(0.91 * L, h + 7, turn * 0.7),
      at(L, h + 8.55, turn)], W(finger * 0.7), trimColor, 0.26);
  }
  bisagra(a,first,pivot,axis.toArray(),cuff?68:old?52:58);
}

function bootClosures(a, style, waist, shaft, center, side) {
  const { design, dark, accent, trim } = style;
  if (design === 'orbita') return;
  const old = design === 'duna', flex = design === 'ritmo', free = design === 'arista';
  const race = design === 'umbra', dial = design === 'bruma';
  const lever = old ? steel : flex ? style.pole : race ? trim : dark;
  const highlight = old ? grey : flex ? trim : free ? style.light : race ? dark : accent;

  // A un lado está el puente fijo. Al otro, el gancho sobre su rampa
  // dentada. Los de carrera quedan casi al ras de la carcasa.
  function hook(path, width, cuff) {
    if (style.detail) return bootRatchet(a, style, path, width, cuff, side);
    const [x, y, z] = path.at(-1);
    const length = cuff ? 46 : 36;
    const rise = race ? 5 : 10;
    if (old || flex) {
      // Estribo de acero abierto en los cierres clásicos, cable más fino
      // en el cierre de tres piezas.
      for (const sign of [-1, 1]) {
        const shift = sign * (flex ? 3 : 6);
        gearBand(a, path.map(([i, h, d]) => [i, h + (cuff ? shift : shift * 0.47), d + (cuff ? 0 : shift)]),
          cuff ? [0, 3, 0] : [0, 1.4, 3], flex ? dark : steel, 0.39);
      }
    } else {
      gearBand(a, path, width, race ? dark : steel, 0.31);
      const rib = path.slice(1, -1).map(([i, h, d]) => [i, h + (cuff ? 0 : 1), d - (cuff ? 1 : 0)]);
      gearBand(a, rib, width.map((v) => 0.59 * v), race ? trim : dark);
    }
    const pad = path.slice(0, 3).map(([x, h, z]) => [x - 1, h + (cuff ? 0 : 1), z - (cuff ? 1 : 0)]);
    gearBand(a, pad, width.map((v) => v * 1.53), old ? grey : dark, 0.28);
    // Palanca con bisel y garganta. Las secciones avanzan hacia el talón.
    gearSkin(a, [[-3, -4, 6], [3, rise, 9], [length - 9, rise - 2, 7], [length, rise + 1, 5]],
      6, ([s, lift, r], cs, sn) => [
        x + lift + cs * 5, y - sn * r - (cuff ? 0.04 : 0.25) * s, z + s, lever,
      ], 0.34);
    gearBand(a, [[x + rise + 5.2, y, z + 4], [x + rise + 3.2, y - (cuff ? 1 : 6), z + length - 9],
      [x + rise + 6, y - (cuff ? 2 : 8), z + length - 1]], [0, 6, 0], highlight, 0.19);
    bootPivot(a, x + rise + 4, y, z + 4, 4.5, old ? grey : steel);
  }

  // Los puentes recorren la parte superior de la horma y bajan hacia
  // fuera. La hebilla diagonal de freeride abraza el pliegue del tobillo.
  const toes = old ? [[124, -142], [144, -111], [161, -83]]
    : race ? [[132, -132], [154, -91]] : [[136, -124]];
  if (dial) bootDial(a, style, waist, side);
  else {
    for (const [y, z] of toes) {
      const w = waist - (z < -140 ? 14 : z < -120 ? 7 : z < -100 ? 5 : 3);
      const drop = style.detail ? 1 : old ? 7 : 4;
      hook([[-w + 5, y - 29, z + 7], [-w + 15, y - 12, z], [-18, y - drop, z - 3],
        [0, y + 3, z - 4], [18, y - drop, z - 2], [w - 13, y - 12, z],
        [w - 5, y - 19, z + 3], [w, y - 34, z + 8]],
        [0, 5, 14], false);
    }
  }
  if (free || flex) {
    hook([[-waist, 128, -15], [-53, 150, -43], [-36, 164, -69], [-16, 168, -78],
      [13, 168, -78], [36, 164, -69], [54, 150, -42], [waist + 3, 126, -15]], [0, 13, 8], false);
  }
  // Dejar paso al rodillo de la cincha cuando se abate el gancho alto.
  const high = style.studio && (free || dial) ? 221 : 226;
  for (const y of old ? [171, 210] : free || flex ? [high] : [181, high]) {
    const z = center(y);
    const front = style.detail ? Math.min(old ? (y > 200 ? -79 : -85) : -87, z - (free || flex ? 102 : 94))
      : z - (y < 200 ? 105 : 100);
    const cheek = style.detail ? Math.min(z - 83, front + 13) : z - 79;
    hook([[-shaft, y, z - 29], [-53, y, z - 58], [-33, y, cheek], [-16, y, front + 4],
      [0, y, front], [16, y, front + 4], [33, y, cheek], [54, y, z - 57], [shaft + 2, y, z - 31]],
      [0, 14, 0], true);
  }
}

function bootReel(a, style, w, side) {
  const { dark, accent, ski, studio } = style;
  // Cada pasada del cable vuelve sobre un patín independiente. El nervio
  // central de las dos guías queda por debajo de las fundas de acero.
  const path = [[w + 1, 126, -64], [44, 142, -79], [31, 152, -85], [14, 161, -89], [0, 164, -90],
    [-17, 158, -91], [-33, 146, -90], [-48, 122, -89], [-35, 136, -101],
    [-19, 151, -102], [0, 155, -104], [18, 152, -104], [36, 137, -105], [52, 114, -106],
    [40, 121, -116], [27, 133, -120], [10, 141, -122], [-8, 142, -122],
    [-21, 136, -122], [-34, 123, -124], [-46, 103, -128], [-31, 118, -137],
    [-17, 128, -137], [0, 133, -137], [17, 130, -137], [32, 121, -135], [45, 99, -134]];
  if (studio) {
    // El extremo de la sirga entra por debajo del carrete fijo.
    path[0] = [w - 8, 121, -64];
    path[1] = [40, 138, -79];
  }
  for (const i of [7, 13, 20, 26]) {
    const p = path[i], sign = Math.sign(p[0]);
    p[0] = sign * (side(p[1], p[2], sign) + 4);
    // Patín en lágrima con encastre para la camisa y tornillo inferior.
    // La sirga rodea el extremo del patín sin cruzar la cabeza del Allen.
    const root = (s, h) => [p[0] + sign * s, p[1] + h, p[2] - 0.34 * h];
    gearWeb(a, [[...root(-4, -10), [0, 3, 10]], root(-3, -6), root(-2, 2),
      root(-3, 10), [...root(-8, 18), [0, 3, 11]]], [0, 5, 17], 7.6, dark, 0.29);
    gearBolt(a, root(2.8, -1.5), [sign, 0.43, -0.2], 6.7, grey, 8);
    const outlet = root(-0.2, 8.6);
    if (studio) {
      for (const k of [i - 1, i + 1]) {
        if (!path[k]) continue;
        const axis = sub(path[k], outlet).normalize().toArray();
        bootTurn(a, outlet, axis, [[0, 2.6, dark], [2, 3.1, dark], [5.8, 3.2, dark],
          [6, 3.3, grey], [7, 3.3, steel], [8, 2.5, dark], [10, 2, dark]], 12, 0.26);
      }
      gearWire(a, [root(2.8, 6), root(2, 10), root(0.7, 14)], 1.4, ski, 0.26);
    }
    path[i] = outlet;
  }
  gearWire(a, studio ? gearCurve(path) : path, 1.53, steel, 0.72, 6);
  for (const [y, z] of [[152, -97], [131, -129]]) {
    const guide = [[-46, y - 34, z + 4], [-36, y - 20, z + 3], [-23, y - 7, z], [-8, y + 1, z],
      [4, y + 3, z], [15, y, z], [26, y - 5, z], [37, y - 18, z + 3]];
    gearWeb(a, studio ? gearCurve(guide) : guide, [0, 11, 18], 8, dark, 0.31);
    const crest = guide.slice(1, -1).map(([x, h, d]) => [x, h + 4.3, d - 2.4]);
    gearWeb(a, studio ? gearCurve(crest) : crest, [0, 6, 11], 3, ski, 0.24);
    gearWire(a, [[-7, y + 7, z - 3], [6, y + 9, z - 3]], 1.3, accent, 0.33, 6);
    if (studio) {
      // Ventanas del pasacables a ambos lados de la nervadura central.
      for (const sign of [-1, 1]) {
        const edge = crest.map(([x, h, d]) => [x, h + 3.6 * sign, d + 6.3 * sign]);
        gearWire(a, gearCurve(edge), 1.17, black, 0.15);
      }
      for (const x of [-21, 17]) {
        gearWeb(a, [[x, y + 0.3, z - 10], [x, y + 5, z - 6], [x, y + 7, z + 4]],
          [5.8, 0, 0], 4.2, dark, 0.29);
      }
    }
  }
  if (studio) return dialCrown(a, style, w);
  // Llanta, ranura de arrastre y corona de goma con moleteado. El plano
  // del tensor se inclina con el lateral del empeine.
  const wheel = [[-12, 31, dark], [-4, 30, ski], [0, 26.5, dark], [2, 22, accent],
    [5, 22, dark], [7, 23.8, dark], [14, 23.8, dark], [16, 20, dark],
    [17, 16, ski], [16, 14.5, dark], [16.4, 11.4, dark]];
  gearSkin(a, wheel, 40, ([h, radius, c], u, v, j, i) => {
    const notch = (i % 2) * 2.4;
    const r = radius - (j === 5 || j === 6 ? notch : 0);
    return [w - 5 + 0.8 * h - 0.6 * u * r, 129 + 0.6 * h + 0.8 * u * r, -62 - v * r,
      c, j === 3 ? 0.8 : 1, j > 4 && j < 8 ? 0.105 : 0.34];
  }, 0.3);
  insignia(a, style, (u, v) => gearPoint(w + 9 - 10 * v, 139.5 + 13.33 * v, -62 - 16 * u), accent);
}

function dialCrown(a, style, w) {
  const { dark, accent, ski } = style;
  const housing = shade(dark, 1.52);
  const local = (h, u, v) => [w - 5 + 0.8 * h - 0.6 * u, 129 + 0.6 * h + 0.8 * u, -62 - v];
  const radial = (h, r, angle) => local(h, r * Math.cos(angle), r * Math.sin(angle));
  // De la cuna de plástico a la cara del mando. El canal del resorte
  // queda en sombra entre los dos labios de la carcasa de liberación.
  const shape = [[-16, 29, dark], [-11, 31.7, dark], [-4, 31.5, ski], [-1, 29.6, ski],
    [0, 28.1, housing], [0.4, 25.7, dark], [0.1, 23.3, black], [1.8, 22.7, black],
    [3.1, 22, accent], [4, 22, accent], [4.6, 24.7, dark], [5.6, 25.7, dark],
    [7.6, 25.4, housing], [13.7, 24.7, housing], [16.4, 22.8, housing], [17.2, 20.2, dark],
    [17.4, 18.5, steel], [17.3, 17.9, ski], [16.7, 16.8, dark], [17, 15.4, dark],
    [18.5, 13.9, housing], [18.9, 12.8, housing]];
  const surface=([h, r, c], u, v, j, i) => {
    const knurl = [0.65, 0.1, -1.45, 0.1][i % 4];
    const groove = j >= 12 && j <= 14, depth = groove ? knurl : 0;
    return [...local(h, u * (r + depth), v * (r + depth)), c,
      groove && knurl < 0 ? 0.56 : 1, groove ? 0.096 : j === 16 ? 0.62 : 0.34];
  };
  // La cuna queda fija incluso al extraer el mando. Un cañón interior
  // entra en el alojamiento y oculta el muelle de liberación.
  gearSkin(a,shape.slice(0,8),96,surface,0.29);
  const first=a.count;
  gearSkin(a,[[-4,20.2,black],...shape.slice(7)],96,
    (row,u,v,j,i)=>surface(row,u,v,j+6,i),0.29);
  for (let i = 0; i < 24; i++) {
    const t = i * tau / 24;
    const lug = [radial(7.5, 25, t), radial(10.2, 25.5, t),
      radial(13.7, 25.1, t), radial(16, 23.4, t)];
    gearWire(a, lug, 1.21, i % 6 === 0 ? ski : dark, 0.087, 9);
  }
  // Cuatro marcas de giro acompañan al disco central estampado.
  for (let i = 0; i < 4; i++) {
    const t = tau * (i + 0.45) / 4;
    const arc = Array.from({ length: 10 }, (_, j) => radial(17.92, 20.3, t + (j - 4.5) * 0.064));
    gearWire(a, arc, 0.78, i % 2 ? accent : ski, 0.19);
  }
  insignia(a, style, (u, v) => gearPoint(...local(19.2, 18 * v, 18 * u)), accent);
  bisagra(a,first,local(0,0,0),[.8,.6,0],-123,3.8);
}

function bootDial(a, style, w, side) {
  // El tensor se inclina con el lateral del empeine. El cable vuelve
  // a las dos guías inferiores y no atraviesa la puntera.
  const { dark, accent, ski } = style;
  const path = [[w, 126, -63], [34, 151, -87], [0, 162, -91], [-29, 145, -91],
    [-46, 118, -90], [-28, 140, -102], [0, 155, -101], [32, 136, -104],
    [54, 114, -106], [36, 124, -119], [0, 142, -123], [-24, 126, -128],
    [-39, 101, -128], [-23, 122, -139], [0, 133, -139], [30, 123, -135], [47, 99, -134]];
  if (style.detail) return bootReel(a, style, w, side);
  a.strip(path.map((p) => gearPoint(...p)), 0.0019, steel, 0.38, 4);
  for (const [y, z] of [[145, -95], [128, -129]]) {
    gearBand(a, [[-47, y - 28, z], [-29, y, z], [0, y + 14, z], [20, y + 5, z]],
      [0, 8, 17], ski, 0.21);
  }
  bootPivot(a, 47, 99, -134, 7.3, ski);
  bootPivot(a, 54, 114, -106, 7.9, ski);
  gearSkin(a, [[-14, 29, dark], [1, 27, dark], [2, 22, accent], [6, 23, dark],
    [13, 23, dark], [15, 17, ski], [16, 14, dark]], 16, ([h, radius, c], u, v, j, i) => {
    const r = radius - (j === 4 && i % 2 ? 2 : 0);
    return [w - 5 + 0.8 * h - 0.6 * u * r, 129 + 0.6 * h + 0.8 * u * r, -62 - v * r, c];
  }, 0.22);
  insignia(a, style, (u, v) => gearPoint(w + 9 - 10 * v, 139.5 + 13.33 * v, -62 - 16 * u), accent);
}

// Desde la cámara de casco se ven la correa y el refuerzo del pulgar.
// Bordón, palma, piel exterior, nudillos, ribete y puño se tiñen por separado.
function glovePaint(style) {
  if (!style) return;
  const { coat, shoulder, trim, accent, dark, light } = style;
  // Los tonos de la palma se funden entre filas. En la gente, una sola piel con
  // el puño oscuro; sólo cambian el ribete y los parches cosidos encima.
  if (style.cut) {
    const skin = style.quilt ? 0xa9683a : shade(dark, 1.25);
    const tones = new Map([[deep, 0.88], [ink, 1], [carbon, 1.05], [navy, 1], [petrol, 0.8], [black, 0.72], [grey, 0.72]]);
    return (c) => (tones.has(c) ? shade(skin, tones.get(c)) : c === vivid ? coat : c === ember ? shade(coat, 0.8) : c);
  }
  const tones = {
    arista: [0x171f2b, dark, 0x343b44, coat, shoulder, 0xa92d15],
    bruma: [0x151d23, dark, 0x315454, 0x234340, trim, coat],
    umbra: [0x131723, shoulder, coat, 0x424a5e, trim, accent],
    ritmo: [0x201c2b, dark, shoulder, coat, trim, accent],
    duna: [0x744331, 0xa86233, 0xd4914c, 0xf0b568, light, 0xa56138],
    orbita: [0x1a3359, 0xdad7c7, light, shoulder, trim, shoulder],
  }[style.design];
  const colors = new Map(
    [deep, ink, carbon, navy, vivid, ember, petrol, grey, black].map((c, i) => [
      c, tones[i] ?? (i === 6 ? tones[3] : i === 7 ? tones[4] : tones[0]),
    ])
  );
  return (c) => colors.get(c) ?? c;
}

// Parche sobre el dorso cerrado alrededor del mango. Eje X hacia el exterior.
// Los extremos se ciñen al cuero. El relieve central protege los metacarpos.
function gloveBack(a, style) {
  const { design, accent, trim, dark, light, shoulder } = style;
  const plate = (y, z, w, h, lift = 0) => (u, v) => {
    const height = y + v * h;
    const depth = z - u * w;
    return [0.0745 + lift - 5.6 * (depth + 0.003) ** 2 - 2.45 * (height - 0.007) ** 2, height, depth];
  };
  const band = (p, col, tilt = 0, gloss = 0.1) => {
    // Dividir el panel a lo ancho y a lo largo para seguir la curvatura.
    const corners = (i,j) => p(i/3, j/3 - 2*i/3*tilt);
    for(let i=-1.5;i<1.5;i++) for(let j=-1.5;j<1.5;j++)
      a.face(corners(i,j),corners(i+1,j),corners(i+1,j+1),corners(i,j+1),col,1,gloss);
  };
  if (design === 'duna') {
    // Ante y punto. Las costuras de la pieza acolchada discurren de muñeca a dedos.
    for (let i = 0; i < 4; i++) {
      const p = plate(-0.002, 0.034 - i * 0.020, 0.013, 0.081, 0.0007);
      a.strip([p(0,-0.5),p(0,0),p(0,0.5)], 0.002, 0x95532f, 0.03);
    }
    return;
  }
  if (design === 'ritmo') {
    // Tres cortes oblicuos de nailon se cruzan en el canto del guante.
    for (let i = 0; i < 3; i++)
      band(plate(0.024 - i * 0.024, 0, 0.075, 0.024, 0.003), [shoulder,accent,style.coat][i], 0.47);
    return;
  }
  if (design === 'orbita') {
    for (let i = 0; i < 4; i++) {
      const p = plate(0.038 - i * 0.026, -0.02, 0.064, 0.021);
      a.strip([p(-0.5,0),p(0,0),p(0.5,0)], 0.0105, shoulder, 0.104, 5);
    }
    band(plate(0,0.021,0.009,0.088,0.003), trim);
    band(plate(0,0.030,0.005,0.088,0.003), 0xe7b867);
    return;
  }
  if (design === 'umbra' || design === 'bruma') {
    const p = plate(0.002, -0.009, 0.088, 0.095, 0.003);
    const rim = [[-0.44,-0.31], [-0.06,-0.52], [0.5,-0.30], [0.5,0.31], [-0.06,0.54], [-0.44,0.33]];
    const core = plate(0.002,-0.009,0.054,0.06,0.008);
    const accentColor = design === 'bruma' ? trim : accent;
    for (let i = 0; i < rim.length; i++) {
      const x = rim[i], y = rim[(i+1) % rim.length];
      a.face(p(...x), p(...y), core(...y), core(...x), i % 3 ? dark : accentColor, 1, 0.23);
      a.face(core(...x), core(...y), core(0,0), null, design === 'bruma' ? shoulder : 0x444c5e, 1, 0.29);
    }
    insignia(a,style,plate(0.002,-0.009,0.031,0.031,0.009),design === 'bruma' ? trim : light);
  } else {
    band(plate(0.003,0.006,0.050,0.089,0.003), style.coat);
    band(plate(0.003,-0.026,0.009,0.089,0.003), light);
    insignia(a,style,plate(0.003,0.006,0.033,0.033,0.007), light);
  }
}

function mitten(style, grip) {
  if(style?.detail) return tailoredGlove(new Garment(),style,grip);
  const a = new Garment(glovePaint(style));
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
  if (!style) a.slab(0.039, 0.039, 0.037, 0.039, 0.025, 0.016, ember);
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
  if(!style) a.strip(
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
  if (style) gloveBack(a,style);
  else for (let i = 0; i < 3; i++) {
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
function cuff(style) {
  if(style?.detail) return tailoredCuff(new Garment(),style);
  const a = new Garment(glovePaint(style));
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
  if (style?.design === 'duna') {
    a.rings([
      [0.099,0.067,0.067,0x9c5e2e],
      [0.104,0.069,0.069,0xecc483],
      [0.114,0.069,0.069,0xedc993],
      [0.118,0.068,0.068,0x99512e],
      [0.132,0.071,0.071,0x99512e],
      [0.137,0.069,0.069,0x562e20],
    ],14,0.04, (p,cs,sn,i,c)=>i < 4 ? c : Math.abs(sn) > 0.81 ? 0x864221 : c);
    a.slab(0,0.069,0.060,0.042,0.031,0.01,0x82441c);
    insignia(a,style,(u,v)=>[u*0.026,0.069+v*0.026,0.066],style.light);
    return a.done();
  }
  a.slab(0.054, 0.095, 0.026, 0.031, 0.048, 0.02, black, 0.11);
  a.slab(0.063, 0.093, 0.027, 0.022, 0.031, 0.024, grey, 0.17);
  a.slab(0.065, 0.092, 0.028, 0.022, 0.019, 0.02, ink);
  a.slab(0, 0.069, 0.061, 0.051, 0.035, 0.01, ink);
  if (style) {
    const panel = style.design === 'orbita' ? style.shoulder : style.dark;
    a.face([-0.025,0.052,0.067],[0.025,0.052,0.067],[0.025,0.086,0.067],[-0.025,0.086,0.067],panel);
    insignia(a,style,(u,v)=>[u*0.028,0.069+v*0.028,0.068],style.design === 'bruma' ? style.trim : style.light);
  } else a.peaks(0, 0.066, 0.067, 0.029);
  return a.done();
}
function stick(style) {
  if (style?.design) return alpinePole(style);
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
  if (style?.detail) {
    // El mango clásico se puede combinar con los puños anatómicos.
    // En ellos la cinta debe pasar por fuera de las protecciones.
    poleStrap(a, style);
    return a.done();
  }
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

function alpinePole(style) {
  const a = new Garment();
  a.pole = true;
  a.studio = !!style.studio;
  const { design, pole, accent, trim, dark, light } = style;
  const race = design === 'umbra', carbonTube = design === 'bruma';
  const extension = design === 'arista', old = design === 'duna';
  // De la punta de acero al centro de la mano siempre hay 1,24 m. La
  // curva del bastón de gigante deja libres la punta y el agarre de transporte.
  const radius = carbonTube ? 7 : race ? 9 : old ? 8.6 : 8;
  const bend = (y) => race ? 45 * smooth((-y - 308) / 420) * smooth((y + 1240) / 520) : 0;
  // El escalonamiento de cada par de filas es la inclinación de la banda
  // serigrafiada. El color queda unido al tubo al cambiar la postura.
  const bands = {
    arista: [[-799, pole], [-795, accent], [-731, accent], [-726, light],
      [-705, light], [-699, dark], [-499, dark], [-496, accent], [-339, accent]],
    bruma: [[-925, dark], [-918, pole], [-461, pole], [-458, dark],
      [-327, dark], [-325, accent], [-312, accent], [-308, pole], [-124, pole]],
    umbra: [[-925, pole], [-835, accent], [-754, accent], [-691, pole],
      [-537, pole], [-531, trim], [-489, trim], [-482, pole], [-386, pole], [-248, accent], [-118, accent]],
    ritmo: [[-826, pole], [-823, style.ski], [-674, style.ski], [-671, light],
      [-646, light], [-643, accent], [-586, accent], [-583, trim],
      [-557, trim], [-553, accent], [-497, accent], [-494, style.ski],
      [-467, style.ski], [-464, pole], [-122, pole]],
    duna: [[-643, pole], [-640, dark], [-622, dark], [-619, pole], [-583, pole], [-580, dark],
      [-555, dark], [-551, pole], [-509, pole], [-506, dark], [-333, dark], [-330, pole], [-118, pole]],
    orbita: [[-874, pole], [-871, light], [-815, light], [-811, style.shoulder],
      [-502, style.shoulder], [-498, light], [-443, light], [-439, pole], [-122, pole]],
  }[design];
  const slope = design === 'ritmo' ? 16 : race ? 22 : old || carbonTube ? 0 : 10;
  const shaft = [
    [-1240, 1.8, carbon], [-1234, 2.2, steel], [-1221, 4.5, steel],
    [-1219, 4.7, old ? steel : black], [-1170, 5.5, old ? steel : dark],
    [-1147, 6.6, dark], [-1134, 6.2, dark], [-1129, 5.6, carbonTube ? dark : pole],
    ...bands.map(([y, c]) => [y, mix(5.6, radius, smooth((y + 1130) / 610)), c, slope]),
    [extension ? -277 : -93, radius, extension ? pole : dark], [-77, radius, dark],
  ];
  // En gigante el fuste se curva de forma continua entre los aros de
  // color, incluso en los tramos largos en los que no cambia la pintura.
  if (style.detail && race) {
    for (let k = shaft.length - 1; k > 0; k--) {
      const [y, r, c, tilt = 0] = shaft[k - 1], [h, w, , end = 0] = shaft[k];
      const steps = Math.ceil((h - y) / 74);
      for (let s = steps - 1; s > 0; s--)
        shaft.splice(k, 0, [mix(y, h, s / steps), mix(r, w, s / steps), c, mix(tilt, end, s / steps)]);
    }
  }
  gearSkin(a, shaft, style.studio ? 20 : style.detail ? 14 : 8, ([h, r, c, slant = 0], u, v) => {
    const y = h + slant * v;
    return [bend(y) + u * r, y, (race ? (1.22 - 0.18 * v) : 1) * r * v, c, 1,
      style.detail ? (h < -1220 || old ? 0.61 : carbonTube ? 0.29 : 0.39) : undefined];
  }, carbonTube ? 0.06 : old ? 0.27 : 0.165);
  if (extension) {
    // Segunda zona de agarre por debajo del puño para travesía.
    const foam = [[-286, 9.5, dark], [-280, 12, dark], [-273, 12, accent],
      [-268, 12, dark], [-96, 13, dark], [-88, 14, carbon]];
    if (style.detail) for (let i = 0; i < 6; i++)
      foam.splice(-2, 0, [-259 + 26 * i, 12.8, dark], [-254 + 26 * i, 11.8, black],
        [-249 + 26 * i, 12.8, dark]);
    gearSkin(a, foam, style.studio ? 16 : style.detail ? 12 : 8, ([h, r, c], u, v, j) => [
      r * u, h + (style.detail && j > 3 && j < 22 ? 6 * Math.abs(u) : 0), r * v, c,
    ], style.detail ? 0.082 : 0.04);
  }
  if (style.detail) rubberGrip(a, style);
  else poleGrip(a, style);
  poleBasket(a, style, bend);
  a.lod();
  poleStrap(a, style);
  // Marca de molde en el tapón y otra tampografiada en el fuste.
  insignia(a, style, (u, v) => gearPoint(27 * u, 101.4, -26 * v), light);
  const h = old ? -414 : race ? -514 : carbonTube ? -389 : extension ? -417 : -747;
  insignia(a, style, (u, v) => {
    const y = h + v * 20;
    return gearPoint(bend(y) + radius + 0.55 - 3.8 * Math.abs(u), y, -13 * u);
  }, race ? dark : light);
  if (style.detail) {
    const zone = old ? -230 : race ? -383 : carbonTube ? -221 : extension ? -597 : -258;
    const text = old || carbonTube ? dark : race ? trim : light;
    gearName(a, style, (u, v) => {
      const y = zone + 134 * u, z = 1.35 * v;
      return gearPoint(bend(y) + (radius + 0.42) * Math.cos(z), y,
        (race ? 1.22 - 0.18 * Math.sin(z) : 1) * radius * Math.sin(z));
    }, text, true);
  }
  return a.done();
}

function rubberGrip(a, style) {
  const { design, dark, accent, trim } = style;
  const old = design === 'duna', pearl = design === 'orbita';
  const race = design === 'umbra', quick = race || design === 'bruma';
  const retro = old || pearl, body = design === 'ritmo' ? accent : retro ? dark : black;
  const lip = old ? 26 : pearl ? 24 : quick ? 20 : 22;
  const top = pearl ? style.shoulder : design === 'arista' ? accent : race ? trim : dark;
  // La palma reposa sobre una superficie convexa continua. La cara opuesta
  // tiene cuatro muescas independientes para falanges y apoyo del índice.
  const rows = [
    [-105, 10, 10, dark], [-99, 12, 12, dark], [-96, 13, 14, trim],
    [-94, lip - 3, 21, trim], [-91, lip, 25, body], [-86, lip, 27, body],
    [-81, lip - 3, 22, body],
    ...empunadura.map(([y,w,r])=>[y,w,r,body]),
    [77, lip, quick ? 31 : 25, body],
    [82, lip + 1, quick ? 33 : 26, top], [89, lip + 1, quick ? 34 : 24, top],
    [96, lip - 1, 26, top], [100, 18, 20, top], [101, 16, 17, top],
  ];
  gearSkin(a, rows, style.studio ? 26 : 16, ([h, w, front, c], u, v, j) => {
    const handle = j > 6 && j < 25;
    const r = v > 0 ? (handle ? 20.5 - 2.4 * Math.abs(h) / 80 : w) : front;
    const z = r * v + (handle ? apoyo(h,retro) : 0);
    const insert = handle && !old && v >= 0.45;
    const groove = j === 10 || j === 14 || j === 18 || j === 23;
    const color = insert ? (pearl ? style.shoulder : race ? style.ski : dark)
      : groove && v < -0.5 ? shade(c, 0.63) : c;
    return [u * w, h + (j > 23 && j < 29 ? Math.min(0, v) * 4 : 0), z,
      color, j < 2 ? 0.68 : 1, j > 24 ? 0.29 : 0.089];
  }, 0.091, true, (j) => j > 4 && j < 26);
  if (quick) {
    for (const sign of [-1, 1]) {
      const rail = [[20, 86, -9], [20, 76, -9], [17, 67, -4], [16, 54, 7],
        [15, 41, 12], [13, 34, 15]].map(([x, h, z]) => [sign * x, h, z]);
      gearWeb(a, rail, [0, 0, 6], 4.5, race ? trim : accent, 0.29);
    }
    for (const y of [-44, -33, -22, -11, 0, 11]) {
      const z = 20.5 - 2.4 * Math.abs(y) / 80 + 3.4 * Math.cos(y * 0.024);
      gearWire(a, [[-7, y, z - 2.1], [0, y + 1, z], [7, y, z - 2.1]], 1.33, carbon, 0.098, 5);
    }
  } else {
    const band = pearl ? style.shoulder : old ? accent : trim;
    gearSkin(a, [[-103, 10.1], [-101, 11.6], [-98, 12.7]], 14,
      ([h, r], u, v) => [u * r, h, v * r, band], 0.28);
    if (retro) for (const y of [-58, -26, 4, 36]) {
      gearWire(a, [[-8, y - 2, 15], [0, y, 20], [8, y - 2, 15]], 1.5, body, 0.107, 5);
    }
  }
}

function poleGrip(a, style) {
  const { design, dark, trim, accent } = style;
  const classic = design === 'duna' || design === 'orbita';
  const grip = design === 'ritmo' ? accent : classic ? dark : black;
  const lip = classic ? 25 : design === 'umbra' ? 19 : 23;
  const crown = design === 'arista' ? accent : design === 'orbita' ? style.shoulder : dark;
  const rows = [
    [-98, 11, dark], [-91, lip, grip], [-84, lip, classic ? dark : trim],
    [-76, 17, grip], [-53, 16, grip], [-40, 18, grip], [-26, 16, grip],
    [-11, 19, grip], [6, 16, grip], [22, 18, grip], [39, 16, grip],
    [55, 19, grip], [70, 19, grip], [80, lip, grip],
    [85, lip + 1, crown], [93, lip, crown], [100, 18, crown],
  ];
  gearSkin(a, rows, 8, ([h, w, c], u, v) => {
    const hook = !classic && h > 67 && h < 94 ? Math.max(0, -v) * 7 : 0;
    const swell = h > -78 && h < 67 ? (w - 16) * Math.max(0, -v) * 1.9 : 0;
    return [u * w, h, v * (w + swell + hook), c];
  }, classic ? 0.085 : 0.046);
}

function shapedBasket(a, style, center, color, y) {
  const { design, dark, accent, trim } = style;
  const old = design === 'duna', free = design === 'arista', race = design === 'umbra';
  const disk = design === 'ritmo', flake = design === 'orbita';
  const hub = old ? grey : flake ? style.shoulder : race ? trim : dark;
  const radial = (t, r, h) => [center(y + h) + r * Math.cos(t), y + h, r * Math.sin(t)];
  const section = ([r, h, c], u, v) => [center(y + h) + r * u, y + h, r * v, c];
  // El casquillo abraza el cono de tungsteno y corta la cara superior.
  gearSkin(a, [[6.2, -17, dark], [7, -15, hub], [7.6, -11, hub], [10.5, -8, hub],
    [11.8, 2, hub], [11.5, 6, hub], [9, 10, hub], [8, 12, old ? grey : accent],
    [8, 15, old ? grey : accent], [6.8, 18, hub]], 14, section, old ? 0.36 : 0.23);
  gearSkin(a, [[4.7, -1221, steel], [5.4, -1219, steel], [5.8, -1214, dark],
    [5.8, -1208, dark], [5.3, -1206, dark]], 12,
    ([r, h, c], u, v) => [center(h) + r * u, h, r * v, c], 0.41);
  if (old) {
    // Aro de elastómero en sección redondeada y siete radios con talón.
    gearSkin(a, [[37, -8, carbon], [39, -10, carbon], [43, -9, color],
      [44, -7, grey], [43.5, -4.5, grey], [41, -3, grey], [38, -4, color],
      [37, -8, carbon]], style.studio ? 56 : 28, section, 0.099, false);
    for (let i = 0; i < 7; i++) {
      const t = tau * i / 7, u = Math.sin(t), v = -Math.cos(t);
      gearWeb(a, [[...radial(t, 7, 3.5), [u * 10, 0, v * 10]],
        radial(t, 13, 2.5), radial(t, 30, -3), [...radial(t, 40, -7), [u * 9, 0, v * 9]]],
        [u * 6.5, 0, v * 6.5], 3.5, grey, 0.11);
    }
    return;
  }
  if (flake) {
    // Palas caladas de seis pétalos. La abertura atraviesa ambas caras.
    gearSkin(a, [[8, 0, dark], [21, -2, dark], [23, 0, color],
      [22, 3.5, color], [10, 5, color]], style.studio ? 48 : 24, section, 0.28);
    for (let i = 0; i < 6; i++) {
      const t = tau * i / 6, u = Math.cos(t), v = Math.sin(t);
      for (const sign of [-1, 1]) {
        gearWeb(a, [radial(t + sign * 0.32, 19, 1.5), radial(t + sign * 0.34, 29, -0.5),
          radial(t + sign * 0.25, 41, -3.5)], [-v * 8, 0, u * 8], 4.3, color, 0.23);
      }
      gearWeb(a, [radial(t - 0.31, 40, -3.3), radial(t - 0.21, 42, -4),
        radial(t + 0.21, 42, -4), radial(t + 0.31, 40, -3.3)], [u * 8, 0, v * 8], 4.8, color, 0.24);
    }
    return;
  }
  if (disk) {
    // Disco con un corte radial de montaje y canto vuelto. Para que el
    // hueco no se cierre, se barre el perfil a lo largo de un arco abierto.
    const edge = [[9, 2], [9, -1.5], [24, -4.7], [26, -4], [27, -2.6], [27, -0.5],
      [25, 0.8], [23, 0.2], [18, 1.3], [11, 4]];
    const samples = style.studio ? 60 : 32;
    const arc = Array.from({ length: samples }, (_, i) => 0.13 + (tau - 0.26) * i / (samples - 1));
    gearSkin(a, arc, edge.length, (t, u, v, j, i) => [
      ...radial(t, ...edge[i]), i >= 2 && i <= 4 ? style.ski : color,
    ], 0.29);
    for (let i = 0; i < 6; i++) {
      const t = tau * (i + 0.5) / 6;
      gearWeb(a, [radial(t, 9, 4), radial(t, 15, 3), radial(t, 24, 0)],
        [3 * Math.sin(t), 0, -3 * Math.cos(t)], 2.8, trim, 0.3);
    }
    return;
  }
  const radius = free ? 52 : race ? 23 : 30;
  const profile = race
    ? [[9, 25], [17, 8], [19, -8], [22.2, -10], [23, -8], [22.8, -2],
      [19, 14], [13, 28], [9, 34], [7, 35]]
    : [[8, -2], [radius * 0.63, -6.5], [radius - 2, -9.5], [radius, -8.5],
      [radius, -5], [radius - 2, -4], [radius * 0.72, 0], [radius * 0.49, 3], [9, 7]];
  // Amplia superficie en nieve honda, ocho muescas en pista y campana
  // aerodinámica para gigante. Los labios tienen espesor en todo el giro.
  const samples = style.studio ? (free ? 72 : 48) : free ? 48 : 32;
  gearSkin(a, profile, samples, ([r, h], u, v, j, i) => {
    const rim = j > 0 && j < 7;
    if (free && rim) {
      const inset = style.studio
        ? [0.51, 0.63, 0.85, 0.94, 0.98, 1, 1, 1, 0.98, 0.94, 0.85, 0.63][i % 12]
        : [0.51, 0.83, 0.94, 1, 1, 1, 0.94, 0.83][i % 8];
      r *= inset;
      h += (1 - inset) * 7;
    }
    if (!free && rim && i % (style.studio ? 6 : 4) === 1 && j >= 2 && j <= 5) h += race ? 6 : 5;
    const c = j < 2 ? dark : j === 4 && race ? style.ski : color;
    return [center(y + h) + u * r, y + h, v * r, c, j < 2 ? 0.69 : 1];
  }, 0.23, false);
  if (free) for (let i = 0; i < 6; i++) {
    const t = tau * (i + 0.5) / 6;
    gearWeb(a, [radial(t, 9, 7), radial(t, 23, 4), radial(t, 39, 0), radial(t, 49, -5)],
      [Math.sin(t) * 5, 0, -Math.cos(t) * 5], 3.3, style.pole, 0.24);
  }
}

function poleBasket(a, style, bend) {
  const { design, dark, accent, trim, light } = style;
  const old = design === 'duna', snowflake = design === 'orbita';
  const race = design === 'umbra', freeride = design === 'arista';
  const disk = design === 'ritmo';
  const color = old ? carbon : snowflake ? style.shoulder : race ? trim : disk ? accent : freeride ? dark : light;
  const y = race ? -1184 : disk ? -1177 : old ? -1169 : -1157;
  if (style.detail) return shapedBasket(a, style, bend, color, y);
  const section = ([r, h, c], u, v) => [u * r, y + h, v * r, c];
  // Casquillo de la roseta y unión al tubo.
  gearSkin(a, [[8, -14, dark], [11, -9, color], [10, 5, dark], [7, 14, dark]], 8, section, 0.1);
  if (old || snowflake) {
    // Roseta de seis palas caladas en los ochenta. En los setenta los
    // radios unen el casquillo a un aro exterior continuo de goma gris.
    const n = snowflake ? 6 : 7, radius = snowflake ? 46 : 43;
    const radial = (t, r, h) => gearPoint(Math.cos(t) * r, y + h, Math.sin(t) * r);
    if (old) gearSkin(a, [[radius - 6, -8, dark], [radius, -9, color],
      [radius + 1, -5, grey], [radius - 6, -4, color]], n * 3, section, 0.08, false);
    for (let i = 0; i < n; i++) {
      const t = tau * i / n;
      if (snowflake) {
        const p = (s, r) => radial(t + s, r, 4 - 0.15 * r);
        a.face(p(-0.54, 7), p(0.54, 7), p(0.53, 23), p(-0.53, 23), color);
        for (const sign of [-1, 1]) {
          const lo = sign > 0 ? 0.18 : -0.48, hi = sign > 0 ? 0.48 : -0.18;
          a.face(p(lo, 22), p(hi, 22), p(hi * 0.72, 39), p(lo * 0.72, 39), color);
        }
        a.face(p(-0.35, 38), p(0.35, 38), p(0.29, radius), p(-0.29, radius), color);
      } else {
        a.face(radial(t - 0.41, 8, 3), radial(t + 0.41, 8, 3),
          radial(t + 0.092, 40, -5), radial(t - 0.092, 40, -5), grey, 0.92, 0.095);
      }
    }
    return;
  }
  if (disk) {
    // Arandela de carrera de dos pulgadas con ranura radial de montaje.
    const p = (i, r, h) => gearPoint(Math.cos(i * 0.42) * r, y + h, Math.sin(i * 0.42) * r);
    for (let i = 0; i < 14; i++) {
      a.face(p(i, 9, 3), p(i + 1, 9, 3), p(i + 1, 26, 0), p(i, 26, 0), color, 1, 0.16);
      a.face(p(i, 26, 0), p(i + 1, 26, 0), p(i + 1, 26, -3), p(i, 26, -3), style.ski);
    }
    return;
  }
  // Las palas anchas de nieve profunda, los dientes de pista y la campana
  // de velocidad se distinguen también en la silueta de sombra.
  const radius = freeride ? 52 : race ? 23 : 30;
  const height = race ? 34 : freeride ? 9 : 12;
  gearSkin(a, [[9, -5, dark], [radius - 3, -9, dark], [radius, -5, color],
    [radius * 0.69, height * 0.68, color], [9, height, color]], freeride ? 24 : 20,
    ([r, h, c], u, v, j, i) => {
      const edge = j === 1 || j === 2;
      if (freeride && i % 4 === 0 && j > 0 && j < 4) r *= 0.54;
      if (!freeride && edge && i % 2) h += 5;
      return [u * r, y + h, v * r, c];
    }, 0.106, false);
}

function poleStrap(a, style) {
  const { design, accent, trim, retro, dark, detail } = style;
  const release = design === 'bruma' || design === 'umbra';
  const w = release ? 27 : retro ? 15 : 21;
  const body = release || design === 'duna' ? dark : black;
  // La cinta envuelve la muñeca detrás de los nudillos. Desde el tapón
  // salen los dos extremos por encima del pulgar y rodean la bocamanga.
  // El canto rueda progresivamente de la dirección x a la dirección z.
  const loop = [
    [-7, 85, 10, [13, 0, 0]], [-25, 94, 17, [11, 0, 12]],
    [-53, 83, 25, [6, 0, w * 0.8]], [-70, 58, 35, [1, -3, w]],
    [-72, 29, 42, [0, -4, w]], [-72, 0, 46, [0, -4, w]],
    [-67, -39, 45, [-1, -3, w]], [-41, -80, 41, [-2, 0, w]],
    [2, -88, 41, [-2, 0, w]], [43, -79, 41, [0, 2, w]],
    [68, -46, 42, [0, 4, w]], [74, -13, 43, [0, 3, w]],
    [76, 17, 41, [-2, 3, w]], [73, 53, 36.6, [-4, 2, w]],
    [57, 82, 23, [-7, 0, w * 0.85]], [28, 93, 17, [-11, 0, 12]],
    [7, 85, 10, [-13, 0, 0]],
  ];
  // Al mostrar el bastón suelto, el tejido cuelga del anclaje por su
  // propio peso. La hebilla acompaña la misma curva de caída.
  const hanging = style.studio && style.display;
  const snug = detail && !hanging;
  if(snug){
    for(let i=2;i<loop.length-2;i++){
      const p=loop[i];
      p[0]*=p[0]<0?.86:.9;
      p[1]*=p[1]<0?1.046:.945;
      if (p[1] > 44) p[2]+=2.8;
      p[2]+=p[0]>0?15*Math.max(0,1-(p[1]/57)**2):0;
    }
  }
  const drop = ([x, y, z]) => {
    const t = Math.max(0, (85 - y) / 173);
    return [x * (0.46 + 0.14 * t) + 10 * t, y - 27 * t, z + 29 * Math.sin(t * 2.3)];
  };
  if (hanging) for (let i = 1; i < loop.length - 1; i++) {
    const p = loop[i], next = drop(p);
    if (i === 1 || i === loop.length - 2) {
      next[1] = 87;
      next[2] = 26;
    }
    loop[i] = [...next, p[3]];
  }
  const ribbon = loop.flatMap(([x, y, z, v], i) => {
    if (!i || i === loop.length - 1) return [loop[i]];
    return [loop[i - 1], loop[i + 1]].map(([u, h, d, w]) => [
      mix(x, u, 0.22), mix(y, h, 0.22), mix(z, d, 0.22), v.map((s, j) => mix(s, w[j], 0.22)),
    ]);
  });
  const border = retro ? trim : accent;
  if (!detail) {
    gearBand(a, ribbon, null, body, 0.037);
    a.slab(0, 0.085, 0.021, 0.029, 0.014, 0.01, release ? accent : dark, 0.18);
    return;
  }
  const weave = style.studio ? ribbon.flatMap((p, i) => {
    const q = ribbon[i + 1];
    if (!q) return [p];
    const lo = ribbon[i - 1] ?? p, hi = ribbon[i + 2] ?? q;
    return [p, [...gearMiddle(lo, p, q, hi), gearMiddle(lo[3], p[3], q[3], hi[3])]];
  }) : ribbon;
  gearWeb(a, weave, null, 2.8, body, retro ? 0.053 : 0.026);
  // El vivo comparte el eje del canto. No hay un extremo suelto detrás de
  // la mano al inclinar el bastón ni al llevar los dos bajo el brazo.
  gearWire(a, weave.map(([x, y, z, v]) => [x + 0.47 * v[0], y + 0.47 * v[1], z + 0.47 * v[2]]),
    1.07, border, 0.044, 4);
  const anchor = [snug?67.9:75.5, 0, snug?56.5:41.5];
  const [x, h, z] = hanging ? drop(anchor) : anchor;
  const frame = [[x - 3, h - 9, z - w / 2], [x, h - 9, z + w / 2], [x, h - 7, z + w / 2 + 2],
    [x + 1, h + 10, z + w / 2 + 2], [x + 1, h + 12, z + w / 2], [x + 1, h + 12, z - w / 2],
    [x, h + 10, z - w / 2 - 2], [x - 3, h - 7, z - w / 2 - 2], [x - 3, h - 9, z - w / 2]];
  gearWire(a, frame, 1.9, retro ? steel : carbon, retro ? 0.6 : 0.22);
  gearWeb(a, [[x - 2, h - 9, z + 1], [x + 2, h - 1, z], [x + 2, h + 10, z - 1]],
    [0, 0, w * 0.8], 4.5, dark, 0.21);
  for (const y of [0, 4, 8])
    gearWire(a, [[x + 4.3, h + y, z - 6], [x + 4.3, h + y, z + 4]], 0.84, border, 0.22, 4);
  if (release) {
    gearWeb(a, [[0, style.studio ? 67 : 65, 16], [0, 76, 24], [0, 87, 28], [0, 95, 21]],
      [16, 0, 0], 10, accent, 0.28);
    gearBolt(a, [0, 82, 32], [0, 0.04, 1], 4.6, steel, 8);
  } else {
    gearWeb(a, [[-14, 86, 16], [-7, 86, 22], [8, 86, 22], [14, 86, 16]],
      [0, 12, 0], 6, dark, 0.18);
  }
}

let kit, binding;
const sets = new Map(),
  heads = new Map();
// En ordenador la gente viste los mismos cortes que quien juega, con los
// colores de cada cual. Cuestan casi lo mismo que la ropa sencilla, que se
// conserva en móvil y sin tarjeta gráfica.
const tailored = new Map();
let fitting = false;
export const tailorCrowd = (on) => (fitting = on);
export const crowdTailored = () => fitting;
function worn(id) {
  const look = clothes(id);
  if (!fitting) return look;
  let style = tailored.get(look);
  if (!style) {
    const { trim, pants, shoulder, helmet, ski } = look;
    // Cuello, puños y remates salen del tono más oscuro que lleve cada cual.
    const glow = (c) => (c >> 16) + 2 * ((c >> 8) & 255) + (c & 255);
    const dark = shade([pants, shoulder, helmet].sort((a, b) => glow(a) - glow(b))[0], 0.7);
    style = { ...modelo(look.cut), ...look, accent: trim, boot: ski, dark, light: 0xf4f1e8 };
    tailored.set(look, style);
  }
  return style;
}
// Coser cada prenda la primera vez que alguien se la pone.
function wardrobe(style) {
  let set = sets.get(style);
  if (!set) {
    set = { ...kit };
    for (const [name, sew] of Object.entries({
      shell: () => shell(style, false),
      loaded: () => shell(style, true),
      shin: () => leg(false, style),
      thigh: () => leg(true, style),
      sleeve: () => sleeve(true, style),
      arm: () => sleeve(false, style),
      // Con plumífero, el casco de hoy: la máscara de dos lunas es de 1977.
      helmet: () => helmet(style.design === 'duna' ? { ...style, design: 'arista' } : style),
      boot: () => boot(style),
      // Para andar, sin la puntera ni la talonera.
      shoe: () => boot(style, false),
      ...(style.design && { glove: () => mitten(style, 'glove'), cuff: () => cuff(style) }),
    })) {
      let part;
      Object.defineProperty(set, name, { get: () => (part ??= sew()), set: (made) => (part ??= made) });
    }
    sets.set(style, set);
  }
  return set;
}
// El hilo auxiliar cose la ropa de cada persona y la manda doblada. Así nadie
// se viste a costa de un fotograma. Lo que ya se haya cosido aquí se queda.
export function foldClothes(id) {
  const style = worn(id),
    set = wardrobe(style),
    parts = {},
    buffers = [];
  const copy = (data) => {
    const own = data.slice();
    buffers.push(own.buffer);
    return own;
  };
  for (const name of ['shell', 'loaded', 'shin', 'thigh', 'sleeve', 'arm', 'glove', 'cuff', 'helmet', 'boot', 'shoe']) {
    if (name === 'loaded' && !style.pack) continue;
    const { vertices, index, count, coarse, prints } = set[name];
    parts[name] = {
      count,
      coarse,
      vertices: copy(vertices),
      index: copy(index),
      prints: prints?.map(([first, print]) => [first, copy(print)]),
    };
  }
  return { parts, buffers };
}
export function hangClothes(id, parts) {
  const set = wardrobe(worn(id));
  for (const [name, part] of Object.entries(parts)) set[name] = Object.assign(Object.create(Garment.prototype), part);
}
// Una percha por diseño y prenda. Nunca se almacenan las combinaciones
// completas de siete piezas, que crecen exponencialmente.
const perchas = new Map();
// Sólo las prendas de estudio compiten por espacio. Pista y telesilla
// conservan sus piezas compartidas y nunca tienen que reconstruirlas al salir.
const recent = new Map();
let studioBytes = 0;
const meshBytes = (part) => part.vertices.byteLength + part.index.byteLength;
export function trimStudio(limit) {
  while (studioBytes > limit) {
    const [part, { rack, key }] = recent.entries().next().value;
    recent.delete(part);
    delete rack[key];
    studioBytes -= meshBytes(part);
  }
}
function material(style, key, build) {
  if (!perchas.has(style)) perchas.set(style, style ? {} : { ...kit, loaded: kit.shell });
  const rack = perchas.get(style);
  const part = (rack[key] ??= build());
  if (style?.studio) {
    const entry = recent.get(part);
    if (entry) recent.delete(part);
    else studioBytes += meshBytes(part);
    recent.set(part, entry ?? { rack, key });
    trimStudio(24 * 1024 ** 2);
  }
  return part;
}

const xAxis = V(1, 0, 0);
function basis(up, axis = xAxis) {
  const z = V().crossVectors(axis, up).normalize();
  return [V().crossVectors(up, z).normalize(), up, z];
}
function axis(a, b, axis) {
  return basis(b.clone().sub(a).normalize(), axis);
}
const narrow = ([right, up, back], slim) =>
  slim === 1 ? [right, up, back] : [right.clone().multiplyScalar(slim), up, back.clone().multiplyScalar(slim)];

export class Equipment {
  constructor(detail=false,studio=false) {
    this.detail = detail;
    this.studio = studio;
    this.bootProfile = bootAxis();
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
  // Sólo para mostrar el par clásico sin llevar las botas puestas.
  classicBinding() {
    if (!binding) {
      const part = new Garment();
      classicBindings(part);
      binding = part.done();
    }
    return binding;
  }
  headwear(cap,variant,display) {
    if(display==='glasses' && (variant||cap)) {
      const style={...(cap??modelo('arista',this.detail,false,this.studio)),solo:true};
      const key=variant?.id??'base-'+cap.design;
      const shelf=this.optics??=new Map();
      if(!shelf.has(key)){
        const a=new Garment();
        a.studio=this.studio;
        if(variant)montarGafas(a,style,variant);
        else {
          const down=style.design==='duna';
          const strap=down?style.dark:style.design==='arista'?style.trim:style.shoulder;
          elastic(a,style,strap,style.design==='ritmo'?style.trim:style.dark);
          if(down)bubbleGoggles(a,style);
          else panorama(a,style);
        }
        shelf.set(key,a.done());
      }
      return shelf.get(key);
    }
    const show = display==='helmet' || display==='glasses';
    if(!variant && (!show || cap)) return material(cap,'helmet',()=>helmet(cap));
    // Las gafas de sol sustituyen a la máscara integrada. Basta conservar el
    // último casco ajustado, sin almacenar seis duplicados de cada calota.
    const last=this.adjusted;
    if(last && last.cap===cap && last.variant===variant && last.show===show) return last.part;
    const part=helmet(cap,variant,{display:show, detail:this.detail,studio:this.studio});
    this.adjusted={cap,variant,show,part};
    return part;
  }
  equip(choice, display = null) {
    const { jacket, pants, helmet: hood, gloves, skis, boots, poles, pack } = choice;
    const pick = (id, isolated=false) => modelo(id, this.detail, isolated, this.studio);
    const bibOnly = display === 'bib';
    const bib = bibOnly || (choice.bib && display !== 'jacket');
    const coat = pick(jacket || (bib ? 'arista':''), display === 'jacket' || bibOnly);
    const cap = pick(hood, display === 'helmet');
    const variant=pantalla(choice.glasses);
    const legs = pick(pants, display === 'pants');
    this.rackLegs = legs?.display && legs.studio;
    const glove = pick(gloves, display === 'gloves');
    const pole = pick(poles, display === 'poles');
    const grip=!glove?.detail||glove.display?'glove':!poles?'original':poles==='duna'||poles==='orbita'?'vintage':'anatomic';
    const shoe=pick(boots);
    this.bootProfile = bootAxis(shoe);
    this.style = coat;
    this.boardStyle = pick(skis);
    this.ski = this.boardStyle?.ski;
    this.jacketMesh = null;
    const bare=!!this.boardStyle || display === 'boots' || display === 'closure';
    const owner=this;
    // Construcción bajo demanda. Al exponer una bota se evita preparar
    // los otros seis productos de estudio que no aparecen en el encuadre.
    this.kit = {
      get shell(){
        if(bib)return material(coat,'vest',()=>shell({...coat, bib, bibOnly},false));
        if(!coat && display==='jacket') {
          const key=pack?'onRackLoaded':'onRack';
          return material(coat,key,()=>shell(undefined,pack,true));
        }
        return material(coat,pack?'loaded':'plain',()=>shell(coat,!!pack));
      },
      get sleeve(){return material(coat,'sleeve',()=>sleeve(true,coat));},
      get arm(){return material(coat,'arm',()=>sleeve(false,coat));},
      get thigh(){return material(legs,'thigh',()=>leg(true,legs));},
      get shin(){return material(legs,'shin',()=>leg(false,legs));},
      get helmet(){return owner.headwear(cap,variant,display);},
      get glove(){return material(glove,grip,()=>mitten(glove,grip));},
      get cuff(){return material(glove,'cuff',()=>cuff(glove));},
      get boot(){return material(shoe,bare?'bare':'boot',()=>boot(shoe,!bare));},
      get pole(){
        if(!pole && glove?.detail && !glove.display && display!=='poles'){
          return material(pole,'wideLoop',()=>stick({detail:true,accent:ember,dark:navy}));
        }
        return material(pole,'pole',()=>stick(pole));
      },
    };
    this.filter = variant?.filter ?? cap?.filter ?? 0;
    // En pista resolver todas las perchas antes del primer fotograma.
    if(!display)this.kit={...this.kit};
  }
  dress(id, skiing = false) {
    const style = worn(id);
    this.boardStyle = undefined;
    this.style = style.design ? style : undefined;
    this.bootProfile = bootAxis(style);
    this.kit = wardrobe(style);
    this.ski = style.ski;
    this.jacketMesh = skiing && style.pack ? this.kit.loaded : this.kit.shell;
  }
  // La espalda se curva por encima de la cintura. La recta entre la cadera y
  // los hombros no cambia: las lumbares se enderezan lo que el pecho avanza.
  jacket(b, hip, up, right, round = 0) {
    const mesh = this.jacketMesh || this.kit.shell;
    if (!round) return mesh.apply(b, hip, ...basis(up, right));
    const pivot = 0.15,
      length = 0.505,
      bow = (round * (length - pivot)) / length;
    const [side, , back] = basis(up, right);
    const spine = up.clone().addScaledVector(back, bow).normalize();
    mesh.apply(b, hip, ...basis(spine, side), 1, 1 / Math.hypot(1, bow), { pivot, x: 0, z: -round });
  }
  head(b, head, s, flex) {
    const turn = (s.gaze ?? 0.15 * s.skiAngle + 0.075 * s.bank) + (b.gesture?.turn ?? 0);
    const gaze = V(0.067 * s.bank, 1, 0.154 * flex - 0.13 + (b.gesture?.nod ?? 0) + (s.nod ?? 0)).normalize();
    this.face(b, head, gaze, V(Math.cos(turn), -0.086 * s.bank, Math.sin(turn)));
  }
  face(b, head, up, right, part = this.kit.helmet) {
    if (b.localViewer) b.eye.copy(b.localViewer).sub(head).normalize();
    b.profile = skyline(b, head);
    part.apply(b, head, ...basis(up, right));
  }
  // Una cara por persona. Se modela la primera vez que descansa cerca.
  rested(n, id) {
    if (!heads.has(n)) {
      const style = clothes(id);
      heads.set(n, restingHead(new Garment(helmetPaint(style)), n, style, crown));
    }
    return heads.get(n);
  }
  trousers(b, side, ankle, knee, upper, pelvis) {
    const scale = this.rackLegs ? 1 : ankle.distanceTo(knee) / .447;
    this.kit.shin.apply(b, ankle, ...axis(ankle, knee, pelvis), side, scale);
    this.kit.thigh.apply(b, knee, ...axis(knee, upper, pelvis), side);
  }
  // En recogido el brazo aprieta la manga contra el bastón: `slim` la afina.
  sleeve(b, side, root, elbow, slim = 1) {
    this.kit.sleeve.apply(b, elbow, ...narrow(axis(elbow, root), slim), side);
  }
  hand(b, side, elbow, hand, tip, grip = 0, slim = 1) {
    const arm = narrow(axis(hand, elbow), slim);
    this.kit.arm.apply(b, hand, ...arm, side);
    const phi = grip * side * Math.PI * 0.5;
    const pole = tip
      ? axis(tip, hand, this.detail ? V().crossVectors(hand.clone().sub(tip), arm[1]).normalize() : xAxis)
      : [V(Math.cos(phi), Math.sin(phi), 0), V(-Math.sin(phi), Math.cos(phi), 0), V(0, 0, 1)];
    // Los dedos giran con el bastón y su dorso se orienta hacia el
    // exterior. La bocamanga acompaña parcialmente la flexión de muñeca.
    const wrist = tip && this.detail ? basis(arm[1].clone().lerp(pole[2],.4).normalize(),pole[0]) : arm;
    this.kit.cuff.apply(b, hand, ...wrist, side);
    if (tip) this.kit.pole.apply(b, hand, ...pole, side);
    this.kit.glove.apply(b, hand, ...pole, side);
  }
  // El puño cerrado en torno a un eje cualquiera, con el dorso hacia fuera.
  // Devuelve hacia dónde queda la palma, por si sujeta algo.
  grasp(b, side, elbow, hand, up) {
    const arm = axis(hand, elbow);
    this.kit.arm.apply(b, hand, ...arm, side);
    this.kit.cuff.apply(b, hand, ...arm, side);
    const fist = basis(up, V().crossVectors(up, arm[1]));
    this.kit.glove.apply(b, hand, ...fist, side);
    return fist[0].clone().multiplyScalar(-side);
  }
  // Un pie en el suelo, con la suela de la bota a ras.
  walk(b, side, foot, toes) {
    const right = V(Math.cos(toes), 0, Math.sin(toes)),
      back = V(-Math.sin(toes), 0, Math.cos(toes));
    this.kit.shoe.apply(b, foot.clone().add(V(0, -0.032, 0)), right, V(0, 1, 0), back, side);
    return foot.clone().add(V(0, 0.138, 0)).addScaledVector(back, 0.02);
  }
  // Los dos bastones cuelgan de la mano, paralelos y junto a la rodilla. La
  // separación deja que la roseta de uno roce el tubo del otro sin cortarlo;
  // `slide` es cuánto se han escurrido hacia arriba por el puño y `splay`,
  // cuánto se abren hacia fuera por abajo.
  carry(b, side, hand, lean, slide = 0, splay = 0) {
    const up = V(-splay * side, 1, lean).normalize(),
      frame = basis(up);
    for (const k of [-1, 1]) {
      const at = hand.clone().addScaledVector(up, 0.356 + slide + 0.014 * k);
      at.z += k * 0.027;
      this.kit.pole.apply(b, at, ...frame, side);
    }
  }
  boot(b, side, transform, ankle, knee) {
    const p = transform(0, 0, 0);
    const right = transform(1, 0, 0).sub(p).normalize();
    const back = transform(0, 0, -0.1).sub(p).normalize();
    const up = V().crossVectors(back, right).normalize();
    back.crossVectors(right, up).normalize();
    if (!knee || b.ghost || b.compact) {
      this.kit.boot.apply(b,p,right,up,back,side);
      return ankle;
    }
    // Flexión de la caña. El patín, el talón y la puntera siguen exactamente
    // en la fijación aunque el esquiador cargue la lengüeta o tome un canto.
    const { lowY, highY, highZ } = this.bootProfile;
    const tibia = knee.clone().sub(ankle);
    const h = Math.max(.19, tibia.dot(up));
    const pivot = .142;
    const dz = highY - pivot;
    const entry = ankle.clone().sub(p);
    entry.addScaledVector(tibia,(highY - entry.dot(up))/h);
    const flex = {
      pivot,
      x: clamp(side*entry.dot(right)/dz,-.119,.119),
      z: clamp((entry.dot(back)-highZ)/dz,-.262,.085)
    };
    this.kit.boot.apply(b,p,right,up,back,side,1,flex);
    // El bajo se desliza sobre el botín. Su eje pasa por el centro de la
    // abertura flexionada y por la rodilla. La entrepierna conserva su largo.
    const rim = p.clone().addScaledVector(up,highY).addScaledVector(right,side*flex.x*dz).addScaledVector(back,highZ + flex.z*dz);
    const down = rim.clone().sub(knee);
    return rim.addScaledVector(down,(highY-lowY)/Math.max(.115,-down.dot(up)));
  }
}
