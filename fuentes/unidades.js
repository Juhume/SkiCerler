// Cifras y unidades en pantalla. La simulación y los retos trabajan siempre
// en metros, segundos y m/s: aquí sólo se escriben, con el separador del
// idioma y en el sistema elegido. Métrico de serie en los dos idiomas.
//
// Cada medida tiene dos formas: `speed(v)` da «45 km/h» y `speedParts(v)`
// da ['45', 'km/h'], para las placas que dibujan la unidad aparte.
import { language } from './idioma.js';

export const UNITS_KEY = 'cerler.v1.unidades';
export const SYSTEMS = ['metrico', 'imperial'];
const FOOT = 0.3048;
const MILE = 1609.344;
const KMH = MILE / 1000;

function stored() {
  try {
    return (globalThis.localStorage?.getItem(UNITS_KEY) || '').replace(/"/g, '') === 'imperial';
  } catch {
    return false;
  }
}
let system = stored() ? 'imperial' : 'metrico';
export const units = () => system;
export const imperial = () => system === 'imperial';
// Cambiar de sistema no recarga la página: quien enseña cifras fijas las
// vuelve a escribir al oír `cerler:unidades`.
export function setUnits(next) {
  system = next === 'imperial' ? 'imperial' : 'metrico';
  try {
    localStorage.setItem(UNITS_KEY, JSON.stringify(system));
  } catch {
    // Sin almacenamiento vale para esta visita.
  }
  globalThis.dispatchEvent?.(new Event('cerler:unidades'));
}
// Para las pruebas.
export function useUnits(next) {
  system = next === 'imperial' ? 'imperial' : 'metrico';
}

// En español, como siempre en el juego: «0,8» y los miles sin separar. En
// inglés, «0.8» y «1,530». `grouped` separa también los miles en español,
// como el tambor de la cota («1.530»). Los decimales salen de toFixed, igual
// que antes, para que el español no cambie ni en el redondeo.
export function number(x, digits = 0, grouped = false) {
  const [whole, part] = x.toFixed(digits).split('.');
  const es = language() === 'es';
  const int = es && !grouped ? whole : whole.replace(/\B(?=(\d{3})+$)/g, es ? '.' : ',');
  return part === undefined ? int : int + (es ? ',' : '.') + part;
}
// Sin decimales, Math.round como el juego de siempre.
const value = (x, digits) => number(digits ? x : Math.round(x), digits);
export const join = ([figure, unit], gap = ' ') => figure + gap + unit;

// Velocidad, de la simulación en m/s a km/h o mph.
export const speedUnit = () => (imperial() ? 'mph' : 'km/h');
export const kmhParts = (kmh, digits = 0) => [value(imperial() ? kmh / KMH : kmh, digits), speedUnit()];
export const speedParts = (ms, digits) => kmhParts(ms * 3.6, digits);
export const speed = (ms, digits) => join(speedParts(ms, digits));
// Para las tablas que ya guardan km/h.
export const kmh = (value, digits) => join(kmhParts(value, digits));

// Recorridos: metros hasta el kilómetro y kilómetros con dos decimales. En
// imperial, pies hasta la décima de milla y millas. `long` deja siempre la
// unidad grande, como en los totales de la jornada.
export function distanceParts(m, { digits = 2, long = false } = {}) {
  if (imperial())
    return long || m >= MILE / 10 ? [number(m / MILE, digits), 'mi'] : [value(m / FOOT, 0), 'ft'];
  return long || m >= 1000 ? [number(m / 1000, digits), 'km'] : [value(m, 0), 'm'];
}
export const distance = (m, options) => join(distanceParts(m, options));

// Desniveles y cotas, en metros o pies enteros.
export const heightUnit = () => (imperial() ? 'ft' : 'm');
export const heightParts = (m, digits = 0, grouped = false) => {
  const x = imperial() ? m / FOOT : m;
  return [number(digits ? x : Math.round(x), digits, grouped), heightUnit()];
};
export const height = (m, digits, grouped) => join(heightParts(m, digits, grouped));
// Un tramo en metros o pies enteros, sin pasar nunca a km ni a mi: lo que
// falta hasta la puerta o el cruce, o dónde empieza un trozo de pista.
export const spanParts = (m, grouped) => heightParts(m, 0, grouped);
export const span = (m, grouped) => join(spanParts(m, grouped));

// Un trozo de pista, de dónde a dónde: «120–170 m».
export const spanRange = (a, b) => spanParts(a)[0] + '–' + span(b);

// La superficie del modelo, para la vista general.
export const area = (km2) => (imperial() ? number(km2 / 2.589988) + ' sq mi' : number(km2) + ' km²');

// Una cifra tal cual llega, con el separador decimal del idioma: «0,5×».
export const plain = (x) => (language() === 'es' ? String(x).replace('.', ',') : String(x));

// La regla de un plano: la primera longitud redonda que cumpla `fits`, que
// recibe metros. En métrico se elige entre `metric` y se rotula con `name`;
// en imperial, entre pies y millas. Devuelve el largo en metros, para
// dibujarla, y su rótulo.
const RULERS = [
  ...[100, 200, 500, 1000, 2000].map((ft) => [ft * FOOT, ft, 'ft']),
  ...[0.5, 1, 2].map((mi) => [mi * MILE, mi, 'mi']),
];
export function ruler(metric, fits, name = (m) => m + ' m') {
  const steps = imperial()
    ? RULERS.map(([m, figure, unit]) => [m, number(figure, figure % 1 ? 1 : 0) + ' ' + unit])
    : metric.map((m) => [m, name(m)]);
  return steps.find(([m]) => fits(m)) ?? steps.at(-1);
}

// Longitudes cortas, con un decimal: el fallo de una puerta, un salto o el
// margen al pasarla.
export const lengthParts = (m, digits = 1) => [number(imperial() ? m / FOOT : m, digits), heightUnit()];
export const length = (m, digits) => join(lengthParts(m, digits));

export const degrees = (x, digits = 1) => number(x, digits) + '°';

// Las unidades que el HTML escribe junto a una cifra que cambia, como la
// del velocímetro: <small data-unit="speed">km/h</small>.
export function unitLabels(root = document) {
  const names = { speed: speedUnit(), height: heightUnit() };
  for (const el of root.querySelectorAll('[data-unit]')) el.textContent = names[el.dataset.unit];
}

// Una cifra que se pueda decir de palabra: de cinco en cinco por debajo de
// cien y de diez en diez después.
const round = (x) => {
  const step = x < 100 ? 5 : 10;
  return Math.max(step, Math.round(x / step) * step);
};
// Los umbrales de los retos, escritos con una cifra redonda: 40 km/h son
// 25 mph y 30 m, 100 ft. La física sigue usando el umbral exacto.
export const roughSpeed = (ms, gap = '\u00a0') =>
  imperial() ? join([number(round((ms * 3.6) / KMH)), 'mph'], gap) : join(speedParts(ms), gap);
export const roughLength = (m, gap = '\u00a0') =>
  imperial() ? join([number(round(m / FOOT)), 'ft'], gap) : join([number(Math.round(m)), 'm'], gap);
// Lo recorrido hacia una meta en metros. La meta se escribe redondeada y lo
// recorrido a su escala, para que al cumplirla las dos cifras coincidan.
export function progressParts(done, goal) {
  if (!imperial()) return [number(done), number(goal), 'm'];
  const shown = round(goal / FOOT);
  return [number(Math.min(shown, Math.round((done * shown) / goal))), number(shown), 'ft'];
}
