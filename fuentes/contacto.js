import {
  CustomBlending,
  DepthTexture,
  Group,
  HalfFloatType,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SrcColorFactor,
  Vector2,
  WebGLRenderTarget,
  ZeroFactor,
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
      settled: { value: 0 },
      taps: { value: 16 },
    });
    this.lens = new Lens(render, u);
    this.edges = new Scene();
    // Primer transparente de la escena. En ese momento lo opaco ya está entero.
    this.creases = new Group();
    this.creases.renderOrder = -9;
    this.creases.visible = false;
    render.scene.add(this.creases);
    const geometry = new PlaneGeometry(2, 2);
    for (const [scene, fragmentShader, options] of [
      [this.scene, shader],
      [this.edges, smoothing],
      [
        this.creases,
        shader,
        {
          defines: { CREASES: 1 },
          transparent: true,
          blending: CustomBlending,
          blendSrc: ZeroFactor,
          blendDst: SrcColorFactor,
        },
      ],
    ]) {
      const screen = new Mesh(
        geometry,
        new ShaderMaterial({
          uniforms: u,
          depthWrite: false,
          depthTest: false,
          vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader,
          ...options,
        })
      );
      screen.frustumCulled = false;
      scene.add(screen);
    }
    this.creases.children[0].onBeforeRender = () => this.settle();
  }
  // Ningún transparente escribe profundidad, así que la que hay al acabar lo
  // opaco es la definitiva: se resuelve aquí y ya no hace falta al final.
  settle() {
    const { state, properties } = this.render.gpu;
    const gl = this.render.gpu.getContext();
    const { width: w, height: h } = this.buffer;
    const { __webglMultisampledFramebuffer: many, __webglFramebuffer: one } = properties.get(this.buffer);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, many);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, one);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    state.bindFramebuffer(gl.FRAMEBUFFER, many);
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
    // El teléfono y los equipos sin multimuestreo propio la aplican al final.
    const settled = hdr && !r.compact && !!r.gpu.properties.get(this.buffer).__webglMultisampledFramebuffer;
    this.creases.visible = settled;
    this.buffer.resolveDepthBuffer = !settled;
    u.settled.value = settled ? 1 : 0;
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
