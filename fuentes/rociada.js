import {
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { clamp, mix, smooth } from './dem.js';
import { seeded } from './mallas.js';
import { lightUniforms, sunMap } from './sombras.js';

// Nieve que arrancan los cantos en la edición de escritorio. No es humo: sale
// como una lámina del filo del esquí, sube a crestas y vuelve a caer. Cuatro
// papeles que se mueven de forma distinta:
//   grano   cristales y terrones sueltos, balísticos
//   lámina  la cortina densa, con la base en sombra y la cresta al sol
//   velo    polvo fino que se queda a ras de pista y se lo lleva el aire
//   sombra  la que proyecta lo anterior sobre la ladera
// Todo vive en vectores fijos, sin crear objetos durante la bajada.
const CAPACITY = 3200;
const STRIDE = 13;
const FIELDS = 15;
const GRAIN = 0,
  SHEET = 1,
  VEIL = 2,
  SHADE = 3;

// Rozamiento con el aire, caída y arrastre del viento de cada papel.
const AIR = [
  { drag: 0.6, fall: 9.81, drift: 0 },
  { drag: 1.9, fall: 5.1, drift: 0.3 },
  { drag: 2.7, fall: 0.35, drift: 1 },
];

const vertexShader = `
${sunMap}
attribute vec4 place,motion,trait;
attribute float crest;
uniform vec3 slope;
uniform vec4 rider;
varying vec2 spot;
varying vec4 look;
varying vec3 sunFlux,skyFlux,sunSide;
varying float relief,back,level;
varying vec3 fold;
varying vec2 cloth;
// Bultos de la cortina, anclados al aire y no a cada jirón: los vecinos
// comparten pliegue y la nube se lee como un solo cuerpo.
float knot(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
float billow(vec3 p){
  p=vec3(mod(p.xz,vec2(211.)),p.y).xzy;
  vec3 i=floor(p),f=p-i;
  f*=f*(3.-2.*f);
  vec2 e=vec2(0.,1.);
  return mix(
    mix(mix(knot(i),knot(i+e.yxx),f.x),mix(knot(i+e.xyx),knot(i+e.yyx),f.x),f.y),
    mix(mix(knot(i+e.xxy),knot(i+e.yxy),f.x),mix(knot(i+e.xyy),knot(i+e.yyy),f.x),f.y),f.z);
}
float swelling(vec3 p){return .66*billow(p*1.7)+.34*billow(p*4.3+3.7);}
void main(){
  vec3 p=place.xyz;
  vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
  vec3 up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
  float t=motion.w,kind=trait.x,seed=trait.y;
  vec2 corner=position.xy;
  spot=corner;
  // El aire deshace la cortina. El remolino crece con la edad del copo.
  if(kind>.5)p.xz+=sin(p.zx*2.7+p.y*3.9+vec2(0.,1.7)+seed*2.)*.075*t;
  float depth=-(viewMatrix*vec4(p,1.)).z;
  vec2 offset;
  vec2 flow=vec2(dot(motion.xyz,right),dot(motion.xyz,up));
  float speed=length(flow);
  vec2 dir=speed>.01?flow/speed:vec2(0.,1.);
  float appear=smoothstep(0.,.05,t),fade=1.;
  sunSide=vec3(0.);
  if(kind<.5){
    // Un grano dibuja el trazo que recorre durante la exposición.
    // Nunca por debajo del píxel: se conserva el brillo repartido.
    float radius=max(place.w,depth*.00082);
    float reach=radius+min(.075,speed*.0044);
    offset=dir*corner.y*reach+vec2(dir.y,-dir.x)*corner.x*radius;
    appear=1.;
    fade=(1.-t*t)*min(1.,place.w/radius*1.25);
  }else if(kind>2.5){
    // Sombra de la nube, tumbada sobre la pendiente en la dirección del sol.
    vec3 side=normalize(cross(slope,vec3(.31,.07,.95)));
    vec3 along=cross(slope,side);
    float climb=max(0.,p.y-trait.z);
    p=vec3(p.x,trait.z,p.z)-climb*(sun-slope*dot(sun,slope))/max(.2,dot(sun,slope));
    p+=slope*.035;
    fade=(1.-smoothstep(.45,1.,t))*mix(.4,1.,smoothstep(.25,1.1,crest));
    right=side;up=along;
    offset=corner*(.09+place.w*1.45+.12*climb);
  }else if(kind>1.5){
    // El velo se tumba con el viento. Ancho y bajo, nunca una bola.
    appear=smoothstep(0.,.18,t);
    fade=1.-smoothstep(.3,1.,t);
    offset=corner*place.w*vec2(1.75,.62);
    sunSide=vec3(dot(sun,right),dot(sun,up),(viewMatrix*vec4(sun,0.)).z);
    // Pasa por delante de la cámara de seguimiento: abrirse a su paso.
    appear*=smoothstep(1.,4.2,depth);
  }else{
    // Cada jirón se estira en la dirección en la que vuela la nieve.
    float pull=min(1.,speed*.22)*(1.-.75*t);
    vec2 across=vec2(dir.y,-dir.x);
    offset=(dir*corner.y*(1.+.55*pull)+across*corner.x*(1.-.15*pull))*place.w;
    vec2 s=vec2(dot(sun,right),dot(sun,up));
    sunSide=vec3(dot(s,across),dot(s,dir),(viewMatrix*vec4(sun,0.)).z);
    fade=1.-smoothstep(.42,1.,t);
  }
  look=vec4(t,seed,appear*fade*trait.w,kind);
  // Lo que roza el visor se deshace antes de cruzar el plano cercano.
  look.z*=smoothstep(.3,1.25,depth);
  vec3 world=p+right*offset.x+up*offset.y;
  relief=(world.y-trait.z)/max(.12,crest);
  // En cada esquina y no en el centro: con un valor por jirón, el que cae en
  // la sombra del cuerpo se recorta entero como un óvalo gris.
  float lit=directAt(world.xz-.25)*cloudSun(p)*(1.-max(stationShade(world,.0001),.72*bodyShade(world,.00005)));
  sunFlux=sunlight*lit;
  skyFlux=skylight;
  back=max(0.,dot(normalize(p-cameraPosition),sun));
  // Lo que recibe la nieve de esta ladera, y algo más: un grano en el aire no
  // está tumbado con ella. En una pista de espaldas al sol la nube clarea.
  level=mix(clamp(dot(slope,sun),.3,1.),1.,.35);
  if(kind<2.5){
    // Quien juega ve siempre a su esquiador y la puerta siguiente. La nube se
    // aclara al acercarse al visor y se abre entre la cámara y la figura.
    look.z*=mix(.12,1.,smoothstep(.8,3.1,depth));
    vec3 axis=vec3(rider.x,rider.z+.85,rider.y)-cameraPosition,gap=world-cameraPosition;
    float far=length(axis),along=dot(gap,axis)/far;
    float aside=length(gap-axis*along/far)*far/max(.4,along);
    look.z*=1.-.66*smoothstep(.15,1.1,far-along)*(1.-smoothstep(.4,1.25,aside));
  }
  fold=vec3(.5);
  cloth=vec2(0.);
  if(kind>.5&&kind<1.5){
    // La densidad aquí y un palmo más cerca del sol: su diferencia dice qué
    // cara del bulto recibe la luz.
    float here=swelling(world);
    // Vista desde arriba, una estela rasa es una capa fina y deja ver la pista.
    // De lado se atraviesan metros de ella.
    float over=abs(dot(normalize(world-cameraPosition),slope));
    look.z*=mix(1.,mix(.22,.85,smoothstep(.25,1.1,crest)),smoothstep(.58,.92,over));
    // Un hilo bajo es tan fino que la luz lo cruza y no guarda sombra dentro.
    fold=vec3(here,here-swelling(world+sun*.21),1.-smoothstep(.22,.6,crest));
    // La misma esquina en metros: el terrón mide lo mismo en un jirón que en
    // otro, y estirado en la dirección del vuelo.
    cloth=corner*place.w*vec2(1.,.8);
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;

const fragmentShader = `
uniform sampler2D grain;
uniform float film,cloudiness;
varying vec2 spot;
varying vec4 look;
varying vec3 sunFlux,skyFlux,sunSide;
varying float relief,back,level;
varying vec3 fold;
varying vec2 cloth;
// Cuánto cielo y cuánto sol devuelve la cortina. «level» es lo que recibe la
// nieve de esta ladera. De frente la nube se parece a ella, y ni siquiera a
// contraluz pasa de lo que brilla la nieve que mira al sol de cara.
vec2 airlight(float rise,float face,float through,float front,float level){
  float reach=mix(mix(.3,.8,front),1.,rise);
  return vec2(mix(.83,.94,rise)*mix(.9,1.,face),
              reach*.94*mix(level*mix(.32,1.,face),1.,through));
}
void main(){
  float r2=dot(spot,spot);
  if(r2>1.)discard;
  float t=look.x,seed=look.y,alpha=look.z;
  vec3 light;
  float sunny=min(1.,dot(sunFlux,vec3(.36)));
  // Los cristales en suspensión reenvían la luz hacia delante: a contraluz
  // la nieve en el aire brilla más que la ladera, que queda de espaldas.
  float forward=back*back;
  if(look.w>2.5){
    alpha*=(1.-r2)*(1.-r2)*.46*min(1.,1.15*sunny)*(1.-cloudiness);
    light=skyFlux*.74;
  }else if(look.w<.5){
    // Terrones rotos y cristales, no discos.
    float a=atan(spot.y,spot.x);
    float rim=.72+.17*sin(a*3.+seed*41.)+.11*sin(a*5.+seed*97.);
    alpha*=1.-smoothstep(.3*rim,rim,r2);
    float spark=.72+1.9*step(.86,fract(seed*37.7))*(1.-cloudiness);
    vec2 share=airlight(1.,.85,forward,1.,level);
    light=skyFlux*share.x+sunFlux*share.y*spark;
  }else if(look.w>1.5){
    vec2 q=spot*vec2(.17,.052)+vec2(fract(seed*7.13)+.05*t,fract(seed*3.71));
    float n=.6*texture2D(grain,q).r+.4*texture2D(grain,q*2.3+.41).r;
    alpha*=(1.-r2)*(1.-r2)*smoothstep(.2,.74,n)*smoothstep(-.1,.5,relief);
    vec2 share=airlight(1.,.85,min(1.,1.6*forward),1.,level);
    light=skyFlux*share.x+sunFlux*share.y;
  }else{
    float rise=smoothstep(0.,.8,relief);
    // Terrones de un palmo, grumos de dos dedos y granos sueltos.
    vec2 q=vec2(fract(seed*7.13),fract(seed*3.71));
    float n=.55*texture2D(grain,cloth*.052+q).r+.45*texture2D(grain,cloth*.16+q.yx).r;
    float fine=texture2D(grain,cloth*.55+q+.37).r;
    // El pie es compacto. La cresta se rasga por donde el bulto es más flojo.
    float torn=max(t,rise);
    float dense=(1.-r2)*2.1-(1.-n)*(1.2+.8*t)-(1.-fine)*.5-(1.-fold.x)*.7*torn;
    float body=smoothstep(0.,mix(.34,.6,t),dense);
    // De cerca se ve que está hecha de granos.
    alpha*=body*mix(smoothstep(.1,.7,fine),1.,.5+.5*t);
    float face=smoothstep(-.24,.02,fold.y+.04*sunSide.z+.34*(n-.5));
    // El sol llega a la cresta y se pierde hacia la base. Ese núcleo gris
    // azulado es lo que distingue la nieve en el aire de un desenfoque.
    vec2 share=airlight(max(max(rise,fold.z),smoothstep(.04,.5,t)),max(face,fold.z),min(1.,forward*(2.9-1.5*body)),
                        smoothstep(-.1,.7,sunSide.z),level);
    light=(skyFlux*share.x+sunFlux*share.y)*mix(vec3(1.),vec3(.92,1.,1.09),sunny);
    // Terrón y grano se ven también de frente, cuando el sol borra los pliegues.
    light*=mix(mix(vec3(.87,.89,.93),vec3(.7,.75,.84),sunny),vec3(1.),smoothstep(.28,.66,.5*n+.5*fine));
    alpha*=smoothstep(-.12,.2,relief);
  }
  if(alpha<.004)discard;
  vec3 c=sqrt(max(light*.95,vec3(0.)));
  gl_FragColor=vec4(film>.5?min(c,vec3(3.)):min(c,vec3(1.)),alpha);
}`;

// Ruido suave a lo largo del recorrido, entre 0 y 1. El canto muerde y suelta
// la nieve a tirones: sin él la cortina sale lisa como un chorro.
function chatter(distance, seed) {
  const n = Math.floor(distance),
    f = distance - n;
  const at = (i) => {
    const v = Math.sin(127.1 * i + 311.7 * seed) * 43758.5453;
    return v - Math.floor(v);
  };
  return mix(at(n), at(n + 1), f * f * (3 - 2 * f));
}

export class Plume {
  constructor(render) {
    this.render = render;
    this.pool = new Float32Array(CAPACITY * FIELDS);
    this.data = new Float32Array(1.25 * CAPACITY * STRIDE);
    this.count = 0;
    const geo = (this.geo = new InstancedBufferGeometry());
    geo.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)
    );
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.stream = new InstancedInterleavedBuffer(this.data, STRIDE).setUsage(DynamicDrawUsage);
    ['place', 'motion', 'trait'].forEach((name, i) =>
      geo.setAttribute(name, new InterleavedBufferAttribute(this.stream, 4, 4 * i))
    );
    geo.setAttribute('crest', new InterleavedBufferAttribute(this.stream, 1, 12));
    geo.instanceCount = 0;
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        uniforms: {
          ...lightUniforms(render.u),
          slope: (this.slope = { value: new Vector3(0, 1, 0) }),
          rider: render.u.rider,
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.tails = [new Vector3(), new Vector3()];
    this.tips = [new Vector3(), new Vector3()];
    this.reset(null, 1);
  }
  get active() {
    const r = this.render;
    return !r.compact && r.quality !== 'baja' && (r.slow || 0) < 2;
  }
  reset(snow, seed) {
    this.snow = snow;
    this.random = seeded(seed);
    this.count = 0;
    this.debt = [0, 0, 0, 0, 0, 0];
    this.trail = [0, 0];
    this.grounded = false;
    this.impact = 0;
    this.beat = 0;
    this.mesh.visible = false;
  }
  add(x, y, z, vx, vy, vz, life, size, growth, kind, alpha, crest = 1) {
    if (this.count >= this.limit) return;
    const a = this.pool,
      k = FIELDS * this.count++;
    a[k] = x;
    a[k + 1] = y;
    a[k + 2] = z;
    a[k + 3] = vx;
    a[k + 4] = vy;
    a[k + 5] = vz;
    a[k + 6] = 0;
    a[k + 7] = life;
    a[k + 8] = size;
    a[k + 9] = growth;
    a[k + 10] = kind;
    a[k + 11] = this.random();
    a[k + 12] = this.snow.height(x, z);
    a[k + 13] = alpha;
    a[k + 14] = crest;
  }
  move(dt) {
    const a = this.pool,
      n = this.slope.value,
      rest = Math.exp(-7 * dt);
    this.beat++;
    for (let i = this.count - 1; i >= 0; i--) {
      const k = FIELDS * i;
      const { drag, fall, drift } = AIR[a[k + 10]];
      const keep = Math.exp(-drag * dt);
      a[k + 6] += dt;
      a[k + 3] *= keep;
      a[k + 4] = a[k + 4] * keep - fall * dt;
      a[k + 5] *= keep;
      // El polvo acaba viajando con el aire de la ladera.
      a[k] += (a[k + 3] + 0.95 * drift) * dt;
      a[k + 1] += a[k + 4] * dt;
      a[k + 2] += (a[k + 5] - 0.35 * drift) * dt;
      if ((i + this.beat) % 4 === 0) a[k + 12] = this.snow.height(a[k], a[k + 2]);
      const low = a[k + 1] - a[k + 12];
      if (a[k + 10] === GRAIN) {
        if (low < -0.01) a[k + 6] = a[k + 7];
      } else if (low < 0.03) {
        // Lo que toca la pista sigue su pendiente. Frenarlo en seco lo dejaba
        // flotando, y yendo recto el hilo subía hasta la rodilla.
        a[k + 1] = a[k + 12] + 0.03;
        a[k + 4] = Math.max(-(n.x * a[k + 3] + n.z * a[k + 5]) / n.y, a[k + 4]);
        // Lo que vuelve a la pista se posa. No resbala como una niebla.
        if (a[k + 10] === SHEET) {
          a[k + 6] += 3.2 * dt;
          a[k + 3] *= rest;
          a[k + 5] *= rest;
        }
      }
      if (a[k + 6] >= a[k + 7]) {
        const last = FIELDS * --this.count;
        if (last !== k) a.copyWithin(k, last, last + FIELDS);
      }
    }
  }
  step(s, dt, tails, tips) {
    const roll = this.random;
    const { quality, slow } = this.render;
    const rate = quality === 'alta' ? 1 : slow ? 0.36 : 0.62;
    this.limit = Math.round(CAPACITY * rate);
    this.move(dt);
    const sn = Math.sin(s.yaw),
      cs = Math.cos(s.yaw);
    const fluff = s.condition.spray;
    const skis = [s.left, s.right];
    for (let i = 0; i < 2; i++) {
      const k = skis[i],
        j = k.side < 0 ? 0 : 1;
      const tail = tails[j],
        tip = tips[j],
        oldTail = this.tails[j],
        oldTip = this.tips[j];
      if (!this.grounded || oldTail.distanceToSquared(tail) > 16) {
        oldTail.copy(tail);
        oldTip.copy(tip);
      }
      if (!s.airborne && dt > 0) {
        // Un esquí nunca va del todo derecho: a 84 km/h cruza un metro por
        // segundo sin arrancar nieve. Hasta unos cuatro grados, el canto
        // corta. Sólo lo que pasa de ahí la lanza.
        const slip = Math.max(0, Math.abs(k.slip) - 0.075 * s.speed),
          edge = Math.max(0, Math.abs(k.edge) - 0.1) / 0.9;
        const cut = Math.min(
          1.9,
          slip * 0.3 +
            1.22 * edge * smooth((s.speed - 2.4) / 10) +
            0.7 * s.impact +
            0.7 * Math.max(0, s.brake - 0.28)
        );
        const weight = Math.sqrt(Math.max(0, k.weight)) * (0.5 + 0.5 * clamp(s.load, 0, 2));
        const pace = smooth((s.speed - 1.6) / 10.5);
        // Deslizando queda un hilo fino detrás de cada cola. En nieve suelta
        // el esquí va hundido y abre estela siempre.
        const loose = smooth(fluff - 1);
        const wake = (0.3 + 0.14 * loose) * smooth((s.speed - 7) / 16);
        this.trail[j] += s.speed * dt;
        // Recto, la nieve sale sólo de la cola y el hilo no se abre.
        const spread = Math.min(1, cut + 0.7 * loose);
        // Dos escalas de tirones: el mordisco del canto y la presión del giro.
        const bite = chatter(this.trail[j] / 0.38, j + 1),
          press = chatter(this.trail[j] / 1.25, j + 5);
        const gust = smooth(clamp((0.55 * bite + 0.45 * press - 0.22) / 0.56, 0, 1));
        const power = (cut * weight + wake) * fluff * pace;
        const flow = dt * rate * power * (0.42 + 1.2 * gust);
        this.debt[j] += flow * (45 + 50 * s.speed);
        this.debt[j + 2] += flow * (24 + 27 * s.speed);
        this.debt[j + 4] += flow * (2 + 2.5 * s.speed);
        // El canto aparta la nieve hacia fuera de la curva.
        const side = Math.abs(k.force) < 0.65 ? k.side : -Math.sign(k.force);
        // Por fuerte que muerda el canto, la cortina rara vez pasa de la cintura.
        const lift =
          4.9 *
          Math.tanh(((1.9 + 0.6 * loose + 2.6 * cut) * (0.55 + 0.45 * pace) * (0.66 + 0.7 * gust)) / 4.9);
        const throwing = (0.5 + 0.27 * s.speed) * (0.07 + 0.24 * loose + 0.85 * cut);
        const crest = clamp(0.12 + 0.045 * lift * lift, 0.16, 1.5);
        const solid = clamp(0.6 + 0.7 * cut * weight + 0.2 * loose, 0.25, 0.92);
        for (const kind of [GRAIN, SHEET, VEIL]) {
          const slot = j + 2 * kind;
          const n = Math.min(90, Math.floor(this.debt[slot]));
          this.debt[slot] -= n;
          for (let m = 0; m < n; m++) {
            const t = (m + roll()) / n,
              along = roll() ** 1.6 * mix(0.2, 0.78, spread);
            // Repartir a lo largo del canto que trabaja, no sólo en la cola.
            const ax = mix(oldTail.x, tail.x, t),
              ay = mix(oldTail.y, tail.y, t),
              az = mix(oldTail.z, tail.z, t);
            const bx = mix(oldTip.x, tip.x, t),
              by = mix(oldTip.y, tip.y, t),
              bz = mix(oldTip.z, tip.z, t);
            const lat = side * (0.03 + 0.07 * roll());
            const x = mix(ax, bx, along) + cs * lat,
              y = mix(ay, by, along) - 0.012,
              z = mix(az, bz, along) + sn * lat;
            // Una sola energía para subir, abrirse y avanzar: lo que sale con
            // más fuerza llega más alto y más lejos, y juntos forman la lámina.
            const force = 0.18 + 0.82 * Math.sqrt(roll()),
              stray = () => 0.88 + 0.24 * roll();
            const out = side * throwing * force * stray();
            const ahead = s.speed * (0.2 + 0.3 * force) * stray();
            const rise = lift * force * stray() + ahead * s.grade + out * s.cross;
            const vx = cs * out + sn * ahead,
              vz = sn * out - cs * ahead;
            if (kind === GRAIN) {
              const lump = roll() < 0.07;
              const size = lump ? 0.005 + 0.008 * roll() ** 2 : 0.0022 + 0.0036 * roll() ** 2;
              const fling = lump ? 0.7 : 1.1;
              this.add(
                x,
                y,
                z,
                vx * fling,
                rise * fling,
                vz * fling,
                0.35 + 0.8 * roll(),
                size,
                0,
                GRAIN,
                1
              );
            } else if (kind === SHEET) {
              // Muchos jirones pequeños y pocos grandes, como se rompe la nieve.
              const tuft = roll() ** 1.35;
              this.add(
                x,
                y + 0.02,
                z,
                vx,
                rise,
                vz,
                0.7 + 0.75 * roll() + 0.25 * Math.min(1, cut),
                0.032 + 0.055 * tuft,
                (0.15 + 0.5 * tuft * (0.5 + 0.6 * cut)) * mix(0.55, 1, spread),
                SHEET,
                solid * (0.75 + 0.25 * gust),
                crest
              );
            } else
              this.add(
                x,
                y + 0.07,
                z,
                vx * 0.7,
                rise * 0.5 + 0.12,
                vz * 0.7,
                1.5 + 1.6 * roll(),
                0.14 + 0.1 * roll(),
                0.5 + 0.75 * roll(),
                VEIL,
                clamp(0.09 + 0.13 * cut * weight, 0.07, 0.26),
                0.5
              );
          }
        }
        if (s.impact > this.impact + 0.12) this.burst(s, tail, s.impact * fluff * rate);
      }
      oldTail.copy(tail);
      oldTip.copy(tip);
    }
    // Plano medio de la ladera bajo los esquís, para tumbar las sombras.
    const g = s.grade || 0,
      c = s.cross || 0;
    this.slope.value.set(-sn * g - cs * c, 1, cs * g - sn * c).normalize();
    this.impact = s.airborne ? 0 : s.impact;
    this.grounded = !s.airborne;
  }
  // Recepción de un salto. La nieve sale en corona alrededor de cada patín.
  burst(s, p, force) {
    const roll = this.random;
    const n = Math.min(170, Math.round(120 * force));
    const vx = Math.sin(s.yaw) * s.speed * 0.52,
      vz = -Math.cos(s.yaw) * s.speed * 0.52;
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * roll(),
        v = (0.9 + 2.9 * roll()) * Math.min(1.4, 0.5 + force);
      const kind = i % 9 === 0 ? VEIL : i % 3 === 0 ? SHEET : GRAIN;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      const lift = 0.5 + 2.6 * roll() * Math.min(1.3, force + 0.3);
      this.add(
        p.x + 0.22 * dx,
        p.y + 0.02,
        p.z + 0.22 * dz,
        vx + dx * v,
        kind === VEIL ? 0.4 * lift : lift,
        vz + dz * v,
        [0.35 + 0.55 * roll(), 0.55 + 0.6 * roll(), 1.4 + 1.2 * roll()][kind],
        [0.0025 + 0.006 * roll() ** 2, 0.06 + 0.07 * roll(), 0.18 + 0.12 * roll()][kind],
        [0, 0.25 + 0.3 * roll(), 0.6 + 0.6 * roll()][kind],
        kind,
        [1, 0.62, 0.2][kind],
        0.55
      );
    }
  }
  // Nieve que levanta un palo de puerta al dar contra la pista, repartida a
  // lo largo del tubo tumbado (dx, dz). La semilla sale del golpe: la misma
  // nube en la bajada y en las repeticiones.
  spurt(x, z, dx, dz, force, seed) {
    if (!this.snow) return;
    const roll = seeded(seed);
    const n = Math.min(70, Math.round(48 * force));
    for (let i = 0; i < n; i++) {
      const along = roll() ** 0.7,
        px = x + dx * along,
        pz = z + dz * along;
      const a = 2 * Math.PI * roll(),
        v = (0.2 + 0.9 * roll()) * force;
      const kind = i % 8 === 0 ? VEIL : i % 3 === 0 ? SHEET : GRAIN;
      const lift = (0.5 + 1.6 * roll()) * force;
      this.add(
        px,
        this.snow.height(px, pz) + 0.02,
        pz,
        Math.cos(a) * v,
        kind === VEIL ? 0.35 * lift : lift,
        Math.sin(a) * v,
        [0.3 + 0.4 * roll(), 0.5 + 0.5 * roll(), 1.1 + 0.9 * roll()][kind],
        [0.002 + 0.004 * roll() ** 2, 0.04 + 0.05 * roll(), 0.12 + 0.1 * roll()][kind],
        [0, 0.2 + 0.25 * roll(), 0.45 + 0.5 * roll()][kind],
        kind,
        [1, 0.55, 0.18][kind],
        0.45
      );
    }
  }
  draw() {
    const { pool: a, data: out, count } = this;
    let q = 0;
    const put = (k, t, size, kind, alpha) => {
      out[q] = a[k];
      out[q + 1] = a[k + 1];
      out[q + 2] = a[k + 2];
      out[q + 3] = size;
      out[q + 4] = a[k + 3];
      out[q + 5] = a[k + 4];
      out[q + 6] = a[k + 5];
      out[q + 7] = t;
      out[q + 8] = kind;
      out[q + 9] = a[k + 11];
      out[q + 10] = a[k + 12];
      out[q + 11] = alpha;
      out[q + 12] = a[k + 14];
      q += STRIDE;
    };
    const swell = (k, t) => a[k + 8] + a[k + 9] * (1 - (1 - t) ** 2.2);
    // Primero las sombras, que quedan debajo de cualquier grano.
    const room = this.data.length / STRIDE - count;
    for (let i = 0, k = 0, shade = 0; i < count && shade < room; i++, k += FIELDS) {
      if (a[k + 10] === GRAIN || i % 2) continue;
      const t = a[k + 6] / a[k + 7];
      put(k, t, swell(k, t), SHADE, 0.5 * a[k + 13]);
      shade++;
    }
    for (let i = 0, k = 0; i < count; i++, k += FIELDS) {
      const t = a[k + 6] / a[k + 7];
      put(k, t, swell(k, t), a[k + 10], a[k + 13]);
    }
    this.geo.instanceCount = q / STRIDE;
    this.mesh.visible = q > 0;
    if (!q) return;
    this.stream.clearUpdateRanges();
    this.stream.addUpdateRange(0, q);
    this.stream.needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
    this.mesh.material.dispose();
  }
}
