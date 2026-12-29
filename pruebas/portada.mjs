import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { CourseProfile, pointOnAxis, previewProfile } from '../fuentes/perfil_pista.js';

const read = (name) => readFileSync(new URL('../datos/' + name, import.meta.url), 'utf8');
const profiles = JSON.parse(read('perfiles.json'));
const paths = JSON.parse(read('referencias.json')).paths;
let count = 0,
  planError = 0,
  heightError = 0;
for (const course of CIRCUITS) {
  const csv = read('Perfil_' + course.title + '.csv')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((row) => row.split(',').map(Number));
  const profile = profiles[course.id];
  const line = paths.find((p) => p.id === course.id).line;
  profile.samples = csv.map(([run, d, , , y]) => [d, run, y].map((n) => Math.round(n * 100)));
  const section = new CourseProfile(profile);
  assert.ok(Math.abs(section.length - profile.distance) < 0.06);
  assert.ok(Math.abs(section.at(section.middle).run - profile.where - 25) < 0.001);
  assert.equal(section.at(-1).distance, 0);
  assert.equal(section.at(section.length + 1).distance, section.length);
  for (const [run, d, e, n, y] of csv) {
    const sample = section.at(d);
    const world = pointOnAxis(line, sample.run);
    planError = Math.max(planError, Math.hypot(world.x - (e - 300500), world.z - (4715250 - n)));
    heightError = Math.max(heightError, Math.abs(sample.height - y));
    assert.ok(sample.y >= -1e-8 && sample.y <= 1 + 1e-8);
    assert.ok(Math.abs(section.at(run, 1).distance - d) < 0.02);
    count++;
  }
  assert.equal(section.graph(300, 68, 6).split(' ').length, 301);
  const mini = previewProfile(profile);
  assert.ok(mini.includes('<polygon') && mini.includes('<polyline') && !mini.includes('NaN'));
}
console.log(
  'Perfil ·',
  count,
  'muestras · error máximo en planta',
  planError.toFixed(4),
  'm · en cota',
  heightError.toFixed(4),
  'm'
);
assert.ok(planError < 0.02 && heightError < 0.02);
