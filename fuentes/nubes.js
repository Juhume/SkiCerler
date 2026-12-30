import weather from './nubes.glsl';
import {
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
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

// Sólo para las variantes experimentales de ?nubes=. Un ciclo inicial
// renueva los cuatro grupos de 16 × 16 antes de diferir un cálculo.
class CloudRefresh {
  constructor(fixed) {
    this.fixed = fixed;
    this.rotation = new Quaternion();
    this.refreshed = new Float64Array(4);
    this.phase = -1;
    this.warm = 0;
    this.skips = 0;
  }
  reuse(layer, renderer, camera, time, age, dt, next) {
    if (this.warm < 4 || !(dt > 0) || !(age > 0) || age > 0.065 || renderer.exportOffset) return false;
    if (this.fixed) return !this.skips;
    // La próxima oportunidad de tocar este grupo llegará en cuatro
    // fotogramas. No diferirlo si ya estaría envejecido para entonces.
    if (this.skips >= 2 || time - this.refreshed[next] + 4 * dt > 0.15) return false;
    const p = camera.projectionMatrix.elements;
    if (p[8] || p[9]) return false;

    // La reproyección del shader es exacta para una profundidad intermedia.
    // Aproximar en píxeles la diferencia de paralaje entre base y techo de la
    // nube. El desplazamiento es relativo al viento de cloudPoint.
    const eye = camera.position,
      anchor = layer.origin;
    const h = 3560 - Math.max(eye.y, anchor.y);
    if (h < 120) return false;
    const travel = Math.hypot(eye.x - anchor.x - 4.7 * age, eye.y - anchor.y, eye.z - anchor.z + 1.7 * age);
    const { width, height } = renderer.canvas;
    const focal = 0.5 * Math.max(width * p[0], height * p[5]);
    const parallax = (focal * travel * 1710) / (h * (h + 1710));
    const turn = focal * Math.sqrt(8 * Math.max(0, 1 - Math.abs(camera.quaternion.dot(this.rotation))));
    const zoom =
      0.5 * Math.max(width * Math.abs(this.fx / p[0] - 1), height * Math.abs(this.fy / p[5] - 1));

    // Contraste estimado de luz directa y difusa. Proteger especialmente
    // los bordes a contraluz sin sincronizar la GPU para leer la imagen.
    const { sun, key, sky } = renderer.lighting;
    const m = camera.matrixWorld.elements;
    const facing = Math.max(0, -m[8] * sun.x - m[9] * sun.y - m[10] * sun.z);
    const direct = 0.213 * key[0] + 0.715 * key[1] + 0.072 * key[2];
    const diffuse = 0.213 * sky[0] + 0.715 * sky[1] + 0.072 * sky[2];
    const contrast = 1 + (0.45 * (direct - diffuse)) / (direct + diffuse) + 0.8 * facing ** 4;
    // Reservar medio intervalo de movimiento a la velocidad reciente.
    const projected = (parallax / 1.15 + turn / 22 + zoom / 7) * (1 + (0.5 * dt) / age);
    return age / 0.075 + contrast * projected < 1;
  }
  select(layer, renderer, camera, time, streaming) {
    const dt = time - this.frame;
    this.frame = time;
    const next = (this.phase + 1) % 4;
    if (streaming && this.reuse(layer, renderer, camera, time, time - layer.lastTime, dt, next)) {
      this.skips++;
      // Mantener la fase del ruido y la cuadrícula del dibujo normal.
      // Al girar no se arrastra un desfase de las imágenes anteriores.
      if (!this.fixed) this.phase = next;
      return 4;
    }
    this.skips = 0;
    this.phase = streaming ? next : -1;
    this.warm = streaming ? this.warm + 1 : 0;
    if (streaming) this.refreshed[next] = time;
    const p = camera.projectionMatrix.elements;
    this.fx = p[0];
    this.fy = p[5];
    this.rotation.copy(camera.quaternion);
    return this.phase;
  }
}

// El coste depende del cielo visible. Integrar en una superficie menor y
// acumular sobre la propia nube mantiene la arista de la montaña a resolución
// completa. Nunca se acumula el personaje, el telesilla ni un elemento del HUD.
export class CloudLayer {
  constructor(scene, solar, vertexShader) {
    const mode = new URLSearchParams(globalThis.location?.search).get('nubes');
    if (mode === 'fija' || mode === 'adaptativa') this.refresh = new CloudRefresh(mode === 'fija');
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
    m.refreshSky.value = this.refresh
      ? this.refresh.select(this, renderer, camera, time, streaming)
      : streaming
        ? (m.refreshSky.value + 1) % 4
        : -1;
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
    // Si sólo reproyectamos, presentar el resultado pero conservar el
    // último origen y su textura. Encadenar filtros difuminaría los bordes.
    if (m.refreshSky.value === 4) return;
    m.previousSky.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.origin.copy(camera.position);
    this.lastTime = time;
    this.lastLight = renderer.lighting;
    this.buffers.reverse();
  }
}
