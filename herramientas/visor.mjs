import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));

// Documento portátil. No depende de dist/, de un servidor ni de una CDN.
// El mismo visor se usa en disco, al incrustar informes y en servir.mjs.
export async function viewer(reports = [], business = false) {
  const bundle = await build({
    entryPoints: [path('visor_observacion.js')],
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'es2020',
  });
  const read = (file) => readFile(path(file), 'utf8');
  const fonts = [
    '@fontsource-variable/inter-tight',
    '@fontsource/barlow-condensed',
    '@fontsource/ibm-plex-mono',
  ];
  const names = [
    'inter-tight-latin-wght-normal',
    'barlow-condensed-latin-800-italic',
    'ibm-plex-mono-latin-500-normal',
  ];
  const sources = await Promise.all(
    fonts.map((font, i) =>
      readFile(path('../node_modules/' + font + '/files/' + names[i] + '.woff2'), 'base64')
    )
  );
  const licenses = await Promise.all(fonts.map((font) => read('../node_modules/' + font + '/LICENSE')));
  const css = (await read('observatorio.css')).replace(/@fuente(\d)/g, (_, i) => sources[i]);
  return (await read('observatorio.html'))
    .replace('<!--NEGOCIO-->', business ? '<a href="./negocio/" class="business" target="_blank" rel="noopener">Audiencia y difusión ↗</a>' : '')
    .replace('/*STYLE*/', () => css)
    .replace('/*APP*/', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'))
    .replace('/*LICENSES*/', () => licenses.join('\n\n'))
    .replace('/*REPORTS*/', () => JSON.stringify(reports).replaceAll('<', '\\u003c'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = 'Observatorio-Cerler.html';
  await writeFile(file, await viewer());
  console.log(file);
}
