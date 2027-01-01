import { channels, invitation } from './canales.js';
import { connect } from './audiencia.js';
import { t } from './idioma.js';

const text = t('compartir.mensaje');
const target = { finish: 'meta', practiceEnd: 'meta', pause: 'pausa', about: 'ayuda', help: 'ayuda' };
// Logos de Simple Icons (CC0). Sólo identifican la aplicación que se abre.
const logo = (path) => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="' + path + '"/></svg>';
const logos = {
  whatsapp: logo(
    'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'
  ),
  x: logo(
    'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z'
  ),
};
let stats,
  place = 'portada',
  ask,
  game;

// En vertical el aviso empuja la salida hacia arriba en vez de taparla.
// Acompañar ese cambio para que no parezca un salto.
function shift(change) {
  const landing = document.querySelector('#landing');
  const block = landing.querySelector('.pisteInfo');
  const top = block.getBoundingClientRect().top;
  change();
  // Las etiquetas de salida y meta buscan sitio con la ficha ya recolocada.
  const { flight } = game;
  flight?.settle();
  const moved = top - block.getBoundingClientRect().top;
  if (!moved || !landing.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Se desliza la portada entera: mover sólo la ficha descolocaría «¿Primera
  // vez?», que cuelga de ella y se sitúa respecto a la portada.
  const slide = landing.animate([{ translate: '0 ' + moved + 'px' }, { translate: '0 0' }], {
    duration: 420,
    easing: 'cubic-bezier(0.16, 0.84, 0.3, 1)',
  });
  if (!flight) return;
  flight.sliding = true;
  slide.onfinish = slide.oncancel = () => {
    flight.sliding = false;
    flight.settle();
  };
}
function changed() {
  if (ask?.isConnected) shift(() => ask.remove());
  ask = null;
  document.getElementById('difusionPanel')?.refresh?.();
  const setting = document.getElementById('statToggle');
  if (setting) setting.checked = !!stats.choice;
}
function choose(value) {
  stats.choose(value);
  changed();
}

function attach(app) {
  // La compilación normal elimina también el cliente de estadísticas.
  if (!CERLER_NEGOCIO) return;
  game = app;
  stats = connect(app, changed);
  if (!stats || stats.choice != null) return;
  ask = document.createElement('aside');
  ask.id = 'statAsk';
  ask.setAttribute('aria-label', t('estadisticas.titulo'));
  // Rechazar cuesta lo mismo que aceptar: un toque en botones iguales.
  ask.innerHTML =
    '<div><p>' +
    t('estadisticas.aviso') +
    ' <button class="statMore" aria-expanded="false" aria-controls="statDetail">' +
    t('estadisticas.saber') +
    '</button></p><p id="statDetail" hidden>' +
    t('estadisticas.detalle') +
    '</p></div><div class="statChoices"><button data-consent="no">' +
    t('estadisticas.rechazar') +
    '</button><button data-consent="si">' +
    t('estadisticas.aceptar') +
    '</button></div>';
  ask.onanimationend = () => game.flight?.settle();
  const more = ask.querySelector('.statMore');
  more.onclick = () =>
    shift(() => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      more.setAttribute('aria-expanded', open);
      ask.querySelector('#statDetail').hidden = !open;
    });
  for (const button of ask.querySelectorAll('[data-consent]'))
    button.onclick = () => {
      choose(button.dataset.consent === 'si');
      app.stage.focus({ preventScroll: true });
    };
  // Los avisos del móvil van primero: nunca dos preguntas a la vez.
  document.querySelector('#bootDesk')?.addEventListener('close', hang);
}
function hang() {
  const landing = document.querySelector('#landing');
  if (ask && !landing.contains(ask) && !document.querySelector('#bootDesk:not([hidden])'))
    shift(() => landing.append(ask));
}

// Los destinos se preparan localmente. El propio jugador abre la aplicación
// y decide si envía el mensaje. Ningún enlace incluye un contacto.
function destination(via, url) {
  if (via === 'whatsapp') return 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
  return 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);
}

function sheet(panel, icons) {
  const box = panel.querySelector('#difusionPanel');
  const $ = (s) => box.querySelector(s);
  const face = (icon, name) => '<i>' + icon + '</i><span>' + name + '</span>';
  const button = (via, icon, name) => '<button data-via="' + via + '">' + face(icon, name) + '</button>';
  box.innerHTML =
    '<div class="shareChoices">' +
    Object.keys(logos)
      .map(
        (via) =>
          '<a data-via="' +
          via +
          '" target="_blank" rel="noopener noreferrer">' +
          face(logos[via], channels[via]) +
          '</a>'
      )
      .join('') +
    button('copiar', icons.Link, t('compartir.copiar')) +
    // El menú del teléfono ya ofrece todas las demás aplicaciones.
    (typeof navigator.share === 'function' ? button('sistema', icons.Ellipsis, t('compartir.mas')) : '') +
    '</div><p id="shareResult" role="status"></p><input aria-label="' +
    t('compartir.enlace') +
    '" readonly hidden>';
  const result = $('#shareResult'),
    manual = $('input'),
    copy = $('[data-via=copiar]');
  let reset;
  function copied(yes) {
    clearTimeout(reset);
    copy.classList.toggle('done', yes);
    copy.innerHTML = yes
      ? face(icons.Check, t('compartir.copiado'))
      : face(icons.Link, t('compartir.copiar'));
    if (yes) reset = setTimeout(() => copied(false), 2400);
  }
  const route = (via) => [via, 'sin', place];
  const link = (via) => invitation(location.href, stats?.choice ? route(via) : null);
  function update() {
    manual.hidden = true;
    manual.value = '';
    result.textContent = '';
    for (const anchor of box.querySelectorAll('a[data-via]'))
      anchor.href = destination(anchor.dataset.via, link(anchor.dataset.via));
  }
  box.refresh = update;
  update();
  for (const control of box.querySelectorAll('[data-via]'))
    control.onclick = async () => {
      const via = control.dataset.via,
        url = link(via);
      const path = route(via);
      const counters = stats?.choice ? stats.counters : null;
      const note = (event) => counters?.share(event, path);
      note('intento');
      manual.hidden = true;
      result.textContent = '';
      try {
        if (via === 'copiar') {
          await navigator.clipboard.writeText(url);
          note('copiado');
          copied(true);
        } else if (via === 'sistema') {
          await navigator.share({ title: document.title, text, url });
          note('nativo');
        } else note('salida');
      } catch (error) {
        if (via === 'sistema' && error?.name === 'AbortError') return note('cancelacion');
        note('error');
        result.textContent = t('compartir.aMano');
        // El permiso ha podido cambiar mientras se abría el menú.
        manual.value = link(via);
        manual.hidden = false;
        manual.select();
      }
    };
}
// En «Sobre Cerler» se cambia de idea con la misma facilidad.
function setting(panel) {
  if (!stats) return;
  const box = panel.querySelector('#statSetting');
  box.innerHTML =
    '<label>' +
    t('estadisticas.titulo') +
    '<input type="checkbox" id="statToggle" aria-describedby="statNote"></label><p class="fine" id="statNote">' +
    t('estadisticas.detalle') +
    '</p>';
  const toggle = box.querySelector('input');
  toggle.checked = !!stats.choice;
  toggle.onchange = () => choose(toggle.checked);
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
    setting,
  };
}
