import { audiences, channels, invitation } from './canales.js';
import { connect } from './audiencia.js';
import { t } from './idioma.js';

const text = t('compartir.mensaje');
const target = { finish: 'meta', practiceEnd: 'meta', pause: 'pausa', about: 'ayuda', help: 'ayuda' };
let stats,
  place = 'portada',
  ask;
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
  ask.setAttribute('aria-label', t('compartir.estadisticas'));
  ask.innerHTML =
    '<div><b>' + t('compartir.pregunta') + '</b><p>' + t('compartir.preguntaDetalle') + '</p></div>' +
    answer(t('compartir.no'), t('compartir.si'));
  choose(ask, () => app.stage.focus({ preventScroll: true }));
  // Los avisos del móvil van primero: nunca dos preguntas a la vez.
  document.querySelector('#bootDesk')?.addEventListener('close', hang);
}
function hang() {
  const bar = document.querySelector('#bar');
  if (ask && !bar.contains(ask) && !document.querySelector('#bootDesk:not([hidden])')) bar.append(ask);
}

// Marcas que se llaman igual en los dos idiomas, salvo el correo.
const app = (via) => (via === 'correo' ? t('compartir.correo') : channels[via]);

// Los destinos se preparan localmente. El propio jugador abre la aplicación
// y decide si envía el mensaje. Ningún enlace incluye un contacto.
function destination(via, url) {
  const message = encodeURIComponent(text + ' ' + url);
  if (via === 'whatsapp') return 'https://wa.me/?text=' + message;
  if (via === 'telegram')
    return 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
  return 'mailto:?subject=' + encodeURIComponent(document.title) + '&body=' + message;
}

function sheet(panel) {
  const box = panel.querySelector('#difusionPanel');
  const $ = (s) => box.querySelector(s);
  box.innerHTML =
    '<label id="shareAudience">' +
    t('compartir.paraQuien') +
    ' <small>' +
    t('compartir.opcional') +
    '</small><select>' +
    Object.keys(audiences)
      .map((id) => '<option value="' + id + '">' + t('compartir.' + id) + '</option>')
      .join('') +
    '</select></label>' +
    '<div class="shareChoices"><button class="primary" data-via="copiar">' +
    t('compartir.copiar') +
    '</button>' +
    (typeof navigator.share === 'function'
      ? '<button class="secondary" data-via="sistema">' + t('compartir.mas') + '</button>'
      : '') +
    ['whatsapp', 'telegram', 'correo']
      .map(
        (key) =>
          '<a data-via="' + key + '" target="_blank" rel="noopener noreferrer">' + app(key) + ' ↗</a>'
      )
      .join('') +
    '</div>' +
    '<input aria-label="' +
    t('compartir.enlace') +
    '" readonly hidden><p id="shareResult" role="status"></p>' +
    '<p id="shareNotice" class="fine"></p><details class="prefs" id="sharePrivacy" hidden><summary></summary><p class="fine">' +
    t('compartir.queCuenta') +
    '</p>' +
    answer(t('compartir.noPermitir'), t('compartir.permitir')) +
    '</details>';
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
    // Sin permiso se comparte la dirección limpia y no hay nada que explicar.
    $('#shareNotice').textContent = stats?.choice ? t('compartir.etiquetas') : '';
    $('#shareNotice').hidden = !stats?.choice;
    $('#sharePrivacy').hidden = !stats;
    $('#sharePrivacy summary').textContent =
      stats?.choice == null
        ? t('compartir.estadisticas')
        : t(stats.choice ? 'compartir.activadas' : 'compartir.desactivadas');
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
          result.textContent = t('compartir.copiado');
        } else if (via === 'sistema') {
          await navigator.share({ title: document.title, text, url });
          note('nativo');
          result.textContent = '';
        } else {
          note('salida');
          result.textContent = t('compartir.sigueEn', { app: app(via) });
        }
      } catch (error) {
        if (via === 'sistema' && error?.name === 'AbortError') {
          note('cancelacion');
          result.textContent = '';
          return;
        }
        note('error');
        result.textContent = t('compartir.aMano');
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
        hang();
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
