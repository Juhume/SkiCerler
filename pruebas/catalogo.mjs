import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogo, ejes, medidas, perfiles, salida } from '../fuentes/catalogo.js';
import { Survey } from '../fuentes/dem.js';
import { MountainCourse, onMap } from '../fuentes/libre.js';
import { openGrid } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';
import { Walkways } from '../fuentes/paseo.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Lodges } from '../fuentes/refugios.js';
import { Forest } from '../fuentes/bosque.js';
import { classify } from '../herramientas/inventario.mjs';
import inventory from '../datos/inventario.json' with { type: 'json' };
import fichas from '../datos/catalogo.json' with { type: 'json' };
import references from '../datos/referencias.json' with { type: 'json' };
import original from '../datos/perfiles.json' with { type: 'json' };
import descensos from '../datos/perfiles_catalogo.json' with { type: 'json' };
import links from '../datos/enlaces.json' with { type: 'json' };

// El parte enumera 74 pistas. Cibollés cuenta aparte como itinerario.
// Las variantes de una bajada y los pasos de conexión no añaden fichas.
assert.equal(fichas.length, 75);
assert.equal(new Set(fichas.map((p) => p.key)).size, 75);
assert.deepEqual(
  fichas.filter((p) => p.level === 'itinerary').map((p) => p.name),
  ['Cibollés']
);
const titles = new Map();
for (const p of fichas) {
  assert.match(p.key, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  for (const name of [p.name, ...p.aliases]) {
    assert.ok(name.trim() && !titles.has(name), name);
    titles.set(name, p);
  }
}
const matched = new Set();
for (const [sector, data] of Object.entries(inventory.sectores)) {
  for (const group of [data.pistas, data.pendientes]) {
    for (const [level, names] of Object.entries(group)) {
      for (const name of names) {
        const p = titles.get(name);
        assert.ok(p && !matched.has(p.key), name);
        assert.deepEqual([p.sector, p.level], [sector, level], name);
        matched.add(p.key);
      }
    }
  }
}
assert.equal(matched.size, 74);

const classified = classify(references.paths);
const paths = ejes(classified),
  profiles = perfiles(original);
const axes = new Map(paths.map((p) => [p.id, p]));
assert.equal(axes.size, paths.length);
assert.deepEqual(new Set(Object.keys(profiles).map(Number)), new Set(axes.keys()));
assert.deepEqual(ejes(paths), paths);
assert.deepEqual(perfiles(profiles), profiles);
for (const p of [...classified, ...links]) assert.deepEqual(axes.get(p.id), p);
for (const id in original) assert.deepEqual(profiles[id], original[id]);

const routes = catalogo(paths),
  byKey = new Map(routes.map((p) => [p.key, p]));
assert.equal(routes.length, byKey.size);
assert.deepEqual(new Set(Object.keys(descensos)), new Set(routes.map((p) => 'pista-' + p.key)));
assert.deepEqual(catalogo(references.paths), routes);
const missing = fichas.filter((p) => !byKey.has(p.key)).map((p) => p.key);
assert.deepEqual(missing, []);

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const resort = get('estacion'),
  data = { paths, profiles, resort };
const snow = new MountainSnow(await openGrid(get('nieve_jornada')), new Survey(get('niveles')));
const course = new MountainCourse(data, snow);
const space = new Walkways({
  data: resort,
  trails: new TrailSigns(data),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
  forest: new Forest(get('copas')),
});
const distance = ([x, z], [u, v]) => Math.hypot(x - u, z - v);
const length = (line) => line.reduce((total, p, i) => (i ? total + distance(p, line[i - 1]) : 0), 0);

// Las cotas del perfil están en decímetros y ya orientadas. El trazado
// conserva el sentido de origen. Se contrastan ambos extremos con la nieve.
function checkProfile({ id, line, name, lift }, profile) {
  const title = name + ' · ' + id;
  const { points, run, distance, where, peak, reverse } = profile;
  const d = length(line);
  assert.ok(d > 0 && line.every(([x, z]) => onMap(x, z)), title);
  assert.ok(Math.abs(run - d) <= 0.051 && distance >= run, title);
  assert.equal(points.length, Math.min(101, 1 + Math.ceil(d / 5)), title);
  assert.ok(points.every(Number.isInteger), title);
  assert.equal(typeof reverse, 'boolean', title);
  const drop = (points[0] - points.at(-1)) / 10;
  assert.ok(lift ? drop <= 0 : drop >= 0, title);
  assert.ok(distance + 0.15 >= Math.hypot(d, drop), title);
  if (d < 50) assert.deepEqual([peak, where], [null, null], title);
  else {
    assert.ok(Number.isFinite(peak) && Math.abs(peak) < 90, title);
    assert.ok(Number.isFinite(where) && where >= 0 && where + 50 <= d + 0.051, title);
  }
  for (const end of [0, -1]) {
    const [x, z] = line.at(end);
    const y = points.at(reverse ? -1 - end : end) / 10;
    assert.ok(Math.abs(snow.height(x, z) - y) < 1, title);
  }
}
for (const p of paths) checkProfile(p, profiles[p.id]);

function at(line, meters) {
  let d = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      [u, v] = line[i];
    const ds = distance(line[i - 1], line[i]);
    if (d + ds >= meters) {
      const f = (meters - d) / ds;
      return [a + (u - a) * f, b + (v - b) * f];
    }
    d += ds;
  }
  return line.at(-1);
}

function checkDescent(route) {
  const { name, id, key, line, profile, sections } = route;
  assert.equal(id, 'pista-' + key);
  assert.deepEqual(profile, descensos[id], name);
  checkProfile(route, profile);
  assert.equal(profile.reverse, false, name);
  const { cota, distancia, desnivel } = medidas(route);
  const { points } = profile;
  assert.equal(distancia, profile.distance, name);
  assert.ok(Math.abs(cota - points[0] / 10) < 1e-6, name);
  assert.ok(Math.abs(cota - desnivel - points.at(-1) / 10) < 1e-6, name);

  // El perfil se muestrea en el MDT antes de comprimir las teselas de
  // nieve. Contrastar las cotas a intervalos uniformes sobre la polilínea.
  let error = 0;
  for (const [i, y] of points.entries()) {
    const [x, z] = at(line, (i * route.length) / (points.length - 1));
    error += Math.abs(snow.height(x, z) - y / 10);
  }
  assert.ok(error / points.length < 0.5, name);

  // Una pista que abarca un único eje íntegro conserva su perfil. Al
  // concatenar hay un nuevo muestreo y se redondean longitudes por separado.
  const full = sections.every(([axis, a, b]) => a === 0 && b === axes.get(axis).line.length - 1);
  if (!full) return;
  const parts = sections.map(([axis]) => profiles[axis]);
  assert.equal(points[0], parts[0].points[0], name);
  assert.equal(points.at(-1), parts.at(-1).points.at(-1), name);
  // Tres muestras de las fichas bajo los cables de Gallinero se corrigen
  // durante la exportación. Los perfiles originales por eje son inmutables.
  if (key === 'tempestades' || key === 'perdiz-blanca') {
    const expected = key === 'tempestades' ? [872.9, 30, 418] : [1749.6, 21.2, 1189];
    assert.deepEqual([distancia, profile.peak, profile.where], expected, name);
    return;
  }
  if (parts.length === 1) assert.deepEqual(profile, parts[0], name);
  assert.ok(Math.abs(parts.reduce((sum, p) => sum + p.distance, 0) - distancia) < 1, name);
}

// Prolongar ocho metros por el eje. Un primer segmento de centímetros
// no debe decidir el rumbo con el que aparece el esquiador.
function checkStart(route) {
  const { name, line } = route;
  const { x, z, yaw } = salida(route);
  assert.deepEqual([x, z], line[0], name);
  assert.ok(Number.isFinite(yaw) && onMap(x, z, 10), name);
  const [u, v] = at(line, 8);
  const alignment = ((u - x) * Math.sin(yaw) - (v - z) * Math.cos(yaw)) / Math.hypot(u - x, v - z);
  assert.ok(alignment > 1 - 1e-10, name);
  const pos = course.start(x, z, space, yaw);
  assert.ok(pos && Number.isFinite(pos.y) && course.locate(pos.x, pos.z).onPiste, name);
  assert.equal(pos.yaw, yaw, name);
  for (let m = 0; m <= 6; m++)
    assert.ok(space.free(pos.x + Math.sin(yaw) * m, pos.z - Math.cos(yaw) * m), name);
}

for (const route of routes) {
  const { name, key, line, sections, ids, aliases } = route;
  assert.ok(ids.length > 0 && sections.length > 0, name);
  assert.equal(ids.length, new Set(ids).size, name);
  for (const id of ids) {
    const p = axes.get(id);
    assert.ok(p && !p.lift, name);
    // Los itinerarios tienen un eje localizable sobre nieve natural,
    // excluido de las familias que pintan y pisan las pistas.
    const natural = route.level === 'itinerary';
    assert.equal(p.type === 'itinerary', natural, name);
    assert.equal(course.family.has(id), !natural, name);
    if (natural) {
      const location = course.locate(...at(line, route.length / 2));
      assert.equal(location.path?.id, id, name);
      assert.equal(location.mix, 1, name);
    }
    assert.ok(p.name === '-' || p.name === name || aliases.includes(p.name), name + ' · ' + p.name);
  }
  // Las fichas pueden asociar más de un ramal. Sólo las secciones elegidas
  // forman la bajada continua y deben encadenarse en el mismo vértice.
  const expected = [];
  for (const [id, first, last] of sections) {
    const shared = route.shared?.includes(id);
    assert.ok((ids.includes(id) || shared) && first !== last, name);
    if (shared) {
      assert.ok(!ids.includes(id), name);
      assert.ok(routes.some(other => other !== route && other.ids.includes(id)), name);
    }
    assert.equal(first > last, profiles[id].reverse, name);
    const points = axes.get(id).line;
    assert.ok(points[first] && points[last], name);
    const part = points.slice(Math.min(first, last), Math.max(first, last) + 1);
    if (first > last) part.reverse();
    if (expected.length) assert.deepEqual(part.shift(), expected.at(-1), name);
    expected.push(...part);
  }
  assert.deepEqual(line, expected, key);
  assert.ok(
    line.every((p, i) => !i || distance(line[i - 1], p) > 0),
    name
  );
  assert.ok(Math.abs(route.length - length(line)) < 1e-6, name);
  assert.ok(snow.height(...line[0]) > snow.height(...line.at(-1)), name);
  checkDescent(route);
  checkStart(route);
}

// Pistas de iniciación sin rótulo en los datos locales. Comparten los
// extremos con las cintas vecinas y se recorren en el sentido opuesto.
for (const [key, id] of [
  ['infantil', 259652028],
  ['turberes', 259652027],
]) {
  const { line } = byKey.get(key);
  const belt = axes.get(id);
  assert.ok(belt.lift);
  assert.deepEqual([line[0], line.at(-1)], [belt.line.at(-1), belt.line[0]]);
}
assert.equal(axes.get(byKey.get('snowpark').ids[0]).lift, false);
assert.ok(profiles[1560564811].reverse);
assert.ok(byKey.get('moixardons').ids.includes(1560564811));

// Cruces exactos en nodos interiores, sin atajos entre puntos cercanos.
const upper = axes.get(702032987).line,
  lower = axes.get(702032989).line;
const shortcut = byKey.get('quebrantahuesos').line;
assert.deepEqual(shortcut[0], upper[7]);
assert.deepEqual(shortcut.at(-1), lower[13]);
const pass = axes.get(1255309881),
  ridge = axes.get(488043631);
assert.equal(pass.type, 'connection');
assert.equal(ridge.type, 'connection');
assert.deepEqual(pass.line[0], upper.at(-1));
assert.deepEqual(pass.line[0], lower[0]);
assert.deepEqual(pass.line.at(-1), ridge.line[0]);
assert.deepEqual(ridge.line[2], byKey.get('ampriu').line[0]);
assert.deepEqual(ridge.line.at(-1), byKey.get('el-sarrau').line.at(-1));
assert.deepEqual(ridge.line.at(-1), byKey.get('camino-del-sarrau').line[0]);

assert.throws(() => catalogo(paths.filter((p) => p.id !== 49343132)), /Quebrantahuesos/);
const broken = paths.map((p) => (p.id === 702032989 ? { ...p, line: [[0, 0], ...p.line.slice(1)] } : p));
assert.throws(() => catalogo(broken), /Barranco/);
console.log('Catálogo ·', routes.length, 'salidas con perfil completo y', paths.length, 'ejes con perfil.');
