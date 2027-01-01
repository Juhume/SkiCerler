import { clamp } from './dem.js';
import { LIGHTS } from './luz.js';
import { DayParty } from './grupo.js';
import { Walkways } from './paseo.js';
import { ChairTour } from './telesilla.js';
import { circuit, carving, locateLeg, TourRun } from './itinerario.js';
import { Director } from './realizacion.js';
import { FilmControls } from './mandos_cine.js';
import { t } from './idioma.js';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const driving = (input) => !!(input.steer || input.brake || input.tuck || input.jump);
const skiKeys = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
]);

// El viaje usa las mismas pistas acondicionadas, obstáculos y física a
// 120 Hz que Jornada. El itinerario no abre ni guarda un forfait o un récord.
export class Journey {
  constructor(app) {
    this.app = app;
    this.network = app.day.network;
    this.depot = app.day.depot;
    this.lifts = new ChairTour(app);
    this.director = new Director(app);
    this.route = circuit(this.network, this.lifts.lines);
    this.active = false;
    this.whole = false;
    this.timeOfDay = -1;
    this.ui = new FilmControls(this);
  }
  enter() {
    const a = this.app;
    if (this.active || a.data.frame || (!a.modeBarAvailable && a.dialog.opened !== 'modes')) return;
    // Jornada y Travesía comparten la red de pistas. Soltar la preparación
    // de la parada anterior sin borrar el historial de llegadas.
    a.mountain.leave();
    a.day.leave();
    this.active = true;
    this.paused = this.locked = false;
    this.savedRun = a.run;
    this.reduced = a.stable;
    this.director.change(this.reduced ? 'seguimiento' : 'cine');
    a.setView('cine');
    a.stage.focus({ preventScroll: true });
    a.rig.motion = null;
    this.space = a.walkways ??= new Walkways(a.resort);
    this.ui.enter();
    return this.go(0);
  }
  leave() {
    if (!this.active) return;
    const a = this.app;
    this.active = false;
    this.pending = this.run = this.state = this.ride = this.party = null;
    this.depot.clear();
    a.dem.pauseDetail();
    this.network.current = this.network.courses = null;
    this.director.clear();
    this.ui.leave();
    a.sports.clear();
    a.render.setLighting(a.lighting);
    a.sports.setLighting(a.lighting);
    a.sports.changeCourse(a.course);
    a.sports.run = null;
    a.run = this.savedRun;
    a.home();
    a.stage.focus({ preventScroll: true });
  }
  light(value) {
    this.timeOfDay = value;
    const a = this.app,
      light = LIGHTS[value] ?? LIGHTS[this.leg.light];
    if (a.render.lighting !== light) {
      a.render.setLighting(light);
      a.sports.setLighting(light);
    }
    a.dirty = true;
    this.ui.lighting(light);
  }
  get position() {
    if (!this.leg) return 0;
    const progress = this.ride
      ? this.time / this.ride.duration
      : this.run
        ? this.run.d / this.run.course.length
        : 0;
    return this.leg.start + this.leg.length * clamp(progress, 0, 1);
  }
  seek(value) {
    const { index, fraction } = locateLeg(this.route, value);
    return this.go(index, fraction);
  }
  async prepare(route, fraction, token) {
    let source = this.network.current === route.group && this.network.courses?.get(route.key);
    if (!source) {
      const grid = await this.depot.warm(route.group);
      if (this.pending !== token || !grid) return;
      source = this.network.prepare(route.key, null, grid).get(route.key);
      this.depot.clear();
    }
    const a = this.app,
      course = carving(source, this.space);
    const run = new TourRun(course, a.surface);
    run.setSkis(a.kit.skis);
    a.sports.player.equip(a.kit);
    const party = a.company ? new DayParty(run, this.space) : null;
    run.collision = () => {
      if (!this.space.free(run.x, run.z, run.height)) return 'fixed';
      if (party?.nearPlayer()) return 'person';
    };
    // Buscar una distancia integrando desde la salida. Se llega con el
    // mismo canto, inercia y posición de los demás que viendo toda la bajada.
    // Ceder el hilo permite cancelar la búsqueda incluso en el móvil.
    const wanted = fraction * course.length;
    let start = performance.now();
    while (run.d < wanted && !run.completed && run.clock < 480) {
      run.step();
      if (!(run.ticks % 256) && performance.now() - start > 10) {
        await nextFrame();
        if (this.pending !== token) return;
        start = performance.now();
      }
    }
    if (this.pending !== token) return;
    run.event = (type) => this.event(type);
    this.run = a.run = run;
    this.party = party;
    a.resort.skiers.arrivals.begin(run);
    a.dem.snow = course.snow;
    a.dem.trimTiles(8);
    a.sports.changeCourse(course);
    this.state.company = party;
    this.state.track = course;
    this.state.skiing = true;
  }
  async prepareOpening(token) {
    const { app: a } = this;
    const r = a.render;
    if (!r.gpu || document.hidden || a.contextLost) return;
    // Calcular la vista de entrada sin dar un paso de física. Se puede
    // cancelar la búsqueda mientras se construye el relieve de destino.
    if (this.ride) this.liftStep(0);
    else this.skiStep(0, performance.now());
    const camera = a.rig.cam;
    // Un enlace directo no ha tenido el tiempo de precarga de la portada.
    r.prepareMaterials(camera, a.sports.player);
    const g = r.raceGround();
    const range = g === r.close ? r.cinemaRange(camera, false) : g.range;
    const work = g.preload(camera, a.dem.snow, range);
    let deadline = performance.now() + 8;
    while (!work.next().done) {
      if (performance.now() < deadline) continue;
      await (window.scheduler?.yield?.() ?? nextFrame());
      if (this.pending !== token || a.contextLost || document.hidden) return;
      deadline = performance.now() + 8;
    }
    // El tramo queda listo al tener su primera vista en el lienzo.
    // Los mandos y la física siguen detenidos durante la subida de las
    // mallas y texturas. Se ve el contador de carga si tarda más de 340 ms.
    this.drawScene(true);
    return true;
  }
  async go(index, fraction = 0) {
    if (!this.active) return;
    const a = this.app,
      legs = this.route.legs;
    const token = (this.pending = {});
    this.leg = legs[(index + legs.length) % legs.length];
    const { route } = this.leg;
    const log = globalThis.cerlerObserva;
    const trace = log?.begin('travesia', { leg: this.leg.index, lift: !!route.lift });
    this.ui.loading(this.leg);
    a.dem.pauseDetail();
    a.input.reset();
    a.resort.skiers.traffic.reset();
    a.audio.update(null);
    a.sports.clear();
    this.time = this.hold = this.until = 0;
    this.failure = false;
    this.ride = this.run = a.run = this.party = null;
    this.state = {
      style: 1,
      guide: 0,
      paths: false,
      contours: false,
      resort: true,
      cinema: true,
      seconds: 0,
      stable: this.reduced,
      riding: !!route.lift,
      skiing: false,
      exploring: !!route.lift && a.company,
      freeSki: !route.lift,
      surface: a.surface,
      cut: true,
    };
    try {
      if (route.lift) {
        a.dem.snow = null;
        a.sports.run = null;
        const ride = (this.ride = this.lifts);
        ride.begin(ride.lines.findIndex((l) => l.data.id === route.id));
        this.time = ride.duration * fraction;
        this.state.chair = { id: route.id, eyes: false, steady: this.reduced };
      } else {
        await this.prepare(route, fraction, token);
        if (this.pending !== token) return;
        if (!this.run) throw Error('Pista sin preparar: ' + route.id);
      }
      this.light(this.timeOfDay);
      this.director.start(this.leg, this.run, this.ride);
      if (this.ride) {
        // Al saltar al interior de un vano se conserva el punto elegido.
        // Después de ocho segundos se enlaza con la siguiente toma.
        const shot = this.director.shots.findLast((p) => this.time >= p.start);
        if (shot && this.time >= shot.end) this.until = this.time + 8;
      }
      const drawn = await this.prepareOpening(token);
      if (this.pending !== token) return;
      this.pending = null;
      this.failure = false;
      this.fresh = !drawn;
      this.ui.caption();
      this.ui.transport();
      a.render.budget?.reset();
      a.dirty = !drawn;
      a.lastFrame = performance.now();
      if (drawn) this.ui.update(a.lastFrame);
      log?.end(trace);
      // Anticipar una sola matriz. Pista y telesilla comparten la misma cola.
      for (let i = 1; i < legs.length; i++) {
        const next = legs[(this.leg.index + i) % legs.length].route;
        if (!next.lift) {
          if (next.group !== this.network.current) this.depot.warm(next.group).catch(() => {});
          break;
        }
      }
    } catch (error) {
      if (this.pending !== token) return;
      log?.fail(trace, error);
      this.pending = null;
      this.failure = true;
      this.pause(true);
      // El motivo técnico es para la consola. Quien juega sólo puede reintentar.
      console.warn(error);
      this.ui.error();
    } finally {
      log?.end(trace, { cancelled: true });
    }
  }
  event(type, info) {
    const a = this.app;
    if (type === 'recover') {
      a.sports.reset();
      this.director.clear();
      if (this.run.obstacle) a.input.buzz(0.48, true);
      this.ui.hint(t('travesia.deVuelta'));
    }
    if (type === 'pole') a.audio.hit(type, true);
    if (type === 'land') {
      const rough = Math.max(info.sit, info.nose);
      a.audio.hit(type, true, this.run.impact, rough);
      a.input.buzz(this.run.impact + 0.35 * rough, true);
    }
  }
  pause(value = !this.paused) {
    if (!this.active) return;
    const a = this.app;
    this.paused = value;
    this.ui.meter.reset();
    if (value) this.ui.show();
    this.director.drag = null;
    a.input.reset();
    a.audio.update(null);
    a.lastFrame = performance.now();
    a.dirty = true;
    this.ui.transport();
  }
  control() {
    if (!this.run) return;
    this.locked = !this.locked;
    this.hold = 0;
    this.ui.transport();
    this.ui.hint(t(this.locked ? 'travesia.mandoTuyo' : 'travesia.mandoGuia'));
  }
  camera() {
    const next = { cine: 'seguimiento', seguimiento: 'ojos', ojos: this.reduced ? 'seguimiento' : 'cine' };
    this.director.change(next[this.director.mode]);
    this.ui.transport();
    this.app.dirty = true;
  }
  key(e) {
    if (!this.active) return;
    const { code } = e;
    if (code === 'Tab') return this.ui.focus(e);
    if (e.target.tagName === 'BUTTON' && (code === 'Space' || code === 'Enter')) return;
    if (code === 'Escape') {
      e.preventDefault();
      if (!e.repeat && !this.ui.close()) this.leave();
      return;
    }
    if (this.ui.opened) return;
    if (skiKeys.has(code) && this.run && !this.pending && !this.paused) {
      e.preventDefault();
      if (!e.repeat) {
        this.app.keys.add(code);
        this.app.input.capture(e);
      }
      return;
    }
    const action = {
      KeyR: 'take',
      KeyV: 'photo',
      KeyC: 'camera',
      KeyH: 'hide',
      KeyI: 'readings',
      KeyT: 'light',
      KeyP: 'pause',
      KeyM: 'music',
      KeyB: 'sound',
      KeyF: 'recover',
      BracketLeft: 'prev',
      BracketRight: 'next',
      PageUp: 'prev',
      PageDown: 'next',
      KeyL: 'list',
      Enter: 'pause',
      Space: 'pause',
    }[code];
    if (action) {
      e.preventDefault();
      if (!e.repeat) this.ui.action(action);
    }
  }
  down(canvas, e, p) {
    this.ui.show();
    if (this.ui.close() || this.pending || this.failure) return;
    if (this.run && !this.paused && e.button === 0 && p.y > this.app.h * 0.49) {
      return this.app.input.begin(canvas, e, p);
    }
    if (this.director.drag) return;
    canvas.setPointerCapture(e.pointerId);
    this.director.drag = { ...p, id: e.pointerId };
  }
  move(e, p) {
    this.ui.show();
    const drag = this.director.drag;
    if (drag?.id === e.pointerId) {
      this.director.dragBy(p.x - drag.x, p.y - drag.y);
      Object.assign(drag, p);
      this.app.dirty = true;
    } else this.app.input.move(e, p);
  }
  up(e) {
    if (this.director.drag?.id === e.pointerId) this.director.drag = null;
    this.app.input.end(e);
  }
  liftStep(dt) {
    const { ride, director } = this;
    const last = this.time;
    this.time = Math.min(ride.duration, last + dt);
    if (!this.whole && !this.reduced && this.director.mode === 'cine') {
      const manual = this.director.drag || this.director.orbit > 0;
      if (manual) this.until = this.time + 2;
      const shots = director.shots;
      for (let i = 0; i < shots.length - 1; i++) {
        const start = shots[i + 1].start;
        if (last < shots[i].start || last >= start) continue;
        if (!this.until && last >= shots[i].end) this.until = last + 8;
        const end = Math.max(shots[i].end, this.until);
        if (this.time >= end && !manual && start > end) {
          this.time = start + this.time - end;
          this.until = 0;
        }
        break;
      }
    }
    director.chair(this, dt);
    if (dt > 0) this.app.audio.chair(ride, this.time);
    return this.time >= ride.duration;
  }
  skiStep(dt, now) {
    const { app: a, run: s, director } = this;
    const input = a.input;
    const prior = this.hold > 0;
    if (dt > 0) {
      const hand = driving(input.current()) || input.events.some((e) => driving(e.state));
      this.hold = hand ? 1.32 : Math.max(0, this.hold - dt);
      s.mode = this.locked || hand ? 'libre' : 'guia';
      input.advance(s, dt, now);
      a.audio.update(s.completed ? null : s, a.resort.trails, this.party ? a.resort.skiers.traffic : null);
    }
    if (prior !== this.hold > 0) this.ui.transport();
    const pose = s.visiblePose();
    const external = director.ski(pose, s.course, dt, this.locked || this.hold > 0);
    this.state.seconds = pose.clock;
    a.sports.render(pose, null, external, dt);
    return s.completed;
  }
  drawScene(cut) {
    const { app: a } = this;
    this.state.still = this.paused;
    this.state.cut = cut;
    const { p, cam } = a.rig;
    // En pista manda la nieve de cada descenso. Las sillas sí usan
    // las teselas de 50 cm cuando están disponibles.
    if (this.ride) a.dem.request(p.x, p.z, p.y - a.dem.get(p.x, p.z), a.render.quality);
    a.resort.prepare(cam, this.state);
    a.render.render(cam, this.state);
    if (this.run) a.sports.after(a.input);
  }
  frame(elapsed, now) {
    const { app: a } = this;
    if (document.hidden || this.pending || this.failure) return;
    a.input.poll();
    if (this.paused && !a.dirty) {
      a.render.budget?.idle(elapsed);
      return;
    }
    a.dirty = false;
    const first = this.fresh;
    const dt = this.paused || first ? 0 : elapsed;
    this.ui.idle(dt);
    const done = this.ride ? this.liftStep(dt) : this.skiStep(dt, now);
    this.fresh = false;
    if (dt > 0) a.render.tune?.(dt, false);
    this.drawScene(this.director.cut || first);
    this.ui.update(now);
    // El coste de crear el primer dibujo sigue en el contador de FPS.
    // El jugador no debe avanzar a ciegas durante esa preparación.
    if (first) a.lastFrame = performance.now();
    if (done && !this.paused) this.go(this.leg.index + 1);
  }
}
