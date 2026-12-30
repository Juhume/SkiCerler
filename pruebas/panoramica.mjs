// El plano y la vista cenital deben producir la misma salida en la nieve.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOUNDS, wrap } from '../fuentes/dem.js';
import { projection, width, height } from '../fuentes/proyeccion.js';
import { catalogo, ejes, perfiles, masCercana, salida } from '../fuentes/catalogo.js';
import { TrailNetwork } from '../fuentes/red.js';
import { departures } from '../fuentes/montana.js';
import { classify } from '../herramientas/inventario.mjs';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = ejes(classify(read('referencias').paths));
const trails = catalogo(paths);
const network = new TrailNetwork({ paths, resort: read('estacion'), profiles: perfiles(read('perfiles')) });
const stops = departures(network);
assert.equal(stops.size, 15);
assert.equal(trails.length, 75);
assert.equal(network.lifts.length, 9);

let count = 0,
  maxError = 0;
function check(map, x, z) {
  const [u, v] = map.project(x, z);
  assert(u >= 0 && u <= width && v >= 0 && v <= height, `Fuera del encuadre en ${x},${z}`);
  const pos = map.unproject(u, v);
  assert(pos, 'El terreno jugable se confunde con el cielo');
  const error = Math.hypot(pos[0] - x, pos[1] - z);
  assert(error < 0.001, `Salida desplazada ${error} m`);
  maxError = Math.max(error, maxError);
  count++;
}

const panorama = projection(false),
  north = projection(true);
const [east, south] = BOUNDS;
// Vértices y mitades de celda, incluidos los cuatro bordes. Un pliegue o
// un eje reflejado hacen que una pulsación lleve a otro lado del valle.
for (let x = -east; x <= east; x += 25) {
  for (let z = -south; z <= south; z += 25) {
    check(panorama, x, z);
    check(north, x, z);
    if (z === south) assert.equal(panorama.unproject(panorama.project(x, z)[0], 0), null);
  }
}
assert.deepEqual(north.project(-east, -south), [0, 0]);
assert.deepEqual(north.project(east, south), [width, height]);
const sectors = Object.fromEntries([...stops].map(([id, p]) => [id, panorama.project(p.x, p.z)]));
const { castanesa, basibe, ampriu, pico, cota, cogulla, cielo, molino } = sectors;
assert(castanesa[0] < basibe[0] && basibe[0] < ampriu[0] && ampriu[0] < pico[0]);
assert(pico[0] < cota[0] && cota[0] < cielo[0] && cogulla[0] < cielo[0]);
assert(castanesa[1] > basibe[1] + 100 && Math.abs(castanesa[1] - ampriu[1]) < 55);
assert(molino[1] > cota[1] + 140 && cota[1] > cielo[1] && cielo[1] > cogulla[1]);
assert.equal(pico[1], Math.min(...Object.values(sectors).map((p) => p[1])));
for (const lift of network.lifts) {
  assert(sectors[lift.from][1] > sectors[lift.to][1], lift.name);
  for (const [x, z] of lift.line) check(panorama, x, z);
}
for (const map of [panorama, north]) {
  for (const { x, z } of stops.values()) {
    const zone = projection(map === north, { x, z });
    assert.equal(zone.zoom, 5);
    check(zone, x, z);
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 1.3]) {
      const [x0, y0] = map.project(x, z);
      const [x1, y1] = map.project(x + Math.sin(yaw), z - Math.cos(yaw));
      assert(Math.abs(wrap(map.heading(x, z, yaw) - Math.atan2(x1 - x0, y0 - y1))) < 0.05);
    }
  }
}

for (const trail of trails) {
  const from = salida(trail, Math.max(0, trail.profile.where - 25));
  for (const orientation of [false, true]) {
    const focus = projection(orientation, trail);
    assert(focus.zoom >= 1 && focus.zoom <= 5);
    for (const [x, z] of trail.line) {
      check(focus, x, z);
      check(orientation ? north : panorama, x, z);
    }
    check(focus, from.x, from.z);
    const line = focus.polyline(trail.line);
    const route = { line };
    for (let i = 1; i < line.length; i++) {
      const [a, b] = line[i - 1],
        [u, v] = line[i];
      if (a === u && b === v) continue;
      assert.equal(masCercana([route], (a + u) / 2, (b + v) / 2, 0.01), route, trail.name);
    }
  }
}
console.log(
  'Panorámica y norte ·',
  stops.size,
  'paradas ·',
  network.lifts.length,
  'remontes ·',
  trails.length,
  'pistas ·',
  count,
  'conversiones · error máximo',
  maxError.toExponential(2),
  'm'
);
