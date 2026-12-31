// Vocabulario cerrado. Estos códigos son todo lo que pueden llevar el
// enlace y los contadores de audiencia. No se asigna un ID al destinatario.
export const channels = {
  copiar: 'Copiar enlace',
  sistema: 'Menú del dispositivo',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  correo: 'Correo',
};
export const audiences = {
  sin: 'Sin indicar',
  amigos: 'Amigos',
  familia: 'Familia',
  club: 'Club o equipo',
  grupo: 'Otro grupo',
  publico: 'Público general',
};
export const places = {
  portada: 'Portada',
  pausa: 'Pausa',
  meta: 'Meta',
  ayuda: 'Ayuda y créditos',
};
export const sources = {
  directa: 'Sin referencia',
  buscador: 'Buscador',
  social: 'Red social',
  interna: 'Misma web',
  externa: 'Otra web',
};
export const devices = {
  movil: 'Móvil',
  tableta: 'Tableta',
  ordenador: 'Ordenador',
  otro: 'Sin clasificar',
};

export function device(nav) {
  // Es una estimación. No enviar el agente de usuario, el modelo ni la resolución.
  const ua = nav.userAgent || '';
  if (/iPad|Tablet|Silk\//i.test(ua) || (/Macintosh/i.test(ua) && nav.maxTouchPoints > 1)) return 'tableta';
  if (nav.userAgentData?.mobile || /Mobi|iPhone|iPod/i.test(ua)) return 'movil';
  if (/Android/i.test(ua)) return 'tableta';
  return /Windows NT|Macintosh|CrOS|X11/i.test(ua) ? 'ordenador' : 'otro';
}

export function source(url, referrer) {
  const params = url.searchParams;
  const via = params.get('via'),
    group = params.get('para'),
    place = params.get('desde');
  if (Object.hasOwn(channels, via) && Object.hasOwn(places, place)) {
    return [via, Object.hasOwn(audiences, group) ? group : 'sin', place];
  }
  let kind = 'directa';
  if (referrer) {
    try {
      const ref = new URL(referrer);
      const host = ref.hostname;
      if (ref.origin === url.origin) kind = 'interna';
      else if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/i.test(host))
        kind = 'buscador';
      else if (
        /(^|\.)(instagram\.com|facebook\.com|linkedin\.com|reddit\.com|t\.co|x\.com|tiktok\.com|bsky\.app)$/i.test(
          host
        )
      )
        kind = 'social';
      else kind = 'externa';
    } catch {
      /* No conservar una referencia que el navegador no reconoce. */
    }
  }
  return [kind, 'sin', 'sin'];
}

export function invitation(url, route) {
  // Nunca propagar códigos de acceso, parámetros de prueba ni fragmentos.
  const clean = new URL('./', url);
  clean.username = clean.password = '';
  if (route) {
    const [via, group, place] = route;
    if (!Object.hasOwn(channels, via) || !Object.hasOwn(places, place) || !Object.hasOwn(audiences, group))
      throw Error('Origen de enlace desconocido');
    clean.searchParams.set('via', via);
    clean.searchParams.set('desde', place);
    if (group !== 'sin') clean.searchParams.set('para', group);
  }
  return clean.href;
}
