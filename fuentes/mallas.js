// Geometría local para lotes de objetos repetidos. +Y vertical y -Z hacia
// delante. Se comparten posiciones, colores y caras entre WebGL y WebAssembly.
import {
  BufferAttribute,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Scene,
  DoubleSide,
  OrthographicCamera,
  Frustum,
  Euler,
  Quaternion,
  Matrix4,
  Vector3,
  WebGLRenderTarget,
  DepthTexture,
  LinearFilter,
  LessEqualCompare,
  NearestFilter,
  RedFormat,
  UnsignedIntType,
} from 'three';
import { RiderRig } from './articulacion.js';
import { articulatedShadow, receiveSun, lightUniforms, lightSkier } from './sombras.js';
import { reflection, station, vegetation } from './acabados.js';
import { stride } from './reposapies.js';

export const iron = 0x465465,
  steel = 0x89949c,
  carbon = 0x172534,
  glaze = 0x26485b,
  ice = 0xeaf4fe,
  ember = 0xe94c1c,
  stripe = 0xff8024,
  wood = 0x915c35;
export const seeded = (x) => () => ((x = (Math.imul(x, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const tau = Math.PI * 2;
// paint.w contiene dos unidades por material más la fracción de nieve.
// Los valores negativos siguen reservados para rótulos y coníferas.
export const SURFACE = Object.freeze({
  matte: 0,
  wood: 1,
  stone: 2,
  glass: 3,
  litGlass: 4,
  metal: 5,
  slate: 6,
  enamel: 7,
  vinyl: 8,
  bark: 9,
  pine: 10,
  shell: 11,
  rope: 12,
  smoked: 13,
  schist: 14,
});
const finishFor = (col) =>
  col === 0x263139
    ? SURFACE.rope
    : col === 0x284440
      ? SURFACE.shell
      : col === steel || col === iron
        ? SURFACE.metal
        : col === glaze
          ? SURFACE.glass
          : col === wood
            ? SURFACE.wood
            : col === ice
              ? SURFACE.enamel
              : SURFACE.matte;
export class Model {
  constructor() {
    this.v = [];
    this.i = [];
  }
  pt(x, y, z, c, l = 1, snow = 0, finish = finishFor(c)) {
    const k = this.v.length / 7;
    this.v.push(
      x,
      y,
      z,
      ((c >> 16) * l) / 255,
      (((c >> 8) & 255) * l) / 255,
      ((c & 255) * (0.85 * l + 0.15)) / 255,
      2 * finish + snow
    );
    return k;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  face(a, b, c, d, col, light = 1, snow = 0, finish) {
    const q = this.pt(...a, col, light, snow, finish);
    this.pt(...b, col, light, snow, finish);
    this.pt(...c, col, light, snow, finish);
    if (d) {
      this.pt(...d, col, light, snow, finish);
      this.quad(q, q + 1, q + 2, q + 3);
    } else this.tri(q, q + 1, q + 2);
  }
  // Cuadrilátero texturado, en orden superior izquierdo, superior derecho,
  // inferior derecho e inferior izquierdo. Las coordenadas están en píxeles.
  print(a, b, c, d, [u, v, w, h], l = 1, tree = false) {
    this.printed = true;
    const i = this.v.length / 7,
      f = tree ? -2 : -1;
    this.v.push(...a, u, v, l, f, ...b, u + w, v, l, f, ...c, u + w, v + h, l, f, ...d, u, v + h, l, f);
    this.quad(i, i + 1, i + 2, i + 3);
  }
  // Prismas. La tapa admite una capa de nieve independiente del material.
  box(x, y, z, w, h, d, col, lit = 1, snow = 0, finish) {
    const a = x - w / 2,
      b = x + w / 2,
      i = y - h / 2,
      j = y + h / 2,
      k = z - d / 2,
      l = z + d / 2;
    this.face([a, i, l], [b, i, l], [b, j, l], [a, j, l], col, 0.98 * lit, 0, finish);
    this.face([a, i, k], [a, i, l], [a, j, l], [a, j, k], col, 0.94 * lit, 0, finish);
    this.face([b, i, l], [b, i, k], [b, j, k], [b, j, l], col, 0.94 * lit, 0, finish);
    this.face([a, i, k], [b, i, k], [b, j, k], [a, j, k], col, 0.98 * lit, 0, finish);
    this.face([a, j, k], [a, j, l], [b, j, l], [b, j, k], col, 1.02 * lit, snow, finish);
    this.face([b, i, k], [b, i, l], [a, i, l], [a, i, k], col, 0.76 * lit, 0, finish);
  }
  // Barra de radios independientes con remate en los extremos.
  bar(a, b, r, c, steps = 6, end = r, cap = true) {
    let x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2];
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    const f = Math.hypot(x, z);
    const u = f > 0.0001 ? z / f : 1,
      w = f > 0.0001 ? -x / f : 0;
    const k = this.v.length / 7;
    for (let i = 0; i < steps; i++) {
      const cs = Math.cos((i * tau) / steps),
        sn = Math.sin((i * tau) / steps);
      const p = u * cs + y * w * sn,
        q = (z * u - x * w) * sn,
        t = w * cs - y * u * sn;
      const shade = 0.945 + 0.072 * q;
      this.pt(a[0] + p * r, a[1] + q * r, a[2] + t * r, c, shade * 0.92);
      this.pt(b[0] + p * end, b[1] + q * end, b[2] + t * end, c, shade);
      const j = k + 2 * i,
        o = k + 2 * ((i + 1) % steps);
      this.quad(j, j + 1, o + 1, o);
      if (cap && i > 0 && i < steps - 1) {
        this.tri(k, j, o);
        this.tri(k + 1, o + 1, j + 1);
      }
    }
  }
  freeze() {
    if (this.v.length > 7 * 16384 || this.i.length > 7 * 16384 || this.i.length === 0)
      throw Error('Malla de paisaje fuera de rango');
    this.data = this.v instanceof Float32Array ? this.v : new Float32Array(this.v);
    this.index = this.i instanceof Uint16Array ? this.i : new Uint16Array(this.i);
    this.n = this.data.length / 7;
    this.j = this.index.length;
    this.v = this.i = null;
    return this;
  }
}

const setup = `
 attribute vec4 paint, site, axes, pitch;
 #ifdef STRIDE
 ${stride}
 #endif
 // Coseno e inclinación de una silla. Con las piernas en marcha (Group.legs)
 // esos huecos llevan los pies y la inclinación sale del propio giro.
 vec2 tilt(){
  #ifdef STRIDE
  if(site.w>=2.){
    float depth=length(axes.zw),s=pitch.w*depth;
    return vec2(sqrt(1.-s*s),-s*depth);
  }
  #endif
  return pitch.xy;
 }
 // El cuaternión incluye la talla. El color y la sombra giran en el
 // mismo plano de nieve que las botas de la postura articulada.
 vec3 skierFrame(vec3 p){
   vec3 q=axes.xyz;
   return p*(axes.w*axes.w-dot(q,q))+2.*(q*dot(q,p)+axes.w*cross(q,p));
 }
 vec3 place(){
  #ifdef STRIDE
  if(site.w>=2.){
    vec3 p=position;
    if(paint.w>=32.)stride(p,paint.w,vec2(site.w-2.,pitch.x),pitch.yz);
    vec2 t=tilt();
    vec2 at=vec2(p.x,pitch.w*p.y+t.x*p.z);
    return site.xyz+vec3(dot(axes.xz,at),dot(t,p.yz),dot(axes.yw,at));
  }
  #endif
  vec2 foot=position.xz;
  float height=position.y;
  if(pitch.w!=0.){
    if(site.w<0.){
      // Separación, cuña y avance de cada tabla hasta la rodilla. Las puntas
      // de los bastones quedan fuera de la franja de las botas.
      vec3 flex=smoothstep(vec3(.34,.58,.94),vec3(.62,.95,1.56),vec3(height));
      float leg=sign(foot.x)*(1.-flex.y)*(1.-step(.26,abs(foot.x)));
      foot+=leg*vec2(pitch.x-.144+pitch.y*foot.y,-pitch.z);
      float motion=floor((abs(site.w)-1.)*.5);
      float lower=-site.w-1.-2.*motion;
      float pole=step(.49,abs(position.x))*(1.-flex.x);
      foot.x+=(pitch.w-2.)*(dot(flex,vec3(.57,.43,.06))+pole);
      foot.y+=.20*pole*motion/32.;
      height+=.21*pole*motion/32.;
      foot.y+=dot(flex,vec3(-.09,.106,-.215)+lower*vec3(-.16,.295,-.19));
      height-=lower*dot(flex,vec3(.085,.14,.17));
      return site.xyz+skierFrame(vec3(foot.x,height,foot.y));
    }else foot.y=dot(pitch.wx,position.yz);
  }
  return site.xyz+vec3(dot(axes.xz,foot),dot(pitch.xy,vec2(height,position.z)),dot(axes.yw,foot));
 }
`;
const vert =
  setup +
  `
 uniform float snow;
 varying vec3 rgb;
 varying vec3 siteWorld;
 varying vec3 smoothN;
 varying vec2 faceUV;
 varying vec3 coating;
 void main(){
  vec3 p=place();
  siteWorld=p-cameraPosition;
  float finish=paint.a>=32.?0.:paint.a;
  bool actor=site.w<0.||site.w>=2.;
  rgb=paint.rgb*(actor?1.:site.w);
  float kind=floor(.5*finish+.001);
  coating=vec3(kind,snow*clamp(finish-kind*2.,0.,1.),pitch.z);
  if(actor)coating.z=length(site.xyz-cameraPosition)*.000173;
  vec2 slope=tilt();
  vec3 x=vec3(axes.x,0.,axes.y),y=vec3(0.,slope.x,0.),z=vec3(axes.z,slope.y,axes.w);
  if(site.w<0.){
    smoothN=skierFrame(normal);
  }else{
    if(pitch.w!=0.){y.xz=axes.zw*pitch.w;z.xz*=slope.x;}
    smoothN=cross(y,z)*normal.x+cross(z,x)*normal.y+cross(x,y)*normal.z;
  }
  faceUV=position.xz;
  if(kind==12.){
    faceUV=vec2(position.z*length(z),position.x*axes.x+position.y*axes.y);
  }else if(kind==9.)faceUV=vec2(position.x*.954-position.z*.743,position.y);
  else if(dot(normal.xz,normal.xz)>.43){
    vec2 side=normalize(vec2(normal.z,-normal.x));
    faceUV=vec2(dot(position.xz,side),-position.y);
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const frag = receiveSun + reflection + station;
const printed =
  setup +
  `
 varying vec2 coord;
 varying vec3 ink;
 varying vec3 siteWorld,origin;
 void main(){
   coord=paint.xy/2048.;
   ink=vec3(site.w*paint.z,pitch.z,paint.w);
   vec3 p=place();
   origin=site.xyz;
   siteWorld=p-cameraPosition;
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
const printColor = receiveSun + vegetation;
const anchor = new Vector3(),
  side = new Vector3(),
  up = new Vector3();

// Proyectar los tres semiejes de una caja conservadora en cada plano de
// recorte. Coincide con place(), incluidos el giro de las sillas y la
// inclinación del cable. El margen absorbe redondeos en coordenadas 3D.
export function intersectsInstance(a, i, bounds, planes) {
  const { x, y, z } = bounds;
  const depth = a[i + 11] ? Math.abs(a[i + 11]) * y + Math.abs(a[i + 8]) * z : z;
  // El mismo radio que Skiers.move cubre cualquier giro de las tablas y las
  // piernas que se apartan en una silla.
  const rider = a[i + 3] < 0 || a[i + 3] >= 2;
  const dx = rider ? 2.4 : Math.abs(a[i + 4]) * x + Math.abs(a[i + 6]) * depth;
  const dy = rider ? 2.4 : Math.abs(a[i + 8]) * y + Math.abs(a[i + 9]) * z;
  const dz = rider ? 2.4 : Math.abs(a[i + 5]) * x + Math.abs(a[i + 7]) * depth;
  for (let j = 0; j < 6; j++) {
    const plane = planes[j],
      n = plane.normal;
    const center = n.x * a[i] + n.y * a[i + 1] + n.z * a[i + 2] + plane.constant;
    const radius = Math.abs(n.x) * dx + Math.abs(n.y) * dy + Math.abs(n.z) * dz;
    if (center + radius < -0.08) return false;
  }
  return true;
}

function geometry(data, index) {
  const g = new InstancedBufferGeometry(),
    d = new InterleavedBuffer(data, 7);
  g.setIndex(new BufferAttribute(index, 1));
  g.setAttribute('position', new InterleavedBufferAttribute(d, 3, 0));
  g.setAttribute('paint', new InterleavedBufferAttribute(d, 4, 3));
  return g;
}

function extent(g) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  return min.clone().negate().max(max);
}

// El hilo auxiliar usa los mismos atributos y el mismo cálculo de normales
// que una pieza construida en la escena. El contexto WebGL se queda aquí.
export function staticAttributes(v, i) {
  const g = geometry(v, i);
  g.computeVertexNormals();
  return { normals: g.getAttribute('normal').array, extent: extent(g) };
}

class Group {
  constructor(model, world, limit, shaded) {
    this.model = model.freeze();
    this.shaded = shaded;
    this.used = 0;
    this.capacity = limit;
    this.arr = new Float32Array(12 * limit);
    if (!world.gpu) return;
    if (model.deformed) {
      // Un único deportista por plaza. Su lote ya actualiza la parte
      // flexible y las matrices de las prendas al resolver la postura.
      this.mesh = model.mesh;
      model.enableMaterials();
      const rig = (model.rigging = new RiderRig(model));
      lightSkier(this.mesh, world.render.u, true, rig);
      rig.shadow = articulatedShadow(rig);
      this.clothing = this.mesh.material;
      world.actors.push(this);
    } else {
      const g = geometry(model.data, model.index);
      if (shaded) this.extent = model.extent ?? extent(g);
      if (model.normals) g.setAttribute('normal', new BufferAttribute(model.normals, 3));
      else if (!model.printed) g.computeVertexNormals();
      // Las redes traen su propio programa (redes.js).
      this.mesh = new Mesh(
        g,
        model.own ?? (model.printed ? world.print : model.cable ? world.wire : world.material)
      );
      this.attach();
    }
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
    if (shaded) this.mesh.layers.enable(2);
    world.scene.add(this.mesh);
  }
  attach() {
    const d = (this.stream = new InstancedInterleavedBuffer(this.arr, 12, 1));
    d.setUsage(DynamicDrawUsage);
    for (const [i, n] of ['site', 'axes', 'pitch'].entries())
      this.mesh.geometry.setAttribute(n, new InterleavedBufferAttribute(d, 4, i * 4));
  }
  add(x, y, z, yaw = 0, w = 1, h = 1, length = 1, dy = 0, light = 1, dist = 0) {
    if (this.used >= this.capacity) {
      this.capacity *= 2;
      const arr = new Float32Array(12 * this.capacity);
      arr.set(this.arr);
      this.arr = arr;
      if (this.mesh) {
        this.mesh.geometry.dispose();
        this.attach();
      }
    }
    const i = this.used++ * 12,
      a = this.arr,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
    a[i + 3] = light;
    a[i + 4] = c * w;
    a[i + 5] = s * w;
    a[i + 6] = -s * length;
    a[i + 7] = c * length;
    a[i + 8] = h;
    a[i + 9] = -dy;
    a[i + 10] = Math.min(0.62, dist * 0.000173);
    a[i + 11] = 0;
  }
  // Giro de un cuerpo rígido alrededor del eje transversal de su anclaje.
  hinge(x, y, z, yaw, angle, dist, width = 1, depth = 1) {
    this.add(x, y, z, yaw, width, 1, depth, 0, 1, dist);
    const i = 12 * (this.used - 1),
      sn = Math.sin(angle);
    this.arr[i + 8] = Math.cos(angle);
    this.arr[i + 9] = -sn * depth;
    this.arr[i + 11] = sn / depth;
  }
  // Pies del último pasajero añadido con `hinge` (chairLegs, visitantes.js).
  // Ocupan la luz, siempre uno en una silla, la inclinación y la bruma, que el
  // programa deduce de los demás valores.
  legs(feet) {
    const i = 12 * (this.used - 1);
    this.arr[i + 3] = 2 + feet[0];
    for (let k = 1; k < 4; k++) this.arr[i + 7 + k] = feet[k];
  }
  // Los doce valores de una instancia bastan para girar ambos esquís en
  // el plano inclinado y conservar la posición de cada bota durante el freno.
  skier(x, y, z, yaw, size, slope, d, turn, lower, pose = null, cross = 0, motion = 0) {
    // Los intervalos de dos unidades dejan espacio para la flexión [0,1.22].
    // Treinta y dos pasos sitúan la punta del bastón a menos de 4 mm en altura.
    const state = -1 - lower - 2 * Math.round(32 * motion);
    this.add(x, y, z, 0, 1, 1, 1, 0, state, d);
    const angles = (this.angles ??= new Euler());
    const frame = (this.rotation ??= new Quaternion());
    const skid = (this.skid ??= new Quaternion());
    const pitch = Math.atan(slope),
      roll = Math.atan(cross * Math.cos(pitch));
    const angle = pose?.skiAngle ?? 0;
    frame.setFromEuler(angles.set(pitch, angle - yaw, roll, 'YXZ'));
    frame.multiply(skid.set(0, -Math.sin(angle / 2), 0, Math.cos(angle / 2)));
    const i = 12 * (this.used - 1);
    frame.toArray(this.arr, i + 4);
    if (size !== 1) for (let j = 4; j < 8; j++) this.arr[i + j] *= Math.sqrt(size);
    this.arr[i + 8] = pose?.stance ?? 0.144;
    this.arr[i + 9] = pose?.wedge ?? 0;
    this.arr[i + 10] = pose?.lead ?? 0;
    this.arr[i + 11] = 2 + turn;
  }
  finish() {
    if (!this.mesh) return;
    this.mesh.visible = this.used > 0;
    if (!this.used || this.model.deformed) return;
    this.mesh.geometry.instanceCount = this.used;
    this.useData(this.arr, this.used);
  }
  useData(data, count) {
    this.stream.array = data;
    this.stream.clearUpdateRanges();
    this.stream.addUpdateRange(0, count * 12);
    this.stream.needsUpdate = true;
  }
  select(planes, dense) {
    const { used, arr, extent } = this;
    // Para los lotes sencillos basta recortar el final. No se envían
    // transformaciones nuevas para ahorrar unos pocos triángulos.
    if (!dense) {
      let n = used;
      while (n && !intersectsInstance(arr, 12 * (n - 1), extent, planes)) n--;
      return n;
    }
    let count = 0,
      packed = false;
    for (let i = 0; i < used; i++) {
      if (!intersectsInstance(arr, 12 * i, extent, planes)) continue;
      if (i !== count) {
        if (!packed) {
          if (this.filtered?.length !== arr.length) this.filtered = new Float32Array(arr.length);
          this.filtered.set(arr.subarray(0, 12 * count));
          packed = true;
        }
        for (let k = 0; k < 12; k++) this.filtered[12 * count + k] = arr[12 * i + k];
      }
      count++;
    }
    if (packed) this.useData(this.filtered, count);
    return count;
  }
}

export class Batches {
  constructor(render) {
    this.groups = new Map();
    this.actors = [];
    this.render = render;
    this.gpu = render.gpu;
    this.stats = {};
    if (this.gpu) {
      const uniforms = { snow: { value: 1 }, designs: { value: null }, ...lightUniforms(render.u) };
      // Los rótulos comparten la colocación, pero no llevan a nadie sentado.
      const defines = { STRIDE: 1 };
      this.material = new ShaderMaterial({
        defines,
        vertexShader: vert,
        fragmentShader: frag,
        side: DoubleSide,
        uniforms,
      });
      // El diámetro lejano puede ser menor que un píxel. Proyectar los
      // dos extremos y cubrir sólo la fracción de cada píxel atravesada.
      // Se conserva la profundidad de cada vano, también en las curvas.
      this.wire = new ShaderMaterial({
        uniforms: { ...uniforms, pixel: render.u.screenPixel },
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
        vertexShader: `
          attribute vec4 site, axes, pitch;
          uniform vec2 pixel;
          varying vec2 profile;
          varying float fog;
          void main(){
            vec4 a=projectionMatrix*viewMatrix*vec4(site.xyz,1.);
            vec4 dir=projectionMatrix*viewMatrix*vec4(axes.z,pitch.y,axes.w,0.);
            vec4 p=a+position.z*dir;
            vec2 line=(a.xy*dir.w-dir.xy*a.w)/pixel;
            vec2 normal=vec2(-line.y,line.x)*inversesqrt(max(dot(line,line),1.e-10));
            float radius=.25*projectionMatrix[1][1]*length(axes.xy)/(pixel.y*max(.1,p.w));
            float side=position.x*(radius+.75);
            profile=vec2(side*p.w,radius);
            fog=pitch.z;
            p.xy+=2.*pixel*p.w*normal*side;
            gl_Position=p;
          }`,
        fragmentShader: `
          uniform vec3 haze;
          uniform float mist;
          varying vec2 profile;
          varying float fog;
          void main(){
            float d=abs(profile.x*gl_FragCoord.w);
            float r=profile.y;
            float coverage=clamp(r+.5-d,0.,min(1.,2.*r));
            gl_FragColor=vec4(mix(vec3(.107,.145,.16),haze,min(.66,fog*mist)),coverage);
          }`,
      });
      this.print = new ShaderMaterial({
        vertexShader: printed,
        fragmentShader: printColor,
        side: DoubleSide,
        uniforms,
      });
      this.scene = new Scene();
      this.clipped = [];
      this.frustum = new Frustum();
      this.vp = new Matrix4();
      this.shade = new ShaderMaterial({
        defines,
        vertexShader:
          setup +
          'varying vec3 sampleAt;void main(){sampleAt=vec3(paint.xy/2048.,paint.w);gl_Position=projectionMatrix*viewMatrix*vec4(place(),1.);}',
        fragmentShader:
          'uniform sampler2D designs; varying vec3 sampleAt;void main(){if(sampleAt.z<0. && texture2D(designs,sampleAt.xy).a<.45)discard;gl_FragColor=vec4(1.);}',
        uniforms,
        colorWrite: false,
        side: DoubleSide,
      });
      this.shadowCam = new OrthographicCamera(-84, 84, 84, -84, 0.2, 520);
      this.shadowCam.layers.set(2);
    } else {
      this.instances = new Float32Array(render.api.memory.buffer, render.api.transforms(), 12 * 2048);
    }
  }
  use(key, builder, count = 12, shaded = true, animated = false) {
    let layer = this.groups.get(key);
    if (!layer) {
      layer = new Group(builder(), this, count, shaded);
      layer.animated = animated;
      this.groups.set(key, layer);
    }
    return layer;
  }
  // Una pieza que sólo da sombra: lo que se ve lo dibuja otro programa.
  cast(key, builder, count = 12) {
    const layer = this.use(key, builder, count);
    layer.mesh?.layers.set(2);
    return layer;
  }
  clear(moving = false) {
    this.hero = null;
    for (const l of this.groups.values()) if (!moving || l.animated) l.used = 0;
  }
  finish(moving = false) {
    let instances = 0,
      triangles = 0,
      groups = 0;
    for (const l of this.groups.values()) {
      if (!moving || l.animated) l.finish();
      if (!l.used) continue;
      instances += l.used;
      triangles += (l.used * l.model.j) / 3;
      groups++;
    }
    this.stats = { instances, triangles, groups };
  }
  // Sombras de proximidad. La cámara de luz avanza en pasos de un texel
  // para que los perfiles del cable, los asientos y las ramas no parpadeen.
  shadow(camera, enabled, high, explore = false) {
    const u = this.render.u;
    u.hasShade.value = enabled;
    if (!enabled) {
      this.shadowStats = null;
      if (this.target && this.render.race && this.render.quality === 'baja') {
        this.target.dispose();
        this.target = null;
        u.sceneryDepth.value = this.render.blankShadow ?? null;
      }
      return;
    }
    const dim = high ? 2048 : explore && !this.render.compact ? 1536 : 1024;
    if (!this.target || this.target.width !== dim) {
      this.target?.dispose();
      const target = (this.target = new WebGLRenderTarget(dim, dim, {
        // Sólo se lee la profundidad de este mapa.
        format: RedFormat,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
        depthBuffer: true,
      }));
      const t = new DepthTexture(dim, dim, UnsignedIntType);
      t.minFilter = t.magFilter = LinearFilter;
      t.compareFunction = LessEqualCompare;
      target.depthTexture = t;
      u.sceneryDepth.value = t;
      u.shadePixel.value = 1 / dim;
    }
    const light = this.shadowCam;
    const sun = u.sun.value;
    side.set(0, 1, 0).cross(sun).normalize();
    up.crossVectors(sun, side);
    const radius = explore ? Math.min(83, Math.max(43, this.render.resort.clearance * 1.25)) : 69;
    const snapped = explore ? Math.ceil(radius / 4) * 4 : radius;
    if (light.right !== snapped) {
      light.left = light.bottom = -snapped;
      light.right = light.top = snapped;
      light.updateProjectionMatrix();
    }
    camera
      .getWorldDirection(anchor)
      .multiplyScalar(0.39 * snapped)
      .add(camera.position);
    const px = (2 * snapped) / dim;
    for (const dir of [side, up]) {
      const a = anchor.dot(dir);
      anchor.addScaledVector(dir, Math.round(a / px) * px - a);
    }
    light.position.copy(anchor).addScaledVector(sun, 257);
    light.lookAt(anchor);
    light.updateMatrixWorld(true);
    u.shadeVP.value.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
    const last = this.gpu.getRenderTarget();
    this.gpu.setRenderTarget(this.target);
    this.gpu.clear();
    this.scene.overrideMaterial = this.shade;
    try {
      for (const actor of this.actors) actor.mesh.material = actor.model.rigging.shadow;
      this.shadowStats = this.clip(light, true);
      this.gpu.render(this.scene, light);
    } finally {
      for (const actor of this.actors) actor.mesh.material = actor.clothing;
      this.restore();
      this.scene.overrideMaterial = null;
      this.gpu.setRenderTarget(last);
    }
  }
  clip(camera, shadow = false) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const { planes } = this.frustum.setFromProjectionMatrix(this.vp);
    let skipped = 0,
      hidden = 0;
    for (const group of this.groups.values()) {
      if (!group.used || !group.extent || !group.mesh.visible) continue;
      const dense = group.model.j >= 600 && group.model.j * group.used >= 4800;
      if (!shadow && !dense) continue;
      const n = group.select(planes, dense);
      if (n === group.used) continue;
      this.clipped.push(group);
      skipped += ((group.used - n) * group.model.j) / 3;
      if (n) group.mesh.geometry.instanceCount = n;
      else {
        group.mesh.visible = false;
        hidden++;
      }
    }
    return { skipped, hidden };
  }
  restore() {
    for (const group of this.clipped) {
      group.mesh.visible = true;
      group.mesh.geometry.instanceCount = group.used;
      if (group.stream.array !== group.arr) group.useData(group.arr, group.used);
    }
    this.clipped.length = 0;
  }
  view(winter) {
    this.material.uniforms.snow.value = +winter;
    return this.scene;
  }
  shadeCPU(camera, photo, moving, reuse = false) {
    const api = this.render.api;
    camera
      .getWorldDirection(anchor)
      .multiplyScalar(photo ? 9 : 26)
      .add(camera.position);
    api.shadowStart(photo ? 768 : 576, anchor.x, anchor.y, anchor.z, photo ? 76 : 134, +reuse);
    this.paintCPU(false, true, moving);
    api.shadowApply(camera.position.y, moving ? (reuse ? 2 : 1) : 0);
  }
  paintCPU(winter, shadow, moving) {
    const r = this.render;
    for (const { model, used, arr, shaded, animated } of this.groups.values()) {
      if (!used || (shadow && !shaded) || (moving !== undefined && animated !== moving)) continue;
      r.vertex.set(model.data);
      r.faces.set(model.index);
      for (let k = 0; k < used; k += 2048) {
        const len = Math.min(2048, used - k);
        this.instances.set(arr.subarray(k * 12, (k + len) * 12));
        if (shadow) r.api.shadowMesh(model.n, model.j, len);
        else r.api.instances(model.n, model.j, len, +winter, +!!model.deformed);
      }
    }
  }
}

// El orden de las celdas de 128 m es estable. Conservar su ubicación en el
// lote evita volver a enviar decenas de miles de árboles si la selección no
// cambia. El recorte fino y la orientación siguen la cámara en cada imagen.
export class DistantTrees {
  constructor(batches, total, split) {
    const g = new InstancedBufferGeometry();
    const v = new Float32Array([
      -1, 1, 0, 1, 1, 0, 1, 0, 0, -1, 0, 0, -1, 1, 1, 1, 1, 1, 1, 0, 1, -1, 0, 1,
    ]);
    g.setIndex([0, 1, 2, 2, 3, 0, 4, 5, 6, 6, 7, 4]);
    g.setAttribute('position', new BufferAttribute(v, 3));
    this.data = new Float32Array(8 * total);
    this.buffers = [];
    this.starts = [];
    const stream = (this.stream = new InstancedInterleavedBuffer(this.data, 8, 1));
    stream.setUsage(DynamicDrawUsage);
    stream.onUpload(() => stream.clearUpdateRanges());
    g.setAttribute('tree', new InterleavedBufferAttribute(stream, 4, 0));
    g.setAttribute('info', new InterleavedBufferAttribute(stream, 4, 4));
    this.range = new Vector3();
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: { ...batches.print.uniforms, range: { value: this.range } },
        vertexShader: `
    attribute vec4 tree,info;
    uniform vec3 range;
    varying vec2 coord;
    varying vec3 ink;
    varying vec3 siteWorld,origin;
    void main(){
       float d=distance(tree.xyz+vec3(0.,tree.w*.5,0.),cameraPosition);
       float dist=d/(.58+min(1.,tree.w*.032));
       bool crossCard=position.z>.5;
       if(d>=range.z||dist<range.x||(crossCard&&dist>range.y)){
          gl_Position=vec4(2.,2.,2.,1.);return;
       }
       float width=tree.w*length(info.xy)*.256;
       float fade=1.-smoothstep(.80,1.,d/range.z);
       vec2 dir=normalize(info.xy);
       if(crossCard){
         dir=vec2(-dir.y,dir.x);
         width*=1.-smoothstep(range.y*.76,range.y,dist);
       }else{
         vec2 axis=normalize(vec2(viewMatrix[0][0],viewMatrix[2][0]));
         if(dot(axis,dir)<0.)axis=-axis;
         dir=normalize(mix(dir,axis,smoothstep(range.y*.72,range.y,dist)));
       }
       vec2 p=tree.xz+width*fade*dir*position.x;
       float h=tree.y-.52+(tree.w*fade+.52)*(position.y*1.028-.017);
       origin=tree.xyz;
       siteWorld=vec3(p.x,h,p.y)-cameraPosition;
       gl_Position=projectionMatrix*viewMatrix*vec4(p.x,h,p.y,1.);
       coord=vec2(info.w*256.+128.+position.x*(126.-252.*position.z),1532.-position.y*506.)/2048.;
       ink=vec3(1.019+.326*info.z,min(.56,d*.000078),-2.);
    }`,
        fragmentShader: printColor,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    batches.scene.add(this.mesh);
    if (split) {
      // Los dos dibujos leen la misma memoria, sin duplicar la posición
      // ni enviar una segunda copia. Al principio se agrupan las celdas
      // que pueden mostrar la lámina perpendicular, incluso al girar.
      g.setDrawRange(0, 6);
      const cross = new InstancedBufferGeometry();
      cross.setIndex(g.index);
      cross.setDrawRange(6, 6);
      for (const [k, attr] of Object.entries(g.attributes)) cross.setAttribute(k, attr);
      this.cross = new Mesh(cross, this.mesh.material);
      this.cross.frustumCulled = this.cross.visible = false;
      batches.scene.add(this.cross);
      this.single = [];
    }
  }
  start(normal, mid, far, revision) {
    this.range.set(normal, mid, far);
    this.used = 0;
    this.blocks = 0;
    this.dirtyFrom = Infinity;
    this.dirtyTo = 0;
    // Un cambio de nieve o de tesela puede modificar la altura sin cambiar
    // la identidad del Float32Array almacenado por Forest.instances.
    if (this.revision !== revision) this.buffers.length = 0;
    this.revision = revision;
  }
  add(array, single = false) {
    if (single && this.cross) {
      this.single.push(array);
      return;
    }
    const i = this.blocks++,
      offset = this.used * 8;
    if (this.buffers[i] !== array || this.starts[i] !== offset) {
      this.buffers[i] = array;
      this.starts[i] = offset;
      this.data.set(array, offset);
      this.dirtyFrom = Math.min(this.dirtyFrom, offset);
      this.dirtyTo = offset + array.length;
    }
    this.used += array.length / 8;
  }
  finish() {
    if (this.cross) {
      this.cross.visible = !!this.used;
      this.cross.geometry.instanceCount = this.used;
      for (const buffer of this.single) this.add(buffer);
      this.single.length = 0;
    }
    this.buffers.length = this.starts.length = this.blocks;
    this.mesh.visible = !!this.used;
    if (!this.used) return;
    this.mesh.geometry.instanceCount = this.used;
    if (this.dirtyFrom >= this.dirtyTo) return;
    this.stream.addUpdateRange(this.dirtyFrom, this.dirtyTo - this.dirtyFrom);
    this.stream.needsUpdate = true;
  }
}
