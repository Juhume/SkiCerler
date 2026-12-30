import temporal from './temporal.glsl';
import { Bloom } from './destello.js';
import {
  HalfFloatType,
  UnsignedByteType,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from 'three';

// Reducir la imagen fuera de las interfaces. El RGB almacena potencia
// luminosa y el alfa log2 de luminancia. Las mipmaps integran los dos
// campos en la GPU sin esperar la lectura de un solo píxel en la CPU.
const reduce = `
uniform sampler2D frame;
varying vec2 filmUV;
vec4 sampleLight(vec2 p){
  vec3 c=texture2D(frame,p).rgb;
  vec3 energy=min(c*c,vec3(40.));
  float y=dot(energy,vec3(.2126,.7152,.0722));
  return vec4(energy,1.+.125*log2(max(.003907,y)));
}
void main(){
  vec2 d=1./vec2(textureSize(frame,0));
  vec2 e=vec2(d.x,-d.y);
  gl_FragColor=.25*(sampleLight(filmUV+d)+sampleLight(filmUV-d)+sampleLight(filmUV+e)+sampleLight(filmUV-e));
}`;

// Un interior oscuro y una ladera al sol necesitan exposiciones distintas.
// El recorrido es pequeño para que la nieve siga siendo blanca. Guardar la
// fracción por separado permite adaptaciones lentas incluso en RGBA8.
const meter = `
uniform sampler2D reduction,prior;
uniform float retention;
varying vec2 filmUV;
void main(){
  float mean=textureLod(reduction,vec2(.5),14.).a;
  vec2 old=texture2D(prior,vec2(.5)).rg;
  float memory=dot(old,vec2(1.,1./255.));
  float target=clamp(.5+(.837-mean)*3.15,.269,.934);
  float level=mix(target,memory,retention);
  gl_FragColor=vec4(floor(level*255.)/255.,fract(level*255.),0.,1.);
}`;

function pass(uniforms, fragmentShader) {
  const scene = new Scene();
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      vertexShader: `varying vec2 filmUV;
        void main(){ filmUV=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    })
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  return scene;
}

export class Lens {
  constructor(render, uniforms) {
    this.render = render;
    this.previous = new Matrix4();
    this.eye = new Vector3();
    this.u = Object.assign(uniforms, {
      reduction: { value: null },
      prior: { value: null },
      exposure: { value: null },
      retention: { value: 0 },
      reproject: { value: new Matrix4() },
      subject: { value: new Vector3() },
      shutter: { value: 0 },
      finish: { value: 1 },
      previousWeight: { value: 0 },
      previousFrame: { value: null },
      film: { value: 0 },
      bloom: { value: null },
      sunView: { value: new Vector3() },
      sunColor: render.u.glow ?? { value: new Vector3(1, 1, 1) },
    });
    this.accumulate = pass(this.u, temporal);
    this.reduce = pass(this.u, reduce);
    this.measure = pass(this.u, meter);
    this.bloom = new Bloom(render, this.u, pass);
    this.buffers = [0, 1].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false }));
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
  }
  reset() {
    this.releaseHistory();
    this.bloom.dispose();
    this.u.bloom.value = null;
    this.pyramid?.dispose();
    this.pyramid = this.u.reduction.value = this.light = null;
  }
  releaseHistory() {
    this.history?.forEach((b) => b.dispose());
    this.history = this.u.previousFrame.value = null;
  }
  begin(camera, state) {
    const { lighting, u: scene, canvas } = this.render;
    const u = this.u;
    const w = Math.ceil(canvas.width / 4),
      h = Math.ceil(canvas.height / 4);
    const type = this.render.hdr ? HalfFloatType : UnsignedByteType;
    if (
      !this.pyramid ||
      this.pyramid.width !== w ||
      this.pyramid.height !== h ||
      this.pyramid.texture.type !== type
    ) {
      this.reset();
      this.pyramid = new WebGLRenderTarget(w, h, {
        type,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        depthBuffer: false,
      });
      u.reduction.value = this.pyramid.texture;
    }
    const dt = state.seconds - this.clock;
    const live = !!(state.skiing || state.riding);
    const valid =
      live &&
      this.live &&
      this.light === lighting &&
      !state.cut &&
      !state.photo &&
      dt >= 0 &&
      dt < 0.23 &&
      camera.position.distanceToSquared(this.eye) < 225 &&
      Math.abs(camera.fov - this.fov) < 5 &&
      camera.quaternion.angleTo(this.rotation) < 0.24;
    u.retention.value = valid ? Math.exp(-dt * 2.3) : 0;
    // Aprovechar las posiciones subpíxel del desplazamiento real. En
    // reposo se conserva la imagen fija sin hacer vibrar la proyección.
    const temporal =
      live &&
      !state.photo &&
      !state.still &&
      !this.render.compact &&
      this.render.quality === 'alta' &&
      state.style === 1;
    u.previousWeight.value = temporal && this.history && valid && dt > 0.001 ? 1 : 0;
    if (temporal) {
      if (
        !this.history ||
        this.history[0].width !== canvas.width ||
        this.history[0].height !== canvas.height
      ) {
        this.releaseHistory();
        this.history = [0, 1].map(
          () => new WebGLRenderTarget(canvas.width, canvas.height, { type, depthBuffer: false })
        );
        u.previousWeight.value = 0;
      }
    } else if (this.history) this.releaseHistory();
    u.finish.value = state.style === 1 ? 1 : 0;
    u.film.value = this.render.hdr ? 1 : 0;
    if (this.render.hdr) {
      this.bloom.resize(w, h);
      this.bloom.aim(camera, lighting);
    }
    // Reconstruir en el espacio de la cámara para evitar cancelaciones a
    // 2.000 m de cota. Una pausa o un corte nunca arrastran el plano anterior.
    u.reproject.value.multiplyMatrices(this.previous, camera.matrixWorld);
    u.shutter.value =
      valid && !this.reduced.matches && !state.stable && dt > 0.001
        ? Math.min(1.35, (state.cinema ? 0.017 : 0.011) / dt)
        : 0;
    if (state.skiing) {
      const rider = scene.rider.value;
      u.subject.value.set(rider.x, rider.z + 0.85, rider.y).applyMatrix4(camera.matrixWorldInverse);
    } else if (state.subject) {
      u.subject.value.copy(state.subject).applyMatrix4(camera.matrixWorldInverse);
    } else u.subject.value.set(0, 0, 0);
    this.previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.eye.copy(camera.position);
    (this.rotation ??= camera.quaternion.clone()).copy(camera.quaternion);
    this.live = live;
    this.light = lighting;
    this.clock = state.seconds;
    this.fov = camera.fov;
  }
  develop(camera) {
    const gpu = this.render.gpu;
    if (this.history) {
      this.u.previousFrame.value = this.history[1].texture;
      gpu.setRenderTarget(this.history[0]);
      gpu.render(this.accumulate, camera);
      this.u.frame.value = this.history[0].texture;
      this.history.reverse();
    }
    gpu.setRenderTarget(this.pyramid);
    gpu.render(this.reduce, camera);
    if (this.render.hdr) this.u.bloom.value = this.bloom.draw(this.pyramid, camera);
    this.u.prior.value = this.buffers[1].texture;
    gpu.setRenderTarget(this.buffers[0]);
    gpu.render(this.measure, camera);
    this.u.exposure.value = this.buffers[0].texture;
    this.buffers.reverse();
  }
}
