// Lo que necesita cada contrarreloj para entrar en el juego. Las tablas por
// nombre que no se pueden inventar deben tener entrada: la nieve, el perfil,
// el mobiliario y el rótulo de zona. Las cuatro pistas de siempre conservan
// puertas, parciales y nieve, porque de ellas dependen las marcas guardadas,
// los fantasmas y las repeticiones.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { CIRCUITS, DEFAULT, challengeFrom, circuitCount } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { sectors } from '../fuentes/rotulos.js';
import { sectores } from '../herramientas/mobiliario.mjs';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = read('referencias');
const snow = read('circuitos');
const profiles = read('perfiles');
const station = read('estacion');
const lifts = new SkiLifts(station.lifts, station.houses).lines.filter((l) => l.data.seats);
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

// Huella de [id, slug, puertas, parciales] y de la nieve. Si cambia, las
// marcas de esa pista dejan de ser comparables: hay que crear otra pista.
// La nieve cambió una vez, al quitar vallas y cables que el láser midió como
// suelo (datos/instalaciones.json). Fue a 35 m del eje o más, fuera del alcance
// de quien compite: las bajadas de los pilotos salen idénticas paso a paso.
const kept = {
  ampriu: ['c419af7cedeb3d4c', 'bdc4e0b735f63fd6'],
  labert: ['19629107f6222c94', '2d73e68dd6a0b921'],
  cogulla: ['93f4db1ba200d623', '4e3335224c8e65ec'],
  marmotas: ['534b392e4b1617a3', '3e769904a22958ef'],
};
for (const [slug, [def, ground]] of Object.entries(kept)) {
  const c = CIRCUITS.find((c) => c.slug === slug);
  assert.ok(c, 'Falta ' + slug);
  assert.equal(hash([c.id, c.slug, c.gates, c.splits]), def, slug + ': puertas o parciales distintos');
  assert.equal(hash(snow[c.id]), ground, slug + ': nieve distinta');
}

const RANK = ['Verde', 'Azul', 'Roja', 'Negra'];
const colors = new Map();
assert.equal(CIRCUITS[0].level, 'Verde', '«¿Primera vez?» abre la primera pista');
assert.equal(DEFAULT.slug, 'cogulla');
assert.equal(new Set(CIRCUITS.map((c) => c.id)).size, CIRCUITS.length);
assert.equal(new Set(CIRCUITS.map((c) => c.slug)).size, CIRCUITS.length);
const chairs = new Set();
for (const [i, def] of CIRCUITS.entries()) {
  const { slug, title } = def;
  // Las flechas de la portada recorren la lista: ordenada por color.
  assert.ok(RANK.indexOf(def.level) >= RANK.indexOf(CIRCUITS[i - 1]?.level ?? 'Verde'), slug + ' fuera de orden');
  if (!colors.has(def.level)) colors.set(def.level, def.color);
  assert.equal(def.color, colors.get(def.level), slug + ': color del nivel');
  // El nombre corto va en la dirección del reto y en las claves guardadas.
  assert.match(slug, /^[a-z]+(-[a-z]+)*$/);
  assert.equal(challengeFrom({ search: '?reto=' + slug, hash: '' }), def);
  for (const key of ['title', 'name', 'skill', 'tip']) assert.ok(def[key]?.length, slug + ' sin ' + key);
  assert.equal(def.sections.length, 3, slug);
  assert.ok(def.target > 0, slug);

  // Tablas que no se pueden inventar.
  assert.ok(snow[def.id], 'Falta la nieve de ' + slug + ': ejecutar herramientas/circuitos.py');
  assert.ok(existsSync(new URL('../datos/Perfil_' + title + '.csv', import.meta.url)), 'Falta Perfil_' + title);
  assert.ok(profiles[def.id] && !profiles[def.id].reverse, 'Falta el perfil de ' + slug);
  assert.ok(sectores[slug], 'Falta el mobiliario de ' + slug + ' en herramientas/mobiliario.mjs');
  assert.ok(sectors[slug], 'Falta la zona de ' + slug + ' en fuentes/rotulos.js');

  const course = new Course(paths, new PreparedSnow(structuredClone(snow[def.id])), def);
  let last = 0;
  for (const [d, offset, r] of def.gates) {
    assert.ok(d > last + 20 && d < course.length - 20, slug + ' puerta en ' + d);
    assert.ok(r >= 4 && Math.abs(offset) + r < 20, slug + ' puerta en ' + d);
    last = d;
  }
  assert.ok(def.splits[0] > 0 && def.splits[1] > def.splits[0] && def.splits[1] < course.length, slug);

  // La silla nombrada lleva de verdad a la salida, y ninguna sirve a dos.
  if (def.chair) {
    const line = lifts.find((l) => l.data.name === def.chair);
    assert.ok(line, slug + ': no existe la silla ' + def.chair);
    const end = line.supports.at(-1),
      start = course.nodes[0];
    assert.ok(Math.hypot(end.x - start.x, end.z - start.z) < 70, slug + ' lejos de ' + def.chair);
    assert.ok(!chairs.has(def.chair), def.chair + ' en dos pistas');
    chairs.add(def.chair);
  }
}
assert.notEqual(circuitCount(), String(CIRCUITS.length));
console.log(
  'Circuitos ·',
  CIRCUITS.length,
  'pistas (' + circuitCount() + ') con nieve, perfil, mobiliario y rótulo · las cuatro de siempre intactas · sillas',
  [...chairs].join(', ')
);
