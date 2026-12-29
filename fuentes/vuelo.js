import { clamp, smooth } from './dem.js';
import { palette } from './webgl.js';
import { pointOnAxis } from './perfil_pista.js';

// El vuelo nace del encuadre que ya eligió Rig.home para esta pista y pantalla.
// Se toma una sola pasada. No hay un modo de juego ni una preferencia nuevos.
const seconds = 4.9;
const levels = { novice: 'Verde', easy: 'Azul', intermediate: 'Roja', advanced: 'Negra' };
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
const avoid =
  '#bar, #modes, #bar .tools, #brand, #courseTitle, .courseCue, .facts, #homeProfile, #profileBtn, .courseRail, #playGroup, #dragHint, #homeBest';
const overlap = (a, b, margin) =>
  a.left < b.right + margin &&
  a.right > b.left - margin &&
  a.top < b.bottom + margin &&
  a.bottom > b.top - margin;

function sight(a, point) {
  const { x, y, z } = point,
    eye = a.rig.p;
  const n = (point.steps ??= Math.ceil(Math.hypot(eye.x - x, eye.z - z) / 32));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (a.dem.base(x + (eye.x - x) * t, z + (eye.z - z) * t) > y + (eye.y - y) * t + 1) return false;
  }
  return true;
}

export class Flight {
  constructor(app) {
    this.a = app;
    this.tags = [];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.landmarks = app.data.paths
      .filter((p) => !p.lift && levels[p.level] && landmarks.includes(p.name))
      .sort((a, b) => landmarks.indexOf(a.name) - landmarks.indexOf(b.name));
    this.layer = document.createElement('div');
    this.layer.id = 'flightLabels';
    this.layer.setAttribute('aria-hidden', 'true');
    app.stage.insertBefore(this.layer, document.getElementById('endpoints'));
    const stop = () => this.clear();
    app.stage.addEventListener('pointerdown', stop, true);
    app.stage.addEventListener('wheel', stop, { capture: true, passive: true });
    window.addEventListener('keydown', stop, true);
    this.reduced.addEventListener('change', stop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
  }
  start() {
    const a = this.a;
    this.clear();
    if (a.view !== 'home' || a.data.frame || document.hidden) return;
    const rig = a.rig;
    this.initial = { yaw: rig.yaw, pitch: rig.pitch, pivot: rig.pivot.clone(), r: rig.r };
    const color = parseInt(a.course.def.color.slice(1), 16);
    this.air = a.state.air = {
      id: a.course.def.id,
      tracks: a.data.paths.filter(
        (p) =>
          !p.lift &&
          levels[p.level] &&
          p.id !== a.course.def.id &&
          p.name !== '-' &&
          (landmarks.includes(p.name) || a.data.profiles[p.id]?.distance > 675)
      ),
      color: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
      progress: 0,
    };
    this.active = !(this.reduced.matches || a.stable);
    this.elapsed = 0;
    this.slowFrames = 0;
    this.time = this.active ? 0 : 1;
    this.prepare();
    this.pose(0);
    if (!this.active) this.air.progress = 1;
    a.dirty = true;
  }
  clear() {
    if (!this.air) return;
    this.active = false;
    this.layer.replaceChildren();
    this.tags = [];
    delete this.a.state.air;
    this.air = null;
    this.a.dirty = true;
  }
  pose(t) {
    const { rig, w, h } = this.a,
      base = this.initial;
    const factor = clamp((w / h - 0.44) * 0.73 + 0.33, 0.34, 1);
    const k = smooth(t) * factor,
      arc = Math.sin(k * Math.PI);
    const forward = (-0.073 * k + 0.016 * arc) * base.r,
      right = (0.004 * k + 0.012 * arc) * base.r;
    const s = Math.sin(base.yaw),
      c = Math.cos(base.yaw);
    rig.pivot.copy(base.pivot);
    rig.pivot.x += forward * s + right * c;
    rig.pivot.z += -forward * c + right * s;
    rig.pivot.y -= base.r * (0.038 * k + 0.004 * arc);
    rig.yaw = base.yaw + 0.19 * k;
    rig.pitch = base.pitch - 0.066 * k;
    rig.r = base.r * (1 + 0.055 * k);
    rig.orbitPos();
    rig.orient(rig.homeFov);
  }
  update(dt) {
    if (!this.active) return;
    this.elapsed += dt;
    const t = clamp(this.elapsed / seconds, 0, 1);
    // En automático, aligerar el paisaje solo si se pierden varios fotogramas
    // durante el giro. Al parar se vuelve al detalle de la vista fija.
    if (this.a.render.budget && t > 0.055 && t < 0.8) {
      this.slowFrames = dt > 0.031 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
      if (this.slowFrames >= 4) this.air.lite = true;
      if (this.a.render.budget.flight(dt, this.air.lite)) this.a.preloadStart();
    }
    if (t === 1) this.air.lite = false;
    this.time = t;
    this.pose(t);
    this.air.progress = clamp((t - 0.05) / 0.73, 0, 1);
    this.a.dirty = true;
    if (t === 1) this.active = false;
  }
  prepare() {
    const a = this.a;
    this.limit = a.w < 480 || a.h < 410 ? 2 : a.w < 950 ? 3 : 4;
    this.blocks = Array.from(a.stage.querySelectorAll(avoid), (el) => el.getBoundingClientRect()).filter(
      (r) => r.width
    );
    if (this.active) this.pose(1);
    a.projectPins();
    const used = this.blockers(),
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
    // Elegimos de antemano el último tramo de vuelo con una línea de visión continua.
    // Una etiqueta aparece una vez, sin saltar al pasar detrás de una loma.
    if (this.active) {
      for (let i = 3; i < 21; i++) {
        const t = i / 21;
        this.pose(t);
        a.projectPins();
        const occupied = this.blockers();
        for (const tag of this.tags) {
          const box = this.anchor(tag, occupied, 15);
          if (!box || !sight(a, tag.point)) tag.from = (i + 1) / 21;
          else occupied.push(box);
        }
      }
      this.tags = this.tags.filter((tag) => {
        if (tag.from < 1 || !tag.from) return true;
        tag.el.remove();
        return false;
      });
    }
  }
  blockers() {
    const avoid = [...this.blocks];
    for (const id of ['topPin', 'endPin']) {
      const el = document.getElementById(id);
      if (!el.hidden)
        avoid.push(el.getBoundingClientRect(), el.querySelector('span').getBoundingClientRect());
    }
    const a = this.a;
    for (let i = 0; i <= 24; i++) {
      const p = a.course.at((i * a.course.length) / 24),
        q = a.rig.project(p.x, a.dem.base(p.x, p.z) + 1, p.z);
      if (q) avoid.push({ left: q.x - 6, right: q.x + 6, top: q.y - 6, bottom: q.y + 6 });
    }
    return avoid;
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
    if (!this.air) return;
    const used = this.blockers();
    for (const tag of this.tags) {
      const box = this.anchor(tag, used);
      const seen = box && sight(this.a, tag.point);
      const enter = Math.max(0.05 + (0.73 * (2790 - tag.point.y)) / 1530, Math.min(0.915, tag.from || 0));
      const f = seen ? smooth((this.time - enter) / 0.082) : 0;
      tag.el.style.opacity = String(f);
      if (!seen) continue;
      tag.el.style.transform = 'translate3d(' + box.left + 'px,' + box.top + 'px,0)';
      used.push(box);
    }
  }
}
