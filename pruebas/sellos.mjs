import assert from 'node:assert/strict';
import { sello } from '../fuentes/sellos.js';

const ids = [
  'arista',
  'bruma',
  'umbra',
  'ritmo',
  'duna',
  'orbita',
  'primera',
  'virajes',
  'limpia',
  'pistas',
  'remontes',
  'valle',
];
const dibujos = new Set();

for (const id of ids) {
  const svg = sello(id);
  const raiz = svg.match(/^<svg\b[^>]*>/)?.[0];
  assert.ok(raiz && svg.endsWith('</svg>'), id);
  assert.match(raiz, / viewBox="0 0 96 96"/, id);
  assert.match(raiz, / aria-hidden="true"/, id);
  assert.match(raiz, / focusable="false"/, id);
  assert.match(raiz, / fill="currentColor"/, id);
  assert.doesNotMatch(raiz, /\s(width|height|style)=/, id);
  assert.match(svg, /var\(--stamp-accent,currentColor\)/, id);
  for (const [, tinta] of svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)) {
    assert.ok(['currentColor', 'var(--stamp-accent,currentColor)', 'none'].includes(tinta), id);
  }

  // El mismo sello puede estar a la vez en la ficha y en el cuaderno.
  assert.equal(sello(id), svg);
  assert.doesNotMatch(svg, /\s(id|[\w:]*href|on\w+)=|url\(|<(use|image|script|text|style)\b/i, id);
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, id);
  // Compara los trazados, sin contar como diferencia un cambio de tinta.
  const trazos = Array.from(svg.matchAll(/ d="([^"]+)"/g), ([, d]) => d);
  assert.ok(trazos.length > 2, `${id} sólo tiene el marco`);
  dibujos.add(trazos.join(' '));
}
assert.equal(dibujos.size, ids.length);

for (const id of ['', '__proto__', 'constructor', 'toString', '<svg>', null, undefined, ['arista']]) {
  assert.equal(sello(id), '');
}
console.log('Sellos ·', dibujos.size, 'ilustraciones únicas en dos tintas, sin referencias externas');
