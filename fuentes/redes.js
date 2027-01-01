// Las redes de seguridad: malla de hilo entre dos cuerdas que ceden un poco
// de poste a poste. Con GPU, el hilo no es una textura ni son triángulos: cada
// píxel calcula cuánto de él tapa la malla, así que a lo lejos se funde en un
// velo en vez de titilar. La sombra sobre la nieve usa la misma cuenta.
// En móvil, calidad baja y por CPU siguen la cinta y la lámina de balizas.js.
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  OneFactor,
  ShaderMaterial,
  SrcColorFactor,
  ZeroFactor,
} from 'three';
import { Model } from './mallas.js';
import { darkened, lightUniforms, receiveSun, sunMap } from './sombras.js';

// En metros. Alturas de las dos cuerdas, su grueso, el del hilo y el cuadro.
export const NET = { low: 0.16, high: 1.36, rope: 0.012, thread: 0.005, pitch: 0.05 };
// Lo que cede cada cuerda a mitad de tramo y lo que se abomba el paño.
const DROOP = [0.02, 0.065],
  BELLY = 0.055;
// La lámina sobresale de las cuerdas para que quepa su borde suavizado.
const MARGIN = 0.06;
const COLUMNS = 8;
// Cuánto engorda el hilo a partir de 75 m.
const STOUT = 2.1;
// Hasta dónde se ve el hilo, lo mismo que la lámina de siempre, y hasta dónde
// da sombra. Más allá queda la cinta de balizas.js.
export const REACH = 231;
const SHADE = 72;

const share = (v) => Math.min(1, Math.max(0, (v - NET.low) / (NET.high - NET.low)));
// Caída a una parte t del tramo, para el hilo que en los postes está a v.
export const droop = (t, v) => 4 * t * (1 - t) * (DROOP[0] + (DROOP[1] - DROOP[0]) * share(v));

export function panel() {
  const m = new Model(),
    rows = [NET.low - MARGIN, (NET.low + NET.high) / 2, NET.high + MARGIN];
  for (const v of rows)
    for (let i = 0; i <= COLUMNS; i++) {
      const t = i / COLUMNS;
      const x = v > NET.low && v < NET.high ? BELLY * Math.sin(Math.PI * t) : 0;
      m.v.push(x, v - droop(t, v), -t, t, v, 0, 0);
    }
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < COLUMNS; i++) {
      const k = j * (COLUMNS + 1) + i;
      m.quad(k, k + 1, k + COLUMNS + 2, k + COLUMNS + 1);
    }
  return m;
}

const f = (x) => x.toFixed(4);
// q: metros a lo largo del tramo y altura. w: lo que abarca un píxel, o la
// penumbra. fat: cuánto engorda el hilo al mirarlo de lado.
const weave = `
float between(float x,float a,float b,float w){
  return clamp((min(x,b)-max(x-w,a))/w,0.,1.);
}
// Parte que tapan las líneas de una rejilla en un tramo de anchura w.
float strands(float x,float fat,float w){
  float h=min(${f(NET.thread / NET.pitch / 2)}*fat,.5);
  w=max(w/${f(NET.pitch)},.0001);
  vec2 e=x/${f(NET.pitch)}+vec2(.5,-.5)*w+h;
  vec2 area=floor(e)*2.*h+min(fract(e),vec2(2.*h));
  return clamp((area.x-area.y)/w,0.,1.);
}
// Lo que tapa el hilo y lo que tapan las cuerdas.
vec2 netting(vec2 q,vec2 w,vec2 fat){
  w=max(w,vec2(.0002));
  float top=q.y+.5*w.y,r=${f(NET.rope)}*fat.y;
  float mesh=1.-(1.-strands(q.x,fat.x,w.x))*(1.-strands(q.y-${f(NET.low)},fat.y,w.y));
  float ropes=between(top,${f(NET.low)}-r,${f(NET.low)}+r,w.y)+between(top,${f(NET.high)}-r,${f(NET.high)}+r,w.y);
  return vec2(mesh*between(top,${f(NET.low)},${f(NET.high)},w.y),min(1.,ropes));
}
// Visto de lado, un hilo redondo conserva su grueso y la malla se cierra.
vec2 fatten(vec3 ray,vec3 along){
  vec3 n=normalize(vec3(-along.z,0.,along.x));
  float face=max(.16,abs(dot(ray,n)));
  vec3 e=normalize(along);
  return vec2(length(ray.xz),length(ray-e*dot(ray,e)))/face;
}
`;

const threads = {
  vertexShader: `
    attribute vec4 paint, site, axes, pitch;
    varying vec3 siteWorld;
    varying vec3 along;
    varying vec3 strand;
    void main(){
      vec2 foot=position.xz;
      vec3 p=site.xyz+vec3(dot(axes.xz,foot),dot(pitch.xy,position.yz),dot(axes.yw,foot));
      siteWorld=p-cameraPosition;
      along=vec3(axes.z,pitch.y,axes.w);
      // El tramo lleva un número entero de cuadros.
      strand=vec3(paint.x*${f(NET.pitch)}*floor(length(axes.zw)/${f(NET.pitch)}+.5),paint.y,pitch.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
  fragmentShader:
    receiveSun +
    weave +
    `
    varying vec3 along;
    varying vec3 strand;
    void main(){
      float d=length(siteWorld);
      vec3 ray=siteWorld/max(.01,d);
      vec2 dx=dFdx(strand.xy),dy=dFdy(strand.xy);
      vec2 w=1.1*sqrt(dx*dx+dy*dy);
      // De lejos y de frente un hilo real apenas se ve, y la red avisa de un
      // peligro: se engruesa poco a poco, como los palos de las puertas.
      vec2 fat=fatten(ray,along)*mix(1.,${f(STOUT)},smoothstep(18.,75.,d));
      vec2 part=netting(strand.xy,w,fat);
      part.x*=1.-smoothstep(${f(0.8 * REACH)},${f(REACH)},d);
      float cover=1.-(1.-part.x)*(1.-part.y);
      if(cover<.004)discard;
      vec3 p=siteWorld+cameraPosition;
      // Un hilo es redondo: cuenta cuánto de su lado con sol se ve.
      float facing=.24+.62*(.5-.5*dot(ray,sun));
      vec3 gain=vec3(.587,.645,.702)+(.468*facing+.117)*siteLight(p,sun,1.)*sunlight;
      // El canto de abajo de las cuerdas queda en sombra.
      float off=(strand.y<.76?strand.y-${f(NET.low)}:strand.y-${f(NET.high)})/(${f(NET.rope)}*fat.y);
      float curve=mix(1.,.86+.2*clamp(off,-1.,1.),part.y*(1.-smoothstep(.004,.014,w.y)));
      vec3 color=mix(vec3(.91,.282,.075),vec3(.93,.31,.10),part.y)*curve*sqrt(gain);
      gl_FragColor=vec4(mix(color,airTint(ray),min(.78,strand.z*mist)),cover);
    }`,
};

const footprint = {
  vertexShader: `
    attribute vec4 fall;
    varying vec4 trace;
    varying vec3 local;
    void main(){
      trace=fall;
      local=position-cameraPosition;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
  fragmentShader:
    sunMap +
    darkened +
    weave +
    `
    varying vec4 trace;
    varying vec3 local;
    void main(){
      // El sol mide medio grado: el hilo de arriba, más lejos de la nieve, se
      // deshace antes que el de abajo.
      vec3 along=vec3(cos(trace.w),0.,sin(trace.w));
      vec2 fat=fatten(sun,along);
      vec2 dx=dFdx(trace.xy),dy=dFdy(trace.xy);
      vec2 w=sqrt(1.2*(dx*dx+dy*dy)+square(.0093*trace.z)*fat*fat);
      vec2 part=netting(trace.xy,w,fat);
      float hidden=(1.-(1.-part.x)*(1.-part.y))*(1.-.93*cloudiness);
      hidden*=(1.-smoothstep(9.,14.,trace.z))*(1.-smoothstep(${f(0.72 * SHADE)},${f(SHADE)},length(local)));
      if(hidden<.003)discard;
      vec3 p=local+cameraPosition;
      float lit=directAt(p.xz-.25)*cloudSun(p)*(1.-max(stationShade(p,.00006),bodyShade(p,.000025)));
      gl_FragColor=vec4(darkened(p,lit,vec2(hidden,0.)),1.);
    }`,
};

// La sombra de un tramo sobre la nieve, con la malla que la proyecta: por
// cada vértice, metros a lo largo, altura, recorrido del sol y rumbo.
const STRIDE = 7,
  ROWS = 9,
  SLOTS = 48;
export const CELL = { vertices: ROWS * (COLUMNS + 1), indices: 6 * COLUMNS * (ROWS - 1) };
export function* shadow(ground, sun, a, b, out = new Float32Array(STRIDE * CELL.vertices)) {
  const span = Math.hypot(b.x - a.x, b.z - a.z),
    length = NET.pitch * Math.round(span / NET.pitch),
    way = Math.atan2(b.z - a.z, b.x - a.x);
  const ya = ground(a.x, a.z),
    yb = ground(b.x, b.z);
  let k = 0;
  for (let j = 0; j < ROWS; j++) {
    const v = NET.low - MARGIN + ((NET.high - NET.low + 2 * MARGIN) * j) / (ROWS - 1);
    for (let i = 0; i <= COLUMNS; i++) {
      const t = i / COLUMNS,
        x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t,
        y = ya + (yb - ya) * t + v - droop(t, v);
      const above = (s) => y - sun.y * s - ground(x - sun.x * s, z - sun.z * s);
      // Donde el rayo toca la nieve. Un hilo ya enterrado se queda en ella.
      let lo = 0,
        hi = 0;
      while (hi < 14.4 && above(hi) > 0) {
        lo = hi;
        hi += 0.6;
      }
      for (let n = 0; n < 6 && hi > lo; n++) {
        const mid = (lo + hi) / 2;
        if (above(mid) > 0) lo = mid;
        else hi = mid;
      }
      const u = x - sun.x * hi,
        w = z - sun.z * hi;
      out.set([u, ground(u, w) + 0.02, w, t * length, v, hi, way], k);
      k += STRIDE;
    }
    yield;
  }
  return out;
}

export class Nets {
  constructor(render, dem, batches) {
    this.dem = dem;
    this.batches = batches;
    this.sun = render.u.sun.value;
    const uniforms = lightUniforms(render.u);
    this.material = new ShaderMaterial({
      ...threads,
      uniforms,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
    });
    // Desde el principio en la escena, para que se enlace con los demás.
    this.sheets = batches.use(
      'redHilo',
      () => Object.assign(panel(), { own: this.material, printed: true }),
      142,
      false
    );
    const data = new Float32Array(SLOTS * CELL.vertices * STRIDE),
      index = new Uint16Array(SLOTS * CELL.indices),
      geometry = new BufferGeometry(),
      stream = (this.stream = new InterleavedBuffer(data, STRIDE));
    stream.onUpload(() => stream.clearUpdateRanges());
    for (let s = 0, k = 0; s < SLOTS; s++)
      for (let j = 0; j < ROWS - 1; j++)
        for (let i = 0; i < COLUMNS; i++) {
          const p = s * CELL.vertices + j * (COLUMNS + 1) + i,
            q = p + COLUMNS + 1;
          for (const n of [p, p + 1, q + 1, p, q + 1, q]) index[k++] = n;
        }
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.setAttribute('position', new InterleavedBufferAttribute(stream, 3, 0));
    geometry.setAttribute('fall', new InterleavedBufferAttribute(stream, 4, 3));
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        ...footprint,
        uniforms,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        forceSinglePass: true,
        // Multiplica la nieve, como la sombra de las puertas.
        blending: CustomBlending,
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      })
    );
    this.mesh.frustumCulled = this.mesh.matrixAutoUpdate = this.mesh.visible = false;
    // Antes que los hilos: la sombra está en la nieve, detrás de ellos.
    this.mesh.renderOrder = -1;
    batches.scene.add(this.mesh);
    this.slots = new Array(SLOTS).fill(null);
    this.near = new Map();
    this.last = this.sun.clone();
  }
  begin() {
    for (const o of this.near.values()) o.used = false;
  }
  add(w, a, b, y, dy, d) {
    // Ningún paño cuelga igual ni hacia el mismo lado.
    const own = Math.sin(a.x * 12.9898 + a.z * 78.233);
    this.sheets.add(
      a.x,
      y,
      a.z,
      a.spanYaw,
      Math.sign(own) * (0.35 + 0.65 * Math.abs(own)),
      1,
      a.span,
      dy,
      1,
      d
    );
    if (d > SHADE || w.state.style !== 1) return;
    let o = this.near.get(a);
    if (!o) this.near.set(a, (o = { a, b }));
    o.used = true;
    o.d = d;
  }
  finish() {
    for (const [a, o] of this.near)
      if (!o.used) {
        this.near.delete(a);
        if (o.slot >= 0) this.free(o);
      }
    // Si no caben todas, se quedan las más próximas.
    for (const o of [...this.near.values()].sort((p, q) => p.d - q.d)) {
      if (o.slot >= 0) continue;
      let slot = this.slots.indexOf(null);
      if (slot < 0) {
        const far = this.slots.reduce((p, q) => (p.d > q.d ? p : q));
        if (far.d <= o.d) break;
        slot = far.slot;
        this.free(far);
      }
      o.slot = slot;
      this.slots[slot] = o;
      o.stale = true;
    }
    this.mesh.visible = this.near.size > 0;
  }
  free(o) {
    this.slots[o.slot] = null;
    // Sin área no se dibuja nada.
    this.write(o.slot, new Float32Array(STRIDE * CELL.vertices));
    o.slot = -1;
    o.task = null;
  }
  write(slot, data) {
    const first = slot * CELL.vertices * STRIDE;
    this.stream.array.set(data, first);
    this.stream.addUpdateRange(first, data.length);
    this.stream.needsUpdate = true;
  }
  hide() {
    this.begin();
    this.finish();
  }
  // Las sombras cambian con la hora y con el relieve. Se rehacen a ratos y,
  // mientras tanto, queda la anterior.
  work(w, limit) {
    if (this.revision !== w.revision || !this.last.equals(this.sun)) {
      this.revision = w.revision;
      this.last.copy(this.sun);
      for (const o of this.near.values()) o.stale = true;
    }
    const end = performance.now() + limit;
    for (const o of this.slots) {
      if (!o || !(o.stale || o.task)) continue;
      if (o.stale) {
        o.task = shadow((x, z) => this.dem.get(x, z), this.last.clone(), o.a, o.b);
        o.stale = false;
      }
      while (performance.now() < end) {
        const { done, value } = o.task.next();
        if (!done) continue;
        this.write(o.slot, value);
        o.task = null;
        break;
      }
      if (o.task) return;
    }
  }
}
