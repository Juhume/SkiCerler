// Sólo se exportan identificadores de activos del juego. Tampoco una URL
// file: debe revelar el nombre del usuario o la carpeta de su ordenador.
const terrain =
  /^(?:(?:-[1-8]|[0-7])_(?:-[1-7]|[0-6])\.js|(?:base|jornada)\.js|(?:base|valle|jornada)\.bin|altura\.mp3)$/;
const binaries =
  /^(?:(?:pista-(?:1290234898|27153891|27160513|27161171|208556845|49343132)|estacion|modelos)\.bin|(?:barlow|inter|mono)\.woff2)$/;
const extras = /^(?:tarjeta\.jpg|icono-(?:180|192|512|adaptable)\.png|manifiesto\.webmanifest)$/;
const images =
  /^(?:equipo-(?:all|boots|glasses|gloves|helmet|jacket|pants|poles|skis)|(?:m_)?(?:arboleda|corteza|cover|dia|horizon|light|luz|madera|manana|map|mapa|muro|nieve|nublado|panoramica|pines|roca|sol|sol_lejano|tarde))\.webp$/;
export function resourceName(path) {
  const [folder, name, extra] = path.split(/[?#]/, 1)[0].split('/');
  if (!name || extra !== undefined) return;
  if (folder === 'terreno' && terrain.test(name)) return name;
  if (folder === 'recursos' && [binaries, images, extras].some((known) => known.test(name))) return name;
}
