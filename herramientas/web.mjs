import fs from 'node:fs';
import { transform } from 'esbuild';
import { deflateSync } from 'node:zlib';

// El ejecutable local se sigue pudiendo abrir con doble clic. Al servirlo
// por HTTP, el navegador puede guardar en caché y descodificar cada imagen por separado.
export async function writeWeb({ template, styleTemplate, fonts, startup, terrain, daySnow }) {
  const dist = 'dist/';
  for (const dir of ['recursos', 'terreno']) fs.mkdirSync(dist + dir, { recursive: true });
  const put = (name, value) => {
    fs.writeFileSync(dist + name, value);
    return name;
  };
  const pack = (name, value) => put(name + '.bin', deflateSync(JSON.stringify(value)));
  const image = (name, uri) => {
    if (!uri.startsWith('data:image/webp;base64,')) throw Error('Se esperaba una imagen WebP.');
    return put('recursos/' + name + '.webp', Buffer.from(uri.split(',')[1], 'base64'));
  };
  const initial = {
    ...startup,
    // Las nueve vistas de catálogo se piden de una en una al entrar en
    // Vestuario. Nunca se descargan para arrancar una bajada normal.
    wardrobe: Object.fromEntries(Object.entries(startup.wardrobe??{}).map(([name,src])=>[name,image('equipo-'+name,src)])),
    materials: Object.fromEntries(
      Object.entries(startup.materials).map(([name, src]) => [name, image(name, src)])
    ),
    terrain: {
      url: pack('terreno/base', terrain.layers),
      light: image('luz', terrain.light),
      map: image('mapa', terrain.map),
    },
    dayUrl: pack('terreno/jornada', daySnow),
  };
  for (const name of ['light', 'map', 'cover', 'pines', 'horizon'])
    initial[name] = image(name, startup[name]);
  if (startup.music) fs.copyFileSync(startup.music, dist + startup.music);
  const url = pack('recursos/estacion', initial);
  // Iniciar una sola petición al leer la cabecera. WebKit podía volver a
  // descargar la estación al pasar de preload a fetch sin caché HTTP.
  const preloads = [
    '<script id="dataset" data-src="' +
      url +
      '" data-size="' +
      fs.statSync(dist + url).size +
      '">' +
      'document.currentScript.pending=fetch(document.currentScript.dataset.src).catch(()=>null)</script>',
    ...[initial.horizon, initial.cover, initial.light, initial.materials.sol_lejano].map(
      (src) => '<link rel="preload" as="image" fetchpriority="low" href="' + src + '">'
    ),
  ].join('\n');
  const css = styleTemplate.replace(/@(inter|barlow|mono)\b/g, (_, name) =>
    put('recursos/' + name + '.woff2', fs.readFileSync('node_modules/' + fonts[name]))
  );
  const compact = await transform(css, { loader: 'css', minify: true, target: 'es2020' });
  const html = template
    .replace('/*STYLE*/', () => compact.code)
    .replace('</head>', preloads + '\n</head>')
    .replace('<script type="application/json" id="dataset">/*DATA*/</script>', '');
  put('index.html', html);
  for (let j = -7; j < 7; j++)
    for (let i = -8; i < 8; i++) {
      const tile = 'terreno/' + i + '_' + j + '.js';
      fs.copyFileSync(tile, dist + tile);
    }
  console.log('Web en dist/. El detalle del terreno se descarga al entrar en la estación.');
}
