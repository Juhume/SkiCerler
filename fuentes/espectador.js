import { clamp, wrap } from './dem.js';
import { CIRCUITS } from './circuitos.js';
import { ChairTour } from './telesilla.js';
import { Wake } from './estela.js';
import { t } from './idioma.js';

const $ = (q) => document.querySelector(q);
const stamp = (time) => Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');
// Instante elegido de cada bajada y giro inicial de la cámara respecto al
// rumbo. Una pista sin momento propio se mira de espaldas a media bajada.
const highlight = { ampriu: 15.2, labert: 107.3, cogulla: 91.87, marmotas: 33.99 };
const startingView = { ampriu: 0.795, labert: -0.67, cogulla: 0.65, marmotas: -1.54 };

// Cámara a la altura de un esquiador, vinculada a un visitante de la pista.
// Sólo se mueve el reloj de observación. No se toca la partida ni sus marcas.
export class Spectator {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.panel = $('#observer');
    this.range = $('#observerTime');
    this.range.addEventListener('input', () => {
      this.time = Number(this.range.value);
      this.pause(true);
      this.manual = false;
      app.dirty = true;
    });
  }
  enter(still = false, lift = false) {
    const a = this.app;
    if (a.view !== 'explore' || this.active) return;
    a.hidePop();
    a.profiles.hide();
    a.message('');
    const rig = a.rig;
    this.saved = {
      mode: rig.mode,
      eye: rig.p.clone(),
      pivot: rig.pivot.clone(),
      r: rig.r,
      yaw: rig.yaw,
      pitch: rig.pitch,
      foot: rig.foot,
      motion: rig.motion,
    };
    rig.mode = 'orbit';
    rig.motion = null;
    rig.foot = null;
    this.state = {
      ...a.state,
      style: 1,
      guide: 0,
      resort: true,
      contours: false,
      paths: false,
      focusPath: null,
    };
    this.ride = lift ? new ChairTour(a) : null;
    if (!lift) this.state.wake = this.wake ??= new Wake(a.dem, a.render.gpu, a.render.u);
    this.panel.classList.toggle('onLift', lift);
    this.panel.setAttribute('aria-label', t(lift ? 'explorar.telesilla' : 'seguir.titulo'));
    this.range.setAttribute('aria-label', t(lift ? 'seguir.enSubida' : 'seguir.enBajada'));
    for (const dir of ['Prev', 'Next']) {
      const button = $('[data-action="watch' + dir + '"]');
      const prev = dir === 'Prev';
      button.title = t(
        lift
          ? prev
            ? 'seguir.anterior'
            : 'seguir.siguiente'
          : prev
            ? 'portada.anterior'
            : 'portada.siguiente'
      );
      button.setAttribute('aria-label', button.title);
    }
    $('#observerArrival').hidden = true;
    const action = $('#observerSki');
    action.innerHTML = a.data.icons.Play + t('comun.esquiar');
    action.removeAttribute('title');
    action.removeAttribute('aria-keyshortcuts');
    a.input.reset();
    this.active = true;
    this.panel.hidden = false;
    a.stage.classList.add('watching');
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pause(still || this.reduced);
    if (lift) {
      const chosen = this.ride.lines.findIndex((l) => l.data.name === a.currentLift);
      this.select(chosen >= 0 ? chosen : this.ride.lines.findIndex((l) => l.data.name === 'El Molino'));
    } else this.select(CIRCUITS.findIndex((c) => c.slug === 'labert'));
    if (!still) a.stage.focus({ preventScroll: true });
  }
  leave(explore = false) {
    if (!this.active) return;
    const a = this.app,
      r = a.rig,
      s = this.saved;
    this.active = false;
    this.panel.hidden = true;
    this.ride = null;
    a.stage.classList.remove('watching');
    r.p.copy(s.eye);
    r.pivot.copy(s.pivot);
    r.yaw = s.yaw;
    r.pitch = s.pitch;
    r.r = s.r;
    r.mode = s.mode;
    r.foot = s.foot;
    r.motion = s.motion;
    a.input.reset();
    a.dirty = true;
    if (explore) a.requestTerrain();
    a.stage.focus({ preventScroll: true });
  }
  select(i) {
    const a = this.app;
    if (this.ride) {
      const ride = this.ride;
      ride.begin(i);
      this.index = ride.index;
      this.time = Math.min(ride.duration * 0.23, 18.75);
      this.end = ride.duration;
      this.range.max = this.end;
      this.state.chair = { id: ride.line.data.id, eyes: ride.onboard, steady: this.reduced };
      $('#observerCourse').innerHTML = a.data.icons.CableCar + '<span></span>';
      $('#observerCourse span').textContent = ride.line.data.name;
      $('#observerArrival').innerHTML =
        (ride.course ? a.data.icons.Play : a.data.icons.Orbit) + '<span></span>';
      $('#observerArrival span').textContent = ride.course
        ? t('seguir.esquiar', { pista: ride.course.title })
        : t('seguir.llegada');
      this.seat(ride.onboard);
      return;
    }
    this.index = (i + CIRCUITS.length) % CIRCUITS.length;
    this.route = a.resort.skiers.routes[this.index];
    this.course = CIRCUITS[this.index];
    this.state.observer = this.course.id;
    this.highlight = highlight[this.course.slug] ?? this.route.duration / 2;
    this.heading = startingView[this.course.slug] ?? 0;
    this.time = this.highlight;
    this.end = this.route.duration - 0.01;
    this.range.max = this.end;
    this.manual = false;
    a.rig.r = a.w / a.h < 0.9 ? 5.95 : a.h < 440 ? 5.72 : 5.24;
    a.rig.pitch = -0.109;
    $('#observerCourse').textContent = this.course.title;
    $('#observerCourse').style.setProperty('--grade', this.course.color);
    a.dirty = true;
  }
  seat(eyes) {
    const a = this.app;
    this.ride.onboard = this.state.chair.eyes = eyes;
    this.manual = false;
    a.rig.r = 1;
    const b = $('#observerSki');
    b.innerHTML = eyes ? a.data.icons.Orbit + t('seguir.exterior') : a.data.icons.Eye + t('jornada.bordo');
    b.title = t(eyes ? 'seguir.exteriorTecla' : 'seguir.asientoTecla');
    b.setAttribute('aria-keyshortcuts', 'C');
    a.dirty = true;
  }
  pause(value) {
    this.paused = value;
    const b = $('#observerToggle');
    b.innerHTML = this.app.data.icons[value ? 'Play' : 'Pause'];
    b.title = t(value ? 'comun.reproducir' : 'comun.pausar');
    b.setAttribute('aria-label', b.title);
    this.app.dirty = true;
  }
  action(name) {
    if (name === 'watchBack' || name === 'dismiss') this.leave(true);
    if (name === 'watchPrev' || name === 'watchNext')
      this.select(this.index + (name === 'watchPrev' ? -1 : 1));
    if (name === 'watchToggle') {
      if (this.time >= this.end) this.time = 0;
      this.pause(!this.paused);
    }
    if (name === 'arrival' && this.ride) {
      const tour = this.ride;
      this.leave(true);
      tour.arrival(this.app);
      return;
    }
    if (name === 'watchPlay') {
      if (this.ride) return this.seat(!this.ride.onboard);
      const a = this.app;
      this.leave();
      a.selectCourse(this.course.id, true);
    }
  }
  key(e) {
    if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
    const r = this.app.rig;
    if (e.code === 'Escape') this.leave(true);
    else if (e.code === 'KeyC' && this.ride) {
      if (!e.repeat) this.seat(!this.ride.onboard);
    } else if (e.code === 'KeyP' || e.code === 'Space') {
      if (!e.repeat) this.action('watchToggle');
    } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
      this.manual = true;
      r.yaw += e.code === 'ArrowRight' ? 0.12 : -0.12;
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      if (this.ride?.onboard) {
        this.manual = true;
        r.pitch += e.code === 'ArrowUp' ? 0.076 : -0.076;
      } else if (this.ride) r.r = clamp(r.r * (e.code === 'ArrowUp' ? 0.9 : 1.11), 0.55, 1.9);
      else r.r *= e.code === 'ArrowUp' ? 0.9 : 1.11;
    } else return;
    e.preventDefault();
    this.app.dirty = true;
  }
  // El panel inferior ocupa más campo visual en una ventana baja. Proyectar
  // las dos colas y las dos espátulas sobre el plano vertical de la cámara
  // permite corregir el ángulo justo al entrar en una pendiente fuerte.
  frameSkis(p, pitch) {
    const { rig: r, dem, h } = this.app;
    if (r.r < 3.75) return pitch;
    const border = h <= 500 ? 83 : 135;
    const allowed = Math.atan(Math.tan((Math.PI * 24) / 180) * (1 - (2 * border) / h));
    const sn = Math.sin(r.yaw),
      cs = Math.cos(r.yaw);
    const theta = p.yaw + p.skiAngle,
      sa = Math.sin(theta),
      ca = Math.cos(theta);
    let limit = Infinity;
    for (const sign of [-1, 1]) {
      const u = sign * p.stance,
        lead = sign * p.lead;
      const angle = theta - sign * p.wedge;
      const footX = p.x + u * ca + lead * sa,
        footZ = p.z + u * sa - lead * ca;
      for (const d of [-0.84, 1.08]) {
        const x = footX + d * Math.sin(angle),
          z = footZ - d * Math.cos(angle);
        const along = sn * (x - r.p.x) - cs * (z - r.p.z);
        const y = dem.get(x, z) + p.height + (d > 0 ? 0.066 : 0);
        limit = Math.min(limit, Math.atan2(y - r.p.y, along) + allowed);
      }
    }
    // Transición suave para no mover el horizonte de golpe. Un acercamiento
    // deliberado puede encuadrar sólo una parte del cuerpo.
    const ease = Math.max(0.052 - Math.abs(pitch - limit), 0);
    const correction = Math.max(0, pitch - limit) + (ease * ease) / (4 * 0.052);
    return pitch - correction * clamp((r.r - 3.75) / 1.12, 0, 1);
  }
  frame(dt, now) {
    const a = this.app,
      r = a.rig,
      route = this.route;
    if (document.hidden) return;
    if (a.render.refineAt && now >= a.render.refineAt) a.dirty = true;
    if (!a.dirty && this.paused) return;
    if (!this.paused) {
      this.time = Math.min(this.end, this.time + dt);
      if (this.time >= this.end) this.pause(true);
    }
    if (this.ride) {
      this.ride.view(this);
      $('#observerArrival').hidden = !(this.paused || this.end - this.time < 10);
    } else this.watchSkier();
    const p = r.p;
    a.dem.request(p.x, p.z, p.y - a.dem.get(p.x, p.z), a.render.quality);
    a.resort.prepare(r.cam, this.state);
    if (!this.ride) this.wake.update(route, this.time, r.cam, a.render.lighting);
    this.paint();
  }
  watchSkier() {
    const a = this.app,
      r = a.rig,
      route = this.route;
    const at = (t) => route.sample(route.period + clamp(t, 0.0001, this.end) - route.delay, 0);
    const p = at(this.time);
    this.state.seconds = route.period + Math.max(this.time, 0.0001) - route.delay;
    if (!this.manual) {
      // El eje de la cámara sigue el rumbo medio, no cada oscilación de las tablas.
      const l = at(this.time - 1.6),
        h = at(this.time + 1.6);
      const bearing = Math.atan2(h.x - l.x, l.z - h.z);
      const cant = this.heading - (this.reduced ? 0 : 0.146) * (this.time - this.highlight);
      r.yaw = wrap(bearing + cant);
    }
    const y = a.dem.get(p.x, p.z) + 0.58 + p.height;
    r.pivot.set(p.x, y, p.z);
    r.r = clamp(r.r, 2.77, 14);
    r.pitch = clamp(r.pitch, -1.34, -0.03);
    const reach = r.r * Math.cos(r.pitch);
    const x = p.x - reach * Math.sin(r.yaw),
      z = p.z + reach * Math.cos(r.yaw);
    const floor = a.dem.get(x, z) + 0.68;
    const eye = Math.max(floor, y - r.r * Math.sin(r.pitch));
    r.p.set(x, eye, z);
    const pitch = r.pitch;
    r.pitch = this.frameSkis(p, Math.atan2(y - eye, reach));
    r.orient(48);
    r.pitch = pitch;
  }
  paint() {
    const a = this.app,
      r = a.rig;
    this.state.still = this.paused;
    a.render.render(r.cam, this.state);
    this.range.value = this.time;
    const text = stamp(this.time) + ' / ' + stamp(this.end);
    const clock = $('#observerClock');
    if (clock.textContent !== text) {
      clock.textContent = text;
      this.range.setAttribute('aria-valuetext', text);
    }
    a.dirty = false;
  }
}
