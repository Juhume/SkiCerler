import { bootLift, landing } from './cuerpo.js';
import { Equipment } from './equipo.js';
import { customBoard } from './tablas.js';
import { DEFAULT_LIGHT } from './luz.js';
import {
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  BufferAttribute,
  Mesh,
  ShaderMaterial,
  DynamicDrawUsage,
  DoubleSide,
  Vector3,
  Matrix4,
  Euler,
} from 'three';
import { clamp, mix, smooth, wrap } from './dem.js';
import { armKnock } from './palos.js';
import { GATE } from './golpes.js';
import { LONE, RELIEF, SHEET, flag, gauge, spread, tube } from './banderas.js';
import { BANNER, arch, banner, feet, post, rise as lift } from './arco.js';

const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = vec(0, 1, 0),
  BACK = vec(0, 0, 1);
const white = 0xfafff7,
  ink = 0x162638,
  night = 0x0b1622,
  navy = 0x213c58,
  metal = 0x9caeb3,
  orange = 0xff4c1c,
  red = 0xe83720,
  blue = 0x1b5bde;

function dynamic(buffer) {
  // La primera creación en WebGL también envía todo el búfer.
  return buffer.setUsage(DynamicDrawUsage).onUpload(() => buffer.clearUpdateRanges());
}

// Encuadrar una foto puede requerir dos posturas antes de dibujar. Todas
// las escrituras empiezan en cero. Conservar un solo intervalo por atributo
// hasta que Three lo envíe, incluso si la segunda postura sólo mueve esquís.
function updatePrefix(buffer, count) {
  if (!count) return;
  const pending = buffer.updateRanges[0];
  if (pending) pending.count = Math.max(pending.count, count);
  else buffer.addUpdateRange(0, count);
  buffer.needsUpdate = true;
}

// Lote de mallas de color por vértice, compartido por WebGL y la ruta de CPU.
// Un deportista es una llamada de dibujo. En local +Y apunta al casco y -Z hacia delante.
class Batch {
  constructor(capacity, transparent = false) {
    this.data = new Float32Array(7 * capacity);
    this.index = capacity>65535 ? new Uint32Array(capacity*7) : new Uint16Array(capacity*7);
    this.geo = new BufferGeometry();
    this.stream = dynamic(new InterleavedBuffer(this.data, 7));
    this.geo.setAttribute('position', new InterleavedBufferAttribute(this.stream, 3, 0));
    this.geo.setAttribute('paint', new InterleavedBufferAttribute(this.stream, 4, 3));
    this.geo.setIndex(dynamic(new BufferAttribute(this.index, 1)));
    this.geo.setDrawRange(0, 0);
    this.transform = new Matrix4();
    this.lighting = DEFAULT_LIGHT;
    this.light = this.lighting.sun.clone();
    this.ghost = transparent;
    this.mesh = new Mesh(
      this.geo,
      new ShaderMaterial({
        transparent,
        depthWrite: !transparent,
        side: DoubleSide,
        forceSinglePass: true,
        vertexShader:
          '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec4 paint; varying vec4 tone; void main(){ tone=paint; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);\n#include <logdepthbuf_vertex>\n}',
        fragmentShader:
          '#include <logdepthbuf_pars_fragment>\nvarying vec4 tone; void main(){\n#include <logdepthbuf_fragment>\n gl_FragColor=tone;}',
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.reset();
  }
  // Normal suavizada y posición sobre la pieza de cada vértice, para el
  // sombreador de las puertas. Lo que se deja a cero se ilumina por caras.
  emboss() {
    this.relief = new Float32Array((RELIEF * this.data.length) / 7);
    this.reliefStream = dynamic(new InterleavedBuffer(this.relief, RELIEF));
    this.geo.setAttribute('relief', new InterleavedBufferAttribute(this.reliefStream, 3, 0));
    this.geo.setAttribute('weave', new InterleavedBufferAttribute(this.reliefStream, 3, 3));
  }
  reset() {
    this.n = 0;
    this.j = 0;
    this.rigging?.begin();
    this.transform.identity();
    this.light.copy(this.lighting.sun);
  }
  frame(x, y, z, yaw, pitch = 0, roll = 0) {
    this.transform.makeRotationFromEuler(new Euler(pitch, -yaw, roll, 'YXZ')).setPosition(x, y, z);
    this.light.copy(this.lighting.sun).transformDirection(this.transform.clone().invert());
  }
  pt(x, y, z, color, light = 1, opacity = 1) {
    const out = this.data,
      q = this.n * 7,
      m = this.transform.elements;
    if (this.appearance) {
      // Bastones, cantos y otras piezas rígidas usan la normal de la cara.
      this.appearance[q + 3] = -2;
      this.appearance[q + 4] = x;
      this.appearance[q + 5] = y;
      this.appearance[q + 6] = z;
    }
    out[q] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[q + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[q + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (this.ghost) {
      out[q + 3] = 0.1 * light;
      out[q + 4] = 0.72 * light;
      out[q + 5] = 0.94 * light;
      out[q + 6] = opacity * 0.37;
    } else {
      out[q + 3] = ((color >> 16) * light) / 255;
      out[q + 4] = (((color >> 8) & 255) * light) / 255;
      out[q + 5] = ((color & 255) * (0.16 + 0.84 * light)) / 255;
      out[q + 6] = opacity;
    }
    return this.n++;
  }
  tri(a, b, c) {
    const f = this.index;
    f[this.j++] = a;
    f[this.j++] = b;
    f[this.j++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  panel(a, b, c, d, col, lum = 1) {
    const f = this.n;
    for (const p of [a, b, c, d]) this.pt(p.x, p.y, p.z, col, lum);
    this.quad(f, f + 1, f + 2, f + 3);
  }
  // Anillos elípticos a lo largo del eje de una extremidad, con tapas y
  // radios independientes. Las bandas de color se mantienen al animar la pose.
  loft(a, b, rings, count = 10) {
    const axis = b.clone().sub(a),
      unit = axis.clone().normalize();
    const side = vec()
      .crossVectors(unit, Math.abs(unit.z) < 0.94 ? BACK : UP)
      .normalize();
    const back = vec().crossVectors(side, unit);
    const dotX = this.light.dot(side),
      dotZ = this.light.dot(back),
      dotY = this.light.dot(unit);
    const start = this.n;
    for (let j = 0; j < rings.length; j++) {
      const [t, w, h, col, extra = 0] = rings[j];
      const p = a.clone().addScaledVector(axis, t).addScaledVector(back, extra);
      const lum = j === 0 ? -0.24 : j === rings.length - 1 ? 0.34 : 0;
      for (let i = 0; i < count; i++) {
        const angle = (2 * Math.PI * i) / count;
        const x = Math.cos(angle),
          z = Math.sin(angle);
        const intensity = clamp(0.807 + 0.31 * (x * dotX + z * dotZ) + lum * dotY, 0.49, 1.13);
        this.pt(
          p.x + x * w * side.x + z * h * back.x,
          p.y + x * w * side.y + z * h * back.y,
          p.z + x * w * side.z + z * h * back.z,
          col,
          intensity
        );
        if (j > 0) {
          const now = this.n - 1,
            next = now + (i === count - 1 ? 1 - count : 1);
          this.quad(now - count, now, next, next - count);
        }
      }
    }
    const end = this.n - count;
    for (let i = 1; i < count - 1; i++) {
      this.tri(start, start + i, start + i + 1);
      this.tri(end, end + i + 1, end + i);
    }
  }
  limb(a, b, r, s, color, count = 9) {
    this.loft(
      a,
      b,
      [
        [0, r, r, color],
        [1, s, s, color],
      ],
      count
    );
  }
  done() {
    this.rigging?.finish(this);
    if (this.n > this.data.length / 7 || this.j > this.index.length)
      throw Error('Capacidad de geometría excedida');
    this.geo.setDrawRange(0, this.j);
    const components = (this.rigging?.upload ?? this.n) * 7;
    updatePrefix(this.stream, components);
    if (this.appearanceStream) updatePrefix(this.appearanceStream, components);
    if (this.reliefStream) updatePrefix(this.reliefStream, this.n * RELIEF);
    updatePrefix(this.geo.index, this.rigging?.faces ?? this.j);
    this.mesh.visible = true;
  }
}

// Balizas de entrenamiento virtuales. Sirven de referencia de escala y
// velocidad incluso cuando se desactiva la línea de trazada.
function stakes(course, place) {
  const interval = course.length < 300 ? 17 : 27;
  for (let d = 13; d < course.length - 8; d += interval)
    for (const side of [-1, 1]) {
      const width = course.length < 300 ? 15.7 : 17.2;
      place(course.at(d, side * width), side);
    }
}

// Intersección con el terreno de los rayos procedentes de mástiles y lonas.
// Se precalcula al elegir una pista. El esquiador utiliza una sombra móvil.
// Con GPU, el sombreador calcula la penumbra y el tono de la nieve; por CPU,
// cada franja lleva su color.
export function markerShadows(course, light = DEFAULT_LIGHT, b = new Batch(16384), gpu = b.umbra ?? true) {
  b.reset();
  b.panels = [];
  // Franjas de cada bandera, para que palos.js tumbe la sombra con el palo.
  b.flags = [];
  b.sun = light.sun;
  b.effect = 3;
  b.umbra = gpu;
  if (course.route) {
    b.done();
    return b;
  }
  b.blend = true;
  const { x: sx, y: sy, z: sz } = light.sun;
  const across = Math.hypot(sx, sz);
  b.mesh.material.transparent = true;
  b.mesh.material.depthWrite = false;
  const snow = course.snow;
  // Hasta dónde se sigue el rayo de sol, en metros.
  let reach = 16;
  const point = (p, h, lateral = 0) => {
    const x = p.x + lateral * Math.cos(p.yaw),
      z = p.z + lateral * Math.sin(p.yaw),
      y = p.y + h;
    let lo = 0,
      hi = 0;
    const above = (t) => y - sy * t > snow.height(x - sx * t, z - sz * t);
    while (hi < reach && above(hi)) hi += 0.5;
    lo = Math.max(0, hi - 0.5);
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) * 0.5;
      if (above(mid)) lo = mid;
      else hi = mid;
    }
    return { x: x - sx * hi, z: z - sz * hi, far: hi };
  };
  const mark = (x, z, w, far, h, kind, opacity) => {
    const i = b.pt(x, snow.height(x, z) + 0.022, z, 0x243b62, 1, opacity * (1 - 0.89 * light.cloudy));
    if (gpu) b.data.set([w, far, h, kind], 7 * i + 3);
  };
  // Filas de dos vértices entre dos alturas. ends da los de cada una.
  const strip = (from, to, line, ends) => {
    const a = line(from),
      c = line(to),
      n = Math.max(1, Math.ceil(Math.hypot(a.x - c.x, a.z - c.z) / 0.55)),
      k = b.n;
    for (let i = 0; i <= n; i++) ends(from + ((to - from) * i) / n);
    for (let i = 0; i < n; i++) {
      const j = k + 2 * i;
      b.quad(j, j + 1, j + 3, j + 2);
    }
    return [k, b.n];
  };
  // La sombra de un palo, de la nieve a la punta. El lado positivo es el de
  // la lona. r es el radio que se dibuja por CPU.
  const pole = (p, side, lateral, from, to, r, kind, alpha = 0.36) => {
    const flip = side * (sz * Math.cos(p.yaw) - sx * Math.sin(p.yaw)) < 0 ? -1 : 1;
    const ex = (flip * sz) / across,
      ez = (-flip * sx) / across;
    const line = (h) => point(p, h, lateral);
    return strip(from, to, line, (h) => {
      const o = line(h),
        half = gpu ? spread(kind > LONE ? kind - LONE : gauge(kind - 1), o.far) : r;
      for (const w of [-half, half])
        mark(o.x + ex * w, o.z + ez * w, w, o.far, kind > LONE ? h - to : h, kind, alpha);
    });
  };
  stakes(course, (p) => pole(p, 1, 0, 0, 1.67, 0.047, LONE + 0.041, 0.28));
  // Con GPU las franjas sobresalen por arriba y por abajo lo que la penumbra.
  const over = gpu ? 0.06 : 0;
  for (const g of course.gates)
    for (const side of [-1, 1]) {
      const p = course.at(g.d, g.offset + side * g.r),
        w = side * GATE.width;
      const rise = snow.height(p.x + w * Math.cos(p.yaw), p.z + w * Math.sin(p.yaw)) - p.y;
      const spans = [
        [0, GATE.tops[0] + over],
        [rise, GATE.tops[1] + over],
        [GATE.low - over, GATE.high + over],
      ];
      const inner = pole(p, side, 0, ...spans[0], 0.057, 1),
        outer = pole(p, -side, w, ...spans[1], 0.043, 2);
      const first = b.j;
      const cloth = strip(
        ...spans[2],
        (h) => point(p, h),
        (h) => {
          for (const lateral of [0, w]) {
            const o = point(p, h, lateral);
            mark(o.x, o.z, 0, o.far, h, SHEET, 0.42);
          }
        }
      );
      b.panels.push({ start: cloth[0], first, rows: (cloth[1] - cloth[0]) / 2 });
      // Cada franja va de abajo arriba, entre las alturas de spans.
      b.flags.push({ inner, outer, cloth, spans });
    }
  // El arco de meta, tres veces más alto que una puerta.
  reach = 40;
  const { finish } = course,
    { posts, top } = feet(course);
  for (const p of posts) {
    pole(p, 1, 0, 0, arch.PADDED, arch.PAD, LONE + arch.PAD);
    pole(p, 1, 0, arch.PADDED, arch.TALL + top - p.y, arch.POST, LONE + arch.POST);
  }
  const p = { x: finish.x, y: top, z: finish.z, yaw: finish.yaw },
    W = finish.r - arch.GAP + 2 * over,
    columns = 24;
  const from = arch.LOW - over,
    to = arch.HIGH + over,
    near = point(p, from),
    far = point(p, to);
  const rows = Math.max(2, Math.ceil(Math.hypot(near.x - far.x, near.z - far.z) / 0.8));
  for (let j = 0; j <= rows; j++)
    for (let k = 0; k <= columns; k++) {
      const lateral = W * ((2 * k) / columns - 1),
        h = from + ((to - from) * j) / rows,
        o = point(p, h + lift(lateral, finish.r), lateral);
      const i = b.n;
      mark(o.x, o.z, lateral, o.far, h, BANNER, 0.42);
      if (j && k) b.quad(i - columns - 2, i - columns - 1, i, i - 1);
    }
  b.done();
  return b;
}

// gpu: el sombreador pone la luz, el estampado y las normales suaves. Sin él,
// la luz va cocida en el color de cada vértice.
export function markers(course, gpu = true) {
  const b = new Batch(14200);
  if (gpu) b.emboss();
  b.panels = [];
  // Vértices de cada palo, por bandera: 2 · puerta + (lado derecho).
  b.flags = [];
  b.effect = 4;
  if (course.route) {
    b.done();
    return b;
  }
  stakes(course, (p, side) => {
    b.frame(p.x, p.y, p.z, p.yaw);
    const accent = side === 1 ? orange : 0xf36c27;
    b.loft(
      vec(0, -0.17, 0),
      vec(side * 0.05, 1.67, 0),
      [
        [0, 0.038, 0.038, ink],
        [0.67, 0.039, 0.039, ink],
        [0.68, 0.041, 0.041, white],
        [0.76, 0.041, 0.041, white],
        [0.77, 0.043, 0.043, accent],
        [1, 0.043, 0.043, accent],
      ],
      5
    );
  });
  for (const gate of course.gates) {
    const shade = gate.i % 2 ? blue : red;
    for (let side of [-1, 1]) {
      const p = course.at(gate.d, gate.offset + gate.r * side);
      b.frame(p.x, p.y, p.z, p.yaw);
      // El exterior se clava en su propia nieve, más alta o más baja.
      const w = GATE.width * side,
        rise = course.snow.height(p.x + w * Math.cos(p.yaw), p.z + w * Math.sin(p.yaw)) - p.y;
      const inner = tube(b, 0, 0, 0, GATE.tops[0], shade),
        outer = tube(b, 1, w, rise, GATE.tops[1], shade);
      b.flags[2 * gate.i + (side > 0 ? 1 : 0)] = {
        inner: inner.range,
        outer: outer.range,
        sides: [inner.sides, outer.sides],
      };
      flag(b, p, side, shade);
    }
  }
  const { finish } = course,
    { posts, top } = feet(course);
  posts.forEach((p, i) => {
    b.frame(p.x, p.y, p.z, p.yaw);
    post(b, 2 * i - 1, top - p.y);
  });
  b.frame(finish.x, top, finish.z, finish.yaw);
  banner(b, finish.r);
  b.done();
  return b;
}

// Cinemática inversa de una cadena con dos articulaciones. La rodilla se flexiona
// hacia la espátula. El codo queda al exterior de la línea hombro-mano.
export function joint(a, b, bend, l1, l2) {
  const line = b.clone().sub(a),
    distance = Math.max(0.001, line.length());
  line.multiplyScalar(1 / distance);
  const reach = clamp((l1 * l1 - l2 * l2 + distance * distance) / (2 * distance), 0, l1);
  const side = bend.clone().addScaledVector(line, -bend.dot(line)).normalize();
  return a
    .clone()
    .addScaledVector(line, reach)
    .addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - reach * reach)));
}

// Canto y apoyo de cada tabla en el marco de la trayectoria. En el aire las dos
// comparten el del cuerpo: cada una lo toma desde el de su última huella.
function skiEdge(s, side) {
  const edge = s.edge - side * s.wedge * 1.65,
    own = (side < 0 ? s.left : s.right)?.edge ?? edge;
  return s.airborne ? mix(own, edge, smooth((s.airTime ?? 1) / 0.12)) : own;
}
const footing = (s, side, sin, cos) =>
  vec(side * (s.lead * sin + s.stance * cos), 0, side * (s.stance * sin - s.lead * cos));

// Girar la rodilla alrededor de la pierna, del tobillo a la cadera, hasta que
// la tibia se incline `tilt` hacia +x. No cambia el largo de ningún hueso.
function swivelKnee(knee, ankle, hip, tilt) {
  const line = hip.clone().sub(ankle).normalize(),
    out = knee.clone().sub(ankle);
  const foot = out.dot(line);
  out.addScaledVector(line, -foot);
  const radius = out.length(),
    turn = line.clone().cross(out),
    sine = clamp((0.447 * Math.sin(tilt)) / Math.max(0.05, radius), -0.6, 0.6) * Math.sign(turn.x);
  knee
    .copy(ankle)
    .addScaledVector(line, foot)
    .addScaledVector(out, Math.sqrt(1 - sine * sine))
    .addScaledVector(turn, sine);
}

// Lo que x pasa de un límite, sin esquina al llegar a él.
const beyond = (x, limit, soft) => {
  const t = x - limit;
  return t <= -soft ? 0 : t >= soft ? t : (t + soft) ** 2 / (4 * soft);
};

// Abrir la muñeca a medida que el mango se acerca al puño. Proyectar el
// bastón en el cono admisible conserva la longitud y la dirección de salida.
// Hay holgura tanto para la punta del mango como para el tubo bajo la mano.
// Si el bastón va a pasar por el eje del antebrazo, lo rodea por fuera.
function plantPole(elbow, hand, direction, floor = -Infinity, open = 0.55, outward) {
  const axis = elbow.clone().sub(hand).normalize();
  const length = direction.length();
  if (outward) {
    const near = smooth((axis.dot(direction) / length - 0.8) / 0.2);
    direction.addScaledVector(outward, 0.4 * length * near).setLength(length);
  }
  const alignment = axis.dot(direction) / length;
  const d = Math.abs(alignment);
  if(d>open-.065){
    // Transición cuadrática con velocidad continua en los dos extremos.
    const limit = Math.sign(alignment) * (open-.065*Math.max(0,1-(d-open+.065)/.13)**2);
    direction.addScaledVector(axis,-alignment*length)
      .setLength(length*Math.sqrt(1-limit*limit)).addScaledVector(axis,length*limit);
    if(hand.y+direction.y<floor){
      const y = floor - hand.y;
      const span = Math.sqrt(Math.max(0,length*length-y*y));
      direction.y=0;
      direction.setLength(span);
      direction.y=y;
    }
  }
  return direction.add(hand);
}

// Apartar el bastón de un brazo o una pierna. Se busca dónde pasan más cerca
// los dos ejes y la vara se abre desde el puño, siempre hacia fuera, lo justo
// para dejar sitio a la tela. El hueco nace y muere poco a poco: con el borde
// redondo del miembro la punta daba un tirón al llegar a él.
function skirtLimb(hand, pole, a, b, out, radius) {
  const limb = b.clone().sub(a),
    gap = hand.clone().sub(a);
  const pp = pole.lengthSq(),
    ll = limb.lengthSq(),
    pl = pole.dot(limb),
    lg = limb.dot(gap);
  const t = clamp((pl * lg - ll * pole.dot(gap)) / Math.max(1e-6, pp * ll - pl * pl), 0.1, 1);
  gap.addScaledVector(pole, t).addScaledVector(limb, -clamp((lg + t * pl) / ll, 0, 1));
  const aside = gap.dot(out);
  const cover = Math.max(0, 1 - (gap.lengthSq() - aside ** 2) / (1.25 * radius) ** 2);
  const needed = radius * cover - (aside > 0 ? aside : aside * Math.min(1, 2 * cover));
  if (needed > 0) pole.addScaledVector(out, needed / t);
}

// La sección, los colores y los índices de cada tabla son fijos. Guardar
// sus cotas locales una vez, antes de aplicar el canto y la flexión de
// este instante. La suela y la decoración se deforman con la misma curva.
const boards = new Map();
function boardProfile(accent, tip, side, fullBody, ghost) {
  const vertices = [],
    faces = [];
  const quad = (a, b, c, d) => faces.push(a, b, c, a, c, d);
  const panel = (a, b, c, d, col) => {
    const k = vertices.length / 5;
    for (const p of [a, b, c, d]) vertices.push(p.x, p.y, p.z, col, 1);
    quad(k, k + 1, k + 2, k + 3);
  };
  const stations = [
    [-0.82, 0.036, 0.026, night],
    [-0.804, 0.053, 0.019, night],
    [-0.784, 0.058, 0.013, ink],
    [-0.65, 0.059, 0.011, navy],
    [-0.63, 0.059, 0.011, accent],
    [-0.39, 0.051, 0.011, accent],
    [-0.357, 0.049, 0.012, ink],
    [-0.23, 0.045, 0.014, ink],
    [0.031, 0.043, 0.016, navy],
    [0.269, 0.046, 0.017, night],
    [0.432, 0.051, 0.017, ink],
    [0.599, 0.056, 0.018, navy],
    [0.686, 0.059, 0.021, ink],
    [0.731, 0.06, 0.022, ink],
    [0.796, 0.062, 0.025, ink],
    [0.86, 0.064, 0.034, ink],
    [0.926, 0.065, 0.054, navy],
    [0.982, 0.064, 0.075, ink],
    [0.992, 0.064, 0.079, accent],
    [1.046, 0.058, 0.116, accent],
    [1.075, 0.046, 0.14, accent],
    [1.092, 0.031, 0.156, tip],
    [1.099, 0.017, 0.163, night],
    [1.1, 0.003, 0.164, night],
  ];
  // Suela, flanco de color, canto de acero y dos nervaduras que siguen la
  // flexión de la tabla. El gráfico se deforma junto a los mismos apoyos.
  for (let i = 0; i < stations.length; i++) {
    const [len, w, y, col] = stations[i],
      k = vertices.length / 5;
    const edge = w - 0.0036;
    for (const [x, h, c, light] of [
      [-w, y - 0.014, metal, 0.84],
      [-w, y - 0.004, night, 1],
      [-edge, y, metal, 1.08],
      [-edge + 0.002, y + 0.001, col, 0.85],
      [-edge * 0.51, y + 0.002, col, 1.04],
      [edge * 0.48, y + 0.002, col, 0.92],
      [edge - 0.002, y + 0.001, col, 1.08],
      [edge, y, metal, 1],
      [w, y - 0.004, night, 1],
      [w, y - 0.014, metal, 0.81],
      [w - 0.002, y - 0.017, night, 0.74],
      [-w + 0.002, y - 0.017, night, 0.74],
    ]) {
      vertices.push(x, h, len, c, light);
    }
    if (i > 0)
      for (let j = 0; j < 12; j++) quad(k - 12 + j, k - 12 + ((j + 1) % 12), k + ((j + 1) % 12), k + j);
  }
  if (!ghost) {
    const top = (x, d) => {
      let i = 1;
      while (stations[i][0] < d && i < stations.length - 1) i++;
      const a = stations[i - 1],
        q = stations[i];
      const t = (d - a[0]) / (q[0] - a[0]);
      return vec(side * x * mix(a[1] - 0.006, q[1] - 0.006, t), mix(a[2], q[2], t) + 0.0039, d);
    };
    const dash = (x, y, u, z, w, c) => panel(top(x, y), top(u, z), top(u, z + w), top(x, y + w), c);
    dash(-0.94, 0.305, -0.89, 0.307, 0.248, accent);
    dash(0.86, 0.306, 0.93, 0.307, 0.197, white);
    for (let i = 0; i < 5; i++) dash(0.32, 0.435 + 0.019 * i, 0.71, 0.421 + 0.019 * i, 0.006, metal);
    dash(-0.994, 0.525, 0.994, 0.626, 0.088, accent);
    dash(-0.99, 0.64, 0.99, 0.739, 0.018, white);
    dash(-0.869, 0.673, 0.97, 0.766, 0.007, metal);
    dash(-0.57, 0.807, 0.121, 0.924, 0.047, white);
    panel(top(-0.49, 0.808), top(0.134, 0.945), top(0.237, 0.887), top(0.092, 0.86), white);
    panel(top(-0.115, 0.808), top(0.409, 0.919), top(0.682, 0.809), top(0.379, 0.832), accent);
    dash(-0.94, 0.966, 0.93, 0.966, 0.007, white);
    if (fullBody) {
      dash(-0.975, -0.729, 0.97, -0.676, 0.033, white);
      dash(-0.963, -0.69, 0.963, -0.639, 0.008, white);
      dash(-0.904, -0.518, 0.964, -0.465, 0.055, ink);
      dash(0.37, -0.423, 0.49, -0.42, 0.098, metal);
    }
  }
  return { vertices: new Float64Array(vertices), faces: new Uint16Array(faces) };
}

// En un par ya vestido sólo varían las posiciones. Combinar el marco del
// esquiador con el apoyo, el giro y la flexión deja cuatro términos por eje
// (x, y, longitud y longitud²) y evita recalcular los colores en cada pose.
function bendBoard(b, v, at, cos, sin, cr, sr, rise, bow, arc, cp, sp) {
  const m = b.transform.elements,
    out = b.data;
  const rx = m[0] * cos + m[8] * sin,
    ry = m[1] * cos + m[9] * sin,
    rz = m[2] * cos + m[10] * sin;
  // El cabeceo gira la vertical y el eje largo de la tabla. Sin cabeceo
  // los dos ejes son exactamente los del esquiador.
  const fx = m[0] * sin - m[8] * cos,
    fy = m[1] * sin - m[9] * cos,
    fz = m[2] * sin - m[10] * cos;
  const ux = m[4] * cp - fx * sp,
    uy = m[5] * cp - fy * sp,
    uz = m[6] * cp - fz * sp;
  const lx = fx * cp + m[4] * sp,
    ly = fy * cp + m[5] * sp,
    lz = fz * cp + m[6] * sp;
  const xx = rx * cr + ux * sr,
    xy = ry * cr + uy * sr,
    xz = rz * cr + uz * sr;
  const yx = ux * cr - rx * sr,
    yy = uy * cr - ry * sr,
    yz = uz * cr - rz * sr;
  const dx = lx + ux * rise,
    dy = ly + uy * rise,
    dz = lz + uz * rise;
  const ax = rx * arc + ux * bow,
    ay = ry * arc + uy * bow,
    az = rz * arc + uz * bow;
  const ox = m[0] * at.x + m[4] * at.y + m[8] * at.z + m[12],
    oy = m[1] * at.x + m[5] * at.y + m[9] * at.z + m[13],
    oz = m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14];
  for (let i = 0, q = b.n * 7; i < v.length; i += 5, q += 7) {
    const x = v[i],
      y = v[i + 1],
      d = v[i + 2],
      dd = d * d;
    out[q] = ox + xx * x + yx * y + dx * d + ax * dd;
    out[q + 1] = oy + xy * x + yy * y + dy * d + ay * dd;
    out[q + 2] = oz + xz * x + yz * y + dz * d + az * dd;
  }
  b.n += v.length / 5;
}

function boardFor(b, side, fullBody) {
  const style = b.outfit?.boardStyle;
  if (style) return customBoard(style, side, !!fullBody);
  const id = ((b.outfit?.ski ?? -1) + 1) * 8 + (side > 0 ? 1 : 0) + (fullBody ? 2 : 0) + (b.ghost ? 4 : 0);
  let board = boards.get(id);
  if (!board) {
    board = boardProfile(b.outfit?.ski ?? orange, b.outfit?.ski ?? red, side, fullBody, b.ghost);
    boards.set(id, board);
  }
  return board;
}

// Suela de la tabla bajo la fijación: el punto más bajo entre `from` y `to`
// (metros a lo largo de la tabla) con las espátulas levantadas `pitch`.
// Cada tabla guarda una vez la altura mínima de sus caras cada centímetro
// junto a la fijación. Las piezas de encima no bajan de la suela.
const SOLE = { from: -0.3, step: 0.01, count: 61 };
const soles = new WeakMap();
function soleProfile(board) {
  const { vertices: v, faces: f } = board,
    { from, step, count } = SOLE;
  const low = new Float64Array(count).fill(Infinity);
  for (let k = 0; k < f.length; k += 3)
    for (let e = 0; e < 3; e++) {
      const a = f[k + e] * 5,
        c = f[k + ((e + 1) % 3)] * 5;
      const la = v[a + 2],
        lc = v[c + 2];
      const first = Math.max(0, Math.ceil((Math.min(la, lc) - from) / step - 1e-9)),
        last = Math.min(count - 1, Math.floor((Math.max(la, lc) - from) / step + 1e-9));
      for (let i = first; i <= last; i++) {
        const t = lc !== la ? clamp((from + i * step - la) / (lc - la), 0, 1) : 0;
        low[i] = Math.min(low[i], v[a + 1] + (v[c + 1] - v[a + 1]) * t);
      }
    }
  return low;
}
export function soleUnder(b, side, from, to, pitch = 0) {
  const board = boardFor(b, side, true);
  let low = soles.get(board);
  if (!low) soles.set(board, (low = soleProfile(board)));
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const at = (len) => {
    const k = clamp((len - SOLE.from) / SOLE.step, 0, SOLE.count - 1),
      i = Math.min(SOLE.count - 2, Math.floor(k));
    return mix(low[i], low[i + 1], k - i) * cp + len * sp;
  };
  let lowest = Math.min(at(from), at(to));
  for (let len = Math.ceil(from / SOLE.step) * SOLE.step; len < to; len += SOLE.step) lowest = Math.min(lowest, at(len));
  return lowest;
}

// Lo más que se dobla una tabla cargada: 5 cm de flecha entre los apoyos.
const FLEX = 0.052;
const SOLE_POINT = vec();

// `pitch` levanta las espátulas girando la tabla y la bota sobre `at`, en
// el plano vertical del esquí. `rise` sólo cizalla la tabla.
export function ski(batch, at, roll, toeAngle, rise, bow, arc, side, fullBody, withBoot = fullBody, pitch = 0) {
  const b = batch,
    cos = Math.cos(toeAngle),
    sin = Math.sin(toeAngle);
  const cr = Math.cos(roll),
    sr = Math.sin(roll);
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const transform = pitch
    ? (x, y, len) => {
        const u = x * cr - y * sr + arc * len * len;
        const up = y * cr + x * sr + len * (rise + bow * len);
        const along = len * cp - up * sp;
        return vec(at.x + u * cos + along * sin, at.y + up * cp + len * sp, at.z + u * sin - along * cos);
      }
    : (x, y, len) => {
        const u = x * cr - y * sr + arc * len * len;
        return vec(
          at.x + u * cos + len * sin,
          at.y + y * cr + x * sr + len * (rise + bow * len),
          at.z + u * sin - len * cos
        );
      };
  const style = b.outfit?.boardStyle;
  const board = boardFor(b, side, fullBody);
  const { vertices: v, faces, finish, normals } = board;
  const appearance = finish && b.appearance;
  const base = b.n;
  const rig = b.rigging;
  if (rig?.segment && rig.boardStyle !== style) {
    rig.boardStyle = style;
    rig.resetBody = true;
  }
  const same = b.castShadow && rig?.indices && !rig.resetBody;
  if (same && appearance && !normals) bendBoard(b, v, at, cos, sin, cr, sr, rise, bow, arc, cp, sp);
  else {
    for (let i = 0; i < v.length; i += 5) {
      const x = v[i],
        y = v[i + 1],
        len = v[i + 2];
      const u = x * cr - y * sr + arc * len * len;
      let index;
      if (pitch) {
        const up = y * cr + x * sr + len * (rise + bow * len),
          along = len * cp - up * sp;
        index = b.pt(at.x + u * cos + along * sin, at.y + up * cp + len * sp, at.z + u * sin - along * cos, v[i + 3], v[i + 4]);
      } else
        index = b.pt(
          at.x + u * cos + len * sin,
          at.y + y * cr + x * sr + len * (rise + bow * len),
          at.z + u * sin - len * cos,
          v[i + 3],
          v[i + 4]
        );
      if (appearance) {
        // Brillo por pieza y coordenadas locales incluso al cantear o flexar.
        const q = index * 7;
        appearance[q + 3] = finish[index - base];
        appearance[q + 4] = x;
        appearance[q + 5] = y;
        appearance[q + 6] = len;
        if (normals && appearance[q + 3] > 0) {
          // En el probador se suavizan también las curvas del metal. Aplicar
          // a la normal la inversa transpuesta de la flexión antes de girar.
          const k = 3 * (index - base),
            m = b.transform.elements;
          const nx = normals[k] * cr - normals[k + 1] * sr;
          const ny = normals[k] * sr + normals[k + 1] * cr;
          let nd = normals[k + 2] - 2 * len * arc * nx - (rise + 2 * bow * len) * ny,
            nu = ny;
          if (pitch) {
            nu = ny * cp + nd * sp;
            nd = nd * cp - ny * sp;
          }
          const vx = nx * cos + nd * sin,
            vz = nx * sin - nd * cos;
          appearance[q] = m[0] * vx + m[4] * nu + m[8] * vz;
          appearance[q + 1] = m[1] * vx + m[5] * nu + m[9] * vz;
          appearance[q + 2] = m[2] * vx + m[6] * nu + m[10] * vz;
        }
      }
    }
  }
  // Sólo cambiar de tabla exige rehacer estos índices. Ambas cámaras comparten
  // el mismo par y sus herrajes aunque no cambien ni las botas ni la ropa.
  if (same) b.j += faces.length;
  else for (let i = 0; i < faces.length; i++) b.index[b.j++] = base + faces[i];
  if (withBoot) b.outfit.boot(b, side, transform);
  const ankle = transform(0, 0.17, -0.02);
  return {
    ankle,
    transform,
    tail: transform(0, 0, board.tail ?? -0.8),
    nose: transform(0, 0, board.nose ?? 1.04),
  };
}

// Máscara para snowPass de WebAssembly. Al esquiar de frente sólo las
// tablas y el cuello llegan aquí deformados. Las prendas se proyectan
// directamente desde sus bases, sin calcular colores de un cuerpo oculto.
export class Silhouette {
  static fromWasm(api) {
    const mem = api.memory.buffer;
    const mask = new Silhouette(
      new Uint8Array(mem, api.silhouette(), 512 * 512 * 4),
      new Float32Array(mem, api.buffer(), 2 * 16384)
    );
    mask.faces = new Uint16Array(mem, api.indices(), 7 * 16384);
    mask.api = api;
    return mask;
  }
  constructor(data = new Uint8Array(512 * 512 * 4), scratch = new Float32Array(2 * 16384)) {
    this.data = data;
    this.pixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
    this.u = scratch.subarray(0, scratch.length/2);
    this.v = scratch.subarray(scratch.length/2);
  }
  begin(s, light, photo = false) {
    this.run = s;
    this.ray = light.projection;
    this.width = photo ? 512 : 128;
    this.side = photo ? 512 : 256;
    this.pixels.fill(0, 0, this.side * this.side);
  }
  project(body) {
    const { u, v, run: s, side: width, ray } = this;
    const verts = body.data;
    const unit = width * ray.z,
      center = (width - 1) * 0.5;
    for (let i = 0, j = 0; i < body.n; i++, j += 7) {
      const h = verts[j + 1] - s.y - 0.89;
      u[i] = center + (verts[j] - s.x + ray.x * h) * unit;
      v[i] = center + (verts[j + 2] - s.z + ray.y * h) * unit;
    }
    this.fill(body.index, body.j);
    this.run = null;
    if (this.side === this.width) return;
    if (this.api) return this.api.shadowReduce();
    // Cuatro muestras por texel en movimiento. Su cobertura mantiene el
    // trazo de los bastones finos. Reducir en el propio búfer de snowPass.
    const { pixels } = this;
    let out = 0;
    for (let y = 0; y < width; y += 2)
      for (let i = y * width, end = i + width; i < end; i += 2) {
        const sum =
          (pixels[i] & 1) + (pixels[i + 1] & 1) + (pixels[i + width] & 1) + (pixels[i + width + 1] & 1);
        pixels[out++] = Math.min(255, sum * 64) << 24;
      }
  }
  place(body, part, p, right, up, back, sign, scale, flex) {
    const { u, v, run: s, side: width, ray } = this;
    const m = body.transform.elements,
      unit = width * ray.z;
    // Componer la rotación, la dirección del sol y la escala de la máscara
    // una vez por prenda. El origen permanece cerca de los pies.
    const ax = unit * (m[0] + ray.x * m[1]),
      ay = unit * (m[4] + ray.x * m[5]),
      az = unit * (m[8] + ray.x * m[9]);
    const bx = unit * (m[2] + ray.y * m[1]),
      by = unit * (m[6] + ray.y * m[5]),
      bz = unit * (m[10] + ray.y * m[9]);
    const h = m[13] - s.y - 0.89;
    const x0 = (width - 1) * 0.5 + unit * (m[12] - s.x + ray.x * h) + ax * p.x + ay * p.y + az * p.z;
    const y0 = (width - 1) * 0.5 + unit * (m[14] - s.z + ray.y * h) + bx * p.x + by * p.y + bz * p.z;
    const ux = sign * (ax * right.x + ay * right.y + az * right.z),
      uy = scale * (ax * up.x + ay * up.y + az * up.z),
      uz = ax * back.x + ay * back.y + az * back.z;
    const vx = sign * (bx * right.x + by * right.y + bz * right.z),
      vy = scale * (bx * up.x + by * up.y + bz * up.z),
      vz = bx * back.x + by * back.y + bz * back.z;
    const a = part.vertices;
    for (let i = 0, j = 0; i < part.count; i++, j += 10) {
      const y = a[j + 1], bend = flex && y > flex.pivot ? y - flex.pivot : 0;
      const x = bend ? a[j] + bend * flex.x : a[j],
        z = bend ? a[j+2] + bend * flex.z : a[j + 2];
      u[i] = x0 + ux * x + uy * y + uz * z;
      v[i] = y0 + vx * x + vy * y + vz * z;
    }
    this.fill(part.index, part.index.length);
  }
  fill(triangles, count) {
    if (this.api) {
      this.faces.set(count === triangles.length ? triangles : triangles.subarray(0, count));
      return this.api.shadowFaces(this.side, count);
    }
    const { u, v, side, pixels } = this;
    // Proyectar ambas caras. Descartar en seguida las que no contienen
    // ninguna fila de la máscara, frecuentes en costuras y hebillas.
    for (let i = 0; i < count; i += 3) {
      let a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2];
      const ya = Math.ceil(v[a]),
        yb = Math.ceil(v[b]),
        yc = Math.ceil(v[c]);
      const hi = Math.min(side, Math.max(ya, yb, yc));
      let y = Math.max(0, Math.min(ya, yb, yc));
      if (y >= hi) continue;
      if (v[a] > v[b]) [a, b] = [b, a];
      if (v[b] > v[c]) [b, c] = [c, b];
      if (v[a] > v[b]) [a, b] = [b, a];
      const slope = (u[c] - u[a]) / (v[c] - v[a]);
      for (let k = 0; k < 2; k++) {
        const l = k ? b : a,
          r = k ? c : b,
          stop = k ? hi : Math.min(hi, Math.ceil(v[b]));
        if (stop <= y) continue;
        const short = (u[r] - u[l]) / (v[r] - v[l]);
        for (; y < stop; y++) {
          const x = u[a] + (y - v[a]) * slope,
            z = u[l] + (y - v[l]) * short;
          const left = Math.max(0, Math.ceil(Math.min(x, z))),
            right = Math.min(side, Math.ceil(Math.max(x, z)));
          for (let j = y * side + left, end = y * side + right; j < end; j++) pixels[j] = 0xffffffff;
        }
      }
    }
  }
}

// Recogido, con la vara bajo la axila: por dentro del codo, pegada al costado y
// con la roseta detrás de la cadera. Se mide desde el tronco, en metros: a lo
// largo de la espalda, hacia el vientre y hacia fuera. `raise` es cuánto se abre
// el codo, en radianes. Entre la vara y la ropa quedan unos milímetros, buscados
// con todas las prendas: al cambiar un número, pasar `pruebas/gesto.mjs`.
const TUCK = { hand: [0.344, 0.263, 0.106], pole: [-1, -0.318, 0.242], raise: 0.98 },
  // Lo que se añade si el muslo sube hacia el pecho, al absorber una recepción,
  PINCH = { hand: [0.099, 0.008, 0.1], pole: [0, 0.14, -0.099], raise: 0.778 },
  // y si la rodilla asoma por fuera, al girar.
  POKE = { hand: [0.024, 0.165, 0.116], pole: [0, -0.001, 0.139], raise: 1.154 },
  // Entre la postura abierta y el recogido, los dos puntos de paso de una curva.
  // El codo se levanta por fuera mientras la vara entra por debajo.
  ENTRY = [
    { hand: [-0.093, 0.183, 0.059], pole: [0, -0.535, 0.197], raise: 1.871 },
    { hand: [-0.01, 0.25, -0.024], pole: [0, 0.112, 0.21], raise: 1.508 },
  ];

// Lleva la mano y la vara de la postura abierta al recogido y devuelve el codo.
function tuckArm({ root, shoulder, hand, hint, along, belly, outward, held, pole, knee, knock }) {
  const rise = knee.clone().sub(shoulder),
    beyond = outward.dot(rise);
  const pinch = smooth((0.283 - belly.dot(rise)) / 0.199) * smooth((beyond - 0.02) / 0.1);
  const poke = smooth((beyond - 0.119) / 0.168) * smooth((0.442 - belly.dot(rise)) / 0.267);
  const lay = (v, [a, b, c], k) =>
    v.addScaledVector(along, a * k).addScaledVector(belly, b * k).addScaledVector(outward, c * k);
  const grip = shoulder.clone(),
    under = vec(0, 0, 0);
  let raise = 0;
  for (const [shape, k] of [
    [TUCK, 1],
    [PINCH, pinch],
    [POKE, poke],
  ]) {
    lay(grip, shape.hand, k);
    lay(under, shape.pole, k);
    raise += shape.raise * k;
  }
  hand.lerp(grip, held);
  pole.lerp(under.setLength(1.24), held);
  ENTRY.forEach((shape, i) => {
    const k = 3 * held * (1 - held) * (i ? held : 1 - held);
    lay(hand, shape.hand, k);
    lay(pole, shape.pole, k);
    raise += shape.raise * k;
  });
  // Un palo lo empuja hacia atrás sin girarlo: la vara resbala sobre sí misma.
  hand.addScaledVector(pole, (0.07 * held * knock) / 1.24);
  hand.sub(root).clampLength(0, 0.596).add(root);
  pole.setLength(1.24);
  const up = lay(vec(0, 0, 0), [0, Math.cos(raise), Math.sin(raise)], 1);
  return joint(root, hand, hint.normalize().lerp(up, held), 0.306, 0.3);
}

// En recogido los brazos van bajo la barbilla y se salen de la vista. Los ojos
// ven otra pareja, con los puños juntos delante y las varas por los lados. La
// vara se abre mientras entra y así rodea el antebrazo sin dar un latigazo.
function sightArm({ root, shoulder, hand, hint, shaft, wrist, along, belly, outward, held, round, plant }) {
  const fist = shoulder
    .clone()
    .addScaledVector(along, 0.43)
    .addScaledVector(belly, 0.04)
    .addScaledVector(outward, 0.134);
  // Primero cae el codo y luego entra la mano.
  const wide = outward.dot(hand) - outward.dot(fist);
  const palm = hand
    .clone()
    .lerp(fist, held)
    .addScaledVector(outward, wide * (held - smooth((held - 0.2) / 0.8)))
    .sub(root)
    .clampLength(0, 0.596)
    .add(root);
  const low = vec(0, -1, 0).addScaledVector(outward, 0.25);
  const elbow = joint(root, palm, hint.clone().lerp(low, smooth(held / 0.5)), 0.306, 0.3);
  const pole = shaft
    .clone()
    .lerp(along.clone().multiplyScalar(-1.14).addScaledVector(belly, 0.18).addScaledVector(outward, 0.4), held)
    .addScaledVector(outward, 1.2 * round * (1 + 0.5 * plant))
    .addScaledVector(belly, -0.8 * round)
    .setLength(1.24);
  plantPole(elbow, palm, pole, -0.006, wrist, outward).sub(palm);
  skirtLimb(palm, pole, elbow, root, outward, 0.115);
  return [elbow, palm, pole.setLength(1.24).add(palm)];
}

export class Athlete extends Batch {
  enableMaterials() {
    if (this.appearance) return;
    this.appearance = new Float32Array(this.data.length);
    const stream = (this.appearanceStream = dynamic(new InterleavedBuffer(this.appearance, 7)));
    this.geo.setAttribute('finish', new InterleavedBufferAttribute(stream, 4, 0));
    this.geo.setAttribute('seam', new InterleavedBufferAttribute(stream, 3, 4));
  }
  constructor(ghost = false, detail = false, studio = false, capacity = 16384) {
    // Uint16 comparte las piezas rígidas en ambas cámaras. El rasterizador
    // de terreno WebAssembly conserva sus búferes originales de 16k.
    super(ghost ? 15400 : detail ? studio ? 156000 : 64000 : capacity, ghost);
    this.outfit = new Equipment(!ghost && detail, studio);
    this.eye = vec(0, 0.2, 1);
    this.joints = Array.from({ length: 17 }, () => vec());
    this.inverse = new Matrix4();
    this.feet = [null,null];
    this.tails = [vec(), vec()];
    this.tips = [vec(), vec()];
  }
  equip(choice, display = null) {
    this.outfit.equip(choice, display);
    this.filter = this.outfit.filter;
  }
  // En la ruta de CPU la misma proyección sirve para las fotos de cerca.
  photoShadow(s) {
    const mask = (this.mask ??= new Silhouette(undefined, new Float32Array(2*this.data.length/7)));
    mask.begin(s, this.lighting, true);
    mask.project(this);
    return mask;
  }
  boots(s, pitch, roll, fullBody, cam, lag = [0, 0]) {
    const a = s.skiAngle + (s.airTurn || 0),
      sin = Math.sin(a),
      cos = Math.cos(a);
    const inFlight = s.airborne,
      fresh = landing(s);
    const tangent = Math.sin(pitch),
      sideRise = Math.cos(pitch) * Math.sin(roll);
    const ny = Math.cos(pitch) * Math.cos(roll);
    this.inverse.copy(this.transform).invert();
    this.localViewer = cam ? cam.position.clone().applyMatrix4(this.inverse) : null;
    if (this.localViewer)
      this.eye
        .copy(this.localViewer)
        .add(vec(0, -1, 0))
        .normalize();
    else this.eye.set(0, 0.27, 0.963);
    for (const i of [-1, 1]) {
      const k = i === -1 ? 3 : 10;
      const contact = inFlight ? null : i === -1 ? s.left : s.right;
      const angle = a - i * s.wedge;
      const edge = skiEdge(s, i) + lag[i < 0 ? 0 : 1];
      const foot = footing(s, i, sin, cos);
      let rise = 0,
        bow = 0,
        turn = 0;
      if (contact) {
        const x = contact.x,
          z = contact.z;
        // Ajustar la suela a los triángulos visibles. La diferencia respecto
        // a la cota interpolada de la física suele ser de milímetros.
        const y = s.snow.height(x, z);
        const expected = tangent * Math.cos(angle) + sideRise * Math.sin(angle);
        const slope = (contact.rise - expected) * ny;
        bow = clamp((contact.bump * ny) / 0.533, -0.018, FLEX);
        rise = clamp(slope, -0.105, 0.105);
        // La tabla cede unos 6° sobre la fijación. Lo que pase de ahí, al
        // entrar deprisa en un cambio de rasante, lo gira también la bota.
        turn = Math.atan(slope - rise);
        if (fresh) {
          const free = this.settle(s, foot, angle, ny, boardFor(this, i, fullBody));
          foot.y += free.lift;
          foot.lerp(vec(x, y + 0.008, z).applyMatrix4(this.inverse), 1 - fresh);
          bow = mix(bow, free.bow, fresh);
          const lifted = clamp(free.rise, -0.105, 0.105);
          rise = mix(rise, lifted, fresh);
          turn = mix(turn, Math.atan(free.rise - lifted), fresh);
        } else foot.set(x, y + 0.008, z).applyMatrix4(this.inverse);
      } else if (inFlight && s.left) {
        // El cuerpo sigue a la nieve con retraso y la suela cubre la
        // diferencia. Al despegar, las tablas conservan la inclinación de la
        // última huella y la sueltan en el tiempo en que el cuerpo se libera.
        // Soltarla de golpe clavaba las espátulas al salir de una compresión.
        const last = i === -1 ? s.left : s.right;
        const expected = tangent * Math.cos(angle) + sideRise * Math.sin(angle);
        rise = clamp((last.rise - expected) * ny, -0.105, 0.105) * (1 - smooth(s.airTime / 0.16));
        // A punto de tocar, la espátula o la cola ya rozan y la nieve las empuja.
        if (s.height < 0.3) {
          const free = this.settle(s, foot, angle, ny, boardFor(this, i, fullBody), rise);
          foot.y += free.lift;
          rise += free.rise;
          bow = free.bow;
        }
      }
      foot.y += 0.052 * Math.abs(Math.sin(edge));
      const arc = inFlight ? 0 : Math.sin(edge) * 0.03 * (contact?.bend ?? 1);
      const { ankle, tail, nose, transform } = ski(this, foot, -edge, angle, rise, bow, arc, i, fullBody, false, turn);
      this.feet[i < 0 ? 0 : 1] = transform;
      this.joints[k].copy(ankle);
      this.joints[k + 5].copy(tail);
      this.joints[k + 6].copy(nose);
      this.tails[i === -1 ? 0 : 1].copy(tail).applyMatrix4(this.transform);
      this.tips[i === -1 ? 0 : 1].copy(nose).applyMatrix4(this.transform);
    }
  }
  // Recién caída, la tabla baja con la bota en el plano del cuerpo. Si la nieve
  // sube delante o detrás, la empuja: gira sobre la fijación y, en un cuenco
  // donde no cabe recta, se apoya en la espátula y en la cola y se dobla. Lo
  // que la flexión no alcanza levanta la bota.
  settle(s, foot, angle, ny, board, rise = 0) {
    const sin = Math.sin(angle),
      cos = Math.cos(angle),
      back = -(board.tail ?? -0.8),
      nose = board.nose ?? 1.04;
    // Cuánto habría que subir ese punto de la suela para que no se hunda.
    const under = (d) => {
      const p = SOLE_POINT.set(foot.x + d * sin, foot.y, foot.z - d * cos).applyMatrix4(this.transform);
      return (s.snow.height(p.x, p.z) - p.y) / ny - d * rise;
    };
    const tail = under(-back);
    // La espátula se curva hacia arriba: su punta aún tiene 3 cm de margen.
    const ends = [
      [0.75 * nose, under(0.75 * nose)],
      [nose, under(nose) - 0.03],
    ];
    const least = Math.max(...ends.map(([d, h]) => h / d)),
      most = -tail / back;
    if (least <= most) return { rise: clamp(0, least, most), bow: 0, lift: 0 };
    let bow = 0,
      lift = 0;
    for (const [d, h] of ends) {
      const needed = (h / d - most) / (d + back);
      bow = Math.max(bow, needed);
      lift = Math.max(lift, (needed - FLEX) * d * back);
    }
    bow = Math.min(bow, FLEX);
    return { rise: (lift - tail) / back + bow * back, bow, lift };
  }
  // La cámara permite ver las espátulas y estabiliza el horizonte. Resolver
  // los antebrazos desde esa mirada virtual evita que la vista quede detrás
  // del codo al agacharse. Se conserva el gesto respecto a la cabeza y la
  // longitud del antebrazo y del bastón. La sombra usa la postura completa.
  nearArm(s, cam, elbow, hand, tip, side) {
    const h = hand.clone().sub(this.joints[2]);
    const bend = elbow.clone().sub(hand);
    // Recoger los guantes al ir en posición baja libera los extremos
    // del campo de visión. Al abrir el giro las manos vuelven a separarse.
    const tucked = smooth((s.speed - 6) / 14) * s.tuck * (1 - smooth(Math.abs(s.bank) / 0.66));
    // Por fuera las manos van a la cintura y en recogido, bajo la barbilla. Los
    // ojos las siguen viendo donde siempre: `carry` y `held` lo compensan, y
    // `fan` quita a la vara lo que se abre para rodear un brazo que no se ve.
    const { carry, held, fan } = this.guard;
    const anchor = vec(
      side * (0.16 + 0.031 * carry - 0.003 * held - 0.052 * tucked) + h.x * 0.85 - 0.046 * s.bank,
      -0.402 + 0.065 * carry - 0.037 * held + 0.36 * (h.y + 0.49) - 0.048 * side * s.bank - 0.039 * tucked,
      -0.544 - 0.022 * held + 0.52 * (h.z + 0.14)
    );
    const upper = anchor
      .clone()
      .add(vec((0.089 + 0.05 * carry + 0.06 * held) * side + 0.39 * bend.x, -0.14 + 0.015 * carry + 0.05 * held + 0.38 * bend.y, 0.145 + 0.36 * bend.z).setLength(0.3));
    const local = (p) => p.applyMatrix4(cam.matrixWorld).applyMatrix4(this.inverse);
    const palm = local(anchor);
    const joint = local(upper);
    const shaft = tip.clone().sub(hand);
    shaft.x -= side * fan[side];
    const pole = plantPole(joint, palm, shaft.setLength(1.24), -Infinity, 0.55, vec(-side, 0, 0));
    this.outfit.hand(this, side, joint, palm, pole);
  }
  pose(s, external, cam) {
    this.reset();
    const view = !external && this.castShadow;
    const fullBody = external || view;
    const mask = view && this.mask;
    if (mask) {
      mask.begin(s, this.lighting);
      this.rigging = mask;
    }
    const bank = s.bank,
      pressure = s.pressure - 0.5;
    // El sistema de referencia sigue a la trayectoria. El giro en el aire
    // pertenece a los pies, igual que el ángulo de deriva al tocar la nieve.
    const pitch = s.pitch ?? s.slope;
    const sideways = s.roll ?? Math.atan(s.cross * Math.cos(pitch));
    this.frame(s.x, s.y + 0.017 + bootLift(s), s.z, s.yaw, pitch, sideways);
    // La cadera se resuelve antes que las suelas. La pierna exterior se
    // alarga, la interior se recoge, el tronco mira hacia la salida.
    const key = this.joints,
      angle = s.skiAngle + (s.airTurn || 0),
      turn = s.edge;
    // Los visitantes y las marcas antiguas solo traen una pose, sin la
    // historia de las articulaciones que se integra en un descenso nuevo.
    const phase = 1 - s.pole;
    // Sólo los visitantes añaden gestos a la pose. El jugador y su
    // fantasma conservan el encuadre y los apoyos del descenso grabado.
    const gesture = this.gesture;
    const swing = s.swing ?? smooth(phase / 0.105) * (1 - smooth((phase - 0.65) / 0.35));
    const push = s.sweep ?? smooth((phase - 0.04) / 0.5);
    // Con las piernas recogidas en el aire las manos suben. Junto a la nieve la
    // bota también se levanta, pero porque la cola toca antes: ahí no cuenta.
    const flight = s.airborne ? smooth((s.bootRise ?? 0) / 0.12) * smooth(s.height / 0.4) : 0,
      spread = Math.min(1, s.spread ?? 0),
      flail = Math.max(0, (s.spread ?? 0) - 1);
    // Parado del todo tras la frenada, el cuerpo se asienta (Arrival.pose).
    const { rise = 0, arms = 0, sink = 0 } = s.rest ?? {};
    const seat = (s.seat ?? clamp(0.13 + s.crouch + 2.55 * s.flex + 0.17 * swing, 0, 1.18)) * (1 - 0.7 * rise);
    // Lo que se ve es más bajo que lo que se simula. En cuanto los esquís
    // corren, la cadera baja y se queda detrás de los pies. Hacerlo al
    // dibujar deja intactas la física, las marcas y las repeticiones viejas.
    // Un salto en parado sube y baja sin avanzar: no cuenta como marcha.
    const pace = (s.airborne ? s.forward : undefined) ?? s.speed ?? 0;
    const ride = smooth((pace - 0.5) / 4.2) * (1 - 0.55 * swing);
    const flex = seat + ride * (0.33 - 0.09 * seat);
    const fold = (s.fold ?? 0.33 + 0.53 * seat + 0.24 * swing * push) * (1 - 0.68 * rise);
    // Las marcas guardadas no apuntan el recogido. Se reconoce por el tronco.
    const glide = smooth((pace - 1.5) / 7) * (1 - swing);
    const tucked = (s.tuck ?? smooth((fold - 0.88) / 0.15)) * glide * (1 - 0.55 * smooth(Math.abs(bank) / 0.85));
    // Ni en línea recta se va quieto: el peso pasa de un pie a otro y las
    // rodillas ceden, un par de centímetros. El reloj de la bajada repite el
    // mismo gesto en pausa y en la repetición.
    const clock = s.clock ?? 0,
      alive = glide * (1 - 0.45 * tucked) * (1 - smooth(Math.abs(bank) / 0.5));
    const sway = alive * (0.015 * Math.sin(1.7 * clock) + 0.008 * Math.sin(2.9 * clock + 1)),
      give = alive * (0.009 * Math.sin(2.3 * clock + 0.6) + 0.005 * Math.sin(4.7 * clock));
    const lean = s.balance ?? clamp(0.593 * Math.sin(bank) + 0.21 * pressure + (gesture?.shift ?? 0), -0.54, 0.54);
    const hip = vec(
      lean + sway,
      1.019 - give - 0.262 * flex - 0.037 * tucked - 0.118 * Math.abs(lean) + (gesture?.rise ?? 0),
      0.04 + 0.215 * flex + 0.03 * tucked + 0.034 * s.brake - 0.215 * (s.fore - 0.5)
    );
    // Al frenar, las tablas se cruzan bajo un cuerpo que sigue bajando. La
    // inclinación, medida sobre la trayectoria, pasaba a lo largo del esquí:
    // la cadera quedaba medio metro por delante de las botas y las rodillas,
    // en la nieve. Se quita sólo lo que sobra hacia las espátulas. El resto ya
    // cae ladera arriba, que es donde apoya una frenada. En vuelo y al recibir
    // con los esquís girados no hay frenada: manda la postura del salto.
    const grounded = 1 - smooth(spread / 0.4);
    const crossed = smooth((Math.abs(angle) - 0.4) / 0.75) * grounded,
      across = angle * crossed;
    const toTips = hip.x * Math.sin(angle) - hip.z * Math.cos(angle);
    const excess = beyond(toTips, mix(-0.1, -0.17, crossed), 0.12) * smooth(Math.abs(angle) / 0.45) * grounded;
    hip.x += 0.034 * sink * Math.sign(angle) - excess * Math.sin(angle);
    hip.z += excess * Math.cos(angle);
    // Un giro largo no se aguanta quieto. La cadera baja hasta que las tablas
    // miran al valle, donde más cargan, y sube al volver a cruzar la ladera: la
    // pierna interior se pliega y se abre. El pecho apenas lo acusa. Sale de la
    // postura y de la ladera, así que el fantasma hace el mismo gesto.
    const beside = Math.tan(sideways) / Math.cos(pitch),
      ahead = Math.tan(pitch);
    const apex = 1 - smooth(Math.abs(Math.atan2(-beside, -ahead)) / 0.9);
    const working = glide * (1 - crossed) * grounded;
    const carve = working * smooth((Math.abs(bank) - 0.25) / 0.45) * smooth(Math.hypot(beside, ahead) / 0.16);
    const deep = carve * (apex - 0.4);
    // Y las rodillas acusan la nieve que pisan: milímetros, según dónde está.
    const rough = working * smooth((pace - 5) / 11) * (0.45 + 0.55 * smooth(Math.abs(bank) / 0.7));
    const grain = (k) => 0.6 * Math.sin(2.3 * s.x + 1.7 * s.z + 2.1 * k) + 0.4 * Math.sin(3.1 * s.z - 1.9 * s.x + 4.7 * k);
    hip.y -= 0.058 * deep + 0.004 * rough * grain(0);
    // El tronco conserva el sentido en el que se bajaba (facing) mientras las
    // vértebras y la cadera den de sí, cerca de un radián.
    const facing = s.facing == null ? null : clamp(wrap(s.facing - s.yaw), angle - 1.02, angle + 1.02);
    const free = s.counter ?? 0.3 * angle - 0.285 * turn - 0.09 * bank;
    const counter = facing === null ? free : mix(free, facing, crossed);
    const swivel = counter - free;
    const lowerTwist = mix(angle, counter, 0.54);
    const twist = counter + (gesture?.twist ?? 0);
    const pelvis = vec(
      Math.cos(lowerTwist),
      -(0.21 + 0.25 * deep) * bank - 0.07 * sink * Math.sign(angle),
      Math.sin(lowerTwist)
    ).normalize();
    const incline = Math.min(fold + ride * (0.17 - 0.12 * smooth(Math.abs(bank) / 0.7) - 0.024 * tucked) - 0.11 * deep, 1.3);
    // El tronco acompaña un tercio de la inclinación de las piernas. El resto
    // se reparte en la cadera, que es lo que mantiene el canto cargado.
    const along = vec(
      0.25 * bank * (1 - crossed) - 1.4 * sway + Math.sin(twist) * Math.sin(incline),
      Math.cos(incline),
      0.25 * Math.abs(bank) * crossed - Math.cos(twist) * Math.sin(incline)
    ).normalize();
    const cross = vec(Math.cos(twist), -0.17 * bank, Math.sin(twist));
    cross.addScaledVector(along, -cross.dot(along)).normalize();
    // Rodillas sobre las puntas y separadas, cada una siguiendo su esquí.
    // En cuña se cierran y en el giro van las dos hacia dentro de la curva.
    const open = ride * (0.19 - 0.07 * smooth(Math.abs(bank) / 0.7)) * (1 - smooth(s.wedge / 0.12)) * (1 - 0.5 * tucked);
    const inward = (0.2 + 0.18 * ride) * turn;
    const thigh = (i) => hip.clone().addScaledVector(pelvis, i * 0.098);
    const bend = (i) => {
      const yaw = angle - i * s.wedge + 0.33 * turn,
        inner = inward + i * open;
      return vec(Math.sin(yaw) + inner * Math.cos(across), 0, -Math.cos(yaw) + inner * Math.sin(across));
    };
    // En el cambio de canto las tablas pasan por planas cuando el cuerpo aún cae
    // al giro anterior, y una bota no cede de lado lo que eso pide. Se reparte:
    // la rodilla entra hacia el giro nuevo y el canto dibujado espera unos
    // grados. Al pulsar no hay diferencia, así que la respuesta no se retrasa.
    const share = 1 - crossed;
    // Junto a la nieve se consiente algo más: al tocar entra el canto de golpe.
    const slack = 0.12 + 0.03 * (s.airborne ? 1 - smooth(s.height / 0.4) : landing(s));
    const lag = [-1, 1].map((i) => {
      const yaw = angle - i * s.wedge,
        edge = skiEdge(s, i),
        beside = vec(Math.cos(yaw), 0, Math.sin(yaw));
      const ankle = footing(s, i, Math.sin(angle), Math.cos(angle)).addScaledVector(beside, 0.161 * Math.sin(edge));
      ankle.y = 0.161 * Math.cos(edge);
      const shin = joint(ankle, thigh(i), bend(i), 0.447, 0.461).sub(ankle);
      const gap = Math.atan2(shin.dot(beside), shin.y) - edge;
      return share * Math.sign(gap) * beyond(Math.abs(gap), slack, 0.08);
    });
    // En el aire nada sujeta la tabla: la lleva la bota, y cuanto más alta, más.
    const toBoard = 0.45 + 0.45 * (s.airborne ? smooth(s.height / 0.4) : 0);
    const tilts = lag.map((x) => toBoard * x);
    this.boots(s, pitch, sideways, fullBody, this.appearance ? null : cam, tilts);
    this.skiFaces = this.j;
    const skiVertices = this.n;
    for (const i of [-1, 1]) {
      const ankle = key[i === -1 ? 3 : 10];
      const dx = hip.x + i * 0.098 * pelvis.x - ankle.x;
      const dz = hip.z + i * 0.098 * pelvis.z - ankle.z;
      const yMax =
        ankle.y + Math.sqrt(Math.max(0.1, 0.892 ** 2 - dx * dx - dz * dz)) - i * 0.098 * pelvis.y;
      hip.y = Math.min(hip.y, yMax);
    }
    const shoulder = hip.clone().addScaledVector(along, 0.505);
    key[0].copy(hip);
    key[1].copy(shoulder);
    const headTurn = mix(s.gaze ?? twist, twist, facing === null ? 0 : 0.7);
    const settle = 0.011 * glide * (1 - 0.7 * tucked);
    const neck = 0.112 + 0.045 * flex + 0.045 * tucked;
    key[2]
      .copy(shoulder)
      .add(vec(0.014 * bank + neck * Math.sin(headTurn), 0.215 - 0.05 * tucked, -neck * Math.cos(headTurn)));
    const knees = [-1, 1].map((side) => {
      const ankle = key[side < 0 ? 3 : 10],
        upper = thigh(side),
        knee = joint(ankle, upper, bend(side), 0.447, 0.461);
      swivelKnee(knee, ankle, upper, (toBoard - 1) * lag[side < 0 ? 0 : 1] + 0.028 * rough * grain(side));
      return knee;
    });
    // En el giro el tronco se levanta un poco, pero las manos siguen juntas.
    // Mientras aún se rema las manos esperan abajo.
    const held = smooth((s.tuck ?? tucked) ** 1.35 * smooth((pace - 4.8) / 3.4) * (1 - swing));
    // `round`, lo que se abre la vara ante los ojos al entrar y al salir.
    const round = held ** 0.6 * (1 - held);
    this.guard = { carry: ride * (1 - held), held, fan: {}, sight: {} };
    // Al despegar y al caer el rumbo gira de golpe, y con él los ejes del
    // cuerpo. Los brazos no: siguen donde estaban y lo recuperan enseguida.
    const veer = s.veer ?? 0,
      cosVeer = Math.cos(veer),
      sinVeer = Math.sin(veer);
    const stay = (v) => v.set(v.x * cosVeer + v.z * sinVeer, v.y, v.z * cosVeer - v.x * sinVeer);
    const belly = along.clone().cross(cross);
    // A partir de unos 50 km/h el toque se queda en un roce, y a 80 en un gesto.
    const firm = 1 - smooth((s.speed - 14) / 7);
    for (const side of [-1, 1]) {
      const k = side < 0 ? 3 : 10,
        inside = clamp(0.5 + 1.6 * side * pressure, 0, 1);
      const ankle = key[k];
      const upper = thigh(side);
      const knee = knees[side < 0 ? 0 : 1];
      key[k + 1].copy(knee);
      if (fullBody) {
        const hem = this.outfit.boot(this, side, this.feet[side < 0 ? 0 : 1], ankle, knee);
        this.outfit.trousers(this, side, hem, knee, upper, pelvis);
      }
      const root = shoulder.clone().addScaledVector(cross, side * 0.185);
      // Preparar el brazo interior durante el cambio de apoyo. Ambos gestos
      // se desvanecen al cruzar el centro, sin intercambiar las manos de golpe.
      const reachAhead = this.anticipate ? smooth((side * (s.reach ?? 0) - 0.03) / 0.55) : 0;
      // La clavada marca el cambio de canto. El brazo del giro que empieza sube
      // y adelanta la punta, que toca junto a la puntera cuando las tablas pasan
      // por planas y se va quedando atrás. Sale del canto y del brazo que se
      // prepara, así que la repetición y el fantasma dibujan la misma.
      const poke = this.anticipate
        ? smooth((side * (s.reach ?? 0)) / 0.85) * smooth((side * turn + 0.85) / 1.2) * (1 - smooth((side * turn - 0.24) / 0.72))
        : 0;
      const plant = poke * mix(0.35, 1, firm);
      // La vara se abre al pasar junto a la bota.
      const aside = 0.36 * plant * (2 - plant);
      this.guard.fan[side] = 0.3 * held + 1.2 * round + 1.5 * aside;
      const reachForward = side * (0.124 * turn + 0.078 * pressure);
      // Equilibrio fino. Cada mano corrige por su cuenta y con otro compás.
      const drift = settle * Math.sin(3.1 * clock + 2.3 * side) + 0.6 * settle * Math.sin(5.3 * clock - side);
      const hand = vec(
        root.x +
          side *
            (mix(0.272, 0.235, ride) +
              mix(0.11 + 0.05 * ride, 0.02, inside) * Math.abs(bank) -
              0.07 * seat -
              0.16 * swing +
              0.07 * flight +
              0.17 * spread) -
          0.05 * turn +
          0.6 * drift,
        // Las piernas absorben el terreno y las manos se quedan a su altura,
        // por debajo del hombro. En recogido suben hasta la barbilla.
        mix(0.585 + 0.55 * hip.y, 0.25 * hip.y + 0.55 * shoulder.y - 0.01, ride) +
          0.03 * seat -
          0.05 * ride * smooth((seat - 0.4) / 0.8) +
          mix(0.06, -0.05, inside) * Math.abs(bank) -
          0.045 * reachAhead +
          0.06 * flight -
          0.03 * spread +
          drift,
        shoulder.z -
          0.318 -
          0.045 * ride -
          reachForward -
          0.1 * reachAhead +
          0.06 * flight +
          0.05 * spread
      );
      hand.lerp(vec(root.x + 0.17 * side, Math.min(root.y - 0.07, 1.07), root.z - 0.54), plant);
      // La palada nace delante del pecho, baja junto a la cadera y acaba detrás
      // con el brazo casi estirado. La vuelta pasa por el mismo sitio, baja.
      hand.y = mix(hand.y, shoulder.y - 0.33 - 0.15 * Math.sin((push * Math.PI) / 2), swing);
      hand.z = mix(hand.z, hip.z - 0.54 + 0.63 * push, swing);
      if (gesture) {
        hand.x += side * (0.035 * gesture.plant - 0.04 * gesture.twist);
        hand.y += side * 0.45 * gesture.reach;
        hand.z += side * gesture.reach + 0.11 * gesture.plant;
      }
      // El brazo que da contra un palo sale hacia atrás y hacia fuera.
      const knock = armKnock(s, side);
      if (knock) {
        hand.x += side * 0.06 * knock;
        hand.y += 0.08 * knock;
        hand.z += 0.22 * knock;
      }
      // Desequilibrado, los brazos suben y bracean cada uno por su lado.
      if (flail) {
        hand.x += side * 0.17 * flail;
        hand.y += flail * (0.3 + 0.13 * side * Math.sin(7.5 * clock));
        hand.z += flail * (0.09 * side * Math.cos(7.5 * clock) - 0.03);
      }
      if (veer) stay(hand.sub(shoulder)).add(shoulder);
      const reach = hand.clone().sub(root);
      if (swivel) reach.applyAxisAngle(UP, -swivel);
      if (arms) {
        // Los brazos cuelgan y las puntas descansan en la nieve. Uno cae
        // antes y más que el otro: a la vez parecían los de un muñeco.
        const loose = smooth(arms * 1.35 - (side > 0 ? 0 : 0.35));
        const hang = vec(side * 0.1, -0.4 - 0.03 * side, -0.2 - 0.04 * side).applyAxisAngle(UP, -twist);
        reach.lerp(hang, loose);
      }
      reach.clampLength(0, 0.596);
      hand.copy(root).add(reach);
      // Asociar la apertura de los codos al tronco, que sigue con cierto
      // retraso a las piernas al despegar y amortiguar la recepción.
      // Con el pecho a la altura de las manos los codos salen hacia fuera.
      // Si bajan, el antebrazo se alinea con el bastón y la muñeca no gira tanto.
      const drop = smooth((root.y - hand.y) / 0.24);
      const low = ride * drop;
      const hint = vec(
        side * mix(1, 0.22, low),
        mix(mix(0.7, -0.62, drop) + 0.2 * spread, -0.75, low),
        mix(0.42, 0.6, low)
      ).lerp(vec(0.3 * side, -0.2, 1), swing);
      hint.lerp(vec(0.35 * side, -1, 0.3), plant);
      hint.lerp(vec(0.45 * side, -1, 0.5), arms).applyAxisAngle(UP, -swivel);
      if (veer) stay(hint);
      let elbow = joint(root, hand, hint, 0.306, 0.3);
      // En marcha las puntas quedan atrás, abiertas y lejos de la nieve.
      const width =
        side *
        (mix(0.19, 0.08, ride) + 0.04 * Math.abs(bank) + aside + 0.064 * spread);
      let clearance = s.planted ? 0 : mix(
        0.15 + 0.03 * glide + 0.07 * Math.abs(bank) + 0.092 * flight - 1.4 * drift,
        0.1 * (1 - firm) - 0.006 + 0.06 * poke * (1 - smooth((side * turn + 0.12) / 0.36)),
        Math.max(poke * (2 - poke), swing * (1 - smooth((push - 0.71) / 0.29)))
      );
      if (gesture) clearance = mix(clearance, 0.008, gesture.plant);
      clearance *= 1 - arms;
      const vertical = clamp(hand.y - clearance, 0.1, 1.2);
      const shaft = vec(width, -vertical, Math.sqrt(Math.max(0.01, 1.24 ** 2 - width ** 2 - vertical ** 2)));
      shaft.applyAxisAngle(UP, -swivel);
      if (veer) stay(shaft);
      const outward = cross.clone().multiplyScalar(side);
      // Nada se atraviesa. Entre el antebrazo y la vara quedan 45°, que es
      // cuando sale del guante sin tocar la manga. Después rodea por fuera el
      // brazo, el muslo y la caña de su lado: en el giro la pierna exterior se
      // estira justo por donde cuelga. Al rematar la remada la mano se abre.
      // En recogido pasa bajo el brazo, con sus propias medidas.
      const wrist = mix(mix(0.55, 0.7, ride), 0.94, swing);
      const pole = plantPole(elbow, hand, shaft, -0.006, wrist, outward).sub(hand);
      skirtLimb(hand, pole, elbow, root, outward, 0.115);
      const arm = { root, shoulder, hand, hint, along, belly, outward, held };
      const near = !external && cam && sightArm({ ...arm, shaft, wrist, round, plant });
      if (held) elbow = tuckArm({ ...arm, pole, knee, knock });
      skirtLimb(hand, pole, knee, upper, outward, 0.13);
      skirtLimb(hand, pole, ankle, knee, outward, 0.16 * (1 - held));
      const tip = pole.setLength(1.24).add(hand);
      // La vara pasa rozando la manga: la tela y el puño se recogen un quinto.
      const slim = 1 - 0.2 * smooth(held / 0.25);
      if (fullBody) this.outfit.sleeve(this, side, root, elbow, slim);
      key[k + 2].copy(elbow);
      key[k + 3].copy(hand);
      key[k + 4].copy(tip);
      if (view && !mask) {
        this.rigging.beginHand();
        this.nearArm(s, cam, ...near, side);
        this.rigging.endHand();
      }
      if (fullBody) this.outfit.hand(this, side, elbow, hand, tip, 0, slim);
      else if (near) this.nearArm(s, cam, ...near, side);
      if (mask) this.guard.sight[side] = near;
    }
    if (fullBody) {
      this.outfit.jacket(this, hip, along, cross, clamp(0.06 + 0.36 * incline, 0.08, 0.4));
      const head = key[2],
        chin = head.clone().add(vec(0, -0.076, -0.023));
      this.loft(
        shoulder,
        chin,
        [
          [-0.11, 0.141, 0.135, this.outfit.style?.coat ?? red],
          [0.25, 0.134, 0.139, this.outfit.style?.shoulder ?? orange],
          [0.38, 0.128, 0.123, night],
          [0.543, 0.115, 0.11, navy],
          [0.622, 0.114, 0.11, ink],
          [1.23, 0.089, 0.092, night],
        ],
        14
      );
      if (mask) this.localViewer = null;
      this.outfit.head(this, head, s, flex);
    }
    if (mask) {
      // El rasterizador ya tiene la figura entera. Conservar las tablas,
      // sustituir el cuello por los antebrazos y sombrear sólo lo visible.
      mask.project(this);
      this.rigging = null;
      this.n = skiVertices;
      this.j = this.skiFaces;
      for (const side of [-1, 1]) this.nearArm(s, cam, ...this.guard.sight[side], side);
    }
    this.done();
    if (this.rigging?.viewJoints) {
      const rig = this.rigging;
      this.mesh.material.uniforms.joints = view ? rig.viewJoints : rig.uniforms.joints;
      if (view) this.geo.setDrawRange(this.j, rig.viewFaces);
    }
  }
}

// Los granos usan los vértices pares del mismo anillo que las nubes.
const powderRing = Array.from({ length: 10 }, (_, i) => {
  const angle = (2 * Math.PI * i) / 10;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

// La nieve pulverizada se dibuja en el mismo espacio que el piloto. Una
// partícula tras las piernas queda oculta también al rodearlo en modo foto.
export class Powder extends Batch {
  constructor() {
    super(2600);
    this.effect = 1;
    this.mesh.material.transparent = true;
    this.mesh.material.depthWrite = false;
    this.mesh.renderOrder = 3;
    this.blend = true;
  }
  update(flakes, camera, tipsOnly = false) {
    if (!flakes.length) {
      this.mesh.visible = false;
      return;
    }
    this.reset();
    const m = camera.matrixWorld.elements,
      eye = camera.position;
    for (const a of flakes) {
      if (tipsOnly && !a.tip) continue;
      const depth = -((a.x - eye.x) * m[8] + (a.y - eye.y) * m[9] + (a.z - eye.z) * m[10]);
      if (depth < 0.42 || depth > 32) continue;
      const t = a.age / a.duration;
      const alpha = clamp((depth - 0.42) * 2, 0, 1) * (1 - t) * (a.cloud ? 0.46 : 0.88);
      if (alpha < 0.016) continue;
      const radius = a.radius * (a.cloud ? 1.13 + 1.62 * t : 1.04);
      // Los cristales se alargan en la dirección del movimiento proyectado.
      const u = a.vx * m[0] + a.vy * m[1] + a.vz * m[2];
      const v = a.vx * m[4] + a.vy * m[5] + a.vz * m[6];
      const speed = Math.hypot(u, v);
      const cs = speed > 0.001 ? u / speed : 1,
        sn = speed > 0.001 ? v / speed : 0;
      const stretch = a.cloud ? 1.16 : 1 + Math.min(0.94, 0.113 * speed);
      const count = a.cloud ? 10 : 5;
      const center = this.pt(a.x, a.y, a.z, 0xffffff, 1, alpha);
      for (let j = 0; j < count; j++) {
        const ring = powderRing[a.cloud ? j : 2 * j];
        const x = radius * ring.x * stretch,
          y = radius * ring.y;
        const du = cs * x - sn * y,
          dv = sn * x + cs * y;
        const p = this.pt(
          a.x + du * m[0] + dv * m[4],
          a.y + du * m[1] + dv * m[5],
          a.z + du * m[2] + dv * m[6],
          a.cloud ? 0xdeebff : 0xf5faff,
          1,
          a.cloud ? 0 : 0.32 * alpha
        );
        this.tri(center, p, j === count - 1 ? center + 1 : p + 1);
      }
    }
    this.done();
    this.mesh.visible = this.n > 0;
  }
}

// Se guarda la huella de cada cola también cuando se esquía en primera
// persona. La cámara de foto puede dar la vuelta sin un salto en los surcos.
// Perfil transversal: nieve apartada, cara en sombra, fondo y cara al sol.
const furrow = [
  [-1.52, 0xffffff, 0],
  [-1.09, 0xffffff, 1.14],
  [-0.91, 0x829bb6, 0.21],
  [-0.76, 0x3e5b7f, 0.99],
  [-0.28, 0x6683a3, 0.57],
  [0.36, 0x6a87a8, 0.49],
  [0.71, 0x89a4c4, 0.28],
  [0.98, 0xffffff, 1.46],
  [1.5, 0xffffff, 0],
];
const historySize = 182;
const stripLength = furrow.length,
  link = (stripLength - 1) * 6;
// Las diagonales del surco dependen sólo del número de muestras. Conservar
// un índice continuo y copiar los tramos entre dos despegues evita reconstruir
// miles de triángulos por imagen. El primer tramo de cada esquí queda abierto.
const strips = new Uint16Array(2 * historySize * link);
for (let row = 1; row < 2 * historySize; row++) {
  for (let i = 1, j = row * link; i < stripLength; i++) {
    const n = row * stripLength + i;
    strips[j++] = n - stripLength - 1;
    strips[j++] = n - 1;
    strips[j++] = n;
    strips[j++] = n - stripLength - 1;
    strips[j++] = n;
    strips[j++] = n - stripLength;
  }
}
export class Tracks extends Batch {
  constructor(snow) {
    super(4200);
    this.effect = 2;
    this.snow = snow;
    this.samples = [];
    this.mesh.material.transparent = true;
    this.mesh.material.depthWrite = false;
    this.mesh.renderOrder = 1;
    this.blend = true;
  }
  clear() {
    this.samples.length = 0;
    this.mesh.visible = false;
  }
  section(k, tail, brake, soft, load = 1) {
    const sn = Math.sin(k.yaw),
      cs = Math.cos(k.yaw);
    const edge = Math.sin(k.edge);
    const skid = Math.min(1, Math.abs(k.slip) * 0.16 + 0.2 * brake);
    const wave = Math.sin(tail.x * 17.3 - tail.z * 14.7);
    // La carga es una fracción del peso total. En apoyo neutro cada
    // patín sostiene la mitad. Al soltar un canto queda un surco más fino.
    const imprint = Math.sqrt(clamp(load * k.weight * 2, 0, 2.25));
    const radius =
      (0.053 - 0.026 * Math.abs(edge) + skid * (0.084 + soft * 0.049)) *
      (1 + 0.07 * wave) *
      (0.72 + 0.28 * imprint);
    const offset = 0.048 * edge;
    const opacity =
      (0.127 + 0.221 * k.weight) *
      soft *
      (1 - 0.39 * skid) *
      (0.97 - 0.11 * wave) *
      Math.min(1.19, imprint);
    const points = new Float32Array(7 * stripLength);
    for (let i = 0; i < stripLength; i++) {
      const lat = offset + furrow[i][0] * radius;
      const x = tail.x + cs * lat,
        z = tail.z + sn * lat;
      points[7 * i] = x;
      points[7 * i + 1] = this.snow.height(x, z) + 0.009;
      points[7 * i + 2] = z;
    }
    return { points, opacity, cs, sn };
  }
  update(s, body, visible = true) {
    const previous = this.samples.at(-1);
    const gap = previous ? Math.hypot(s.x - previous.x, s.z - previous.z) : 0;
    if (!previous || gap >= 0.16 || previous.air !== s.airborne) {
      const soft = s.condition.spray ** 0.34;
      this.samples.push({
        x: s.x,
        z: s.z,
        t: s.clock,
        broken: !previous || s.airborne || previous?.air || gap > 4.5,
        air: s.airborne,
        left: this.section(s.left, body.tails[0], s.brake, soft, s.load),
        right: this.section(s.right, body.tails[1], s.brake, soft, s.load),
      });
    } else if (visible && this.mesh.visible && s.clock - previous.t < 0.15) return;
    while (this.samples[0]?.t < s.clock - 2.7 || this.samples.length > historySize) this.samples.shift();
    if (visible) this.paint(s, body);
    else this.mesh.visible = false;
  }
  paint(s, body) {
    this.reset();
    const { sun, cloudy } = this.lighting;
    const out = this.data;
    let offset = 0;
    for (const side of ['left', 'right']) {
      let from = offset + 1;
      for (const row of this.samples) {
        const section = row[side];
        const { points, opacity, cs, sn } = section;
        // La huella queda anclada en la nieve. Sólo se recalculan sus
        // colores si cambia la luz. La edad gobierna la transparencia.
        if (section.light !== this.lighting) {
          const across = cs * sun.x + sn * sun.z;
          const lit = (smooth((across + 0.24) / 0.48) - 0.5) * (1 - cloudy) + 0.5;
          for (let i = 0; i < stripLength; i++) {
            const profile = furrow[i],
              other = furrow[stripLength - 1 - i];
            const a = profile[1],
              b = other[1],
              k = 7 * i;
            for (let c = 0; c < 3; c++) {
              const shift = 16 - 8 * c;
              points[k + 3 + c] = mix(
                Math.fround(((a >> shift) & 255) / 255),
                ((b >> shift) & 255) / 255,
                lit
              );
            }
            points[k + 6] = opacity * mix(profile[2], other[2], lit);
          }
          section.light = this.lighting;
        }
        if (row.broken) {
          if (offset > from) {
            this.index.set(strips.subarray(from * link, offset * link), this.j);
            this.j += (offset - from) * link;
          }
          from = offset + 1;
        }
        out.set(points, this.n * 7);
        const fade = clamp(1 - (s.clock - row.t) / 2.7, 0, 1);
        for (let i = this.n * 7 + 6, end = i + points.length; i < end; i += 7) out[i] *= fade;
        this.n += stripLength;
        offset++;
      }
      if (offset > from) {
        this.index.set(strips.subarray(from * link, offset * link), this.j);
        this.j += (offset - from) * link;
      }
    }
    // Ocultación del cielo bajo cada suela. Se acorta en las espátulas,
    // se concentra sobre el canto que apoya y se corta al despegar.
    if (!s.airborne) {
      for (const k of [s.left, s.right]) {
        const sn = Math.sin(k.yaw),
          cs = Math.cos(k.yaw);
        const tail = body.tails[k.side < 0 ? 0 : 1];
        const edge = Math.sin(k.edge);
        for (let i = 0; i <= 12; i++) {
          const d = -0.062 + 0.147 * i;
          const weight = Math.min(1, i * 0.83, (12 - i) * 0.37);
          for (let j = -2; j <= 2; j++) {
            const offset = 0.055 * j + edge * (0.045 - 0.024 * (d - 0.8) ** 2);
            const x = tail.x + d * sn + offset * cs,
              z = tail.z - d * cs + offset * sn;
            const y = this.snow.height(x, z) + 0.006;
            const n = this.pt(
              x,
              y,
              z,
              0x29405e,
              1,
              weight * (j === 0 ? 0.37 : Math.abs(j) === 1 ? 0.147 : 0)
            );
            if (i && j > -2) this.quad(n - 6, n - 1, n, n - 5);
          }
        }
      }
    }
    this.done();
    this.mesh.visible = this.j > 0;
  }
}
