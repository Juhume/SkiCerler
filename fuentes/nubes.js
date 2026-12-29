import weather from './nubes.glsl';
import {
  Matrix4,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGFormat,
  RepeatWrapping,
} from 'three';

// Campo periódico en tres dimensiones. La misma nube se ve desde las dos
// vertientes. La textura sólo contiene la estructura interna del vapor,
// la distribución a escala del valle se comparte con las sombras del suelo.
export function vapour() {
  const size = 64,
    mask = size - 1;
  const cells = new Float32Array(size ** 3);
  let seed = 121391;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  for (let n = 8; n <= size; n *= 2) {
    const values = Float32Array.from({ length: n ** 3 }, random);
    // Muestreo separable. El último segmento vuelve al primer nodo sin
    // costura y el peso de cada frecuencia cae al duplicar la resolución.
    const left = new Int32Array(size),
      right = new Int32Array(size),
      f = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const t = (i * n) / size;
      left[i] = Math.floor(t);
      right[i] = (left[i] + 1) % n;
      const a = t - left[i];
      f[i] = a * a * (3 - 2 * a);
    }
    const row = new Float32Array(n);
    const weight = Math.pow(8 / n, 0.84);
    let at = 0;
    for (let z = 0; z < size; z++) {
      for (let y = 0; y < size; y++) {
        const a = (left[z] * n + left[y]) * n;
        const b = (left[z] * n + right[y]) * n;
        const c = (right[z] * n + left[y]) * n;
        const d = (right[z] * n + right[y]) * n;
        for (let x = 0; x < n; x++) {
          const u = values[a + x] * (1 - f[y]) + values[b + x] * f[y];
          const v = values[c + x] * (1 - f[y]) + values[d + x] * f[y];
          row[x] = u * (1 - f[z]) + v * f[z];
        }
        for (let x = 0; x < size; x++) {
          cells[at++] += weight * (row[left[x]] * (1 - f[x]) + row[right[x]] * f[x] - 0.5);
        }
      }
    }
  }
  // Segundo canal, envolventes de convección. Expandir desde cada
  // núcleo evita buscar los 27 vecinos por vóxel. Las burbujas a ambos
  // lados de la costura pertenecen al mismo frente de condensación.
  const bytes = new Uint8ClampedArray(2 * cells.length);
  for (let i = 0; i < cells.length; i++) bytes[2 * i] = 127.5 + 197 * cells[i];
  for (let i = 0; i < 1152; i++) {
    const x = random() * size,
      y = random() * size,
      z = random() * size;
    const r = 2.1 + 3.42 * random();
    const scale = 1 / (r * r);
    for (let k = Math.floor(z - r); k <= z + r; k++) {
      const dz = (k - z) ** 2;
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        const d2 = (j - y) ** 2 + dz;
        if (d2 >= r * r) continue;
        const row = ((k & mask) * size + (j & mask)) * size;
        for (let l = Math.floor(x - r); l <= x + r; l++) {
          const v = 1 - ((l - x) ** 2 + d2) * scale;
          const index = 2 * (row + (l & mask)) + 1;
          if (v * 255 > bytes[index]) bytes[index] = v * 255;
        }
      }
    }
  }
  const texture = new Data3DTexture(new Uint8Array(bytes.buffer), size, size, size);
  texture.format = RGFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// El coste depende del cielo visible. Integrar en una superficie menor y
// acumular sobre la propia nube mantiene la arista de la montaña a resolución
// completa. Nunca se acumula el personaje, el telesilla ni un elemento del HUD.
export class CloudLayer {
  constructor(scene, solar, vertexShader) {
    const u = (this.u = {
      ...scene.u,
      history: { value: null },
      previousSky: { value: new Matrix4() },
      weatherPixel: { value: new Vector2() },
      retention: { value: 0 },
      phaseSky: { value: 0 },
      refreshSky: { value: -1 },
      elapsedSky: { value: 0 },
    });
    this.draw = new Scene();
    const material = new ShaderMaterial({
      uniforms: u,
      vertexShader,
      fragmentShader: solar + weather,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.mesh.frustumCulled = false;
    this.draw.add(this.mesh);
    this.origin = new Vector3();
  }
  render(renderer, camera, state) {
    const { gpu, u, canvas } = renderer;
    const high = u.detailLevel.value > 1;
    // Antes de suprimir el volumen por completo, conservar el relieve
    // de las nubes con una integración más pequeña en el perfil automático.
    const economise = u.detailLevel.value === 0;
    const sparse = !!(state.cinema && renderer.budget && !renderer.constrained);
    const enabled = (!economise || sparse) && !u.cloudiness.value && state.style < 2;
    u.skyVolume.value = enabled;
    if (!enabled) {
      this.lastLight = null;
      if (this.buffers) {
        this.buffers.forEach((b) => b.dispose());
        this.buffers = this.u.history.value = u.clouds.value = null;
      }
      return;
    }
    const ratio = Math.min(
      high ? 0.58 : economise ? 0.295 : 0.41,
      Math.sqrt((high ? 683000 : economise ? 79000 : 238000) / (canvas.width * canvas.height))
    );
    const width = Math.max(1, Math.round(canvas.width * ratio));
    const height = Math.max(1, Math.round(canvas.height * ratio));
    if (!this.buffers || this.buffers[0].width !== width || this.buffers[0].height !== height) {
      this.buffers?.forEach((b) => b.dispose());
      this.buffers = [0, 1].map(() => new WebGLRenderTarget(width, height, { depthBuffer: false }));
      this.lastLight = null;
      this.u.weatherPixel.value.set(1 / width, 1 / height);
    }
    const m = this.u;
    const time = u.windTime.value;
    const valid =
      this.lastLight === renderer.lighting &&
      Math.abs(time - this.lastTime) < 0.35 &&
      camera.position.distanceToSquared(this.origin) < 1800 &&
      !state.photo &&
      !state.cut;
    // Rotar el cuarto de la cuadrícula que recibe rayos nuevos. Los
    // bordes que entran al girar y el primer plano de cada corte siempre
    // se integran por completo. Las fotos y las pausas conservan todos
    // los rayos de la toma fija.
    const streaming = valid && !state.still && (state.skiing || state.riding);
    m.refreshSky.value = streaming ? (m.refreshSky.value + 1) % 4 : -1;
    m.elapsedSky.value = valid ? time - this.lastTime : 0;
    m.retention.value = streaming ? 0.36 : valid ? 0.763 : 0;
    m.phaseSky.value = renderer.exportOffset
      ? renderer.exportOffset[0] + 0.5
      : valid
        ? (m.phaseSky.value + 0.61803399) % 1
        : 0;
    m.history.value = this.buffers[1].texture;
    const before = gpu.getRenderTarget();
    gpu.setRenderTarget(this.buffers[0]);
    gpu.render(this.draw, camera);
    gpu.setRenderTarget(before);
    u.clouds.value = this.buffers[0].texture;
    m.previousSky.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.origin.copy(camera.position);
    this.lastTime = time;
    this.lastLight = renderer.lighting;
    this.buffers.reverse();
  }
}
