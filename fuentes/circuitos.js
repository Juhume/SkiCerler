// Las etiquetas y las líneas proceden de OSM. Las puertas y los parciales
// son propuestas de juego sobre el MDT, sin correspondencia con balizas reales.
// Cada puerta indica distancia en planta desde la salida, desplazamiento lateral
// respecto al eje y medio ancho libre en metros (a derecha, signo positivo).
// El orden es el de las flechas de la portada: por color, con la verde en
// primer lugar porque «¿Primera vez?» abre CIRCUITS[0]. Las marcas, los
// parciales y los fantasmas se guardan por `slug`, nunca por posición.
// `chair` es la telesilla cuyo paseo termina en la salida de la pista. Se
// escribe a mano: una pista nueva junto a otra llegada no debe cambiar
// en silencio el final de ese paseo.
import { language, t } from './idioma.js';

// Las pistas se llaman igual en los dos idiomas, como en sus carteles. En inglés
// se dice además qué significa el nombre; en español ya se entiende.
const meaning = (key) => (language() === 'es' ? '' : t(key));

export const CIRCUITS = [
  {
    id: 1290234898,
    slug: 'ampriu',
    title: 'Ampriu',
    name: 'Debutante Ampriu',
    level: t('nivel.novice'),
    color: '#45cc78',
    skill: t('pista.primerosGiros'),
    target: 20,
    sections: [t('tramo.salida'), t('tramo.amplios'), t('tramo.llegada')],
    splits: [74, 152],
    tip: 'Practica giros suaves entre puertas anchas. Suelta el giro al volver al centro.',
    gates: [
      [40, -1.7, 7.4],
      [83, 2.8, 7.2],
      [125, -4.5, 6.8],
      [167, 7.4, 6.6],
      [207, -4.9, 6.9],
    ],
    jumpAt: 115,
  },
  {
    id: 27153891,
    slug: 'labert',
    title: 'Labert',
    name: 'Labert',
    level: t('nivel.easy'),
    color: '#2599f5',
    skill: t('pista.velocidad'),
    chair: 'Rincón del Cielo',
    target: 98,
    sections: [t('tramo.alto'), t('tramo.diagonal'), t('tramo.recta')],
    splits: [547, 1125],
    tip: 'Abre los giros y aprovecha las diagonales para ganar velocidad sin alejarte de las puertas.',
    gates: [
      [93, 2.1, 8.2],
      [222, -3.9, 8],
      [359, 4.7, 7.5],
      [486, -5.6, 7.3],
      [608, 5.9, 7.2],
      [748, -6.8, 7.3],
      [880, 6.1, 7.2],
      [1005, -6.9, 7.1],
      [1146, 7.8, 7],
      [1274, -7.8, 7],
      [1406, 7.8, 7],
      [1537, -7.9, 7],
      [1665, 5.3, 7.3],
    ],
    jumpAt: 403,
  },
  {
    id: 27160513,
    slug: 'cogulla',
    title: 'Cogulla',
    name: 'Cogulla',
    level: t('nivel.intermediate'),
    color: '#ff5338',
    skill: t('pista.cantos'),
    chair: 'Cogulla',
    target: 75,
    sections: [t('tramo.salida'), t('tramo.central'), t('tramo.palaFinal')],
    splits: [445, 865],
    tip: 'Anticipa el cambio de canto. Encadena los dos giros de salida y guarda margen en la pala final.',
    gates: [
      [69, -2, 7.2],
      [132, 2.4, 6.8],
      [218, -5, 6.5],
      [310, 6.7, 5.9],
      [405, -6.8, 5.8],
      [485, 6.3, 6.1],
      [566, -3.4, 6.7],
      [651, 5.8, 5.6],
      [745, -6.4, 5.5],
      [839, 6.6, 5.5],
      [925, -6.3, 5.5],
      [1016, 6.8, 5.7],
      [1110, -6.6, 5.7],
      [1205, 5.8, 5.9],
    ],
    jumpAt: 398,
  },
  {
    id: 208556845,
    slug: 'tempestades',
    title: 'Tempestades',
    name: 'Tempestades',
    meaning: meaning('pista.tempestades'),
    level: t('nivel.intermediate'),
    color: '#ff5338',
    skill: t('pista.cerrados'),
    target: 52,
    sections: [t('tramo.salida'), t('tramo.horquillas'), t('tramo.final')],
    splits: [285, 535],
    tip: 'Frena antes de las dos horquillas y entra cerrando el giro. En el muro de después, deja correr los esquís.',
    gates: [
      [50, 2.5, 6],
      [112, -5.1, 4.8],
      [173, 2, 5.8],
      [258, 5.1, 4.8],
      [320, 0.5, 6.4],
      [415, 6, 5.6],
      [500, -5.1, 4.8],
      [575, 5.1, 4.8],
      [655, -5.1, 4.8],
      [730, 4, 5.8],
    ],
    jumpAt: 425,
  },
  {
    id: 27161171,
    slug: 'marmotas',
    title: 'Marmotas',
    name: 'Marmotas',
    meaning: meaning('pista.marmotas'),
    level: t('nivel.advanced'),
    color: '#162028',
    skill: t('pista.frenar'),
    chair: 'Gallinero',
    target: 74,
    sections: [t('tramo.cresta'), t('tramo.rasante'), t('tramo.palaFuerte')],
    splits: [410, 727],
    tip: 'Conserva el impulso en el rellano central. Antes de entrar en la pala fuerte frena para cerrar el giro.',
    gates: [
      [55, 1.8, 6.3],
      [128, -4.8, 5.9],
      [208, 6.7, 5.5],
      [277, -6.4, 5.3],
      [349, 7, 5.4],
      [415, -5.5, 5.2],
      [482, 7.1, 5.4],
      [553, -6.7, 5.4],
      [625, 3.3, 6.1],
      [710, -6.3, 5.4],
      [783, 5.6, 5.4],
      [855, -7.5, 5.2],
      [910, 8.5, 4.7],
      [963, -8.4, 4.7],
      [1017, 8.5, 4.7],
      [1073, -8.2, 4.9],
      [1149, 6.1, 5.2],
    ],
    jumpAt: 489,
  },
  {
    id: 49343132,
    slug: 'quebrantahuesos',
    title: 'Quebrantahuesos',
    name: 'Quebrantahuesos',
    meaning: meaning('pista.quebrantahuesos'),
    level: t('nivel.advanced'),
    color: '#162028',
    skill: t('pista.ritmo'),
    target: 35,
    sections: [t('tramo.salida'), t('tramo.pala'), t('tramo.llegada')],
    splits: [190, 355],
    tip: 'Frena en la pala: la puerta del pie está al otro lado. Al salir de la rampa, gira ya hacia la siguiente.',
    // La pala se cruza de lado a lado, siempre hacia el lado ancho de la
    // pista: 16,5 m entre la cuarta y la quinta. La cuarta no se abre más
    // porque la línea ideal pasaría a menos de 8 m de la red de la derecha.
    // Entre 405 y 470 una loma deja ver solo 50 m. La última, a 20 m de la
    // meta, no se abre más: quien ya mira al centro de la llegada rozaba su
    // lona interior.
    gates: [
      [50, -3, 5],
      [108, 9.5, 4],
      [168, -6, 4],
      [228, 8, 4],
      [290, -8.5, 4],
      [350, 6.8, 4],
      [439, -9, 4],
      [499, 4.5, 4],
    ],
    jumpAt: 420,
  },
];
export const DEFAULT = CIRCUITS.find((c) => c.slug === 'cogulla');
export const circuitById = (id) => CIRCUITS.find((c) => c.id === id);
// Los textos cuentan las pistas con letra, como «seis contrarrelojes».
export const circuitCount = (n = CIRCUITS.length) => t('pista.numeros').split(' ')[n - 1] ?? String(n);
// Un enlace con ?reto=ampriu abre esa contrarreloj Sin ayudas y en nieve
// polvo dura, sin vuelo ni portada. Lo ignoran las vistas con #, que ya tienen
// su propia entrada, y las mediciones, que aíslan las preferencias.
export function challengeFrom({ search, hash }) {
  const params = new URLSearchParams(search);
  if (hash || params.has('medir')) return null;
  return CIRCUITS.find((c) => c.slug === params.get('reto')) ?? null;
}
