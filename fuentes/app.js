import { CIRCUITS, DEFAULT, challengeFrom, circuitById, circuitCount } from './circuitos.js';
import { Survey, clamp, DEG } from './dem.js';
import { nombre } from './catalogo.js';
import { Rig, SPOTS } from './camara.js';
import { Flight } from './vuelo.js';
import { Walkways } from './paseo.js';
import { SkiParty } from './bajadas.js';
import { DayMode } from './jornada.js';
import { Journey } from './travesia.js';
import { TurnChallenge, supportLabel } from './reto.js';
import { DayRun } from './forfait.js';
import { DayParty } from './grupo.js';
import { Arrivals } from './llegadas.js';
import { Mountain } from './montana.js';
import { Temporada } from './temporada.js';
import { MountainRun } from './libre.js';
import { SplitBests, referenciaTramo } from './parciales.js';
import { Photo } from './foto.js';
import { Replay } from './repeticion.js';
import { Spectator } from './espectador.js';
import { WebScene } from './webgl.js';
import { touchControls } from './tactil.js';
import { homeEyebrow, homeIcon, homeSteps, homeTitle, needsHomeScreen } from './pantalla_inicio.js';
import { t, translate } from './idioma.js';
import { area, distance, distanceParts, height, heightParts, length, number, span, speedParts, unitLabels } from './unidades.js';
import { Software } from './software.js';
import { PreparedSnow, Course } from './pista.js';
import { SkiRun, raceTime, deltaTime, ghostAt, referenceTimes, kmh, hundredths, timeGap } from './esqui.js';
import { Sports } from './deporte.js';
import { Resort } from './estacion.js';
import { preparePassengers } from './visitantes.js';
import { MountainAudio } from './sonido.js';
import { controls } from './control.js';
import { RideInput } from './mando.js';
import { SNOWS } from './dinamica.js';
import { conjunto, seleccion } from './coleccion.js';
import { tailorCrowd } from './equipo.js';
import { Dialogs } from './dialogos.js';
import { HomeProfile } from './perfil_pista.js';
import { readPack, localTerrain } from './descarga.js';
import { Profiles } from './perfiles.js';
import { DEFAULT_LIGHT, LIGHTS, syncLighting } from './luz.js';
import { RideMeter } from './rendimiento.js';
import { FramePacer } from './cadencia.js';
import { textures, painting, playable, failed } from './carga.js';
import { Arrival } from './frenada.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const log = globalThis.cerlerObserva;
const sharing = globalThis.cerlerDifusion;
// Los marcadores de carrera no deben volver a componer textos idénticos
// en cada fotograma. Sólo el cronómetro cambia a la frecuencia del dibujo.
function showText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}
const high = (preset) => preset === 'alta' || preset === 'ultra';
const fmt = (n) => number(n, 1);
const readData = (k, fb) => {
  if (window.cerlerProbe?.preset) return k === 'options' ? window.cerlerProbe.preset : fb;
  try {
    const value = JSON.parse(localStorage.getItem('cerler.v1.' + k)) ?? fb;
    log?.storage('lectura', k);
    return value;
  } catch (error) {
    log?.storage('lectura', k, error);
    return fb;
  }
};
// El navegador puede negarse a guardar: datos de los sitios bloqueados, la
// navegación privada de algún Safari antiguo o el espacio lleno. Se avisa una
// vez por visita, con el motivo y lo que se pierde. Recordar que ya se avisó
// tampoco se podría guardar.
let unsaved = null;
function storeData(k, v) {
  if (window.cerlerProbe?.preset) return true;
  try {
    localStorage.setItem('cerler.v1.' + k, JSON.stringify(v));
    log?.storage('escritura', k);
    return true;
  } catch (error) {
    log?.storage('escritura', k, error);
    unsaved?.();
    return false;
  }
}
function storable() {
  if (window.cerlerProbe?.preset) return true;
  try {
    localStorage.setItem('cerler.v1.prueba', '1');
    localStorage.removeItem('cerler.v1.prueba');
    return true;
  } catch {
    return false;
  }
}
async function image(uri, layer) {
  const id = log?.begin('imagen', { resource: log.asset(uri, layer) });
  try {
    const img = await decodeImage(uri);
    log?.end(id, { width: img.naturalWidth, height: img.naturalHeight });
    return img;
  } catch (error) {
    log?.fail(id, error);
    throw error;
  }
}
async function decodeImage(uri) {
  const p = new Image();
  p.src = uri;
  if (p.decode) await p.decode();
  else if (!p.complete)
    await new Promise((ok, no) => {
      p.onload = ok;
      p.onerror = no;
    });
  if (!p.naturalWidth) throw new Error('Imagen no disponible.');
  return p;
}
class App {
  constructor(data, options, boot = {}) {
    this.stage = $('#stage');
    this.boot = boot;
    this.data = data;
    for (const path of data.paths) path.name = nombre(path.name);
    this.touch = boot.apple || touchControls();
    const params = new URLSearchParams(location.search);
    const detail = params.get('detalle');
    this.fullDetail = !boot.safe && detail === 'total';
    this.continuousDetail = !boot.safe && detail === 'continuo';
    this.stage.classList.toggle('touch', this.touch);
    this.audio = new MountainAudio();
    this.kit = seleccion(readData('equipo', conjunto('arista')));
    this.options = options;
    this.pacer = new FramePacer(this.options.fps);
    // Los parámetros de comparación duran lo que dure la página. Sólo
    // cambiar el selector guarda la preferencia del usuario.
    this.options.fps = this.pacer.mode;
    this.options.wind = this.options.wind !== false;
    if (params.get('fps')) this.pacer.set(params.get('fps'));
    this.showMeter = this.options.showMeter === true;
    this.lighting = LIGHTS.find((light) => light.id === this.options.light) || DEFAULT_LIGHT;
    // Sin preferencias guardadas se empieza en Seguimiento: las puertas se leen
    // desde atrás. Cada visita guarda la cámara al cargar, así que quien ya
    // tenía la primera persona la conserva.
    this.chase = !!(this.options.chase ?? true);
    this.stable = this.options.stable ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    // La etiqueta de apoyo cambia cada segundo y habla en jerga: es una
    // opción para quien la busca. Quien ya la tenía guardada la conserva.
    this.technique = this.options.technique === true;
    this.showTurns = this.options.showTurns !== false;
    this.vibration = this.options.vibration === true;
    this.haptic = this.options.haptic === true;
    this.steerRight = this.options.steerRight === true;
    this.stage.classList.toggle('steer-right', this.steerRight);
    this.response = ['suave', 'rapida'].includes(this.options.response) ? this.options.response : 'normal';
    this.surface = Object.keys(SNOWS).includes(this.options.surface) ? this.options.surface : 'pista';
    this.guide = this.options.guide !== false;
    this.ghostEnabled = this.options.ghost !== false;
    this.freeSki = this.options.freeSki === true;
    this.company = this.options.company !== false;
    this.mode = this.options.mode === 'libre' ? 'libre' : 'guia';
    this.records = {};
    this.turnBests = new Map();
    this.splitBests = new SplitBests(readData, storeData);
    for (const circuit of CIRCUITS)
      for (const mode of ['guia', 'libre'])
        for (const snow of Object.keys(SNOWS)) {
          const key = this.recordName(circuit, mode, snow);
          const r = readData(key, null);
          if (
            r &&
            r.surface === snow &&
            r.mode === mode &&
            Number.isFinite(r.time) &&
            r.gates?.length === circuit.gates.length &&
            r.frames?.length &&
            r.splits?.length === 3 &&
            r.speeds?.length === 3
          )
            this.records[key] = r;
        }
    this.dirty = true;
    this.keys = new Set();
    this.pressed = new Map();
    this.input = new RideInput(this);
    this.joy = { x: 0, z: 0 };
    this.view = 'home';
    this.style = 1;
    this.pop = null;
    this.lastFrame = 0;
    this.nextFrame = (t) => this.tick(t);
    this.courses = new Map();
    this.course = this.getCourse(circuitById(this.options.track) || DEFAULT);
    this.dem = new Survey(data.layers, (...args) => this.change(...args));
    this.rig = new Rig(this.dem);
    this.rig.course = this.course;
    this.dialog = new Dialogs(this);
    this.photo = new Photo(this);
    this.replay = new Replay(this);
    this.arrival = new Arrival();
    this.watch = new Spectator(this);
    this.profiles = new Profiles(this);
    this.homeProfile = new HomeProfile(this);
    this.mapSmall = this.stage.clientWidth < 850;
    this.stage.classList.toggle('map-small', this.mapSmall);
    this.state = { style: 1, paths: false, guide: 1, contours: false, skiing: false };
  }
  get recordKey() {
    return this.recordName(this.course.def);
  }
  recordName(circuit, mode = this.mode, snow = this.surface) {
    return ['ski6', circuit.slug, mode, snow].join('.');
  }
  get seriesKey() {
    return ['virajes', this.course.def.slug, this.mode, this.surface].join('.');
  }
  get priorPhysics() {
    return this.category(this.mode, this.surface).prior;
  }
  get bestSeries() {
    return this.seriesFor(this.seriesKey);
  }
  seriesFor(key) {
    if (!this.turnBests.has(key)) {
      const saved = readData(key, 0);
      this.turnBests.set(key, Number.isSafeInteger(saved) && saved > 0 ? saved : 0);
    }
    return this.turnBests.get(key);
  }
  keepSeries(best) {
    if (best <= this.bestSeries) return;
    this.turnBests.set(this.seriesKey, best);
    storeData(this.seriesKey, best);
  }
  // Sin reloj no hay marca que proteger: la ayuda cambia y se sigue bajando. La
  // serie de virajes se guarda con su ayuda, así que empieza otra. Jornada lleva
  // una sola para todo el día.
  switchAssist(mode) {
    const { run } = this;
    if (run.mode === mode) return;
    const own = !this.day.active;
    if (own) this.keepSeries(run.turns.best);
    this.mode = run.mode = mode;
    if (!own) return;
    run.turns.restart();
    this.challenge.begin(this.bestSeries);
  }
  // En una contrarreloj el cambio vale para la siguiente salida. Si se eligió
  // expresamente, conservarlo al restaurar la nieve y la modalidad personales.
  nextAssist(mode) {
    if (mode === this.mode) return;
    if (this.ranking?.defaults) this.ranking.defaults.mode = mode;
    this.mode = mode;
    this.saveOptions();
  }
  // Consultar una categoría no debe cambiar la asistencia de la siguiente
  // bajada. Solo Competir y Superar mi serie aplican esa selección.
  category(mode, surface) {
    const { slug } = this.course.def;
    const key = [slug, mode, surface].join('.');
    // Los tiempos con otra física se conservan y se enseñan, sin competir.
    const priors = ['ski5.', 'ski4.']
      .map((table) => readData(table + key, null)?.time)
      .filter(Number.isFinite);
    return {
      mode,
      surface,
      record: this.records[this.recordName(this.course.def, mode, surface)],
      turns: this.seriesFor('virajes.' + key),
      prior: priors[0],
      priors,
      earlier: readData('ski3.' + key, null)?.time,
      rolling: readData('ski2.' + key, null)?.time,
      legacy: readData(slug + '.' + mode, null)?.time,
    };
  }
  get rollingStart() {
    return this.category(this.mode, this.surface).rolling;
  }
  get legacy() {
    return this.category(this.mode, this.surface).legacy;
  }
  get best() {
    return this.records[this.recordKey];
  }
  getCourse(def) {
    if (!this.courses.has(def.id)) {
      const snow = new PreparedSnow(this.data.ski[def.id]);
      this.courses.set(def.id, new Course(this.data.paths, snow, def));
    }
    return this.courses.get(def.id);
  }
  async selectCourse(id, play = false, competition = null) {
    const def = circuitById(id);
    if (!def) return;
    log?.event('pista.solicitud', { course: def.slug, play, cached: !!this.data.ski[id] });
    this.selection = null;
    if (!this.data.ski[id]) {
      // Si se pulsan dos flechas muy deprisa sólo se aplica la última
      // elección. Mantener el menú y la pista actual utilizables en 3G.
      const request = (this.selection = { def, play });
      this.message(t('portada.cargandoNieve', { pista: def.title }), 30000);
      try {
        this.snowLoads ??= {};
        await (this.snowLoads[id] ??= readPack(this.data.pistes[id])
          .then((snow) => {
            this.data.ski[id] = snow;
          })
          .finally(() => {
            delete this.snowLoads[id];
          }));
      } catch {
        log?.event('pista.cancelada', { course: def.slug, reason: 'descarga' });
        if (this.selection === request) {
          this.selection = null;
          this.message(t('portada.sinNieve', { pista: def.title }), 4800);
        }
        return;
      }
      if (this.selection !== request) {
        log?.event('pista.cancelada', { course: def.slug, reason: 'sustituida' });
        return;
      }
      this.selection = null;
      play = request.play;
    }
    if (competition) {
      if (!play || document.hidden) return;
      // Al salir de Jornada se recupera su pista de origen. Hacerlo antes
      // de fijar la elegida en la clasificación y sólo si llegó la nieve.
      this.mountain.leave();
      this.day.leave();
    }
    this.requestTerrain(false);
    if (this.course.def !== def) {
      this.course = this.getCourse(def);
      this.rig.course = this.course;
      this.sports.changeCourse(this.course);
      this.setupCourse();
    }
    log?.event('pista.elegida', { course: def.slug, play });
    this.home();
    if (play && !document.hidden) this.play(false, null, undefined, competition);
  }
  // Con la pestaña oculta, la salida espera a que se vuelva a ella.
  startChallenge(competition) {
    const start = () => this.play(false, null, undefined, competition);
    if (!document.hidden) return start();
    const back = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', back);
      if (this.view === 'home' && !this.dialog.opened) start();
    };
    document.addEventListener('visibilitychange', back);
  }
  setupCourse() {
    const { def, gates, length } = this.course;
    const prof = this.data.profiles[def.id];
    const start = prof.points[0] / 10,
      end = prof.points.at(-1) / 10;
    $('#courseTitle').textContent = def.title;
    const meaning = $('#courseMeaning');
    meaning.textContent = def.meaning ?? '';
    meaning.hidden = !def.meaning;
    $('#courseSkill').textContent = def.skill;
    $('#landing').dataset.course = def.slug;
    // El tamaño del título se ajusta a su longitud en portada.css.
    $('#landing').style.setProperty('--letras', def.title.length);
    this.homeProfile.select(this.course, prof);
    $('#levelLabel').textContent = def.level;
    $('#coursesBtn .red').style.background = def.color;
    const [far, farUnit] = distanceParts(prof.distance),
      [drop, dropUnit] = heightParts(start - end);
    $('#courseDistance').innerHTML = far + ' <small>' + farUnit + '</small>';
    $('#courseDrop').innerHTML = '<small aria-hidden="true">↓ </small>' + drop + ' <small>' + dropUnit + '</small>';
    $('#gateCount').innerHTML = t('portada.puertas', { n: gates.length });
    $('#gateScore small').textContent = '/ ' + gates.length;
    $('#highlightTrack').textContent = t('explorar.destacar', { pista: def.title });
    $('#trackSelect').value = def.id;
    $$('#progressBar i').forEach((el, k) => (el.style.left = (100 * def.splits[k]) / length + '%'));
  }
  setKit(choice) {
    this.kit = seleccion(choice);
    this.resort.kit = this.kit;
    // En crono el corredor mantiene las tablas de salida hasta cruzar
    // la meta. La selección se aplica en la siguiente salida personal.
    const paused=this.view==='race' && !this.run?.completed && this.run;
    if(paused?.drill?.sector!=null)this.trialQueued=paused.ski.id!==this.kit.skis;
    if(paused && paused.freeSki)paused.setSkis(this.kit.skis);
    this.sports.player.equip(paused && !paused.freeSki?{...this.kit,skis:paused.ski.id}:this.kit);
    this.sports.captured = false;
    this.dirty = true;
    return storeData('equipo', this.kit);
  }
  saveOptions() {
    const saved = this.day?.saved ?? this.mountain?.saved;
    const personal = this.ranking?.defaults ?? this;
    const device = {
      fps: this.options.fps,
      wind: this.options.wind,
      haptic: this.haptic,
      steerRight: this.steerRight,
      response: this.response,
    };
    storeData('options', {
      track: saved?.course.def.id ?? this.course.def.id,
      quality: this.preferredQuality ?? this.quality ?? this.options.quality,
      ...device,
      showMeter: this.showMeter,
      mode: personal.mode,
      freeSki: saved?.freeSki ?? personal.freeSki,
      company: this.company,
      surface: personal.surface,
      light: this.lighting.id,
      stable: this.stable,
      technique: this.technique,
      showTurns: this.showTurns,
      vibration: this.vibration,
      chase: this.chase,
      guide: this.guide,
      ghost: this.ghostEnabled,
    });
    // Las versiones anteriores reemplazan «options» al abrir la portada.
    // Conservar aparte sólo las cinco preferencias que no conocen.
    const stamp = JSON.stringify(device);
    if (this.deviceStamp !== stamp && storeData('device', device)) this.deviceStamp = stamp;
    this.refreshHome();
  }
  refreshHome() {
    if (this.mountain?.active) return;
    if (this.day?.active) {
      this.day.settings();
      return;
    }
    // Sin reloj no hay puertas. Las cotas de salida y meta están en el perfil.
    $('#gateFact').hidden = this.freeSki;
    const assist = t(this.mode === 'guia' ? 'ayuda.guia' : 'ayuda.libre');
    $('#modeName').textContent = this.freeSki ? t('bajada.libre') : assist;
    // La nieve solo se nombra si no es la de siempre, como en la meta.
    const snow = this.surface === 'pista' ? '' : SNOWS[this.surface].name;
    const snowName = $('#snowName');
    snowName.textContent = this.freeSki
      ? [assist, snow].filter(Boolean).join(' · ')
      : snow && t('nieve.' + this.surface + 'Portada');
    snowName.hidden = !snowName.textContent;
    // Quien aún no ha bajado ninguna pista tiene la verde a un clic. Mi
    // temporada espera a la primera llegada: antes estaría a cero.
    const arrived = Object.keys(this.records).length > 0 || this.season?.done.size > 0;
    $('#firstRun').hidden = arrived;
    const b = $('#homeBest');
    const showRecord=this.freeSki?this.showTurns && this.bestSeries>=2:!!this.best;
    b.hidden = !arrived && !showRecord;
    b.dataset.action=showRecord?'records':'season';
    b.querySelector('span').textContent = !showRecord?t('portada.temporada'):this.freeSki
        ? t('portada.mejorSerie', { n: this.bestSeries })
        : t('portada.mejorMarca', { tiempo: raceTime(this.best.time) });
  }
  setLight(id) {
    const light = LIGHTS[id];
    if (!light || light === this.lighting) return;
    this.lighting = light;
    this.render.setLighting(light);
    this.sports.setLighting(light);
    syncLighting(light, this.data.icons);
    this.saveOptions();
    this.dirty = true;
    if (this.view === 'race' && !this.dialog.opened && !this.photo.active) this.message(light.title, 1100);
  }
  async start(gl) {
    let canvas = $('#vista');
    const identify = () => {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
      this.softGL = /swiftshader|llvmpipe/i.test(name);
      this.gpuName = name;
    };
    if (gl) identify();
    let hardware = gl && !(this.softGL && this.data.raster && location.hash !== '#webgl');
    const data = this.data;
    // La cabecera aún no sabe si habrá WebGL. Consumir los mismos mapas
    // al arrancar también si hay que dibujar con el rasterizador local.
    const mobile = this.boot.limit || (this.touch && !this.fullDetail && !high(this.options.quality));
    const preview = mobile && data.preview;
    log?.graphics(hardware, gl, this.softGL, this.boot, !!preview);
    let sources = data;
    if (preview) {
      // La superficie de la pista elegida y la textura de nieve son las
      // definitivas desde el inicio. Sólo se sustituyen detalles visuales.
      this.details = {};
      sources = { ...data, materials: { ...data.materials } };
      for (const [name, url] of Object.entries(preview)) {
        const group = name in data.materials ? sources.materials : sources;
        this.details[name] = group[name];
        group[name] = url;
      }
    }
    let [[light, map, cover, pines, horizon, materials], catalogue, raster] = await Promise.all([
      textures(sources, image, !!preview),
      data.modelUrl && !preview ? readPack(data.modelUrl) : null,
      hardware ? null : Software.compile(data),
    ]);
    // El teléfono puede retirar la tarjeta gráfica mientras llegan las
    // texturas, por ejemplo al volver de otra aplicación. Three no sabe
    // arrancar sobre un contexto perdido: se espera a que vuelva y, si no
    // vuelve, la estación se abre en el modo compatible.
    if (hardware && gl.isContextLost() && !(await restoredContext(gl)) && data.raster) {
      hardware = false;
      this.boot.safe = true;
      raster = await Software.compile(data);
    } else if (hardware && !this.gpuName) identify();
    if (catalogue) Object.assign(data, catalogue);
    this.map = map;
    data.light = data.map = data.cover = data.pines = data.horizon = null;
    if (hardware) {
      this.render = new WebScene(
        canvas,
        gl,
        this.dem,
        light,
        this.data.paths,
        'media',
        cover,
        horizon,
        this.touch
      );
      this.render.windEnabled =
        this.options.wind !== false && new URLSearchParams(location.search).get('viento') !== '0';
    } else {
      if (gl) {
        const newCanvas = canvas.cloneNode(true);
        canvas.replaceWith(newCanvas);
        canvas = newCanvas;
      }
      this.render = new Software(canvas, this.dem, light, this.data, raster, !!preview);
      this.render.coverMap(cover);
      this.render.contextMap(horizon);
      this.stage.classList.add('cpu');
    }
    tailorCrowd(hardware && !this.render.compact);
    this.data.materials = null;
    this.render.materialMaps(Object.fromEntries(materials));
    if (this.data.cinema && this.render.compact) {
      const preview = await this.render.compactLight?.(light);
      if (preview) this.render.lightMap(light, preview);
    }
    this.render.setLighting(this.lighting);
    syncLighting(this.lighting, this.data.icons);
    this.resort = this.render.resort = new Resort(this.render, this.dem, this.data, pines);
    this.resort.kit = this.kit;
    this.sports = new Sports(this.render, $('#efectos'), this.course, this.rig);
    this.sports.audio = this.audio;
    this.sports.player.equip(this.kit);
    this.ranking = globalThis.cerlerRanking?.(this, { circuits: CIRCUITS, raceTime, hundredths, distance, height, number });
    this.challenge = new TurnChallenge(this, $('#turnSeries'));
    this.day = new DayMode(this, readData('jornada'), (data) => storeData('jornada', data));
    this.resort.skiers.arrivals = new Arrivals(
      this.resort,
      this.day.network,
      CIRCUITS.map(({ id }) => this.data.paths.find((p) => p.id === id).line),
      () => (this.walkways ??= new Walkways(this.resort))
    );
    this.mountain = new Mountain(this, readData('remontes', []), (data) => storeData('remontes', data));
    this.season=new Temporada(this.mountain.trails,this.day.network,readData('temporada',null),data=>storeData('temporada',data));
    this.season.restoreLifts(this.mountain,this.day.log);
    window.addEventListener('pagehide',()=>this.season.flush());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.season.flush()});
    this.journey = new Journey(this);
    this.pressure = $$('.pressure i');
    this.progress = $('#progressBar b');
    this.runner = $('#progressBar em');
    this.speedBar = $('#velocityBar');
    this.speedValue = $('#velocity strong');
    // Las unidades se cambian sin recargar: lo que se escribe una sola vez
    // vuelve a escribirse.
    unitLabels();
    addEventListener('cerler:unidades', () => {
      unitLabels();
      this.initPlaces();
      this.setupCourse();
      this.dirty = true;
    });
    this.meter = new RideMeter($('#telemetry'), this.render, this.showMeter, this.gpuName);
    if (!this.render.gpu) {
      $('#quality option[value=auto]').remove();
      $('#quality option[value=ultra]').remove();
    }
    this.initPlaces();
    await painting(this.data);
    this.setupCourse();
    controls(this);
    // Una pérdida durante la preparación ya la ha atendido Three, pero no
    // la partida: repetir el aviso para que se detenga hasta recuperarla.
    if (this.render.gpu?.getContext().isContextLost())
      canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    // En el iPhone no hay pantalla completa: el botón de la portada enseña
    // cómo instalar la web, que así se abre sin barras. El de la travesía
    // se oculta, como en cualquier navegador sin pantalla completa.
    const full = !!(this.stage.requestFullscreen || this.stage.webkitRequestFullscreen);
    if (!full && needsHomeScreen()) this.homePop = this.initHomePop();
    for (const b of $$('.fs')) b.hidden = !full && !(this.homePop && b.closest('#bar'));
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.resize();
    let preferred = this.options.quality;
    if (this.boot.safe || (this.boot.limit && high(preferred))) {
      // Mantener la preferencia del usuario para otros inicios. El selector
      // de calidad permite cambiarla explícitamente después de arrancar.
      this.preferredQuality = preferred ?? 'auto';
      preferred = this.boot.safe ? 'baja' : 'auto';
    }
    if (!this.render.gpu && (preferred === 'auto' || preferred === 'ultra'))
      this.preferredQuality ??= preferred;
    this.setQuality(
      ['alta', 'media', 'baja'].includes(preferred) || (preferred === 'ultra' && this.render.gpu)
        ? preferred
        : this.render.gpu
          ? 'auto'
          : 'media'
    );
    this.home();
    const direct = !this.data.frame && (location.hash === '#libre' || !!$('#splash').dataset.play);
    const mapEntry = !this.data.frame && ['#montana', '#sandbox'].includes(location.hash);
    // Quien llega con un reto va a la salida sin portada ni vuelo, como
    // en la Travesía: la calidad se mide en la propia bajada.
    const challenge = !this.data.frame && !!challengeFrom(location);
    const invitation = challenge && this.ranking?.invitation(this.course.def.slug);
    if (challenge) this.render.budget?.direct(canvas.width * canvas.height);
    if (direct) {
      this.freeSki = true;
      this.refreshHome();
      this.syncLayer();
      if ($('#splash').dataset.play && !document.hidden) this.play(false);
    }
    if (location.hash === '#jornada' && !this.data.frame) this.day.enter();
    if (location.hash === '#travesia' || (this.data.cinema && !location.hash)) {
      this.render.budget?.direct(canvas.width * canvas.height);
      this.journey.enter();
    }
    const liftTour = location.hash === '#telesilla';
    if (this.data.frame || location.hash === '#espectador' || liftTour) {
      this.explore(false);
      const spot = liftTour ? 11 : 9;
      this.rig.bookmark(spot, false);
      this.placeName(SPOTS[spot].name);
      this.watch.enter(true, liftTour);
    }
    sharing?.attach(this);
    this.flight = new Flight(this);
    // Un enlace al plano necesita la portada encuadrada por si se vuelve
    // a ella, pero no su vuelo. La pista se confirma una vez en el mapa.
    if (mapEntry || (this.boot.safe && this.view === 'home')) this.flight.frame();
    else if (!direct && !challenge) this.flight.start();
    this.lastFrame = performance.now();
    // La primera escena está lista bajo la maqueta, que vuela hasta esta misma
    // cámara. El vuelo del juego empieza al fundirse, para que se vea entero.
    this.tick(this.lastFrame, false);
    // Sin portada, el reto prepara la salida bajo la maqueta, como haría
    // ella. Así los programas y el suelo no caen en la cuenta atrás.
    if (challenge) await Promise.race([this.warming?.done, new Promise((go) => setTimeout(go, 6000))]);
    const competition = await invitation;
    log?.mark('primerDibujo');
    const { action, gone } = await playable(
      this.stage,
      direct || mapEntry || challenge || this.data.frame || this.view !== 'home',
      this.rig
    );
    this.lastFrame = performance.now();
    if (action === 'quickSki') {
      this.flight?.clear();
      this.freeSki = true;
      this.refreshHome();
      this.syncLayer();
      if (!document.hidden) this.play(false);
    } else if (action) this.action(action);
    else if (mapEntry) {
      this.mountain.show(undefined, location.search);
    } else if (challenge) this.startChallenge(competition);
    requestAnimationFrame(this.nextFrame);
    window.cerler = this;
    log?.attach(this);
    window.cerlerProbe?.attach(this);
    window.cerlerProbe?.show?.(this);
    sharing?.ready();
    // Leer el relieve detallado ocupa el hilo principal. Espera a que el papel
    // se haya fundido para no congelar la llegada.
    await gone;
    log?.mark('visible');
    // El aviso de que no se guarda espera a que se vea el juego. Si el
    // navegador deja de guardar más tarde, lo da el primer guardado que
    // falle, después del mensaje de quien guardaba.
    unsaved = () => {
      unsaved = null;
      this.unsavedNotice = true;
      setTimeout(() => this.noticeUnsaved());
    };
    $('#bootDesk')?.addEventListener('close', () => this.noticeUnsaved());
    if (!storable()) unsaved();
    else if (this.boot.safe && this.view === 'home') this.message(t('fallo.compatible'), 3600);
    if (this.boot.finish) {
      // Esperar al primer dibujo visible, también en las entradas directas.
      requestAnimationFrame(() => requestAnimationFrame(this.boot.finish));
    }
    // Preparar las mallas en otro núcleo una vez visible la portada. La
    // lectura del relieve tiene su propia cola y puede continuar en paralelo.
    if (this.render.gpu && !this.render.compact) {
      this.resort.models?.prepare(this.data.worker);
      this.resort.passengers = preparePassengers(this.data.passengers);
      this.render.budget?.hold();
    }
    this.data.passengers = null;
    if (this.data.mini) this.data.worker = null;
    // Ya está la superficie de contacto de la pista seleccionada. El paquete
    // general de 4 m se necesita al entrar en la estación.
    if (location.protocol === 'file:' || this.view !== 'home' || high(this.quality))
      this.terrainFor(this.view);
  }
  terrainFor(name) {
    // Los remontes y las rutas al valle también caben en la malla central.
    // El plano de 8 × 6,5 km se puede leer sin cargar las cumbres lejanas.
    const map = name === 'day' || name === 'mountain';
    const explore = name === 'explore' && !this.watch.active;
    // En ordenador, Jornada, Montaña y las sillas siguen mostrando el valle
    // entero, como antes. Sólo la bajada se conforma con el núcleo de 4 m.
    const wide = !this.render.compact && name !== 'race';
    return this.requestTerrain(explore || wide || name === 'home', map);
  }
  stationMap(url) {
    return (this.mapJob ??= image(url, 'mapaValle').then(
      (map) => {
        this.map = map;
        this.day.drawMap();
        if (this.dialog.opened === 'mountain') this.mountain.refresh();
      },
      (e) => {
        this.mapJob = null;
        throw e;
      }
    ));
  }
  async requestTerrain(complete = true, map = false) {
    if (this.data.mini || !this.stage.classList.contains('ready')) return;
    // Todas las pistas están en el cuadrado central. Los anillos a más de
    // 4 km conservan el relieve de portada hasta explorar o elegir Alta,
    // también en ordenador: en bajada sólo afinan crestas a más de 10 km
    // y son 6 MB que llegaban en plena cuenta atrás.
    const valley = complete || !this.data.terrain?.valley || high(this.quality) || this.fullDetail;
    // Los modelos paramétricos ya se ven mientras viaja el catálogo. Las
    // peticiones concurrentes, incluso desde el mapa, comparten el trabajo.
    const loads = [this.ensureTerrain(valley)];
    if (map && !valley && !this.full)
      loads.push(this.stationMap(this.data.terrain.map).catch(() => this.change('missing')));
    if (this.details) {
      loads.push(this.upgradeDetails('models'));
      // Evitar sustituir diez mapas durante los primeros giros. En las
      // laderas se mantienen los atlas ajustados a la pantalla táctil.
      if (this.continuousDetail || high(this.quality)) {
        loads.push(this.upgradeDetails('near'));
        if (valley) loads.push(this.upgradeDetails('far'));
      }
    }
    await Promise.all(loads);
    if (this.mobileLight && high(this.quality) && this.render.gpu) {
      await (this.fullLightJob ??= this.upgradeLight());
    }
  }
  async upgradeLight() {
    try {
      const img = await image(this.data.terrain.light, 'luzValle');
      this.render.lightMap(img, await this.render.compactLight(img));
      this.render.budget?.hold();
      this.mobileLight = false;
      this.fineLight = true;
      this.dirty = true;
    } catch {
      this.change('missing');
    } finally {
      this.fullLightJob = null;
    }
  }
  // Una sola descarga de la luz de 2 m, la pida la bajada o el valle.
  fineLightImage(url = this.data.terrain.light) {
    return (this.lightImage ??= image(url, 'luzValle').catch((e) => {
      this.lightImage = null;
      throw e;
    }));
  }
  // La bajada web de ordenador empieza con la luz de portada. La de 2 m
  // (4,2 MB) se pide con los esquís en marcha y el núcleo ya instalado, y
  // se sube con la imagen quieta: subir 4097² en plena bajada da un tirón.
  laterLight() {
    const r = this.render;
    if (this.fineLight || !r.gpu || r.compact || !this.data.terrain?.light) return;
    if (!this.lightImage) {
      const running = this.view === 'race' && this.count <= 0 && !this.run?.completed;
      if (running && this.dem.detailed && !this.loadingTerrain && this.lightMissed !== this.run)
        this.fineLightImage().then(
          (img) => (this.lightReady = img),
          () => (this.lightMissed = this.run)
        );
      return;
    }
    if (!this.lightReady || !this.stillFrame()) return;
    r.lightMap(this.lightReady);
    // Subir ya la textura y sus mipmaps, no en la próxima imagen en marcha.
    r.gpu.initTexture(r.u.atlas.value);
    r.budget?.hold();
    this.lightReady = null;
    this.fineLight = true;
    this.dirty = true;
  }
  // La pausa, la meta con la frenada acabada o la portada sin vuelo.
  stillFrame() {
    if (this.photo.active || this.replay.active || this.watch.active || this.journey.active) return false;
    if (this.view === 'home') return !this.flight?.active;
    if (this.view !== 'race') return false;
    const d = this.dialog.opened;
    if (d === 'pause' || d === 'practiceEnd') return true;
    return !!this.run?.completed && !(this.arrival.active && this.arrival.run === this.run);
  }
  upgradeDetails(level) {
    this.detailJobs ??= {};
    if (this.detailJobs[level]) return this.detailJobs[level];
    const far = level === 'far';
    const jobs = [];
    if (level === 'models' && !this.resort.models)
      jobs.push(
        readPack(this.data.modelUrl).then(({ models }) => {
          this.resort.installModels(models);
          this.render.budget?.hold();
          this.dirty = true;
        })
      );
    for (const [key, url] of Object.entries(this.details)) {
      if (level === 'models' || (key === 'light' && this.full)) continue;
      if (far !== (key === 'horizon' || key === 'sol_lejano')) continue;
      jobs.push(
        image(url, key).then((img) => {
          // El atlas del valle puede haber llegado antes que el de la pista.
          if (key !== 'light' || !this.full) this.render.upgradeMap(key, img);
          this.render.budget?.hold();
          delete this.details[key];
          this.dirty = true;
        })
      );
    }
    return (this.detailJobs[level] = Promise.allSettled(jobs).then((results) => {
      if (results.some((r) => r.status === 'rejected')) {
        // Reintentar sólo los ficheros pendientes en la próxima entrada.
        delete this.detailJobs[level];
        this.change('missing');
      }
    }));
  }
  ensureTerrain(valley) {
    if (this.full) return;
    if (this.loadingTerrain) {
      if (valley && !this.loadingValley) return this.terrainReady.then(() => this.ensureTerrain(true));
      return this.terrainReady;
    }
    if (this.dem.detailed && !valley) return;
    return (this.terrainReady = this.loadTerrain(valley));
  }
  async loadTerrain(valley) {
    const id = log?.begin('relieve', { resource: valley ? 'valle' : 'central' });
    this.loadingTerrain = true;
    this.loadingValley = valley;
    let budget;
    try {
      // Instalar en bloque. Un fallo de red conserva el nivel anterior.
      const pack = this.data.terrain ?? (await localTerrain());
      const compact = !!(
        this.details &&
        pack.mobileLight &&
        (!this.render.gpu || (!this.continuousDetail && !high(this.quality)))
      );
      // Las normales cada 2 m afinan la roca a media distancia. En la web, la
      // bajada de ordenador empieza con las de portada y sube éstas después,
      // con la imagen quieta (laterLight). El móvil las deja para el valle.
      const sharp =
        !compact &&
        !this.fineLight &&
        (valley || (!this.data.terrain && this.render.gpu && !this.render.compact));
      const light = valley && compact ? pack.mobileLight : sharp ? pack.light : null;
      const [lighting, , core, outer] = await Promise.all([
        light &&
          (light === pack.light ? this.fineLightImage(light) : image(light, 'luzValle')).then(async (img) => [
            img,
            await this.render.compactLight?.(img),
          ]),
        valley && this.stationMap(pack.map),
        this.dem.detailed ? [] : (pack.layers ?? readPack(pack.url)),
        valley && pack.valley ? readPack(pack.valley) : [],
      ]);
      // Descodificar, instalar y subir la luz alarga varias imágenes en
      // plena cuenta atrás. La calidad automática no debe aprender de ellas.
      budget = this.render.budget;
      if (budget) budget.busy++;
      await this.dem.upgrade(core.concat(outer), this.data.worker);
      this.dem.localDetail = !valley && !!this.details && !this.continuousDetail;
      this.data.worker = null;
      if (valley) {
        this.full = true;
        this.mobileLight = compact;
      }
      if (lighting) {
        this.render.lightMap(...lighting);
        this.fineLight ||= !compact;
        this.lightReady = null;
      } else this.render.reflectionMaps();
      for (const g of [this.render.ground, this.render.close, this.render.fast])
        g?.upgrade(core.length !== 0, valley);
      this.preloadStart();
      this.dirty = true;
      this.initPlaces();
      log?.end(id, { compact });
      log?.mark(valley ? 'valle' : 'central');
    } catch (e) {
      log?.fail(id, e);
      this.change('missing');
      console.error(e);
    } finally {
      if (budget) budget.busy--;
      this.loadingTerrain = false;
    }
  }
  change(type) {
    if (type === 'missing')
      this.message(
        t(location.protocol === 'file:' ? 'fallo.detalleLocal' : 'fallo.detalle'),
        6000
      );
    this.dirty = true;
  }
  resize() {
    const w = this.stage.clientWidth,
      h = this.stage.clientHeight;
    if (!w || !h) return;
    const changed = w !== this.w || h !== this.h;
    if (this.w && w > h !== this.w > this.h) this.releaseAll?.();
    this.w = w;
    this.h = h;
    if (changed) log?.event('pantalla', { width: w, height: h });
    this.render.resize(w, h);
    this.rig.resize(w, h);
    if (changed) this.placeNotice();
    if (changed && this.pop === 'homePop') this.placeHomePop();
    if (changed && this.dialog.opened === 'mountain') this.mountain.refresh();
    if (this.view === 'home' && changed) {
      this.flight?.clear();
      this.rig.home();
      this.flight?.frame();
      this.preloadStart();
    }
    this.dirty = true;
  }
  setQuality(q) {
    if (
      !['auto', 'ultra', 'alta', 'media', 'baja'].includes(q) ||
      ((q === 'auto' || q === 'ultra') && !this.render.gpu)
    )
      return;
    this.quality = q;
    // Más de 60 imágenes en Automática sólo en un ordenador con GPU.
    this.pacer.wide = !!this.render.gpu && !this.render.compact && q !== 'baja';
    log?.event('calidad', { quality: q });
    this.pacer.set(this.pacer.mode);
    if (high(q)) this.requestTerrain();
    for (const select of $$('[data-quality]')) select.value = q;
    this.render.setQuality(q);
    this.preloadStart();
    this.dirty = true;
  }
  telemetry(enabled) {
    this.showMeter = enabled;
    this.meter.toggle(enabled);
    this.dirty = true;
  }
  initPlaces() {
    const el = $('#placeList'),
      labels = $('#labels');
    el.textContent = '';
    labels.textContent = '';
    $('#curvesName').textContent = t('explorar.curvas', { intervalo: span(20) });
    this.points = SPOTS.map((b, i) => {
      const h = this.dem.base(b.x, b.z);
      const btn = document.createElement('button');
      btn.dataset.place = i;
      btn.innerHTML =
        '<span>' + b.name + '</span><small>' + (i ? height(h) : area(52)) + '</small>';
      el.appendChild(btn);
      const point = document.createElement('button');
      point.dataset.place = i;
      point.className = 'place';
      point.textContent = b.name;
      point.hidden = true;
      if (i && !b.near) labels.appendChild(point);
      return { point, ...b, h };
    });
    const first = el.querySelector('[data-place="1"]');
    const group = (s) => {
      const h = document.createElement('div');
      h.className = 'spotGroup';
      h.textContent = s;
      el.insertBefore(h, first);
    };
    const watch = document.createElement('button');
    watch.id = 'watchBtn';
    watch.dataset.action = 'watch';
    watch.innerHTML = '<span>' + t('seguir.titulo') + '</span>' + this.data.icons.Play;
    el.insertBefore(watch, first);
    const lift = document.createElement('button');
    lift.id = 'tourBtn';
    lift.dataset.action = 'tour';
    lift.innerHTML = '<span>' + t('explorar.telesilla') + '</span>' + this.data.icons.CableCar;
    el.insertBefore(lift, first);
    group(t('lugar.cerca'));
    SPOTS.forEach((b, i) => {
      if (b.near) el.insertBefore(el.querySelector('[data-place="' + i + '"]'), first);
    });
    group(t('lugar.lejos'));
  }
  placeName(name) {
    $('#placeBtn span').textContent = name;
    const spot = SPOTS.find((s) => s.name === name);
    this.currentLift = spot?.lift || name;
  }
  get modeBarAvailable() {
    return (
      !this.dialog.opened &&
      !this.watch.active &&
      !this.day.ride &&
      ['home', 'day', 'explore'].includes(this.view)
    );
  }
  get currentMode() {
    if (this.mountain.active) return 'mountain';
    if (this.day.active) return 'day';
    return this.view === 'race' ? 'home' : this.view;
  }
  // En una contrarreloj el aviso espera a la meta o a dejar la bajada:
  // encima de la cuenta atrás tapaba el número. En el teléfono, el consejo que
  // la carga deja en la portada ocupa el mismo sitio: espera a que se cierre.
  noticeUnsaved() {
    const run = this.view === 'race' && this.run,
      tip = $('#stage > #bootDesk:not([hidden])');
    if (!this.unsavedNotice || tip || (run && !run.completed && !run.freeSki)) return;
    this.unsavedNotice = false;
    this.message(t('fallo.sinGuardar'), 8000);
  }
  setView(name) {
    log?.event('vista', { from: this.view, to: name });
    this.season?.flush();
    this.selection = null;
    this.flight?.clear();
    this.warming = null;
    this.watch.leave();
    this.view = name;
    this.stage.dataset.view = name;
    if (name !== 'home') {
      sharing?.suspend();
      this.terrainFor(name);
      $('#profileBtn')?.setAttribute('aria-expanded', 'false');
    }
    this.homeProfile.panel.hidden = name !== 'home';
    this.homeProfile.hidePin();
    for (const button of $$('#modes button'))
      button.setAttribute('aria-pressed', String(button.dataset.action === this.currentMode));
    // Los números eligen salidas en Jornada y ramales en los cruces.
    const explore = $('#exploreBtn');
    explore.title = t(name === 'day' ? 'modo.explorarTitulo' : 'modo.explorarTecla');
    if (name === 'day') explore.removeAttribute('aria-keyshortcuts');
    else explore.setAttribute('aria-keyshortcuts', '1');
    if (name !== 'explore') {
      this.dem.active = false;
      this.dem.wanted.length = 0;
    }
    if (this.profiles.current) this.profiles.hide();
    this.hidePop();
    this.dialog.hide();
    this.input.reset();
    this.dem.snow = name === 'race' ? this.course.snow : null;
    this.resort.skiers.traffic.reset();
    this.audio.update(null);
    this.message('');
    if (this.unsavedNotice && name !== 'race') setTimeout(() => this.noticeUnsaved());
    this.cursor = null;
    this.dirty = true;
  }
  home() {
    this.mountain.leave();
    if (this.day.active) this.day.leave();
    this.ranking?.restore();
    this.setView('home');
    sharing?.schedule();
    this.rig.home();
    this.flight?.frame();
    this.saveOptions();
    this.stage.dataset.mode = 'orbit';
    this.syncLayer();
    this.preloadStart();
  }
  preloadStart() {
    const view = this.view;
    if (!this.render?.gpu || this.data.frame) return;
    this.warming = null;
    const map = !this.mountain.active && this.dialog.opened === 'mountain';
    const course = map
      ? this.mountain.course
      : view === 'home'
        ? this.course
        : view === 'day' && !this.day.ride
          ? this.day.network.courses?.get(this.day.selected?.key)
          : null;
    if (!course) return;
    // done se cumple al terminar o al abandonar la preparación.
    let finish;
    const token = (this.warming = { done: new Promise((resolve) => (finish = resolve)) });
    const idle = window.requestIdleCallback?.bind(window) ?? ((fn) => setTimeout(fn, 16));
    let work;
    const prepare = (deadline) => {
      if (this.warming !== token || this.view !== view || document.hidden || this.contextLost) return finish();
      if (!work) {
        const rig = new Rig(this.dem);
        const ride = map
          ? this.mountain.preview()
          : new SkiRun(course, this.mode, undefined, this.surface, this.freeSki);
        if (!ride) {
          this.warming = null;
          return finish();
        }
        rig.resize(this.w, this.h);
        rig.ski(ride, 0, this.chase, true, this.stable);
        this.render.prepareMaterials(rig.cam, this.sports.player);
        // Compilar los programas de la bajada no es coste de dibujo.
        this.render.budget?.hold();
        const ground = this.render.raceGround();
        const { arrivals } = this.resort.skiers;
        work = (function* () {
          yield* ground.preload(rig.cam, course.snow, ground.range);
          yield* arrivals.prepare(ride, 1100);
        })();
      }
      const end = performance.now() + Math.min(4, deadline?.timeRemaining() ?? 4);
      do {
        if (work.next().done) {
          this.warming = null;
          return finish();
        }
      } while (performance.now() < end);
      idle(prepare);
    };
    idle(prepare);
    return token.done;
  }
  explore(reset = true) {
    this.mountain.leave();
    if (this.day.active) this.day.leave();
    this.setView('explore');
    if (reset) this.goto(this.style === 1 && $('#resort').checked ? 9 : 0);
    else this.stage.dataset.mode = this.rig.mode;
    this.syncLayer();
    this.dirty = true;
  }
  goto(i) {
    this.hidePop();
    this.profiles.hide();
    if (SPOTS[i].near) {
      if (this.style >= 2) this.style = 1;
      $('#resort').checked = true;
      this.syncLayer();
    }
    this.rig.bookmark(i);
    this.placeName(SPOTS[i].name);
    this.stage.dataset.mode = 'orbit';
    this.dirty = true;
  }
  setMode(mode) {
    if (mode === 'walk' && this.rig.motion) {
      const m = this.rig.motion;
      this.rig.motion = null;
      this.rig.look(m.eye, m.target);
    }
    this.rig.setMode(mode);
    this.stage.dataset.mode = mode;
    this.hidePop();
    if (mode !== 'orbit' && this.touch) {
      // El perfil se abre en órbita y ocupa el espacio de la palanca táctil.
      if (this.profiles.current) this.profiles.hide();
      this.mapSmall = true;
      this.stage.classList.add('map-small');
    }
    if (mode === 'walk')
      this.message(
        t(this.touch ? 'explorar.paseoDedo' : 'explorar.paseo'),
        3100
      );
    if (mode === 'fly')
      this.message(
        t(this.touch ? 'explorar.vueloDedo' : 'explorar.vuelo'),
        3100
      );
    this.dirty = true;
  }
  setStyle(index) {
    this.style = index;
    this.syncLayer();
    this.dirty = true;
  }
  // La hora de la estación durante una bajada. Pasada la meta el crono se
  // para, y la gente, las sillas y la nevada siguen con la frenada.
  get raceSeconds() {
    const { run, arrival } = this;
    const after = arrival.run === run ? arrival.scene : 0;
    return run.clock + (run.drill?.clock || 0) + Math.min(-this.count, 0) + after;
  }
  syncLayer() {
    const exp = this.view === 'explore',
      skiing = this.view === 'race';
    $('#resort').disabled = exp && this.style >= 2;
    this.state = {
      style: exp ? this.style : 1,
      exploring: exp,
      freeSki: skiing && this.freeSki,
      // La pausa y la foto pueden abrirse antes del siguiente fotograma,
      // también al ocultar o recuperar los otros esquiadores.
      company: skiing && this.freeSki && this.company ? this.party : null,
      seconds: skiing ? this.raceSeconds : performance.now() * 0.001,
      paths: exp && $('#paths').checked,
      guide: skiing ? Number(!this.freeSki && this.guide) : exp ? Number($('#showCircuit').checked) : 1,
      contours: exp && $('#curves').checked,
      resort: !exp || $('#resort').checked,
      track: this.course,
      skiing,
      stable: this.stable,
      surface: this.surface,
    };
    if (this.view === 'day') {
      this.state.guide = 0;
      this.state.exploring = this.company;
      this.state.riding = !!this.day.ride;
      if (this.day.ride)
        this.state.chair = { id: this.day.selected.id, eyes: this.day.ride.onboard, steady: this.stable };
    }
    this.state.focusPath = exp ? this.profiles.current : null;
    this.rig.walkways =
      exp && this.state.resort && this.style < 2 ? (this.walkways ??= new Walkways(this.resort)) : null;
    if (this.rig.mode === 'walk') this.rig.walkways?.enter(this.rig.p);
    if (this.state.focusPath) this.state.guide = 0;
    $('#slopeKey').hidden = this.style !== 2;
    $('#trackKey').hidden = !this.state.paths;
    $$('[data-style]').forEach((b) => b.classList.toggle('active', Number(b.dataset.style) === this.style));
    this.dirty = true;
  }
  hidePop(restore = false) {
    if (!this.pop) return;
    const button = $('[aria-controls="' + this.pop + '"]');
    $('#' + this.pop).hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restore) button.focus({ preventScroll: true });
    this.pop = null;
  }
  togglePop(id) {
    const closed = this.pop !== id;
    this.hidePop();
    if (closed) {
      this.pop = id;
      const panel = $('#' + id);
      panel.hidden = false;
      const button = $('[aria-controls="' + id + '"]');
      button.setAttribute('aria-expanded', 'true');
      if (button.matches(':focus-visible')) panel.querySelector('button').focus();
    }
  }
  // Hoja del botón de pantalla completa en el iPhone, con las piezas del
  // consejo de la carga (carga.css).
  initHomePop() {
    const pop = document.createElement('div');
    pop.id = 'homePop';
    pop.className = 'sheet popover';
    pop.hidden = true;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-labelledby', 'homePopTitle');
    pop.innerHTML =
      '<header class="tipHead"><span class="tipIcon app">' +
      homeIcon(46) +
      '</span><div><h2 id="homePopTitle">' +
      homeTitle() +
      '</h2><p class="tipEyebrow">' +
      homeEyebrow() +
      '</p></div><button class="close" data-action="dismiss" aria-label="' +
      t('comun.cerrar') +
      '">' +
      this.data.icons.X +
      '</button></header>' +
      homeSteps();
    $('#bar').after(pop);
    const button = $('#bar .fs');
    button.setAttribute('aria-controls', 'homePop');
    button.setAttribute('aria-expanded', 'false');
    return pop;
  }
  // Cuelga bajo su botón, que cambia de sitio con el tamaño de la barra.
  placeHomePop() {
    const stage = this.stage.getBoundingClientRect(),
      button = $('#bar .fs').getBoundingClientRect(),
      s = this.homePop.style;
    const top = button.bottom - stage.top + 10;
    s.top = top + 'px';
    s.right = Math.max(stage.right - button.right, 10) + 'px';
    s.maxHeight = stage.height - top - 10 + 'px';
  }
  syncFull() {
    const yes = !!(document.fullscreenElement || document.webkitFullscreenElement);
    for (const b of $$('.fs')) {
      b.innerHTML = this.data.icons[yes ? 'Minimize' : 'Maximize'];
      b.title = t(yes ? 'comun.salirPantalla' : 'comun.pantallaCompleta');
      b.setAttribute('aria-label', b.title);
    }
  }
  async action(name, source = null) {
    if (name === 'observacion') return log?.open?.();
    if (name === 'compartir' && sharing) {
      sharing.open(this.dialog.opened);
      return this.dialog.showChild(name);
    }
    log?.event('accion', { name });
    if (this.selection) {
      if (name === 'play') {
        this.selection.play = true;
        return;
      }
      if (!['prevCourse', 'nextCourse', 'audio', 'full'].includes(name)) {
        this.selection = null;
        this.message('');
      }
    }
    if (this.journey.active && name !== 'audio' && name !== 'full') {
      if (name === 'home' || name === 'dismiss') return this.journey.leave();
      return this.journey.ui.action(name);
    }
    const d = this.dialog,
      rig = this.rig;
    if (name === 'ranking' && this.ranking) {
      this.hidePop();
      return d.showChild(name);
    }
    if (name === 'watch' || name === 'tour') return this.watch.enter(false, name === 'tour');
    if (this.watch.active) return this.watch.action(name);
    if (this.replay.active) return this.replay.action(name);
    if (name === 'review') return this.replay.start();
    if (name === 'photo') return this.photo.enter();
    if (this.photo.active) {
      if (name === 'closePhoto' || name === 'dismiss') return this.photo.leave();
      if (name === 'photoIn' || name === 'photoOut')
        return this.photo.zoom(name === 'photoIn' ? 0.765 : 1 / 0.765);
      if (['front', 'side', 'back'].includes(name)) return this.photo.preset(name);
      if (name === 'savePhoto') return this.photo.save();
      return;
    }
    if ((name === 'nextCourse' || name === 'prevCourse') && this.view === 'home') {
      const current = CIRCUITS.indexOf(this.selection?.def ?? this.course.def);
      const delta = name === 'nextCourse' ? 1 : -1;
      const button = document.activeElement;
      const focused = button?.id === name && button.matches(':focus-visible');
      this.selectCourse(CIRCUITS[(current + delta + CIRCUITS.length) % CIRCUITS.length].id);
      if (focused) button.focus({ preventScroll: true });
      return;
    }
    if (name === 'firstRun' && this.view === 'home') {
      this.mode = 'guia';
      this.surface = 'pista';
      this.freeSki = false;
      // La nieve de la verde puede estar aún en el servidor.
      return this.selectCourse(CIRCUITS[0].id, true);
    }
    if (name === 'homeProfile' && this.view === 'home') {
      const button = $('#profileBtn');
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      if (!open) this.homeProfile.hidePin();
      else if (button.matches(':focus-visible')) this.homeProfile.slider.focus({ preventScroll: true });
      return;
    }
    if (name === 'wardrobe' && (d.opened === 'pause' || this.view === 'home')) {
      this.hidePop();
      return d.show('wardrobe');
    }
    if(name==='season'||name==='personalMap'){
      this.hidePop();
      d.seasonTab=name==='personalMap'?'map':'goals';
      return d.showChild('season');
    }
    if (name === 'modes' && ['pause', 'practiceEnd'].includes(d.opened))
      return d.showChild('modes');
    if (name === 'switchMode' && d.opened === 'modes') {
      const destination = d.panel.querySelector('#modeChoices [aria-pressed="true"]')?.dataset.destination;
      if (!destination || destination === this.currentMode) return d.back();
      return this.action(destination);
    }
    if (name === 'cine') return this.journey.enter();
    if (name.startsWith('mountain')) return this.mountain.action(name);
    if (name === 'day') {
      this.ranking?.restore();
      this.mountain.leave();
      return this.day.enter();
    }
    if ((this.day.active || this.day.ride) && (name.startsWith('day') || name.startsWith('chair')))
      return this.day.action(name);
    if (name === 'dismiss') {
      if (d.opened === 'wardrobe') {
        const w=d.wardrobe;
        if(w.compare && document.activeElement?.closest('.wTest')) {
          w.compare=false;
          w.update();
          return w.find('[data-ward=compare]').focus({preventScroll:true});
        }
        return w.leave();
      }
      if (d.opened === 'mountain') return this.mountain.close();
      if (d.back()) return;
      if (d.opened === 'pause') return this.action('resume');
      // Cerrar la meta deja ver la montaña. La portada tiene su botón.
      if (d.opened === 'finish') {
        d.hide(true);
        return this.message(t(this.touch ? 'meta.volverDedo' : 'meta.volverTecla'), 2600);
      }
      if (d.opened === 'practiceEnd') return this.action('summary');
      if (d.opened) return d.hide(true);
      if (this.pop) return this.hidePop(true);
      if (this.profiles.current) return this.action('hideProfile');
      if (this.view === 'race') return this.action('pause');
      if (this.view === 'explore') return this.home();
      if ($('#profileBtn').getAttribute('aria-expanded') === 'true') {
        this.action('homeProfile');
        $('#profileBtn').focus({ preventScroll: true });
      } else if (this.flight?.mapped) this.flight.routes(false);
      return;
    }
    // La ayuda elegida en la pausa de una contrarreloj vale desde aquí.
    if ((name === 'restart' || name === 'home') && d.assist) this.nextAssist(d.assist);
    if (name === 'home') {
      const again = this.view === 'home';
      this.home();
      if (again) this.flight.start();
    }
    if (name === 'explore' && this.view !== 'explore') {
      this.ranking?.restore();
      this.explore();
    }
    if (name === 'reset') {
      if (this.view === 'home') this.home();
      else this.goto(0);
    }
    if (name === 'summary') {
      this.run = this.finishedRun;
      this.sectionReference=null;
      this.sports.player.equip({...this.kit,skis:this.run.ski.id});
      this.resetCamera = true;
      this.prior = this.previous;
      this.syncReference();
      this.count = -1;
      this.feedbackTime = 0;
      this.sports.reset();
      this.dialog.show('finish');
      this.dirty = true;
      return;
    }
    if (name === 'practice') {
      const index = Number(source?.dataset.gate ?? $('#practiceGate').value);
      this.play(true, this.finishedRun.entries[index]);
    }
    if(name==='repeatSection' && d.opened==='finish') {
      const entry=this.finishedRun?.sectors?.[source?.dataset.section ?? this.splitReport?.goal.index];
      if(entry)return this.play(true,entry);
    }
    // El escalón que propone la meta: sin la guía o en otra pista.
    if (name === 'nextStep' && d.opened === 'finish' && d.step) {
      const { mode, course } = d.step;
      if (course) return this.selectCourse(course.id, true);
      this.nextAssist(mode);
      return this.play(false);
    }
    if (d.opened === 'records' && (name === 'compete' || name === 'play')) {
      this.mode = d.category.mode;
      this.surface = d.category.surface;
      if (name === 'play') this.saveOptions();
    }
    if (name === 'compete') {
      if (this.day.active) this.day.leave();
      this.freeSki = false;
      this.saveOptions();
      return this.play(false);
    }
    // La práctica conserva la bajada de la que se abrió. Al volver a
    // competir desde ella, recuperar también el rival y el reto semanal.
    if (name === 'play' && d.opened === 'practiceEnd' && this.finishedRun?.competition)
      return this.play(false, null, undefined, this.finishedRun.competition);
    if (name === 'play' || name === 'restart'){
      const entry=name==='restart'?this.run?.drill:null;
      let skis;
      if(entry?.sector!=null) {
        skis=d.opened==='practiceEnd'?$('#trialPair')?.value:this.run.ski.id;
        if(this.trialQueued)skis=this.kit.skis;
      }
      this.play(name==='restart',entry,skis);
    }
    // Tras cerrar la meta, la pausa (Esc, P o el botón) la vuelve a abrir.
    if (name === 'pause' && this.view === 'race' && this.run.completed && !d.opened && this.finishedRun === this.run)
      d.show('finish');
    if (name === 'pause' && this.view === 'race' && !this.run.completed) {
      // El menú suelta los controles, incluso al cambiar de pestaña o
      // desconectar el mando. Cancelar la carga evita saltar al reanudar.
      this.run.wasHeld = false;
      this.run.charge = 0;
      this.audio.update(null);
      d.show('pause');
    }
    if (name === 'resume' && d.opened === 'pause') {
      // Quien la dejó marcada sin reiniciar sigue como salió, y conviene decirlo.
      if (d.assist && d.assist !== this.mode)
        this.message(t(this.mode === 'guia' ? 'pausa.sigueGuia' : 'pausa.sigueLibre'), 1600);
      this.guardHistory();
      d.hide();
      this.meter.reset();
      this.render.budget?.reset();
      this.lastFrame = performance.now();
      if (this.audio.enabled) this.audio.init();
    }
    if (name === 'recover' && this.view === 'race' && !this.run.completed) {
      if (this.run.drill) return this.play(true, this.run.drill);
      this.run.recover();
      this.lastFrame = performance.now();
      this.meter.reset();
      this.resetCamera = true;
      d.hide();
      this.dirty = true;
    }
    if (name === 'camera') {
      this.chase = !this.chase;
      this.resetCamera = true;
      this.saveOptions();
      this.message(t(this.chase ? 'aviso.camaraSeguimiento' : 'camara.primera'), 1200);
    }
    if (name === 'skiFromMap') {
      const p=this.profiles.current;
      if (p?.key) return this.mountain.show(p);
      return this.selectCourse(p?.id);
    }
    if (['help', 'about', 'records', 'settings', 'courses'].includes(name)) {
      this.hidePop();
      d.showChild(name);
    }
    if (name === 'layers') this.togglePop('layers');
    if (name === 'places') this.togglePop('placeList');
    if (name === 'profiles') {
      if (this.profiles.current) return this.action('hideProfile');
      this.profiles.show($('#trackSelect').value);
      if ($('#profBtn').matches(':focus-visible')) $('#trackSelect').focus();
      return;
    }
    if (name === 'hideProfile') {
      this.profiles.hide();
      $('#profBtn').focus({ preventScroll: true });
      return;
    }
    if (name === 'peak') this.profiles.peak();
    if (name === 'north') {
      rig.interrupt();
      rig.yaw = 0;
      if (rig.mode === 'orbit') rig.pitch = -1.42;
    }
    if (name === 'zoomIn' || name === 'zoomOut') rig.wheel(name === 'zoomIn' ? -290 : 290);
    if (name === 'toggleMap') {
      this.mapSmall = !this.mapSmall;
      this.stage.classList.toggle('map-small', this.mapSmall);
    }
    if (name === 'audio') {
      const active = this.audio.set(!this.audio.enabled);
      for (const b of [$('#audioBtn'), $('#chairSound')]) {
        b.innerHTML = this.data.icons[active ? 'Volume2' : 'VolumeX'];
        b.title = t(active ? 'comun.silenciarSonido' : 'comun.activarSonido');
        b.setAttribute('aria-label', b.title);
      }
      this.message(t(active ? 'comun.sonidoActivado' : 'comun.sonidoDesactivado'), 1450);
    }
    if (name === 'full' && this.homePop) {
      this.placeHomePop();
      this.togglePop('homePop');
    } else if (name === 'full') {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
        else if (this.stage.requestFullscreen) await this.stage.requestFullscreen();
        else this.stage.webkitRequestFullscreen();
      } catch {
        this.message(t('fallo.pantalla'));
      }
    }
    this.dirty = true;
    const popped = name === 'places' || name === 'layers' || (name === 'full' && this.homePop);
    if (!d.opened && !popped) this.stage.focus({ preventScroll: true });
  }
  message(text, delay = 2400) {
    const m = $('#notice');
    m.hidden = !text;
    m.textContent = text;
    this.placeNotice();
    clearTimeout(this.timer);
    if (text)
      this.timer = setTimeout(() => {
        m.hidden = true;
      }, delay);
  }
  // Con una hoja abierta, el aviso pasa por encima (estilo.css) y busca un
  // hueco que no tape sus botones: al lado de la hoja lateral, encima o
  // debajo de una ventana centrada y, si la hoja ocupa toda la pantalla, la
  // primera franja sin controles empezando por arriba. Sin hoja vuelve a la
  // posición de cada vista.
  placeNotice() {
    const m = $('#notice'),
      s = m.style;
    s.left = s.top = s.width = s.maxWidth = '';
    if (m.hidden || !this.dialog || this.dialog.modal.hidden) return;
    // Con `left` lejos del centro, el ancho disponible se acorta y el texto
    // se partía en dos líneas. El tope lo pone `maxWidth`.
    s.width = 'max-content';
    const stage = this.stage.getBoundingClientRect(),
      sheet = this.dialog.panel.getBoundingClientRect();
    const right = stage.right - sheet.right,
      left = sheet.left - stage.left;
    if (Math.max(left, right) >= 280) {
      const [from, to] = right >= left ? [sheet.right - stage.left, stage.width] : [0, left];
      s.left = (from + to) / 2 + 'px';
      s.maxWidth = to - from - 32 + 'px';
      return;
    }
    s.maxWidth = Math.min(stage.width - 32, 520) + 'px';
    const h = m.offsetHeight,
      w = m.offsetWidth;
    // El margen superior de la vista, ya resuelto con la muesca del teléfono.
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;visibility:hidden;padding-top:var(--top)';
    this.stage.append(probe);
    const inset = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
    const above = sheet.top - stage.top - inset,
      below = stage.bottom - sheet.bottom;
    if (above >= h + 16) return void (s.top = inset + above / 2 + 'px');
    if (below >= h + 16) return void (s.top = stage.height - below / 2 + 'px');
    const x0 = sheet.left + sheet.width / 2 - w / 2 - 8,
      x1 = x0 + w + 16;
    const controls = [...this.dialog.panel.querySelectorAll('button, a, select, input, summary, [tabindex]')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width && r.right > x0 && r.left < x1);
    const top = Math.max(sheet.top, stage.top + inset);
    let y = top;
    for (; y + h <= sheet.bottom; y += 4) {
      if (!controls.some((r) => r.bottom > y - 8 && r.top < y + h + 8)) break;
    }
    if (y + h > sheet.bottom) y = top;
    s.left = sheet.left + sheet.width / 2 - stage.left + 'px';
    s.top = y + h / 2 - stage.top + 'px';
  }
  // El botón atrás del navegador sube un nivel, como en una aplicación: de
  // la bajada a la pausa y de la pausa o la meta a la portada. Para eso la
  // bajada deja una entrada propia en el historial, con la misma dirección.
  guardHistory() {
    const log = globalThis.history;
    if (!log || this.data.frame || log.state?.cerler) return;
    try {
      log.pushState({ cerler: true }, '');
    } catch {
      // Safari limita las entradas por segundo. Atrás sigue saliendo de la web.
    }
  }
  back() {
    if (this.view !== 'race' || !this.run) return;
    const d = this.dialog;
    const overlay = this.photo.active || this.replay.active;
    if (['pause', 'finish', 'practiceEnd'].includes(d.opened) || (this.run.completed && !d.opened && !overlay))
      return this.action('home');
    this.action(d.opened || overlay ? 'dismiss' : 'pause');
    this.guardHistory();
  }
  play(restart, entry = null, skis, competition = null) {
    if (restart && this.mountain.active) this.mountain.account();
    // Empezar la práctica con las tablas de la competición. En un tramo
    // se sigue pudiendo probar otro par sin cambiar el de la carrera.
    skis ??= entry && this.finishedRun?.competition ? this.finishedRun.ski.id : this.kit.skis;
    // Repetir conserva el rival. Reiniciar con guía abandona el duelo
    // y usa los esquís del vestuario, como cualquier contrarreloj con guía.
    if (restart && !entry && this.mode === 'libre') competition ??= this.run?.competition;
    if (competition) {
      this.ranking.prepare();
      skis = '';
    }
    this.guardHistory();
    this.setView('race');
    this.rig.motion = null;
    const emit = (type, data) => this.event(type, data);
    const open = this.mountain.active;
    this.run = open
      ? new MountainRun(this.course, emit, this.surface)
      : this.day.active
        ? new DayRun(this.course, this.mode, emit, this.surface)
        : new SkiRun(this.course, this.mode, emit, this.surface, this.freeSki);
    this.trialQueued=false;
    this.run.setSkis(skis);
    if (!entry && !open && !this.day.active && !this.freeSki) this.ranking?.begin(this.run, competition);
    log?.beginRun(this, restart, !!entry);
    sharing?.start();
    this.sports.player.equip(skis===this.kit.skis?this.kit:{...this.kit,skis});
    this.challenge.begin(
      open
        ? this.mountain.bestTurns
        : this.day.active
          ? this.day.log.bestTurns
          : this.freeSki
            ? this.bestSeries
            : 0
    );
    if (this.day.active) this.day.beginRun();
    else $('#dayHUD').hidden = true;
    this.party = null;
    const { arrivals } = this.resort.skiers;
    arrivals.begin(this.run);
    if (this.freeSki) {
      const path = this.resort.skiers.routes.find((t) => t.id === this.course.def.id);
      const skier = this.run;
      const space = (this.walkways ??= new Walkways(this.resort));
      const party = (this.party = open
        ? new DayParty(skier, space, this.mountain.traffic, this.mountain.elapsed)
        : this.day.active
          ? new DayParty(skier, space)
          : new SkiParty(path, skier, this.resort));
      skier.collision = () => {
        if (!space.free(skier.x, skier.z, skier.height)) return 'fixed';
        if (this.company && (party.nearPlayer() || arrivals.touch(skier))) return 'person';
      };
    } else {
      // En contrarreloj solo chocan las estructuras fijas, iguales en todos
      // los navegadores. Ni los árboles estimados ni la gente.
      const skier = this.run;
      const space = (this.walkways ??= new Walkways(this.resort));
      skier.collision = () => (space.fixed(skier.x, skier.z, skier.height) ? null : 'fixed');
    }
    $('#ride').classList.toggle('freeSki', this.freeSki);
    if (open) this.mountain.begin();
    this.resetCamera = true;
    this.prior = this.freeSki ? null : this.best;
    this.count = this.freeSki ? 0.58 : restart ? 1.15 : 3;
    this.stoppedAt = null;
    this.steered = false;
    this.sectionReference=null;
    if (entry) {
      this.run.startDrill(entry);
      if(entry.sector!=null)this.sectionReference=referenciaTramo(this.finishedRun,this.last,this.best,entry);
      this.prior = null;
      this.count = 1.6;
    } else {
      this.finishedRun = null;
      this.season.start(this.run);
      this.replay.begin(this.run, this.party);
    }
    if (!this.freeSki) this.markGates();
    this.syncLayer();
    this.syncReference();
    this.lastFrame = performance.now();
    $('#feedback').hidden = true;
    this.feedbackTime = 0;
    this.sports.reset?.();
    this.meter.reset();
    const budget = this.render.budget;
    if (budget?.nextRun(navigator.connection?.saveData || navigator.deviceMemory < 4) && this.render.race)
      this.render.profile(budget.active);
    this.dirty = true;
  }
  // Volver de practicar una puerta recupera el mismo duelo y su rótulo.
  // La marca que se debe superar para un récord personal sigue en prior.
  syncReference() {
    const rival = this.run.competition?.rival;
    this.refTimes = referenceTimes(rival ?? this.prior, this.course.length);
    showText($('#comparison small'), t(rival ? 'tabla.rival' : 'carrera.record'));
  }
  feedback(text, kind = '', hold = 1.05) {
    const toast = $('#feedback');
    toast.className = kind;
    toast.hidden = false;
    toast.textContent = text;
    this.feedbackTime = hold;
  }
  event(type, info) {
    const s = this.run;
    log?.raceEvent(type, info, s);
    if (type === 'branch') return this.day.branch(info);
    if (type === 'valley') return this.mountain.reached(info);
    if (type === 'touch') {
      // Un golpe en la puerta se nota en el mando. Varios contactos de la
      // misma pasada cuentan como uno.
      if (info.approach < 1.5 || s.clock - (this.touchedAt ?? -1) < 0.15) return;
      this.touchedAt = s.clock;
      this.input.pulse(Math.round(clamp(6 + 2.2 * info.approach, 8, 36)));
      return;
    }
    if (type === 'gate') {
      this.audio.hit(type, info.ok);
      this.passGate(info.g.i, info.ok);
      this.input.pulse(info.ok ? 10 : 24);
      if (s.drill) return;
      // El marcador ya cuenta las puertas: el aviso solo dice cómo ha ido.
      this.feedback(t(info.ok ? 'aviso.bien' : 'aviso.puerta'), info.ok ? 'good' : 'bad', 0.77);
    }
    if (type === 'recover') {
      this.resetCamera = true;
      this.sports.reset();
      if (this.mountain.active) {
        if (s.obstacle) this.input.buzz(0.48, true);
        this.feedback(t('aviso.' + (s.obstacle || 'posicion')), 'bad', 1.6);
        return;
      }
      if (s.freeSki && s.obstacle) {
        this.input.buzz(0.48, true);
        this.feedback(t(s.obstacle === 'person' ? 'aviso.cruceLibre' : 'aviso.obstaculoLibre'), 'bad', 1.57);
      } else if (s.obstacle) {
        this.input.buzz(0.48, true);
        this.feedback(t('aviso.obstaculo'), 'bad', 1.57);
      } else this.feedback(t(s.freeSki ? 'aviso.vueltaLibre' : 'aviso.vuelta'), 'bad', 1.33);
    }
    if (type === 'pole') this.audio.hit(type, true);
    if (type === 'land') {
      const rough = Math.max(info.sit, info.nose);
      this.audio.hit(type, true, s.impact, rough);
      this.input.buzz(s.impact + 0.35 * rough, true);
      if ((s.freeSki && !s.wasJump) || this.feedbackTime > 0) return;
      const sideways = Math.abs(info.alignment) > 25 * DEG;
      const clean =
        s.wasJump && Math.abs(info.alignment) < 9 * DEG && info.loss < 0.035 && rough < 0.08;
      const heavy = rough > 0.25;
      const label = sideways
        ? 'aviso.deLado'
        : heavy && s.freeSki
          ? info.sit > info.nose
            ? 'salto.atras'
            : 'salto.puntas'
          : heavy || info.loss > 0.17
            ? 'aviso.duro'
            : clean
              ? 'aviso.limpio'
              : 'aviso.salto';
      this.feedback(
        t(label) + ' · ' + (info.distance < 1 ? t('aviso.vuelo', { tiempo: fmt(info.time) }) : length(info.distance)),
        sideways || heavy || info.loss > 0.17 ? 'bad' : 'good'
      );
    }
    // Un parcial solo dice algo frente a una bajada anterior.
    const reference = s.competition?.rival ?? this.prior;
    if (type === 'split' && info.n < 2 && reference) {
      const diff = timeGap(info.time, reference.splits[info.n]);
      this.feedback(t('aviso.parcial', { n: info.n + 1, tiempo: deltaTime(diff) }), diff > 0 ? 'bad' : 'good', 2.2);
    }
    if (type === 'practiceEnd') {
      this.audio.update(null);
      this.practiceResult = info;
      this.dialog.show('practiceEnd');
      this.brakeAfter(s);
      this.dirty = true;
    }
    if (type === 'finish') {
      sharing?.finish();
      this.season.flush();
      if (this.day.active) return;
      this.finishedRun = s;
      this.ranking?.finish(s);
      this.previous = this.prior;
      this.last = info;
      this.audio.update(null);
      if (s.freeSki) this.keepSeries(s.turns.best);
      // La marca se guarda si mejora lo que se lee: una milésima no es récord.
      if (!s.freeSki && (!this.previous || hundredths(info.time) < hundredths(this.previous.time))) {
        this.records[this.recordKey] = info;
        storeData(this.recordKey, info);
      }
      if (!s.freeSki) this.splitReport = this.splitBests.finish(this.recordKey, s, info, this.previous);
      this.dialog.show('finish');
      this.noticeUnsaved();
      this.brakeAfter(s);
      this.dirty = true;
    }
  }
  // Frenar de lado y rodearlo con la cámara. Choca lo mismo que en la bajada.
  brakeAfter(s) {
    const space = this.walkways;
    const built = space ? (x, z, h) => (s.freeSki ? space.free(x, z, h) : space.fixed(x, z, h)) : null;
    this.arrival.begin(s, this.rig, built, this.stable, this.freeArea());
  }
  balance(s, edging) {
    const meter = $('#balance');
    meter.toggleAttribute('hidden', !this.technique);
    if (meter.hidden) return;
    const support = clamp(s.load * 1.35, 0, 1);
    this.pressure[0].style.transform = 'scaleX(' + support * s.pressure + ')';
    this.pressure[1].style.transform = 'scaleX(' + support * (1 - s.pressure) + ')';
    const grip = $('#grip');
    const state = supportLabel(s, edging, grip.dataset.apoyo);
    if (state !== grip.dataset.apoyo) {
      grip.dataset.apoyo = state;
      grip.textContent = t('apoyo.' + state);
    }
    meter.classList.toggle('sliding', state === 'derrape');
  }
  updateRide(dt) {
    const s = this.run,
      arrived = s.completed;
    // Terminada la bajada no queda nada que mandar. Al cerrar la meta, los
    // mandos táctiles no se quedan sobre la imagen quieta.
    (this.rideKeys ??= $('#rideKeys')).classList.toggle('retired', !!s.completed);
    // Jornada y Montaña libre no tienen la cuenta atrás de una carrera.
    // Con Auto, dejar al menos seis imágenes quietas para evaluar el coste de
    // la escena antes de soltar los esquís. En marcha se usa el dt completo.
    const prepare = this.day.active || this.mountain.active;
    this.count -= prepare && this.count > 0 && this.render.budget ? Math.min(dt, 0.095) : dt;
    const cd = $('#countdown');
    cd.toggleAttribute('hidden', s.freeSki || this.count < -0.47);
    if (!cd.hidden) this.countDown(cd);
    if (this.count <= 0 && !s.completed && dt > 0) {
      if (s.take) s.take.company = this.company;
      this.input.advance(s, Math.min(-this.count, dt), this.lastFrame);
      this.audio.update(
        s.completed ? null : s,
        this.resort.trails,
        this.state.company ? this.resort.skiers.traffic : null
      );
    }
    this.feedbackTime -= dt;
    if (this.feedbackTime <= 0) $('#feedback').toggleAttribute('hidden', true);
    // Tras la meta se dibuja la frenada, que nadie más conoce.
    const arriving = s.completed && this.arrival.run === s;
    // En la imagen en que cruza, sólo avanza lo que sobró del último paso.
    const pose = arriving
      ? this.arrival.pose(arrived ? dt : s.acc, !!this.dialog.opened)
      : s.visiblePose();
    if (arriving) {
      this.arrival.shot(this.rig, pose, dt, this.freeArea());
      // Quien baja del telesilla se aparta de donde está ahora.
      this.resort.skiers.arrivals.follow(pose);
    } else this.rig.ski(pose, dt, this.chase, this.resetCamera, this.stable);
    this.input.glance(this.rig.cam, dt);
    this.resetCamera = false;
    const ref=this.sectionReference;
    const reference = ref?.record ?? (s.drill ? this.last : s.competition?.rival ?? this.prior);
    const visible = s.competition?.rival ? s.competition.visible : this.ghostEnabled;
    const ghost =
      !s.completed && visible && reference ? ghostAt(reference.frames, pose.clock + (ref?.offset??s.drill?.clock??0)) : null;
    this.sports.render(pose, ghost, this.chase || arriving, dt);
    if (arriving && this.arrival.active) this.dirty = true;
    const speed = this.count > 0 ? 0 : pose.speed;
    showText(this.speedValue, speedParts(speed)[0]);
    // El subrayado clásico y la escala graduada tienen recorridos distintos.
    const scaleKmh = this.w > this.h ? 140 : 200;
    this.speedBar.style.transform = 'scaleX(' + clamp(kmh(speed) / scaleKmh, 0, 1) + ')';
    if (this.mountain.active) {
      this.mountain.hud();
      this.challenge.update(s, !this.mountain.lifts.hidden);
    } else if (this.day.active) this.day.hud();
    else if (s.freeSki) this.challenge.update(s);
    this.rideHint(s);
    if (s.freeSki) return;
    const comparison = $('#comparison'),
      dot = $('#rivalDot');
    dot.toggleAttribute('hidden', !ghost);
    if (ghost) dot.style.left = (100 * ghost.d) / this.course.length + '%';
    comparison.toggleAttribute('hidden', !this.refTimes || s.d < 24 || !visible);
    if (!comparison.hidden) {
      const idx = Math.floor(s.d),
        time = this.refTimes[idx] + (s.d - idx) * (this.refTimes[idx + 1] - this.refTimes[idx]);
      const delta = s.time - time;
      showText(comparison.firstElementChild, deltaTime(delta));
      const style = delta <= 0 ? 'win' : 'loss';
      if (comparison.className !== style) comparison.className = style;
    }
    showText($('#passed'), s.pass);
    showText($('#gateScore small'), '/ ' + (s.drill ? s.drill.count??1 : this.course.gates.length));
    showText($('#timer'), raceTime(pose.clock));
    $('#splitTag').toggleAttribute('hidden', !s.penalty);
    showText($('#splitTag'), '+' + s.penalty + ' s');
    const distance = pose.d / this.course.length;
    this.progress.style.transform = 'scaleX(' + distance + ')';
    this.runner.style.transform = 'translate3d(' + 100 * distance + '%,0,0)';
    this.balance(pose, s.edging);
    showText(
      $('#stageName'),
      s.drill
        ? t('carrera.practica', { tramo: this.course.def.sections[s.drill.sector]??this.course.def.title })
        : this.course.def.sections[Math.min(2, s.splitTimes.length)]
    );
    const end=s.drill?.sector!=null && s.next===s.drill.index+s.drill.count && s.drill.sector<2;
    const gate = end ? this.course.at(this.course.splits[s.drill.sector]) : this.course.gates[s.next] || this.course.finish;
    const [label, reach] = $('#nextText').children;
    showText(label, end ? t('carrera.finTramo') : gate === this.course.finish ? t('comun.meta') : t('carrera.puerta', { n: s.next + 1 }));
    showText(reach, span(Math.max(0, gate.d - s.d)));
    const p = this.rig.project(gate.x, gate.y + 1.6, gate.z);
    const arrow = $('#direction');
    // Pasada la meta ya no hay adónde ir. Sin esto, al cerrar la hoja de la
    // meta la flecha señalaba hacia atrás, a la línea recién cruzada.
    arrow.toggleAttribute('hidden', s.completed || !!(p && p.x >= 0 && p.x < this.w));
    if (!arrow.hidden) {
      const right = (gate.x - s.x) * Math.cos(s.yaw) + (gate.z - s.z) * Math.sin(s.yaw) > 0;
      arrow.style.left = right ? '83%' : '17%';
      arrow.style.rotate = right ? '' : '180deg';
    }
  }
  // Lo que deja a la vista la hoja de la meta o de la práctica, en píxeles del
  // escenario: a su derecha en una pantalla ancha y encima en un teléfono.
  // Sin hoja, nada.
  freeArea() {
    const d = this.dialog;
    if (d.opened !== 'finish' && d.opened !== 'practiceEnd') return null;
    const stage = this.stage.getBoundingClientRect(),
      r = d.panel.getBoundingClientRect();
    const { w, h } = this;
    const right = { left: clamp(r.right - stage.left, 0, w), right: w, top: 0, bottom: h },
      above = { left: 0, right: w, top: 0, bottom: clamp(r.top - stage.top, 0, h) };
    const size = (a) => (a.right - a.left) * (a.bottom - a.top);
    const best = size(right) >= size(above) ? right : above;
    return size(best) > 0.12 * w * h ? best : null;
  }
  // Un golpe por cifra, como los pitidos de la caseta de salida.
  countDown(cd) {
    const text = this.count > 0 ? String(Math.ceil(this.count)) : t('carrera.salida');
    if (cd.textContent === text) return;
    cd.textContent = text;
    cd.classList.toggle('go', this.count <= 0);
    if (this.stable || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cd.animate(
      [
        { opacity: 0.2, transform: 'scale(1.4)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 380, easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)' }
    );
  }
  // Las puertas se dibujan una vez por salida y solo cambian al cruzarlas.
  // En una práctica quedan apagadas las que no cuentan en ese intento.
  markGates() {
    const { gates, length } = this.course;
    const drill = this.run.drill;
    const from = drill?.index ?? 0;
    const to = drill ? from + (drill.count ?? 1) : gates.length;
    $('#gateMarks').replaceChildren(
      ...gates.map((g, i) => {
        const mark = document.createElement('u');
        mark.style.left = (100 * g.d) / length + '%';
        mark.className = i < from || i >= to ? 'off' : i === from ? 'next' : '';
        return mark;
      })
    );
  }
  passGate(i, ok) {
    const marks = $('#gateMarks').children;
    if (marks[i]) marks[i].className = ok ? 'ok' : 'ko';
    if (marks[i + 1] && !marks[i + 1].className) marks[i + 1].className = 'next';
  }
  rideHint(s) {
    const hint = $('#firstHint');
    const atLift = this.mountain.active && !this.mountain.lifts.hidden;
    const blocked = atLift || s.completed || (this.day.active && s.approaching);
    if (blocked || s.speed > 0.38 || s.airborne || s.brake > 0.18 || s.tuck > 0.1) this.stoppedAt = null;
    else this.stoppedAt ??= s.clock;
    const stopped = this.stoppedAt !== null && s.clock - this.stoppedAt >= 1.8;
    // En la contrarreloj, la indicación se va en cuanto el jugador gira.
    const race = !s.freeSki;
    if (race && Math.abs(this.input.current().steer) > 0.3) this.steered = true;
    const first =
      s.clock <= (s.drill ? 1.3 : 5.4) &&
      !(s.freeSki && this.showTurns && s.turns.total > 0) &&
      !(race && !s.drill && this.steered);
    const opponent = this.count > 0 && s.opponentHint;
    const hide = blocked || !(opponent || stopped || first) || this.feedbackTime > 0 || !$('#notice').hidden;
    if (hint.hidden !== hide) hint.hidden = hide;
    if (hide) return;
    let text;
    if (opponent) text = opponent;
    else if (stopped)
      text = this.input.active
        ? t('indica.paradoMando')
        : this.touch
          ? t('indica.paradoDedo')
          : t('indica.paradoTeclas');
    else if (s.drill) text = s.drill.sector!=null?t('indica.tramo', { tramo: s.drill.sector+1, n: s.drill.count }):t('indica.practica', { n: s.drill.index + 1 });
    else if (this.mountain.active)
      text = this.input.active
        ? t('indica.mandoMontana')
        : this.touch
          ? t('indica.dedoMontana')
          : t('indica.teclasMontana');
    // Una sola indicación, la del gesto. Qué hace la guía se cuenta en Tu
    // bajada, y el carril y el número de la puerta enseñan adónde ir.
    else if (s.freeSki && this.showTurns) text = this.challenge.hint();
    else if (this.input.active)
      text = t(race ? 'indica.mando' : 'indica.mandoLibre');
    else
      text = this.touch
        ? t('indica.dedo')
        : t(race ? 'indica.teclas' : 'indica.teclasLibre');
    showText(hint.firstElementChild, text);
  }
  read(p, force = false) {
    if (this.view !== 'explore' || !p) return;
    if (!force && performance.now() - this.lastRead < 52) return;
    this.lastRead = performance.now();
    const h = this.rig.pick(p.x, p.y);
    const here = !h || this.rig.mode === 'walk';
    const { x, z } = here ? this.rig.p : h;
    const y = this.dem.get(x, z),
      step = this.dem.stepAt(x, z);
    $('#sampleHeight').textContent = height(y, 1);
    $('#sampleSlope').textContent = Math.round(this.dem.slope(x, z, Math.max(2, step))) + '°';
    $('#sampleLabel').textContent = t(here ? 'explorar.bajoCamara' : 'explorar.terreno');
    $('#sampleGrid').textContent = length(step, step % 1 ? 1 : 0);
    $('#reading').title =
      'E ' + (300500 + x).toFixed(1) + '  N ' + (4715250 - z).toFixed(1) + ' · EPSG:25831';
  }
  projectLabels() {
    const rig = this.rig,
      used = [];
    const names = $('#names').checked;
    for (const { point, x, z, h, near } of this.points.slice(1)) {
      if (near) continue;
      const q = rig.project(x, this.dem.get(x, z) + 3, z);
      if (
        !q ||
        Math.hypot(rig.p.x - x, rig.p.z - z) < 95 ||
        !names ||
        this.profiles.current ||
        q.x < 66 ||
        q.x > this.w - 78 ||
        q.y < 112 ||
        q.y > this.h - 105 ||
        used.some((p) => Math.abs(p.x - q.x) < 119 && Math.abs(p.y - q.y) < 51)
      ) {
        point.hidden = true;
        continue;
      }
      let blocked = false;
      for (let i = 1; i < 34; i++) {
        const t = i / 35;
        if (
          this.dem.base(rig.p.x + (x - rig.p.x) * t, rig.p.z + (z - rig.p.z) * t) >
          rig.p.y + (h + 12 - rig.p.y) * t + 4
        ) {
          blocked = true;
          break;
        }
      }
      point.hidden = blocked;
      if (!blocked) {
        used.push(q);
        point.style.left = q.x + 'px';
        point.style.top = q.y - 15 + 'px';
      }
    }
  }
  drawMap() {
    if (this.mapSmall) return;
    const rig = this.rig,
      c = $('#mapCanvas').getContext('2d'),
      k = 492 / 8000;
    c.drawImage(this.map, 0, 0, 492, 400);
    const pos = rig.mode === 'orbit' ? rig.pivot : rig.p;
    const x = clamp(246 + pos.x * k, 13, 479),
      z = clamp(200 + pos.z * k, 13, 387);
    c.beginPath();
    for (const [x, z] of this.course.path) c.lineTo(246 + x * k, 200 + z * k);
    c.strokeStyle = 'white';
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = '#ff5028';
    c.lineWidth = 4;
    c.stroke();
    c.save();
    c.translate(x, z);
    c.rotate(rig.yaw);
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(15, 15);
    c.lineTo(0, 9);
    c.lineTo(-15, 15);
    c.closePath();
    c.lineWidth = 4;
    c.fillStyle = '#ff5128';
    c.strokeStyle = 'white';
    c.shadowColor = '#122737';
    c.shadowBlur = 15;
    c.fill();
    c.stroke();
    c.restore();
  }
  tick(now, animate = true) {
    if (animate) requestAnimationFrame(this.nextFrame);
    // Tras una carga, una foto o una pausa puede quedar pendiente un
    // refresco anterior a la reanudación. Retroceder el reloj aquí haría
    // avanzar al jugador de golpe en el siguiente intervalo.
    if (this.contextLost || now < this.lastFrame || (animate && document.hidden)) return;
    this.laterLight();
    if (animate && this.render.gpu) {
      const live =
        !this.photo.active &&
        !this.dialog.opened &&
        !(this.watch.active && this.watch.paused) &&
        !(this.replay.active && this.replay.paused) &&
        (this.journey.active
          ? !this.journey.pending && !this.journey.paused
          : this.view === 'race' ||
            this.view === 'explore' ||
            (this.view === 'day' && !!this.day.ride && !this.day.paused));
      if (!this.pacer.draw(now, live, this.render.budget)) return;
    }
    if (animate) log?.tick(now);
    const dt = Math.min((now - this.lastFrame) / 1000, this.view === 'race' ? 0.4 : 0.12);
    this.lastFrame = now;
    if (this.replay.active) return this.replay.frame(dt);
    if (this.journey.active) return this.journey.frame(dt, now);
    if (this.watch.active) return this.watch.frame(dt, now);
    if (this.photo.active) {
      if (this.dirty) this.photo.draw();
      return;
    }
    if (this.view === 'day') return this.day.frame(dt, now);
    if (this.day.active && this.run.completed && !this.dialog.opened) return this.day.finish();
    this.input.poll();
    if (this.view === 'day') return;
    this.flight?.update(dt);
    const rig = this.rig,
      racing = this.view === 'race';
    const moving =
      this.view === 'explore' &&
      this.resort.animate &&
      !document.hidden &&
      (!this.resort.cpu || now - (this.lastStationFrame || 0) >= 85);
    if (this.render.refineAt && now >= this.render.refineAt) this.dirty = true;
    if (!this.dirty) {
      if ((this.view === 'home' || this.dialog.opened) && !document.hidden) this.render.budget?.idle(dt);
      if (this.dialog.opened) return;
      if (!racing && !this.keys.size && !this.joy.x && !this.joy.z && !rig.motion) {
        if (moving) {
          this.lastStationFrame = now;
          this.state.seconds = now * 0.001;
          this.resort.move();
          this.render.render(rig.cam, this.state);
        }
        return;
      }
    }
    this.dirty = false;
    if (racing) {
      // Sólo frena la bajada en curso: si se repite antes de que acabe la
      // frenada anterior, la pausa vuelve a parar el reloj.
      const braking = this.arrival.active && this.arrival.run === this.run;
      this.updateRide(this.dialog.opened && !braking ? 0 : dt);
    } else {
      rig.update(dt, this.keys, this.joy, this.view === 'home');
      this.sports.clear?.();
      if (this.view === 'explore') {
        this.dem.request(rig.p.x, rig.p.z, rig.p.y - this.dem.get(rig.p.x, rig.p.z), this.render.quality);
        this.drawMap();
        this.projectLabels();
        this.profiles.project();
        $('#compass').style.transform = 'rotate(' + -rig.yaw / DEG + 'deg)';
        this.read(
          this.touch || this.rig.mode !== 'orbit'
            ? { x: this.w / 2, y: this.h / 2 }
            : this.cursor || { x: this.w / 2, y: this.h / 2 },
          true
        );
      } else {
        this.flight?.projectPins();
        this.flight?.project();
      }
    }
    if (racing && !this.dialog.opened) this.render.tune?.(dt, this.count > 0);
    this.lastStationFrame = now;
    this.state.seconds = racing ? this.raceSeconds : now * 0.001;
    this.resort.prepare(rig.cam, this.state);
    this.render.render(rig.cam, this.state);
    if (racing) {
      this.sports.after?.(this.input);
      if (this.showMeter && !this.dialog.opened) this.meter.update(now, this.sports.run, this.count > 0);
    }
  }
}
// Espera a que el navegador devuelva un contexto WebGL perdido. Responde
// null si no ha vuelto en el plazo.
function restoredContext(gl, wait = 5000) {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      gl.canvas.removeEventListener('webglcontextrestored', finish);
      resolve(gl.isContextLost() ? null : gl);
    };
    const timer = setTimeout(finish, wait);
    gl.canvas.addEventListener('webglcontextrestored', finish);
  });
}
async function start() {
  log?.boot('datos');
  // La carga ya se tradujo al pintarla. Lo demás sigue oculto debajo.
  translate($('#stage'));
  $('meta[name="description"]').content = t('sitio.descripcion', { pistas: circuitCount() });
  const script = $('#dataset');
  const boot = script.boot ?? {};
  const options = { ...readData('options', {}) };
  const fallback = readData('device', {});
  for (const key of ['fps', 'wind', 'haptic', 'steerRight', 'response']) options[key] ??= fallback[key];
  // En la web con clasificación, la salida de competición pone la nieve y
  // el modo de carrera y los restaura al volver. También se puede recibir
  // un enlace de pista en una copia del juego sin el módulo de red.
  const challenge = challengeFrom(location);
  if (challenge) {
    Object.assign(options, { track: challenge.id, chase: true });
    if (!globalThis.cerlerRanking) Object.assign(options, { mode: 'libre', surface: 'pista', freeSki: false });
  }
  const first = (circuitById(options.track) || DEFAULT).id;
  const pistes = script.dataset.snow && JSON.parse(script.dataset.snow);
  const pending = script.dataset.src
    ? readPack(script.dataset.src, script.pending)
    : JSON.parse(script.textContent);
  script.remove();
  // El navegador puede abrir el dispositivo gráfico mientras llegan los
  // datos. Mantener el lienzo alternativo si WebGL 2 no está disponible.
  let gl;
  if (!boot.safe && location.hash !== '#cpu') {
    try {
      gl = $('#vista').getContext('webgl2', {
        alpha: false,
        depth: false,
        antialias: false,
        desynchronized: true,
        powerPreference: 'high-performance',
      });
    } catch {
      // Cuando el navegador rechaza la apertura, usar el mismo recorrido
      // que cuando getContext devuelve null.
      gl = null;
    }
    // Sin preventDefault, el navegador no devuelve un contexto que se pierda
    // mientras llegan los datos. Three y los controles lo atienden después.
    gl?.canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  }
  const [data, snow] = await Promise.all([
    pending,
    pistes && readPack(pistes[first], script.first === first ? script.pendingSnow : null),
  ]);
  log?.mark('datosListos');
  if (pistes) {
    data.ski = { [first]: snow };
    data.pistes = pistes;
  }
  const app = new App(data, options, boot);
  await app.start(gl);
}
start().catch((e) => {
  log?.failure(e);
  console.error(e);
  failed();
});
