import { HalfFloatType, Vector3, WebGLRenderTarget } from 'three';

// Dispersión de la luz en el objetivo. La imagen de la escena conserva en
// coma flotante cuánto supera el blanco un cristal de hielo o el disco solar.
// Reducir y volver a ampliar en cinco tamaños reparte esa energía sin el
// escalón cuadrado de un mipmap ampliado de una sola vez.
const shrink = `
uniform sampler2D source;
varying vec2 filmUV;
vec3 at(vec2 p){return min(texture2D(source,p).rgb,vec3(26.));}
void main(){
  vec2 d=1./vec2(textureSize(source,0));
  vec3 inner=at(filmUV+d*vec2(-1.,-1.))+at(filmUV+d*vec2(1.,-1.))
            +at(filmUV+d*vec2(-1.,1.))+at(filmUV+d*vec2(1.,1.));
  vec3 cross=at(filmUV+d*vec2(-2.,0.))+at(filmUV+d*vec2(2.,0.))
            +at(filmUV+d*vec2(0.,-2.))+at(filmUV+d*vec2(0.,2.));
  vec3 corner=at(filmUV+d*vec2(-2.,-2.))+at(filmUV+d*vec2(2.,-2.))
             +at(filmUV+d*vec2(-2.,2.))+at(filmUV+d*vec2(2.,2.));
  gl_FragColor=vec4(.125*at(filmUV)+.125*inner+.0625*cross+.03125*corner,1.);
}`;

const grow = `
uniform sampler2D source,detail,beam;
uniform float spread,beams;
varying vec2 filmUV;
void main(){
  vec2 d=1./vec2(textureSize(source,0));
  vec2 e=vec2(d.x,-d.y);
  vec3 wide=.25*texture2D(source,filmUV).rgb
    +.125*(texture2D(source,filmUV+vec2(d.x,0.)).rgb+texture2D(source,filmUV-vec2(d.x,0.)).rgb
          +texture2D(source,filmUV+vec2(0.,d.y)).rgb+texture2D(source,filmUV-vec2(0.,d.y)).rgb)
    +.0625*(texture2D(source,filmUV+d).rgb+texture2D(source,filmUV-d).rgb
           +texture2D(source,filmUV+e).rgb+texture2D(source,filmUV-e).rgb);
  vec3 sum=mix(texture2D(detail,filmUV).rgb,wide,spread);
  if(beams>0.)sum+=beams*texture2D(beam,filmUV).rgb;
  gl_FragColor=vec4(sum,1.);
}`;

// Haces en el aire frío. Se recorre la pantalla hacia el sol y sólo suma el
// cielo despejado, de modo que un pino o una cresta abren su propia sombra.
const shafts = `
uniform sampler2D source,rangeMap;
uniform vec3 sunView;
uniform float aspect;
varying vec2 filmUV;
void main(){
  vec2 path=(sunView.xy-filmUV)*.86;
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 sum=vec3(0.);
  float weight=1.,total=0.;
  for(int i=0;i<22;i++){
    vec2 p=filmUV+path*(float(i)+grain)/22.;
    float open=step(.999999,texture2D(rangeMap,p).r);
    sum+=open*weight*min(texture2D(source,p).rgb,vec3(3.2));
    total+=weight;
    weight*=.947;
  }
  vec2 r=(sunView.xy-filmUV)*vec2(aspect,1.);
  float reach=exp(-2.35*dot(r,r));
  gl_FragColor=vec4(sum/total*reach*sunView.z,1.);
}`;

const LEVELS = 5;

export class Bloom {
  constructor(render, uniforms, pass) {
    this.render = render;
    this.u = {
      source: { value: null },
      detail: { value: null },
      spread: { value: 0.6 },
      beam: { value: null },
      beams: { value: 0 },
      aspect: { value: 1 },
      rangeMap: uniforms.rangeMap,
      sunView: uniforms.sunView,
    };
    this.shrink = pass(this.u, shrink);
    this.grow = pass(this.u, grow);
    this.shafts = pass(this.u, shafts);
    this.point = new Vector3();
    this.scenes = [this.shrink, this.grow, this.shafts];
  }
  resize(w, h) {
    if (this.w === w && this.h === h) return;
    this.dispose();
    this.w = w;
    this.h = h;
    const target = (k) =>
      new WebGLRenderTarget(Math.max(2, w >> k), Math.max(2, h >> k), {
        type: HalfFloatType,
        depthBuffer: false,
      });
    this.down = Array.from({ length: LEVELS }, (_, i) => target(i + 1));
    this.up = Array.from({ length: LEVELS - 1 }, (_, i) => target(i + 1));
    this.beam = target(1);
    this.u.aspect.value = w / h;
  }
  dispose() {
    for (const t of [...(this.down ?? []), ...(this.up ?? []), this.beam]) t?.dispose();
    this.down = this.up = this.beam = null;
    this.w = this.h = 0;
  }
  // Posición del sol en la imagen. Fuera del encuadre se atenúa con margen
  // para que el velo entre y salga sin un golpe de luz al girar la cabeza.
  aim(camera, lighting) {
    const p = this.point.copy(lighting.sun).transformDirection(camera.matrixWorldInverse);
    const out = this.u.sunView.value;
    if (p.z > -0.08 || lighting.cloudy) return out.set(0.5, 0.5, 0);
    const e = camera.projectionMatrix.elements;
    const x = 0.5 - (0.5 * (p.x * e[0])) / p.z,
      y = 0.5 - (0.5 * (p.y * e[5])) / p.z;
    const beyond = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) - 0.5;
    out.set(x, y, Math.min(1, Math.max(0, 1 - beyond / 0.32)));
  }
  draw(pyramid, camera) {
    const { gpu } = this.render;
    const { u, down, up } = this;
    const show = (scene, target) => {
      gpu.setRenderTarget(target);
      gpu.render(scene, camera);
    };
    u.source.value = pyramid.texture;
    for (const level of down) {
      show(this.shrink, level);
      u.source.value = level.texture;
    }
    const sunny = u.sunView.value.z > 0.004;
    if (sunny) {
      u.source.value = pyramid.texture;
      show(this.shafts, this.beam);
      u.beam.value = this.beam.texture;
    }
    u.source.value = down[LEVELS - 1].texture;
    for (let i = LEVELS - 2; i >= 0; i--) {
      u.detail.value = down[i].texture;
      u.spread.value = 0.52 + 0.06 * i;
      // Los haces se incorporan en la última ampliación, con el filtro ya
      // hecho, para no ensanchar la silueta que los recorta.
      u.beams.value = sunny && i === 0 ? 1.35 : 0;
      show(this.grow, up[i]);
      u.source.value = up[i].texture;
    }
    return up[0].texture;
  }
}
