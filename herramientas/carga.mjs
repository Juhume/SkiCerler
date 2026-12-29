import { build } from 'esbuild';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = (path) => resolve(root, path);
const read = (name) => fs.readFileSync(file('fuentes/' + name), 'utf8');
const script = async (name) => {
  const code = await build({
    entryPoints: [file('fuentes/' + name + '.js')],
    format: 'iife',
    bundle: true,
    write: false,
    target: 'es2020',
    minify: true,
    legalComments: 'inline',
  });
  return code.outputFiles[0].text.replaceAll('</script', '<\\/script');
};

export async function loadingScreen() {
  const css = read('carga.css');
  const ride = await script('remonte_carga');
  const template = read('carga.html')
    .trimEnd()
    .replace('/*LIFT*/', () => ride);
  const html = template.replace('<!--DEMO_CONTROL-->', '').replace('<!--DEMO_SEEK-->', '');
  return { css, html, template };
}

export async function writeSample(name, screen, total) {
  const control =
    '<button type="button" id="demoButton"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path/></svg><span>Pausa</span></button>';
  const scrub =
    '<input id="demoScrub" type="range" min="0" step="1" value="0" aria-label="Recorrer la subida y la salida" data-count="' +
    total +
    '">';
  const content = screen.template
    .replace('<!--DEMO_CONTROL-->', control)
    .replace('<!--DEMO_SEEK-->', scrub);
  const notice = fs.readFileSync(file('node_modules/@fontsource/barlow-condensed/LICENSE'), 'utf8');
  const demo = await script('visor_remonte');
  const doc = `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f5f8fa"><title>Cerler · Subida a Cogulla</title>
<style>
*{box-sizing:border-box}body{margin:0}button{appearance:none;touch-action:manipulation}
[hidden]{display:none!important}
#stage{position:fixed;inset:0;isolation:isolate;overflow:hidden;container-type:size}
${screen.css}
#stage #splash{cursor:default}
#stage #demoButton{position:absolute;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));display:grid;place-items:center;width:44px;height:44px;color:#405c75;background:none;border:0;border-radius:50%;cursor:pointer}
#stage #demoButton:hover{background:#dbe6ed}
#stage #demoButton span{display:none}
#stage #demoScrub{position:absolute;left:15%;bottom:0;width:70%;height:28px;opacity:0;cursor:ew-resize;margin:0;accent-color:#172c44}
#stage #demoScrub:is(:focus-visible,:hover){opacity:1}
</style></head>
<body><main id="stage">${content}<noscript>Activa JavaScript para ver la subida.</noscript></main>
<script type="text/plain" id="licenses">Obra derivada del servicio MDT05 del IGN · Elevacion25830_5 · CC BY 4.0 scne.es
https://creativecommons.org/licenses/by/4.0/
${notice}</script><script>${demo}</script></body></html>`;
  fs.writeFileSync(name, doc);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeSample(process.argv[2] || file('Ver-remonte.html'), await loadingScreen(), 17);
}
