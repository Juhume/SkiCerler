import assert from 'node:assert/strict';
import inventory from '../datos/inventario.json' with { type: 'json' };
import references from '../datos/referencias.json' with { type: 'json' };
import day from '../datos/jornada.json' with { type: 'json' };
import { classify } from '../herramientas/inventario.mjs';
import { TrailNetwork } from '../fuentes/red.js';
import profiles from '../datos/perfiles.json' with { type: 'json' };
import resort from '../datos/estacion.json' with { type: 'json' };

const paths = classify(references.paths);
const piste = paths.filter((p) => !p.lift);
const names = new Set(piste.filter((p) => p.name !== '-').map((p) => p.name));
const used = new Set(day.routes.flatMap((r) => r.sections.map(([id]) => id)));
const played = new Set(piste.filter((p) => used.has(p.id)).map((p) => p.name));
const matched = new Set();
const total = { novice: 0, easy: 0, intermediate: 0, advanced: 0 };
const corrections = new Set();
for (const [i, path] of paths.entries()) {
  const source = references.paths[i];
  assert.strictEqual(path.line, source.line);
  assert.equal(path.name, source.name);
  assert.equal(path.id, source.id);
  if (path.lift || path.name === '-') assert.strictEqual(path, source);
  if (source.level !== path.level) corrections.add(path.name);
}
assert.deepEqual(
  corrections,
  new Set(['Abedules', 'Bosque Encantado', 'BoarderCross', 'Cronoslalom', 'Funny Track'])
);
assert.equal(piste.length, 131);
assert.equal(names.size, 70);
const results = {};
for (const [sector, { pistas, variantes, pendientes }] of Object.entries(inventory.sectores)) {
  const list = Object.values(pistas).flat();
  const missing = Object.values(pendientes).flat();
  for (const name of variantes) assert.ok(list.includes(name));
  for (const name of missing) assert.ok(!names.has(name));
  for (const [level, labels] of Object.entries(pistas)) {
    for (const name of labels) {
      assert.ok(names.has(name), name);
      assert.ok(!matched.has(name), name);
      matched.add(name);
      assert.ok(
        piste.filter((p) => p.name === name).every((p) => p.level === level),
        name
      );
    }
    total[level] += labels.length;
  }
  for (const [level, labels] of Object.entries(pendientes)) total[level] += labels.length;
  const entries = list.filter((name) => played.has(name)).length;
  results[sector] = [
    list.length + missing.length,
    list.length - variantes.length,
    variantes.length,
    missing.length,
    entries,
  ];
  console.log(
    sector,
    '·',
    list.length,
    'de',
    list.length + missing.length,
    'nombres localizados ·',
    entries,
    'con algún tramo en Jornada'
  );
}
assert.deepEqual(results, {
  Cerler: [39, 33, 3, 3, 36],
  Ampriu: [31, 25, 3, 3, 27],
  Castanesa: [4, 1, 3, 0, 4],
});
assert.deepEqual(total, { novice: 10, easy: 20, intermediate: 29, advanced: 15 });
assert.deepEqual([...names].filter((name) => !matched.has(name)).sort(), ['Ansils', 'Zona Snowy']);
const network = (data) => new TrailNetwork({ paths: data, profiles, resort });
const routes = (data) => network(data).routes.map((r) => [r.key, r.level]);
assert.deepEqual(
  routes(paths),
  routes(references.paths).map(([key,level])=>[key,key==='boardercross'?2:level]),
  'Revisar el nivel máximo de los itinerarios combinados'
);
assert.equal(network(paths).byKey.get('boardercross').level,2,'BoarderCross es roja en el parte de Cerler');
assert.equal(paths.filter((p) => p.lift).length, 19);
assert.ok(day.lifts.every(([id]) => paths.some((p) => p.lift && p.id === id)));
assert.equal(day.lifts.length, 9);
