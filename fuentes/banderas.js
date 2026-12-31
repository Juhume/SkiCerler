import { Vector3 } from 'three';
import { GATE } from './golpes.js';
import { NU, NV } from './tela.js';

// La lona de cada bandera: una rejilla de tela entre los dos palos, la misma
// que cae cuando se suelta (tela.js). El vértice k + j · NU está a k / (NU - 1)
// del palo interior al exterior y a j / (NV - 1) de abajo arriba.
//
// Con GPU, el estampado, los dobladillos y la luz que atraviesa la malla los
// dibuja el sombreador a partir de la posición sobre la tela, así que nunca se
// separan de ella. Por CPU, el estampado son polígonos recortados sobre los
// mismos triángulos de la rejilla.

export const COUNT = NU * NV;
// Normal y, sobre la tela, a lo ancho de izquierda a derecha vista de frente,
// altura sobre la base del palo y qué es la pieza.
export const RELIEF = 6;
export const TUBE = 1,
  CLOTH = 2;

// Palos a la medida de la norma: 32 mm el interior y 28 mm el exterior. El
// cuerpo sigue chocando con los radios de golpes.js, que deciden los tiempos.
const GAUGE = [0.016, 0.014];
// Lo que asoma del muelle de goma, a ras de nieve.
const HINGE = 0.05;

const SPAN = GATE.high - GATE.low;
const BLANK = 0xfafff7;
// Banda blanca del palo interior, en metros sobre la nieve.
const BAND = [0.785, 0.99];

// Las dos cumbres de la chaqueta. Tres polígonos convexos, en anchos de lona
// desde el centro y en metros desde la altura CENTRE. Los dos de la primera se
// solapan: si sólo compartieran un canto, la nitidez lo dibujaría como una raya.
const CENTRE = 1.633,
  SCALE = 0.69;
export const PEAKS = [
  [
    [-0.51, -0.244],
    [-0.358, -0.244],
    [0.049, 0.113],
    [-0.05, 0.31],
  ],
  [
    [-0.51, -0.244],
    [-0.279, -0.244],
    [0.034, 0.144],
    [-0.05, 0.31],
  ],
  [
    [-0.17, -0.244],
    [0.48, -0.244],
    [0.23, 0.243],
  ],
];

const fract = (x) => x - Math.floor(x);

// Cuánto se separa la lona del plano de los palos en reposo. Cuelga algo
// floja, abombada ladera abajo y con pliegues que cruzan en diagonal. Cada
// puerta tiene los suyos y siempre los mismos.
export function slack(seed) {
  const draw = (n) => fract(Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453);
  const belly = 0.044 + 0.028 * draw(1),
    lean = 0.5 * (draw(2) - 0.5),
    phase = 2 * Math.PI * draw(3),
    slant = (1.1 + 1.7 * draw(4)) * (draw(5) < 0.5 ? -1 : 1),
    ripple = 0.013 + 0.015 * draw(6),
    pace = 9.5 + 4.5 * draw(7),
    sag = 0.005 + 0.01 * draw(8);
  return {
    depth: (u, v) =>
      Math.sin(Math.PI * u) *
      (ripple * Math.sin(pace * u + phase + slant * (v - 0.5)) - belly * (1 + lean * (2 * v - 1))),
    // El borde de arriba no tiene quien lo sujete entre los dos palos.
    drop: (u) => -sag * Math.sin(Math.PI * u),
  };
}

// Un palo de pie sobre su nieve, que está a la altura foot del marco. Devuelve
// sus vértices y cuántos lados tiene. El tramo que asoma del muelle es corto:
// es lo único que se dobla cuando el palo se tumba.
export function tube(b, k, x, foot, top, color) {
  const first = b.n,
    L = top - foot;
  if (!b.relief) {
    // Por CPU no hay ancho mínimo en pantalla, y un tubo de 32 mm se rompe en
    // trozos a partir de veinte metros. Conserva el grosor con el que se lee.
    const r = GATE.radii[k],
      sides = k ? 5 : 6;
    const at = (h) => (h + 0.32) / (L + 0.32);
    const rings = k
      ? [-0.32, 0, L / 3, L / 1.5, L].map((h) => [at(h), r, r, color])
      : [
          [0, r, r, color],
          [at(0), r, r, color],
          [at(BAND[0]), r, r, color],
          [at(BAND[0] + 0.02), r, r, BLANK],
          [at(BAND[1] - 0.02), r, r, BLANK],
          [at(BAND[1]), r, r, color],
          [at(1.65), r, r, color],
          [1, r, r, color],
        ];
    b.loft(new Vector3(x, foot - 0.32, 0), new Vector3(x, top, 0), rings, sides);
    return { range: [first, b.n], sides };
  }
  const r = GAUGE[k],
    sides = k ? 8 : 10,
    m = b.transform.elements;
  const put = (h, c, s, up) => {
    const i = b.pt(x + r * c, foot + h, r * s, color);
    b.relief.set(
      [m[0] * c + m[8] * s, up, m[2] * c + m[10] * s, up ? 0 : r, h, TUBE + 0.25 * k],
      RELIEF * i
    );
    return i;
  };
  // Se curva al golpearlo: varios tramos.
  for (const h of [-0.4, 0, HINGE, 0.3 * L, 0.56 * L, 0.8 * L, L])
    for (let i = 0; i < sides; i++) {
      const angle = (2 * Math.PI * i) / sides;
      const now = put(h, Math.cos(angle), Math.sin(angle), 0),
        next = now + (i === sides - 1 ? 1 - sides : 1);
      if (h >= 0) b.quad(now - sides, now, next, next - sides);
    }
  // El tapón, algo abombado.
  const cap = put(L + 0.4 * r, 0, 0, 1);
  for (let i = 0; i < sides; i++) b.tri(cap, cap - sides + ((i + 1) % sides), cap - sides + i);
  return { range: [first, b.n], sides };
}

// Las cuatro esquinas de una celda de la rejilla, en sentido antihorario
// vistas de frente. La diagonal se alterna para no sesgar la tela.
function cell(k, j, side) {
  const a = j * NU + k,
    round = [a, a + 1, a + 1 + NU, a + NU];
  if (side < 0) round.reverse();
  if ((k + j) & 1) round.push(round.shift());
  return round;
}

// Trozo de un polígono a la izquierda del segmento que va de p a q.
function cut(poly, p, q) {
  const dx = q[0] - p[0],
    dy = q[1] - p[1];
  const side = (a) => dx * (a[1] - p[1]) - dy * (a[0] - p[0]);
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length],
      s = side(a),
      t = side(b);
    if (s >= 0) out.push(a);
    if (s >= 0 !== t >= 0) {
      const w = s / (s - t);
      out.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]);
    }
  });
  return out;
}

// b.frame() ya está en la base del palo interior.
export function flag(b, p, side, color) {
  const rest = slack(p.d + side),
    start = b.n;
  // Lo que se ve de frente a lo ancho, de izquierda a derecha.
  const across = (k) => (side < 0 ? 1 - k / (NU - 1) : k / (NU - 1));
  const seed = 0.98 * fract(Math.sin((p.d + side) * 91.7) * 47453.5453);
  for (let j = 0; j < NV; j++)
    for (let k = 0; k < NU; k++) {
      const u = k / (NU - 1),
        v = j / (NV - 1),
        h = GATE.low + SPAN * v;
      // Sin sombreador, la inclinación de cada pliegue va cocida en el color.
      const light = b.relief ? 1 : 1 + 6 * side * (rest.depth(u + 0.03, v) - rest.depth(u - 0.03, v));
      const i = b.pt(side * GATE.width * u, h + rest.drop(u), rest.depth(u, v), color, light);
      if (b.relief) b.relief.set([across(k), h, CLOTH + seed], RELIEF * i + 3);
    }
  const ink = [];
  for (let j = 0; j < NV - 1; j++)
    for (let k = 0; k < NU - 1; k++) b.quad(...cell(k, j, side).map((i) => start + i));
  if (!b.relief)
    for (let j = 0; j < NV - 1; j++)
      for (let k = 0; k < NU - 1; k++) stamp(b, cell(k, j, side), across, ink);
  const f = {
    p,
    side,
    edges: [start, b.n],
    // Pliegue a media altura de cada columna, para la sombra.
    folds: Array.from({ length: NU }, (_, k) => rest.depth(k / (NU - 1), 0.5)),
    ink: Float32Array.from(ink),
  };
  b.panels.push(f);
  dress(b, f);
  return f;
}

// Sin GPU: la parte del estampado que cae en una celda de la rejilla. Cada
// vértice guarda sus cuatro esquinas y lo que pesa cada una.
function stamp(b, round, across, ink) {
  const corners = round.map((i) => [across(i % NU), GATE.low + (SPAN * Math.floor(i / NU)) / (NV - 1)]);
  const [o, , far] = corners;
  for (const peak of PEAKS) {
    let poly = peak.map(([x, y]) => [0.5 + SCALE * x, CENTRE + SCALE * y]);
    for (let e = 0; e < 4 && poly.length > 2; e++) poly = cut(poly, corners[e], corners[(e + 1) % 4]);
    if (poly.length < 3) continue;
    const first = b.n;
    for (const [x, y] of poly) {
      // Según la diagonal, la segunda esquina está al lado o encima.
      let s = (x - o[0]) / (far[0] - o[0]),
        t = (y - o[1]) / (far[1] - o[1]);
      if (corners[1][0] === o[0]) [s, t] = [t, s];
      ink.push(...round, (1 - s) * (1 - t), s * (1 - t), s * t, (1 - s) * t);
      b.pt(0, 0, 0, BLANK);
    }
    for (let i = 2; i < poly.length; i++) b.tri(first, first + i - 1, first + i);
  }
}

// Lo que depende de la forma que acaba de tomar la tela: su normal en cada
// nudo o, por CPU, la tinta sobre cada celda.
export function dress(b, f) {
  if (b.relief) drape(b, f);
  else print(b, f);
}

// La tinta va a 6 mm de la tela y algo más donde la celda está torcida: así
// ninguno de sus dos triángulos la tapa.
function print(b, f) {
  const P = b.data,
    { ink } = f,
    [start] = f.edges;
  for (let i = 0, at = 7 * (start + COUNT); i < ink.length; i += 8, at += 7) {
    const o = 7 * (start + ink[i]),
      p = 7 * (start + ink[i + 1]),
      q = 7 * (start + ink[i + 2]),
      r = 7 * (start + ink[i + 3]);
    const ax = P[q] - P[o],
      ay = P[q + 1] - P[o + 1],
      az = P[q + 2] - P[o + 2];
    const bx = P[r] - P[p],
      by = P[r + 1] - P[p + 1],
      bz = P[r + 2] - P[p + 2];
    const nx = ay * bz - az * by,
      ny = az * bx - ax * bz,
      nz = ax * by - ay * bx;
    const twist = Math.hypot(
      P[o] - P[p] + P[q] - P[r],
      P[o + 1] - P[p + 1] + P[q + 1] - P[r + 1],
      P[o + 2] - P[p + 2] + P[q + 2] - P[r + 2]
    );
    const l = (0.006 + 0.5 * twist) / (Math.hypot(nx, ny, nz) || 1);
    const mixed = (c) =>
      ink[i + 4] * P[o + c] + ink[i + 5] * P[p + c] + ink[i + 6] * P[q + c] + ink[i + 7] * P[r + c];
    P[at] = mixed(0) + nx * l;
    P[at + 1] = mixed(1) + ny * l;
    P[at + 2] = mixed(2) + nz * l;
  }
}

// Normal de cada nudo por diferencias con sus vecinos, hacia quien llega.
function drape(b, f) {
  const P = b.data,
    out = b.relief,
    [start] = f.edges;
  for (let j = 0; j < NV; j++)
    for (let k = 0; k < NU; k++) {
      const i = start + j * NU + k;
      const r = 7 * (k < NU - 1 ? i + 1 : i),
        l = 7 * (k ? i - 1 : i),
        t = 7 * (j < NV - 1 ? i + NU : i),
        d = 7 * (j ? i - NU : i);
      const ax = P[r] - P[l],
        ay = P[r + 1] - P[l + 1],
        az = P[r + 2] - P[l + 2];
      const bx = P[t] - P[d],
        by = P[t + 1] - P[d + 1],
        bz = P[t + 2] - P[d + 2];
      const nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      const s = f.side / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      out[RELIEF * i] = nx * s;
      out[RELIEF * i + 1] = ny * s;
      out[RELIEF * i + 2] = nz * s;
    }
}

// --- Sombras sobre la nieve ---

// Con GPU, cada vértice de una franja de sombra guarda, en metros, a qué
// distancia está del eje de la pieza, cuánto ha recorrido el rayo de sol desde
// ella, a qué altura la cruzó y qué pieza es. Un palo suelto o una baliza
// lleva LONE más su radio, y su altura se cuenta desde la punta hacia abajo.
export const SHEET = 3,
  LONE = 10;
export const gauge = (k) => GAUGE[k];
// La franja sobresale de la pieza lo que ocupa la penumbra a esa distancia.
const SUN = 0.00465;
export const spread = (r, far) => r + SUN * far + 0.07;
// La malla deja pasar parte del sol.
const MESH = 0.8;

export const casting = `
float disc(float x){
  x=clamp(x,-1.,1.);
  return .5+x*(.75-.25*x*x);
}
// Parte del sol que tapa la pieza y la que ya tapaba la lona que tiene
// debajo. El sol mide medio grado: a tres metros, un palo de 32 mm ya no lo
// cubre entero y su sombra se ablanda y se aclara.
vec2 softness(vec4 s){
  float blur=${SUN}*s.y;
  return max(vec2(blur,blur/max(.2,length(sun.xz))),.7*fwidth(s.xz))+.0004;
}
vec2 casting(vec4 s){
  vec2 soft=softness(s);
  float wide=soft.x,tall=soft.y;
  float cloth=${MESH}*disc((s.z-${GATE.low.toFixed(2)})/tall)*disc((${GATE.high.toFixed(2)}-s.z)/tall);
  if(s.w>2.5&&s.w<3.5)return vec2(cloth,0.);
  float r=s.w<1.5?${GAUGE[0]}:s.w<2.5?${GAUGE[1]}:s.w-${LONE.toFixed(1)};
  float top=s.w<1.5?${GATE.tops[0].toFixed(2)}:s.w<2.5?${GATE.tops[1].toFixed(2)}:0.;
  float post=(disc((s.x+r)/wide)-disc((s.x-r)/wide))*disc((top-s.z)/tall);
  return vec2(post,s.w<2.5&&s.x>0.?cloth:0.);
}
`;

// --- Sombreador ---

// Un palo de 32 mm se queda en menos de un píxel a cincuenta metros y se
// rompería en puntos. De lejos se ensancha hasta casi dos píxeles, sin pasar
// nunca de tres veces su grosor. En calidad baja no hay bordes suaves: basta
// un píxel, pero entero siempre. De cerca y en las fotos mide lo que mide.
export const stout = `
uniform vec2 screenPixel;
uniform float detailLevel;
vec3 stout(vec3 p,vec3 outward,vec3 piece){
  if(piece.z<.5||piece.z>1.5||piece.x<=0.)return p;
  float z=-(viewMatrix*vec4(p,1.)).z;
  vec2 limit=detailLevel<.5?vec2(1.15,5.):vec2(1.8,2.);
  float slim=limit.x*screenPixel.y*z/projectionMatrix[1].y;
  return p+outward*clamp(slim-piece.x,0.,limit.y*piece.x);
}
`;

const point = ([x, y]) => `vec2(${x.toFixed(3)},${y.toFixed(3)})`;
const shape = (poly) =>
  poly
    .map((a, i) => `edge(p,${point(a)},${point(poly[(i + 1) % poly.length])})`)
    .reduce((a, b) => `min(${a},${b})`);

// thread: a lo ancho, altura y pieza. facing: normal suavizada.
export const fabric = `
varying vec3 thread,facing;
float edge(vec2 p,vec2 a,vec2 b){
  vec2 e=b-a;
  return (e.x*(p.y-a.y)-e.y*(p.x-a.x))*inversesqrt(dot(e,e));
}
// Las dos cumbres, con el borde a la medida de un píxel.
float emblem(vec2 t){
  vec2 p=vec2(t.x-.5,t.y-${CENTRE.toFixed(3)})/${SCALE.toFixed(2)};
  float inside=max(max(${shape(PEAKS[0])},
    ${shape(PEAKS[1])}),
    ${shape(PEAKS[2])});
  float w=.75*max(length(dFdx(p)),length(dFdy(p)));
  return smoothstep(-w,w,inside);
}
// El palo: muelle negro a ras de nieve y, en el interior, la banda blanca.
vec3 enamel(vec3 base,vec3 t){
  float w=max(fwidth(t.y),.0008);
  base=mix(vec3(.17,.175,.19),base,smoothstep(-w,w,t.y-${HINGE.toFixed(3)}));
  if(t.z<1.1)base=mix(base,vec3(.98,1.,.97),smoothstep(-w,w,t.y-${BAND[0].toFixed(3)})*(1.-smoothstep(-w,w,t.y-${BAND[1].toFixed(3)})));
  return base;
}
bool hemmed(vec2 t){
  vec2 q=min(vec2(t.x*${GATE.width.toFixed(2)},t.y-${GATE.low.toFixed(2)}),vec2(${GATE.width.toFixed(2)}-t.x*${GATE.width.toFixed(2)},${GATE.high.toFixed(2)}-t.y));
  return min(q.x,q.y)<.027;
}
// Inclina la normal según cómo cambia el relieve de un píxel al siguiente.
vec3 crease(vec3 n,float height){
  vec3 dx=dFdx(siteWorld),dy=dFdy(siteWorld);
  vec3 r1=cross(dy,n),r2=cross(n,dx);
  float det=dot(dx,r1);
  return normalize(abs(det)*n-sign(det)*(dFdx(height)*r1+dFdy(height)*r2));
}
// Arrugas que salen de las cuatro esquinas, donde tira el velcro, y resalte
// del dobladillo. En metros. pixel es lo que ocupa uno sobre la tela.
float creases(vec2 t,float seed,float pixel){
  float across=t.x*${GATE.width.toFixed(2)};
  vec2 far=vec2(${GATE.width.toFixed(2)}-across,${GATE.high.toFixed(2)}-t.y);
  vec2 q=vec2(min(across,far.x),min(t.y-${GATE.low.toFixed(2)},far.y));
  float left=step(across,far.x),low=step(t.y-${GATE.low.toFixed(2)},far.y);
  float own=fract(seed*(7.31+left*3.7+low*5.3));
  float r=length(q);
  float ray=sin(atan(q.y,q.x+.012)*(8.+7.*own)+6.3*own+3.*r);
  float pull=(.0016+.0022*own)*smoothstep(.0,.07,r)*exp(-r*r*13.);
  float hem=smoothstep(.024,.030,min(q.x,q.y));
  return ray*pull*(1.-smoothstep(.004,.02,pixel))-.0012*hem*(1.-smoothstep(.0015,.006,pixel));
}
`;
