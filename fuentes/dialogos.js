import { previewProfile } from './perfil_pista.js';
import { CIRCUITS } from './circuitos.js';
import { raceTime, deltaTime, speedText } from './esqui.js';
import { SNOWS } from './dinamica.js';
import { lightOptions } from './luz.js';
import { turnGoal } from './reto.js';
const fmt = (n) => n.toFixed(1).replace('.', ',');
const split = (a, i) => a[i] - (i ? a[i - 1] : 0);

const tips = {
  guia: 'Te ayuda a seguir el eje de la pista y a moderar la velocidad. Dirige los esquís hacia cada puerta. Cada fallo añade 2 s.',
  libre:
    'Tú decides la trayectoria y la frenada. Los esquís conservan la inercia. Empieza a girar antes de la puerta. Cada fallo añade 2 s.',
};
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
    this.icon = app.data.icons;
  }
  show(name) {
    const a = this.app,
      i = this.icon;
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
        ['pov', 'Primera persona'],
        ['chase', 'Seguimiento'],
      ],
      a.chase ? 'chase' : 'pov',
      'camera'
    );
    const session = choice(
      [
        ['race', 'Contrarreloj'],
        ['free', 'Esquí libre'],
      ],
      a.freeSki ? 'free' : 'race',
      'session'
    );
    const difficulty = choice(
      [
        ['guia', 'Con guía'],
        ['libre', 'Sin ayudas'],
      ],
      a.mode,
      'difficulty'
    );
    const snow = choice(
      Object.entries(SNOWS).map(([id, obj]) => [id, obj.name]),
      a.surface,
      'snow'
    );
    const condition = SNOWS[a.surface];
    const preferences = () => {
      const vibration = a.input.actuator?.playEffect || a.vibration;
      return (
        '<label class="lightRow">Luz en Cerler<select data-light class="lightChoice" aria-label="Luz en Cerler">' +
        lightOptions(a.lighting) +
        '</select></label>' +
        '<label class="lightRow">Calidad<select data-quality>' +
        Array.from(
          document.querySelector('#quality').options,
          (o) =>
            '<option value="' +
            o.value +
            '"' +
            (o.value === a.quality ? ' selected' : '') +
            '>' +
            o.textContent +
            '</option>'
        ).join('') +
        '</select></label>' +
        setting('telemetry', 'FPS, velocidad y pendiente · I', a.showMeter) +
        setting('stable', 'Cámara estable', a.stable) +
        (a.freeSki
          ? setting('company', 'Otros esquiadores en la pista', a.company)
          : setting('technique', 'Mostrar apoyo de cada esquí', a.technique)) +
        (a.freeSki ? setting('turns', 'Mostrar el reto de virajes', a.showTurns) : '') +
        setting('sound', 'Sonido', a.audio.enabled) +
        (a.freeSki
          ? ''
          : setting(
              'ghost',
              a.run?.drill && name === 'pause' ? 'Ver mi intento original' : 'Ver mi mejor bajada',
              a.ghostEnabled
            ) + setting('line', 'Línea de referencia', a.guide)) +
        (vibration ? setting('vibration', 'Vibración del mando', a.vibration) : '')
      );
    };
    const iconButton = (text, action) =>
      '<button data-action="' + action + '" class="smallLink">' + text + i.ChevronRight + '</button>';
    const best = a.best,
      course = a.course.def;
    const controlBlocks = () => {
      if (a.touch)
        return (
          row('Girar', 'Mantén ◀ o ▶') +
          row('Inclinar poco a poco', 'Desliza a los lados') +
          row('Agacharse o frenar', 'Impulso o Freno') +
          row('Saltar', 'Mantén Salto y suelta') +
          row('Mover la cámara', 'Arrastra con un dedo') +
          row('Acercar y desplazar', 'Dos dedos') +
          row('Caminar o volar', 'Palanca izquierda') +
          '<h3>Jornada</h3>' +
          row('Elegir ramal', 'Toca el nombre en el cruce') +
          row('Mirar desde la silla', 'Arrastra con un dedo') +
          row('Cambiar la velocidad', 'Toca 1×, 4× o 12×')
        );
      return (
        row('Girar', keys('← →') + ' o ' + keys('A D')) +
        row('Dosificar giro o freno', keys('Mayús') + ' y flechas') +
        row('Bastones o posición baja', keys('↑') + ' o ' + keys('W')) +
        row('Frenar', keys('↓') + ' o ' + keys('S')) +
        row('Saltar', 'Mantén ' + keys('Espacio') + ' y suelta') +
        row('Cámara · pausa', keys('C Esc')) +
        row('Recuperar · reiniciar', keys('F R')) +
        '<h3>Ratón y mando</h3>' +
        row('Control gradual', 'Arrastra en la nieve') +
        row('Girar · frenar · agacharse', 'Palanca izq. · LT · RT') +
        row('Saltar · cámara · pausa', 'A · X · Menú') +
        '<h3>Jornada</h3>' +
        row('Entrar · ver resumen', keys('J')) +
        row('Elegir y salir', keys('↑ ↓') + ' · ' + keys('Enter')) +
        row('Ver plano', keys('F')) +
        row('Cruce izquierdo · derecho', keys('Q E') + ' o LB · RB') +
        row('Silla · cámara y pausa', keys('C P')) +
        row('Acelerar · ir a la llegada', keys('F Enter')) +
        '<h3>Explorar</h3>' +
        row('Seguir a un esquiador', 'Menú de lugares') +
        row('Pausar el seguimiento · salir', keys('P Esc')) +
        row('Girar y acercar', 'Arrastra y usa la rueda') +
        row('Desplazar', 'Botón derecho o Mayús') +
        row('Ir a un punto', 'Doble clic o minimapa') +
        row('Órbita · vuelo · a pie', keys('1 2 3')) +
        row('Moverse · acelerar', keys('W A S D') + ' · ' + keys('Mayús')) +
        row('Subir · bajar', keys('E Q')) +
        row('Vista general · capas', keys('H L'))
      );
    };
    let title = '',
      content = '',
      eyebrow = '',
      headerAction = '',
      close = 'dismiss';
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
      title = 'Elige pista';
      eyebrow = 'Cerler · Pirineo aragonés';
      content =
        '<div class="courseList">' +
        CIRCUITS.map((c) => {
          const profile = a.data.profiles[c.id];
          const dist =
            profile.distance < 1000
              ? Math.round(profile.distance) + ' m'
              : (profile.distance / 1000).toFixed(2).replace('.', ',') + ' km';
          const drop = Math.round((profile.points[0] - profile.points.at(-1)) * 0.1);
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
            dist +
            ' · ' +
            drop +
            ' m de desnivel' +
            (a.freeSki ? '' : ' · ' + c.gates.length + ' puertas') +
            '</small>' +
            (best && !a.freeSki
              ? '<small class="raceScore">' +
                i.Timer +
                raceTime(best.time) +
                (best.penalty === 0 ? ' · Limpia' : '') +
                '</small>'
              : '') +
            (active ? i.Check : i.ChevronRight) +
            previewProfile(profile) +
            '</button>'
          );
        }).join('') +
        '</div><p class="fine">Colores según OpenStreetMap. ' +
        (a.freeSki
          ? 'En esquí libre puedes elegir tu trazada dentro de cada pista.'
          : 'Las puertas son virtuales. Cada pista guarda una marca por modo y tipo de nieve.') +
        '</p>';
    }
    if (name === 'settings') {
      title = 'Tu bajada';
      eyebrow = course.name + ' · Pista ' + course.level.toLowerCase();
      content =
        '<div class="runSetup"><div>' +
        session +
        (a.freeSki
          ? '<p class="detail">Baja sin puertas ni cronómetro. Si chocas, volverás al centro de la pista.</p>'
          : '') +
        '<h3>Dirección</h3>' +
        difficulty +
        '<p class="detail">' +
        (a.freeSki
          ? a.mode === 'guia'
            ? 'Recibes ayuda para seguir el eje de la pista y moderar la velocidad.'
            : 'Tú controlas la dirección y el frenado.'
          : tips[a.mode]) +
        '</p></div><div><h3>Nieve</h3>' +
        snow +
        '<p class="detail">' +
        condition.detail +
        '.</p><h3>Cámara</h3>' +
        camera +
        '</div></div><details class="prefs"><summary>Luz, sonido y preferencias</summary>' +
        preferences() +
        '</details>' +
        btn('play', 'Esquiar', 'Play', 'primary');
    }
    if (name === 'records') {
      title = 'Mis marcas';
      eyebrow = course.name + ' · En este navegador';
      content = difficulty + snow;
      const series = !a.day.active && a.showTurns && a.bestSeries >= 2;
      const replay = series && a.freeSki;
      if (series)
        content +=
          '<h3>Esquí libre</h3><p>Mejor serie · ' +
          a.bestSeries +
          ' virajes. Intenta enlazar ' +
          turnGoal(a.bestSeries) +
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
      const prior = a.priorPhysics;
      if (Number.isFinite(prior))
        content +=
          '<p class="fine">Física anterior · ' +
          raceTime(prior) +
          '. Conservamos tu marca anterior por separado porque ha cambiado la física de los giros.</p>';
      const rolling = a.rollingStart;
      if (Number.isFinite(rolling))
        content +=
          '<p class="fine">Salida lanzada · ' +
          raceTime(rolling) +
          '. Conservarás este tiempo aparte de los intentos desde parado.</p>';
      const previous = a.legacy;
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
        '<p>Usa el selector del sol o pulsa <kbd>T</kbd> para cambiar la luz, también en modo foto. Elige mañana, mediodía, tarde o cielo cubierto. El tipo de nieve se ajusta por separado.</p>' +
        '<p>Pulsa <kbd>L</kbd> en el inicio o entra en Configurar bajada para alternar entre contrarreloj y esquí libre. En libre puedes elegir tu trazada dentro de la pista sin puertas, penalizaciones ni rival.</p>' +
        '<p>En Explorar, abre el menú de lugares y elige Subir en telesilla. Las flechas del panel cambian de línea. Pulsa A bordo o <kbd>C</kbd> y arrastra para mirar a tu alrededor. Pausa para saltar a la llegada.</p>' +
        '<h3>Cómo sentir el giro</h3><p>Un toque corto inicia el giro. Mantén para cargar el esquí exterior. Las barras I y D muestran el peso sobre cada pie. Para derrapar, frena mientras giras.</p>' +
        '<p>En los rellanos, usa Impulso para empujar con los bastones. A velocidad alta, la misma acción te agacha. También puedes arrastrar hacia arriba para agacharte o hacia abajo para frenar.</p>' +
        '<p>Al saltar, suelta el giro y agáchate en el aire para alinear los esquís y amortiguar la recepción. Usa ↑, Impulso o el gatillo derecho.</p>' +
        '<p>En contrarreloj, entre los dos banderines de cada puerta se valida el paso. Saltarse una puerta suma 2 s y volver a pista suma 3 s.</p>' +
        '<p>Desde la pausa, entra en Modo foto o pulsa V durante el descenso. Arrastra para girar y usa dos dedos o la rueda para acercarte. Pulsa Esc para volver a la pausa.</p>' +
        iconButton('Sobre el terreno y los datos', 'about');
    }
    if (name === 'about') {
      title = 'Sobre Cerler';
      eyebrow = 'Pirineo aragonés · España';
      content =
        '<p>Modelo independiente a escala 1:1 de 8 × 6,5 km. Vuelo LiDAR de 2023. El paso horizontal del MDT original es de 0,50 m. Las alturas están en metros, sin exageración.</p>' +
        '<p>' +
        (a.data.mini
          ? 'Edición ligera. Relieve a 1 m en las bases y terminales, a 16 m en la vista general. Contacto en los cuatro circuitos a 1 m.'
          : a.full
            ? 'Vista general a 4 m y detalle local hasta 0,50 m, según distancia y disponibilidad de las teselas.'
            : a.loadingTerrain
              ? 'Cargando el relieve detallado. Las bases y terminales ya se ven a 1 m.'
              : 'La portada incluye las bases y terminales a 1 m. Al elegir pista o entrar en la estación se carga el relieve de 4 m.') +
        ' Las montañas de fondo combinan el MDT05 del IGN y Copernicus GLO-30.</p>' +
        '<p>El vuelo de 2023 permite estimar las copas del bosque central, 36 cubiertas y el paso de ocho telesillas. Sarrau se renovó después del vuelo. Hay apoyos interpolados y alturas aproximadas. Los modelos de árboles, máquinas y edificios son reconstrucciones.</p>' +
        '<p>La nieve, las balizas y las puertas son una interpretación para el juego. La pista usa una superficie de contacto suavizada. No sirve para orientarse en la montaña.</p>' +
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
      title = 'En pausa';
      eyebrow =
        course.name +
        (a.run.drill ? ' · Práctica' : '') +
        ' · ' +
        condition.name +
        ' · ' +
        (a.run.freeSki ? 'Esquí libre' : raceTime(a.run.time));
      close = 'resume';
      content =
        btn('resume', 'Continuar', 'Play', 'primary') +
        btn('photo', 'Modo foto', 'Camera') +
        btn('restart', a.run.drill ? 'Repetir giro' : 'Reiniciar', 'RotateCcw') +
        (a.run.drill
          ? btn('summary', 'Volver al resultado', 'Trophy')
          : btn('recover', a.run.freeSki ? 'Volver a pista' : 'Volver a pista · +3 s', 'Navigation2')) +
        '<h3>Cámara</h3>' +
        camera +
        preferences() +
        '<p>' +
        (a.touch
          ? 'Desliza para graduar el giro o usa las flechas. Mantén Salto y suelta para despegar.'
          : 'Toca ← o → para corregir y mantén para girar. Frena con ↓, agáchate con ↑. Mayús suaviza el giro y el freno. Mantén Espacio y suelta para saltar.') +
        '</p>' +
        (a.freeSki ? a.challenge.coaching() : '') +
        (a.day.active
          ? '<p>La bajada en curso solo suma al llegar. Volver a la salida conserva los trayectos anteriores.</p>' +
            btn('dayReturn', 'Volver a la salida', 'MapPin')
          : btn('home', 'Salir al inicio', 'Home'));
    }
    if (name === 'practiceEnd') {
      const res = a.practiceResult,
        run = a.run,
        idx = run.drill.index;
      const gate = a.course.gates[idx];
      const prev = a.finishedRun.outcomes[idx];
      eyebrow = 'Práctica · ' + course.title + ' · Puerta ' + (idx + 1);
      title = res.success ? '¡Puerta superada!' : 'Prueba otra línea';
      close = 'summary';
      let note = 'Vuelve a intentarlo desde la misma entrada.';
      if (res.gap != null) {
        const edge = Math.abs(res.gap) - gate.r;
        const side = res.gap < 0 ? 'izquierda' : 'derecha';
        const aim = res.gap < 0 ? 'derecha' : 'izquierda';
        note = res.success
          ? 'Has pasado a ' + fmt(Math.abs(res.gap)) + ' m del centro, a ' + speedText(res.speed) + ' km/h.'
          : 'Has pasado ' +
            fmt(edge) +
            ' m por fuera, a la ' +
            side +
            '. Prueba a girar antes hacia la ' +
            aim +
            '.';
        if (res.success && !prev.ok) note += ' En la bajada anterior esta puerta te costó 2 s.';
      }
      content =
        '<p>' +
        note +
        '</p><p class="fine">La práctica conserva tu marca. Cada intento empieza a ' +
        speedText(run.drill.motion.speed) +
        ' km/h desde el mismo punto.</p>' +
        btn('restart', 'Repetir giro', 'RotateCcw', 'primary') +
        btn('play', 'Bajada completa', 'Play') +
        btn('summary', 'Ver resultado original', 'Trophy');
    }
    if (name === 'finish' && a.run.freeSki) {
      const prof = a.data.profiles[course.id];
      const drop = Math.round((prof.points[0] - prof.points.at(-1)) * 0.1);
      const { best } = a.run.turns;
      const series =
        best > 1
          ? 'Has enlazado ' +
            best +
            ' virajes.' +
            (best > a.challenge.previous && a.challenge.previous > 1 ? ' Nueva mejor serie.' : '')
          : 'Mantén un giro medio segundo y cambia de lado para enlazar el siguiente.';
      eyebrow = 'Esquí libre · ' + condition.name;
      title = course.title + ' completada';
      close = 'home';
      content =
        '<p>Has descendido ' +
        drop +
        ' m de desnivel. Tu velocidad máxima ha sido de ' +
        speedText(a.last.maxSpeed) +
        ' km/h.' +
        (a.last.maxJump > 1 ? ' Tu salto más largo ha sido de ' + fmt(a.last.maxJump) + ' m.' : '') +
        '</p>' +
        (a.showTurns
          ? '<h3>Reto de virajes</h3><p>' +
            series +
            ' Próximo objetivo · ' +
            turnGoal(a.bestSeries) +
            ' seguidos.</p>'
          : '') +
        btn('restart', 'Repetir bajada', 'RotateCcw', 'primary') +
        btn('courses', 'Cambiar pista', 'FlagTriangleRight') +
        btn('home', 'Volver al inicio', 'Home');
    } else if (name === 'finish') {
      const res = a.last,
        prev = a.previous;
      const record = !prev || res.time < prev.time;
      eyebrow =
        course.name + ' · ' + condition.name + ' · ' + (a.mode === 'guia' ? 'Con guía' : 'Sin ayudas');
      title = record ? (prev ? '¡Nueva mejor marca!' : '¡Primera bajada!') : '¡Meta!';
      close = 'home';
      const delta = prev ? res.time - prev.time : 0;
      content =
        '<div class="bigTime">' +
        raceTime(res.time) +
        (prev
          ? '<small class="' + (delta < 0 ? 'positive' : 'negative') + '">' + deltaTime(delta) + '</small>'
          : '') +
        '</div>' +
        '<p>' +
        raceTime(res.clock) +
        ' en pista' +
        (res.penalty ? ' + ' + res.penalty + ' s de penalización.' : ' · Sin penalizaciones.') +
        '</p>' +
        this.stats(res) +
        this.splits(res, prev) +
        this.advice(res, prev) +
        btn('restart', 'Repetir bajada', 'RotateCcw', 'primary') +
        this.training() +
        btn('courses', 'Cambiar pista', 'FlagTriangleRight') +
        btn('home', 'Volver al inicio', 'Home');
    }
    const scroll = this.opened === name ? this.panel.scrollTop : 0;
    this.opened = name;
    this.panel.innerHTML =
      '<header><div>' +
      (eyebrow ? '<div class="eyebrow">' + eyebrow + '</div>' : '') +
      '<h2 id="dialogTitle">' +
      title +
      '</h2></div>' +
      headerAction +
      '<button class="close" aria-label="Cerrar" data-action="' +
      close +
      '">' +
      i.X +
      '</button></header>' +
      content;
    this.modal.hidden = false;
    this.panel.scrollTop = scroll;
    this.app.input.reset();
    // Pausar por pérdida de foco debe dejar el teclado en la página activa.
    if (document.hasFocus())
      (this.panel.querySelector('.primary') || this.panel.querySelector('.close'))?.focus({
        preventScroll: true,
      });
  }
  stats(r) {
    return (
      '<div class="resultsGrid"><div><b>' +
      r.pass +
      '/' +
      this.app.course.gates.length +
      '</b><span>Puertas</span></div><div><b>' +
      speedText(r.maxSpeed) +
      ' km/h</b><span>Máxima</span></div><div><b>' +
      fmt(r.maxJump) +
      ' m</b><span>Mejor salto</span></div></div>'
    );
  }
  splits(r, p) {
    return this.app.course.def.sections
      .map((text, n) => {
        const delta = p ? split(r.splits, n) - split(p.splits, n) : 0;
        return (
          '<div class="splitRow"><span>' +
          text +
          '</span><small>' +
          raceTime(split(r.splits, n)) +
          '</small>' +
          (p
            ? '<small class="' +
              (delta < 0 ? 'positive' : 'negative') +
              '">' +
              deltaTime(delta) +
              '</small>'
            : '<small>' + speedText(r.speeds[n]) + ' km/h</small>') +
          '</div>'
        );
      })
      .join('');
  }
  training() {
    const s = this.app.finishedRun;
    if (!s?.outcomes.length) return '';
    const options = s.outcomes
      .map((o, i) => {
        const label = 'Puerta ' + (i + 1) + (o.ok ? '' : ' · Fallo');
        return (
          '<option value="' +
          i +
          '" ' +
          (i === this.recommended ? 'selected' : '') +
          '>' +
          label +
          '</option>'
        );
      })
      .join('');
    return (
      '<div class="practiceRow"><select id="practiceGate" aria-label="Puerta para practicar">' +
      options +
      '</select><button data-action="practice">' +
      this.icon.FlagTriangleRight +
      'Practicar</button></div>'
    );
  }
  advice(r, p) {
    const { sections: sectors, target: limit, gates } = this.app.course.def;
    const total = gates.length,
      goal = Math.ceil(total * 0.7);
    const s = this.app.finishedRun;
    const missed = s.outcomes.findIndex((o) => !o.ok);
    const closest = s.outcomes.map((o, i) => Math.abs(o.gap) / gates[i][2]);
    this.recommended = closest.indexOf(Math.max(...closest));
    let msg = 'Tu mejor bajada queda disponible como rival en este navegador.';
    if (p) {
      let gap = p.splits.map((_, n) => split(r.splits, n) - split(p.splits, n));
      let n = gap.indexOf(Math.max(...gap));
      msg =
        gap[n] > 0.05
          ? 'En «' + sectors[n] + '» puedes recuperar ' + fmt(gap[n]) + ' s frente a tu marca anterior.'
          : 'Has igualado o mejorado tus tres parciales.';
      if (r.gates?.length === total && p.gates?.length === total) {
        const costs = r.gates.map((gate, i) => {
          const now =
            gate[0] - (r.gates[i - 1]?.[0] || 0) + (gate[2] ? 0 : 2) - (i && !r.gates[i - 1][2] ? 2 : 0);
          const old =
            p.gates[i][0] -
            (p.gates[i - 1]?.[0] || 0) +
            (p.gates[i][2] ? 0 : 2) -
            (i && !p.gates[i - 1][2] ? 2 : 0);
          return now - old;
        });
        const idx = costs.indexOf(Math.max(...costs));
        if (costs[idx] > 0.25) {
          this.recommended = idx;
          const text = idx ? 'Entre las puertas ' + idx + ' y ' + (idx + 1) : 'Hasta la primera puerta';
          msg = text + ' perdiste ' + fmt(costs[idx]) + ' s frente a tu mejor bajada anterior.';
        }
      }
    } else if (r.pass < total)
      msg = 'Cada puerta que recuperes en tu siguiente intento te ahorra 2 s de penalización.';
    if (missed >= 0) {
      this.recommended = missed;
      const gap = s.outcomes[missed].gap;
      const outside = Math.abs(gap) - gates[missed][2];
      const by = outside < 0.1 ? 'menos de 10 cm' : fmt(outside) + ' m';
      msg =
        'En la puerta ' +
        (missed + 1) +
        ' saliste ' +
        by +
        ' por la ' +
        (gap < 0 ? 'izquierda' : 'derecha') +
        '. Puedes practicarla desde la misma entrada.';
    }
    const target = r.recovered
      ? 'Baja sin salirte del recorrido.'
      : r.pass < goal
        ? 'Cruza al menos ' + goal + ' puertas.'
        : r.pass < total
          ? 'Enlaza las ' + total + ' puertas sin fallar.'
          : r.time >= limit
            ? 'Baja de ' + raceTime(limit, false) + ' sin penalizaciones.'
            : r.mode === 'guia'
              ? 'Prueba la bajada sin ayudas.'
              : 'Rebaja tu mejor parcial.';
    return (
      '<p>' +
      msg +
      '</p><div class="nextGoal">' +
      this.icon.FlagTriangleRight +
      '<span>' +
      target +
      '</span></div>'
    );
  }
  hide() {
    if (!this.opened) return;
    this.modal.hidden = true;
    this.opened = null;
    if (document.hasFocus()) this.app.stage.focus({ preventScroll: true });
  }
}
