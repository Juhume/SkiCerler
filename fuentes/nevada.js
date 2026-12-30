import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { lightUniforms, solar } from './sombras.js';

// Nevada fina con el cielo cubierto. La GPU repite una caja de aire alrededor
// de la cámara: no hay simulación en la CPU y cada copo conserva su sitio en
// el valle mientras el esquiador lo cruza. Con cielo despejado no cae nada.
const COUNT = 9000;

const vertexShader = `
${solar}
attribute vec4 seed;
uniform vec3 drift,travel;
uniform float clock;
varying vec2 spot;
varying float veil;
void main(){
  const vec3 room=vec3(26.,17.,26.);
  vec3 sway=vec3(sin(clock*(.7+seed.w)+seed.x*39.),0.,cos(clock*(.6+seed.y)+seed.z*41.))*.34;
  vec3 home=seed.xyz*room+drift*clock*(.72+.56*seed.w);
  vec3 rel=mod(home-cameraPosition,room)-room*.5+sway;
  vec3 p=cameraPosition+rel;
  float depth=-(mat3(viewMatrix)*rel).z;
  vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
  vec3 up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
  // El copo que se cruza a 90 km/h deja un trazo. Parado, es un punto.
  vec3 speed=drift-travel;
  vec2 flow=vec2(dot(speed,right),dot(speed,up));
  float pace=length(flow);
  vec2 dir=pace>.01?flow/pace:vec2(0.,1.);
  float size=.0064+.0126*seed.w*seed.w*seed.w;
  float radius=max(size,depth*.00142);
  float reach=radius+min(.19,pace*.0056);
  vec2 corner=position.xy;
  spot=corner;
  vec2 offset=dir*corner.y*reach+vec2(dir.y,-dir.x)*corner.x*radius;
  float edge=1.-smoothstep(.40,.5,max(max(abs(rel.x)/room.x,abs(rel.z)/room.z),abs(rel.y)/room.y));
  veil=.86*edge*smoothstep(.22,1.5,depth)*min(1.,size/radius*1.7)*pow(radius/reach,.34);
  gl_Position=projectionMatrix*viewMatrix*vec4(p+right*offset.x+up*offset.y,1.);
}`;

const fragmentShader = `
${solar}
varying vec2 spot;
varying float veil;
void main(){
  float a=veil*(1.-smoothstep(.22,1.,dot(spot,spot)));
  if(a<.004)discard;
  gl_FragColor=vec4(emit(expose(skylight*1.34+sunlight*.6)),a);
}`;

export class Snowfall {
  constructor(render) {
    this.render = render;
    const geo = new InstancedBufferGeometry();
    geo.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)
    );
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    // Sucesión de Kronecker en cuatro dimensiones. Reparte los copos sin
    // grumos y cualquier prefijo del lote sigue llenando la caja por igual.
    const ratio = 1.1673039782614187;
    const seed = Float32Array.from(
      { length: COUNT * 4 },
      (_, i) => (0.5 + (1 + (i >> 2)) / ratio ** (1 + (i & 3))) % 1
    );
    geo.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    this.u = {
      drift: { value: new Vector3(2.9, -1.7, -1.1) },
      travel: { value: new Vector3() },
      clock: { value: 0 },
    };
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        uniforms: { ...lightUniforms(render.u), ...this.u },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.last = new Vector3();
    this.step = new Vector3();
  }
  update(camera, state) {
    const { render, u, mesh } = this;
    const { lighting, quality, slow, compact } = render;
    // Desde el aire no hay referencia cercana y los copos parecerían ruido.
    const on =
      !!lighting.cloudy &&
      state.style === 1 &&
      !state.air &&
      !state.stable &&
      !compact &&
      quality !== 'baja' &&
      (slow || 0) < 2 &&
      render.ground.dem.get(camera.position.x, camera.position.z) > camera.position.y - 60;
    mesh.visible = on;
    const now = state.seconds || 0,
      dt = now - this.seconds;
    this.seconds = now;
    if (!on) return;
    mesh.geometry.instanceCount = Math.round(COUNT * (quality === 'alta' ? 1 : 0.55));
    u.clock.value = now % 3600;
    // Velocidad de la cámara suavizada. Un corte de plano no deja estelas.
    const move = this.step.copy(camera.position).sub(this.last);
    this.last.copy(camera.position);
    if (state.photo || state.cut || dt < 0 || dt > 0.2 || move.length() > 12) u.travel.value.set(0, 0, 0);
    else if (dt > 0.001) u.travel.value.lerp(move.divideScalar(dt), 0.35);
  }
}
