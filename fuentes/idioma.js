// Cerler habla español o inglés. El guion de la cabecera (settleLanguage)
// decide antes de pintar y lo deja en <html lang>. Todo lo demás lee el
// idioma de ahí, así que una página nunca mezcla los dos aunque otra pestaña
// cambie la elección mientras carga.
//
// Cómo extraer una pantalla:
// 1. Cada frase visible pasa a textos/es.js con el texto exacto de hoy, y a
//    en.js con la misma clave. Las claves dicen dónde salen: `meta.repetir`.
// 2. Frases enteras con huecos, nunca trozos pegados: el inglés ordena
//    distinto. `t('carrera.puerta', { n })`, no 'Puerta ' + n.
// 3. Plurales con un objeto { one, other } y el número en el hueco `n`.
// 4. Las cifras con unidad, con los formateadores de unidades.js.
// 5. En el HTML, data-t pone el texto, data-t-aria la etiqueta y data-t-title
//    el título. Junto al texto puede haber iconos y otros elementos, pero un
//    solo trozo de texto suelto. La compilación exige que diga lo de es.js.
// 6. Las tablas con nombres (pistas, nieves, luces) llaman a t() al cargarse:
//    el idioma ya está decidido y quien las usa no tiene que saberlo.
// 7. Dar los pasos de una pantalla nueva en pruebas/idiomas_modos.py, para que
//    idiomas.py busque restos de español y vigile que el español no cambia.
import catalogs from './textos/catalogo.js';

export const LANGUAGES = ['es', 'en'];
// Cada idioma con su nombre en sí mismo, para encontrarlo sin entender el otro.
export const LANGUAGE_NAMES = { es: 'Español', en: 'English' };
export const LANGUAGE_KEY = 'cerler.v1.idioma';

// El guion de la cabecera. compilar.mjs lo copia como texto, así que no
// puede usar nada de fuera de su cuerpo. Manda ?lang= en esa visita, sin
// tocar el almacenamiento; luego la elección guardada y por último el
// dispositivo. Catalán, gallego y euskera ven el juego en español.
export function settleLanguage(win = globalThis) {
  const known = ['es', 'en'];
  let lang = (new URLSearchParams(win.location?.search).get('lang') || '').toLowerCase();
  if (!known.includes(lang))
    try {
      lang = (win.localStorage.getItem('cerler.v1.idioma') || '').replace(/"/g, '');
    } catch {
      // Sin almacenamiento decide el dispositivo.
    }
  if (!known.includes(lang)) {
    const nav = win.navigator || {};
    const list = nav.languages?.length ? nav.languages : [nav.language];
    lang = list.some((tag) => /^(es|ca|gl|eu)(-|$)/i.test(tag || '')) ? 'es' : 'en';
  }
  if (win.document) win.document.documentElement.lang = lang;
  return lang;
}

let active = null;
// Fuera del navegador, y en páginas sin el guion, se habla español.
export function language() {
  active ??= globalThis.document?.documentElement?.lang === 'en' ? 'en' : 'es';
  return active;
}
// Para las pruebas, que no tienen cabecera.
export function useLanguage(lang) {
  active = LANGUAGES.includes(lang) ? lang : null;
}

// Guarda la elección y vuelve a abrir la página en ese idioma. Un ?lang=
// en la dirección mandaría sobre lo guardado, así que se quita. Si no se
// puede guardar, la dirección lleva la elección.
export function chooseLanguage(lang, win = globalThis) {
  let stored = false;
  try {
    win.localStorage.setItem(LANGUAGE_KEY, JSON.stringify(lang));
    stored = true;
  } catch {
    // Privacidad estricta o almacenamiento lleno.
  }
  const url = new URL(win.location.href);
  if (stored) url.searchParams.delete('lang');
  else url.searchParams.set('lang', lang);
  // Con la misma dirección, replace sólo saltaría a la # sin recargar.
  if (url.href === win.location.href) win.location.reload();
  else win.location.replace(url.href);
}

const rules = {};
// La frase de una clave en el idioma activo, con sus huecos rellenos. Una
// clave que falta en inglés sale en español y una que no existe, tal cual,
// para que la prueba de fugas la encuentre.
export function t(key, data) {
  const lang = language();
  let text = catalogs?.[lang]?.[key] ?? catalogs?.es?.[key];
  if (text == null) return key;
  if (typeof text === 'object') {
    rules[lang] ??= new Intl.PluralRules(lang);
    text = text[rules[lang].select(data?.n ?? 0)] ?? text.other;
  }
  if (!data) return text;
  return text.replace(/\{(\w+)\}/g, (hole, name) => (name in data ? String(data[name]) : hole));
}

// Rellena las marcas data-t de una zona del documento. En español el HTML
// ya lleva el texto de referencia, que la compilación compara con es.js.
export function translate(root = document) {
  if (language() === 'es') return;
  const all = (selector) => [
    ...(root.matches?.(selector) ? [root] : []),
    ...root.querySelectorAll(selector),
  ];
  // Cada marca se usa una vez: si el juego escribe luego otra cosa en ese
  // sitio, traducir de nuevo una zona mayor no debe devolverla al principio.
  const once = (el, mark) => {
    const text = t(el.getAttribute(mark));
    el.removeAttribute(mark);
    return text;
  };
  // Se cambia sólo el texto propio: los iconos y lo demás siguen en su sitio.
  for (const el of all('[data-t]')) {
    const own = [...el.childNodes].find((node) => node.nodeType === 3 && node.data.trim());
    own.data = own.data.replace(/\S(?:[\s\S]*\S)?/, () => once(el, 'data-t'));
  }
  for (const el of all('[data-t-aria]')) el.setAttribute('aria-label', once(el, 'data-t-aria'));
  for (const el of all('[data-t-title]')) el.setAttribute('title', once(el, 'data-t-title'));
}
