import {
  DepthTexture,
  HalfFloatType,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import shader from './contacto.glsl';
import smoothing from './antialias.glsl';
import { Lens } from './optica.js';

// La fotometría y las sombras métricas se resuelven en cada material.
// Esta pasada recupera la luz ambiente que ocluyen los objetos próximos.
export class Contact {
  constructor(render) {
    this.render = render;
    const gpu = render.gpu;
    this.samples = Math.min(gpu.capabilities.maxSamples, 4);
    this.scene = new Scene();
    const u = (this.uniforms = {
      frame: { value: null },
      rangeMap: { value: null },
      pixel: { value: new Vector2() },
      extent: { value: new Vector2() },
      clipRange: { value: new Vector2() },
      lens: { value: 1 },
      amount: { value: 1 },
      taps: { value: 16 },
    });
    this.lens = new Lens(render, u);
    this.edges = new Scene();
    const geometry = new PlaneGeometry(2, 2);
    for (const [scene, fragmentShader] of [
      [this.scene, shader],
      [this.edges, smoothing],
    ]) {
      const screen = new Mesh(
        geometry,
        new ShaderMaterial({
          uniforms: u,
          depthWrite: false,
          depthTest: false,
          vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader,
        })
      );
      screen.frustumCulled = false;
      scene.add(screen);
    }
  }
  begin(camera, state) {
    const r = this.render;
    const high = state.photo || r.quality === 'alta';
    const { width: w, height: h } = r.canvas;
    const use =
      (r.resort.near || state.skiing || state.riding || (high && state.style === 1)) &&
      state.style < 2 &&
      (high ||
        (!r.compact && r.quality !== 'baja' && (!r.race || !r.slow || (state.cinema && r.slow === 1)))) &&
      w * h <=
        (r.ultra ? (r.compact ? 2280000 : 6220800) : r.compact ? 1340000 : high ? 4096000 : 2500000) &&
      w > 0 &&
      h > 0;
    // El lienzo de presentación sólo recibe un rectángulo. Reservar
    // el multimuestreo y la profundidad legible para las vistas que sí
    // los consumen, sin duplicar la reserva en el propio lienzo.
    // El formato y la exposición cambian a la vez. Los materiales leen «film»
    // para saber si pueden escribir por encima del blanco.
    const hdr = use && r.floating;
    r.u.film.value = hdr ? 1 : 0;
    if (
      !this.buffer ||
      this.buffer.width !== w ||
      this.buffer.height !== h ||
      this.active !== use ||
      r.hdr !== hdr
    ) {
      this.buffer?.dispose();
      if (this.active) this.lens.reset();
      this.buffer = new WebGLRenderTarget(
        w,
        h,
        use
          ? {
              depthTexture: new DepthTexture(w, h),
              samples: this.samples,
              ...(hdr && { type: HalfFloatType }),
              minFilter: NearestFilter,
              magFilter: NearestFilter,
            }
          : {}
      );
    }
    this.active = use;
    r.hdr = hdr;
    const u = this.uniforms;
    u.frame.value = this.buffer.texture;
    u.rangeMap.value = this.buffer.depthTexture;
    u.pixel.value.set(1 / w, 1 / h);
    r.gpu.setRenderTarget(this.buffer);
    if (!use) return;
    u.clipRange.value.set(camera.near, 1 - camera.near / camera.far);
    const p = camera.projectionMatrix.elements;
    u.extent.value.set(1 / p[0], 1 / p[5]);
    u.lens.value = p[5] * h * 0.5;
    u.taps.value = high ? 20 : r.race ? 10 : 14;
    u.amount.value = r.lighting.cloudy ? 1.04 : 0.895;
    this.lens.begin(camera, state);
  }
  end(camera) {
    const gpu = this.render.gpu;
    if (this.active) this.lens.develop(camera);
    gpu.setRenderTarget(null);
    gpu.render(this.active ? this.scene : this.edges, camera);
  }
}
