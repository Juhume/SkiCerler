import {
  BufferAttribute,
  DepthTexture,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  LessEqualCompare,
  UnsignedIntType,
} from 'three';

// Segunda escala de sombra para la vegetación. Vista desde el sol, cada
// silueta se lee del atlas de Blender y se apoya en el mismo suelo que el
// árbol visible. El búfer de profundidad proyecta incluso sobre taludes.
const vert = `
 attribute vec4 tree,info;
 uniform vec3 sun;
 varying vec2 uvTree;
 void main(){
   vec2 axis=normalize(vec2(-sun.z,sun.x));
   float width=tree.w*length(info.xy)*.256;
   vec2 xz=tree.xz+axis*width*position.x;
   float y=tree.y-.52+(tree.w+.52)*(position.y*1.028-.017);
   gl_Position=projectionMatrix*viewMatrix*vec4(xz.x,y,xz.y,1.);
   uvTree=vec2(info.w*256.+128.+position.x*126.,1532.-position.y*506.)/2048.;
 }`;
const frag = `
 uniform sampler2D designs;
 varying vec2 uvTree;
 void main(){
   if(texture2D(designs,uvTree).a<.275)discard;
   gl_FragColor=vec4(1.);
 }`;

export class ForestShadows {
  constructor(render) {
    this.render = render;
    this.pos = new Vector3(Infinity, Infinity, Infinity);
    this.sun = new Vector3();
    this.scene = new Scene();
    this.updates = 0;
    this.count = 0;
    this.blocks = [];
  }
  setup() {
    const { u, resort, compact } = this.render;
    const g = new InstancedBufferGeometry();
    g.setIndex([0, 1, 2, 2, 3, 0]);
    g.setAttribute(
      'position',
      new BufferAttribute(new Float32Array([-1, 1, 0, 1, 1, 0, 1, 0, 0, -1, 0, 0]), 3)
    );
    const data = new Float32Array(8 * resort.forest.count);
    const stream = (this.stream = new InstancedInterleavedBuffer(data, 8, 1));
    stream.setUsage(DynamicDrawUsage);
    g.setAttribute('tree', new InterleavedBufferAttribute(stream, 4, 0));
    g.setAttribute('info', new InterleavedBufferAttribute(stream, 4, 4));
    const material = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      side: DoubleSide,
      colorWrite: false,
      uniforms: { sun: u.sun, designs: resort.batches.print.uniforms.designs },
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    const width = compact ? 1024 : 1536;
    const r = compact ? 464 : 576;
    this.light = new OrthographicCamera(-r, r, r, -r, 1, 3300);
    const depthTexture = new DepthTexture(width, width, UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
    depthTexture.compareFunction = LessEqualCompare;
    this.target = new WebGLRenderTarget(width, width, {
      format: RedFormat,
      depthTexture,
      magFilter: NearestFilter,
      minFilter: NearestFilter,
    });
  }
  draw(camera, live) {
    const { resort, gpu, u } = this.render;
    const p = camera.position,
      sun = u.sun.value;
    const { forest, dem } = resort;
    const refresh = !live && this.revision !== resort.revision && !dem.pending.size;
    if (
      !refresh &&
      this.base === dem.grids[0] &&
      this.surface === dem.snow &&
      this.sun.equals(sun) &&
      this.pos.distanceToSquared(p) < 96 * 96
    ) {
      u.canopyPixel.value = this.count ? 1 / this.target.width : 0;
      return;
    }
    this.base = dem.grids[0];
    this.surface = dem.snow;
    this.revision = resort.revision;
    this.sun.copy(sun);
    this.pos.copy(p);
    this.blocks.length = 0;
    // Incluir los árboles fuera de cámara que proyectan en la parte
    // visible. El fundido se completa a 735 m del ojo. El margen cubre
    // el avance de la cámara y la sombra larga de última hora de la tarde.
    for (const cell of forest.cells) {
      const dx = cell.x + 64 - p.x,
        dz = cell.z + 64 - p.z;
      if (dx * dx + dz * dz < 1032 * 1032) this.blocks.push(cell);
    }
    if (!this.blocks.length) {
      this.count = 0;
      u.canopyPixel.value = 0;
      return;
    }
    if (!this.target) this.setup();
    const { stream, target, light } = this;
    let size = 0;
    for (const cell of this.blocks) {
      const points = forest.instances(cell, resort);
      stream.array.set(points, size);
      size += points.length;
    }
    this.count = this.mesh.geometry.instanceCount = size / 8;
    this.updates++;
    stream.clearUpdateRanges();
    stream.addUpdateRange(0, size);
    stream.needsUpdate = true;
    const side = new Vector3(-sun.z, 0, sun.x).normalize();
    const up = new Vector3().crossVectors(sun, side);
    const pivot = p.clone();
    const step = (2 * light.right) / target.width;
    for (const dir of [side, up]) {
      const t = pivot.dot(dir);
      pivot.addScaledVector(dir, Math.round(t / step) * step - t);
    }
    light.position.copy(pivot).addScaledVector(sun, 1650);
    light.lookAt(pivot);
    light.updateMatrixWorld(true);
    u.canopyVP.value.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
    u.canopyPixel.value = 1 / target.width;
    const last = gpu.getRenderTarget();
    gpu.setRenderTarget(target);
    gpu.clear();
    gpu.render(this.scene, light);
    gpu.setRenderTarget(last);
    // La precarga puede compilar el material desde la portada antes de
    // que exista el búfer de profundidad. Publicarlo sólo tras el primer uso.
    u.canopyDepth.value = target.depthTexture;
  }
}
