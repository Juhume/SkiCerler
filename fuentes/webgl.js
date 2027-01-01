import { vapour, CloudLayer } from './nubes.js';
import { Spindrift } from './ventisca.js';
import { Contact } from './contacto.js';
import { DepthLayer } from './profundidad.js';
import { Snowfall } from './nevada.js';
import { SurfaceFilter } from './filtro.js';
import { FrameBudget } from './rendimiento.js';
import {
  WebGLRenderer,
  WebGLRenderTarget,
  Group,
  Scene,
  ShaderMaterial,
  Texture,
  LinearFilter,
  LinearMipmapLinearFilter,
  DataTexture,
  DepthTexture,
  AlwaysCompare,
  DataArrayTexture,
  CanvasTexture,
  RGFormat,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  Matrix4,
  PlaneGeometry,
  Mesh,
} from 'three';
import { ForestShadows } from './sombras_bosque.js';
import { snowMarks } from './huellas.js';
import { generaTejido } from './tejido.js';
import { Ground, GroundSwitch } from './relieve.js';
import { TerrainBatches } from './lotes.js';
import { stamp } from './pisado.js';
import { sunMap, solar, CharacterShadows } from './sombras.js';
import { clamp } from './dem.js';
import vertex from './vert.glsl';
import atmosphere from './atmosfera.glsl';
import surface from './suelo.glsl';

function grainTexture(pixels = snowMarks()) {
  const map = new DataTexture(pixels, 256, 256, RGBAFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Campo de distancias de la línea piloto en el suelo. El propio fragmento
// del terreno se colorea, así la línea no atraviesa ni flota sobre una loma.
// Eje e ideal ocupan dos capas independientes de la misma textura. Así
// hay una unidad libre para las sombras sin pasar del mínimo de WebGL 2.
function trailTexture(course, { x: originX, y: originZ, z: w, w: h }) {
  const size = 4 * w * h,
    rgba = new Uint8Array(2 * size);
  const err = new Float32Array(w * h);
  stamp(course.line, originX, originZ, w, h, 44, rgba.subarray(0, size), err.fill(44 * 44), 'width');
  stamp(course.ideal, originX, originZ, w, h, 10, rgba.subarray(size), err.fill(100), 'guide');
  const map = new DataArrayTexture(rgba, w, h, 2);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const palette = { novice: '#32d085', easy: '#398ff7', intermediate: '#ff5441', advanced: '#202836', itinerary:'#ffb918' };
export function drawPaths(ctx, paths, size, lineSize) {
  ctx.clearRect(0, 0, size, size);
  const k = size / 8192;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let layer = 0; layer < 3; layer++) {
    for (const t of paths) {
      if ((layer === 1 && t.lift) || (layer === 2 && !t.lift)) continue;
      ctx.beginPath();
      for (const [x, z] of t.line) ctx.lineTo((4096 + x) * k, (4096 + z) * k);
      ctx.setLineDash(t.lift ? [lineSize * 2.7, lineSize * 1.65] : []);
      ctx.strokeStyle =
        layer === 0 ? 'rgba(246,247,234,.9)' : t.lift ? '#253848' : palette[t.level] || '#e3d386';
      ctx.lineWidth = lineSize * (t.lift ? 0.59 : 1) + (layer === 0 ? Math.max(0.7, lineSize * 0.45) : 0);
      ctx.stroke();
    }
  }
}
function imageTexture(img) {
  const tex = new Texture(img);
  tex.flipY = false;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// Dos canales lineales conservan alturas en pasos de 1/16 m sin requerir
// la extensión de interpolación de texturas de coma flotante.
function heightTexture(grid) {
  const stride = grid.n > 1025 ? 2 : 1,
    size = (grid.n - 1) / stride + 1;
  const data = new Uint8Array(2 * size * size);
  for (let j = 0, k = 0; j < grid.n; j += stride) {
    for (let i = 0; i < grid.n; i += stride) {
      const height = Math.round(grid.h[j * grid.n + i] * 16);
      data[k++] = height >>> 8;
      data[k++] = height & 255;
    }
  }
  const t = new DataTexture(data, size, size, RGFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Cada render sobre el destino con MSAA resuelve el color y la profundidad
// de toda la pantalla. Las capas comparten cámara y profundidad, así que
// basta resolver una vez al final. El orden de grupo conserva el orden de
// las transparencias de las estelas y de la nieve que levanta el jugador.
class ViewLayer extends Group {
  constructor(parent, order) {
    super();
    this.renderOrder = order;
    this.matrixAutoUpdate = false;
    parent.add(this);
  }
  show(content) {
    this.visible = !!content;
    if (content && this.children[0] !== content) this.clear().add(content);
  }
}

export class WebScene {
  constructor(canvas, context, dem, light, paths, quality, cover, horizon, compact) {
    this.canvas = canvas;
    this.mode = 'WebGL 2';
    this.gpu = new WebGLRenderer({
      canvas,
      context,
      antialias: false,
      alpha: false,
      logarithmicDepthBuffer: false,
      powerPreference: 'high-performance',
    });
    this.gpu.autoClear = false;
    this.paths = paths;
    this.scene = new Scene();
    this.objects = new Scene();
    this.depth = new DepthLayer();
    this.scene.add(this.depth);
    this.sceneryLayer = new ViewLayer(this.scene, 1);
    this.wakeLayer = new ViewLayer(this.scene, 2);
    this.crossingLayer = new ViewLayer(this.scene, 3);
    this.riderLayer = new ViewLayer(this.scene, 4);
    this.ground = new Ground(dem, 64, 320, 96);
    this.close = new Ground(dem, 32, 158, 42);
    this.fast = new Ground(dem, 16, 92, 18);
    this.transition = new GroundSwitch();
    this.race = false;
    this.slow = 0;
    this.constrained = false;
    const grain = grainTexture();
    const tex = imageTexture(light);
    const values = (this.u = {
      lod: { value: new Vector2() },
      atlas: { value: tex },
      coverMap: { value: imageTexture(cover) },
      horizonMap: { value: imageTexture(horizon) },
      hasResort: { value: true },
      sceneryDepth: { value: null },
      hasShade: { value: false },
      shadeVP: { value: new Matrix4() },
      shadePixel: { value: 1 / 1024 },
      lightSize: { value: light.width },
      grain: { value: grain },
      loom: { value: grainTexture(generaTejido()) },
      vapourMap: { value: vapour() },
      clouds: { value: null },
      screenPixel: { value: new Vector2() },
      skyVolume: { value: false },
      windTime: { value: 0 },
      film: { value: 0 },
      style: { value: 0 },
      winter: { value: 0 },
      trail: { value: null },
      trailBounds: { value: new Vector4() },
      skiArea: { value: null },
      areaUV: { value: new Vector4() },
      passages: { value: 1 },
      rider: { value: new Vector4() },
      bootA: { value: new Vector4() },
      bootB: { value: new Vector4() },
      canopyDepth: { value: null },
      canopyVP: { value: new Matrix4() },
      canopyPixel: { value: 0 },
      tracks: { value: null },
      guiding: { value: 1 },
      showLines: { value: false },
      aerial: { value: new Vector4(0, 0, 0, -1) },
      gridLines: { value: false },
      descent: { value: false },
      snowKind: { value: 0 },
      inv: { value: new Matrix4() },
      world: { value: new Matrix4() },
    });
    // Durante el descenso el compilador puede descartar la topografía
    // y el material de verano. Las variantes leen el mismo relieve y las
    // mismas texturas. Alta y la fotografía usan el programa completo.
    const terrain = {
      uniforms: values,
      vertexShader: vertex,
      fragmentShader: sunMap + atmosphere + surface,
    };
    this.mat = this.allSeasons = new ShaderMaterial(terrain);
    this.snow = ['0.0', '1.0'].map(
      (PISTE_DETAIL) => new ShaderMaterial({ ...terrain, defines: { PISTE_DETAIL } })
    );
    // La nieve de taludes.js. Vale para cualquier calidad y modo.
    this.heaped = new ShaderMaterial({ ...terrain, defines: { HEAP: '' } });
    this.sky = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: true,
        depthWrite: false,
        uniforms: values,
        vertexShader:
          'varying vec3 dir;uniform mat4 inv;uniform mat4 world; void main(){gl_Position=vec4(position.xy,1.,1.);dir=mat3(world)*(inv*vec4(position.xy,1.,1.)).xyz;}',
        fragmentShader:
          '#define VIEW_SKY\n' +
          solar +
          atmosphere +
          '\nvarying vec3 dir;void main(){gl_FragColor=vec4(skyColor(normalize(dir)),1.);}',
      })
    );
    this.sky.frustumCulled = false;
    // Dibujar el cielo detrás del relieve evita sombrear los píxeles cubiertos por montañas.
    this.sky.renderOrder = 9999;
    this.scene.add(this.sky);
    this.quality = quality;
    this.stats = {};
    this.batches = new TerrainBatches(this.scene, this.mat);
    this.compact = compact;
    // La película en coma flotante duplica el ancho de banda del destino con
    // multimuestreo. El móvil conserva el revelado de 8 bits de siempre.
    this.floating =
      !this.compact &&
      this.gpu.extensions.has('EXT_color_buffer_float') &&
      new URLSearchParams(globalThis.location?.search).get('hdr') !== '0';
    this.hdr = false;
  }
  materialMaps(maps) {
    const tile = (image) => {
      const t = imageTexture(image);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = Math.min(this.compact ? 4 : 8, this.gpu.capabilities.getMaxAnisotropy());
      return t;
    };
    const skies = (this.skies = {});
    for (const id of ['manana', 'dia', 'tarde', 'nublado']) {
      const t = (skies[id] = imageTexture(maps[id]));
      t.wrapS = RepeatWrapping;
    }
    const values = {
      sun: new Vector3(),
      lightChannel: new Vector3(),
      sunlight: new Vector3(),
      skylight: new Vector3(),
      haze: new Vector3(),
      glow: new Vector3(),
      cloudiness: 0,
      mist: 1,
      detailLevel: 1,
      solarMap: imageTexture(maps.sol),
      mountainSun: imageTexture(maps.sol_lejano),
      forestSun: imageTexture(maps.arboleda),
      dome: null,
      nearbyHeight: null,
      distantHeight: null,
      snowMap: tile(maps.nieve),
      rockMap: tile(maps.roca),
      timberMap: tile(maps.madera),
      wallMap: tile(maps.muro),
      barkMap: tile(maps.corteza),
    };
    for (const [name, value] of Object.entries(values)) this.u[name] = { value };
    this.surfaceFilter = new SurfaceFilter(this.gpu, values.snowMap, values.rockMap);
    this.characterShadows = new CharacterShadows(this);
    // Los tres samplers de sombra necesitan una textura válida antes de
    // dibujar la primera sombra. Usar una local permite desconectar también
    // su escucha de dispose al perder WebGL y liberar el contexto antiguo.
    const blank = (this.blankShadow = new DepthTexture(1, 1));
    blank.compareFunction = AlwaysCompare;
    blank.needsUpdate = true;
    this.u.bodyDepth.value = this.u.canopyDepth.value = this.u.sceneryDepth.value = blank;
    this.contact = new Contact(this);
    this.cloudLayer = new CloudLayer(this, solar, this.sky.material.vertexShader);
    this.snowfall = new Snowfall(this);
    this.scene.add(this.snowfall.mesh);
    this.spindrift = new Spindrift(this.u);
    this.scene.add(this.spindrift.mesh);
    this.reflectionMaps();
  }
  reflectionMaps() {
    const layers = this.ground.dem.grids;
    for (const [name, index] of [
      ['nearbyHeight', 0],
      ['distantHeight', 2],
    ]) {
      this.u[name].value?.dispose?.();
      this.u[name].value = heightTexture(layers[index]);
    }
  }
  upgradeMap(name, image) {
    if (name === 'pines') {
      this.resort.cards.upgradePines(image);
      return;
    }
    const key = {
      cover: 'coverMap',
      horizon: 'horizonMap',
      light: 'atlas',
      sol: 'solarMap',
      sol_lejano: 'mountainSun',
      arboleda: 'forestSun',
      roca: 'rockMap',
      madera: 'timberMap',
      muro: 'wallMap',
      corteza: 'barkMap',
    }[name];
    // Compartir la misma referencia entre materiales, soltar la antigua
    // asignación de WebGL antes de volver a subir con otras dimensiones.
    const t = this.skies[name] ?? this.u[key].value;
    t.dispose();
    t.image = image;
    t.needsUpdate = true;
    if (name === 'light') this.u.lightSize.value = image.width;
  }
  setLighting(light) {
    this.lighting = light;
    const u = this.u;
    u.sun.value.copy(light.sun);
    u.lightChannel.value.copy(light.channelMask);
    u.passages.value = light.passages;
    u.sunlight.value.fromArray(light.key);
    u.skylight.value.fromArray(light.sky);
    u.haze.value.fromArray(light.haze);
    u.glow.value.fromArray(light.glow);
    u.cloudiness.value = light.cloudy;
    u.mist.value = light.mist;
    const sky = this.skies[light.map];
    // Las cuatro panorámicas no se mezclan. No retener la copia de GPU
    // de otra hora del día en memoria compartida del móvil.
    if (this.compact && u.dome.value !== sky) u.dome.value?.dispose();
    u.dome.value = sky;
  }
  raceLine(course) {
    // Usar el eje redondeado en pantalla, manteniendo el trazado original en datos.
    const a = course.snow;
    const rect = this.u.trailBounds.value;
    if (course.family) {
      if (this.itinerary === course.family) return;
      this.itinerary = course.family;
      const n = 320;
      // Las bajadas de jornada no tienen línea de puertas. Una sola capa
      // cubre todos los ramales visibles a 1 m por texel, también en el cruce.
      const map = (this.dayTrail ??= new DataArrayTexture(new Uint8Array(n * n * 4), n, n, 1));
      map.minFilter = map.magFilter = LinearFilter;
      this.u.trail.value = map;
      this.routeError ??= new Float32Array(n * n);
      rect.set(Infinity, Infinity, n, n);
      return;
    }
    this.itinerary = null;
    rect.set(a.x + 56, a.z + 56, a.w - 113, a.l - 113);
    // Conservar solo la última contrarreloj al entrar en Jornada. En cada
    // llegada se puede volver al menú sin recalcular la textura de la pista.
    if (this.raceCourse !== course) {
      this.raceMap?.dispose();
      this.raceMap = trailTexture(course, rect);
      this.raceCourse = course;
    }
    this.u.trail.value = this.raceMap;
  }
  moveTrail(x, z) {
    const rect = this.u.trailBounds.value;
    const n = rect.z,
      left = Math.round(x / 96) * 96 - n / 2,
      top = Math.round(z / 96) * 96 - n / 2;
    if (rect.x === left && rect.y === top) return;
    const tex = this.u.trail.value,
      data = tex.image.data;
    const err = this.routeError;
    err.fill(27 * 27);
    data.fill(0);
    for (const c of this.itinerary.values()) stamp(c.line, left, top, n, n, 27, data, err, 'width');
    // Fuera de la ventana se ve la cobertura general de pistas de la estación.
    data.fill(0, 0, n * 4);
    data.fill(0, (n - 1) * n * 4);
    for (let i = 1; i < n; i++) data.fill(0, 4 * (n * i - 1), 4 * (n * i + 1));
    rect.set(left, top, n, n);
    tex.needsUpdate = true;
  }
  rider(s, body) {
    if (this.itinerary) this.moveTrail(s.x, s.z);
    this.u.rider.value.set(s.x, s.z, s.y, s.airborne ? Math.max(0.32, 1 - s.height * 0.29) : 1);
    this.riderBody = body;
  }
  // Las normales y la oclusión del valle están horneadas cada 2 m.
  // Preparar en paralelo una copia de 4 m para móviles, sin alterar
  // ninguna cota, la malla próxima, la iluminación solar ni la física.
  async compactLight(img) {
    if (!this.compact || img.width <= 2049) return;
    const size = Math.min(2049, this.gpu.capabilities.maxTextureSize);
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(img, {
          resizeWidth: size,
          resizeHeight: size,
          resizeQuality: 'high',
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
        if (bitmap.width === size && bitmap.height === size) return bitmap;
        bitmap.close?.();
      } catch {
        // Algunos motores permiten ImageBitmap pero no cambian su tamaño.
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;
    context.imageSmoothingQuality = 'high';
    context.drawImage(img, 0, 0, size, size);
    return canvas;
  }
  lightMap(img, compact) {
    const renewed = this.u.atlas.value.image !== img;
    this.u.atlas.value.dispose();
    this.lights?.preview.image.close?.();
    const full = imageTexture(img);
    this.lights = compact ? { full, preview: imageTexture(compact) } : null;
    this.u.atlas.value = full;
    this.u.lightSize.value = img.width;
    if (renewed) this.reflectionMaps();
  }
  suspend() {
    // Three conserva los datos de las mallas. Desvincular sus antiguos
    // búferes antes de reconstruir WebGL evita borrar un recurso de otro
    // contexto al redimensionar un lote o cambiar de pista después.
    const { lens } = this.contact;
    const batches = this.resort.batches;
    const resources = new Set([
      batches.target,
      batches.material.uniforms.designs.value,
      this.blankShadow,
      this.characterShadows.target,
      this.forestShadows?.target,
      this.contact.buffer,
      ...lens.buffers,
      ...(this.cloudLayer.buffers ?? []),
      ...Object.values(this.skies),
      this.dayTrail,
      this.raceMap,
    ]);
    for (const scene of [
      this.scene,
      this.objects,
      batches.scene,
      this.characterShadows.scene,
      this.forestShadows?.scene,
      this.cloudLayer.draw,
      this.contact.scene,
      this.contact.edges,
      lens.reduce,
      lens.measure,
      lens.accumulate,
      ...lens.bloom.scenes,
    ])
      scene?.traverse(({ geometry }) => {
        if (geometry) resources.add(geometry);
      });
    for (const { value } of Object.values(this.u))
      if (value?.isTexture && !value.isRenderTargetTexture && !value.isDepthTexture) resources.add(value);
    lens.reset();
    for (const resource of resources) resource?.dispose();
  }
  restored() {
    // Volver a dibujar el cielo y las sombras, incluso con la cámara quieta.
    if (this.forestShadows) this.forestShadows.base = null;
    this.characterShadows.lastBody = null;
    this.cloudLayer.lastLight = null;
    this.budget?.reset();
    this.wasLive = this.readyMaterials = false;
  }
  selectLight(full) {
    if (!this.lights) return;
    const texture = full ? this.lights.full : this.lights.preview;
    if (texture === this.u.atlas.value) return;
    this.u.atlas.value.dispose();
    this.u.atlas.value = texture;
    this.u.lightSize.value = texture.image.width;
  }
  resize(w, h) {
    this.w = w;
    this.h = h;
    const cap = this.flightLite
      ? 890000
      : this.ultra
        ? this.compact
          ? 2280000
          : 6220800
        : this.race && this.budget
          ? this.budget.active.cap
          : this.race
            ? this.quality === 'alta'
              ? this.compact
                ? 2280000
                : 4096000
              : this.quality === 'baja'
                ? 460000
                : this.slow === 2
                  ? this.constrained
                    ? 510000
                    : 620000
                  : this.slow === 1
                    ? 850000
                    : 1230000
            : this.quality === 'alta'
              ? this.compact
                ? 3850000
                : 4096000
              : this.quality === 'baja'
                ? 765000
                : 2180000;
    const scale =
      this.exportScale ||
      Math.min(
        devicePixelRatio || 1.0,
        Math.sqrt(cap / (w * h)),
        this.ultra ? 2 : this.compact ? 1.55 : 1.75
      );
    if (this.lastWidth !== w || this.lastHeight !== h || this.lastScale !== scale) {
      this.gpu.setDrawingBufferSize(w, h, scale);
      this.u.screenPixel.value.set(1 / this.canvas.width, 1 / this.canvas.height);
      this.lastWidth = w;
      this.lastHeight = h;
      this.lastScale = scale;
    }
  }
  setQuality(q) {
    this.ultra = q === 'ultra';
    this.budget = q === 'auto' ? new FrameBudget(this.compact) : null;
    if (this.race) this.budget?.begin();
    this.profile(this.budget?.active || { quality: this.ultra ? 'alta' : q });
  }
  profile({ quality, slow = 0, constrained = false }) {
    this.quality = quality;
    this.slow = slow;
    this.constrained = constrained;
    this.resize(this.w, this.h);
  }
  prepareView(state) {
    const live = !!(state.skiing || state.riding) && !state.photo;
    const lite = !!(state.air?.lite && this.budget);
    if (lite !== !!this.flightLite) {
      this.flightLite = lite;
      if (this.race === live) this.resize(this.w, this.h);
    }
    if (this.race === live) return;
    if (live && this.compact) this.ground.dispose();
    this.race = live;
    if (this.budget) {
      if (live) this.budget.begin();
      this.profile(live ? this.budget.active : { quality: this.compact ? 'media' : 'alta' });
    } else this.resize(this.w, this.h);
  }
  setupLines(clearance, state) {
    const size = this.compact || state.air ? 2048 : 4096;
    if (this.lines?.width !== size) {
      this.u.tracks.value?.dispose();
      this.lastLineKey = null;
      this.lines = document.createElement('canvas');
      this.lines.width = this.lines.height = size;
      const t = (this.u.tracks.value = new CanvasTexture(this.lines));
      t.flipY = false;
      t.anisotropy = Math.min(8, this.gpu.capabilities.getMaxAnisotropy());
    }
    const distanceWidth = clamp((clearance + 270) * 0.00265, 2.4, 18);
    const width = state.air
      ? (4.55 * size) / 4096
      : (Math.pow(1.35, Math.round(Math.log(distanceWidth) / Math.log(1.35))) * size) / 4096;
    const key = [state.paths, state.focusPath?.id, state.air?.id, width].join('-');
    if (key === this.lastLineKey) return;
    this.lastLineKey = key;
    const c = this.lines.getContext('2d');
    drawPaths(c, state.air?.tracks ?? (state.paths ? this.paths : []), size, width);
    const line = state.focusPath?.line;
    if (line) {
      const k = size / 8192;
      c.beginPath();
      c.setLineDash([]);
      for (const [x, z] of line) c.lineTo((4096 + x) * k, (4096 + z) * k);
      c.strokeStyle = '#fff9ea';
      c.lineWidth = width * 2.15;
      c.stroke();
      c.strokeStyle = '#ff5428';
      c.lineWidth = width * 1.52;
      c.stroke();
    }
    this.u.tracks.value.needsUpdate = true;
  }
  tune(dt, countdown) {
    this.countdown = countdown;
    if (this.budget) {
      if (
        this.race &&
        this.budget.sample(
          dt,
          this.w * this.h * Math.min(devicePixelRatio || 1, this.compact ? 1.55 : 1.75) ** 2,
          countdown
        )
      ) {
        this.profile(this.budget.active);
      }
      return;
    }
  }
  cinemaRange(camera, photo) {
    const zoom = Math.min(1.48, Math.max(1, 42 / camera.fov));
    return Math.round(232 * zoom * (photo ? 1.19 : 1));
  }
  raceGround() {
    const { quality, slow } = this.budget?.fresh ? this.budget.initial : (this.budget?.active ?? this);
    const g = quality === 'alta' ? this.close : this.fast;
    g.range =
      g === this.close
        ? this.ultra
          ? this.compact
            ? 268
            : 296
          : 232
        : slow === 2 || quality === 'baja'
          ? 71
          : slow === 1
            ? 83
            : 96;
    return g;
  }
  // El programa de la nieve añadida se enlaza sin parar el juego. Mientras
  // tanto se ven las piezas de siempre.
  prepareHeaps(camera) {
    if (this.heapsReady === undefined) {
      this.heapsReady = false;
      const target = new WebGLRenderTarget(1, 1),
        before = this.gpu.getRenderTarget();
      this.gpu.setRenderTarget(target);
      this.gpu
        .compileAsync(new Mesh(new PlaneGeometry(1, 1), this.heaped), camera, this.scene)
        .then(() => (this.heapsReady = true));
      this.gpu.setRenderTarget(before);
      target.dispose();
    }
    return this.heapsReady;
  }
  prepareMaterials(camera, body) {
    const gpu = this.gpu;
    if (this.readyMaterials || this.compact || !gpu.extensions.has('KHR_parallel_shader_compile')) return;
    this.readyMaterials = true;
    const batches = this.resort.batches;
    const shade = (this.forestShadows ??= new ForestShadows(this));
    if (!shade.target) shade.setup();
    this.characterShadows.prepare(body);
    // Los programas de paisaje y esquiador se enlazan para una textura
    // lineal y el de oclusión ambiental para la salida a pantalla.
    // Un destino de 1 píxel basta para elegir la variante de cada material.
    const target = new WebGLRenderTarget(1, 1);
    const before = gpu.getRenderTarget();
    try {
      gpu.setRenderTarget(target);
      gpu.compile(this.objects, camera);
      gpu.compile(this.cloudLayer.draw, camera);
      gpu.compile(this.contact.lens.accumulate, camera);
      gpu.compile(this.contact.lens.reduce, camera);
      gpu.compile(this.contact.lens.measure, camera);
      this.depth.update(this.batches, this.resort, this.canvas.width * this.canvas.height);
      gpu.compile(this.scene, camera);
      this.prepareHeaps(camera);
      for (const snow of this.snow) gpu.compile(new Mesh(body.geo, snow), camera, this.scene);
      gpu.compile(batches.scene, camera);
      gpu.compile(new Mesh(body.geo, batches.shade), batches.shadowCam, batches.scene);
      gpu.compile(this.characterShadows.scene, this.characterShadows.cam);
      gpu.compile(shade.scene, shade.light);
    } finally {
      gpu.setRenderTarget(before);
      target.dispose();
    }
    gpu.compile(this.contact.scene, camera);
    gpu.compile(this.contact.edges, camera);
  }
  render(camera, state) {
    // Muestras subpíxel en el plano de proyección. Toda la escena, incluido
    // el cielo, usa el mismo rayo sin desplazar la cámara ni el esquiador.
    if (!this.exportOffset) return this.draw(camera, state);
    const [x, y] = this.exportOffset;
    const m = camera.projectionMatrix;
    const left = m.elements[8],
      top = m.elements[9];
    try {
      m.elements[8] += (2 * x) / this.canvas.width;
      m.elements[9] += (2 * y) / this.canvas.height;
      camera.projectionMatrixInverse.copy(m).invert();
      this.draw(camera, state);
    } finally {
      m.elements[8] = left;
      m.elements[9] = top;
      camera.projectionMatrixInverse.copy(m).invert();
    }
  }
  draw(camera, state) {
    const start = this.observer && performance.now();
    this.prepareView(state);
    const live = this.race;
    this.selectLight(state.photo || this.quality === 'alta');
    const lite = this.flightLite;
    const p = camera.position;
    const isNear = state.skiing || (this.quality !== 'alta' && p.y - this.ground.dem.get(p.x, p.z) < 390);
    const desired = live ? this.raceGround() : isNear ? this.close : this.ground;
    const continuous = live && this.wasLive && !state.cut;
    this.wasLive = live;
    const g = this.transition.select(desired, camera, continuous && this.budget && !this.countdown);
    const u = this.u;
    if (!live)
      g.range = isNear
        ? this.quality === 'alta'
          ? 232
          : this.quality === 'baja' || this.slow
            ? 138
            : this.compact
              ? 144
              : 159
        : this.quality === 'alta'
          ? 448
          : this.quality === 'baja'
            ? 282
            : this.compact
              ? 290
              : 332;
    if (lite) g.range = Math.min(g.range, 313);
    // Un teleobjetivo aumenta el tamaño en pantalla de los bloques del valle.
    // Conservar la pendiente medida al acercarnos y en las copias impresas.
    if (this.quality === 'alta' && g === this.close && (state.cinema || state.photo)) {
      g.range = this.cinemaRange(camera, state.photo);
    }
    const blocks = g.update(camera, live && !state.cut);
    u.inv.value.copy(camera.projectionMatrixInverse);
    u.world.value.copy(camera.matrixWorld);
    u.lod.value.set(g.range, g.vertical);
    u.style.value = state.style;
    u.windTime.value = state.seconds || 0;
    u.winter.value = state.style === 1 ? 1 : 0;
    u.gridLines.value = state.contours;
    // La pista de portada se pinta con el perfil de la guía. Solo hace
    // falta el lienzo de trazados al mostrar la red de pistas.
    u.showLines.value = state.paths || !!state.focusPath || !!state.air?.tracks.length;
    if (state.air) u.aerial.value.set(...state.air.color, state.air.progress);
    else u.aerial.value.w = -1;
    u.guiding.value = state.guide;
    u.descent.value = state.skiing;
    u.detailLevel.value = lite
      ? 1
      : state.photo || this.quality === 'alta'
        ? 2
        : this.quality === 'baja' || (live && this.slow === 2)
          ? 0
          : 1;
    const piste =
      u.detailLevel.value < 2 &&
      live &&
      state.skiing &&
      state.style === 1 &&
      this.resort.active &&
      !u.showLines.value &&
      !state.contours;
    const material = piste ? this.snow[u.detailLevel.value] : this.allSeasons;
    if (material !== this.mat) {
      this.mat = material;
      this.batches.dress(material);
    }
    // Conservar los dos relieves, la resolución de origen y las mipmaps.
    // En equipos lentos limitar las lecturas oblicuas sólo durante el
    // descenso. Las fotografías siempre recuperan el filtro completo.
    this.surfaceFilter.apply(live && u.detailLevel.value === 0, live && this.slow === 1);
    const area = this.resort.grooming;
    if (this.resort.groomed && this.areaVersion !== area.version) {
      const texture = (u.skiArea.value ??= new DataTexture(area.data, area.size, area.size, RGBAFormat));
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
      this.areaVersion = area.version;
    }
    u.areaUV.value.set(area.x || 0, area.z || 0, 1 / area.size, Number(this.resort.groomed));
    u.hasResort.value = this.resort.active;
    u.snowKind.value = state.surface === 'suelta' ? 1 : state.surface === 'dura' ? -1 : 0;
    // La nevada de escritorio va antes: donde ya nieva, la ventisca sólo
    // pone los granos que corren a ras de pista.
    if (this.windEnabled === false) this.snowfall.mesh.visible = this.spindrift.mesh.visible = false;
    else {
      this.snowfall.update(camera, state);
      this.spindrift.update(camera, state, this);
    }
    if (state.skiing && !state.freeSki) this.gateWind?.update(camera, state, this);
    if (u.showLines.value) this.setupLines(g.above, state);
    else if (live && this.lines) {
      // La ruta de la portada usa un lienzo y una textura de 2048 o
      // 4096 píxeles de lado. En pista las huellas usan su propio mapa.
      u.tracks.value.dispose();
      u.tracks.value = null;
      this.lines.width = this.lines.height = 1;
      this.lines = null;
    }
    const uploaded =
      g.reused && this.lastGround === g
        ? { draws: this.stats.draws, changed: 0 }
        : this.batches.update(g.cells, blocks);
    this.lastGround = g;
    if (
      this.resort.active &&
      g.above < 380 &&
      (state.photo || (this.quality !== 'baja' && (!live || this.slow < 2)))
    ) {
      const shade = (this.forestShadows ??= new ForestShadows(this));
      shade.draw(camera, live);
    } else u.canopyPixel.value = 0;
    this.characterShadows.draw(state.skiing ? this.riderBody : this.resort.batches.hero);
    this.resort.batches.shadow(
      camera,
      this.resort.active && this.resort.near && (state.photo || this.quality !== 'baja'),
      state.photo || this.quality === 'alta',
      !live
    );
    this.sceneryLayer.show(this.resort.active && this.resort.batches.view(state.style === 1));
    this.wakeLayer.show(state.wake?.scene);
    this.crossingLayer.show(state.crossing?.scene);
    this.riderLayer.show(state.skiing && this.objects);
    this.cloudLayer.render(this, camera, state);
    this.contact.begin(camera, state);
    this.gpu.clear();
    // Los pinos situados detrás del jugador ya han proyectado su sombra.
    // Para la vista se seleccionan otros ejemplares del mismo lote.
    const station = this.resort.batches;
    try {
      if (this.resort.active) station.viewStats = station.clip(camera);
      const pixels = live && !this.compact ? this.canvas.width * this.canvas.height : 0;
      this.depth.update(this.batches, this.resort, pixels);
      this.gpu.render(this.scene, camera);
    } finally {
      station.restore();
    }
    this.contact.end(camera);
    this.stats = { ...g.stats, ...uploaded, generated: g.generated + this.transition.prepared };
    this.observer?.drawn(start);
  }
}
