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

// Nieve que arrancan los cantos en la edición de escritorio. Dos poblaciones
// que se mueven de forma distinta: el grano es balístico y brilla suelto, y la
// nube se frena enseguida en el aire, crece y queda suspendida tras el giro.
// Todo vive en vectores fijos, sin crear objetos durante la bajada.
const CAPACITY = 3200;
const STRIDE = 12;
const GRAIN = 0,
  CLOUD = 1,
  SHADE = 2;

const vertexShader = `
${sunMap}
attribute vec4 place,motion,trait;
uniform vec3 slope;
varying vec2 spot;
varying vec4 look;
varying vec3 sunFlux,skyFlux,sunSide;
varying float ground,back;
void main(){
  vec3 p=place.xyz;
  vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
  vec3 up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
  float t=motion.w,kind=trait.x,seed=trait.y;
  float depth=-(viewMatrix*vec4(p,1.)).z;
  vec2 corner=position.xy;
  spot=corner;
  vec2 offset;
  if(kind<.5){
    // Un grano dibuja el trazo que recorre durante la exposición.
    vec2 flow=vec2(dot(motion.xyz,right),dot(motion.xyz,up));
    float speed=length(flow);
    vec2 dir=speed>.01?flow/speed:vec2(0.,1.);
    // Nunca por debajo del píxel: se conserva el brillo repartido.
    float radius=max(place.w,depth*.00082);
    float reach=radius+min(.13,speed*.0062);
    offset=dir*corner.y*reach+vec2(dir.y,-dir.x)*corner.x*radius;
    look=vec4(t,seed,(1.-t*t)*min(1.,place.w/radius*1.25),kind);
  }else if(kind>1.5){
    // Sombra de la nube, tumbada sobre la pendiente en la dirección del sol.
    vec3 side=normalize(cross(slope,vec3(.31,.07,.95)));
    vec3 along=cross(side,slope);
    float climb=max(0.,p.y-trait.z);
    p=vec3(p.x,trait.z,p.z)-climb*(sun-slope*dot(sun,slope))/max(.2,dot(sun,slope));
    p+=slope*.035;
    float appear=smoothstep(0.,.07,t),fade=1.-smoothstep(.34,1.,t);
    look=vec4(t,seed,appear*fade*trait.w,kind);
    right=side;up=along;
    offset=corner*place.w*(1.06+.25*climb);
  }else{
    float angle=TAU*seed+(seed-.5)*1.9*t;
    mat2 turn=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    offset=turn*corner*place.w;
    spot=corner;
    float appear=smoothstep(0.,.07,t),fade=1.-smoothstep(.34,1.,t);
    look=vec4(t,seed,appear*fade*trait.w,kind);
    vec3 s=vec3(dot(sun,right),dot(sun,up),0.);
    sunSide=vec3(transpose(turn)*s.xy,-(viewMatrix*vec4(sun,0.)).z);
  }
  // Lo que roza el visor se deshace antes de cruzar el plano cercano.
  look.z*=smoothstep(.3,1.25,depth);
  vec3 world=p+right*offset.x+up*offset.y;
  ground=(world.y-trait.z)/max(.05,place.w);
  float lit=directAt(p.xz-.25)*cloudSun(p)*(1.-max(stationShade(p,.0001),.72*bodyShade(p,.00005)));
  sunFlux=sunlight*lit;
  skyFlux=skylight;
  back=max(0.,dot(normalize(p-cameraPosition),sun));
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;

const fragmentShader = `
uniform sampler2D grain;
uniform float film,cloudiness;
varying vec2 spot;
varying vec4 look;
varying vec3 sunFlux,skyFlux,sunSide;
varying float ground,back;
void main(){
  float r2=dot(spot,spot);
  if(r2>1.)discard;
  float t=look.x,seed=look.y,alpha=look.z;
  vec3 light;
  if(look.w>1.5){
    float lit=dot(sunFlux,vec3(.333));
    alpha*=(1.-r2)*(1.-r2)*.62*min(1.,lit*1.4)*(1.-cloudiness);
    light=skyFlux*.78;
  }else if(look.w<.5){
    alpha*=1.-smoothstep(.12,1.,r2);
    float spark=.75+1.9*step(.86,fract(seed*37.7))*(1.-cloudiness);
    light=skyFlux*1.05+sunFlux*(.86+1.4*back*back*back)*spark;
  }else{
    // Deshilachar el borde a medida que la nube se expande.
    vec2 q=spot*.088+vec2(fract(seed*7.13),fract(seed*3.71));
    float n=.62*texture2D(grain,q).r+.38*texture2D(grain,q*2.63+.31-.045*t).r;
    float dense=(1.-r2)*1.32-(1.-n)*(.72+1.08*t);
    float body=smoothstep(0.,.62,dense);
    alpha*=body;
    vec3 normal=normalize(vec3(spot*(.8+.5*n),sqrt(max(.02,1.-r2))));
    float side=.5+.5*dot(normal,sunSide);
    // A contraluz los bordes finos dejan pasar el sol y se encienden.
    float through=back*back*back*back*(1.55-.95*body);
    // La cara opuesta al sol cae a un azul claro: sin ella la nube se
    // confunde con la pista y parece un simple desenfoque.
    // En la umbría manda la luz del cielo, que le llega por todas partes.
    float open=1.-min(1.,dot(sunFlux,vec3(.36)));
    light=skyFlux*(.96+.27*normal.y+.40*open)+sunFlux*(.40+.76*side*side*side+through);
    alpha*=smoothstep(-.08,.42,ground);
  }
  if(alpha<.004)discard;
  vec3 c=sqrt(max(light*.95,vec3(0.)));
  gl_FragColor=vec4(film>.5?min(c,vec3(3.)):min(c,vec3(1.)),alpha);
}`;

export class Plume {
  constructor(render) {
    this.render = render;
    this.pool = new Float32Array(CAPACITY * 14);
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
    geo.instanceCount = 0;
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        uniforms: { ...lightUniforms(render.u), slope: (this.slope = { value: new Vector3(0, 1, 0) }) },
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
    this.debt = [0, 0, 0, 0];
    this.grounded = false;
    this.impact = 0;
    this.beat = 0;
    this.mesh.visible = false;
  }
  add(x, y, z, vx, vy, vz, life, size, growth, kind, alpha) {
    if (this.count >= this.limit) return;
    const a = this.pool,
      k = 14 * this.count++;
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
  }
  move(dt) {
    const a = this.pool;
    const slow = Math.exp(-3.1 * dt),
      thin = Math.exp(-0.55 * dt);
    this.beat++;
    for (let i = this.count - 1; i >= 0; i--) {
      const k = 14 * i;
      const cloud = a[k + 10] === CLOUD;
      a[k + 6] += dt;
      const drag = cloud ? slow : thin;
      a[k + 3] *= drag;
      a[k + 4] = a[k + 4] * drag - (cloud ? 1.25 : 9.81) * dt;
      a[k + 5] *= drag;
      // La nube acaba viajando con el aire de la ladera.
      a[k] += (a[k + 3] + (cloud ? 0.85 : 0)) * dt;
      a[k + 1] += a[k + 4] * dt;
      a[k + 2] += (a[k + 5] - (cloud ? 0.31 : 0)) * dt;
      if ((i + this.beat) % 4 === 0) a[k + 12] = this.snow.height(a[k], a[k + 2]);
      if (cloud && a[k + 1] < a[k + 12] + 0.04) {
        a[k + 1] = a[k + 12] + 0.04;
        a[k + 4] = Math.max(0, a[k + 4]);
      }
      if (a[k + 6] >= a[k + 7] || (!cloud && a[k + 1] < a[k + 12] - 0.01)) {
        const last = 14 * --this.count;
        if (last !== k) a.copyWithin(k, last, last + 14);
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
        const slip = Math.abs(k.slip),
          edge = Math.abs(k.edge);
        const cut = Math.min(
          1.9,
          slip * 0.3 + 1.22 * edge * smooth((s.speed - 2.4) / 10) + 0.7 * s.impact + 0.52 * s.brake
        );
        const weight = Math.sqrt(Math.max(0, k.weight)) * (0.5 + 0.5 * clamp(s.load, 0, 2));
        const pace = smooth((s.speed - 1.6) / 10.5);
        const wake = 0.09 * smooth((s.speed - 7) / 16);
        const power = (cut * weight + wake) * fluff * pace;
        this.debt[j] += dt * rate * (40 + 62 * s.speed) * power;
        this.debt[j + 2] += dt * rate * (11 + 13 * s.speed) * power;
        // El canto aparta la nieve hacia fuera de la curva.
        const side = Math.abs(k.force) < 0.65 ? k.side : -Math.sign(k.force);
        for (const kind of [GRAIN, CLOUD]) {
          const slot = j + 2 * kind;
          const n = Math.min(90, Math.floor(this.debt[slot]));
          this.debt[slot] -= n;
          for (let m = 0; m < n; m++) {
            const t = (m + roll()) / n,
              along = roll() ** 1.6;
            // Repartir a lo largo del canto que trabaja, no sólo en la cola.
            const ax = mix(oldTail.x, tail.x, t),
              ay = mix(oldTail.y, tail.y, t),
              az = mix(oldTail.z, tail.z, t);
            const bx = mix(oldTip.x, tip.x, t),
              by = mix(oldTip.y, tip.y, t),
              bz = mix(oldTip.z, tip.z, t);
            const lat = side * (0.03 + 0.07 * roll());
            const x = mix(ax, bx, along * 0.78) + cs * lat,
              y = mix(ay, by, along * 0.78) - 0.012,
              z = mix(az, bz, along * 0.78) + sn * lat;
            const out = side * (0.5 + s.speed * (0.05 + 0.27 * roll())) * (0.3 + 0.62 * cut);
            const ahead = s.speed * (0.2 + 0.42 * roll());
            const rise =
              (0.35 + roll() * (0.7 + 2.35 * cut)) * (0.55 + 0.45 * pace) + ahead * s.grade + out * s.cross;
            const vx = cs * out + sn * ahead,
              vz = sn * out - cs * ahead;
            if (kind === GRAIN)
              this.add(
                x,
                y,
                z,
                vx,
                rise * 1.16,
                vz,
                0.24 + 0.62 * roll(),
                0.0035 + 0.0075 * roll() ** 2,
                0,
                GRAIN,
                1
              );
            else
              this.add(
                x,
                y + 0.03,
                z,
                vx * 0.82,
                rise * 0.8,
                vz * 0.82,
                0.5 + 0.95 * roll() + 0.28 * Math.min(1, cut),
                0.055 + 0.1 * roll(),
                0.34 + 0.62 * roll() * (0.55 + 0.6 * cut),
                CLOUD,
                clamp(0.2 + 0.42 * cut * weight + 0.05 * (fluff - 1), 0.12, 0.66)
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
      const cloud = i % 3 === 0;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      this.add(
        p.x + 0.22 * dx,
        p.y + 0.02,
        p.z + 0.22 * dz,
        vx + dx * v,
        0.5 + 2.5 * roll() * Math.min(1.3, force + 0.3),
        vz + dz * v,
        cloud ? 0.75 + 0.85 * roll() : 0.35 + 0.55 * roll(),
        cloud ? 0.1 + 0.13 * roll() : 0.004 + 0.008 * roll(),
        cloud ? 0.7 + 0.6 * roll() : 0,
        cloud ? CLOUD : GRAIN,
        cloud ? 0.4 : 1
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
      q += STRIDE;
    };
    const swell = (k, t) => a[k + 8] + a[k + 9] * (1 - (1 - t) ** 2.2);
    // Primero las sombras, que quedan debajo de cualquier grano.
    const room = this.data.length / STRIDE - count;
    for (let i = 0, k = 0, shade = 0; i < count && shade < room; i++, k += 14) {
      if (a[k + 10] !== CLOUD || i % 2) continue;
      const t = a[k + 6] / a[k + 7];
      put(k, t, swell(k, t), SHADE, 0.42 * a[k + 13]);
      shade++;
    }
    for (let i = 0, k = 0; i < count; i++, k += 14) {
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
