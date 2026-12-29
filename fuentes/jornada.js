import { Vector3 } from 'three';
import { TrailNetwork, SnowDepot, LEVEL, COLORS } from './red.js';
import { DayLog, ENTRANCES, transfer } from './forfait.js';
import { ChairTour } from './telesilla.js';
import { speedText } from './esqui.js';
import { SNOWS } from './dinamica.js';
import { visits, drawPostcard, savePostcard } from './postal.js';
import { drawDayMap, openPlan } from './plano.js';
import { clamp, wrap } from './dem.js';

const $ = (q) => document.querySelector(q);
const put = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};
const km = (m) => (m / 1000).toFixed(2).replace('.', ',') + ' km';
const length = (m) => (m < 1000 ? Math.round(m) + ' m' : km(m));
const descent = (m) => Math.round(m) + ' m';
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const dot = (route) => '<i class="grade" style="--level:' + COLORS[route.level] + '"></i>';

export class DayMode {
  constructor(app, record, save) {
    this.app = app;
    this.save = save;
    this.network = new TrailNetwork(app.data);
    this.depot = new SnowDepot(app.data);
    this.log = DayLog.load(this.network, record) ?? new DayLog(this.network);
    this.tour = new ChairTour(app);
    this.active = false;
    this.marker = $('#turnMarker');
    this.series = $('#turnSeries');
    this.turns = Array.from(document.querySelectorAll('#forkDirections button'));
    this.badge();
  }
  get state() {
    return this.app.state;
  }
  badge() {
    $('#dayBtn').title = this.log.entries.length
      ? 'Continuar en ' + this.network.stops[this.log.stop]
      : 'Un día en Cerler';
    $('#dayBtn').classList.toggle('saved', !!this.log.entries.length);
  }
  enter() {
    const a = this.app;
    if (this.active) return;
    this.active = true;
    this.saved = { course: a.course, freeSki: a.freeSki };
    a.freeSki = true;
    this.depot.load().catch(() => {});
    this.hub();
  }
  leave() {
    if (!this.active) return;
    this.active = false;
    this.cancel();
    this.ride = null;
    this.depot.clear();
    $('#day').hidden = $('#dayHUD').hidden = this.series.hidden = true;
    const a = this.app;
    delete a.stage.dataset.day;
    a.freeSki = this.saved.freeSki;
    this.resetCourse();
    this.saved = null;
    this.badge();
  }
  resetCourse() {
    this.lastFork = null;
    const a = this.app;
    if (a.course !== this.saved.course) {
      a.course = a.rig.course = this.saved.course;
      a.sports.changeCourse(a.course);
      a.run = a.party = null;
      a.sports.run = null;
      this.depot.clear();
    }
    this.network.courses = this.network.current = null;
  }
  fresh(base) {
    if (!ENTRANCES.includes(base)) return;
    this.log = new DayLog(this.network, base);
    this.hub();
    this.persist();
  }
  persist() {
    this.badge();
    if (!this.save(this.log.data())) this.app.message('Jornada guardada solo en esta ventana.', 5000);
  }
  hub(prefer) {
    const a = this.app;
    this.cancel();
    this.ride = null;
    this.paused = false;
    this.resetCourse();
    a.setView('day');
    a.stage.dataset.day = 'station';
    a.stage.dataset.mode = 'orbit';
    a.rig.mode = 'orbit';
    a.rig.foot = null;
    a.syncLayer();
    a.sports.clear();
    $('#day').hidden = $('#dayStation').hidden = false;
    $('#dayHUD').hidden = $('#dayChair').hidden = this.series.hidden = true;
    const log = this.log;
    this.options = this.network.exits(log.stop);
    this.returnTrip = this.network.backToBase(log.stop, log.start);
    const last = log.entries.at(-1);
    put($('#dayTitle'), this.network.stops[log.stop]);
    $('#dayGates').hidden = !!last;
    for (const b of document.querySelectorAll('[data-base]'))
      b.setAttribute('aria-pressed', String(log.stop === b.dataset.base));
    put($('#dayLog small'), km(log.meters) + ' · ↓ ' + descent(log.drop));
    put($('#dayLog em'), ' · ' + log.descents + (log.descents === 1 ? ' bajada' : ' bajadas'));
    const reached = visits(log).size,
      total = Object.keys(this.network.stops).length;
    put($('#dayStamp'), reached + ' / ' + total + ' zonas');
    $('#dayLog').setAttribute(
      'aria-label',
      'Mi jornada · ' + km(log.meters) + ' · ' + reached + ' de ' + total + ' zonas visitadas'
    );
    const list = $('#departures');
    list.innerHTML = this.options.map((route) => this.option(route)).join('');
    list.scrollTop = 0;
    this.settings();
    const suggested = log.homeward ? this.returnTrip[0] : null;
    this.select(this.options.find((r) => r.key === prefer) ?? suggested ?? this.options[0], true);
    this.nextPaint = 0;
    a.stage.focus({ preventScroll: true });
  }
  settings() {
    const a = this.app;
    const info = $('#dayArrival');
    const last = this.log.entries.at(-1);
    info.hidden = !last;
    if (last) {
      const name = this.log.last.name;
      if (this.log.last.lift) {
        const challenge = a.showTurns && this.options.some((r) => !r.lift);
        put(
          info,
          'Subida en ' +
            name +
            (challenge ? ' · Enlaza ' + this.goal + ' virajes' : ' · Elige la siguiente salida')
        );
      } else {
        const detail =
          a.showTurns && last.bestTurns > 1
            ? last.bestTurns + ' virajes seguidos'
            : '↓ ' + descent(last.drop);
        put(info, name + ' · ' + length(last.meters) + ' · ' + detail);
      }
    }
    put(
      $('#daySettings span'),
      (a.mode === 'guia' ? 'Con guía' : 'Sin ayudas') + ' · ' + SNOWS[a.surface].name
    );
  }
  option(r) {
    const { icons } = this.app.data;
    const details = r.lift
      ? r.seats + ' plazas · ↑ ' + descent(r.drop)
      : length(r.distance) + ' · ↓ ' + descent(r.drop);
    return (
      '<button data-route="' +
      r.key +
      '"><span class="dayIcon">' +
      (r.lift ? icons.CableCar : dot(r)) +
      '</span>' +
      '<span class="dayMajor"><b>' +
      r.name +
      '</b><small>' +
      icons.ArrowRight +
      this.network.stops[r.to] +
      '</small></span>' +
      '<span class="dayMinor"><b>' +
      (r.lift ? 'Telesilla' : LEVEL[r.level]) +
      '</b><small>' +
      details +
      '</small></span>' +
      icons.Check +
      '</button>'
    );
  }
  cancel() {
    this.pending = null;
    $('#dayGo').disabled = false;
    $('#dayGo').removeAttribute('aria-busy');
  }
  select(route, reframe = false) {
    if (!this.options.includes(route)) return;
    const a = this.app;
    this.cancel();
    const previous = this.selected;
    this.selected = route;
    const back = this.log.homeward && this.returnTrip[0] === route;
    put($('#dayTrip'), back ? 'Vuelta a ' + this.network.stops[this.log.start] : 'Un día en Cerler');
    for (const b of $('#departures').children) {
      const on = b.dataset.route === route.key;
      b.setAttribute('aria-pressed', String(on));
      if (on) b.scrollIntoView({ block: 'nearest' });
    }
    const walk = transfer(this.log.last, route);
    $('#dayTransfer').hidden = walk < 20;
    put($('#dayTransfer span'), 'Enlace a pie · ' + walk + ' m en planta');
    put($('#dayGo span'), route.lift ? 'Subir en telesilla' : 'Empezar bajada');
    this.drawMap();
    if (
      reframe ||
      (previous !== route && (route.lift || previous?.lift || previous?.group !== route.group))
    )
      this.scenery(!reframe && !a.stable);
    const [x, z] = route.line[0];
    put($('#dayHeight'), descent(a.dem.get(x, z)));
    if (!reframe && route === previous) return;
    a.warming = null;
    if (this.network.current !== route.group) this.network.courses = this.network.current = null;
    if (route.lift) {
      this.depot.clear();
      return;
    }
    // Al llegar en silla la nieve puede estar ya en memoria. Preparar las
    // curvas y el relieve visible con el tiempo libre del panel de salidas.
    this.depot.warm(route.group).then(
      (grid) => {
        if (!grid || !a.render.gpu) return;
        const idle = window.requestIdleCallback?.bind(window) ?? ((fn) => setTimeout(fn, 16));
        idle(() => {
          if (
            !this.active ||
            this.selected !== route ||
            a.view !== 'day' ||
            this.ride ||
            this.pending ||
            this.depot.current !== route.group
          )
            return;
          this.network.prepare(route.key, null, grid);
          a.preloadStart();
        });
      },
      () => {}
    ); // El botón de salida permite reintentar la descarga.
  }
  drawMap() {
    if (this.active && this.app.view === 'day' && !this.ride && this.selected) {
      drawDayMap($('#dayCanvas'), this.app.map, this.log, this.selected);
    }
  }
  scenery(animate) {
    const a = this.app,
      r = a.rig,
      route = this.selected;
    const spot = { 19138503: 11, 19138545: 12, 19138392: 13, 19138537: 15, 991503599: 16 }[route.id];
    if (spot !== undefined) r.bookmark(spot, animate);
    else {
      const [x, z] = route.line[0];
      const [u, v] = route.line.find(([u, v]) => Math.hypot(u - x, v - z) > 45) ?? route.line.at(-1);
      const yaw = Math.atan2(u - x, z - v) + (route.lift ? 0.76 : 0.31);
      const radius = route.lift ? 46 : 68;
      const ex = x - radius * Math.sin(yaw),
        ez = z + radius * Math.cos(yaw);
      const floor = a.dem.get(x, z);
      r.move(
        new Vector3(ex, Math.max(floor + (route.lift ? 15 : 23), a.dem.get(ex, ez) + 9), ez),
        new Vector3(x, floor + (route.lift ? 2 : -4), z),
        animate,
        0.72
      );
    }
    a.dirty = true;
  }
  async go() {
    const a = this.app,
      route = this.selected;
    if (this.pending || a.view !== 'day' || this.ride || a.dialog.opened) return;
    a.stage.focus({ preventScroll: true });
    if (route.lift) return this.up();
    const token = (this.pending = {});
    const b = $('#dayGo');
    b.disabled = true;
    b.setAttribute('aria-busy', 'true');
    put($('#dayGo span'), 'Preparando nieve…');
    try {
      const grid = await this.depot.warm(route.group);
      if (this.pending !== token) return;
      if (!grid) return this.select(route);
      if (a.dialog.opened) {
        this.select(route);
        return;
      }
      const course = this.network.prepare(route.key, null, grid).get(route.key);
      this.depot.clear();
      a.course = a.rig.course = course;
      a.sports.changeCourse(course);
      a.stage.dataset.day = 'ski';
      $('#day').hidden = true;
      a.dem.trimTiles(8);
      a.play(false);
      this.cancel();
    } catch (error) {
      // Si se salió del panel durante la descarga, el fallo ya no corresponde
      // a esta salida. Un error posterior, con la pista creada, sí es del juego.
      if (this.pending !== token) return;
      if (a.course !== this.saved.course) throw error;
      this.cancel();
      put($('#dayGo span'), 'Reintentar bajada');
      a.message('No se pudo preparar la nieve. Comprueba la conexión o la carpeta «terreno».', 6500);
    }
  }
  finish() {
    if (!this.active || this.app.view !== 'race' || !this.app.run.completed) return;
    this.log.add(this.app.run.entry());
    this.hub();
    this.persist();
  }
  up() {
    const a = this.app;
    const route = this.selected;
    a.warming = null;
    const ride = (this.ride = this.tour);
    ride.begin(ride.lines.findIndex((l) => l.data.id === route.id));
    this.time = 0;
    this.rate = 1;
    this.paused = false;
    this.reduced = a.stable;
    a.rig.mode = 'orbit';
    a.rig.motion = null;
    a.stage.dataset.day = 'chair';
    $('#dayStation').hidden = true;
    $('#dayChair').hidden = false;
    put($('#chairCaption strong'), route.name);
    put($('#chairSpeed'), '1×');
    this.seat(false);
    this.pause(false);
    this.state.riding = true;
    this.state.chair = { id: route.id, eyes: false, steady: this.reduced };
    a.render.budget?.reset();
    const first = this.network.exits(route.to).find((option) => !option.lift);
    if (first) this.depot.warm(first.group);
    a.lastFrame = performance.now();
  }
  arrive() {
    if (!this.ride) return;
    this.log.add({ key: this.selected.key });
    this.hub();
    this.persist();
  }
  seat(onboard) {
    const a = this.app;
    this.ride.onboard = onboard;
    if (this.state.chair) this.state.chair.eyes = onboard;
    this.manual = false;
    a.rig.r = 1;
    put($('#chairCamera span'), onboard ? 'Vista exterior' : 'A bordo');
    a.dirty = true;
  }
  pause(paused) {
    this.paused = paused;
    if (paused) this.app.audio.update(null);
    else if (this.app.audio.enabled) this.app.audio.init();
    this.app.lastFrame = performance.now();
    const b = $('#chairPause');
    b.innerHTML = this.app.data.icons[paused ? 'Play' : 'Pause'];
    b.setAttribute('aria-label', paused ? 'Reanudar subida' : 'Pausar subida');
    this.app.dirty = true;
  }
  frame(dt, now) {
    const a = this.app,
      r = a.rig;
    if (document.hidden || a.dialog.opened) return;
    const ride = this.ride;
    if (ride) {
      if (this.paused && !a.dirty) return;
      if (!this.paused) {
        this.time = Math.min(ride.duration, this.time + dt * this.rate);
        if (this.time >= ride.duration) return this.arrive();
        a.audio.chair(ride, this.time, this.rate);
        a.render.tune?.(dt, false);
      }
      ride.view(this);
      this.state.still = this.paused;
      put($('#chairCaption span'), descent(ride.place(this.time).point.y));
      put($('#chairRemaining'), clock(Math.ceil((ride.duration - this.time) / this.rate)));
      $('#chairLine i').style.transform = 'scaleX(' + this.time / ride.duration + ')';
    } else {
      if (a.render.refineAt && now >= a.render.refineAt) a.dirty = true;
      this.state.seconds = now * 0.001;
      if (!a.dirty && !r.motion && !a.keys.size && !a.joy.x && !a.joy.z) {
        if (!a.resort.animate || now < this.nextPaint) return;
        // Con la cámara quieta solo se actualizan sillas y esquiadores.
        this.nextPaint = now + (a.render.gpu ? 0 : 85);
        a.resort.move();
        a.render.render(r.cam, this.state);
        return;
      }
      r.update(dt, a.keys, a.joy, false);
    }
    const p = r.p;
    a.dem.request(p.x, p.z, p.y - a.dem.get(p.x, p.z), a.render.quality);
    a.resort.prepare(r.cam, this.state);
    a.render.render(r.cam, this.state);
    a.dirty = false;
  }
  get goal() {
    return Math.max(3, this.log.bestTurns + 1);
  }
  hint() {
    const a = this.app;
    const steer = a.input.active
      ? 'Alterna los giros con la palanca'
      : a.touch
        ? 'Gira a ambos lados'
        : 'Alterna ← y →';
    return steer + ' · Enlaza ' + this.goal + ' virajes' + (a.touch || a.input.active ? '' : ' · ↓ Frena');
  }
  coaching() {
    const easing = this.app.input.active
      ? 'Acerca la palanca al centro'
      : this.app.touch
        ? 'Acerca el dedo al punto de inicio'
        : 'Añade Mayús mientras giras';
    const control =
      '<p>' +
      easing +
      ' para suavizar la curva y conservar velocidad. A cierta velocidad, gira fuerte mientras frenas para derrapar con los esquís en paralelo.</p>';
    if (!this.app.showTurns) return control;
    return (
      control +
      '<h3>Enlaza ' +
      this.goal +
      ' virajes</h3>' +
      '<p>En una zona ancha, coge velocidad y mantén el giro medio segundo. Suelta y cambia de lado antes de cuatro segundos. Cuenta el giro que haces tú sobre la nieve, también con guía.</p>'
    );
  }
  updateSeries(s, crossing) {
    const box = this.series;
    const { current, best, next } = s.turns;
    if (this.linked && !current) this.seriesUntil = s.clock + 1.8;
    this.linked = current;
    // En un cruce manda el destino de la pista. Ocultar las indicaciones
    // de técnica también durante la salida del cruce y después de un salto.
    const hide =
      !this.app.showTurns ||
      !!crossing ||
      s.airborne ||
      this.app.feedbackTime > 0 ||
      (!current && s.clock >= this.seriesUntil);
    if (box.hidden !== hide) box.hidden = hide;
    if (hide) return;
    const goal = this.goal;
    const done = current >= goal;
    box.classList.toggle('achieved', done);
    put(
      box.firstElementChild,
      current
        ? done
          ? current + ' seguidos'
          : current + ' / ' + goal + ' virajes'
        : 'Mejor serie · ' + best
    );
    put(
      box.children[1],
      current ? (next < 0 ? 'Ahora a la izquierda' : 'Ahora a la derecha') : 'Vuelve a enlazar'
    );
    box.lastElementChild.style.transform = 'scaleX(' + Math.min(current / goal, 1) + ')';
  }
  beginRun() {
    this.series.hidden = true;
    this.linked = this.seriesUntil = 0;
    $('#dayHUD').hidden = false;
    this.marker.hidden = $('#fork').hidden = true;
    this.lastFork = null;
    this.nextHUD = -1;
    this.indicate();
  }
  branch(course) {
    const a = this.app;
    a.course = a.rig.course = a.sports.course = a.state.track = course;
    // Se conservan las mallas, sombras, huellas, la estela y los visitantes.
    a.render.raceLine(course);
    this.indicate();
  }
  indicate() {
    const a = this.app,
      route = a.run.course.route;
    put($('#dayDirection strong'), route.name);
    $('#dayDirection .grade').style.setProperty('--level', COLORS[route.level]);
    this.nextHUD = -1;
  }
  pointTurn(s, fork, side) {
    const a = this.app,
      marker = this.marker;
    const turn = fork || s.lastJunction;
    if (!turn || turn.d - s.d > 90 || s.d - turn.d > 11) {
      if (!marker.hidden) marker.hidden = true;
      return;
    }
    const route = turn.choices[fork ? side : turn.side];
    const p = route.at(turn.d + 32);
    const q = a.rig.project(p.x, p.y + 1.3, p.z);
    const margin = Math.min(115, a.w * 0.27);
    let show =
      !!q &&
      q.x >= margin &&
      q.x <= a.w - margin &&
      q.y > (fork && a.w <= 715 ? 225 : 136) &&
      q.y < a.h * 0.79;
    // Evitar carteles flotando al otro lado de un cambio de rasante.
    const eye = a.rig.p;
    for (let k = 1; show && k < 9; k++) {
      const t = k / 9;
      const h = s.snow.height(eye.x + (p.x - eye.x) * t, eye.z + (p.z - eye.z) * t);
      if (h > eye.y + (p.y + 1.3 - eye.y) * t + 0.12) show = false;
    }
    marker.hidden = !show;
    if (!show) return;
    if (this.markerKey !== route.def.id) {
      this.markerKey = route.def.id;
      put(marker.lastElementChild, route.route.name);
      marker.style.setProperty('--level', route.def.color);
    }
    marker.style.transform =
      'translate3d(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px,0) translate(-50%,-100%)';
  }
  hud() {
    const a = this.app,
      s = a.run;
    const fork = s.approaching ? s.fork : null;
    const choice = s.side;
    this.pointTurn(s, fork, choice);
    if (this.lastFork !== fork) {
      this.lastFork = fork;
      $('#fork').hidden = !fork;
      this.nextHUD = -1;
      if (fork)
        for (const [i, c] of fork.choices.entries()) {
          const b = this.turns[i];
          put(b.querySelector('b'), c.route.name);
          put(b.querySelector('small'), LEVEL[c.route.level] + ' · ' + this.network.stops[c.route.to]);
          b.style.setProperty('--level', c.def.color);
        }
    }
    if (fork && this.lastSide !== choice) this.nextHUD = -1;
    if (s.clock < this.nextHUD) return;
    this.nextHUD = s.clock + 0.08;
    this.lastSide = choice;
    this.updateSeries(s, fork || (s.lastJunction && s.d <= s.lastJunction.d + 20));
    if (fork) {
      for (const [i, b] of this.turns.entries()) b.setAttribute('aria-pressed', String(i === choice));
      const pad = a.input.active ? 'LB / RB · ' : a.touch ? 'Toca para elegir · ' : '';
      put($('#forkDistance'), pad + 'Cruce en ' + Math.ceil(fork.d - s.d) + ' m');
    }
    const route = s.course.route;
    const remaining = Math.max(0, route.distance * (1 - s.d / s.course.length));
    put($('#dayDirection small'), this.network.stops[route.to] + ' · ' + length(remaining));
    const look = s.course.at(s.d + clamp(s.speed * 2.35, 22, 55));
    const bearing = Math.atan2(look.x - s.x, s.z - look.z);
    $('#dayDirection svg').style.transform = 'rotate(' + wrap(bearing - s.yaw) + 'rad)';
    put($('#dayTotal'), km(this.log.meters + s.meters) + '   ·   ↓ ' + descent(this.log.drop + s.drop));
  }
  turn(side) {
    const a = this.app;
    if (a.view === 'race' && !a.dialog.opened && !a.photo.active && a.run.choose(side)) {
      this.hud();
      a.stage.focus({ preventScroll: true });
    }
  }
  key(e) {
    const a = this.app;
    if (a.dialog.opened || a.photo.active) return false;
    const code = e.code;
    const button = e.target.tagName === 'BUTTON';
    if (a.view === 'race') {
      const side = { KeyQ: 0, KeyE: 1, Digit1: 0, Digit2: 1 }[code];
      if (side === undefined) return false;
      e.preventDefault();
      if (!e.repeat) this.turn(side);
      return true;
    }
    if ((button && (code === 'Space' || code === 'Enter')) || code === 'Tab') return false;
    let action;
    if (this.ride) {
      action = {
        KeyC: 'chairCamera',
        KeyP: 'chairPause',
        Space: 'chairPause',
        Escape: 'chairBack',
        Enter: 'chairEnd',
        KeyF: 'chairSpeed',
        KeyM: 'audio',
      }[code];
      if (code.startsWith('Arrow')) {
        this.manual = true;
        const r = a.rig;
        if (code === 'ArrowLeft' || code === 'ArrowRight') r.yaw += code === 'ArrowRight' ? 0.103 : -0.103;
        else r.pitch += code === 'ArrowUp' ? 0.081 : -0.081;
        a.dirty = true;
      }
    } else {
      action = { Enter: 'dayGo', Escape: 'home', KeyJ: 'dayLog', KeyF: 'dayMap' }[code];
      if (['ArrowDown', 'ArrowUp'].includes(code)) {
        const n = this.options.length;
        const i = this.options.indexOf(this.selected);
        this.select(this.options[(i + (code === 'ArrowUp' ? -1 : 1) + n) % n]);
        a.stage.focus({ preventScroll: true });
      } else if (/^Digit[1-9]$/.test(code)) {
        const option = this.options[Number(code.at(-1)) - 1];
        if (option) this.select(option);
      } else if (!action) return false;
    }
    if (action && !e.repeat) a.action(action);
    if (action || code.startsWith('Arrow') || code.startsWith('Digit') || this.ride) {
      e.preventDefault();
      return true;
    }
    return false;
  }
  action(name) {
    const a = this.app;
    if (name === 'dayGo') return this.go();
    if (name === 'dayReturn') return this.hub(a.run.course.route.key);
    if (name === 'dayFresh') return this.fresh('molino');
    if (name === 'dayGuide' && this.returnTrip.length && a.dialog.opened === 'dayMap') {
      this.log.homeward = !this.log.homeward;
      a.dialog.hide();
      if (this.log.homeward) this.select(this.returnTrip[0]);
      else put($('#dayTrip'), 'Un día en Cerler');
      this.persist();
      return;
    }
    if (name === 'dayMap') {
      a.dialog.show('dayMap');
      openPlan(a.dialog.panel, a.map, this.log, this.selected, this.returnTrip);
      return;
    }
    if (name === 'dayCard' && this.log.descents && a.dialog.opened === 'dayLog') {
      a.dialog.show('dayCard');
      drawPostcard($('#dayPostcard'), a.map, this.log);
      return;
    }
    if (name === 'dayDownload' && a.dialog.opened === 'dayCard' && !a.data.frame)
      return savePostcard($('#dayPostcard'), (t) => a.message(t));
    if (name === 'dayLog' || name === 'daySettings' || name === 'dayConfirm') return a.dialog.show(name);
    if (!this.ride) return;
    if (name === 'chairBack') return this.hub(this.selected.key);
    if (name === 'chairCamera') return this.seat(!this.ride.onboard);
    if (name === 'chairPause') return this.pause(!this.paused);
    if (name === 'chairEnd') return this.arrive();
    if (name === 'chairSpeed') {
      this.rate = this.rate === 1 ? 4 : this.rate === 4 ? 12 : 1;
      put($('#chairSpeed'), this.rate + '×');
      a.dirty = true;
    }
    a.stage.focus({ preventScroll: true });
  }
  wayHome() {
    const plan = this.returnTrip;
    if (!plan.length) return '';
    const { stops } = this.network,
      { icons } = this.app.data;
    const rows = plan.map(
      (r) =>
        '<li class="historyLeg">' +
        (r.lift ? icons.CableCar : dot(r)) +
        '<span><b>' +
        r.name +
        '</b><small>' +
        stops[r.to] +
        '</small></span><i>' +
        (r.lift ? 'Telesilla' : LEVEL[r.level]) +
        '</i></li>'
    );
    return (
      '<details id="wayHome"><summary>' +
      icons.Route +
      'Vuelta a ' +
      stops[this.log.start] +
      '<small>' +
      plan.length +
      (plan.length === 1 ? ' tramo' : ' tramos') +
      '</small>' +
      icons.ChevronDown +
      '</summary><ol>' +
      rows.join('') +
      '</ol>' +
      '<p>Se priorizan las pistas más fáciles. Si te desvías, recibirás una nueva sugerencia en la próxima parada.</p>' +
      '<button class="secondary" data-action="dayGuide">' +
      (this.log.homeward ? 'Dejar de sugerir la vuelta' : 'Seguir esta ruta') +
      '</button></details>'
    );
  }
  summary() {
    const log = this.log;
    const line = (n, k) => '<div><b>' + n + '</b><span>' + k + '</span></div>';
    const visited = visits(log);
    const stops = Object.entries(this.network.stops);
    const zones =
      '<details id="dayZones"><summary>' +
      this.app.data.icons.MapPin +
      '<b>Zonas visitadas</b><span>' +
      visited.size +
      ' / ' +
      stops.length +
      '</span>' +
      this.app.data.icons.ChevronDown +
      '</summary><ul>' +
      stops
        .map(
          ([id, name]) =>
            '<li aria-label="' +
            name +
            (visited.has(id) ? ', visitada' : ', pendiente') +
            '" class="' +
            (visited.has(id) ? 'visited' : '') +
            '">' +
            (visited.has(id) ? this.app.data.icons.Check : this.app.data.icons.Circle) +
            '<span>' +
            name +
            '</span></li>'
        )
        .join('') +
      '</ul></details>';
    const list = log.entries
      .slice()
      .reverse()
      .map((e) => {
        const r = this.network.byKey.get(e.key);
        return (
          '<div class="historyLeg">' +
          (r.lift ? this.app.data.icons.CableCar : dot(r)) +
          '<span><b>' +
          r.name +
          '</b><small>' +
          this.network.stops[r.to] +
          (e.bestTurns > 1 ? ' · Serie de ' + e.bestTurns : '') +
          '</small></span><i>' +
          (r.lift ? '↑ ' + descent(r.drop) : length(e.meters) + ' · ↓ ' + descent(e.drop)) +
          '</i></div>'
        );
      });
    return (
      '<div class="resultsGrid">' +
      line(km(log.meters), 'Esquiados') +
      line(descent(log.drop), 'Desnivel bajado') +
      line(log.descents, log.descents === 1 ? 'Bajada' : 'Bajadas') +
      '</div><div class="resultsGrid">' +
      line(log.lifts, log.lifts === 1 ? 'Subida' : 'Subidas') +
      line(clock(log.seconds), 'Tiempo en pista') +
      line(speedText(log.maxSpeed) + ' km/h', 'Máxima') +
      '</div>' +
      (log.turns
        ? '<div id="dayTechnique" class="resultsGrid">' +
          line(log.turns, 'Virajes') +
          line(log.bestTurns, 'Mejor serie') +
          line(this.goal, 'Objetivo') +
          '</div>'
        : '') +
      zones +
      (list.length ? '<h3>Últimos trayectos</h3><div id="dayHistory">' + list.join('') + '</div>' : '') +
      '<p>La jornada se guarda en este navegador en cada llegada. Los telesillas y los enlaces a pie quedan fuera de la distancia esquiada.</p>'
    );
  }
}
