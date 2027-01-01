import fs from 'node:fs';
import { transform } from 'esbuild';
import { deflateSync, inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { makePreviews, makeValleyLight } from './mipmaps.mjs';
import { packSnow } from './nieve.mjs';
import { CIRCUITS, DEFAULT } from '../fuentes/circuitos.js';
import { touchControls } from '../fuentes/tactil.js';
import { appIcon as iconSvg } from '../fuentes/pantalla_inicio.js';
import { SITE, cardTags } from './sitio.mjs';

// Se ejecuta al leer la cabecera. La primera pista viaja junto a la estación
// y el programa consume ambas respuestas, también con la caché desactivada.
// Las preferencias de Alta y Ultra evitan pedir los cuatro mapas reducidos.
function preloadStation(id, images, touch, challenges) {
  const tag = document.currentScript;
  const log = globalThis.cerlerObserva;
  log?.boot('precarga');
  const request = (url) => fetch(url).catch(() => {
    log?.event('precarga.reintento', { resource: log.asset(url) }, 'warn');
    return null;
  });
  const params = new URLSearchParams(location.search);
  const trial = params.get('medir');
  const guided = ['ampriu', 'bosque', 'cogulla', 'sesion'].includes(trial);
  const input = globalThis.navigator;
  const apple =
    /iPhone|iPad|iPod/i.test(input?.userAgent) ||
    (input?.platform === 'MacIntel' && input.maxTouchPoints > 1);
  const boot = (tag.boot = { apple, safe: params.get('seguro') === '1' });
  // Si el sistema mata la pestaña, no quedan promesas ni eventos de error
  // que atender. La siguiente carga de esta pestaña puede evitar WebGL.
  if (apple && !guided) {
    const key = 'cerler.arranque.1';
    const stamp = Date.now();
    try {
      const age = stamp - Number(sessionStorage.getItem(key));
      if (age >= 0 && age < 120000) {
        boot.safe = true;
        log?.event('arranque.compatible', { reason: 'interrumpido' });
      }
      sessionStorage.setItem(key, String(stamp));
      boot.finish = () => {
        try {
          if (sessionStorage.getItem(key) === String(stamp)) sessionStorage.removeItem(key);
        } catch {
          // La privacidad del navegador puede cambiar con la página abierta.
        }
      };
      globalThis.addEventListener?.('pagehide', boot.finish, { once: true });
    } catch {
      // La opción explícita sigue funcionando sin almacenamiento.
    }
  }
  tag.pending = request(tag.dataset.src);
  let quality = params.get('calidad');
  if (!guided) {
    let options;
    try {
      options = JSON.parse(localStorage.getItem('cerler.v1.options'));
    } catch {
      // El almacenamiento puede estar desactivado o contener preferencias antiguas.
    }
    quality = options?.quality;
    const pistes = JSON.parse(tag.dataset.snow);
    // Un enlace de reto (?reto=ampriu) sale en su pista. Mismas condiciones
    // que challengeFrom: sin # en la dirección y fuera de las mediciones.
    const slug = params.get('reto');
    const challenge =
      !location.hash && !params.has('medir') && Object.prototype.hasOwnProperty.call(challenges, slug);
    tag.first = challenge
      ? challenges[slug]
      : Number.isInteger(options?.track) && pistes[options.track]
        ? options.track
        : id;
    tag.pendingSnow = request(pistes[tag.first]);
  }
  // Una preferencia de Ultra guardada en otro arranque no debe provocar que
  // la portada del teléfono descomprima todo el valle mientras se abre.
  boot.limit = boot.safe || (apple && !guided && params.get('detalle') !== 'total');
  const mobile =
    boot.limit || (touch && params.get('detalle') !== 'total' && quality !== 'alta' && quality !== 'ultra');
  for (const pair of images) {
    const hint = document.createElement('link');
    hint.rel = 'preload';
    hint.as = 'image';
    hint.href = pair[mobile ? 0 : 1];
    document.head.appendChild(hint);
  }
}

// Las coordenadas de Blender ya están cuantizadas a milímetros. Guardar
// diferencias enteras exactas antes de DEFLATE, como se hace con las cotas.
function meshDeltas(part) {
  const { n, j } = part;
  const data = inflateSync(Buffer.from(part.mesh, 'base64'));
  for (const [offset, count] of [
    [0, 3 * n],
    [14 * n, j],
  ]) {
    const raw = new Uint16Array(data.buffer, data.byteOffset + offset, count).slice();
    let last = 0;
    for (let i = 0; i < count; i++) {
      const diff = ((raw[i] - last) << 16) >> 16;
      const code = (diff << 1) ^ (diff >> 15);
      data[offset + i] = code;
      data[offset + count + i] = code >>> 8;
      last = raw[i];
    }
  }
  return { ...part, delta: true, mesh: deflateSync(data, { level: 9 }).toString('base64') };
}

// El icono de la pantalla de inicio es la montaña de la pestaña, sin
// esquinas: iOS y Android ponen las suyas. `scale` deja la montaña dentro de
// lo que no recortan. Para la máscara adaptable de Android cabe en el
// círculo central.
const appIcon = (size, scale) =>
  sharp(Buffer.from(iconSvg({ size, scale })))
    .png({ compressionLevel: 9 })
    .toBuffer();

// El ejecutable local se sigue pudiendo abrir con doble clic. Al servirlo
// por HTTP, el navegador puede guardar en caché y descodificar cada imagen por separado.
export async function writeWeb({ template, styleTemplate, fonts, startup, terrain, daySnow, seal }) {
  const dist = 'dist/';
  const files = new Map();
  for (const dir of ['recursos', 'terreno']) fs.mkdirSync(dist + dir, { recursive: true });
  const put = (name, value) => {
    // Los bancos de comparación pueden guardar enlaces duros a la entrega anterior.
    const temp = dist + name + '.' + process.pid;
    fs.writeFileSync(temp, value);
    fs.renameSync(temp, dist + name);
    const revision = /\.(?:html|js|mp3)$/.test(name)
      ? null
      : createHash('sha256').update(value).digest('hex').slice(0, 16);
    files.set(name, revision);
    return revision ? name + '?v=' + revision : name;
  };
  const pack = (name, value) => put(name + '.bin', deflateSync(JSON.stringify(value)));
  const image = (name, uri) => {
    if (!uri.startsWith('data:image/webp;base64,')) throw Error('Se esperaba una imagen WebP.');
    return put('recursos/' + name + '.webp', Buffer.from(uri.split(',')[1], 'base64'));
  };
  const { models: parts, passengers, ski, ...essential } = startup;
  // El navegador ya conoce la salida elegida antes de abrir la estación.
  // Cada pista conserva exactamente las cotas usadas por el juego local.
  const pistes = Object.fromEntries(
    Object.entries(ski).map(([id, snow]) => [id, pack('recursos/pista-' + id, snow)])
  );
  const models = Object.fromEntries(Object.entries(parts).map(([id, part]) => [id, meshDeltas(part)]));
  const initial = {
    ...essential,
    panorama: image('panoramica', startup.panorama),
    // Las nueve vistas de catálogo se piden de una en una al entrar en
    // Vestuario. Nunca se descargan para arrancar una bajada normal.
    wardrobe: Object.fromEntries(Object.entries(startup.wardrobe??{}).map(([name,src])=>[name,image('equipo-'+name,src)])),
    modelUrl: pack('recursos/modelos', { models, passengers }),
    preview: await makePreviews(startup, put),
    materials: Object.fromEntries(
      Object.entries(startup.materials).map(([name, src]) => [name, image(name, src)])
    ),
    terrain: {
      url: pack('terreno/base', terrain.layers.slice(0, 1)),
      valley: pack('terreno/valle', terrain.layers.slice(1)),
      light: image('luz', terrain.light),
      mobileLight: put('recursos/m_luz.webp', await makeValleyLight(terrain.light)),
      map: image('mapa', terrain.map),
    },
    dayUrl: put('terreno/jornada.bin', packSnow(daySnow)),
  };
  for (const name of ['light', 'map', 'cover', 'pines', 'horizon'])
    initial[name] = image(name, startup[name]);
  if (startup.music) put(startup.music, fs.readFileSync(startup.music));
  const url = pack('recursos/estacion', initial);
  const maps = ['horizon', 'cover', 'light', 'sol_lejano'].map((key) => [
    initial.preview[key],
    initial[key] ?? initial.materials[key],
  ]);
  const preload = await transform(
    `(${preloadStation})(${DEFAULT.id},${JSON.stringify(maps)},(${touchControls})(),${JSON.stringify(
      Object.fromEntries(CIRCUITS.map((c) => [c.slug, c.id]))
    )})`,
    {
      minify: true,
      target: 'es2020',
    }
  );
  const preloads =
    '<script id="dataset" data-snow=\'' +
    JSON.stringify(pistes) +
    '\' data-src="' +
    url +
    '" data-size="' +
    // La maqueta de la carga cuenta los bytes recibidos sobre este total.
    fs.statSync(dist + url.split('?')[0]).size +
    '">' +
    preload.code +
    '</script>';
  // Añadida a la pantalla de inicio, la web se abre sin las barras del
  // navegador. En iOS el título lo pone apple-mobile-web-app-title (index.html).
  // El manifiesto vive en recursos/ como todo lo versionado: sus rutas son
  // relativas a esa carpeta. Sólo lleva el nombre, que es el mismo en los dos
  // idiomas: por eso no dice en cuál está.
  const touchIcon = put('recursos/icono-180.png', await appIcon(180, 0.85));
  const inside = (src) => src.replace(/^recursos\//, '');
  const manifest = put(
    'recursos/manifiesto.webmanifest',
    JSON.stringify({
      name: SITE.title,
      short_name: SITE.title,
      start_url: '../',
      scope: '../',
      display: 'fullscreen',
      orientation: 'any',
      background_color: '#0a2740',
      theme_color: '#0a2740',
      icons: [
        { src: inside(put('recursos/icono-192.png', await appIcon(192, 0.85))), sizes: '192x192', type: 'image/png' },
        { src: inside(put('recursos/icono-512.png', await appIcon(512, 0.85))), sizes: '512x512', type: 'image/png' },
        {
          src: inside(put('recursos/icono-adaptable.png', await appIcon(512, 0.72))),
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    })
  );
  // El icono de iOS lo escribe la tarjeta, que también lleva el informe.
  const install = '<link rel="manifest" href="' + manifest + '">';
  const css = styleTemplate.replace(/@(inter|barlow|mono)\b/g, (_, name) =>
    put('recursos/' + name + '.woff2', fs.readFileSync('node_modules/' + fonts[name]))
  );
  const compact = await transform(css, { loader: 'css', minify: true, target: 'es2020' });
  // La tarjeta va justo detrás del título, antes de los estilos: algunos
  // lectores de enlaces sólo miran el principio del documento.
  const card = put('recursos/tarjeta.jpg', fs.readFileSync('datos/tarjeta.jpg'));
  const withCard = (page, title, description) =>
    page.replace('</title>', () => '</title>\n  ' + cardTags({ title, description, image: card, icon: touchIcon }));
  const html = withCard(template, SITE.title)
    // Iniciar la descarga en cuanto se instala el registro, sin esperar
    // a recibir y analizar la hoja de estilo de la estación.
    .replace('<style>/*STYLE*/', () => preloads + '\n  <style>/*STYLE*/')
    .replace('/*STYLE*/', () => compact.code)
    .replace('</head>', () => install + '\n</head>')
    .replace('<script type="application/json" id="dataset">/*DATA*/</script>', '');
  put('index.html', seal(html, 'web'));
  // El informe tiene el juego a su lado tanto en disco como en la web.
  const report = fs.readFileSync('Pendientes-Cerler.html', 'utf8');
  const reportTitle = report.match(/<title>([^<]*)<\/title>/)[1];
  put(
    'Pendientes-Cerler.html',
    withCard(
      report.replace('<html lang="es">', '<html lang="es" class="local">'),
      reportTitle,
      'Pendiente de cada pista de Cerler, metro a metro, en el terreno medido y en la nieve del juego.'
    )
  );
  for (let j = -7; j < 7; j++)
    for (let i = -8; i < 8; i++) {
      const tile = 'terreno/' + i + '_' + j + '.js';
      put(tile, fs.readFileSync(tile));
    }
  console.log('Web en dist/. El detalle del terreno se descarga al entrar en la estación.');
  return files;
}
