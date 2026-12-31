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
  choose(kind, value) {
    const a = this.app;
    if (this.opened === 'records') {
      const { mode, surface } = this.category;
      this.category = a.category(kind === 'difficulty' ? value : mode, kind === 'snow' ? value : surface);
      this.show('records');
      this.panel.querySelector('[data-' + kind + '="' + value + '"]')?.focus({ preventScroll: true });
      return;
    }
    if (kind === 'difficulty') a.mode = value;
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
          : setting(
              'ghost',
              t(a.run?.drill && name === 'pause' && !a.sectionReference?.personal ? 'opcion.fantasmaPractica' : 'opcion.fantasma'),
              a.ghostEnabled
            ) + setting('line', t('opcion.linea'), a.guide)) +
        (vibration ? setting('vibration', t('opcion.mando'), a.vibration) : '') +
        (a.touch && navigator.vibrate ? setting('haptic', t('opcion.vibrar'), a.haptic) : '')
      );
    };
    const iconButton = (text, action) =>
      '<button data-action="' + action + '" class="smallLink">' + text + i.ChevronRight + '</button>';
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
    const controlBlocks = () =>
      a.touch
        ? chapter(
            'ride',
            'En pista',
            row('Girar', 'Mantén ◀ o ▶') +
              row('Inclinar poco a poco', 'Desliza a los lados') +
              row('Agacharse o frenar', 'Impulso o Freno') +
              row('Saltar', 'Mantén Salto y suelta') +
              row('Mirar al esquiar', 'Gira y desliza otro dedo en la nieve')
          ) +
          chapter(
            'mountain',
            'Montaña libre',
            row('Mapa', 'Toca el nombre de la pista') +
              row('Telesilla', 'Frena junto al embarque y toca Subir')
          ) +
          chapter(
            'day',
            'Jornada',
            row('Elegir ramal', 'Toca el nombre en el cruce') +
              row('Mirar desde la silla', 'Arrastra con un dedo') +
              row('Cambiar la velocidad', 'Toca 1×, 4× o 12×')
          ) +
          chapter(
            'explore',
            'Explorar',
            row('Mover la cámara', 'Arrastra con un dedo') +
              row('Acercar y desplazar', 'Dos dedos') +
              row('Caminar o volar', 'Palanca izquierda')
          )
        : chapter(
            'ride',
            'En pista',
            row('Girar', keys('← →') + ' o ' + keys('A D')) +
              row('Frenar', keys('↓') + ' o ' + keys('S')) +
              row('Bastones o posición baja', keys('↑') + ' o ' + keys('W')) +
              row('Saltar', 'Mantén ' + keys('Espacio') + ' y suelta') +
              row('Dosificar giro o freno', keys('Mayús') + ' y flechas') +
              row('Cámara', keys('C')) +
              row('Pausa', keys('Esc')) +
              row('Volver a pista', keys('F')) +
              row('Reiniciar', keys('R'))
          ) +
          chapter(
            'pad',
            'Ratón y mando',
            row('Control gradual', 'Arrastra en la nieve') +
              row('Girar', 'Palanca izquierda') +
              row('Frenar', 'LT') +
              row('Agacharse', 'RT') +
              row('Saltar', 'A') +
              row('Cámara', 'X') +
              row('Pausa', 'Menú')
          ) +
          chapter(
            'mountain',
            'Montaña libre',
            row('Entrar, abrir o cerrar el mapa', keys('B')) +
              row('Subir al frenar en la base', keys('E') + ' o LB, RB') +
              row('Cámara en la silla', keys('C') + ' o X') +
              row('Velocidad de la silla', keys('F') + ' o RB') +
              row('Ir a la llegada', keys('Enter') + ' o Y') +
              row('Volver a la base', 'B en el mando')
          ) +
          chapter(
            'day',
            'Jornada',
            row('Entrar o ver el resumen', keys('J')) +
              row('Elegir salida', keys('↑ ↓')) +
              row('Salir', keys('Enter')) +
              row('Ver el plano', keys('F')) +
              row('Cruce izquierdo o derecho', keys('Q E') + ' o LB, RB') +
              row('Cámara y pausa en la silla', keys('C P')) +
              row('Acelerar o ir a la llegada', keys('F Enter'))
          ) +
          chapter(
            'explore',
            'Explorar',
            row('Órbita, vuelo o a pie', keys('1 2 3')) +
              row('Moverse', keys('W A S D')) +
              row('Acelerar', keys('Mayús')) +
              row('Subir o bajar', keys('E Q')) +
              row('Girar y acercar', 'Arrastra y usa la rueda') +
              row('Desplazar', 'Botón derecho o Mayús') +
              row('Ir a un punto', 'Doble clic o minimapa') +
              row('Vista general y capas', keys('H L')) +
              row('Seguir a un esquiador', 'Menú de lugares') +
              row('Pausar el seguimiento o salir', keys('P Esc'))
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
      eyebrow = 'Cerler · Sin ayudas';
      title = 'Montaña libre';
      headerAction = a.mountain.orientation();
      if (a.mountain.card) headerAction += btn('mountainCard', 'Postal', 'Image', 'cardButton');
      content = a.mountain.panel();
    }
    if (name === 'trailProfile') {
      eyebrow = 'Perfil 1:1 · Pendiente sobre la nieve';
      title = a.mountain.point.trail.name;
      content = sectionPanel;
    }
    if (name === 'valleyCard') {
      const card = a.mountain.card;
      title = 'Mi bajada al valle';
      eyebrow = 'Gallinero · El Molino';
      content =
        '<canvas id="valleyCard" width="1080" height="1350" role="img" aria-label="Cinco pasos. ' +
        Math.round(card.meters) +
        ' metros esquiados en ' +
        raceTime(card.passages.at(-1).clock) +
        '"></canvas>' +
        (a.data.frame ? '' : btn('mountainSave', 'Descargar PNG', 'Download', 'primary')) +
        btn('dismiss', 'Volver al mapa', 'ArrowLeft');
    }
    if (name === 'daySettings') {
      title = 'En pista';
      eyebrow = 'Un día en Cerler';
      content =
        '<h3>Ayuda de giro y frenada</h3>' +
        difficulty +
        '<p>En los cruces elige con Q y E, pulsa el desvío o gira hacia ese lado. Sin ayudas tendrás que trazar tú la curva.</p>' +
        a.challenge.coaching(a.day.goal) +
        '<h3>Nieve</h3>' +
        snow +
        '<h3>Cámara</h3>' +
        camera +
        preferences() +
        btn('dismiss', 'Listo', 'Check', 'primary');
    }
    if (name === 'dayLog') {
      title = 'Mi jornada';
      if (a.day.log.descents) headerAction = btn('dayCard', 'Postal', 'Image', 'cardButton');
      eyebrow = a.day.network.stops[a.day.log.stop];
      content =
        a.day.summary() +
        btn('dismiss', 'Continuar', 'Play', 'primary') +
        btn('home', 'Guardar y salir', 'Home') +
        (a.day.log.entries.length ? btn('dayConfirm', 'Terminar jornada', 'FlagTriangleRight') : '');
    }
    if (name === 'dayCard') {
      const log = a.day.log;
      title = 'Mi postal';
      eyebrow = 'Un día en Cerler';
      close = 'dayLog';
      content =
        '<canvas id="dayPostcard" role="img" width="1600" height="1000" aria-label="Itinerarios desde ' +
        log.network.stops[log.start] +
        ' hasta ' +
        log.network.stops[log.stop] +
        ', ' +
        log.descents +
        ' bajadas y ' +
        log.lifts +
        ' subidas"></canvas>' +
        '<p>La postal muestra los itinerarios terminados. Se crea aquí, en tu navegador.</p>' +
        (a.data.frame ? '' : btn('dayDownload', 'Descargar PNG', 'Download', 'primary')) +
        btn('dayLog', 'Volver a mi jornada', 'ArrowLeft');
    }
    if (name === 'dayConfirm') {
      title = '¿Terminar la jornada?';
      eyebrow = 'Un día en Cerler';
      content =
        '<p>Se borrarán el recorrido y los contadores de hoy. Se conservarán tus marcas de contrarreloj.</p>' +
        btn('dismiss', 'Seguir esquiando', 'Play', 'primary') +
        btn('dayFresh', 'Terminar y volver a la base', 'RotateCcw');
    }
    if (name === 'dayMap') {
      title = 'Plano de la jornada';
      eyebrow = a.day.network.stops[a.day.log.stop] + ' · ' + a.day.network.stops[a.day.selected.to];
      headerAction =
        '<button id="dayZoom" class="round" aria-pressed="false" aria-label="Ampliar plano" aria-controls="dayWindow">' +
        i.ZoomIn +
        i.ZoomOut +
        '</button>';
      content =
        '<div id="dayWindow" role="region" aria-label="Plano de pistas" tabindex="-1"><canvas id="dayWide" width="1152" height="936" aria-label="Mapa del itinerario hacia ' +
        a.day.network.stops[a.day.selected.to] +
        '"></canvas></div>' +
        '<div id="dayLegend"><span>Selección</span><span>Recorrido</span><span>Telesilla</span></div>' +
        a.day.wayHome() +
        '<p>Mapa de juego basado en los trazados cartografiados. Los enlaces a pie son aproximados.</p>' +
        btn('dismiss', 'Volver a la nieve', 'ArrowLeft', 'primary');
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
      title='Mi temporada';
      headerAction='<div class="sTabs" role="group" aria-label="Mi temporada"><button data-sview="goals">'+i.Medal+'Retos</button><button data-sview="map">'+i.Map+'Mi mapa</button></div>';
      content='<div id="seasonBody"></div>';
    }
    if (name === 'records') {
      title = 'Mis marcas';
      eyebrow = course.name + ' · En este navegador';
      content = enlacesTemporada(a) + difficulty + snow;
      const { record: best, turns, prior, earlier, rolling, legacy: previous } = this.category;
      const series = !a.day.active && a.showTurns && turns >= 2;
      const replay = series && a.freeSki;
      if (series)
        content +=
          '<h3>Esquí libre</h3><p>Mejor serie · ' +
          turns +
          ' virajes. Intenta enlazar ' +
          turnGoal(turns) +
          ' en la próxima bajada.</p>' +
          (replay ? btn('play', 'Superar mi serie', 'Play', 'primary') : '') +
          '<h3>Contrarreloj</h3>';
      if (best) {
        content +=
          '<div class="bigTime">' +
          raceTime(best.time) +
          '</div>' +
          this.stats(best) +
          this.splits(best, null) +
          setting('ghost', 'Ver mi mejor bajada', a.ghostEnabled);
      } else
        content +=
          '<p>Completa ' +
          course.name +
          ' para competir contra tu propia bajada. Hay una marca por modo y tipo de nieve.</p>';
      if (Number.isFinite(prior))
        content +=
          '<p class="fine">Física anterior · ' +
          raceTime(prior) +
          '. Guardamos este tiempo aparte por los cambios en los apoyos y el salto.</p>';
      if (Number.isFinite(earlier))
        content += '<p class="fine">Giros anteriores · ' + raceTime(earlier) + '</p>';
      if (Number.isFinite(rolling))
        content +=
          '<p class="fine">Salida lanzada · ' +
          raceTime(rolling) +
          '. Conservarás este tiempo aparte de los intentos desde parado.</p>';
      if (Number.isFinite(previous))
        content +=
          '<p class="fine">Versión anterior · ' +
          raceTime(previous) +
          '. Esta marca se conserva aparte por el cambio de física.</p>';
      content += btn('compete', 'Competir', 'Play', replay ? '' : 'primary');
    }
    if (name === 'help') {
      title = 'Controles';
      content =
        controlBlocks() +
        chapter(
          'feel',
          'Cómo sentir el giro',
          '<p>Un toque corto inicia el giro. Mantén para cargar el esquí exterior. Las barras I y D muestran el peso sobre cada pie. Para derrapar, frena mientras giras.</p>' +
            '<p>En los rellanos, usa Impulso para empujar con los bastones. A velocidad alta, la misma acción te agacha. También puedes arrastrar hacia arriba para agacharte o hacia abajo para frenar.</p>' +
            '<p>Carga hasta medio segundo y suelta para saltar. En el aire, suelta el giro y agáchate con ↑, Impulso o el gatillo derecho para alinear los esquís y amortiguar la caída.</p>' +
            '<p>En contrarreloj, entre los dos banderines de cada puerta se valida el paso. Saltarse una puerta suma 2 s y volver a pista suma 3 s.</p>'
        ) +
        chapter(
          'more',
          'Modos, luz y foto',
          '<p>Abre la pausa para cambiar de modo o entrar en el vestuario. En la portada y en pausa también puedes pulsar <kbd>U</kbd> para vestirte.</p>' +
            '<p>Desde el inicio, Jornada o Explorar, pulsa <kbd>B</kbd> para ver el mapa de Montaña libre' +
            (a.data.frame ? '.' : ' o <kbd>G</kbd> para empezar la Travesía.') +
            ' Pulsa <kbd>Esc</kbd> para volver.</p>' +
            '<p>Pulsa <kbd>L</kbd> en el inicio o abre Tu bajada para alternar entre contrarreloj y esquí libre. En libre puedes elegir tu trazada dentro de la pista sin puertas, penalizaciones ni rival.</p>' +
            '<p>Usa el selector del sol o pulsa <kbd>T</kbd> para cambiar la luz, también en modo foto. Elige mañana, mediodía, tarde o cielo cubierto. El tipo de nieve se ajusta por separado.</p>' +
            '<p>Desde la pausa, entra en Modo foto o pulsa <kbd>V</kbd> durante el descenso. Arrastra para girar y usa dos dedos o la rueda para acercarte. Pulsa <kbd>Esc</kbd> para volver a la pausa.</p>' +
            '<p>En Explorar, abre el menú de lugares y elige Subir en telesilla. Las flechas del panel cambian de línea. Pulsa A bordo o <kbd>C</kbd> y arrastra para mirar a tu alrededor. Pausa para saltar a la llegada.</p>'
        ) +
        iconButton('Sobre el terreno y los datos', 'about');
    }
    if (name === 'about') {
      title = 'Sobre Cerler';
      eyebrow = 'Pirineo aragonés · España';
      content =
        '<p><strong>Juego independiente y gratuito. Sin relación con Aramón ni con la estación de Cerler.</strong></p>' +
        '<p>Modelo a escala 1:1 de 8 × 6,5 km. Vuelo LiDAR de 2023. El paso horizontal del MDT original es de 0,50 m. Las alturas están en metros, sin exageración.</p>' +
        '<p>' +
        (a.data.mini
          ? 'Edición ligera. Relieve a 1 m en las bases y terminales, a 16 m en la vista general. Contacto en los ' +
            circuitCount() +
            ' circuitos a 1 m.'
          : a.dem?.detailed
            ? 'Vista general a 4 m y detalle local hasta 0,50 m, según distancia y disponibilidad de las teselas.'
            : a.loadingTerrain
              ? 'Cargando el relieve detallado. Las bases y terminales ya se ven a 1 m.'
              : 'La portada incluye las bases y terminales a 1 m. Al elegir pista o entrar en la estación se carga el relieve de 4 m.') +
        ' Las montañas de fondo combinan el MDT05 del IGN y Copernicus GLO-30.</p>' +
        '<p>El vuelo de 2023 permite estimar las copas del bosque central, 36 cubiertas y el paso de ocho telesillas. Sarrau se renovó después del vuelo. Hay apoyos interpolados y alturas aproximadas. Los modelos de árboles, máquinas y edificios son reconstrucciones.</p>' +
        '<p>La nieve, las balizas, las puertas y los trazados estimados son una interpretación para el juego. La pista usa una superficie de contacto suavizada. No sirve para orientarse en la montaña.</p>' +
        '<p class="fine">Motor ' +
        a.render.mode +
        ' · ETRS89 / UTM 31N · EPSG:25831</p>' +
        '<h3>Fuentes</h3><p class="fine"><a href="https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm" target="_blank" rel="noopener">' +
        a.data.credit +
        '</a> · <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">Licencia</a></p>' +
        '<p class="fine"><a href="https://www.openstreetmap.org/copyright/es" target="_blank" rel="noopener">© colaboradores de OpenStreetMap · ODbL 1.0</a>. Ejes provisionales del 27 de diciembre de 2026.</p>' +
        '<p class="fine"><a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Arbolado</a> · Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2). Source imagery for CHM © 2016 Vantor. Accessed 27 December 2026. Reproyectado a ETRS89 / UTM 31N, filtrado y adaptado para el juego. <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>.</p>' +
        '<p class="fine"><a href="https://pnoa.ign.es/pnoa-lidar/productos-a-descarga" target="_blank" rel="noopener">Relieve de los valles · Obra derivada del servicio WCS MDT del IGN · Elevacion25830_5 · CC BY 4.0 scne.es</a></p>' +
        '<p class="fine"><a href="https://registry.opendata.aws/copernicus-dem/" target="_blank" rel="noopener">Horizonte</a> · ' +
        a.data.cop +
        '</p>' +
        '<p class="fine"><a href="https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura" target="_blank" rel="noopener">Obra derivada de LiDAR-PNOA-cob3 2022-2025 CC-BY 4.0 scne.es</a>. Vuelo de Aragón de 2023, 20 km².</p>' +
        '<p class="fine"><a href="https://pnoa.ign.es/pnoa-imagen/ortofotos-pnoa-maxima-actualidad" target="_blank" rel="noopener">Obra derivada de Ortofoto-PNOA Máxima Actualidad CC-BY 4.0 scne.es</a>. El color y la rugosidad se usan para estimar la roca expuesta.</p>' +
        '<p class="fine">© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. <a href="https://doi.org/10.5281/zenodo.7254221" target="_blank" rel="noopener">Zanaga et al. (2022), ESA WorldCover 10 m 2021 v200</a>. Coberturas agregadas y reproyectadas a 32 m. <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>.</p>' +
        '<p class="fine">Sol de referencia del 10 de marzo de 2026, hora peninsular. <a href="https://gml.noaa.gov/grad/solcalc/solareqns.PDF" target="_blank" rel="noopener">Cálculo solar de NOAA</a>. Las texturas de detalle y los cielos proceden de <a href="https://polyhaven.com/license" target="_blank" rel="noopener">Poly Haven · CC0</a>. Son materiales de referencia.</p>' +
        '<p class="fine">Three.js · fflate · Lucide · Inter Tight · Barlow Condensed · IBM Plex Mono.</p>';
    }
    if (name === 'pause') {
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
        '</div><div class="rideOptions"><h3>' +
        t('camara.titulo') +
        '</h3>' +
        camera +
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
        btn('play',t('practica.completaCon',{esquis:skiName(a.kit.skis)}),'Play')+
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
        btn('play', t('practica.completa'), 'Play') +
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
        figure(...heightParts(drop), t('metalibre.desnivel')) +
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
        note +
        '</div>' +
        this.gateStrip() +
        '<button class="primary" data-action="restart" aria-describedby="finishTime splitGoal">' +
        i.RotateCcw +
        t('meta.repetir') +
        '</button>' +
        (a.run.take ? '<div class="reviewChoices">' + btn('review', t('meta.ver'), 'Play') + '</div>' : '') +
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
      const first = this.panel.querySelector('#modeChoices [aria-pressed="true"], .primary');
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
  // Bajada limpia, sin margen y con la meta de tiempo hecha: se propone el
  // escalón siguiente, primero sin la guía y después otra pista sin marca.
  nextStep() {
    const a = this.app;
    const order = CIRCUITS.indexOf(a.course.def);
    const course =
      a.mode === 'libre' &&
      CIRCUITS.map((_, k) => CIRCUITS[(order + 1 + k) % CIRCUITS.length]).find(
        (c) => c !== a.course.def && !a.records?.[a.recordName?.(c)]
      );
    this.step = a.mode === 'guia' ? { mode: 'libre' } : course ? { course } : null;
    if (!this.step) return '';
    return this.card(
      course ? t('propuesta.otraPista', { pista: course.name }) : t('propuesta.sinAyudas'),
      course
        ? t('propuesta.detallePista', { nivel: course.level.toLowerCase(), n: course.gates.length })
        : t('ayuda.libreDetalle'),
      this.button('nextStep', t('propuesta.probar'), 'Play')
    );
  }
  releaseWardrobe() {
    this.wardrobe?.dispose();
    this.wardrobe = null;
  }
  hide(restore = false) {
    if (!this.opened) return;
    this.season?.stop();
    this.season=null;
    this.releaseWardrobe();
    this.parents.length = 0;
    this.modal.hidden = true;
    if (['mountain', 'season', 'valleyCard'].includes(this.opened)) this.panel.replaceChildren();
    this.opened = null;
    this.app.placeNotice?.();
    const target = restore && this.opener?.getClientRects().length ? this.opener : this.app.stage;
    this.opener = null;
    if (document.hasFocus()) target.focus({ preventScroll: true });
  }
}
