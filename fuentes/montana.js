import { clamp } from './dem.js';
import { Walkways } from './paseo.js';
import { mountainTraffic } from './grupo.js';
import { MountainSnow } from './nieve_abierta.js';
import { MountainCourse, MountainRun, boardingOptions, canBoard, BOARD_RADIUS } from './libre.js';
import { atlas } from './atlas.js';
import { mountSection } from './perfil_tramo.js';
import { catalogo, grados, precision, salida, sectores, medidas } from './catalogo.js';
import { valleyRoute, ValleyRun } from './valle.js';
import { drawValleyCard } from './postal_valle.js';
import { savePostcard } from './postal.js';

const $ = (s) => document.querySelector(s);
function put(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
const distance = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2).replace('.', ',') + ' km');
const place = (p) =>
  p.onPiste ? (p.path?.name && p.path.name !== '-' ? p.path.name : 'En pista') : 'Fuera de pista';
const altitude = (y) => Math.round(y) + ' m';

export function departures(network) {
  const starts = new Map();
  for (const stop of Object.keys(network.stops)) {
    const routes = network.exits(stop);
    const route = routes.filter((r) => !r.lift).sort((a, b) => a.level - b.level)[0] ?? routes[0];
    const [[x, z], [u, v]] = route.line;
    if (route.lift && routes.length > 1) {
      // Ampriu comparte una misma explanada de llegada entre dos telesillas.
      const [x0, z0] = network.routes.find((r) => r.to === stop).exit;
      starts.set(stop, { stop, x: x0, z: z0, yaw: Math.atan2(x - x0, z0 - z), base: true });
      continue;
    }
    // En las bases se empieza junto a la cola y de cara al embarque.
    const yaw = Math.atan2(u - x, z - v);
    const r = route.lift ? 16 : 0;
    starts.set(stop, {
      stop,
      x: x - Math.sin(yaw) * r,
      z: z + Math.cos(yaw) * r,
      yaw,
      base: !!r,
      name: route.name,
    });
  }
  return starts;
}

export class Mountain {
  constructor(app, visited, save) {
    this.app = app;
    this.save = save;
    this.active = false;
    this.network = app.day.network;
    this.trails = catalogo(app.data.paths);
    this.byKey = new Map(this.trails.map(t=>[t.key,t]));
    this.stops = departures(this.network);
    this.route = valleyRoute(app.data);
    this.stamps = new Set(
      this.network.lifts.filter((l) => Array.isArray(visited) && visited.includes(l.id)).map((l) => l.id)
    );
    this.point = this.stops.get('pico');
    this.north = false;
    this.overview = true;
    this.hudBox = $('#mountainHUD');
    this.lifts = $('#liftOptions');
    this.bearing = $('#liftBearing');
    this.name = $('#openAtlas strong');
    this.detail = $('#openAtlas small');
    this.liftIcon = this.bearing.firstElementChild;
    this.liftText = this.bearing.lastElementChild;
  }
  orientation() {
    return (
      '<div class="atlasSwitch" role="group" aria-label="Orientación del plano">' +
      '<button type="button" id="atlasPanorama" data-action="mountainPanorama" aria-controls="atlas" ' +
      'aria-label="Panorámica de pistas" title="Panorámica de pistas">' +
      this.app.data.icons.MountainSnow + '<span>Panorámica</span></button>' +
      '<button type="button" id="atlasNorth" data-action="mountainNorth" aria-controls="atlas" ' +
      'aria-label="Norte arriba" title="Norte arriba · Vista a escala">' +
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="10.5" stroke="currentColor" stroke-width="1.5"/>' +
      '<path d="M12 3.5 16 13 12 11 8 13Z" fill="#ff602b"/>' +
      '<path d="M12 20.5 8 13 12 11 16 13Z" fill="currentColor"/></svg>' +
      '<span>Norte arriba</span></button></div>'
    );
  }
  loadPanorama() {
    // La ilustración es opcional. En cuanto se abre el plano ya se pueden
    // elegir ejes y salidas aunque la imagen tarde o se pierda la conexión.
    if (this.panorama || this.loadingPanorama || !this.app.data.panorama) return;
    const img = new Image();
    const log = globalThis.cerlerObserva;
    const id = log?.begin('panoramica');
    this.loadingPanorama = true;
    img.decoding = 'async';
    img.onload = () => {
      log?.end(id);
      this.panorama = img;
      this.loadingPanorama = false;
      this.app.data.panorama = null;
      if (!this.north && this.app.dialog.opened === 'mountain') atlas($('#atlas'), this);
    };
    img.onerror = () => {
      log?.end(id, {}, true);
      this.loadingPanorama = false;
    };
    img.src = this.app.data.panorama;
  }
  panel() {
    const options = [...this.stops.keys()]
      .map((id) => '<option value="' + id + '">' + this.network.stops[id] + '</option>')
      .join('');
    const pistes = sectores.map(sector=>{
      const part = this.trails.filter(t=>t.sector===sector).sort((a,b)=>a.name.localeCompare(b.name,'es'));
      return '<optgroup label="'+sector+' · '+part.length+'">'+part.map(t=>
        '<option value="pista-'+t.key+'">'+t.name+'</option>').join('')+'</optgroup>';
    }).join('');
    const a = this.app;
    const desc = this.active ? distance(this.total + a.run.meters) + ' esquiados' : 'Elige una pista o un remonte';
    const badges = this.network.lifts
      .map(
        (l) =>
          '<span class="' + (this.stamps.has(l.id) ? 'visited' : '') + '" title="' + l.name + '"></span>'
      )
      .join('');
    return (
      '<div class="atlasLayout"><div class="atlasPaper"><div class="atlasViewport">' +
      '<canvas id="atlas" width="1600" height="1300" role="img"></canvas>' +
      '<button data-action="mountainZoom" id="atlasZoom" aria-controls="atlas">' +
      a.data.icons.ZoomOut + a.data.icons.ZoomIn + '<span></span></button></div>' +
      '<div class="atlasLegend"><span><i></i>Pistas</span><span>Remontes</span><span>Salida</span></div></div>' +
      '<section class="atlasSide"><div class="atlasPlace"><label for="openStop">' +
      desc +
      '</label>' +
      '<select id="openStop">' +
      (this.active ? '<option value="here">Mi posición</option>' : '') +
      '<optgroup label="Estaciones y remontes">'+options+'</optgroup>'+pistes+
      '<option hidden value="pin">Punto del mapa</option></select>' +
      '<div class="atlasReading"><div id="atlasInfo" aria-live="polite"></div>' +
      '<button type="button" id="atlasProfile" data-action="mountainProfile" hidden>' +
      '<svg viewBox="0 0 20 18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
      '<path d="M1 3 6 6 9 6 13 12 19 14M1 16h18"/></svg>Perfil</button></div></div>' +
      '<div id="atlasHint"><span></span><button type="button" id="valleyToggle" data-action="mountainValley" aria-pressed="false" hidden></button>' +
      '<button type="button" id="slopeToggle" data-action="mountainSlope" aria-controls="atlas" hidden></button></div>' +
      '<div class="atlasPass"><div>Remontes usados <b>' +
      this.stamps.size +
      ' / ' +
      this.network.lifts.length +
      '</b></div><div class="atlasStamps" aria-hidden="true">' +
      badges +
      '</div></div>' +
      '<div class="atlasActions"><button class="primary" data-action="mountainGo" id="openGo"><span></span>' +
      a.data.icons.ArrowRight +
      '</button>' +
      (this.active ? '<button class="secondary" data-action="home">Salir al inicio</button>' : '') +
      '</div></section></div>'
    );
  }
  show(trail, query) {
    const a = this.app;
    if (a.day.ride || (!this.active && !a.modeBarAvailable && !['modes','season'].includes(a.dialog.opened))) return;
    if (!this.active) {
      // Si se omitió el vuelo, usar el mismo arranque que en Travesía
      // en escritorio. Respetar cualquier medida previa y el perfil móvil.
      const { budget, compact } = a.render;
      if (budget?.fresh && !compact && !budget.flightFrames && !a.flight?.air?.lite) {
        this.initialLevel = budget.entry;
        budget.direct(a.w * a.h * (devicePixelRatio || 1) ** 2);
      }
      a.flight?.stop();
      a.warming = null;
    }
    if (this.active) {
      this.selectCurrent();
      a.run.wasHeld = false;
      a.run.charge = 0;
      a.audio.update(null);
    }
    if (trail) this.point=this.fromTrail(trail);
    else if (query) this.point = this.fromProfile(query) ?? this.point;
    a.hidePop();
    a.dialog.showChild('mountain');
    if (!this.north) this.loadPanorama();
    const select = $('#openStop');
    select.onchange = () => this.select(select.value);
    if (!this.course) this.prepare();
    else this.refresh();
  }
  selectCurrent() {
    const s = this.app.run;
    this.overview = true;
    this.point = { current: true, x: s.x, z: s.z, valley: !!s.itinerary };
  }
  async prepare() {
    if (this.pending) return;
    const a = this.app;
    const token = (this.pending = {});
    const log = globalThis.cerlerObserva;
    const trace = log?.begin('montana');
    this.failed = false;
    this.refresh();
    try {
      const [grid] = await Promise.all([a.day.depot.open(), a.terrainFor('mountain')]);
      if (this.pending !== token) return;
      if (!a.data.mini && !a.dem.detailed) throw Error('Relieve incompleto');
      const snow = new MountainSnow(grid, a.dem);
      const course = new MountainCourse(a.data, snow);
      const traffic = await mountainTraffic(this.network, snow);
      if (this.pending !== token) return;
      this.traffic = traffic;
      this.course = course;
      a.walkways ??= new Walkways(a.resort);
      log?.end(trace);
    } catch (e) {
      if (this.pending !== token) return;
      log?.fail(trace, e);
      this.failed = true;
      console.warn('Montaña libre', e);
    } finally {
      log?.end(trace, { cancelled: true });
    }
    this.pending = null;
    this.refresh();
    a.preloadStart();
    if (a.dialog.opened === 'mountain' && document.hasFocus() && document.activeElement === document.body)
      $('#openGo').focus({ preventScroll: true });
  }
  // El informe comparte una distancia en planta, nunca coordenadas de
  // aparición ni cotas. La salida se confirma en el mapa igual que las demás.
  fromProfile(query) {
    const params = new URLSearchParams(query);
    const trail = this.byKey.get(params.get('pista'));
    const start = params.get('desde');
    const span = Number(params.get('tramo'));
    if (!trail || !/^\d{1,5}(\.\d{1,3})?$/.test(start) || ![10, 50].includes(span)) return;
    if (Number(start) + span > trail.length + 0.001) return;
    return this.fromTrail(trail, true, { where: Math.min(Number(start), trail.length - span), span });
  }
  fromTrail(trail, slope = false, segment) {
    this.overview=false;
    const from = slope ? Math.max(0, (segment ?? trail.profile).where - 25) : 0;
    return { ...salida(trail, from), trail, name: trail.name, from, segment };
  }
  select(id) {
    if (id === 'here' && this.active) this.selectCurrent();
    else if (id.startsWith('pista-') && this.byKey.has(id.slice(6))) this.point=this.fromTrail(this.byKey.get(id.slice(6)));
    else if (this.stops.has(id)) {
      this.point = this.stops.get(id);
      this.overview = true;
    }
    this.refresh();
    if (!this.active) this.app.preloadStart();
  }
  pick(x, z) {
    if (this.point.trail) this.overview = true;
    this.point = { x: clamp(x, -3985, 3985), z: clamp(z, -3235, 3235) };
    this.refresh();
    if (!this.active) this.app.preloadStart();
  }
  refresh() {
    if (this.app.dialog.opened !== 'mountain') return;
    const p = this.point;
    const button = $('#openGo');
    $('#atlasNorth').setAttribute('aria-pressed', String(this.north));
    $('#atlasPanorama').setAttribute('aria-pressed', String(!this.north));
    const orientation = this.north ? 'Plano de Cerler con el norte arriba' : 'Panorámica de Cerler desde el valle';
    $('#atlas').setAttribute('aria-label', orientation + '. Toca una línea para elegir pista o elige la salida con el selector. Los telesillas se dibujan a trazos.');
    const zoom = $('#atlasZoom');
    const zoomLabel = this.overview ? (p.trail ? 'Ver pista' : 'Ampliar zona') : 'Ver estación';
    zoom.classList.toggle('zoomIn', this.overview);
    zoom.classList.toggle('zoomArea', !p.trail);
    put(zoom.lastElementChild, zoomLabel);
    zoom.title = zoomLabel;
    zoom.setAttribute('aria-label', zoomLabel);
    $('#openStop').value = p.stop ?? (p.current ? 'here' : p.trail?'pista-'+p.trail.key:'pin');
    const status = $('#atlasInfo');
    const snow = this.course?.snow;
    const profile = $('#atlasProfile');
    profile.hidden = !p.trail || this.failed;
    profile.disabled = !snow;
    if (p.trail) profile.setAttribute('aria-label', 'Perfil de ' + p.trail.name);
    const y = snow?.height(p.x, p.z) ?? this.app.dem.base(p.x, p.z);
    const label = p.trail ? grados[p.trail.level]+' · '+p.trail.sector : p.base
      ? 'Embarque'
      : (p.name ?? (this.course ? place(this.course.locate(p.x, p.z)) : 'Salida'));
    put(
      status,
      this.failed
        ? 'No se pudo cargar el terreno. Comprueba la conexión o la carpeta «terreno».'
        : label + ' · ' + altitude(y)
    );
    const toggle = $('#valleyToggle');
    const progress = p.current && this.app.run.itinerary;
    const length = (this.route.meters / 1000).toFixed(1).replace('.', ',');
    toggle.hidden = !(p.stop === 'pico' || progress);
    toggle.setAttribute('aria-pressed', String(!!p.valley));
    put(
      toggle,
      p.valley ? 'Quitar ruta' : progress ? 'Mantener ruta' : 'Marcar ruta a El Molino · ' + length + ' km'
    );
    let hint = this.overview
      ? 'Toca una pista o un punto libre. La lupa amplía la zona de salida.'
      : 'Toca el nombre de una pista o un punto libre para salir desde allí.';
    if (p.base) {
      hint = this.overview
        ? 'Frena junto al telesilla para subir. Usa la lupa para ver las pistas cercanas.'
        : 'Frena junto al telesilla para subir o elige una pista por su nombre.';
    }
    const shortcut = $('#slopeToggle');
    shortcut.hidden = !p.segment && !(p.trail?.profile.where > 35);
    if(p.trail) {
      const {distancia,desnivel}=medidas(p.trail);
      const note=precision(p.trail);
      const { peak, where } = p.trail.profile;
      const angle = peak.toFixed(1).replace('.', ',') + '°';
      hint = (p.from ? 'Salida 25 m antes del tramo' : distance(distancia)+' · '+Math.round(desnivel)+' m de desnivel')+
        (note?' · '+note:'')+' · Máx. del terreno '+angle+' en 50 m';
      put(shortcut, p.from ? 'Volver al inicio de la pista' : 'Probar el tramo más inclinado');
      shortcut.title = 'El tramo de 50 m empieza a ' + Math.round(where) + ' m del inicio, medidos en planta.';
      if (p.segment) {
        const m = Math.round(p.segment.where);
        hint = 'Tramo ' + m + '–' + (m + p.segment.span) + ' m · ' +
          (p.from ? 'Salida 25 m antes' : 'Salida al inicio') + (note ? ' · ' + note : '');
        put(shortcut, p.from ? 'Volver al inicio de la pista' : 'Ver la pista completa');
        shortcut.removeAttribute('title');
      }
    }
    put(
      $('#atlasHint span'),
      p.valley
        ? progress
          ? progress.next
            ? 'Paso ' + (progress.count + 1) + ' de 5 · ' + progress.next.name
            : 'El Molino · 5 de 5 pasos completados'
          : 'Sigue los cinco puntos amarillos hasta el valle. Tú controlas los esquís.'
        : hint
    );
    button.disabled = !!this.pending;
    button.setAttribute('aria-busy', String(!!this.pending));
    put(
      button.querySelector('span'),
      this.pending
        ? 'Preparando nieve…'
        : this.failed
          ? 'Reintentar'
          : p.current
            ? 'Seguir esquiando'
            : p.valley
              ? 'Bajar al valle'
              : p.from || p.segment
                ? 'Esquiar el tramo'
              : this.active
                ? 'Salir desde aquí'
                : 'Esquiar aquí'
    );
    atlas($('#atlas'), this);
  }
  close(resume = false) {
    const a = this.app;
    const back = !resume && a.dialog.back();
    if (!back) a.dialog.hide(!this.active);
    if (!this.active) {
      this.leave();
      a.preloadStart();
    } else if (!back) {
      a.meter.reset();
      a.render.budget?.reset();
      if (a.audio.enabled) a.audio.init();
    }
    a.lastFrame = performance.now();
  }
  go() {
    const a = this.app;
    if (a.dialog.opened !== 'mountain' || this.pending) return;
    if (this.failed) return this.prepare();
    if (this.point.current) {
      if (!this.point.valley) {
        this.toValley = false;
        a.run.itinerary = null;
        this.nextHud = 0;
      }
      return this.close(true);
    }
    if (!this.start(this.point)) put($('#atlasInfo'), 'Salida bloqueada. Elige un claro cercano.');
  }
  spawn(p) {
    return this.course.start(p.x, p.z, this.app.walkways, p.yaw);
  }
  preview() {
    // Preparar el primer encuadre del punto del mapa sin instalarlo en la
    // partida ni desplazar el esquiador si se cancela la selección.
    const spawn = this.spawn(this.point);
    if (!spawn) return null;
    const draft = Object.create(this.course);
    draft.spawn = spawn;
    return new MountainRun(draft, undefined, this.app.surface);
  }
  start(p) {
    const a = this.app;
    const spawn = this.spawn(p);
    if (!spawn) return false;
    if (!this.active) {
      // Hasta confirmar una salida válida el mapa sólo es una vista previa.
      // Cancelarlo conserva tanto la parada como la bajada en pausa.
      a.day.leave();
      this.saved = { course: a.course, freeSki: a.freeSki };
      this.bestTurns = this.elapsed = this.total = 0;
      this.active = true;
      a.freeSki = true;
      a.course = a.rig.course = this.course;
      a.sports.changeCourse(this.course);
    } else this.account();
    this.course.spawn = spawn;
    this.toValley = !!p.valley;
    this.base = !!p.base;
    this.startName = p.name;
    this.startTrail = p.trail;
    a.play(false);
    return true;
  }
  account() {
    const s = this.app.run;
    this.elapsed += s.clock;
    this.total += s.meters;
    this.bestTurns = Math.max(this.bestTurns, s.turns.best);
  }
  begin() {
    this.hudBox.hidden = false;
    this.lifts.hidden = true;
    this.bearing.hidden = true;
    this.options = null;
    this.liftIds = [];
    this.nextHud = 0;
    this.trace = [];
    this.traceAt = 0;
    this.traceStep = 5;
    const s = this.app.run;
    if (this.toValley) {
      s.itinerary = new ValleyRun(this.route);
      this.passages = [{ name: 'Gallinero', x: s.x, z: s.z, y: s.y, clock: 0 }];
    }
    if (this.base) s.startPush = 0;
  }
  reached(name) {
    const a = this.app,
      s = a.run;
    const progress = s.itinerary;
    this.passages.push({ name, x: s.x, z: s.z, y: s.y, clock: s.clock });
    if (!progress.next) {
      // Congelar la llegada antes de frenar y subir al telesilla. Conservar
      // sólo la última ruta completa en memoria, también al cambiar de pista.
      this.card = {
        passages: this.passages,
        meters: s.meters,
        recovered: s.recovered,
        maxSpeed: s.maxSpeed,
        trace: [...this.trace, [s.x, s.z, s.y, s.recovered]],
      };
    }
    const label = progress.next
      ? name + ' · ' + progress.count + ' de ' + progress.route.stops.length
      : 'El Molino · ' + distance(s.meters) + (s.recovered ? ' esquiados' : ' sin rescates');
    a.feedback(label, 'good', progress.next ? 1.65 : 4);
    this.nextHud = 0;
  }
  hud() {
    const a = this.app,
      s = a.run;
    if (s.meters >= this.traceAt) {
      if (this.trace.length >= 1800) {
        if (s.itinerary?.next) {
          this.trace = this.trace.filter((_, i) => !(i % 2));
          this.traceStep *= 2;
        } else this.trace.splice(0, 200);
      }
      this.trace.push(s.itinerary ? [s.x, s.z, s.y, s.recovered] : [s.x, s.z]);
      this.traceAt = s.meters + this.traceStep;
    }
    if (s.clock < this.nextHud) return;
    this.nextHud = s.clock + 0.12;
    const all = boardingOptions(this.network, s);
    const { lift, distance: d } = all[0];
    const atBase = d <= BOARD_RADIUS;
    const ready = canBoard(s, d);
    put(
      this.name,
      atBase ? this.network.stops[lift.from] : s.meters < 12 && this.startName ? this.startName : place(s.p)
    );
    put(this.detail, altitude(s.y) + ' · ' + distance(this.total + s.meters));
    const visible = ready ? all.filter((p) => canBoard(s, p.distance)) : [];
    const pad = a.input.active;
    const options = visible.map((o) => o.lift.id).join() + (pad ? 'p' : '');
    if (this.options !== options) {
      this.options = options;
      this.liftIds = visible.map(({ lift }) => lift.id);
      this.lifts.hidden = !ready;
      this.lifts.innerHTML = visible
        .map(
          ({ lift }, i) =>
            '<button data-action="mountainLift-' +
            lift.id +
            '">' +
            a.data.icons.CableCar +
            'Subir en ' +
            lift.name +
            (pad
              ? '<kbd aria-hidden="true">' + (i ? 'RB' : 'LB') + '</kbd>'
              : !i
                ? '<kbd aria-hidden="true">E</kbd>'
                : '') +
            '</button>'
        )
        .join('');
    }
    this.bearing.hidden = ready;
    const next = s.itinerary?.next;
    // Cota 2000 también es una base. Al cruzarla de camino al valle,
    // conservar el rumbo hasta que se pueda embarcar de verdad.
    this.bearing.classList.toggle('valleyCue', !!next && !ready);
    if (next && !ready) {
      const { x, z, far } = s.itinerary.cue(s);
      this.liftIcon.style.transform = 'rotate(' + (Math.atan2(x - s.x, s.z - z) - s.yaw) + 'rad)';
      put(this.liftText, far ? 'Volver a la ruta' : s.itinerary.count + 1 + '/5 · ' + next.name);
      return;
    }
    if (!ready) {
      const [x, z] = lift.line[0];
      this.liftIcon.style.transform = 'rotate(' + (Math.atan2(x - s.x, s.z - z) - s.yaw) + 'rad)';
      put(this.liftText, atBase ? 'Frena para subir' : lift.name + ' · ' + distance(d));
    }
  }
  boardOption(index) {
    if (this.liftIds.length) this.board(this.liftIds[index] ?? this.liftIds[0]);
  }
  board(id) {
    const a = this.app,
      s = a.run;
    if (!this.active || a.dialog.opened || a.view !== 'race') return;
    const target = boardingOptions(this.network, s).find((p) => id == null || p.lift.id === id);
    if (!target || !canBoard(s, target.distance)) {
      if (target)
        a.message(
          target.distance <= BOARD_RADIUS
            ? 'Frena para subir'
            : target.lift.name + ' a ' + distance(target.distance)
        );
      return;
    }
    s.wasHeld = false;
    s.charge = 0;
    this.hudBox.hidden = true;
    a.sports.clear();
    a.day.selected = target.lift;
    a.setView('day');
    $('#day').hidden = false;
    $('#dayHUD').hidden = true;
    a.syncLayer();
    a.day.up();
    a.stage.focus({ preventScroll: true });
  }
  arrive(reached) {
    const a = this.app,
      day = a.day;
    const lift = day.selected;
    day.ride = null;
    delete a.stage.dataset.day;
    $('#day').hidden = true;
    if (reached) {
      this.elapsed += day.tour.duration;
      const fresh = !this.stamps.has(lift.id);
      this.stamps.add(lift.id);
      a.season.lift(lift.key);
      const persisted = this.save([...this.stamps]);
      if (this.start(this.stops.get(lift.to))) {
        if (fresh)
          a.message(
            lift.name +
              ' · ' +
              this.stamps.size +
              ' de ' +
              this.network.lifts.length +
              ' remontes' +
              (persisted ? '' : ' · Solo esta sesión'),
            2700
          );
        return;
      }
    }
    a.setView('race');
    this.hudBox.hidden = false;
    this.nextHud = 0;
    a.resetCamera = true;
    a.syncLayer();
    a.lastFrame = performance.now();
    if (reached) this.show();
  }
  leave() {
    this.pending = this.course = this.traffic = null;
    this.failed = false;
    const { budget } = this.app.render;
    if (budget?.fresh && this.initialLevel != null) budget.entry = this.initialLevel;
    this.initialLevel = null;
    if (!this.active) return;
    const a = this.app;
    this.active = false;
    this.hudBox.hidden = true;
    this.trace = null;
    a.day.ride = null;
    delete a.stage.dataset.day;
    $('#day').hidden = true;
    a.freeSki = this.saved.freeSki;
    a.course = a.rig.course = this.saved.course;
    this.saved = null;
    a.run = a.party = a.sports.run = null;
    a.sports.changeCourse(a.course);
    this.point = this.stops.get('pico');
    this.overview = true;
  }
  key(e) {
    const a = this.app;
    if (
      e.code === 'Enter' &&
      a.dialog.opened === 'mountain' &&
      (e.target === document.body || e.target === a.stage)
    ) {
      e.preventDefault();
      if (!e.repeat) this.go();
      return true;
    }
    if (
      e.code === 'KeyB' &&
      (a.modeBarAvailable ||
        a.dialog.opened === 'mountain' ||
        (this.active && a.view === 'race' && (!a.dialog.opened || a.dialog.opened === 'pause')))
    ) {
      e.preventDefault();
      if (!e.repeat) a.dialog.opened === 'mountain' ? this.close() : this.show();
      return true;
    }
    if (e.code === 'KeyE' && this.active && a.view === 'race' && !a.dialog.opened) {
      e.preventDefault();
      if (!e.repeat) this.board();
      return true;
    }
    return false;
  }
  action(name) {
    if (name === 'mountain') return this.show();
    if (name === 'mountainGo') return this.go();
    if (name === 'mountainNorth' || name === 'mountainPanorama') {
      this.north = name === 'mountainNorth';
      if (!this.north) this.loadPanorama();
      return this.refresh();
    }
    if (name==='mountainZoom') {
      this.overview=!this.overview;
      return this.refresh();
    }
    const a = this.app;
    if (name === 'mountainProfile' && a.dialog.opened === 'mountain' && this.point.trail && this.course) {
      const { trail } = this.point;
      a.dialog.showChild('trailProfile');
      mountSection($('#sectionProfile'), this.point, this.course.snow, (segment) => {
        this.point = this.fromTrail(trail, true, segment);
        a.dialog.back();
        $('#openGo').focus({ preventScroll: true });
        if (!this.active) a.preloadStart();
      });
      return;
    }
    if (name === 'mountainCard' && a.dialog.opened === 'mountain' && this.card) {
      a.dialog.showChild('valleyCard');
      drawValleyCard($('#valleyCard'), a.dem.grids[0], this.card);
      return;
    }
    if (name === 'mountainSave' && a.dialog.opened === 'valleyCard' && !a.data.frame)
      return savePostcard($('#valleyCard'), (text) => a.message(text), 'Cerler-Gallinero-El-Molino.png');

    if (name === 'mountainSlope' && (this.point.segment || this.point.trail?.profile.where > 35)) {
      this.point = this.fromTrail(this.point.trail, !this.point.from && !this.point.segment);
      this.refresh();
      if ($('#slopeToggle').hidden) $('#openStop').focus({ preventScroll: true });
      if (!this.active) this.app.preloadStart();
      return;
    }
    if (name === 'mountainValley') {
      this.point = { ...this.point, valley: !this.point.valley };
      if (this.point.valley) this.overview = true;
      return this.refresh();
    }
    if (name.startsWith('mountainLift-')) return this.board(Number(name.split('-')[1]));
  }
}
