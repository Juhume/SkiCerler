import { ViewEnvelope } from './visibilidad.js';
import { Catalogue } from './taller.js';
import { Batches } from './mallas.js';
import { Scree } from './canchales.js';
import { Forest } from './bosque.js';
import { SkiLifts } from './remontes.js';
import { Lodges } from './refugios.js';
import { Labels } from './rotulos.js';
import { TrailSigns } from './balizas.js';
import { Grooming } from './pisado.js';
import { Skiers } from './bajadas.js';
import { SnowBanks } from './taludes.js';
import { Nets } from './redes.js';

export class Resort {
  constructor(render, dem, data, pines) {
    this.dem = dem;
    this.renderer = render;
    this.models = data.models ? new Catalogue(data.models) : null;
    this.cpu = !render.gpu;
    this.batches = new Batches(render);
    this.banks = render.gpu && render.batches ? new SnowBanks(render, dem) : null;
    this.nets = this.banks && !render.compact ? new Nets(render, dem, this.batches) : null;
    this.envelope = new ViewEnvelope();
    this.cards = new Labels(this.batches, data, pines);
    this.forest = new Forest(data.forest);
    this.scree = !this.cpu && data.scree ? new Scree(data.scree) : null;
    this.lifts = new SkiLifts(data.resort.lifts, data.resort.houses);
    this.lodges = new Lodges(data.resort.houses);
    this.trails = new TrailSigns(data);
    this.skiers = new Skiers(data.visitors);
    this.data = data.resort;
    this.grooming = new Grooming(data.paths, this);
    this.revision = 0;
    this.stats = {};
    this.active = true;
    this.animate = false;
  }
  installModels(parts) {
    this.models = new Catalogue(parts);
    // Renovar la selección de instancias, aunque la cámara esté inmóvil.
    this.revision++;
  }
  // El descarte en planta evita consultar la cota de objetos situados en
  // otras pistas. La prueba final sigue usando la distancia tridimensional.
  distanceAtGround(x, z, offset, r, far, fixed) {
    const p = this.camera.position;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 > far * far) return -1;
    // La cota de descarte procede del relieve base. La de apoyo puede
    // incluir una tesela más fina o la nieve preparada de la pista.
    if (!fixed || this.revision === undefined)
      return this.distance(x, this.dem.base(x, z) + offset, z, r, far);
    if (fixed.baseRevision !== this.revision) {
      fixed.baseY = this.dem.base(x, z);
      fixed.baseRevision = this.revision;
    }
    return this.distance(x, fixed.baseY + offset, z, r, far);
  }
  // Cota, radio de la esfera de visibilidad y distancia máxima en metros.
  // Los objetos cercanos también se conservan detrás de la cámara si su
  // sombra puede entrar en la parte visible.
  distance(x, y, z, r, far) {
    const pos = this.camera.position;
    const dx = x - pos.x,
      dy = y - pos.y,
      dz = z - pos.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d > far * far) return -1;
    if ((!this.cpu || !this.state.skiing || this.state.photo) && d < (45 + r) * (45 + r))
      return Math.sqrt(d);
    if (this.envelope?.active) r += this.envelope.padding(Math.sqrt(d) + r);
    const a = this.view;
    const forward = -(a[2] * dx + a[6] * dy + a[10] * dz);
    if (forward < -r) return -1;
    if (Math.abs(a[0] * dx + a[4] * dy + a[8] * dz) > forward * this.tanX + this.padX * r) return -1;
    if (Math.abs(a[1] * dx + a[5] * dy + a[9] * dz) > forward * this.tanY + this.padY * r) return -1;
    return Math.sqrt(d);
  }
  hidden(x, y, z) {
    const p = this.camera.position;
    for (let i = 1; i <= 5; i++) {
      const k = i / 6;
      if (this.dem.base(p.x + (x - p.x) * k, p.z + (z - p.z) * k) > p.y + (y - p.y) * k + 24) return true;
    }
    return false;
  }
  prepare(camera, state) {
    this.renderer.prepareView?.(state);
    state.crossing = null;
    this.active = state.resort && state.style < 2;
    this.groomed = false;
    const view = this.envelope;
    if (!this.active) {
      view.active = this.animate = false;
      this.stats = {};
      this.banks?.hide();
      this.nets?.hide();
      return;
    }
    const dem = this.dem;
    if (this.snow !== dem.snow || this.version !== dem.revision || this.detail !== dem.detailed) {
      this.revision++;
      this.snow = dem.snow;
      this.version = dem.revision;
      this.detail = dem.detailed;
    }
    // Al empezar un viaje en silla la cámara salta al embarque. El corte tapa
    // lo que cueste terminar ese andén, que se vería a medio hacer.
    const chair = state.riding ? (state.chair?.id ?? true) : null;
    this.departing = chair !== null && chair !== this.chair;
    this.chair = chair;
    if (this.departing) view.revision = -1;
    // En marcha, la nieve de los andenes se hace a ratos.
    const calm =
      state.photo || state.cut || this.renderer.countdown || !(state.skiing || state.riding || state.air);
    if (this.banks?.work(this, calm ? 8 : 0.8)) view.revision = -1;
    this.nets?.work(this, calm ? 4 : 0.4);
    this.camera = camera;
    this.state = state;
    this.view = camera.matrixWorldInverse.elements;
    this.tanX = 1 / camera.projectionMatrix.elements[0];
    this.padX = Math.hypot(1, this.tanX);
    this.tanY = 1 / camera.projectionMatrix.elements[5];
    this.padY = Math.hypot(1, this.tanY);
    this.quality =
      state.photo || this.renderer.quality === 'alta'
        ? 2
        : this.renderer.quality === 'baja' || (state.skiing && this.renderer.slow === 2)
          ? 0
          : 1;
    const p = camera.position;
    this.clearance = p.y - dem.get(p.x, p.z);
    this.near = state.skiing || this.clearance < 130;
    this.groomed = this.clearance < 60 && state.style === 1 && (!this.cpu || !state.skiing || state.photo);
    if (this.groomed) this.grooming.update(p.x, p.z, !this.cpu && state.skiing);
    // Actualizar los elementos móviles con su reloj y cámara de este
    // fotograma. Sólo se conserva la selección de elementos fijos.
    const moving = !this.cpu && !state.photo && (state.skiing || state.riding);
    if (
      moving &&
      !state.cut &&
      view.revision === this.revision &&
      view.quality === this.quality &&
      view.nearby === this.near &&
      view.style === state.style &&
      view.track === state.track &&
      view.free === state.freeSki &&
      view.skiing === state.skiing &&
      view.company === state.company &&
      view.observer === state.observer &&
      view.contains(camera)
    ) {
      this.move();
      return;
    }
    view.capture(camera, moving);
    view.revision = this.revision;
    view.quality = this.quality;
    view.nearby = this.near;
    view.style = state.style;
    view.track = state.track;
    view.free = state.freeSki;
    view.skiing = state.skiing;
    view.company = state.company;
    view.observer = state.observer;
    this.animate = false;
    this.stats = {};
    this.batches.clear();
    this.banks?.begin();
    this.nets?.begin();
    this.forest.place(this);
    this.scree?.place(this);
    this.lifts.place(this);
    this.lodges.place(this);
    this.trails.place(this);
    this.skiers.place(this);
    this.banks?.finish();
    this.nets?.finish();
    this.finish(false);
  }
  move() {
    this.batches.clear(true);
    this.lifts.move(this);
    this.lodges.move(this);
    this.skiers.move(this);
    this.finish(true);
  }
  finish(moving) {
    this.batches.finish(moving);
    Object.assign(this.stats, this.batches.stats);
    if (this.stats.forestBatch) {
      this.stats.instances += this.stats.forestBatch;
      this.stats.triangles += 2 * (this.stats.forestBatch + this.stats.forestCross);
      this.stats.groups += this.stats.forestGroups;
    }
  }
  draw() {
    if (!this.active) return;
    this.batches.paintCPU(this.state.style === 1, false);
  }
}
