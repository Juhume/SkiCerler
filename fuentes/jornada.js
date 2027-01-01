import { Vector3 } from 'three';
import { TrailNetwork, SnowDepot, LEVEL, COLORS } from './red.js';
import { DayLog, ENTRANCES, transfer } from './forfait.js';
import { turnGoal } from './reto.js';
import { ChairTour } from './telesilla.js';
import { distance, height, span, speed } from './unidades.js';
import { SNOWS } from './dinamica.js';
import { visits, drawPostcard, savePostcard } from './postal.js';
import { drawDayMap, openPlan } from './plano.js';
import { clamp, wrap } from './dem.js';
import { t } from './idioma.js';

const $ = (q) => document.querySelector(q);
const put = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};
const km = (m) => distance(m, { long: true });
const length = (m) => distance(m);
const descent = (m) => height(m);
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
    this.series = app.challenge.box;
    this.turns = Array.from(document.querySelectorAll('#forkDirections button'));
    this.badge();
  }
  get state() {
    return this.app.state;
  }
  badge() {
    $('#dayBtn').title = this.log.entries.length
      ? t('modo.jornadaSeguir', { lugar: this.network.stops[this.log.stop] })
      : t('modo.jornadaTitulo');
    $('#dayBtn').classList.toggle('saved', !!this.log.entries.length);
  }
  enter() {
    const a = this.app;
    if (this.active) return;
    this.active = true;
    this.saved = { course: a.course, freeSki: a.freeSki };
    a.freeSki = true;
    if (!a.details || a.full) this.depot.load().catch(() => {});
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
    if (!this.save(this.log.data())) this.app.message(t('jornada.sinGuardar'), 5000);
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
    put($('#dayLog em'), ' · ' + t('jornada.bajadas', { n: log.descents }));
    const reached = visits(log).size,
      total = Object.keys(this.network.stops).length;
    put($('#dayStamp'), t('jornada.zonas', { n: reached, total }));
    $('#dayLog').setAttribute(
      'aria-label',
      t('jornada.voz', { distancia: km(log.meters), n: reached, total })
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
          t(challenge ? 'jornada.llegadaReto' : 'jornada.llegadaSilla', { telesilla: name, n: this.goal })
        );
      } else {
        const detail =
          a.showTurns && last.bestTurns > 1
            ? t('jornada.virajes', { n: last.bestTurns })
            : '↓ ' + descent(last.drop);
        put(info, name + ' · ' + length(last.meters) + ' · ' + detail);
      }
    }
    // Como en la portada, la nieve solo se nombra si no es la de siempre.
    put(
      $('#daySettings span'),
      [t('ayuda.' + a.mode), a.surface !== 'pista' && SNOWS[a.surface].name]
        .filter(Boolean)
        .join(' · ')
    );
  }
  option(r) {
    const { icons } = this.app.data;
    const details = r.lift
      ? t('jornada.plazas', { n: r.seats }) + ' · ↑ ' + descent(r.drop)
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
      (r.lift ? t('comun.telesilla') : LEVEL[r.level]) +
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
    put($('#dayTrip'), back ? t('jornada.vuelta', { lugar: this.network.stops[this.log.start] }) : t('modo.jornadaTitulo'));
    for (const b of $('#departures').children) {
      const on = b.dataset.route === route.key;
      b.setAttribute('aria-pressed', String(on));
      if (on) b.scrollIntoView({ block: 'nearest' });
    }
    const walk = transfer(this.log.last, route);
    $('#dayTransfer').hidden = walk < 20;
    put($('#dayTransfer span'), t('jornada.enlace', { distancia: span(walk) }));
    put($('#dayGo span'), t(route.lift ? 'jornada.subir' : 'jornada.bajar'));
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
    const log = globalThis.cerlerObserva;
    const trace = log?.begin('jornada', { course: route.key });
    const b = $('#dayGo');
    b.disabled = true;
    b.setAttribute('aria-busy', 'true');
    put($('#dayGo span'), t('comun.preparandoNieve'));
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
      log?.end(trace);
      this.cancel();
    } catch (error) {
      // Si se salió del panel durante la descarga, el fallo ya no corresponde
      // a esta salida. Un error posterior, con la pista creada, sí es del juego.
      if (this.pending !== token) return;
      log?.fail(trace, error);
      if (a.course !== this.saved.course) throw error;
      this.cancel();
      put($('#dayGo span'), t('jornada.reintentar'));
      a.message(t('jornada.sinNieve'), 6500);
    } finally {
      log?.end(trace, { cancelled: true });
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
    globalThis.cerlerObserva?.event('remonte.inicio', { lift: route.id });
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
    this.nextSnow = null;
    if (first && !a.mountain?.active) {
      // Si sólo se consulta el plano o se cancela al embarcar, evitar la
      // petición de la nieve. Una llegada anticipada usa select() igualmente.
      if (a.details && !a.full && !this.depot.loading) this.nextSnow = first.group;
      else this.depot.warm(first.group);
    }
    a.lastFrame = performance.now();
  }
  arrive() {
    if (!this.ride) return;
    globalThis.cerlerObserva?.event('remonte.llegada', { lift: this.selected.id });
    if (this.app.mountain?.active) return this.app.mountain.arrive(true);
    this.log.add({ key: this.selected.key });
    this.app.season.lift(this.selected.key);
    this.hub();
    this.persist();
  }
  seat(onboard) {
    const a = this.app;
    this.ride.onboard = onboard;
    if (this.state.chair) this.state.chair.eyes = onboard;
    this.manual = false;
    a.rig.r = 1;
    put($('#chairCamera span'), t(onboard ? 'jornada.exterior' : 'jornada.bordo'));
    a.dirty = true;
  }
  pause(paused) {
    this.paused = paused;
    if (paused) this.app.audio.update(null);
    else if (this.app.audio.enabled) this.app.audio.init();
    this.app.lastFrame = performance.now();
    const b = $('#chairPause');
    b.innerHTML = this.app.data.icons[paused ? 'Play' : 'Pause'];
    b.setAttribute('aria-label', t(paused ? 'jornada.reanudar' : 'jornada.pausar'));
    this.app.dirty = true;
  }
  frame(dt, now) {
    const a = this.app,
      r = a.rig;
    if (document.hidden || a.dialog.opened) return;
    const ride = this.ride;
    if (ride) {
      a.input.poll();
      if (this.ride !== ride) return;
      if (this.paused && !a.dirty) {
        a.render.budget?.idle(dt);
        return;
      }
      if (!this.paused) {
        this.time = Math.min(ride.duration, this.time + dt * this.rate);
        if (this.time >= ride.duration) return this.arrive();
        if (this.nextSnow != null && this.time >= Math.min(12, ride.duration * 0.15)) {
          this.depot.warm(this.nextSnow);
          this.nextSnow = null;
        }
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
    return turnGoal(this.log.bestTurns);
  }
  beginRun() {
    $('#dayHUD').hidden = false;
    this.marker.hidden = $('#fork').hidden = true;
    this.lastFork = null;
    this.nextHUD = -1;
    this.indicate();
  }
  branch(course) {
    const a = this.app;
    a.course = a.rig.course = a.sports.course = a.state.track = course;
    a.sports.ground(course.snow);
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
    this.app.challenge.update(s, fork || (s.lastJunction && s.d <= s.lastJunction.d + 20));
    if (fork) {
      for (const [i, b] of this.turns.entries()) b.setAttribute('aria-pressed', String(i === choice));
      const pad = a.input.active ? 'LB / RB · ' : a.touch ? t('jornada.toca') + ' · ' : '';
      put($('#forkDistance'), pad + t('jornada.cruce', { distancia: span(Math.ceil(fork.d - s.d)) }));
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
      else put($('#dayTrip'), t('modo.jornadaTitulo'));
      this.persist();
      return;
    }
    if (name === 'dayMap') {
      a.dialog.show('dayMap');
      openPlan(a.dialog.panel, a.map, this.log, this.selected, this.returnTrip);
      return;
    }
    if (name === 'dayCard' && this.log.descents && a.dialog.opened === 'dayLog') {
      a.dialog.showChild('dayCard');
      drawPostcard($('#dayPostcard'), a.map, this.log);
      return;
    }
    if (name === 'dayLog' && a.dialog.opened === 'dayCard') return a.dialog.back();
    if (name === 'dayDownload' && a.dialog.opened === 'dayCard' && !a.data.frame)
      return savePostcard($('#dayPostcard'), (text) => a.message(text), t('jornada.archivo'));
    if (name === 'dayLog' || name === 'daySettings' || name === 'dayConfirm') return a.dialog.show(name);
    if (!this.ride) return;
    if (name === 'chairBack') {
      if (a.mountain?.active) return a.mountain.arrive(false);
      return this.hub(this.selected.key);
    }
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
        (r.lift ? t('comun.telesilla') : LEVEL[r.level]) +
        '</i></li>'
    );
    return (
      '<details id="wayHome"><summary>' +
      icons.Route +
      t('jornada.vuelta', { lugar: stops[this.log.start] }) +
      '<small>' +
      t('jornada.tramos', { n: plan.length }) +
      '</small>' +
      icons.ChevronDown +
      '</summary><ol>' +
      rows.join('') +
      '</ol>' +
      '<p>' + t('jornada.prioridad') + '</p>' +
      '<button class="secondary" data-action="dayGuide">' +
      t(this.log.homeward ? 'jornada.dejarVuelta' : 'jornada.seguirVuelta') +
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
      '<b>' + t('jornada.zonasVisitadas') + '</b><span>' +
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
            t(visited.has(id) ? 'jornada.visitada' : 'jornada.pendiente', { lugar: name }) +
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
          (e.bestTurns > 1 ? ' · ' + t('jornada.serie', { n: e.bestTurns }) : '') +
          '</small></span><i>' +
          (r.lift ? '↑ ' + descent(r.drop) : length(e.meters) + ' · ↓ ' + descent(e.drop)) +
          '</i></div>'
        );
      });
    return (
      '<div class="resultsGrid">' +
      line(km(log.meters), t('jornada.esquiados')) +
      line(descent(log.drop), t('jornada.desnivel')) +
      line(log.descents, t('jornada.bajada', { n: log.descents })) +
      '</div><div class="resultsGrid">' +
      line(log.lifts, t('jornada.subida', { n: log.lifts })) +
      line(clock(log.seconds), t('jornada.tiempo')) +
      line(speed(log.maxSpeed), t('meta.maxima')) +
      '</div>' +
      (log.turns
        ? '<div id="dayTechnique" class="resultsGrid">' +
          line(log.turns, t('jornada.giros')) +
          line(log.bestTurns, t('jornada.mejorSerie')) +
          line(this.goal, t('jornada.objetivo')) +
          '</div>'
        : '') +
      zones +
      (list.length ? '<h3>' + t('jornada.ultimos') + '</h3><div id="dayHistory">' + list.join('') + '</div>' : '') +
      '<p>' + t('jornada.guardado') + '</p>'
    );
  }
}
