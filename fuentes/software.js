import { Vector3 } from 'three';
import { Ground } from './relieve.js';
import { Silhouette } from './esquiador.js';
import { snowMarks } from './huellas.js';
import { clamp } from './dem.js';
import { palette } from './webgl.js';

const tiles = ['nieve', 'roca', 'madera', 'muro', 'corteza'];

function texels(map, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  try {
    ctx.drawImage(map, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  } finally {
    // Los píxeles ya son independientes. Liberar el respaldo antes del
    // siguiente mapa, aunque el recolector aún conserve el objeto.
    c.width = c.height = 0;
  }
}

// Alternativa local para entornos que no pueden abrir un contexto WebGL 2.
// Se conservan el búfer de profundidad, el movimiento 3D y la simulación.
export class Software {
  static async compile(data) {
    const log = globalThis.cerlerObserva;
    const id = log?.begin('wasm');
    try {
      const bytes = Uint8Array.fromBase64
        ? Uint8Array.fromBase64(data.raster)
        : Uint8Array.from(atob(data.raster), (v) => v.charCodeAt(0));
      // Chrome 113 para Android rechaza un módulo de este tamaño si se
      // compila de forma síncrona. Hacerlo mientras se decodifican los mapas.
      const { instance } = await WebAssembly.instantiate(bytes);
      data.raster = null;
      log?.end(id, { bytes: bytes.length });
      return instance.exports;
    } catch (error) {
      log?.fail(id, error);
      throw error;
    }
  }
  constructor(canvas, dem, light, data, api, compact) {
    this.canvas = canvas;
    this.dem = dem;
    this.api = api;
    this.compact = compact;
    this.context = canvas.getContext('2d', { alpha: false });
    this.ground = new Ground(dem, 16, 92, 36);
    this.close = new Ground(dem, 8, 42, 12);
    this.slow = 0;
    this.samples = 0;
    this.elapsed = 0;
    this.revision = 0;
    this.mode = 'CPU · WebAssembly';
    this.paths = data.paths;
    this.quality = 'media';
    this.live = false;
    const mem = api.memory.buffer;
    this.vertex = new Float32Array(mem, api.buffer(), 16384 * 7);
    this.faces = new Uint16Array(mem, api.indices(), 16384 * 7);
    this.view = new Float32Array(mem, api.camera(), 16);
    this.depth = new Float32Array(mem, api.zbuffer(), 2400000);
    // Antes de dibujar el suelo, el búfer de vértices está libre. La máscara
    // se escribe directamente sobre el canal que lee snowPass, sin copias.
    this.shadow = Silhouette.fromWasm(api);
    this.tr = new Vector3();
    this.lightMap(light);
  }
  materialMaps(maps) {
    const api = this.api;
    for (const [k, name] of tiles.entries()) this.tile(k, maps[name]);
    new Uint8Array(api.memory.buffer, api.material(5), 256 * 256 * 4).set(snowMarks());
    api.mipmaps();
    // Los tres atlas ya tienen un canal alfa libre en WebAssembly. Guardar
    // ahí la visibilidad de la hora elegida evita otros 18 MB de memoria lineal.
    this.masks = [
      [api.atlas(), texels(maps.sol, this.size, this.size)],
      [api.horizon(), texels(maps.sol_lejano, 1025, 1025)],
      [api.forest(), this.forestMap(maps.arboleda)],
    ];
    this.skies = Object.fromEntries(
      ['manana', 'dia', 'tarde', 'nublado'].map((name) => [name, maps[name]])
    );
  }
  tile(index, map) {
    const api = this.api;
    new Uint8Array(api.memory.buffer, api.material(index), 256 * 256 * 4).set(texels(map, 256, 256));
  }
  forestMap(map) {
    const forest = texels(map, 1024, 2048);
    const split = 1024 * 1024 * 4;
    const api = this.api;
    new Uint8Array(api.memory.buffer, api.land(), split).set(forest.subarray(split));
    return forest.slice(0, split);
  }
  upgradeMap(name, image) {
    const api = this.api;
    this.revision++;
    // Los RGB y la máscara solar llegan de forma independiente. Al cambiar
    // uno, restaurar el alfa de la hora elegida, sea cual sea el orden.
    const mask = name === 'sol' ? 0 : name === 'sol_lejano' || name === 'horizon' ? 1 : 2;
    if (name === 'light') return this.lightMap(image);
    if (name === 'cover') this.coverMap(image);
    else if (name === 'horizon') this.contextMap(image);
    else if (name === 'arboleda') this.masks[2][1] = this.forestMap(image);
    else if (name === 'sol' || name === 'sol_lejano') {
      const side = mask ? 1025 : this.size;
      this.masks[mask][1] = texels(image, side, side);
    } else if (name === 'pines') {
      const half = 2048 * 1024 * 4;
      new Uint8Array(api.memory.buffer, api.letters() + half, half).set(texels(image, 2048, 1024));
      return;
    } else if (name in this.skies) {
      this.skies[name] = image;
      if (this.lighting.map === name) this.setLighting(this.lighting);
      return;
    } else {
      const index = tiles.indexOf(name);
      if (index < 0) throw new Error('Material desconocido: ' + name);
      this.tile(index, image);
      this.updateMips = true;
      return;
    }
    this.solarChannel(this.masks[mask], this.lighting.channel);
  }
  solarChannel(mask, channel) {
    const [ptr, source] = mask;
    const target = new Uint8Array(this.api.memory.buffer, ptr, source.length);
    for (let i = 0; i < source.length; i += 4) target[i + 3] = source[i + channel];
  }
  setLighting(light) {
    if (light.channel !== this.lighting?.channel)
      for (const mask of this.masks) this.solarChannel(mask, light.channel);
    this.lighting = light;
    const api = this.api;
    new Float32Array(api.memory.buffer, api.daylight(), 21).set([
      ...light.sun.toArray(),
      ...light.projection.toArray(),
      ...light.sky,
      ...light.key,
      ...light.haze,
      ...light.glow,
      light.mist,
      light.cloudy,
      light.passages,
    ]);
    api.lightSnow();
    new Uint8Array(api.memory.buffer, api.environment(), 1024 * 256 * 4).set(
      texels(this.skies[light.map], 1024, 256)
    );
    this.revision++;
    this.background = null;
  }
  lightMap(light) {
    this.revision++;
    // La máscara solar comparte dimensiones y canal alfa con la luz. El
    // atlas móvil de 1025 se amplía una vez para usar el mismo paso que el valle.
    const n = (this.size = this.compact ? 1537 : Math.min(1537, light.width));
    const api = this.api;
    new Uint8Array(api.memory.buffer, api.atlas(), n * n * 4).set(texels(light, n, n));
    if (this.lighting) this.solarChannel(this.masks[0], this.lighting.channel);
    this.reflectionMaps();
  }
  reflectionMaps() {
    this.background = null;
    const api = this.api;
    // Mismo relieve que la imagen WebGL, diezmado para la reflexión.
    for (const id of [0, 1]) {
      const grid = this.dem.grids[id * 2];
      const heights = new Uint16Array(api.memory.buffer, api.reflectionData(id), 513 * 513);
      const step = (grid.n - 1) / 512;
      for (let j = 0, k = 0; j < grid.n; j += step) {
        for (let i = 0; i < grid.n; i += step) heights[k++] = Math.round(grid.h[j * grid.n + i] * 16);
      }
    }
  }
  coverMap(map) {
    new Uint8Array(this.api.memory.buffer, this.api.forest(), 1024 * 1024 * 4).set(texels(map, 1024, 1024));
  }
  contextMap(map) {
    new Uint8Array(this.api.memory.buffer, this.api.horizon(), 1025 * 1025 * 4).set(
      texels(map, 1025, 1025)
    );
  }
  raceLine(course) {
    this.course = course;
    this.lines = course.line;
    if (course.open) {
      // Una sola llamada a WASM y una sola ventana para toda la red.
      // Separar los ejes evita pisar nieve en línea recta entre dos pistas.
      this.lines = [];
      const gap = [0, 0, -1, -1];
      for (const { line } of course.family.values()) {
        this.lines.push(gap, ...line);
      }
      this.lines.push(gap);
    }
    this.skier = null;
    this.readyField = false;
  }
  prepareSnow() {
    const day = !!this.course.route;
    // El búfer WASM tiene tamaño fijo. En una jornada solo son visibles las
    // estrías próximas. La física sigue consultando toda la superficie.
    let a = this.course.snow;
    if (day) {
      this.windowX = Math.round(this.skier.x / 128) * 128;
      this.windowZ = Math.round(this.skier.z / 128) * 128;
      a = { x: this.windowX - 216, z: this.windowZ - 216, w: 433, l: 433 };
    }
    const fields = day ? [this.lines] : [this.lines, this.course.ideal];
    for (const [j, line] of fields.entries()) {
      for (let i = 0; i < line.length; i++) {
        this.vertex[i * 4] = line[i][0];
        this.vertex[i * 4 + 1] = line[i][1];
        this.vertex[i * 4 + 2] = line[i][2] ?? 16;
        this.vertex[i * 4 + 3] = line[i][3] ?? 16;
      }
      if (!this.api.field(a.x + 56, a.z + 56, a.w - 113, a.l - 113, line.length, j))
        throw Error('Campo de distancias demasiado grande');
    }
    this.readyField = true;
  }
  rider(s, body) {
    this.skier = s;
    if (body?.photograph) body.photoShadow(s);
    else if (body) {
      this.shadow.begin(s, this.lighting);
      this.shadow.project(body);
    }
  }
  resize(width, height) {
    this.previous = null;
    this.refineAt = 0;
    this.width = width;
    this.height = height;
    this.config(false);
  }
  config(panning) {
    this.background = null;
    this.panning = panning;
    const { width, height } = this;
    const ratio = this.quality === 'alta' ? (this.live ? 0.92 : 1.55) : this.quality === 'baja' ? 0.64 : 1;
    const cap = this.live
      ? this.slow === 2
        ? 91000
        : this.slow === 1
          ? 148000
          : 235000
      : panning
        ? 162000
        : 845000;
    const scale =
      this.exportScale ||
      Math.min(
        ratio * Math.sqrt(cap / (width * height)),
        Math.sqrt(2350000 / (width * height)),
        this.live ? 1 : 1.6
      );
    const w = (this.w = Math.max(2, Math.floor(width * scale)));
    const h = (this.h = Math.max(2, Math.floor(height * scale)));
    this.canvas.width = w;
    this.canvas.height = h;
    this.image = new ImageData(
      new Uint8ClampedArray(this.api.memory.buffer, this.api.pixels(), w * h * 4),
      w,
      h
    );
  }
  setQuality(name) {
    this.quality = name;
    this.resize(this.width, this.height);
  }
  stroke(cam, points, color, width, active = false, dash = false) {
    const c = this.context;
    const a = this.view,
      w = this.w,
      h = this.h,
      dem = this.dem;
    let line = false;
    c.beginPath();
    c.setLineDash(dash ? [5, 4] : []);
    for (let i = 0; i < points.length; i++) {
      const [x, z] = points[i],
        y = dem.get(x, z) + 0.4;
      const dz = -(a[2] * x + a[6] * y + a[10] * z + a[14]);
      if (dz < 1.6) {
        line = false;
        continue;
      }
      const tr = this.tr.set(x, y, z).project(cam);
      const u = (tr.x + 1) * w * 0.5,
        v = (1 - tr.y) * h * 0.5;
      if (u < 0 || u >= w || v < 0 || v >= h) {
        line = false;
        continue;
      }
      const d = this.depth[(v | 0) * w + (u | 0)];
      if (d > 0 && 1 / d < dz - Math.max(2.5, dz * 0.029)) {
        line = false;
        continue;
      }
      if (line) c.lineTo(u, v);
      else c.moveTo(u, v);
      line = true;
    }
    c.lineCap = c.lineJoin = 'round';
    if (active) {
      c.lineWidth = width + Math.max(1.4, width * 0.54);
      c.strokeStyle = 'rgba(255,251,231,.92)';
      c.stroke();
    }
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  tune(dt) {
    if (!this.live || this.quality !== 'media' || dt <= 0 || dt > 0.4) return;
    this.samples++;
    this.elapsed += dt;
    if (this.elapsed < 1.15 || this.samples < 8) return;
    const fps = this.samples / this.elapsed;
    this.samples = 0;
    this.elapsed = 0;
    const prev = this.slow;
    if (fps < 32) this.slow = Math.min(2, this.slow + (fps < 17 ? 2 : 1));
    if (fps > 55) this.slow = Math.max(0, this.slow - 1);
    if (prev !== this.slow) this.resize(this.width, this.height);
  }
  render(cam, state) {
    const start = this.observer && performance.now();
    if (this.updateMips) {
      this.api.mipmaps();
      this.updateMips = false;
    }
    const live = state.skiing && !state.photo;
    if (this.live !== live) {
      this.live = live;
      this.samples = this.elapsed = 0;
      this.resize(this.width, this.height);
    }
    const stationary =
      this.previous?.equals(cam.matrixWorldInverse) && this.focal === cam.projectionMatrix.elements[5];
    const panning = !state.skiing && !state.still && !!this.previous && !stationary;
    if (panning !== this.panning) this.config(panning);
    const g = this.live || panning ? this.close : this.ground,
      api = this.api,
      c = this.context,
      w = this.w,
      h = this.h;
    g.range = panning
      ? 47
      : this.live
        ? this.slow
          ? 34
          : 42
        : this.quality === 'alta'
          ? 184
          : this.quality === 'baja'
            ? 75
            : 134;
    const p = cam.position;
    const look = state.style + +this.resort.active * 8 + this.revision * 16 + g.range * 1024;
    const key = look + ':' + Number(state.contours) + ':' + this.resort.revision;
    const reusable = !state.skiing && !panning && this.resort.active && this.resort.animate;
    const shaded =
      !this.live &&
      !panning &&
      this.resort.active &&
      this.resort.near &&
      (state.photo || this.quality !== 'baja');
    const layers = this.resort.batches;
    const background = this.background;
    const cached = reusable && stationary && background?.key === key;
    if (cached) {
      this.image.data.set(background.color);
      this.depth.set(background.depth);
    } else {
      const patches = g.update(cam);
      this.view.set(cam.matrixWorldInverse.elements);
      api.begin(
        w,
        h,
        cam.projectionMatrix.elements[5] * h * 0.5,
        state.style,
        +state.contours,
        g.range,
        g.vertical,
        p.x,
        p.z,
        this.size,
        g.cells,
        +(this.live || (panning && !state.contours)),
        +this.resort.active
      );
      for (const block of patches) {
        if (block.look !== look) {
          this.vertex.set(block.out);
          api.prelight();
          block.paint = this.vertex.slice(0, block.out.length);
          block.look = look;
        } else this.vertex.set(block.paint);
        api.tile(block.step);
      }
      api.skyPass();
      // Reutilizar color y profundidad del relieve fijo entre dos pasos de los
      // vehículos. Cualquier movimiento o tesela nueva invalida ambos búferes.
      this.refineAt = panning ? performance.now() + 95 : 0;
      if (!this.live && !panning && !state.contours && state.style < 2) {
        const { groomed, grooming } = this.resort;
        if (groomed && this.areaVersion !== grooming.version) {
          new Uint8Array(api.memory.buffer, api.nearby(), grooming.data.length).set(grooming.data);
          this.areaVersion = grooming.version;
        }
        api.landscape(p.y, +groomed, grooming.x || 0, grooming.z || 0);
      }
      if (reusable) {
        if (shaded) layers.shadeCPU(cam, false, false);
        layers.paintCPU(state.style === 1, false, false);
        this.background ??= {
          color: new Uint8ClampedArray(this.image.data.length),
          depth: new Float32Array(w * h),
        };
        this.background.key = key;
        this.background.color.set(this.image.data);
        this.background.depth.set(this.depth.subarray(0, w * h));
      } else this.background = null;
      if (!this.live) {
        this.previous ??= cam.matrixWorldInverse.clone();
        this.previous.copy(cam.matrixWorldInverse);
        this.focal = cam.projectionMatrix.elements[5];
      }
    }
    if (state.skiing) {
      const s = this.skier;
      if (
        !this.readyField ||
        (this.course.route && (Math.abs(s.x - this.windowX) > 64 || Math.abs(s.z - this.windowZ) > 64))
      )
        this.prepareSnow();
      const dim = s.airborne ? Math.max(0.32, 1 - s.height * 0.29) : 1;
      const kind = state.surface === 'suelta' ? 1 : state.surface === 'dura' ? -1 : 0;
      api.snowPass(
        p.y,
        s.x,
        s.y,
        s.z,
        dim,
        state.guide,
        kind,
        this.quality === 'alta' || state.photo ? 1 : this.slow === 2 ? 3 : 2,
        this.shadow.width
      );
    }
    if (shaded) layers.shadeCPU(cam, state.photo, reusable ? true : undefined, cached);
    if (reusable) layers.paintCPU(state.style === 1, false, true);
    else this.resort.draw();
    if (state.skiing || state.wake || state.crossing) {
      for (const group of [state.wake?.bodies, state.crossing?.bodies, state.skiing ? this.bodies : null]) {
        if (!group) continue;
        for (const obj of group) {
          if (!obj.mesh.visible) continue;
          this.vertex.set(obj.data.subarray(0, obj.n * 7));
          this.faces.set(obj.index.subarray(0, obj.j));
          api.objects(obj.n, obj.j, Number(!!obj.blend), obj.effect || 0);
        }
      }
    }
    c.putImageData(this.image, 0, 0);
    if (state.air) {
      c.save();
      for (const path of state.air.tracks) {
        const [x, z] = path.line[0];
        c.globalAlpha = clamp((this.dem.base(x, z) - 2790 + 1530 * state.air.progress) / 122, 0, 0.92);
        if (c.globalAlpha > 0)
          this.stroke(cam, path.line, palette[path.level], Math.max(1.35, w / 530), true);
      }
      c.restore();
    }
    if (state.paths)
      for (const path of this.paths) {
        this.stroke(
          cam,
          path.line,
          path.lift ? '#0c1825' : palette[path.level] || '#e3d386',
          Math.max(1, w / 560),
          false,
          path.lift
        );
      }
    if (state.focusPath) this.stroke(cam, state.focusPath.line, '#ff5428', clamp(w / 280, 2.4, 6), true);
    if (state.guide > 0 && !state.skiing)
      this.stroke(
        cam,
        this.course.line,
        state.air ? state.track.def.color : '#ff5222',
        clamp(w / 280, 2.4, 5.5),
        true
      );
    this.stats = g.stats;
    this.observer?.drawn(start);
  }
}
