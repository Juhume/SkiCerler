import { Vector3 } from 'three';
import { RELIEF } from './banderas.js';

// El arco de meta: una pancarta de malla tensada por dos cuerdas entre dos
// postes con funda de espuma. x va a lo ancho desde el centro; las alturas se
// cuentan sobre la nieve más alta de los dos postes.
//
// Con GPU, el damero y el rótulo los pinta el sombreador sobre la tela, por
// las dos caras, y el viento la mueve en el programa de vértices. Por CPU es
// plana, el damero son rectángulos y el rótulo, una placa (balizas.js).

const LOW = 3.8,
  HIGH = 5.2;
// La cuerda cuelga hacia el centro: la tela sube en los extremos. El centro es
// lo que queda a 3,8 m, así que nadie la tiene más baja que siempre.
const SAG = 0.2;
// Del eje del poste al borde de la tela.
const GAP = 0.3;
const POST = 0.13,
  TALL = HIGH + SAG + 0.24;
export const PAD = 0.33,
  PADDED = 2.15;
const ORANGE = 0xff4c1c,
  INK = 0x162638,
  WHITE = 0xfafff7,
  ROPE = 0x707a80;
// Tipos de pieza para el sombreador, junto a los de banderas.js.
export const STEEL = 0.75,
  BANNER = 4,
  FOAM = 5;

export const arch = { LOW, HIGH, SAG, GAP, POST, TALL, PAD, PADDED };
// Lo que sube la tela a x metros del centro. half es la distancia al poste.
export const rise = (x, half) => SAG * (x / (half - GAP)) ** 2;

// Los dos postes sobre su nieve y la cota de la más alta, de la que cuelga la
// pancarta.
export function feet(course) {
  const { length, finish } = course,
    posts = [-1, 1].map((side) => course.at(length, side * finish.r));
  return { posts, top: Math.max(posts[0].y, posts[1].y) };
}

const COLUMNS = 72,
  ROWS = 6;

// Contorno de la funda, de abajo arriba. Las dos correas la aprietan.
const foam = [
  [-0.45, 0.33],
  [0, 0.33],
  [0.42, 0.334],
  [0.5, 0.321],
  [0.575, 0.321],
  [0.66, 0.334],
  [1.18, 0.337],
  [1.67, 0.334],
  [1.75, 0.321],
  [1.825, 0.321],
  [1.91, 0.334],
  [2.04, 0.33],
  [2.11, 0.312],
  [PADDED, 0.262],
  [PADDED + 0.012, POST],
];

const at = (b, i, normal, weave) => {
  b.relief.set(normal, RELIEF * i);
  b.relief.set(weave, RELIEF * i + 3);
};

// Pieza de torno sobre el eje vertical que pasa por x. El contorno son pares
// de altura y radio; la normal sale de su inclinación.
function lathe(b, x, outline, sides, color, weave, from = 0) {
  const m = b.transform.elements;
  outline.forEach(([h, r], j) => {
    const [h0, r0] = outline[Math.max(0, j - 1)],
      [h1, r1] = outline[Math.min(outline.length - 1, j + 1)];
    const l = Math.hypot(h1 - h0, r1 - r0),
      out = (h1 - h0) / l,
      up = (r0 - r1) / l;
    for (let i = 0; i <= sides; i++) {
      const angle = from + (2 * Math.PI * i) / sides,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const k = b.pt(x + r * c, h, r * s, color);
      at(b, k, [(m[0] * c + m[8] * s) * out, up, (m[2] * c + m[10] * s) * out], weave(i / sides, h, r));
      if (j && i) b.quad(k - sides - 2, k - 1, k, k - sides - 1);
    }
  });
}

// Cuerda recta entre dos puntos del marco.
function cord(b, a, c, r) {
  const axis = c.clone().sub(a).normalize(),
    side = new Vector3(0, 0, 1).cross(axis).normalize(),
    back = new Vector3().crossVectors(axis, side);
  const n = new Vector3(),
    p = new Vector3();
  for (const end of [a, c])
    for (let i = 0; i < 5; i++) {
      const angle = (2 * Math.PI * i) / 5;
      n.copy(side)
        .multiplyScalar(Math.cos(angle))
        .addScaledVector(back, Math.sin(angle));
      p.copy(end).addScaledVector(n, r);
      const k = b.pt(p.x, p.y, p.z, ROPE);
      n.transformDirection(b.transform);
      at(b, k, n.toArray(), [r, 0, STEEL]);
      if (end === c) {
        const next = k + (i === 4 ? -4 : 1);
        b.quad(k - 5, k, next, next - 5);
      }
    }
}

// Un poste sobre su nieve. up es lo que sube la nieve del otro lado: la
// pancarta cuelga a la misma altura de los dos. b.frame() está en su base.
export function post(b, side, up) {
  const L = TALL + up;
  if (!b.relief) {
    b.loft(
      new Vector3(0, 2, 0),
      new Vector3(0, L, 0),
      [
        [0, POST, POST, INK],
        [1, POST, POST, INK],
      ],
      7
    );
    const band = (h) => (h + 0.45) / (PADDED + 0.45);
    b.loft(
      new Vector3(0, -0.45, 0),
      new Vector3(0, PADDED, 0),
      [
        [0, PAD, PAD, ORANGE],
        ...[0.51, 1.76].flatMap((h) => [
          [band(h - 0.02), PAD, PAD, ORANGE],
          [band(h), PAD, PAD, INK],
          [band(h + 0.055), PAD, PAD, INK],
          [band(h + 0.075), PAD, PAD, ORANGE],
        ]),
        [0.975, PAD, PAD, ORANGE],
        [1, 0.29, 0.29, ORANGE],
      ],
      10
    );
    return;
  }
  // La funda se cierra por fuera de la pista.
  lathe(b, 0, foam, 28, ORANGE, (turn, h) => [turn, h, FOAM], side > 0 ? 0 : Math.PI);
  lathe(
    b,
    0,
    [
      [PADDED - 0.05, POST],
      [L - 0.02, POST],
      [L, 0.86 * POST],
      [L + 0.012, 0],
    ],
    16,
    INK,
    (_, h, r) => [r, h, STEEL]
  );
}

// La pancarta. b.frame() está en el centro, a la altura de la nieve más alta.
export function banner(b, half) {
  const W = half - GAP;
  if (!b.relief) {
    const quad = (x0, x1, y0, y1, z, color) => {
      const p = (x, y) => new Vector3(x, y + rise(x, half), z);
      b.panel(p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1), color);
    };
    const edges = [-W, -13, -11, -8.7, -4.3, 4.3, 8.7, 11, 13, W];
    for (let i = 1; i < edges.length; i++) quad(edges[i - 1], edges[i], LOW, HIGH, 0, INK);
    // El damero por las dos caras: la cámara de la llegada mira desde abajo.
    for (const z of [0.032, -0.032])
      for (let m = -29; m < 29; m++)
        for (let r = 0; r < 2; r++)
          if ((m < -9 || m >= 9) && (m + r) & 1)
            quad(m * 0.5, (m + 1) * 0.5, LOW + 0.18 + r * 0.5, LOW + 0.68 + r * 0.5, z, WHITE);
    return;
  }
  const m = b.transform.elements,
    axis = [m[8], m[9], m[10]],
    row = COLUMNS + 1;
  for (let j = 0; j <= ROWS; j++)
    for (let k = 0; k <= COLUMNS; k++) {
      const x = W * ((2 * k) / COLUMNS - 1),
        y = LOW + ((HIGH - LOW) * j) / ROWS;
      const i = b.pt(x, y + rise(x, half), 0, INK);
      at(b, i, axis, [x, y, BANNER]);
      if (j && k) b.quad(i - row - 1, i - row, i, i - 1);
    }
  // Cuatro atados cortos a cada poste, con una abrazadera cada uno.
  for (const side of [-1, 1])
    for (const [i, y] of eyelets.entries()) {
      const h = y + rise(W, half),
        hold = h + (i === 3 ? 0.03 : i ? 0 : -0.03);
      cord(
        b,
        new Vector3(side * (W - EYELET), h, 0),
        new Vector3(side * (half - POST), hold, 0),
        0.007
      );
      lathe(
        b,
        side * half,
        [
          [hold - 0.02, POST],
          [hold - 0.018, POST + 0.009],
          [hold + 0.018, POST + 0.009],
          [hold + 0.02, POST],
        ],
        16,
        ROPE,
        (_, y0) => [0, y0, STEEL]
      );
    }
}
const EYELET = 0.055,
  eyelets = [LOW + 0.05, LOW + 0.48, HIGH - 0.48, HIGH - 0.05];

// Lo más que el viento aparta la tela del plano de los postes, en metros.
export const BILLOW = 0.17;
// Distancia de un punto a la pancarta, con lo que la mueve el viento. La usan
// las pruebas de las cámaras.
export function bannerGap(course, p) {
  const { finish } = course,
    { top } = feet(course);
  const dx = p.x - finish.x,
    dz = p.z - finish.z;
  const x = dx * Math.cos(finish.yaw) + dz * Math.sin(finish.yaw),
    z = dz * Math.cos(finish.yaw) - dx * Math.sin(finish.yaw),
    y = p.y - top;
  return Math.hypot(
    Math.max(0, Math.abs(x) - 15),
    Math.max(0, LOW - y, y - HIGH - SAG),
    Math.max(0, Math.abs(z) - BILLOW)
  );
}

// --- Sombreador ---

const f = (x) => x.toFixed(4);
const WIDE = 15 - GAP;

// Cuánto se aparta la tela del plano de los postes, en metros: algo de panza,
// las ondas que deja una cuerda tensa y la racha que la recorre. En los
// postes, nada.
export const billow = `
uniform float billowing,breeze;
float billow(vec2 t){
  float v=(t.y-${f(LOW)})/${f(HIGH - LOW)},x=t.x;
  float e=x/${f(WIDE)};
  e*=e;
  float belly=sin(3.14159*v);
  float rest=.05*belly+.026*sin(1.3*x+2.1*v)*(.3+.7*belly)+.018*sin(3.1*x-2.7*v+1.7)*(.15+.85*belly);
  float gust=.55+.45*sin(.19*x-.9*breeze);
  float wind=gust*(.055*belly*sin(.62*x-2.5*breeze+.8*v)+.02*(.3+.7*belly)*sin(1.9*x-5.1*breeze+1.9*v));
  return (1.-e*e*e)*(rest+billowing*wind);
}
// Mueve un punto de la pancarta y devuelve en facing su normal.
vec3 blown(vec3 p,vec3 axis,vec2 t,inout vec3 facing){
  float z=billow(t);
  float dx=(billow(t+vec2(.04,0.))-z)/.04,dy=(billow(t+vec2(0.,.04))-z)/.04;
  vec3 up=vec3(0.,1.,0.);
  facing=normalize(axis-cross(up,axis)*dx-up*dy);
  return p+axis*z;
}
`;

// Lo impreso en la pancarta y en la funda. thread.xy: metros sobre la tela, o
// vuelta y altura sobre la funda. dx y dy, lo que cambian de píxel a píxel.
export const printing = `
uniform sampler2D signs;
uniform vec4 finishTile;
float between(float x,float a,float b,float w){
  return clamp((min(x,b)-max(x-w,a))/w,0.,1.);
}
// Cada píxel promedia los cuadros que cubre: a lo lejos el damero se funde en
// un gris en vez de hervir.
float checks(vec2 t,vec2 w){
  // En el borde sólo cuenta lo de dentro: si no, lo perfila el cuadro de al lado.
  vec2 h=.5*w+.0003;
  float side=abs(t.x);
  vec2 p=vec2(sign(t.x)*clamp(side,4.5+h.x,14.5-h.x),clamp(t.y,${f(LOW + 0.18)}+h.y,${f(LOW + 1.18)}-h.y)-${f(LOW + 0.18)});
  p*=2.;
  h*=2.;
  vec2 i=(abs(fract((p-h)*.5)-.5)-abs(fract((p+h)*.5)-.5))/h;
  float area=between(side+.5*w.x,4.5,14.5,w.x)*between(t.y+.5*w.y,${f(LOW + 0.18)},${f(LOW + 1.18)},w.y);
  return (.5-.5*i.x*i.y)*area;
}
vec3 banner(vec3 base,vec2 t,vec2 dx,vec2 dy,float front){
  vec2 w=max(abs(dx),abs(dy));
  base=mix(base,vec3(.98,1.,.97),checks(t,w));
  // El rótulo se lee por las dos caras.
  vec2 size=vec2(8.48*front,-1.354);
  vec2 uv=(t-vec2(0.,${f((LOW + HIGH) / 2)}))/size+.5;
  vec2 q=clamp(uv,.002,.998);
  vec3 sign=textureGrad(signs,finishTile.xy+q*finishTile.zw,dx/size*finishTile.zw,dy/size*finishTile.zw).rgb;
  float inside=between(abs(t.x)+.5*w.x,-1.,4.24,w.x)*between(t.y+.5*w.y,${f(LOW + 0.023)},${f(HIGH - 0.023)},w.y);
  base=mix(base,sign,inside);
  // Ojales de los atados.
  vec2 o=vec2(${f(WIDE - EYELET)}-abs(t.x),min(abs(min(t.y-${f(LOW + 0.05)},${f(HIGH - 0.05)}-t.y)),abs(min(t.y-${f(LOW + 0.48)},${f(HIGH - 0.48)}-t.y))));
  float r=length(o),e=max(w.x,.001);
  return mix(base,vec3(.5,.52,.54),(1.-smoothstep(.02-e,.02+e,r))*(1.-smoothstep(.01,.03,w.x)));
}
// Dobladillo con la cuerda dentro, costuras de los tres paños y arrugas que
// salen de los ojales. En metros.
float tension(vec2 t,float pixel){
  float edge=min(t.y-${f(LOW)},${f(HIGH)}-t.y),end=${f(WIDE)}-abs(t.x);
  float rope=.006*exp(-square((edge-.02)/.014));
  float seam=.0016*smoothstep(.022,.016,abs(abs(t.x)-4.37));
  float v=(t.y-${f(LOW)})/${f(HIGH - LOW)};
  float pull=.009*exp(-end/.7)*cos(18.85*v);
  // Pliegues blandos que bajan de la cuerda, ninguno igual al siguiente.
  float x=t.x+.22*sin(1.1*t.x)+.13*sin(2.3*t.x+1.);
  float folds=.015*sin(7.4*x+.9*sin(3.*v+.7*t.x))*(.45+.55*sin(.83*t.x+2.*v))+.005*exp(-edge/.2)*sin(17.*x);
  return (rope+seam)*(1.-smoothstep(.003,.012,pixel))+(pull+folds)*(1.-smoothstep(.02,.09,pixel));
}
// La funda: dos correas y el cierre, por el lado de fuera.
vec3 cover(vec3 base,vec2 t,vec2 w){
  float strap=max(between(t.y+.5*w.y,.5,.575,w.y),between(t.y+.5*w.y,1.75,1.825,w.y));
  float flap=min(t.x,1.-t.x)*${f(2 * Math.PI * PAD)};
  base*=1.-.35*between(flap+.5*w.y,-1.,.006,w.y);
  return mix(base,vec3(.115,.15,.2),strap);
}
`;

// Sombra de la pancarta, tras casting(): x a lo ancho y altura en la tela.
export const overhead = `
vec2 overhead(vec4 s){
  if(s.w<3.5||s.w>4.5)return casting(s);
  vec2 soft=softness(s);
  return vec2(.88*disc((s.z-${f(LOW)})/soft.y)*disc((${f(HIGH)}-s.z)/soft.y)*disc((${f(WIDE)}-abs(s.x))/soft.x),0.);
}
`;
