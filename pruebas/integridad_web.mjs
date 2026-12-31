// Compara los datos de las dos ediciones después de deshacer el empaquetado.
// npm run build:web && node pruebas/integridad_web.mjs [directorio-de-referencia]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inflateSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { classify } from '../herramientas/inventario.mjs';
import { ejes } from '../fuentes/catalogo.js';
import { Part } from '../fuentes/taller.js';
import { openGrid } from '../fuentes/nieve.js';
import { readSnow } from '../fuentes/teselas_nieve.js';
import { resourceName } from '../fuentes/recurso.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const previous = resolve(process.argv[2] || root);
const old = (name) => fs.readFileSync(resolve(previous, name));
const web = (name) => fs.readFileSync(resolve(root, 'dist', name.split('?')[0]));
const decode = (path) => JSON.parse(inflateSync(web(path)));
function dataset(raw) {
  const block = raw
    .toString()
    .split('<script type="application/json" id="dataset">')[1]
    .split('</script>')[0];
  return JSON.parse(block);
}
function payload(file, func) {
  const str = old('terreno/' + file + '.js')
    .toString()
    .trim();
  const start = 'window.' + func + '(';
  assert.ok(str.startsWith(start) && str.endsWith(');'));
  return JSON.parse(str.slice(start.length, -2));
}
function compare(label, a, b) {
  assert.ok(isDeepStrictEqual(a, b), 'Distinto contenido de ' + label);
}
const local = dataset(old('index.html'));
const page = web('index.html').toString();
const monitor = page.indexOf('id="observador"');
assert.ok(monitor >= 0 && monitor < page.indexOf('id="dataset"'));
assert.ok(page.indexOf('id="dataset"') < page.indexOf('<style>'), 'La precarga debe preceder a los estilos');
assert.match(page, /data-build="[a-f0-9]{12}" data-edition="web"/);
assert.ok(!page.includes('sourceMappingURL=') && !page.includes('/*OBSERVAR*/'));
for (const folder of ['recursos', 'terreno']) {
  for (const file of fs.readdirSync(resolve(root, 'dist', folder))) {
    assert.equal(resourceName(folder + '/' + file + '?v=prueba'), file, 'Recurso sin identificar · ' + file);
  }
}
assert.match(page, /data-src="recursos\/estacion\.bin\?v=[0-9a-f]{16}"/);
assert.equal(page.match(/id="dataset"/g)?.length, 1);
assert.equal(page.match(/recursos\/estacion\.bin/g)?.length, 1);
assert.ok(page.indexOf('id="dataset"') < page.indexOf('</head>'));
assert.ok(!page.includes('data:image/webp;base64,'));
assert.ok(!page.includes('/*DATA*/') && !page.includes('/*STYLE*/'));
const { dayUrl, modelUrl, preview, terrain: urls, ...initial } = decode('recursos/estacion.bin');
assert.ok(web(urls.mobileLight).length < web(urls.light).length);
const pistes = JSON.parse(page.match(/data-snow='([^']+)'/)[1]);
initial.ski = Object.fromEntries(Object.entries(pistes).map(([id, url]) => [id, decode(url)]));
Object.assign(initial, decode(modelUrl));
compare('el catálogo', Object.keys(local.models), Object.keys(initial.models));
for (const [name, part] of Object.entries(initial.models))
  compare(
    'los vértices, normales, ejes e índices de ' + name,
    new Part(local.models[name]),
    new Part(part)
  );
delete initial.models;
delete local.models;
for (const [name, url] of Object.entries(preview)) {
  const full = initial[name] ?? initial.materials[name];
  assert.ok(web(url).length < web(full).length, name);
}
const uri = (key) => 'data:image/webp;base64,' + web(key).toString('base64');
const images = ['light', 'cover', 'horizon', 'pines', 'map'];
for (const key of images) initial[key] = uri(initial[key]);
// La panorámica se descarga al abrir el plano. El archivo sin conexión la
// lleva integrada y ambos deben contener la misma imagen, incluido su tamaño.
assert.match(initial.panorama, /^recursos\/panoramica\.webp\?v=[0-9a-f]{16}$/);
initial.panorama = uri(initial.panorama);
for (const key of Object.keys(initial.materials)) initial.materials[key] = uri(initial.materials[key]);
assert.equal(Object.keys(initial.wardrobe).length,9);
for (const key of Object.keys(initial.wardrobe)) initial.wardrobe[key]=uri(initial.wardrobe[key]);
compare('la estación de inicio', local, initial);
compare(
  'los trazados y las dificultades',
  ejes(classify(JSON.parse(fs.readFileSync(resolve(root, 'datos/referencias.json'))).paths)),
  initial.paths
);
assert.ok(web(initial.music).equals(old(local.music)), 'Música opcional de Travesía');
const terrain = {
  layers: [...decode(urls.url), ...decode(urls.valley)],
  light: uri(urls.light),
  map: uri(urls.map),
};
compare('las tres mallas de relieve, luz y mapa', payload('base', 'cerlerBase'), terrain);
compare(
  'la nieve de Jornada',
  await openGrid(payload('jornada', 'cerlerSnow')),
  await openGrid(readSnow(web(dayUrl)))
);
for (let j = -7; j < 7; j++)
  for (let i = -8; i < 8; i++) {
    const path = 'terreno/' + i + '_' + j + '.js';
    assert.ok(web(path).equals(old(path)), path);
  }
console.log(
  'Datos idénticos · ' +
    (images.length + Object.keys(initial.materials).length) +
    ' imágenes iniciales, panorámica, nueve hojas de vestuario, perfiles, modelos, nieve de Jornada, mapas y 224 teselas.'
);
