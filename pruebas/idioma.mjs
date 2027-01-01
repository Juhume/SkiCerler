import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import catalogs from '../fuentes/textos/catalogo.js';
import { chooseLanguage, settleLanguage, t, useLanguage } from '../fuentes/idioma.js';
import * as m from '../fuentes/unidades.js';
import { checkMarkup, unmarked } from '../herramientas/textos.mjs';
import { siteName } from '../herramientas/sitio.mjs';

const { es, en } = catalogs;
const read = (name) => readFileSync(new URL('../fuentes/' + name, import.meta.url), 'utf8');

// Catálogo: las mismas claves, los mismos huecos y las mismas marcas en los
// dos idiomas, y ninguna frase vacía.
const forms = (value) => (typeof value === 'object' ? Object.values(value) : [value]);
const holes = (value) => [...new Set(forms(value).flatMap((s) => s.match(/\{\w+\}/g) ?? []))].sort();
const tags = (value) => forms(value).map((s) => (s.match(/<\/?\w+>/g) ?? []).join(''));
assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort(), 'es.js y en.js tienen las mismas claves');
for (const [key, value] of Object.entries(es)) {
  for (const lang of [es, en]) {
    const entry = lang[key];
    if (typeof entry === 'object') {
      assert.ok(entry.other, key + ' necesita la forma other');
      assert.ok(
        Object.keys(entry).every((k) => ['zero', 'one', 'two', 'few', 'many', 'other'].includes(k)),
        key
      );
    }
    for (const text of forms(entry))
      assert.ok(typeof text === 'string' && text.trim(), key + ' está vacía');
  }
  assert.deepEqual(holes(en[key]), holes(value), key + ': los mismos huecos');
  assert.equal(new Set([...tags(value), ...tags(en[key])]).size, 1, key + ': las mismas marcas');
  assert.match(key, /^[a-z]+\.[A-Za-z0-9]+$/, key + ': las claves dicen dónde salen');
}

// Toda clave que nombra el código existe y ninguna sobra. De las que se
// componen en marcha ('nieve.' + superficie) sólo se conoce el principio.
const sections = new Set(Object.keys(es).map((key) => key.split('.')[0]));
const named = new Set();
const built = new Set();
// Los códigos del diagnóstico tienen la misma forma que una clave y no se leen.
const codes = ['observador.js', 'registro.js', 'lectura.js', 'panel_observacion.js', 'recurso.js'];
const spoken = (file) => read(file).replace(/\b(?:log|cerlerObserva)\??\.(?:begin|end|event|fail|issue|mark)\([^;]*/g, '');
for (const file of readdirSync(new URL('../fuentes/', import.meta.url)).filter((f) => /\.(js|html)$/.test(f) && !codes.includes(f)))
  for (const [, section, name, joined] of spoken(file).matchAll(/['"`]([a-z]+)\.([A-Za-z0-9]*)['"`](\s*\+)?/g))
    if (sections.has(section)) (joined || !name ? built : named).add(section + '.' + name);
assert.deepEqual([...named].filter((key) => !es[key]), [], 'claves que nadie ha escrito');
assert.deepEqual(
  Object.keys(es).filter((key) => !named.has(key) && ![...built].some((start) => key.startsWith(start))),
  [],
  'claves que nadie usa'
);

// El HTML dice lo mismo que es.js, y la comprobación encuentra lo que no.
const pages = read('index.html')
  .replaceAll('<!--NOMBRE-->', siteName())
  .replace('<!--TRAVESIA-->', read('travesia.html'))
  .replace('<!--CARGA-->', read('carga.html'));
assert.deepEqual(checkMarkup(pages), []);
assert.equal(
  checkMarkup(
    '<b data-t="carga.relieve">Preparando relieve</b><i data-t="carga.nada">x</i><p data-t="carga.lista"><i>Pistas</i></p>'
  ).length,
  3
);
assert.equal(checkMarkup('<button aria-label="Omitir" data-t-aria="carga.omitir"></button>').length, 1);
// Junto al texto caben iconos y otros elementos, cada uno con su clave, pero
// no dos trozos sueltos.
assert.deepEqual(
  checkMarkup('<b data-t="modo.montanaNombre">{{Play}}Montaña<i data-t="modo.montanaApellido"> libre</i><br></b>'),
  []
);
assert.equal(checkMarkup('<b data-t="modo.montana">Montaña<i>x</i> libre</b>').length, 1);
// Ningún texto ni etiqueta de accesibilidad sin clave. Las pistas y los modos
// de la portada los escribe el juego al arrancar, antes de enseñarla.
const written = ['levelLabel', 'courseTitle', 'gateCount', 'courseSkill', 'modeName'];
// Los nombres, las unidades y las teclas se escriben igual en los dos idiomas.
const names = ['CERLER', 'Cerler', 'El Molino', 'Ampriu', 'km', 'km/h', 'Esc'];
assert.deepEqual(unmarked(pages, { names, skip: written }), []);
assert.deepEqual(unmarked('<p id="a"><button title="Volver" data-t="comun.cerrar">Cerrar</button><b>Luz</b></p>'), [
  'a · Volver',
  'a · Luz',
]);
assert.deepEqual(unmarked('<p>Hola<b lang="en">Hello</b></p>'), [' · Hola']);
for (const texts of [es, en]) assert.ok(texts['portada.juego'].startsWith(siteName() + '.'), 'el nombre del juego');

// Los carteles de la montaña se pintan al arrancar. En inglés cambian la meta y
// los que dicen qué hay en un edificio; los nombres, no. Un cartel nuevo que
// diga algo tiene que pasar por aquí.
async function signs(lang) {
  useLanguage(lang);
  const written = [];
  const pen = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (s) => written.push(s) : () => {}), set: () => true });
  const { paintLabels } = await import('../fuentes/rotulos.js?' + lang);
  paintLabels(pen, { resort: JSON.parse(readFileSync(new URL('../datos/estacion.json', import.meta.url), 'utf8')) });
  return written;
}
const [carteles, boards] = [await signs('es'), await signs('en')];
useLanguage(null);
assert.deepEqual(
  carteles.map((s, i) => [s, boards[i]]).filter(([a, b]) => a !== b),
  [
    ['META', 'FINISH'],
    ['Cafetería', 'Café'],
    ['Escuela de esquí', 'Ski school'],
    ['restaurante', 'restaurant'],
  ]
);
assert.equal(carteles.length, boards.length);

// Elección: ?lang= en la visita, luego lo guardado y luego el dispositivo.
// Catalán, gallego y euskera ven el juego en español.
function visit({ languages = [], language, search = '', stored = null, blocked = false } = {}) {
  const store = new Map(stored === null ? [] : [['cerler.v1.idioma', stored]]);
  const win = {
    location: { search },
    navigator: { languages, language },
    document: { documentElement: {} },
    get localStorage() {
      if (blocked) throw new Error('SecurityError');
      return { getItem: (k) => store.get(k) ?? null };
    },
  };
  return [settleLanguage(win), win.document.documentElement.lang];
}
const devices = {
  'es-ES': 'es',
  'es-MX': 'es',
  'ca-ES': 'es',
  'eu-ES': 'es',
  'gl-ES': 'es',
  es: 'es',
  'en-US': 'en',
  'en-GB': 'en',
  'fr-FR': 'en',
  'de-DE': 'en',
  'pt-BR': 'en',
  'ja-JP': 'en',
  // Un código que sólo empieza igual no es español.
  'et-EE': 'en',
};
for (const [tag, expected] of Object.entries(devices)) {
  assert.deepEqual(visit({ languages: [tag] }), [expected, expected], tag);
  assert.equal(visit({ languages: [tag], search: '?lang=en' })[0], 'en', tag + ' con ?lang=en');
  assert.equal(visit({ languages: [tag], search: '?lang=es' })[0], 'es', tag + ' con ?lang=es');
  assert.equal(visit({ languages: [tag], stored: '"en"' })[0], 'en', tag + ' con inglés guardado');
  assert.equal(visit({ languages: [tag], stored: '"es"' })[0], 'es', tag + ' con español guardado');
  assert.equal(
    visit({ languages: [tag], stored: '"es"', search: '?lang=en' })[0],
    'en',
    tag + ' ?lang= manda'
  );
}
// Basta con que el español esté en la lista, en cualquier puesto.
assert.equal(visit({ languages: ['en-US', 'ca'] })[0], 'es');
assert.equal(visit({ languages: [], language: 'es-AR' })[0], 'es');
assert.equal(visit({ languages: [], language: undefined })[0], 'en');
assert.equal(visit({ languages: ['es-ES'], search: '?reto=ampriu&lang=EN' })[0], 'en');
assert.equal(visit({ languages: ['en-US'], search: '?lang=fr' })[0], 'en');
assert.equal(visit({ languages: ['en-US'], stored: 'es' })[0], 'es', 'también sin comillas');
assert.equal(visit({ languages: ['en-US'], stored: '"fr"' })[0], 'en');
assert.equal(
  visit({ languages: ['es-ES'], search: '?lang=en', blocked: true })[0],
  'en',
  'sin almacenamiento'
);
assert.equal(visit({ languages: ['en-US'], blocked: true })[0], 'en');

// Al elegir se guarda y se recarga sin ?lang=, que mandaría sobre lo
// guardado. Si no se puede guardar, la dirección lleva la elección.
function pick(lang, href, blocked = false) {
  const log = [];
  const store = new Map();
  chooseLanguage(lang, {
    location: { href, reload: () => log.push('recarga'), replace: (url) => log.push(url) },
    get localStorage() {
      if (blocked) throw new Error('SecurityError');
      return { setItem: (k, v) => store.set(k, v) };
    },
  });
  return [log, store.get('cerler.v1.idioma')];
}
assert.deepEqual(pick('en', 'https://cerler.test/#jornada'), [['recarga'], '"en"']);
assert.deepEqual(pick('es', 'https://cerler.test/?reto=ampriu&lang=en#cpu'), [
  ['https://cerler.test/?reto=ampriu#cpu'],
  '"es"',
]);
assert.deepEqual(pick('en', 'https://cerler.test/?reto=ampriu', true), [
  ['https://cerler.test/?reto=ampriu&lang=en'],
  undefined,
]);

// t(): huecos, plurales con las reglas de cada idioma, una clave que falta
// en inglés sale en español y una inexistente, tal cual.
es['prueba.puertas'] = { one: '{n} puerta en {pista}', other: '{n} puertas en {pista}' };
en['prueba.puertas'] = { one: '{n} gate on {pista}', other: '{n} gates on {pista}' };
es['prueba.solo'] = 'Sólo en español';
useLanguage('es');
assert.equal(t('carga.relieve'), 'Preparando el relieve');
assert.equal(t('prueba.puertas', { n: 1, pista: 'Cogulla' }), '1 puerta en Cogulla');
assert.equal(t('prueba.puertas', { n: 14, pista: 'Cogulla' }), '14 puertas en Cogulla');
useLanguage('en');
assert.equal(t('carga.relieve'), 'Preparing the terrain');
assert.equal(t('prueba.puertas', { n: 1, pista: 'Labert' }), '1 gate on Labert');
assert.equal(t('prueba.puertas', { n: 0, pista: 'Labert' }), '0 gates on Labert');
assert.equal(t('prueba.solo'), 'Sólo en español');
assert.equal(t('prueba.nada'), 'prueba.nada');
assert.equal(t('prueba.puertas', { n: 2 }), '2 gates on {pista}', 'un hueco sin dato queda a la vista');
for (const key of Object.keys(es)) if (key.startsWith('prueba.')) (delete es[key], delete en[key]);

// Cifras: en español sale exactamente lo que escribía el juego.
const old = {
  number: (x, d) => x.toFixed(d).replace('.', ','),
  distance: (x) => (x < 1000 ? Math.round(x) + ' m' : (x / 1000).toFixed(2).replace('.', ',') + ' km'),
  speed: (ms) => String(Math.round(ms * 3.6)) + ' km/h',
};
useLanguage('es');
m.useUnits('metrico');
for (let i = 0; i < 4000; i++) {
  const x = (Math.random() - 0.2) * 10 ** (Math.random() * 4.5);
  for (const d of [0, 1, 2]) assert.equal(m.number(x, d), old.number(x, d), x + ' con ' + d);
  assert.equal(m.distance(Math.abs(x)), old.distance(Math.abs(x)), 'distancia ' + x);
  assert.equal(m.speed(Math.abs(x) / 40), old.speed(Math.abs(x) / 40), 'velocidad ' + x);
  assert.equal(m.height(x), Math.round(x) + ' m');
  assert.equal(m.height(x, 1), old.number(x, 1) + ' m');
  assert.equal(m.length(x), old.number(x, 1) + ' m');
  assert.equal(m.degrees(x), old.number(x, 1) + '°');
  assert.equal(m.speed(Math.abs(x), 1), old.number(Math.abs(x) * 3.6, 1) + ' km/h');
}
for (let v = 1530; v <= 2670; v += 60)
  assert.equal(m.heightParts(v, 0, true)[0], v.toLocaleString('es-ES', { useGrouping: 'always' }));
assert.equal(m.distance(1340.4, { long: true, digits: 1 }), '1,3 km');
assert.equal(m.distance(340, { long: true }), '0,34 km');
assert.equal(m.roughSpeed(40 / 3.6), '40\u00a0km/h');
assert.equal(m.roughLength(30), '30\u00a0m');
assert.deepEqual(m.progressParts(12, 30), ['12', '30', 'm']);
// Tramos, cotas de la lectura del perfil, reglas de los planos y la tabla de
// patines, como los escribía cada sitio.
const fourDigits = (v) => String(Math.round(v)).replace(/^(\d)(\d{3})$/, '$1.$2');
for (let i = 0; i < 2000; i++) {
  const x = Math.random() * 9999;
  assert.equal(m.span(x, true), fourDigits(x) + ' m', 'cota ' + x);
  assert.equal(m.spanRange(x, x + 50), Math.round(x) + '–' + Math.round(x + 50) + ' m');
}
const fits = (t) => t >= 150;
assert.deepEqual(m.ruler([50, 100, 200, 500, 1000], fits), [200, '200 m']);
assert.deepEqual(
  m.ruler([50, 100, 200, 500, 1000], () => false),
  [1000, '1000 m']
);
assert.deepEqual(
  m.ruler(
    [1000],
    () => true,
    (v) => (v === 1000 ? '1 km' : v + ' m')
  ),
  [1000, '1 km']
);
assert.equal(m.area(52), '52 km²');
assert.equal(m.plain(0.5), '0,5');
assert.equal(m.plain(2), '2');
assert.equal(m.kmh(28.8, 1), '28,8 km/h');

// En inglés, punto decimal y coma en los miles.
useLanguage('en');
assert.equal(m.number(0.84, 1), '0.8');
assert.equal(m.number(1530), '1,530');
assert.equal(m.number(-1234.56, 1), '-1,234.6');
assert.equal(m.number(123456.789, 2), '123,456.79');
assert.equal(m.distance(1340), '1.34 km');
assert.equal(m.height(2630), '2,630 m');
assert.equal(m.degrees(12.345), '12.3°');

// Imperial: mph, ft y mi, en los dos idiomas. Los umbrales se escriben
// redondeados y lo recorrido hacia una meta, a su escala.
m.useUnits('imperial');
assert.equal(m.speed(40 / 3.6), '25 mph');
assert.equal(m.speed(100 / 3.6), '62 mph');
assert.equal(m.speedUnit(), 'mph');
assert.equal(m.distance(1340), '0.83 mi');
assert.equal(m.distance(100), '328 ft');
assert.equal(m.distance(160), '525 ft');
assert.equal(m.distance(161), '0.10 mi');
assert.equal(m.distance(500, { long: true, digits: 1 }), '0.3 mi');
assert.equal(m.height(372), '1,220 ft');
assert.equal(m.heightParts(2670, 0, true)[0], '8,760');
assert.equal(m.length(0.8), '2.6 ft');
assert.equal(m.length(3.4), '11.2 ft');
assert.equal(m.roughSpeed(40 / 3.6), '25\u00a0mph');
assert.equal(m.roughSpeed(30 / 3.6), '20\u00a0mph');
assert.equal(m.roughLength(30), '100\u00a0ft');
assert.equal(m.roughLength(50), '160\u00a0ft');
assert.deepEqual(m.progressParts(30, 30), ['100', '100', 'ft']);
assert.deepEqual(m.progressParts(15, 30), ['50', '100', 'ft']);
assert.deepEqual(m.progressParts(29.9, 30), ['100', '100', 'ft']);
assert.deepEqual(m.progressParts(29, 30), ['97', '100', 'ft']);
assert.equal(m.span(100), '328 ft');
assert.equal(m.spanRange(0, 50), '0–164 ft');
assert.deepEqual(
  m.ruler([50, 100], (v) => v >= 100),
  [152.4, '500 ft']
);
assert.deepEqual(
  m.ruler([50, 100], (v) => v >= 700),
  [804.672, '0.5 mi']
);
assert.deepEqual(
  m.ruler([50, 100], (v) => v >= 900),
  [1609.344, '1 mi']
);
assert.equal(m.ruler([50, 100], () => false)[1], '2 mi');
assert.equal(m.area(52), '20 sq mi');
assert.equal(m.plain(0.5), '0.5');
assert.equal(m.kmh(28.8, 1), '17.9 mph');
const labels = [{ dataset: { unit: 'speed' } }, { dataset: { unit: 'height' } }];
m.unitLabels({ querySelectorAll: () => labels });
assert.deepEqual(
  labels.map((el) => el.textContent),
  ['mph', 'ft']
);
useLanguage('es');
assert.equal(m.length(0.8), '2,6 ft');
assert.equal(m.height(372), '1220 ft');
assert.equal(m.distance(1340), '0,83 mi');
assert.equal(m.degrees(12.345), '12,3°');
m.useUnits('metrico');
// Sin almacenamiento, elegir sistema vale para la visita.
m.setUnits('imperial');
assert.equal(m.units(), 'imperial');
m.setUnits('cualquiera');
assert.equal(m.units(), 'metrico');

console.log(
  'Idiomas · ' +
    Object.keys(es).length +
    ' frases en los dos catálogos, ' +
    Object.keys(devices).length +
    ' idiomas de dispositivo y las cifras en español idénticas a las de antes.'
);
