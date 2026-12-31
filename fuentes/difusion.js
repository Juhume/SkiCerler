import { audiences, channels, invitation } from './canales.js';
import { connect } from './audiencia.js';

const title = 'Cerler en pista';
const text = '¿Bajamos juntos? Esquía en Cerler desde tu navegador.';
const target = { finish: 'meta', practiceEnd: 'meta', pause: 'pausa', about: 'ayuda', help: 'ayuda' };
let stats,
  place = 'portada',
  ask;
const anonymous =
  'Agregamos visitas, origen, tipo de dispositivo, partidas y difusión por hora durante 30 días. Sin nombres ni contactos.';
const answer = (no, yes) =>
  '<div class="statChoices"><button data-consent="no">' +
  no +
  '</button><button data-consent="si">' +
  yes +
  '</button></div>';
function changed() {
  ask?.remove();
  ask = null;
  document.getElementById('difusionPanel')?.refresh?.();
}
function choose(root, after) {
  for (const button of root.querySelectorAll('[data-consent]'))
    button.onclick = () => {
      stats.choose(button.dataset.consent === 'si');
      changed();
      after?.();
    };
}

function attach(app) {
  // La compilación normal elimina también el cliente de estadísticas.
  if (!CERLER_NEGOCIO) return;
  stats = connect(app, changed);
  if (!stats || stats.choice != null) return;
  ask = document.createElement('aside');
  ask.id = 'statAsk';
  ask.setAttribute('aria-label', 'Estadísticas opcionales');
  ask.innerHTML =
    '<div><b>¿Permites estadísticas?</b><p>Visitas, origen, dispositivo, partidas y difusión por hora · 30 días</p></div>' +
    answer('No<span>, gracias</span>', 'Sí<span>, permitir</span>');
  choose(ask, () => app.stage.focus({ preventScroll: true }));
  document.querySelector('#bar').append(ask);
}

// Los destinos se preparan localmente. El propio jugador abre la aplicación
// y decide si envía el mensaje. Ningún enlace incluye un contacto.
function destination(via, url) {
  const message = encodeURIComponent(text + ' ' + url);
  if (via === 'whatsapp') return 'https://wa.me/?text=' + message;
  if (via === 'telegram')
    return 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
  return 'mailto:?subject=' + encodeURIComponent(title) + '&body=' + message;
}

function sheet(panel) {
  const box = panel.querySelector('#difusionPanel');
  const $ = (s) => box.querySelector(s);
  box.innerHTML =
    '<p>Invita a alguien a esquiar en el navegador.</p>' +
    '<label id="shareAudience">¿A quién va dirigido? <small>Opcional</small>' +
    '<select aria-label="Público del enlace">' +
    Object.entries(audiences)
      .map(([id, name]) => '<option value="' + id + '">' + name + '</option>')
      .join('') +
    '</select></label>' +
    '<div class="shareChoices"><button class="primary" data-via="copiar">Copiar enlace</button>' +
    (typeof navigator.share === 'function'
      ? '<button class="secondary" data-via="sistema">Más opciones…</button>'
      : '') +
    ['whatsapp', 'telegram', 'correo']
      .map(
        (key) =>
          '<a data-via="' + key + '" target="_blank" rel="noopener noreferrer">' + channels[key] + ' ↗</a>'
      )
      .join('') +
    '</div>' +
    '<input aria-label="Enlace para copiar" readonly hidden><p id="shareResult" role="status"></p>' +
    '<p id="shareNotice" class="fine"></p><section id="sharePrivacy" hidden><h3>Estadísticas opcionales</h3><p class="fine">' +
    anonymous +
    '</p>' +
    answer('No permitir', 'Permitir') +
    '</section>';
  const group = $('select'),
    result = $('#shareResult'),
    manual = $('input');
  const links = box.querySelectorAll('[data-via]');
  function route(via) {
    return [via, group.value, place];
  }
  const link = (via) => invitation(location.href, stats?.choice ? route(via) : null);
  function update() {
    manual.hidden = true;
    manual.value = '';
    result.textContent = '';
    if (!stats?.choice) group.value = 'sin';
    $('#shareAudience').hidden = !stats?.choice;
    $('#shareNotice').textContent = stats?.choice
      ? 'El enlace indica el canal, desde dónde compartes y el grupo que elijas. Quien tenga el enlace podrá ver esos datos.'
      : 'Se comparte la dirección limpia de la web. Tú eliges los destinatarios en la aplicación de envío.';
    $('#sharePrivacy').hidden = !stats;
    $('#sharePrivacy h3').textContent =
      stats?.choice == null
        ? 'Estadísticas opcionales'
        : 'Estadísticas ' + (stats.choice ? 'activadas' : 'desactivadas');
    for (const button of box.querySelectorAll('[data-consent]'))
      button.setAttribute('aria-pressed', String(stats?.choice === (button.dataset.consent === 'si')));
    for (const anchor of box.querySelectorAll('a[data-via]'))
      anchor.href = destination(anchor.dataset.via, link(anchor.dataset.via));
  }
  group.onchange = update;
  box.refresh = update;
  choose(box);
  update();
  for (const control of links)
    control.onclick = async () => {
      const via = control.dataset.via,
        url = link(via);
      const path = route(via);
      const counters = stats?.choice ? stats.counters : null;
      const note = (event) => counters?.share(event, path);
      note('intento');
      manual.hidden = true;
      try {
        if (via === 'copiar') {
          await navigator.clipboard.writeText(url);
          note('copiado');
          result.textContent = 'Enlace copiado. Ya puedes pegarlo.';
        } else if (via === 'sistema') {
          await navigator.share({ title, text, url });
          note('nativo');
          result.textContent = 'Has usado el menú para compartir.';
        } else {
          note('salida');
          result.textContent = 'Completa el envío en ' + channels[via] + '.';
        }
      } catch (error) {
        if (via === 'sistema' && error?.name === 'AbortError') {
          note('cancelacion');
          result.textContent = 'Se cerró el menú para compartir.';
          return;
        }
        note('error');
        result.textContent = 'Copia este enlace para compartirlo.';
        // El permiso o el grupo han podido cambiar mientras se abría el menú.
        manual.value = link(via);
        manual.hidden = false;
        manual.select();
      }
    };
}
if (location.protocol === 'http:' || location.protocol === 'https:') {
  globalThis.cerlerDifusion = {
    attach(app) {
      try {
        attach(app);
      } catch {
        /* La web se puede jugar sin estadísticas. */
      }
    },
    ready() {
      try {
        stats?.ready();
      } catch {
        /* Las estadísticas son opcionales también al recuperar el permiso. */
      }
    },
    start() {
      stats?.counters?.start();
    },
    finish() {
      stats?.counters?.finish();
    },
    schedule() {
      stats?.counters?.schedule();
    },
    suspend() {
      stats?.counters?.suspend();
    },
    open(parent) {
      place = target[parent] || 'portada';
      stats?.counters?.share('panel', ['sin', 'sin', place]);
    },
    sheet,
  };
}
