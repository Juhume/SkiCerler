import { Group, Mesh, ShaderMaterial } from 'three';
import { cutout } from './acabados.js';

const solid = 'void main(){gl_FragColor=vec4(0.);}';
const masked = `
  uniform sampler2D designs;
  varying vec2 coord;
  void main(){
    ${cutout}
    gl_FragColor=vec4(0.);
  }`;

// Una sola escena y una sola resolución MSAA. La GPU puede descartar
// fragmentos ocultos antes de calcular la luz y el material de la nieve.
// Las posiciones ya están en coordenadas de la estación. Se comparten
// tanto las mallas como los parámetros que las animan en cada imagen.
export class DepthLayer extends Group {
  constructor() {
    super();
    this.renderOrder = -1;
    this.matrixAutoUpdate = false;
    this.visible = false;
    this.materials = new Map();
    this.enabled = new URLSearchParams(globalThis.location?.search).get('profundidad') !== '0';
  }
  include({ geometry, material }, printed) {
    let depth = this.materials.get(material);
    if (!depth) {
      depth = new ShaderMaterial({
        vertexShader: material.vertexShader,
        fragmentShader: printed ? masked : solid,
        uniforms: material.uniforms,
        side: material.side,
        colorWrite: false,
      });
      this.materials.set(material, depth);
    }
    let mesh = this.children[this.used++];
    if (!mesh) {
      mesh = new Mesh(geometry, depth);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.add(mesh);
    } else {
      mesh.geometry = geometry;
      mesh.material = depth;
    }
  }
  update({ pages, banks }, resort, pixels) {
    this.used = 0;
    // Por debajo de 1,2 Mpx el coste de repetir vértices supera el ahorro.
    // En las resoluciones mayores compensa incluir las copas más densas.
    if (this.enabled && pixels >= 1200000) {
      for (const { mesh } of pages) if (mesh.visible) this.include(mesh, false);
      for (const mesh of banks) if (mesh.visible) this.include(mesh, false);
      if (pixels >= 2200000 && resort.active) {
        const { print, scene } = resort.batches;
        const far = resort.forest.far?.mesh;
        for (const mesh of scene.children) {
          if (
            !mesh.visible ||
            (mesh.material !== print && mesh !== far && mesh !== resort.forest.far?.cross)
          )
            continue;
          const g = mesh.geometry;
          if (Math.min(g.index.count, g.drawRange?.count ?? Infinity) * g.instanceCount >= 3600)
            this.include(mesh, true);
        }
      }
    }
    while (this.children.length > this.used) this.remove(this.children.at(-1));
    this.visible = this.used > 0;
  }
}
