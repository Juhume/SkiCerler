import { build, transform } from 'esbuild';
import { writeWeb } from './web.mjs';
import { siteName, titleTag } from './sitio.mjs';
import { PEAKS } from '../fuentes/logo.js';
import { tabIcon } from '../fuentes/pantalla_inicio.js';
import { t } from '../fuentes/idioma.js';
import { viewer } from './visor.mjs';
import { loadingScreen, writeSample } from './carga.mjs';
import { checkMarkup, languageScript, sharedTexts, textsScript } from './textos.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { CIRCUITS, circuitCount } from '../fuentes/circuitos.js';
import { piezas } from '../fuentes/coleccion.js';
import { trajectories } from './trazadas.mjs';
import { classify } from './inventario.mjs';
import { ejes, perfiles } from '../fuentes/catalogo.js';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const require = createRequire(import.meta.url);
const icons = require('lucide');
const read = (f) => fs.readFileSync(f, 'utf8');
const b64 = (f) => fs.readFileSync(f).toString('base64');
const data = (f) => JSON.parse(read('datos/' + f + '.json'));
const img = (f) => 'data:image/webp;base64,' + b64('datos/' + f + '.webp');
const svg = (name) => {
  if (!icons[name]) throw Error('Falta el icono ' + name);
  const shapes = icons[name]
    .map(
      ([tag, props]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(props)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>'
    )
    .join('');
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    shapes +
    '</svg>'
  );
};
const list =
  'VolumeX Volume2 Check Trophy Timer Play Pause X RotateCcw ArrowUpRight ArrowRight ArrowLeft Home Camera FlagTriangleRight Navigation2 Settings2 Maximize Minimize Gamepad2 ChartNoAxesColumn Eye Footprints Check Circle CircleHelp ChevronRight ChevronLeft'.split(
    ' '
  );
const glyphs = Object.fromEntries(
  [
    ...list,
    'Shirt',
    'Backpack',
    'LockKeyhole',
    'LockKeyholeOpen',
    'Rotate3d',
    'ZoomIn',
    'ZoomOut',
    'CableCar',
    'Route',
    'Ticket',
    'Download',
    'Share2',
    'Link',
    'Ellipsis',
    'Image',
    'MountainSnow',
    'Map',
    'Medal',
    'Ghost',
    'CalendarDays',
    'Search',
    'MapPin',
    'ArrowDownRight',
    'Orbit',
    'Sun',
    'Sunrise',
    'Sunset',
    'Cloudy',
    'ChevronDown',
  ].map((s) => [s, svg(s)])
);
const fonts = {
  inter: '@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2',
  barlow: '@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff2',
  mono: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
};
const ascent = await loadingScreen();
const styleTemplate =
  read('fuentes/estilo.css') +
  '\n' +
  read('fuentes/carrera.css') +
  '\n' +
  read('fuentes/hojas.css') +
  '\n' +
  read('fuentes/parciales.css') +
  read('fuentes/repeticion.css') +
  '\n' +
  read('fuentes/jornada.css') +
  '\n' +
  read('fuentes/travesia.css') +
  '\n' +
  read('fuentes/montana.css') +
  '\n' +
  read('fuentes/portada.css') +
  '\n' +
  read('fuentes/probador.css') +
  '\n' +
  read('fuentes/temporada.css') +
  '\n' +
  ascent.css;
const style = styleTemplate.replace(
  /@(inter|barlow|mono)\b/g,
  (_, font) => 'data:font/woff2;base64,' + b64('node_modules/' + fonts[font])
);
const libraries = [
  'three',
  'fflate',
  'lucide',
  '@fontsource-variable/inter-tight',
  '@fontsource/barlow-condensed',
  '@fontsource/ibm-plex-mono',
];
const legal = libraries.map((n) => n + '\n' + read('node_modules/' + n + '/LICENSE')).join('\n\n');
fs.writeFileSync('LICENCIAS.txt', legal);
const pages = read('fuentes/index.html')
  .replaceAll('<!--NOMBRE-->', () => siteName())
  .replace('<!--TRAVESIA-->', () => read('fuentes/travesia.html'))
  .replace('<!--CARGA-->', () => read('fuentes/carga.html'));
const unsaid = checkMarkup(pages);
if (unsaid.length) throw Error('Textos del HTML distintos de es.js:\n' + unsaid.join('\n'));
// Los dos idiomas: la decisión en la cabecera y los textos delante de la carga.
const chooser = await languageScript();
const out = await build({
  entryPoints: ['fuentes/app.js'],
  outfile: 'juego.js',
  sourcemap: 'external',
  sourcesContent: false,
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  legalComments: 'inline',
  write: false,
  loader: { '.glsl': 'text' },
  plugins: [sharedTexts],
});
const observer = await transform(read('fuentes/diagnostico.js') + '\n' + read('fuentes/panel_medida.js'), {
  minify: true,
  target: 'es2020',
});
const measure = ("if(new URLSearchParams(location.search).has('medir')){" + observer.code + '}').replaceAll(
  '</script',
  '<\\/script'
);
const js = out.outputFiles.find((f) => f.path.endsWith('.js')).text.replaceAll('</script', '<\\/script');
// El mapa y las posiciones pertenecen a la compilación local. Nunca se
// publican en dist ni se incluye una ruta local en el informe de un jugador.
const maps = '.cache/observabilidad/';
fs.mkdirSync(maps, { recursive: true });
const sourceMap = out.outputFiles.find((f) => f.path.endsWith('.map')).contents;
const mapId = createHash('sha256').update(sourceMap).digest('hex').slice(0, 16);
fs.writeFileSync(maps + 'juego.js.map', sourceMap);
function seal(html, edition) {
  const hash = createHash('sha256').update(html).digest('hex').slice(0, 12);
  const offset = html.slice(0, html.indexOf('<script id="juego">')).split('\n').length;
  fs.writeFileSync(maps + edition + '.json', JSON.stringify({ build: hash, offset, mapId }));
  return html.replace('__BUILD__', hash).replace('__EDITION__', edition);
}
async function bundle(entry, define = {}, plugins = []) {
  const result = await build({
    entryPoints: ['fuentes/' + entry + '.js'],
    define,
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    write: false,
    loader: { '.glsl': 'text' },
    plugins: [
      ...plugins,
      {
        name: 'estilos-en-texto',
        setup(builder) {
          builder.onLoad({ filter: /\.css$/ }, async ({ path }) => {
            const sheet = await transform(read(path), { loader: 'css', minify: true, target: 'es2020' });
            return { contents: sheet.code, loader: 'text' };
          });
        },
      },
    ],
  });
  return result.outputFiles[0].text.replaceAll('</script', '<\\/script');
}
const [worker, passengers, snowWorker] = await Promise.all(
  ['decoder', 'pasajeros', 'preparacion'].map((entry) => bundle(entry))
);
const [monitor, panel] = await Promise.all([bundle('observador'), bundle('panel_observacion')]);
const base = read('fuentes/index.html')
  .replace('__VERSION__', () => JSON.parse(read('package.json')).version)
  .replace('/*OBSERVAR*/', () => monitor)
  .replace('/*PANEL_OBSERVACION*/', () => panel)
  .replace('/*MEDIR*/', () => measure)
  .replace('<!--IDIOMA-->', () => chooser)
  .replace('<!--DESCRIPCION-->', () => t('sitio.descripcion', { pistas: circuitCount() }))
  .replace('<!--SITIO-->', () => titleTag())
  .replace('<!--ICONO-->', () => tabIcon())
  .replace('<!--CUMBRES-->', () => PEAKS)
  .replaceAll('<!--NOMBRE-->', () => siteName())
  .replace('<!--TRAVESIA-->', () => read('fuentes/travesia.html'))
  .replace('<!--CARGA-->', () => textsScript() + ascent.html)
  .replace('</body>', '<script type="text/plain" id="licenses">' + legal + '</script></body>')
  .replace(/\{\{(\w+)\}\}/g, (_, name) => svg(name));
const daySnow = data('nieve_jornada');
const args = process.argv.slice(2);
// Solo estos cuatro ejes necesitan lectura interactiva a resolución de un metro.
const profiles = perfiles(data('perfiles'));
for (const { id, title } of CIRCUITS) {
  const csv = read('datos/Perfil_' + title + '.csv')
    .trim()
    .split(/\r?\n/);
  const samples = csv.slice(1).map((row) => {
    const [plan, distance, , , elevation] = row.split(',').map(Number);
    return [distance, plan, elevation].map((n) => Math.round(n * 100));
  });
  const p = profiles[id];
  if (
    !samples.length ||
    Math.abs(samples.at(-1)[0] / 100 - p.distance) > 0.06 ||
    samples.some(
      (row, i) =>
        !row.every(Number.isFinite) ||
        (i > 0 && (row[0] <= samples[i - 1][0] || row[1] <= samples[i - 1][1]))
    )
  )
    throw Error('Perfil incoherente de ' + title);
  p.samples = samples;
}
const references = data('referencias');
const paths = ejes(classify(references.paths));
const common = {
  ...references,
  paths,
  profiles,
  icons: glyphs,
  wardrobe: Object.fromEntries(
    ['all', ...Object.keys(piezas), 'glasses']
      .filter((p) => fs.existsSync('datos/equipo-' + p + '.webp'))
      .map((p) => [p, img('equipo-' + p)])
  ),
  layers: data('ligero'),
  forest: data('copas'),
  visitors: trajectories(paths, data('circuitos')),
  resort: data('estacion'),
  models: {
    ...data('sillas'),
    ...data('terminales'),
    ...data('telesquis'),
    ...data('accesos'),
    ...data('canones'),
    ...data('pinos'),
  },
  scree: data('canchales'),
  cover: img('ambiente'),
  pines: img('coniferas'),
  horizon: img('horizonte'),
  light: img('luz_min'),
  materials: Object.fromEntries(
    [
      'sol',
      'sol_lejano',
      'arboleda',
      'nieve',
      'roca',
      'madera',
      'muro',
      'corteza',
      'manana',
      'dia',
      'tarde',
      'nublado',
    ].map((n) => [n, img(n)])
  ),
  map: img('mapa_min'),
  raster: fs.existsSync('datos/raster.wasm') ? b64('datos/raster.wasm') : null,
};
function payload(mini, frame, cinema = false) {
  return {
    ...common,
    panorama: frame ? null : img('panoramica'),
    ...(cinema ? terrain() : {}),
    cinema,
    music: frame ? null : mini ? 'data:audio/mpeg;base64,' + b64('datos/altura.mp3') : 'terreno/altura.mp3',
    mini,
    frame,
    daySnow: mini ? daySnow : null,
    snowWorker: frame ? null : snowWorker,
    worker: frame ? null : worker,
    passengers: frame ? null : passengers,
    ski: data('circuitos'),
  };
}
function write(name, mini, frame, cinema = false) {
  const json = JSON.stringify(payload(mini, frame, cinema)).replaceAll('<', '\\u003c');
  const css =
    style +
    (frame
      ? '\n#stage{position:relative;inset:auto;width:auto;height:574px;border-radius:var(--radius,14px)}@media(max-width:520px){#stage{height:602px}}'
      : '');
  const template = cinema
    ? base
        .replace(/<title>.*?<\/title>/, '<title>Travesía · Cerler</title>')
        .replace(
          /<meta name="description" content="[^"]*">/,
          '<meta name="description" content="Recorre Cerler de la mañana al atardecer en doce bajadas y nueve remontes. Elige cámara y toma los mandos cuando quieras.">'
        )
    : base;
  const html = template
    .replace('/*STYLE*/', () => css)
    .replace('/*DATA*/', () => json)
    .replace('/*APP*/', () => js);
  fs.writeFileSync(name, seal(html, frame ? 'vista' : cinema ? 'travesia' : mini ? 'ligero' : 'local'));
  console.log(name, (html.length / 1048576).toFixed(2) + ' MiB');
}
if (!args.includes('--ligero')) {
  fs.mkdirSync('terreno', { recursive: true });
  fs.writeFileSync('terreno/jornada.js', 'window.cerlerSnow(' + JSON.stringify(daySnow) + ');\n');
  fs.copyFileSync('datos/altura.mp3', 'terreno/altura.mp3');
  write('index.html', false, false);
}
write('Cerler-ligero.html', true, false);
write('Travesia-Cerler.html', true, false, true);
write('datos/Vista.html', true, true);
fs.writeFileSync('Observatorio-Cerler.html', await viewer());
// Los perfiles se consultan aparte. Ni la descarga inicial ni la partida
// necesitan las series de cotas, que ya se calcularon sobre el MDT.
if (!args.includes('--ligero') || args.includes('--web')) {
  const fichas = read('datos/perfil_pistas.json').trim().replaceAll('<', '\\u003c');
  const report = read('herramientas/perfil_pistas.html').replace('/*FICHAS*/null', () => fichas);
  fs.writeFileSync('Pendientes-Cerler.html', report);
}
if (args.includes('--visor-carga'))
  await writeSample('Ver-maqueta.html', ascent, 5 + Object.keys(common.materials).length);
function terrain() {
  return { layers: data('niveles'), light: img('luz'), map: img('mapa') };
}
if (args.includes('--web')) {
  const share =
    '<button class="round" id="shareGame" data-action="compartir" data-t-aria="compartir.titulo" aria-label="' +
    t('compartir.titulo') +
    '" data-t-title="compartir.titulo" title="' +
    t('compartir.titulo') +
    '" aria-haspopup="dialog">' +
    glyphs.Share2 +
    '</button>';
  const audience = args.includes('--negocio') ? '1' : '0';
  const diffusion = await bundle('difusion', { CERLER_NEGOCIO: audience }, [sharedTexts]);
  // La edición de disco y la web estática no incorporan el cliente de red.
  const ranking = !args.includes('--sin-clasificacion');
  const before = '<script id="difusion" data-negocio="' + audience + '">' + diffusion + '</script>\n' +
    (ranking ? '<script id="clasificacion">' + await bundle('clasificacion', {}, [sharedTexts]) + '</script>\n' : '');
  const files = await writeWeb({
    template: base
      .replace('<!--COMPARTIR-->', () => share)
      .replace('<script id="juego">', (tag) => before + tag)
      .replace('/*APP*/', () => js),
    seal,
    styleTemplate: styleTemplate + '\n' + read('fuentes/difusion.css') +
      (ranking ? '\n' + read('fuentes/clasificacion.css') : ''),
    fonts,
    startup: payload(false, false),
    terrain: terrain(),
    daySnow,
  });
  if ((args.includes('--preparar-negocio') && audience === '1') || (args.includes('--preparar-clasificacion') && ranking)) {
    const { prepare } = await import('./negocio/preparar.mjs');
    const version = JSON.parse(read('package.json')).version;
    const target = await prepare(files, version, root, process.env.CERLER_BASE_PUBLICADA, {
      business: audience === '1', ranking,
    });
    console.log('Copia local para Vercel sin publicar · ' + target);
  }
}
if (!args.includes('--ligero') && (!args.includes('--rapido') || !fs.existsSync('terreno/base.js'))) {
  fs.mkdirSync('terreno', { recursive: true });
  fs.writeFileSync('terreno/base.js', 'window.cerlerBase(' + JSON.stringify(terrain()) + ');\n');
}
