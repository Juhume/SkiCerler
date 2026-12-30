import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trajectories } from '../herramientas/trazadas.mjs';
import { SkiRun } from '../fuentes/esqui.js';
import { Skiers, SkiParty } from '../fuentes/bajadas.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { Rig } from '../fuentes/camara.js';
import { Survey } from '../fuentes/dem.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Take } from '../fuentes/toma.js';
import { Director, together } from '../fuentes/realizacion.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  snow = get('circuitos');
const dem = new Survey(get('ligero'));
const people = new Skiers(trajectories(paths, structuredClone(snow)));
const world = {
  dem,
  data: resort,
  forest: new Forest(get('copas')),
  trails: new TrailSigns({ paths, resort }),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
};
const space = new Walkways(world);
const rig = new Rig(dem);
const app = { dem, rig, stable: false };
const director = new Director(app);
const shots = new Set();
let checks = 0,
  passes = 0,
  framed = 0,
  missing = 0;
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snow[def.id]), def);
  const run = new SkiRun(course, 'guia', undefined, 'pista', true);
  dem.snow = course.snow;
  const group = new SkiParty(
    people.routes.find((t) => t.id === def.id),
    run,
    world
  );
  run.collision = () =>
    !space.free(run.x, run.z, run.height) ? 'fixed' : group.nearPlayer() ? 'person' : undefined;
  const take = (run.take = new Take(run, group, true));
  while (!run.completed && run.clock < 170) run.advance(1 / 60, { tuck: true });
  assert.ok(run.completed, def.slug);
  const saved = JSON.stringify(run.result());
  const before = Array.from(group.yieldSide);
  const pass = take.pass();
  const moment = take.moment();
  const clips = take.moments();
  assert.deepEqual(clips[0], moment);
  assert.equal(new Set(clips.map((c) => c.kind)).size, clips.length);
  if (pass) assert.ok(clips.some((c) => c.person === pass.person));
  for (const c of clips)
    assert.ok(c.from >= take.start && c.to <= take.end && c.time >= c.from && c.time <= c.to);
  assert.deepEqual(take.moment(), moment);
  assert.deepEqual(take.pass(), pass);
  if (pass) passes++;
  console.log(def.slug, moment?.kind, pass?.person, pass?.time, run.recovered);
  for (const [w, h] of [
    [390, 844],
    [844, 390],
    [320, 640],
    [768, 1024],
  ]) {
    rig.resize(w, h);
    director.start({ index: def.id % 4, route: { key: def.slug } }, run);
    for (let i = take.first; i < take.count; i += 2) {
      const s = take.sample(take.time(i));
      const show = director.ski(s, course, 0.1, false);
      shots.add(director.key);
      assert.ok(rig.p.toArray().every(Number.isFinite));
      assert.ok(rig.p.y > dem.get(rig.p.x, rig.p.z), [def.slug, director.key, s.d]);
      const q = rig.project(s.x, s.y + 0.87, s.z);
      if (show) assert.ok(q && q.x > 0 && q.x < w && q.y > 0 && q.y < h, [def.slug, director.key, s.d]);
      checks++;
    }
    if (!pass) continue;
    const episode = clips.find((c) => c.person === pass.person);
    for (let t = episode.from; t <= episode.to; t += 1 / 60) {
      const s = take.sample(t);
      const other = take.cast.sample(t, episode.person);
      assert.ok(other && s.company);
      together(app, s, other, episode, t);
      assert.ok(rig.p.y >= dem.get(rig.p.x, rig.p.z) + 0.4);
      for (const p of [s, other]) {
        for (const y of [0.03, 0.86, 1.66]) {
          const q = rig.project(p.x, p.y + y, p.z);
          if (!q || q.x < 0 || q.x > w || q.y < 0 || q.y > h) missing++;
          framed++;
        }
      }
    }
  }
  assert.equal(saved, JSON.stringify(run.result()));
  assert.deepEqual(Array.from(group.yieldSide), before);
}
console.log(
  'Cine',
  checks,
  'vistas',
  shots.size,
  'ópticas',
  passes,
  'cruces',
  framed,
  'proyecciones',
  missing,
  'fuera'
);
assert.ok(passes >= 2 && shots.size >= 6 && framed > 1000);
assert.equal(missing, 0);
