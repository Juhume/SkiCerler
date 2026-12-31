// Las frases del juego en español, que es la referencia. en.js lleva las
// mismas claves con los mismos huecos, y pruebas/idioma.mjs lo exige.
// Cada pantalla tiene su apartado: al extraer una, se añade el suyo.
export default {
  // Para cualquier pantalla.
  'comun.cerrar': 'Cerrar',
  'comun.idioma': 'Idioma',
  'comun.unidades': 'Unidades',
  'comun.metricas': 'Métricas',
  'comun.imperiales': 'Imperiales',

  // La carga.
  'carga.nombre': 'Cargando Cerler',
  'carga.relieve': 'Preparando el relieve',
  'carga.texturas': 'Cargando texturas',
  'carga.estacion': 'Preparando pistas y remontes',
  'carga.dibujo': 'Dibujando la montaña',
  'carga.lista': 'Pistas listas',
  'carga.errorTextura': 'Error al cargar una textura.',
  'carga.errorEstacion': 'Error al preparar la estación.',
  'carga.reintentar': 'Volver a intentar',
  'carga.omitir': 'Omitir la llegada',
  'carga.esquiarListo': 'Esquiar en cuanto esté listo',
  'carga.salidaRapida': 'Salida rápida · Esquí libre',
  'carga.salidaPreparada': 'Salida preparada',

  // Los consejos de la carga en el teléfono.
  'consejo.experiencia': 'Para una mejor experiencia',
  'consejo.ordenador': 'Juega en el ordenador',
  'consejo.seguir': 'Seguir aquí',
  'consejo.copiar': 'Copiar enlace',
  'consejo.copiado': 'Enlace copiado',
  'consejo.enviar': 'Enviármelo',
  'consejo.girar': 'Gira el móvil',
  'consejo.vale': 'Vale',
  'consejo.entendido': 'Entendido',

  // Instalar en el iPhone, en la carga y en la hoja de la portada. Los
  // nombres de los botones van como los escribe iOS.
  'inicio.titulo': 'Instálalo como una app',
  'inicio.entradilla': 'Sin las barras del navegador',
  'inicio.compartir': 'Toca <b>Compartir</b>',
  'inicio.compartir26': 'Toca <b>···</b> y luego <b>Compartir</b>',
  'inicio.anadir': 'Elige <b>Añadir a pantalla de inicio</b>',

  // El aviso breve de una mala recepción.
  'salto.atras': 'Peso atrás',
  'salto.puntas': 'De puntas',

  // Controles: lo que hacen en el salto las teclas de siempre.
  'ayuda.espacio': 'Espacio',
  'ayuda.absorber': 'Absorber una rasante',
  'ayuda.mantener': 'Mantén {jump} al pasarla',
  'ayuda.aire': 'Inclinarte en el aire',
  'ayuda.inclinar': '{up} adelante, {down} atrás',
  'ayuda.vuelo':
    'Carga hasta medio segundo y suelta para saltar. Si mantienes al pasar una rasante, las piernas la absorben y vuelas menos. En el aire, suelta el giro y busca caer con las tablas paralelas a la nieve: {up} adelanta el cuerpo y {down} lo echa atrás.',
};
