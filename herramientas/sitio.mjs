// Nombre y dirección pública del juego. Cambiar el dominio o el título es
// cambiar una de estas líneas: la compilación escribe con ellas el título de
// la página y la tarjeta que dibujan X, WhatsApp, Telegram o Discord.
export const SITE = {
  url: 'https://skicerler.vercel.app/',
  title: 'Cerler en pista',
  description:
    'Esquía Cerler, en el Pirineo aragonés, reconstruido con datos láser del terreno. Gratis en el navegador, sin instalar nada. Proyecto independiente.',
  // Describe datos/tarjeta.jpg. Si cambia la imagen, cambia también el texto.
  alt: 'Un esquiador frena en una pista de Cerler y levanta nieve, con las cumbres del Pirineo al fondo.',
};

const escape = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export const titleTag = (title = SITE.title) => '<title>' + escape(title) + '</title>';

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
