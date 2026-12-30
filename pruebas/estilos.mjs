// Una lista de condiciones en @container (separadas por comas) es sintaxis
// reciente. El navegador que no la conoce descarta el bloque entero y no avisa:
// así llegó a Safari el vestuario vertical con el reparto de escritorio.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const carpeta = new URL('../fuentes/', import.meta.url);
const hojas = fs.readdirSync(carpeta).filter((f) => f.endsWith('.css'));
let bloques = 0;
for (const hoja of hojas) {
  const css = fs.readFileSync(new URL(hoja, carpeta), 'utf8').replace(/\/\*[^]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  for (const { 1: condicion, index } of css.matchAll(/@container([^{]*)\{/g)) {
    const linea = css.slice(0, index).split('\n').length;
    // Las comas de una función, como clamp(), van entre paréntesis.
    let nivel = 0;
    for (const c of condicion) {
      nivel += c === '(' ? 1 : c === ')' ? -1 : 0;
      assert(c !== ',' || nivel, `${hoja}:${linea} · usar «or» en vez de una coma: @container${condicion}`);
    }
    assert.equal(nivel, 0, `${hoja}:${linea} · paréntesis sin cerrar`);
    // «and» y «or» en el mismo nivel tampoco son válidos.
    let plano = condicion;
    for (let antes; antes !== plano; ) {
      antes = plano;
      plano = plano.replace(/\([^()]*\)/g, ' ');
    }
    assert(!(/\band\b/.test(plano) && /\bor\b/.test(plano)), `${hoja}:${linea} · agrupar con paréntesis: @container${condicion}`);
    bloques++;
  }
}
assert(bloques > 200, 'No se han encontrado los bloques adaptables');
console.log('Estilos ·', bloques, 'bloques adaptables sin listas de condiciones en', hojas.length, 'hojas');
