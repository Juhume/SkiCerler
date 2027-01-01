import { clamp, smooth } from './dem.js';
import { palette } from './webgl.js';
import { pointOnAxis } from './perfil_pista.js';
import { alongSlope } from './camara.js';
import { FlightLoad } from './rendimiento.js';
import { t as say } from './idioma.js';

// Posiciones locales (este, cota, sur) y óptica de cada ladera. La toma de
// Ampriu mira valle abajo, desde el otro lado de la pista de debutantes.
// Una pista sin toma propia hereda la de Cogulla llevada a su ladera.
const shots = {
  cogulla: [-3305, 2503, -1369, 46],
  labert: [-3550, 2600, -2900, 46],
  marmotas: [-2060, 2775, 7, 46],
  ampriu: [-226, 1990, 809, 75],
};
const shotFor = (course) =>
  shots[course.def.slug] ?? [...alongSlope(course, shots.cogulla), shots.cogulla[3]];
const seconds = 4.6;
const levels = Object.fromEntries(
  ['novice', 'easy', 'intermediate', 'advanced'].map((level) => [level, say('nivel.' + level)])
);
const landmarks = [
  'Marmotas',
  'Labert',
  'Las Codornices',
  'Fontanals',
  'Cogulla',
  'Sarrau',
  'Muidors',
  'Debutante Ampriu',
  'Pinar',
  'La Liebre',
  'El Tubo',
  'La Olla',
  'Robellons',
  'Epic Trail',
  'Urogallo',
  'Basibé',
  'Farnuserals',
  'Rincón del Cielo',
  'La Solana',
  'La Rabosa',
  'Perdiz Blanca',
];
const avoid = '#bar, .pisteInfo, .pisteMap, #homeProfile, #courseSkill, #homeBest, #credits';
const overlap = (a, b, margin) =>
  a.left < b.right + margin &&
  a.right > b.left - margin &&
  a.top < b.bottom + margin &&
  a.bottom > b.top - margin;

function sight(a, point) {
  const { x, y, z } = point,
    eye = a.rig.p;
  const n = Math.ceil(Math.hypot(eye.x - x, eye.z - z) / 32);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (a.dem.base(x + (eye.x - x) * t, z + (eye.z - z) * t) > y + (eye.y - y) * t + 1) return false;
  }
  return true;
}

// Proyectar el horizonte de la malla, sin leer píxeles de la GPU ni duplicar
// el render. El paso en profundidad crece con la distancia al observador.
function skyline(a, layout) {
  const { w, h, rig, dem } = a;
  const { x, y, z } = rig.p;
  const sy = Math.sin(rig.yaw),
    cy = Math.cos(rig.yaw),
    sp = Math.sin(rig.pitch),
    cp = Math.cos(rig.pitch);
  const focal = (h * 0.5) / Math.tan((rig.homeFov * Math.PI) / 360);
  const count = clamp(Math.ceil(w / 4), 80, 390),
    span = (w * 0.57) / focal;
  const ridge = ['0 0'],
    center = [];
  const valley = a.course.def.slug === 'ampriu';
  const edge = w * (valley && w < 1.1 * h ? 0.16 : 0.26);
  for (let i = 0; i <= count; i++) {
    const k = span * ((2 * i) / count - 1);
    const dx = sy + k * cy,
      dz = -cy + k * sy;
    let slope = -Infinity,
      peak = 0;
    for (let d = 115; d < 18200; d = d * 1.08 + 7) {
      const t = (dem.base(x + d * dx, z + d * dz) - y) / d;
      if (t > slope) {
        slope = t;
        peak = d;
      }
    }
    for (let j = -3; j <= 3; j++) {
      if (!j) continue;
      const d = peak + j * (peak * 0.02 + 1.75);
      slope = Math.max(slope, (dem.base(x + d * dx, z + d * dz) - y) / d);
    }
    const scale = focal / (cp + sp * slope);
    const u = w * 0.5 + k * scale,
      v = h * 0.5 - (cp * slope - sp) * scale;
    if (layout && u > edge && u < w - edge) center.push(v);
    ridge.push(u.toFixed(1) + 'px ' + v.toFixed(1) + 'px');
  }
  center.sort((a, b) => a - b);
  return {
    clip: 'polygon(' + ridge.join(',') + ',100% 0)',
    level: center[Math.floor(center.length * (valley ? 0.12 : 0.23))] ?? 0,
  };
}

export class Flight {
  constructor(app) {
    this.a = app;
    this.tags = [];
    this.mapped = false;
    this.pins = ['topPin', 'endPin'].map((id) => document.getElementById(id));
    this.sky = document.getElementById('alpineSky');
    this.info = document.querySelector('.pisteInfo');
    this.word = document.getElementById('summitName');
    this.toggle = document.getElementById('routesBtn');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.landmarks = app.data.paths
      .filter((p) => !p.lift && levels[p.level] && landmarks.includes(p.name))
      .sort((a, b) => landmarks.indexOf(a.name) - landmarks.indexOf(b.name));
    this.layer = document.createElement('div');
    this.layer.id = 'flightLabels';
    this.layer.setAttribute('aria-hidden', 'true');
    app.stage.insertBefore(this.layer, document.getElementById('endpoints'));
    this.toggle.addEventListener('click', () => this.routes(!this.mapped));
    const stop = () => this.stop();
    app.stage.addEventListener('pointerdown', stop, true);
    app.stage.addEventListener('wheel', stop, { capture: true, passive: true });
    window.addEventListener('keydown', stop, true);
    this.reduced.addEventListener('change', stop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop();
    });
    this.obstacles = [...app.stage.querySelectorAll(avoid)];
    // Mientras la ficha se desliza, su sitio es provisional: al acabar se mide.
    const resize = new ResizeObserver(() => this.sliding || this.settle());
    for (const node of this.obstacles) resize.observe(node);
  }
  // Al cambiar lo que ocupa la portada sin girar ni redimensionar: un botón
  // que aparece o el aviso de las estadísticas, que sube la ficha de la pista.
  settle() {
    if (this.a.view !== 'home') return;
    const bar = this.blocks?.[0]?.bottom;
    this.measure();
    if (this.last && this.blocks.length && bar !== this.blocks[0].bottom) this.mask(true);
    this.projectPins();
    this.project();
  }
  frame() {
    const a = this.a,
      { w, h, course, rig } = a;
    const slug = course.def.slug;
    const [ex, ey, ez, lens] = shotFor(course);
    const short = slug === 'ampriu',
      steep = slug === 'marmotas';
    const aspect = w / h,
      narrow = aspect < 1.1 || w < 480;
    const framing = narrow
      ? Math.max(clamp(875 / h, 1.44, 1.92), 0.95 / aspect)
      : Math.max(short ? clamp(400 / h, 1, 1.14) : 1, 1.41 / aspect);
    const focal = Math.tan((lens * Math.PI) / 360) * framing;
    const info = this.info.getBoundingClientRect();
    const pad = narrow ? 0 : clamp((info.right + 16) / w - 0.45, 0, 0.135);
    const clear = (info.top - 22) / h;
    const cx = narrow ? (short ? 0.47 : steep ? 0.492 : 0.54) : (short ? 0.655 : 0.694) + pad;
    const cy = narrow
      ? Math.min(short ? 0.49 : 0.47, clear - (steep ? 0.225 : short ? 0.12 : 0.175) / framing)
      : short
        ? 0.635
        : steep
          ? 0.552
          : 0.578;
    // Situar el punto medio de los dos extremos en el hueco dejado por
    // los controles. Se mantiene la misma ladera al girar el dispositivo.
    const start = course.nodes[0],
      end = course.finish;
    const dx = (start.x + end.x) / 2 - ex,
      dz = (start.z + end.z) / 2 - ez,
      dy = (start.y + end.y) / 2 - ey;
    const px = 2 * focal * aspect * (cx - 0.5),
      py = 2 * focal * (0.5 - cy);
    const r = Math.hypot(dx, dy, dz) / Math.hypot(1, px, py);
    const yaw = Math.atan2(dx, -dz) - Math.asin(clamp((px * r) / Math.hypot(dx, dz), -1, 1));
    const pitch = Math.min(-0.035, Math.asin(clamp(dy / (r * Math.hypot(py, 1)), -1, 1)) - Math.atan(py));
    rig.homeFov = (Math.atan(focal) * 360) / Math.PI;
    const pivot = rig.pivot
      .clone()
      .set(
        ex + r * Math.sin(yaw) * Math.cos(pitch),
        ey + r * Math.sin(pitch),
        ez - r * Math.cos(yaw) * Math.cos(pitch)
      );
    this.initial = { yaw, pitch, r, pivot };
    this.pose(1);
    // Muestras estáticas para reservar la trazada a las etiquetas. La altura
    // de referencia es la misma que utiliza el marcador del perfil.
    this.path = Array.from({ length: 25 }, (_, i) => course.at((course.length * i) / 24));
    this.measure();
    this.mask(true);
    const color = parseInt(course.def.color.slice(1), 16);
    this.air = {
      id: -course.def.id,
      tracks: [],
      color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
      progress: 1,
    };
  }
  measure() {
    // El aviso de las estadísticas llega después y sólo está una vez.
    const notice = this.a.stage.querySelector('#statAsk');
    this.blocks = (notice ? [...this.obstacles, notice] : this.obstacles)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width);
    this.pins.forEach((el) => {
      el.hidden = false;
      el.classList.remove('bare');
    });
    this.sizes = this.pins.map((el) => {
      const tag = el.querySelector('span');
      return { width: tag.offsetWidth, height: tag.offsetHeight };
    });
  }
  mask(layout = false) {
    const { w, h, rig } = this.a;
    const key = [rig.p.x, rig.p.y, rig.p.z, rig.yaw, rig.pitch, rig.homeFov, w, h, this.a.dem.grids];
    if (!layout && this.last?.every((n, i) => n === key[i])) return;
    this.last = key;
    if (rig.pitch < -0.72 || rig.r < 100) {
      this.sky.hidden = true;
      return;
    }
    const { clip, level } = skyline(this.a, layout);
    this.sky.hidden = false;
    this.sky.style.clipPath = clip;
    if (layout) {
      const bar = this.blocks[0].bottom;
      const top = bar + clamp(level - bar - 28, 5, Math.min(0.038 * h, 52));
      const portrait = w < 1.1 * h;
      const cap = Math.max(0, Math.min((level - top) * (portrait ? 1.04 : 1.087), h * 0.223, w * 0.234));
      const width = Math.min(w * 0.862, cap * 4.89);
      const y = level - (portrait ? 0.966 : 0.923) * cap;
      const half = (width + cap * Math.tan((7 * Math.PI) / 180)) / 2;
      this.word.style.width = width + 'px';
      this.word.style.height = cap + 'px';
      this.word.style.top = y + 'px';
      this.word.style.display = cap < 23 ? 'none' : '';
      this.bounds = cap < 23 ? null : { left: w / 2 - half, top: y, right: w / 2 + half, bottom: y + cap };
    }
  }
  start() {
    const a = this.a;
    if (a.view !== 'home' || a.data.frame) return this.clear();
    if (!this.air) this.frame();
    this.active = !(this.reduced.matches || a.stable || document.hidden);
    this.elapsed = 0;
    this.load = new FlightLoad();
    if (this.active) this.pose(0);
    a.dirty = true;
  }
  stop() {
    if (!this.active) return;
    this.active = false;
    this.air.lite = false;
    this.a.dirty = true;
  }
  clear() {
    this.stop();
    if (this.mapped) this.routes(false);
    this.sky.hidden = true;
    delete this.a.state.air;
    this.air = null;
  }
  pose(t) {
    const { rig, w, h } = this.a,
      base = this.initial;
    const k = (1 - smooth(t)) * clamp(w / h, 0.45, 1);
    const arc = Math.sin(k * Math.PI);
    rig.pivot.copy(base.pivot);
    rig.yaw = base.yaw - k * (this.a.course.def.slug === 'ampriu' ? 0.035 : 0.105);
    rig.pitch = base.pitch - 0.011 * k;
    rig.r = base.r * (1 + 0.085 * k + 0.01 * arc);
    rig.orbitPos();
    rig.orient(rig.homeFov);
  }
  update(dt) {
    if (!this.active) return;
    this.elapsed += dt;
    const t = clamp(this.elapsed / seconds, 0, 1);
    const budget = this.a.render.budget;
    if (budget && t > 0.055 && t < 0.8 && !budget.holding(dt)) {
      this.air.lite = this.load.update(dt);
      if (budget.flight(dt, this.air.lite)) this.a.preloadStart();
    }
    this.pose(t);
    this.a.dirty = true;
    if (t === 1) this.stop();
  }
  routes(show) {
    const a = this.a;
    if (!this.air || a.view !== 'home') return;
    this.stop();
    this.mapped = show;
    // «Trazados» no cambia: el botón pulsado ya se ve encendido.
    this.toggle.setAttribute('aria-pressed', String(show));
    this.air.id = (show ? 1 : -1) * a.course.def.id;
    this.air.tracks = show
      ? a.data.paths.filter(
          (p) =>
            !p.lift &&
            levels[p.level] &&
            p.id !== a.course.def.id &&
            p.name !== '-' &&
            (landmarks.includes(p.name) || a.data.profiles[p.id]?.distance > 675)
        )
      : [];
    this.layer.replaceChildren();
    this.tags = [];
    if (show) this.prepare();
    a.dirty = true;
  }
  projectPins() {
    const a = this.a;
    if (a.view !== 'home' || !this.air) return;
    a.state.air = this.air;
    a.homeProfile.project();
    this.mask();
    const used = (this.used = [...this.blocks]);
    const positions = this.path.map(({ x, z }) => a.rig.project(x, a.dem.base(x, z) + 1, z));
    for (const q of positions) {
      if (q) used.push({ left: q.x - 4, right: q.x + 4, top: q.y - 4, bottom: q.y + 4 });
    }
    if (this.bounds && !this.sky.hidden) used.push(this.bounds);
    this.pins.forEach((el, i) => {
      const p = positions.at(i ? -1 : 0);
      // Un extremo debajo de la ficha o del aviso no se marca encima de ellos.
      el.hidden =
        !p ||
        p.x < 8 ||
        p.y < 8 ||
        p.x > a.w - 8 ||
        p.y > a.h - 8 ||
        this.blocks.some((r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom);
      if (el.hidden) return;
      const { width: w, height: h } = this.sizes[i],
        gap = a.w < 550 ? 13 : clamp(a.h * 0.024, 11, 30);
      const offset = gap * Math.SQRT1_2;
      const boxes = {
        above: [-w / 2, -h - gap, 270],
        below: [-w / 2, gap, 90],
        left: [-w - gap, -h / 2, 180],
        right: [gap, -h / 2, 0],
        sw: [-w - offset, offset, 135],
        se: [offset, offset, 45],
        nw: [-w - offset, -h - offset, 225],
        ne: [offset, -h - offset, 315],
        upWest: [clamp(-w + 11, 5 - p.x, a.w - w - 5 - p.x), -h - gap, 270],
        upEast: [clamp(-11, 5 - p.x, a.w - w - 5 - p.x), -h - gap, 270],
        downWest: [clamp(-w + 11, 5 - p.x, a.w - w - 5 - p.x), gap, 90],
        downEast: [clamp(-11, 5 - p.x, a.w - w - 5 - p.x), gap, 90],
      };
      const choices = !i
        ? ['above', 'right', 'left', 'ne', 'nw', 'se', 'sw', 'below']
        : a.w > a.h
          ? ['se', 'right', 'below', 'left', 'sw', 'ne', 'nw', 'above']
          : ['left', 'nw', 'below', 'sw', 'se', 'right', 'above', 'ne'];
      choices.push('downEast', 'upWest', 'downWest', 'upEast');
      const anchor = choices.find((side) => {
        const [dx, dy] = boxes[side];
        const left = p.x + dx,
          top = p.y + dy,
          right = left + w,
          bottom = top + h;
        if (left < 5 || right > a.w - 5 || top < 5 || bottom > a.h - 5) return false;
        const rect = { left, top, right, bottom };
        if (used.some((r) => overlap(rect, r, 4))) return false;
        used.push(rect);
        return true;
      });
      // Aun sin espacio para el rótulo, los extremos visibles siguen marcados.
      el.classList.toggle('bare', !anchor);
      el.style.left = p.x + 'px';
      el.style.top = p.y + 'px';
      if (!anchor) return;
      const [tx, ty, angle] = boxes[anchor];
      el.querySelector('span').style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
      el.querySelector('i').style.transform = 'rotate(' + angle + 'deg)';
    });
  }
  prepare() {
    const a = this.a;
    this.limit = a.w < 480 || a.h < 410 ? 2 : a.w < 950 ? 3 : 4;
    const used = [...(this.used ?? this.blocks)],
      shown = new Set();
    for (const track of this.landmarks) {
      if (track.id === a.course.def.id || shown.has(track.level)) continue;
      const el = document.createElement('div');
      el.className = 'flightName';
      el.style.setProperty('--level', palette[track.level]);
      const name = document.createElement('span');
      name.textContent = track.name;
      el.appendChild(name);
      const difficulty = document.createElement('small');
      difficulty.textContent = levels[track.level];
      name.appendChild(difficulty);
      this.layer.appendChild(el);
      const tag = { el, w: el.offsetWidth, h: el.offsetHeight };
      let accepted = false;
      for (const f of track.level === 'novice'
        ? [0.15, 0.28, 0.48, 0.7, 0.84]
        : [0.48, 0.3, 0.67, 0.16, 0.82, 0.09]) {
        const { x, z } = pointOnAxis(track.line, f * a.data.profiles[track.id].run);
        const y = a.dem.base(x, z) + 1;
        tag.point = { x, y, z };
        const box = this.anchor(tag, used);
        if (!box || !sight(a, tag.point)) continue;
        shown.add(track.level);
        this.tags.push(tag);
        used.push(box);
        accepted = true;
        break;
      }
      if (!accepted) el.remove();
      if (this.tags.length >= this.limit) break;
    }
  }
  anchor(tag, used, margin = 10) {
    const { x, y, z } = tag.point,
      a = this.a;
    const p = a.rig.project(x, y, z);
    if (!p) return;
    const box = { left: p.x - tag.w / 2, right: p.x + tag.w / 2, top: p.y - tag.h, bottom: p.y };
    if (
      box.left < 10 ||
      box.right > a.w - 10 ||
      box.top < 8 ||
      box.bottom > a.h - 15 ||
      used.some((r) => overlap(box, r, margin))
    )
      return;
    return box;
  }
  project() {
    if (!this.mapped) return;
    const used = [...this.used];
    for (const tag of this.tags) {
      const box = this.anchor(tag, used);
      const seen = box && sight(this.a, tag.point);
      tag.el.style.opacity = seen ? '1' : '0';
      if (!seen) continue;
      tag.el.style.transform = 'translate3d(' + box.left + 'px,' + box.top + 'px,0)';
      used.push(box);
    }
  }
}
