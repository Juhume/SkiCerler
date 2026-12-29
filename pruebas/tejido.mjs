import assert from 'node:assert/strict';
import { generaTejido } from '../fuentes/tejido.js';

const datos = generaTejido();
assert.ok(datos instanceof Uint8Array);
assert.equal(datos.length, 256 * 256 * 4);
assert.deepEqual(datos, generaTejido());

function altura(canal, x, y) {
  return datos[4 * ((x & 255) + 256 * (y & 255)) + canal];
}

// En una textura REPEAT el salto 255 → 0 equivale a avanzar un téxel.
// Dos bordes idénticos dejarían una franja lisa al calcular la normal.
for (let canal = 0; canal < 4; canal++) {
  let media = 0,
    energia = 0;
  let dx = 0,
    dy = 0,
    bordeX = 0,
    bordeY = 0;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const h = altura(canal, x, y);
      media += h;
      energia += (h - 128) ** 2;
      const a = (h - altura(canal, x + 1, y)) ** 2;
      const b = (h - altura(canal, x, y + 1)) ** 2;
      dx += a;
      dy += b;
      if (x === 255) bordeX += a;
      if (y === 255) bordeY += b;
    }
  }
  const nombre = 'RGBA'[canal];
  assert.ok(Math.abs(media / 65536 - 127.5) < 4, nombre);
  assert.ok(energia / 65536 > 15 ** 2 && energia / 65536 < 50 ** 2, nombre);
  for (const pendiente of [Math.sqrt((256 * bordeX) / dx), Math.sqrt((256 * bordeY) / dy)]) {
    assert.ok(pendiente > 0.55 && pendiente < 1.5, nombre + ' tiene una discontinuidad en el borde');
  }
}

// Comprobar el paso físico de cada motivo comparándolo con media vuelta.
function diferencia(canal, dx, dy) {
  let total = 0;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      total += (altura(canal, x, y) - altura(canal, x + dx, y + dy)) ** 2;
    }
  }
  return total;
}
assert.ok(diferencia(0, 16, 0) < 0.7 * diferencia(0, 8, 0), 'Urdimbre ripstop');
assert.ok(diferencia(0, 0, 16) < 0.7 * diferencia(0, 0, 8), 'Trama ripstop');
assert.ok(diferencia(1, 16, 0) > 0.85 * diferencia(1, 8, 0), 'Cuero sin cuadrícula');
assert.ok(diferencia(2, 13, 0) < 0.4 * diferencia(2, 6, 0), 'Columnas de punto');
assert.ok(diferencia(2, 0, 6) < 0.6 * diferencia(2, 0, 3), 'Vueltas del puño');
assert.ok(diferencia(3, 6, 11) < 0.4 * diferencia(3, 0, 11), 'Placas al tresbolillo');
console.log('Cuatro alturas de tejido periódicas y reproducibles en 64 × 64 mm');
