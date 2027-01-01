// Nombre y dirección pública del juego. Cambiar el dominio o el nombre es
// cambiar una de estas líneas: la compilación escribe con ellas el título de
// la página, la tarjeta que dibujan X, WhatsApp, Telegram o Discord, el
// manifiesto y el nombre bajo el icono de la pantalla de inicio.
// El nombre es el mismo en español y en inglés. El rótulo «CERLER» de la
// portada es la estación, no el juego, y no sale de aquí.
const name = 'Ski Cerler';
// Quien dibuja la tarjeta de un enlace no ejecuta el juego ni dice su idioma:
// lee una sola versión, así que lleva las dos. Primero el español.
const both = (es, en) => es + ' ' + en;
export const SITE = {
  url: 'https://skicerler.vercel.app/',
  title: name,
  description: both(
    name +
      ': la estación de Cerler, en el Pirineo aragonés, reconstruida con datos láser del terreno. Esquíala gratis en el navegador, sin instalar nada. Proyecto independiente.',
    'A real ski resort in the Spanish Pyrenees, rebuilt from laser terrain data. Ski it free in your browser, nothing to install. Independent project.'
  ),
  // Describe datos/tarjeta.jpg. Si cambia la imagen, cambia también el texto.
  alt: both(
    'El rótulo CERLER sobre las cumbres del Pirineo y, debajo, un esquiador que frena en la pista y levanta nieve.',
    'The word CERLER over the peaks of the Pyrenees and, below, a skier braking on the run and kicking up snow.'
  ),
};

const escape = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export const titleTag = (title = SITE.title) => '<title>' + escape(title) + '</title>';
// Para los atributos de la plantilla que llevan <!--NOMBRE-->.
export const siteName = () => escape(SITE.title);

// Las redes piden la imagen con una URL absoluta. No se escriben og:url ni
// canonical: la página es la misma con ?reto=, y Facebook o LinkedIn
// llevarían el clic de un reto a la portada.
export function cardTags({ title = SITE.title, description = SITE.description, image, icon }) {
  const src = new URL(image, SITE.url).href;
  const meta = (key, value) =>
    '<meta ' + (key.startsWith('og:') ? 'property' : 'name') + '="' + key + '" content="' + escape(value) + '">';
  return [
    meta('og:type', 'website'),
    meta('og:site_name', SITE.title),
    meta('og:locale', 'es_ES'),
    meta('og:locale:alternate', 'en_US'),
    meta('og:title', title),
    meta('og:description', description),
    meta('og:image', src),
    meta('og:image:type', 'image/jpeg'),
    meta('og:image:width', 1200),
    meta('og:image:height', 630),
    meta('og:image:alt', SITE.alt),
    meta('twitter:card', 'summary_large_image'),
    meta('twitter:image:alt', SITE.alt),
    ...(icon ? ['<link rel="apple-touch-icon" href="' + escape(icon) + '">'] : []),
  ].join('\n  ');
}
