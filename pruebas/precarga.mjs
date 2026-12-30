// Se ejecuta sobre la cabecera que recibe el navegador. No inicia una GPU.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { runInNewContext } from 'node:vm';
import { CIRCUITS, DEFAULT } from '../fuentes/circuitos.js';

const root = process.argv[2] || fileURLToPath(new URL('../dist/', import.meta.url));
const web = (name) => readFileSync(resolve(root, name.split('?')[0]));
const documentText = web('index.html').toString();
const dataset = documentText.match(
  /<script id="dataset" data-snow='([^']+)' data-src="([^"]+)" data-size="(\d+)">([\s\S]*?)<\/script>/
);
assert.ok(dataset, 'Falta la cabecera de precarga. Compila primero con npm run build:web.');
const [, snow, src, size, script] = dataset;
// La maqueta de la carga reparte sus láminas sobre este total.
assert.equal(Number(size), web(src).length);
const station = JSON.parse(inflateSync(web(src)));
const cases = [
  [{}, true, '', '', true],
  [{ quality: 'alta' }, true, '', '', false],
  [{ quality: 'ultra' }, true, '', '', false],
  [{ quality: 'baja' }, true, '', '', true],
  [{ quality: 'media' }, false, '', '', false],
  [{ quality: 'media' }, true, '?detalle=total', '', false],
  [{ quality: 'media' }, true, '', '#cpu', true],
  [{ quality: 'alta' }, true, '?medir=ampriu', '', true],
  [{ quality: 'media' }, true, '?medir=sesion&calidad=ultra', '', false],
  [{ quality: 'alta' }, true, '?medir=1', '', false],
  [null, true, '', '', true],
  ['truncado', true, '', '', true],
  [{}, false, '', '', true, { maxTouchPoints: 5, userAgent: 'Linux; Android 14' }],
  [{}, false, '', '', true, { maxTouchPoints: 4, platform: 'MacIntel' }],
  [{}, false, '', '', true, { maxTouchPoints: 1, userAgentData: { mobile: true } }],
  [{}, false, '', '', false, { maxTouchPoints: 10, userAgent: 'Windows NT' }],
  [{}, false, '', '', false, { maxTouchPoints: 0, userAgent: 'Linux; Android 14' }],
  [{ quality: 'ultra' }, true, '', '', true, { userAgent: 'iPhone' }],
  [{ quality: 'alta' }, false, '', '', true, { platform: 'MacIntel', maxTouchPoints: 5 }],
  [{ quality: 'alta' }, true, '?detalle=total', '', false, { userAgent: 'iPad' }],
  [{ quality: 'alta' }, false, '?seguro=1', '', true],
];
let checks = 0;
for (const [options, coarse, search, hash, compact, navigator] of cases) {
  for (const track of [...CIRCUITS.map((c) => c.id), -1, null]) {
    const requests = [],
      hints = [];
    const tag = { dataset: { src, snow } };
    const guided = /medir=(sesion|ampriu)/.test(search);
    let reads = 0;
    runInNewContext(script, {
      document: {
        currentScript: tag,
        createElement: (n) => ({ name: n }),
        head: { appendChild: (link) => hints.push(link) },
      },
      location: { search, hash },
      navigator,
      URLSearchParams,
      matchMedia: () => ({ matches: coarse }),
      fetch: async (url) => {
        requests.push(url);
        return url;
      },
      localStorage: {
        getItem: (key) => {
          reads++;
          assert.equal(key, 'cerler.v1.options');
          if (!options) throw new Error('Almacenamiento desactivado');
          return options === 'truncado' ? '{' : JSON.stringify({ ...options, track });
        },
      },
    });
    assert.equal(await tag.pending, src);
    const piste =
      options && options !== 'truncado' && CIRCUITS.some((c) => c.id === track) ? track : DEFAULT.id;
    const first = JSON.parse(snow)[piste];
    assert.equal(reads, guided ? 0 : 1);
    assert.deepEqual(requests, guided ? [src] : [src, first]);
    assert.equal(await tag.pendingSnow, guided ? undefined : first);
    assert.ok(hints.every((link) => link.name === 'link' && link.rel === 'preload' && link.as === 'image'));
    assert.deepEqual(
      hints.map((h) => h.href),
      ['horizon', 'cover', 'light', 'sol_lejano'].map((k) =>
        compact ? station.preview[k] : (station[k] ?? station.materials[k])
      )
    );
    checks++;
  }
}
// Ejecutar el mismo programa que se envía al teléfono. Un cierre brusco
// deja la marca, una recarga voluntaria o una llegada completa la retiran.
let now = 500000;
const session = new Map();
function openTab() {
  const tag = { dataset: { src, snow } };
  let leave;
  runInNewContext(script, {
    document: { currentScript: tag, createElement: () => ({}), head: { appendChild() {} } },
    location: { search: '' },
    navigator: { userAgent: 'Mozilla/5.0 (iPhone)', maxTouchPoints: 5 },
    matchMedia: () => ({ matches: true }),
    URLSearchParams,
    fetch: async (url) => url,
    Date: { now: () => now },
    sessionStorage: {
      getItem: (key) => session.get(key) ?? null,
      setItem: (key, value) => session.set(key, value),
      removeItem: (key) => session.delete(key),
    },
    addEventListener(name, fn) {
      if (name === 'pagehide') leave = fn;
    },
  });
  return { ...tag.boot, leave };
}
const firstTab = openTab();
assert.equal(firstTab.safe, false);
assert.equal(session.size, 1);
now += 2500;
const retryTab = openTab();
assert.equal(retryTab.safe, true);
firstTab.finish();
assert.equal(session.size, 1);
retryTab.finish();
assert.equal(session.size, 0);
const healthyTab = openTab();
assert.equal(healthyTab.safe, false);
healthyTab.leave();
assert.equal(session.size, 0);
assert.equal(openTab().safe, false);
now += 121000;
assert.equal(openTab().safe, false);
const wasted = ['horizon', 'cover', 'light', 'sol_lejano'].reduce(
  (sum, k) => sum + web(station.preview[k]).length,
  0
);
console.log(
  'Cabecera ·',
  checks,
  'selecciones de pista y mapas,',
  wasted,
  'bytes de mapas reducidos omitidos con detalle completo. Recuperación y caducidad verificadas.'
);
