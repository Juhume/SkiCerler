// En el iPhone, Safari no deja poner una página a pantalla completa: las
// barras del navegador se comen parte del juego, sobre todo en horizontal.
// Añadida a la pantalla de inicio se abre como una app, sin barras. El iPad
// sí tiene pantalla completa y se queda fuera.

// La web ya abierta desde la pantalla de inicio.
export function installed(nav = navigator, media = (query) => matchMedia(query).matches) {
  return nav.standalone === true || media('(display-mode: standalone)') || media('(display-mode: fullscreen)');
}

export function needsHomeScreen(nav = navigator, media) {
  return /iPhone|iPod/.test(nav.userAgent) && !installed(nav, media);
}

// La montaña de la pestaña. web.mjs dibuja con ella los iconos de la
// pantalla de inicio, y los avisos enseñan ese mismo icono.
export const MOUNTAIN = 'M5 45L33 13l4 14 9-9 13 27H43l-3-10-10 10-3-11-9 11z';
export const ORANGE = '#fa572e';
export function appIcon({ size = 64, radius = 0, scale = 0.85 } = {}) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">` +
    `<rect width="64" height="64" rx="${radius}" fill="${ORANGE}"/>` +
    `<path d="${MOUNTAIN}" fill="#fff" transform="translate(32 32) scale(${scale}) translate(-32 -29)"/></svg>`
  );
}
// Con las esquinas de iOS, en proporción al lado.
export const homeIcon = (size) => appIcon({ size, radius: 14.3 });

export const HOME_EYEBROW = 'Sin las barras del navegador';
export const HOME_TITLE = 'Instálalo como una app';

// Los dos gestos de iOS con sus mismos iconos: la bandeja con flecha de
// Compartir y el cuadrado con un más de «Añadir a pantalla de inicio».
// Desde Safari 26 la barra compacta, que es la de serie, guarda Compartir
// tras «···». Safari 26 congela la versión del sistema en 18_6, así que se
// mira la suya. Chrome para iPhone no lleva Version/ y tiene el botón a
// la vista.
const glyph = (d) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  d +
  '"/></svg>';
const SHARE = 'M12 14.25V3.75M8.4 7.35 12 3.75l3.6 3.6M8.75 10.25H7a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1.75';
const ADD = 'M6.5 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM12 8.5v7M8.5 12h7';
export function homeSteps(agent = navigator.userAgent) {
  const tucked = Number(/Version\/(\d+)/.exec(agent)?.[1]) >= 26;
  return (
    '<ol class="homeSteps">' +
    '<li><span class="homeGlyph share">' +
    glyph(SHARE) +
    '</span><span>' +
    (tucked ? 'Toca <b>···</b> y luego <b>Compartir</b>' : 'Toca <b>Compartir</b>') +
    '</span></li>' +
    '<li><span class="homeGlyph">' +
    glyph(ADD) +
    '</span><span>Elige <b>Añadir a pantalla de inicio</b></span></li>' +
    '</ol>'
  );
}
