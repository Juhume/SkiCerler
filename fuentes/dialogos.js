import { Probador } from './probador.js';
import { previewProfile } from './perfil_pista.js';
import { sectionPanel } from './perfil_tramo.js';
import { CIRCUITS, circuitCount } from './circuitos.js';
import { raceTime, deltaTime, hundredths, timeGap } from './esqui.js';
import { LANGUAGES, LANGUAGE_NAMES, language, t } from './idioma.js';
import { distance, heightParts, length, lengthParts, number, speed, speedParts, units } from './unidades.js';
import { SNOWS } from './dinamica.js';
import { lightOptions } from './luz.js';
import { turnGoal } from './reto.js';
import { metas } from './metas.js';
import { coleccion, modelo } from './coleccion.js';
import { patin } from './patines.js';
import { MiTemporada, enlacesTemporada, noticia } from './temporada_ui.js';
const skiName=id=>modelo(id)?.name??t('practica.original');
const fmt = (n) => number(n, 1);
// Centésimas enteras, como las guardan los parciales, escritas en segundos.
const seconds = (cs) => number(cs / 100, 2);
const split = (a, i) => a[i] - (i ? a[i - 1] : 0);
// Un desplegable de preferencias, como Calidad o Cadencia.
const choiceRow = (label, mark, options, current) =>
  '<label class="lightRow">' +
  label +
  '<select ' +
  mark +
  '>' +
  options
    .map(
      ([value, text, lang]) =>
        '<option value="' +
        value +
        '"' +
        (lang ? ' lang="' + lang + '"' : '') +
        (value === current ? ' selected' : '') +
        '>' +
        text +
        '</option>'
    )
    .join('') +
  '</select></label>';

// Qué hace la ayuda, sin las cifras del ajuste. La guía también frena.
function tip(a) {
  return t('ayuda.' + a.mode + (a.freeSki ? 'Detalle' : 'Crono'));
}
const keys = (values) =>
  values
    .split(' ')
    .map((k) => '<kbd>' + k + '</kbd>')
    .join(' ');
export class Dialogs {
  constructor(app) {
    this.app = app;
    this.panel = document.getElementById('dialog');
    this.modal = document.getElementById('modal');
    this.opened = null;
    this.parents = [];
    this.icon = app.data.icons;
  }
  // Conservar los controles reales al abrir una segunda hoja. Así se
  // recuperan la puerta elegida, el desplazamiento y el foco al volver.
  showChild(name) {
    if (this.opened)
      this.parents.push({
        name: this.opened,
        nodes: [...this.panel.childNodes],
        focus: document.activeElement,
        top: this.panel.scrollTop,
        season:this.season,
      });
    this.show(name);
  }
  back() {
    const parent = this.parents.pop();
    if (!parent) return false;
    if (this.opened === 'ranking') this.app.ranking.close();
    this.season?.stop();
    this.season=parent.season;
    this.opened = parent.name;
    this.dress(parent.name);
    this.panel.replaceChildren(...parent.nodes);
    this.season?.resume();
    this.panel.scrollTop = parent.top;
    this.app.placeNotice?.();
    if (document.hasFocus()) {
      const target = this.panel.contains(parent.focus) ? parent.focus : this.panel.querySelector('.close');
      target.focus({ preventScroll: true });
    }
    // La nieve pudo terminar de llegar mientras se miraba la postal.
    if (parent.name === 'mountain') this.app.mountain.refresh();
    return true;
  }
  // La pausa y la meta dejan la bajada a la vista. El mapa tiene hoja propia.
  dress(name) {
    this.panel.classList.toggle('mountainSheet', name === 'mountain');
    this.panel.classList.toggle('lateral', ['pause', 'finish', 'practiceEnd'].includes(name));
  }
  modeChoices() {
    // Los destinos, el orden y las descripciones salen del menú real.
    // La edición incrustada, por ejemplo, no ofrece Travesía.
    return [...document.querySelectorAll('#modes button:not([hidden])')]
      .map((source) => {
        const label = source.querySelector('span').cloneNode(true);
        label.querySelectorAll('kbd, .resumeDay').forEach((el) => el.remove());
        const name = source.dataset.action;
        const current = name === this.app.currentMode;
        return (
          '<button data-destination="' +
          name +
          '" aria-pressed="' +
          current +
          '">' +
          source.querySelector('svg').outerHTML +
          '<span><b>' +
          label.textContent.trim() +
          '</b><small>' +
          (current ? t('modo.actual') : source.querySelector('small').textContent) +
          '</small></span>' +
          this.icon.Check +
          '</button>'
        );
      })
      .join('');
  }
  chooseMode(name) {
    if (this.opened !== 'modes') return;
    const submit = this.panel.querySelector('[data-action="switchMode"]');
    for (const button of this.panel.querySelectorAll('[data-destination]')) {
      const selected = button.dataset.destination === name;
      button.setAttribute('aria-pressed', String(selected));
      if (selected)
        submit.textContent =
          name === this.app.currentMode
            ? t(this.parents.at(-1).name === 'pause' ? 'modo.volverPausa' : 'pausa.resultado')
            : name === 'mountain'
              ? t('modo.abrirMontana')
              : t('modo.ir', { modo: button.querySelector('b').textContent });
    }
  }
  // La ayuda marcada en la pausa.
  get assist() {
    if (this.opened === 'pause') return this.panel.querySelector('[data-difficulty].chosen')?.dataset.difficulty;
  }
  choose(kind, value) {
    const a = this.app;
    if (this.opened === 'records') {
      const { mode, surface } = this.category;
      this.category = a.category(kind === 'difficulty' ? value : mode, kind === 'snow' ? value : surface);
      this.show('records');
      this.panel.querySelector('[data-' + kind + '="' + value + '"]')?.focus({ preventScroll: true });
      return;
    }
    if (kind === 'difficulty') {
      // La marca de una contrarreloj es de la ayuda con la que se salió. Cambiarla
      // en la pausa espera a la próxima salida, y Continuar conserva la bajada.
      if (this.opened !== 'pause') a.mode = value;
      else if (a.run.freeSki) a.switchAssist(value);
    }
    if (kind === 'snow') a.surface = value;
    if (kind === 'camera') {
      a.chase = value === 'chase';
      a.preloadStart();
      a.resetCamera = a.dirty = true;
    }
    a.saveOptions();
    for (const button of this.panel.querySelectorAll('[data-' + kind + ']')) {
      const selected = button.dataset[kind] === value;
      button.classList.toggle('chosen', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
    const again = kind === 'difficulty' && this.panel.querySelector('.assistAgain');
    if (again) {
      again.hidden = value === a.mode;
      again.scrollIntoView({ block: 'nearest' });
    }
    if (this.opened === 'settings') {
      if (kind === 'difficulty') this.panel.querySelector('#guideTip').textContent = tip(a);
      if (kind === 'snow') this.panel.querySelector('#snowTip').textContent = SNOWS[value].detail + '.';
    }
  }
  show(name) {
    // Abrir un panel cancela una salida que aún espera la nieve. Una
    // descarga tardía no debe arrancar la bajada al cerrar el panel.
    const day = this.app.day;
    if (day?.pending) day.select(day.selected);
    if (!this.opened) this.opener = document.activeElement;
    this.season?.stop();
    this.season=null;
    this.app.season?.flush();
    this.releaseWardrobe();
    if (name === 'wardrobe') {
      // Quitar la forma de la hoja anterior. Abierto tras una pausa o una
      // meta, el probador heredaba `lateral` y quedaba pegado a la esquina.
      this.dress(name);
      this.wardrobe = new Probador(this);
      return;
    }
    const a = this.app,
      i = this.icon;
    if (name === 'records' && this.opened !== 'records') this.category = a.category(a.mode, a.surface);
    const selection = name === 'records' ? this.category : a;
    const btn = (act, t, icon = '', kind = 'secondary') =>
      '<button class="' + kind + '" data-action="' + act + '">' + (i[icon] || '') + t + '</button>';
    const row = (left, right) =>
      '<div class="helpRow"><span>' + left + '</span><span>' + right + '</span></div>';
    const setting = (act, t, value) =>
      '<label>' +
      t +
      '<input type="checkbox" data-toggle="' +
      act +
      '" ' +
      (value ? 'checked' : '') +
      '></label>';
    const choice = (values, v, kind) =>
      '<div class="choice">' +
      values
        .map(
          ([id, text]) =>
            '<button class="' +
            (v === id ? 'chosen' : '') +
            '" aria-pressed="' +
            (v === id) +
            '" data-' +
            kind +
            '="' +
            id +
            '">' +
            text +
            '</button>'
        )
        .join('') +
      '</div>';
    const camera = choice(
      [
        ['pov', t('camara.primera')],
        ['chase', t('camara.seguimiento')],
      ],
      a.chase ? 'chase' : 'pov',
      'camera'
    );
    const session = choice(
      [
        ['race', t('bajada.crono')],
        ['free', t('bajada.libre')],
      ],
      a.freeSki ? 'free' : 'race',
      'session'
    );
    const difficulty = choice(
      [
        ['guia', t('ayuda.guia')],
        ['libre', t('ayuda.libre')],
      ],
      selection.mode,
      'difficulty'
    );
    const snow = choice(
      Object.entries(SNOWS).map(([id, obj]) => [id, obj.name]),
      selection.surface,
      'snow'
    );
    const condition = SNOWS[a.surface];
    const preferences = () => {
      const vibration = a.input.actuator?.playEffect || a.vibration;
      // Automática dice con qué nivel se esquía cuando no es Alta. Antes de
      // la primera bajada vale el que midió el vuelo de portada.
      const budget = a.render.budget;
      const level = budget && (budget.fresh ? budget.initial : budget.active).quality;
      const qualityName = (o) =>
        o.value === 'auto' && level && level !== 'alta'
          ? o.textContent + ' · ' + document.querySelector('#quality option[value="' + level + '"]').textContent
          : o.textContent;
      return (
        '<label class="lightRow">' +
        t('luz.titulo') +
        '<select data-light class="lightChoice" aria-label="' +
        t('luz.titulo') +
        '">' +
        lightOptions(a.lighting) +
        '</select></label>' +
        '<label class="lightRow">' +
        t('opcion.calidad') +
        '<select data-quality>' +
        Array.from(
          document.querySelector('#quality').options,
          (o) =>
            '<option value="' +
            o.value +
            '"' +
            (o.value === a.quality ? ' selected' : '') +
            '>' +
            qualityName(o) +
            '</option>'
        ).join('') +
        '</select></label>' +
        (a.render.gpu
          ? choiceRow(
              t('opcion.cadencia'),
              'data-fps',
              [
                ['auto', t('opcion.automatica')],
                ['30', t('opcion.fps30')],
                ['60', t('opcion.fps60')],
                ['nativa', t('opcion.fpsNativa')],
              ],
              a.pacer.mode
            )
          : '') +
        // El idioma recarga la página: sólo se elige en la portada, sin nada
        // en curso. Cada idioma se nombra en el suyo. Las unidades se cambian
        // en el acto y están también en la pausa y en la Jornada.
        (a.view === 'home'
          ? choiceRow(
              t('comun.idioma'),
              'data-lang',
              LANGUAGES.map((code) => [code, LANGUAGE_NAMES[code], code]),
              language()
            )
          : '') +
        choiceRow(
          t('comun.unidades'),
          'data-units',
          [
            ['metrico', t('comun.metricas')],
            ['imperial', t('comun.imperiales')],
          ],
          units()
        ) +
        (a.touch
          ? choiceRow(
              t('opcion.giro'),
              'data-response',
              [
                ['suave', t('opcion.giroSuave')],
                ['normal', t('opcion.giroNormal')],
                ['rapida', t('opcion.giroRapido')],
              ],
              a.response
            ) + setting('steerRight', t('opcion.flechas'), a.steerRight)
          : '') +
        setting(
          'telemetry',
          t(a.touch ? 'opcion.medidor' : 'opcion.medidorTecla'),
          a.showMeter
        ) +
        setting('stable', t('opcion.estable'), a.stable) +
        (a.render.gpu ? setting('wind', t('opcion.ventisca'), a.render.windEnabled) : '') +
        (a.freeSki
          ? setting('company', t('opcion.gente'), a.company)
          : setting('technique', t('opcion.apoyo'), a.technique)) +
        (a.freeSki ? setting('turns', t('opcion.virajes'), a.showTurns) : '') +
        setting('sound', t('comun.sonido'), a.audio.enabled) +
        (a.freeSki
          ? ''
          : (name === 'pause' && a.run?.competition?.rival
              ? setting('rival', t('tabla.verRival', { alias: a.run.competition.rival.alias }), a.run.competition.visible)
              : setting(
                  'ghost',
                  t(a.run?.drill && name === 'pause' && !a.sectionReference?.personal ? 'opcion.fantasmaPractica' : 'opcion.fantasma'),
                  a.ghostEnabled
                )) + setting('line', t('opcion.linea'), a.guide)) +
        (vibration ? setting('vibration', t('opcion.mando'), a.vibration) : '') +
        (a.touch && navigator.vibrate ? setting('haptic', t('opcion.vibrar'), a.haptic) : '')
      );
    };
    const iconButton = (text, action) =>
      '<button data-action="' + action + '" class="smallLink">' + text + i.ChevronRight + '</button>';
    const license = (text) =>
      '<a href="https://creativecommons.org/licenses/by/4.0/deed.' +
      language() +
      '" target="_blank" rel="noopener">' +
      text +
      '</a>';
    const course = a.course.def;
    // Un capítulo por situación. Se abre el del modo en el que estás.
    const chapter = (id, text, body) =>
      '<details class="prefs" name="ayuda"' +
      (id === here ? ' open' : '') +
      '><summary>' +
      text +
      '</summary><div>' +
      body +
      '</div></details>';
    const here = a.mountain?.active
      ? 'mountain'
      : a.view === 'day' || a.day?.active
        ? 'day'
        : a.view === 'explore'
          ? 'explore'
          : 'ride';
    const paragraphs = (...ids) => ids.map((id) => '<p>' + t(id) + '</p>').join('');
    // Lo mismo que carga el salto absorbe una rasante, y lo que agacha o
    // frena en la nieve inclina el cuerpo en el aire.
    const airRows = (jump, up, down) =>
      row(t('ayudas.absorber'), t('ayudas.conCarga', { jump })) +
      row(t('ayudas.aire'), t('ayudas.conCuerpo', { up, down }));
    const controlBlocks = () =>
      a.touch
        ? chapter(
            'ride',
            t('ayudas.pista'),
            row(t('ayudas.girar'), t('ayudas.conFlechas')) +
              row(t('ayudas.poco'), t('ayudas.conDeslizar')) +
              row(t('ayudas.agacharseFrenar'), t('ayudas.conBotones')) +
              row(t('ayudas.saltar'), t('ayudas.conSalto')) +
              airRows(t('carrera.salto'), t('carrera.impulso'), t('carrera.freno')) +
              row(t('ayudas.mirar'), t('ayudas.conOtroDedo'))
          ) +
          chapter(
            'mountain',
            t('modo.montana'),
            row(t('ayudas.mapa'), t('ayudas.conNombre')) +
              row(t('ayudas.telesilla'), t('ayudas.conSubir'))
          ) +
          chapter(
            'day',
            t('modo.jornada'),
            row(t('ayudas.ramal'), t('ayudas.conCruce')) +
              row(t('ayudas.mirarSilla'), t('ayudas.conDedo')) +
              row(t('ayudas.velocidad'), t('ayudas.conVeces'))
          ) +
          chapter(
            'explore',
            t('modo.explorar'),
            row(t('ayudas.moverCamara'), t('ayudas.conDedo')) +
              row(t('ayudas.acercar'), t('ayudas.conDosDedos')) +
              row(t('ayudas.caminar'), t('ayudas.conPalanca'))
          )
        : chapter(
            'ride',
            t('ayudas.pista'),
            row(t('ayudas.girar'), t('ayudas.dosFormas', { a: keys('← →'), b: keys('A D') })) +
              row(t('ayudas.frenar'), t('ayudas.dosFormas', { a: keys('↓'), b: keys('S') })) +
              row(t('ayudas.bastones'), t('ayudas.dosFormas', { a: keys('↑'), b: keys('W') })) +
              row(t('ayudas.saltar'), t('ayudas.conEspacio', { tecla: keys(t('tecla.espacio')) })) +
              airRows(keys(t('tecla.espacio')), keys('↑'), keys('↓')) +
              row(t('ayudas.dosificar'), t('ayudas.conMayus', { tecla: keys(t('tecla.mayus')) })) +
              row(t('ayudas.camara'), keys('C')) +
              row(t('ayudas.pausa'), keys('Esc')) +
              row(t('ayudas.volverPista'), keys('F')) +
              row(t('ayudas.reiniciar'), keys('R'))
          ) +
          chapter(
            'pad',
            t('ayudas.raton'),
            row(t('ayudas.gradual'), t('ayudas.conArrastrar')) +
              row(t('ayudas.girar'), t('ayudas.conPalanca')) +
              row(t('ayudas.frenar'), 'LT') +
              row(t('ayudas.agacharse'), 'RT') +
              row(t('ayudas.saltar'), 'A') +
              airRows('A', 'RT', 'LT') +
              row(t('ayudas.camara'), 'X') +
              row(t('ayudas.pausa'), t('ayudas.conMenu'))
          ) +
          chapter(
            'mountain',
            t('modo.montana'),
            row(t('ayudas.entrarMapa'), keys('B')) +
              row(t('ayudas.subir'), t('ayudas.dosFormas', { a: keys('E'), b: 'LB, RB' })) +
              row(t('ayudas.camaraSilla'), t('ayudas.dosFormas', { a: keys('C'), b: 'X' })) +
              row(t('ayudas.velocidadSilla'), t('ayudas.dosFormas', { a: keys('F'), b: 'RB' })) +
              row(t('ayudas.llegada'), t('ayudas.dosFormas', { a: keys('Enter'), b: 'Y' })) +
              row(t('ayudas.base'), t('ayudas.conMandoB'))
          ) +
          chapter(
            'day',
            t('modo.jornada'),
            row(t('ayudas.resumen'), keys('J')) +
              row(t('ayudas.elegirSalida'), keys('↑ ↓')) +
              row(t('ayudas.salir'), keys('Enter')) +
              row(t('ayudas.plano'), keys('F')) +
              row(t('ayudas.cruce'), t('ayudas.dosFormas', { a: keys('Q E'), b: 'LB, RB' })) +
              row(t('ayudas.sillaPausa'), keys('C P')) +
              row(t('ayudas.acelerar'), keys('F Enter'))
          ) +
          chapter(
            'explore',
            t('modo.explorar'),
            row(t('ayudas.vistas'), keys('1 2 3')) +
              row(t('ayudas.moverse'), keys('W A S D')) +
              row(t('ayudas.correr'), keys(t('tecla.mayus'))) +
              row(t('ayudas.altura'), keys('E Q')) +
              row(t('ayudas.girarAcercar'), t('ayudas.conRueda')) +
              row(t('ayudas.desplazar'), t('ayudas.conDerecho')) +
              row(t('ayudas.punto'), t('ayudas.conDoble')) +
              row(t('ayudas.capas'), keys('H L')) +
              row(t('ayudas.seguir'), t('ayudas.conLugares')) +
              row(t('ayudas.pausarSeguir'), keys('P Esc'))
          );
    let title = '',
      content = '',
      eyebrow = '',
      headerAction = '',
      close = 'dismiss';
    // La meta no lo necesita: abajo ofrece Cambiar pista y Volver al inicio.
    if (['pause', 'practiceEnd'].includes(name))
      headerAction =
        '<button class="modeShortcut" data-action="modes" aria-label="' +
        t('modo.modos') +
        '">' +
        t('pausa.modos') +
        i.ChevronRight +
        '</button>';
    if (name === 'modes') {
      title = t('modo.modos');
      content =
        '<div id="modeChoices" role="group" aria-label="' +
        t('modo.elegir') +
        '">' +
        this.modeChoices() +
        '</div>' +
        (this.opened === 'pause'
          ? '<p>' + t(a.day.active ? 'modo.terminaJornada' : 'modo.termina') + '</p>'
          : '') +
        btn('switchMode', t('modo.volver'), '', 'primary');
    }
    if (name === 'mountain') {
      eyebrow = t('mapa.sinAyudas');
      title = t('modo.montana');
      headerAction = a.mountain.orientation();
      if (a.mountain.card) headerAction += btn('mountainCard', t('postal.boton'), 'Image', 'cardButton');
      content = a.mountain.panel();
    }
    if (name === 'trailProfile') {
      eyebrow = t('corte.titulo');
      title = a.mountain.point.trail.name;
      content = sectionPanel();
    }
    if (name === 'valleyCard') {
      const card = a.mountain.card;
      title = t('postal.valle');
      eyebrow = 'Gallinero · El Molino';
      content =
        '<canvas id="valleyCard" width="1080" height="1350" role="img" aria-label="' +
        t('postal.valleVoz', { metros: Math.round(card.meters), tiempo: raceTime(card.passages.at(-1).clock) }) +
        '"></canvas>' +
        (a.data.frame ? '' : btn('mountainSave', t('comun.descargar'), 'Download', 'primary')) +
        btn('dismiss', t('postal.volverMapa'), 'ArrowLeft');
    }
    if (name === 'daySettings') {
      title = t('jornada.ajustes');
      eyebrow = t('modo.jornadaTitulo');
      content =
        '<h3>' + t('jornada.ayudas') + '</h3>' +
        difficulty +
        '<p>' + t('jornada.cruces') + '</p>' +
        a.challenge.coaching(a.day.goal) +
        '<h3>' + t('nieve.titulo') + '</h3>' +
        snow +
        '<h3>' + t('camara.titulo') + '</h3>' +
        camera +
        preferences() +
        btn('dismiss', t('comun.listo'), 'Check', 'primary');
    }
    if (name === 'dayLog') {
      title = t('jornada.mia');
      if (a.day.log.descents) headerAction = btn('dayCard', t('postal.boton'), 'Image', 'cardButton');
      eyebrow = a.day.network.stops[a.day.log.stop];
      content =
        a.day.summary() +
        btn('dismiss', t('jornada.continuar'), 'Play', 'primary') +
        btn('home', t('jornada.guardarSalir'), 'Home') +
        (a.day.log.entries.length ? btn('dayConfirm', t('jornada.terminar'), 'FlagTriangleRight') : '');
    }
    if (name === 'dayCard') {
      const log = a.day.log;
      title = t('jornada.postal');
      eyebrow = t('modo.jornadaTitulo');
      close = 'dayLog';
      content =
        '<canvas id="dayPostcard" role="img" width="1600" height="1000" aria-label="' +
        t('jornada.postalVoz', {
          salida: log.network.stops[log.start],
          llegada: log.network.stops[log.stop],
          bajadas: log.descents,
          subidas: log.lifts,
        }) +
        '"></canvas>' +
        '<p>' + t('jornada.postalNota') + '</p>' +
        (a.data.frame ? '' : btn('dayDownload', t('comun.descargar'), 'Download', 'primary')) +
        btn('dayLog', t('jornada.volverResumen'), 'ArrowLeft');
    }
    if (name === 'dayConfirm') {
      title = t('jornada.terminarTitulo');
      eyebrow = t('modo.jornadaTitulo');
      content =
        '<p>' + t('jornada.terminarAviso') + '</p>' +
        btn('dismiss', t('comun.seguirEsquiando'), 'Play', 'primary') +
        btn('dayFresh', t('jornada.terminarBase'), 'RotateCcw');
    }
    if (name === 'dayMap') {
      title = t('jornada.plano');
      eyebrow = a.day.network.stops[a.day.log.stop] + ' · ' + a.day.network.stops[a.day.selected.to];
      headerAction =
        '<button id="dayZoom" class="round" aria-pressed="false" aria-label="' + t('jornada.ampliarPlano') + '" aria-controls="dayWindow">' +
        i.ZoomIn +
        i.ZoomOut +
        '</button>';
      content =
        '<div id="dayWindow" role="region" aria-label="' +
        t('jornada.planoPistas') +
        '" tabindex="-1"><canvas id="dayWide" width="1152" height="936" aria-label="' +
        t('jornada.planoVoz', { lugar: a.day.network.stops[a.day.selected.to] }) +
        '"></canvas></div>' +
        '<div id="dayLegend"><span>' + t('jornada.seleccion') + '</span><span>' + t('jornada.recorrido') +
        '</span><span>' + t('comun.telesilla') + '</span></div>' +
        a.day.wayHome() +
        '<p>' + t('jornada.planoNota') + '</p>' +
        btn('dismiss', t('jornada.volverNieve'), 'ArrowLeft', 'primary');
    }
    if (name === 'courses') {
      title = t('pista.elige');
      eyebrow = t('comun.pirineo');
      content =
        '<div class="courseList">' +
        CIRCUITS.map((c) => {
          const profile = a.data.profiles[c.id];
          const dist = distance(profile.distance);
          const drop = heightParts((profile.points[0] - profile.points.at(-1)) * 0.1).join(' ');
          const active = course.id === c.id;
          const color = c.color;
          const best = a.records[a.recordName(c)];
          return (
            '<button class="courseOption" data-circuit="' +
            c.id +
            '" aria-pressed="' +
            active +
            '">' +
            '<span class="raceName"><span class="red" style="background:' +
            color +
            '"></span>' +
            c.name +
            '<small>' +
            c.level +
            '</small></span><span class="raceSkill">' +
            c.skill +
            '</span>' +
            '<small class="raceNumbers">' +
            t(a.freeSki ? 'pista.cifrasLibre' : 'pista.cifras', {
              distancia: dist,
              desnivel: drop,
              n: c.gates.length,
            }) +
            '</small>' +
            (best && !a.freeSki
              ? '<small class="raceScore">' +
                i.Timer +
                raceTime(best.time) +
                (best.penalty === 0 ? ' · ' + t('pista.limpia') : '') +
                '</small>'
              : '') +
            (active ? i.Check : i.ChevronRight) +
            previewProfile(profile) +
            '</button>'
          );
        }).join('') +
        '</div><p class="fine">' +
        t(a.freeSki ? 'pista.notaLibre' : 'pista.notaCrono') +
        '</p>';
    }
    if (name === 'settings') {
      title = t('bajada.titulo');
      eyebrow = course.name;
      content =
        '<div class="runSetup"><div>' +
        session +
        (a.freeSki ? '<p class="detail">' + t('bajada.sinReloj') + '</p>' : '') +
        '<h3>' +
        t('ayuda.titulo') +
        '</h3>' +
        difficulty +
        '<p class="detail" id="guideTip">' +
        tip(a) +
        '</p></div><div><h3>' +
        t('nieve.titulo') +
        '</h3>' +
        snow +
        '<p class="detail" id="snowTip">' +
        condition.detail +
        '.</p><h3>' +
        t('camara.titulo') +
        '</h3>' +
        camera +
        '</div></div><details class="prefs"><summary>' +
        t('bajada.opciones') +
        '</summary>' +
        preferences() +
        '</details>' +
        // La banda que lleva Esquiar tapa lo que pasa por debajo hasta el borde.
        '<div class="runGo">' +
        btn('play', t('comun.esquiar'), 'Play', 'primary') +
        '</div>';
    }
    if (name === 'season') {
      title=t('portada.temporada');
      headerAction='<div class="sTabs" role="group" aria-label="'+title+'"><button data-sview="goals">'+i.Medal+t('temporada.retos')+'</button><button data-sview="map">'+i.Map+t('temporada.mapa')+'</button></div>';
      content='<div id="seasonBody"></div>';
    }
    if (name === 'ranking') {
      title = t('tabla.titulo');
      content = '<div id="rankingBody"></div>';
    }
    if (name === 'records') {
      title = t('marcas.titulo');
      eyebrow = t('marcas.donde', { pista: course.name });
      content = (a.ranking ? btn('ranking', t('tabla.mundial'), 'Trophy', 'rankLink') : '') +
        enlacesTemporada(a) + difficulty + snow;
      const { record: best, turns, priors, earlier, rolling, legacy: previous } = this.category;
      const series = !a.day.active && a.showTurns && turns >= 2;
      const replay = series && a.freeSki;
      if (series)
        content +=
          '<h3>' +
          t('bajada.libre') +
          '</h3><p>' +
          t('marcas.serie', { n: turns, meta: turnGoal(turns) }) +
          '</p>' +
          (replay ? btn('play', t('marcas.superar'), 'Play', 'primary') : '') +
          '<h3>' +
          t('bajada.crono') +
          '</h3>';
      if (best) {
        content +=
          '<div class="bigTime">' +
          raceTime(best.time) +
          '</div>' +
          this.stats(best) +
          this.splits(best, null) +
          setting('ghost', t('opcion.fantasma'), a.ghostEnabled);
      } else
        content += '<p>' + t('marcas.vacia', { pista: course.name }) + '</p>';
      if (priors.length)
        content +=
          '<p class="fine">' +
          t('marcas.fisica', { tiempos: priors.map((time) => raceTime(time)).join(' · ') }) +
          '</p>';
      if (Number.isFinite(earlier))
        content += '<p class="fine">' + t('marcas.giros', { tiempo: raceTime(earlier) }) + '</p>';
      if (Number.isFinite(rolling))
        content += '<p class="fine">' + t('marcas.lanzada', { tiempo: raceTime(rolling) }) + '</p>';
      if (Number.isFinite(previous))
        content += '<p class="fine">' + t('marcas.version', { tiempo: raceTime(previous) }) + '</p>';
      content += btn('compete', t('marcas.competir'), 'Play', replay ? '' : 'primary');
    }
    if (name === 'help') {
      title = t('ayudas.titulo');
      content =
        controlBlocks() +
        chapter(
          'feel',
          t('ayudas.sentir'),
          paragraphs('ayudas.sentir1', 'ayudas.sentir2') +
            '<p>' +
            t(
              'ayudas.sentir3',
              a.touch
                ? { up: t('carrera.impulso'), down: t('carrera.freno') }
                : { up: keys('↑'), down: keys('↓') }
            ) +
            '</p>' +
            paragraphs('ayudas.sentir4')
        ) +
        chapter(
          'more',
          t('ayudas.modos'),
          paragraphs(
            'ayudas.modos1',
            a.data.frame ? 'ayudas.modos2Corta' : 'ayudas.modos2',
            'ayudas.modos3',
            'ayudas.modos4',
            'ayudas.modos5',
            'ayudas.modos6'
          )
        ) +
        iconButton(t('ayudas.sobre'), 'about');
    }
    if (name === 'about') {
      title = t('sobre.titulo');
      eyebrow = t('sobre.lugar');
      content =
        '<p><strong>' +
        t('sobre.independiente') +
        '</strong></p>' +
        paragraphs('sobre.modelo') +
        '<p>' +
        (a.data.mini
          ? t('sobre.ligera', { pistas: circuitCount() })
          : a.dem?.detailed
            ? t('sobre.detallada')
            : a.loadingTerrain
              ? t('sobre.cargando')
              : t('sobre.inicial')) +
        ' ' +
        t('sobre.fondo') +
        '</p>' +
        paragraphs('sobre.estimado', 'sobre.interpretacion') +
        '<p class="fine">' +
        t('sobre.motor', { motor: a.render.mode }) +
        '</p>' +
        (globalThis.cerlerObserva?.open
          ? btn('observacion', 'Diagnóstico de esta sesión', 'ChartNoAxesColumn')
          : '') +
        '<div id="statSetting"></div><h3>' +
        t('sobre.fuentes') +
        '</h3><p class="fine"><a href="https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm" target="_blank" rel="noopener">' +
        a.data.credit +
        '</a> · ' +
        license(t('sobre.licencia')) +
        '</p>' +
        '<p class="fine"><a href="https://www.openstreetmap.org/copyright/' +
        language() +
        '" target="_blank" rel="noopener">' +
        t('sobre.osm') +
        '</a>. ' +
        t('sobre.osmFecha') +
        '</p>' +
        '<p class="fine"><a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">' +
        t('sobre.arbolado') +
        '</a> · Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2). Source imagery for CHM © 2016 Vantor. Accessed 27 December 2026. ' +
        t('sobre.arboladoAdaptado') +
        ' ' +
        license('CC BY 4.0') +
        '.</p>' +
        '<p class="fine"><a href="https://pnoa.ign.es/pnoa-lidar/productos-a-descarga" target="_blank" rel="noopener">' +
        t('sobre.valles') +
        ' · Obra derivada del servicio WCS MDT del IGN · Elevacion25830_5 · CC BY 4.0 scne.es</a></p>' +
        '<p class="fine"><a href="https://registry.opendata.aws/copernicus-dem/" target="_blank" rel="noopener">' +
        t('sobre.horizonte') +
        '</a> · ' +
        a.data.cop +
        '</p>' +
        '<p class="fine"><a href="https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura" target="_blank" rel="noopener">Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es</a>. ' +
        t('sobre.vuelo') +
        '</p>' +
        '<p class="fine"><a href="https://pnoa.ign.es/pnoa-imagen/ortofotos-pnoa-maxima-actualidad" target="_blank" rel="noopener">Obra derivada de Ortofoto-PNOA Máxima Actualidad CC-BY 4.0 scne.es</a>. ' +
        t('sobre.color') +
        '</p>' +
        '<p class="fine">© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. <a href="https://doi.org/10.5281/zenodo.7254221" target="_blank" rel="noopener">Zanaga et al. (2022), ESA WorldCover 10 m 2021 v200</a>. ' +
        t('sobre.coberturas') +
        ' ' +
        license('CC BY 4.0') +
        '.</p>' +
        '<p class="fine">' +
        t('sobre.sol') +
        ' <a href="https://gml.noaa.gov/grad/solcalc/solareqns.PDF" target="_blank" rel="noopener">' +
        t('sobre.noaa') +
        '</a>. ' +
        t('sobre.texturas', {
          fuente: '<a href="https://polyhaven.com/license" target="_blank" rel="noopener">Poly Haven · CC0</a>'
        }) +
        '</p>' +
        '<p class="fine">Three.js · fflate · Lucide · Inter Tight · Barlow Condensed · IBM Plex Mono.</p>';
    }
    if (name === 'pause') {
      // En Montaña no hay guía y una práctica repite la ayuda de su bajada.
      const assisted = !a.mountain?.active && !a.run.drill;
      const setting = (name, options) => '<div class="setting"><h3>' + t(name) + '</h3>' + options + '</div>';
      title = t('pausa.titulo');
      eyebrow =
        course.name +
        (a.run.drill ? ' · ' + t('pausa.practica') : '') +
        ' · ' +
        a.run.condition.name +
        ' · ' +
        (a.mountain?.active ? t('ayuda.libre') : a.run.freeSki ? t('bajada.libre') : raceTime(a.run.time));
      close = 'resume';
      content =
        '<div class="pauseBody"><div class="quickOptions"><div class="pauseActions">' +
        btn('resume', t('pausa.continuar'), 'Play', 'primary') +
        btn('restart', t(a.run.drill?.sector!=null?'pausa.repetirTramo':a.run.drill ? 'pausa.repetirGiro' : 'pausa.reiniciar'), 'RotateCcw') +
        (a.run.drill
          ? btn('summary', t('pausa.resultado'), 'Trophy')
          : btn(
              'recover',
              t(a.mountain?.active ? 'pausa.retroceder' : a.run.freeSki ? 'pausa.pista' : 'pausa.pistaPena'),
              'Navigation2'
            )) +
        (a.mountain?.active ? btn('mountain', t('pausa.mapa'), 'MountainSnow') : '') +
        (a.day.active ? btn('dayReturn', t('pausa.salida'), 'MapPin') : '') +
        btn('photo', t('pausa.foto'), 'Camera') +
        btn('wardrobe', t('pausa.vestuario'), 'Shirt') +
        btn('season', t('pausa.temporada'), 'Medal') +
        btn('help', t('pausa.controles'), 'CircleHelp') +
        btn('home', t('pausa.inicio'), 'Home') +
        '</div>' +
        (a.day.active
          ? '<p>' + t('pausa.jornada') + '</p>'
          : '') +
        '</div><div class="rideOptions">' +
        (assisted
          ? setting('ayuda.titulo', difficulty) +
            (a.run.freeSki
              ? ''
              : '<div class="assistAgain" hidden>' +
                btn('restart', t(a.run.recording ? 'tabla.conGuia' :
                  a.mode === 'guia' ? 'pausa.reiniciarLibre' : 'pausa.reiniciarGuia'), 'RotateCcw') +
                '</div>')
          : '') +
        setting('camara.titulo', camera) +
        preferences() +
        '<p>' +
        t(a.touch ? 'pausa.dedo' : 'pausa.teclas') +
        '</p>' +
        (a.freeSki ? a.challenge.coaching() : '') +
        '</div></div>';
    }
    if (name==='practiceEnd' && a.run.drill.sector!=null) {
      const {success,clock,speed:exit,missed}=a.practiceResult;
      const {drill,ski,pass}=a.run;
      const {record,time,personal}=a.sectionReference;
      const delta=(Math.round(clock*100)-Math.round(time*100))/100;
      eyebrow=course.title+' · '+t('practica.tramo',{n:drill.sector+1})+' · '+course.sections[drill.sector];
      title=success?t(delta<0?'practica.tramoMejorado':'practica.tramoCompletado'):missed!=null?t('practica.puertaPerdida',{n:missed+1}):t('practica.fuera');
      close='summary';
      const info=success?
        '<div class="bigTime">'+raceTime(clock)+'</div><p>'+
        t(personal?'practica.frenteMarca':'practica.frenteOriginal',{
          diferencia:delta===0?t('practica.mismoTiempo'):deltaTime(delta),esquis:skiName(record.skis),tiempo:raceTime(time)
        }).replace('<strong>','<strong class="'+(delta<0?'positive':delta>0?'negative':'')+'">')+'</p>':
        '<p>'+t('practica.puertas',{hechas:pass,n:drill.count})+' '+t(missed!=null?'practica.anticipa':'practica.frena')+'</p>';
      const options=[...coleccion.map(c=>c.design),''].map(id=>'<option value="'+id+'" '+(ski.id===id?'selected':'')+'>'+skiName(id)+' · '+patin(id).title+'</option>').join('');
      content=info+
        '<p class="fine">'+t(success?'practica.entradaSalida':'practica.entrada',{
          esquis:skiName(ski.id),entrada:speed(drill.motion.speed),salida:speed(exit)
        })+'</p>'+
        '<label class="trialSkis">'+t('practica.esquis')+'<select id="trialPair">'+options+'</select></label>'+
        btn('restart',t('pausa.repetirTramo'),'RotateCcw','primary')+
        btn('play',a.finishedRun?.competition ? t('tabla.volver') : t('practica.completaCon',{esquis:skiName(a.kit.skis)}),'Play')+
        btn('summary',t('practica.resultado'),'Trophy')+
        '<p class="fine">'+t('practica.conserva')+'</p>';
    } else if (name === 'practiceEnd') {
      const res = a.practiceResult,
        run = a.run,
        idx = run.drill.index;
      const gate = a.course.gates[idx];
      const prev = a.finishedRun.outcomes[idx];
      eyebrow = t('practica.puerta', { pista: course.title, n: idx + 1 });
      title = t(res.success ? 'practica.superada' : 'practica.otraLinea');
      close = 'summary';
      let note = t('practica.mismaEntrada');
      if (res.gap != null) {
        const edge = Math.abs(res.gap) - gate.r;
        note = res.success
          ? t('practica.centro', { distancia: length(Math.abs(res.gap)), velocidad: speed(res.speed) })
          : t(res.gap < 0 ? 'practica.porIzquierda' : 'practica.porDerecha', { distancia: length(edge) });
        if (res.success && !prev.ok) note += ' ' + t('practica.costaba');
      }
      content =
        '<p>' +
        note +
        '</p><p class="fine">' +
        t('practica.intentos', { velocidad: speed(run.drill.motion.speed) }) +
        '</p>' +
        btn('restart', t('pausa.repetirGiro'), 'RotateCcw', 'primary') +
        btn('play', t(a.finishedRun?.competition ? 'tabla.volver' : 'practica.completa'), 'Play') +
        btn('summary', t('practica.resultado'), 'Trophy');
    }
    if (name === 'finish' && a.run.freeSki) {
      const prof = a.data.profiles[course.id];
      const drop = (prof.points[0] - prof.points.at(-1)) * 0.1;
      const { best } = a.run.turns;
      const series =
        best > 1
          ? t(
              best > a.challenge.previous && a.challenge.previous > 1
                ? 'metalibre.serieNueva'
                : 'metalibre.serie',
              { n: best }
            )
          : t('metalibre.como');
      eyebrow = t('bajada.libre') + ' · ' + condition.name;
      title = t('metalibre.completada', { pista: course.title });
      const figure = (value, unit, label) =>
        '<div><dt>' + label + '</dt><dd>' + value + ' <small>' + unit + '</small></dd></div>';
      content =
        '<div class="freeFinish"><dl class="figures">' +
        figure(...speedParts(a.last.maxSpeed), t('metalibre.velocidad')) +
        figure(...heightParts(drop), t('comun.desnivel')) +
        (a.last.maxJump > 1 ? figure(...lengthParts(a.last.maxJump), t('meta.salto')) : '') +
        '</dl>' +
        btn('restart', t('meta.repetir'), 'RotateCcw', 'primary') +
        (a.run.take
          ? '<div class="reviewChoices">' + btn('review', t('metalibre.ver'), 'Play') + '</div>'
          : '') +
        (a.showTurns
          ? '<div class="nextGoal"><span><small>' +
            t('metalibre.reto') +
            '</small><b>' +
            t('metalibre.objetivo', { n: turnGoal(a.bestSeries) }) +
            '</b><br>' +
            series +
            '</span></div>'
          : '') +
        noticia(a) +
        '<div class="freeOptions">' +
        btn('courses', t('portada.cambiar'), 'FlagTriangleRight') +
        btn('home', t('meta.inicio'), 'Home') +
        '</div></div>';
    } else if (name === 'finish') {
      const res = a.last,
        prev = a.previous,
        report = a.splitReport;
      const rival = a.run.competition?.rival;
      // La nieve solo se nombra si no es la de siempre.
      eyebrow = [course.name, a.surface !== 'pista' && condition.name, t('ayuda.' + a.mode)]
        .filter(Boolean)
        .join(' · ');
      title = t(report?.times && !report.gains ? 'meta.sinFallos' : 'meta.titulo');
      if (prev && !res.penalty && hundredths(res.time) < hundredths(prev.time)) title = t('meta.nuevaMarca');
      const delta = prev ? timeGap(res.time, prev.time) : 0;
      const gain = report?.gains ? Math.max(...report.gains) : 0;
      // La penalización va pegada al tiempo. Qué puerta la costó lo cuenta la tira.
      const penalty = res.penalty
        ? '<small class="penalty">+' + res.penalty + ' s<span class="oculto"> ' + t('meta.penalizacion') + '</span></small>'
        : '';
      const note =
        !res.penalty && gain > 0
          ? '<p class="positive">' +
            t('meta.mejora', { tramo: course.sections[report.gains.indexOf(gain)], tiempo: seconds(gain) }) +
            '</p>'
          : '';
      // Primero el tiempo, después qué pasó en cada puerta y luego una sola
      // propuesta. Lo que se consulta sin decidir nada queda en «Parciales».
      content =
        '<div class="raceFinish"><div id="finishTime"><div class="bigTime">' +
        raceTime(res.time) +
        penalty +
        (prev
          ? '<small class="' +
            (delta < 0 && !res.penalty ? 'win' : delta > 0 ? 'loss' : '') +
            '">' +
            deltaTime(delta) +
            '<span>' +
            t('meta.frente') +
            '</span></small>'
          : '') +
        '</div>' +
        (rival ? '<p class="rankGap">' + t('tabla.duelo', {
          alias: rival.alias, tiempo: deltaTime(timeGap(res.time, rival.time)),
        }) + '</p>' : '') +
        note +
        '</div>' +
        this.gateStrip() +
        '<button class="primary" data-action="restart" aria-describedby="finishTime splitGoal">' +
        i.RotateCcw +
        t('meta.repetir') +
        '</button>' +
        (a.run.take || a.ranking ? '<div class="reviewChoices">' +
          (a.run.take ? btn('review', t('meta.ver'), 'Play') : '') +
          (a.ranking ? btn('ranking', t(a.run.proof && !a.run.published ? 'tabla.subir' : 'tabla.titulo'), 'Trophy') : '') +
          '</div>' : '') +
        this.advice(report) +
        this.goals(res, prev) +
        noticia(a) +
        '<div class="freeOptions">' +
        btn('courses', t('portada.cambiar'), 'FlagTriangleRight') +
        btn('home', t('meta.inicio'), 'Home') +
        '</div>' +
        '<details class="prefs splitDetail"><summary>' +
        t('meta.parciales') +
        '</summary>' +
        this.splits(res, report, true) +
        this.training(report?.goal.gate) +
        this.stats(res, false) +
        (report?.saved === false
          ? '<p class="fine">' + t('meta.sinGuardar') + '</p>'
          : '') +
        '</details></div>';
    }
    const sharing = globalThis.cerlerDifusion;
    if (sharing && ['help', 'about', 'pause', 'finish', 'practiceEnd'].includes(name))
      headerAction +=
        '<button class="shareGame" data-action="compartir" aria-label="' +
        t('compartir.titulo') +
        '" title="' +
        t('compartir.titulo') +
        '" aria-haspopup="dialog">' +
        i.Share2 +
        '</button>';
    if (name === 'compartir') {
      title = t('compartir.titulo');
      content = '<div id="difusionPanel"></div>';
    }
    const scroll = this.opened === name ? this.panel.scrollTop : 0;
    this.opened = name;
    this.dress(name);
    this.panel.innerHTML =
      '<header><div>' +
      (eyebrow ? '<div class="eyebrow">' + eyebrow + '</div>' : '') +
      '<h2 id="dialogTitle">' +
      title +
      '</h2></div>' +
      headerAction +
      '<button class="close" aria-label="' +
      t('comun.cerrar') +
      '" data-action="' +
      close +
      '">' +
      i.X +
      '</button></header>' +
      content;
    this.modal.hidden = false;
    if (name === 'ranking') a.ranking.mount(this.panel, this.parents.at(-1)?.name === 'finish');
    if (name === 'compartir') sharing?.sheet(this.panel, i);
    if (name === 'about') sharing?.setting(this.panel);
    sharing?.schedule();
    a.placeNotice?.();
    this.panel.scrollTop = scroll;
    if (name === 'modes') this.chooseMode(a.currentMode);
    if(name==='season') {
      this.season=new MiTemporada(this);
      this.season.mount();
    }
    this.app.input.reset();
    // Pausar por pérdida de foco debe dejar el teclado en la página activa.
    if (document.hasFocus()) {
      // Al abrir la tabla desde la meta, Intro no debe descartar la bajada
      // mientras se descargan las marcas y aparece el formulario de envío.
      const first = this.panel.querySelector('#modeChoices [aria-pressed="true"], .rankTabs [aria-pressed="true"], .primary');
      const box = first?.getBoundingClientRect();
      const area = this.panel.getBoundingClientRect();
      const visible = box && box.top >= area.top && box.bottom <= area.bottom;
      (visible ? first : this.panel.querySelector('.close')).focus({ preventScroll: true });
    }
  }
  // La bajada de un vistazo, puerta a puerta y en su orden.
  gateStrip() {
    const outcomes = this.app.finishedRun?.outcomes ?? [];
    if (!outcomes.length) return '';
    const pass = outcomes.filter((o) => o.ok).length;
    return (
      '<div class="gateStrip" role="img" aria-label="' +
      t('meta.puertasVoz', { hechas: pass, n: outcomes.length }) +
      '"><span>' +
      outcomes.map((o) => '<i class="' + (o.ok ? 'ok' : 'ko') + '"></i>').join('') +
      '</span><b>' +
      pass +
      '<small>' +
      t('meta.puertas', { n: outcomes.length }) +
      '</small></b></div>'
    );
  }
  // Las metas se calculan con la marca guardada, pero tras una bajada mala
  // una lista toda en verde parecía un premio. Las que vienen de antes
  // llevan el visto en hueco y lo dicen.
  goals(...records) {
    const list = metas(this.app.course, records);
    return (
      '<ul class="runGoals" aria-label="' +
      t('meta.metas') +
      '">' +
      list
        .map(
          (m) =>
            '<li class="' +
            (m.now ? 'done' : m.done ? 'done earlier' : '') +
            '">' +
            (m.done ? this.icon.Check : '<i></i>') +
            '<span>' +
            m.text +
            '</span>' +
            (m.now
              ? '<span class="oculto">' + t('meta.ahora') + '</span>'
              : m.done
                ? '<small>' + t('meta.antes') + '</small>'
                : '') +
            '</li>'
        )
        .join('') +
      '</ul>'
    );
  }
  stats(r, gates = true) {
    const cell = (value, label) => '<div><b>' + value + '</b><span>' + label + '</span></div>';
    // Sin un salto de verdad, «0,0 m» solo ocupa sitio. Es el umbral del
    // esquí libre. Los esquís van con su fuerte y no con la nieve, que ya
    // figura en la cabecera y se confundía con la de la bajada.
    const model = modelo(r.skis);
    return (
      '<div class="resultsGrid">' +
      (gates ? cell(r.pass + '/' + this.app.course.gates.length, t('meta.casillaPuertas')) : '') +
      cell(speed(r.maxSpeed), t('meta.maxima')) +
      (r.maxJump > 1 ? cell(length(r.maxJump), t('meta.salto')) : '') +
      '</div>' +
      '<p class="fine">' +
      (model
        ? t('meta.esquis', { modelo: model.name, uso: patin(r.skis).title.toLowerCase() })
        : t('meta.esquisOriginales')) +
      '</p>'
    );
  }
  // En la meta, cada tramo se puede repetir desde su fila. Mis marcas solo
  // enseña los tiempos.
  splits(r, report, retry = false) {
    const sections = this.app.course.def.sections;
    const sectors = retry ? (this.app.finishedRun?.sectors ?? []) : [];
    const again = (n) =>
      sectors[n]
        ? '<button class="rowRetry" data-action="repeatSection" data-section="' +
          n +
          '" aria-label="' +
          t('meta.repetirNombre', { tramo: sections[n] }) +
          '">' +
          this.icon.RotateCcw +
          '<span>' +
          t('meta.repetirFila') +
          '</span></button>'
        : '';
    if (report?.gains) {
      const rows = sections.map((text, n) => {
        const gain = report.gains[n];
        const best =
          gain > 0
            ? '<span class="positive">' + t('meta.nuevo') + '</span>'
            : gain === 0
              ? t('meta.igualado')
              : raceTime(report.best[n] / 100);
        return (
          '<tr><th scope="row">' +
          text +
          '</th><td>' +
          raceTime(report.times[n] / 100) +
          '</td><td>' +
          best +
          '</td>' +
          (retry ? '<td>' + again(n) + '</td>' : '') +
          '</tr>'
        );
      });
      return (
        '<table class="splitTimes"><thead><tr><th scope="col">' +
        [t('meta.tramo'), t('meta.tiempo'), t('meta.mejorLimpio')].join('</th><th scope="col">') +
        '</th>' +
        (retry ? '<td></td>' : '') +
        '</tr></thead><tbody>' +
        rows.join('') +
        '</tbody></table>'
      );
    }
    return sections
      .map(
        (text, n) =>
          '<div class="splitRow"><span>' +
          text +
          '</span><small>' +
          raceTime(report?.times ? report.times[n] / 100 : split(r.splits, n)) +
          '</small><small>' +
          speed(r.speeds[n]) +
          '</small>' +
          again(n) +
          '</div>'
      )
      .join('');
  }
  training(recommended) {
    const s = this.app.finishedRun;
    if (!s?.outcomes.length) return '';
    const options = s.outcomes
      .map((o, i) => {
        const label = t(o.ok ? 'carrera.puerta' : 'meta.puertaFallo', { n: i + 1 });
        return (
          '<option value="' + i + '" ' + (i === recommended ? 'selected' : '') + '>' + label + '</option>'
        );
      })
      .join('');
    return (
      '<div class="practiceRow"><select id="practiceGate" aria-label="' +
      t('meta.puertaPractica') +
      '">' +
      options +
      '</select><button data-action="practice">' +
      this.icon.FlagTriangleRight +
      t('meta.practicar') +
      '</button></div>'
    );
  }
  // Una sola propuesta para la siguiente bajada y un solo botón: la puerta
  // fallada se practica y el tramo lento se repite. Sin margen en los tramos
  // queda la meta de tiempo y, si ya está, el escalón siguiente.
  advice(report) {
    const goal = report?.goal;
    if (!goal) return '';
    if (this.needsGuide()) return this.tryAssist('guia');
    const { index, gate, gain, target } = goal;
    const run = this.app.finishedRun;
    const outcome = run.outcomes[gate];
    const section = run.course.def.sections[index];
    const retry = run.sectors?.[index]
      ? this.button('repeatSection', t('pausa.repetirTramo'), 'RotateCcw', 'data-section="' + index + '"')
      : '';
    if (!outcome.ok) {
      const side = outcome.gap < 0 ? 'propuesta.derecha' : 'propuesta.izquierda';
      const by = Math.ceil((Math.abs(outcome.gap) - run.course.gates[gate].r) * 10) / 10;
      return this.card(
        t('carrera.puerta', { n: gate + 1 }),
        t(side, { distancia: length(by) }),
        this.button('practice', t('meta.practicar'), 'FlagTriangleRight', 'data-gate="' + gate + '"')
      );
    }
    if (!target) return this.card(section, t('propuesta.sinSalirte'), retry);
    if (gain) {
      // Lo que falta para el mejor tramo solo se dice si el paso es menor.
      const behind = -(report.gains?.[index] ?? 0);
      return this.card(
        section,
        t(behind > gain ? 'propuesta.lejos' : 'propuesta.recorta', {
          diferencia: seconds(behind),
          tiempo: seconds(gain),
          marca: raceTime(target / 100),
        }),
        retry
      );
    }
    // Los tres tramos ya son tu mejor tiempo: repetir uno no enseña nada.
    return this.timeGoal() || this.nextStep();
  }
  card(head, cue, button = '') {
    return '<div class="nextGoal" id="splitGoal"><span><b>' + head + '</b><br>' + cue + '</span>' + button + '</div>';
  }
  button(action, text, icon, data = '') {
    return (
      '<button class="sectionRetry" data-action="' +
      action +
      '" ' +
      data +
      ' aria-describedby="splitGoal">' +
      this.icon[icon] +
      text +
      '</button>'
    );
  }
  // Con cada tramo en su mejor tiempo, se propone la meta de tiempo que falte.
  timeGoal() {
    const { course, last, previous } = this.app;
    const pending = metas(course, [last, previous]).find((m) => m.id === 'tiempo' && !m.done);
    if (!pending) return '';
    const short = hundredths(last.time) - hundredths(course.def.target) + 1;
    return this.card(pending.text, t('propuesta.faltan', { tiempo: seconds(short) }));
  }
  // Sin ayudas y con una de cada cinco puertas falladas, corregir una no basta:
  // se propone la guía. Quien ya bajó limpio esta pista no la necesita.
  needsGuide() {
    const { mode, previous, finishedRun } = this.app;
    if (mode !== 'libre' || previous?.penalty === 0) return false;
    const { outcomes } = finishedRun;
    return outcomes.filter((gate) => !gate.ok).length >= Math.max(2, outcomes.length / 5);
  }
  // La misma pista, desde la salida, con la otra ayuda.
  tryAssist(mode) {
    this.step = { mode };
    return this.card(
      t(mode === 'guia' ? 'propuesta.conGuia' : 'propuesta.sinAyudas'),
      t('ayuda.' + mode + 'Detalle'),
      this.button('nextStep', t('propuesta.probar'), 'Play')
    );
  }
  // Bajada limpia, sin margen y con la meta de tiempo hecha: se propone el
  // escalón siguiente, primero sin la guía y después otra pista sin marca.
  nextStep() {
    const a = this.app;
    if (a.mode === 'guia') return this.tryAssist('libre');
    const order = CIRCUITS.indexOf(a.course.def);
    const course = CIRCUITS.map((_, k) => CIRCUITS[(order + 1 + k) % CIRCUITS.length]).find(
      (c) => c !== a.course.def && !a.records?.[a.recordName?.(c)]
    );
    this.step = course ? { course } : null;
    if (!course) return '';
    return this.card(
      t('propuesta.otraPista', { pista: course.name }),
      t('propuesta.detallePista', { nivel: course.level.toLowerCase(), n: course.gates.length }),
      this.button('nextStep', t('propuesta.probar'), 'Play')
    );
  }
  releaseWardrobe() {
    this.wardrobe?.dispose();
    this.wardrobe = null;
  }
  hide(restore = false) {
    if (!this.opened) return;
    if (this.opened === 'ranking') this.app.ranking.close();
    this.season?.stop();
    this.season=null;
    this.releaseWardrobe();
    this.parents.length = 0;
    this.modal.hidden = true;
    if (['mountain', 'season', 'valleyCard', 'ranking'].includes(this.opened)) this.panel.replaceChildren();
    this.opened = null;
    this.app.placeNotice?.();
    if (this.app.view !== 'home') globalThis.cerlerDifusion?.suspend();
    const target = restore && this.opener?.getClientRects().length ? this.opener : this.app.stage;
    this.opener = null;
    if (document.hasFocus()) target.focus({ preventScroll: true });
  }
}
