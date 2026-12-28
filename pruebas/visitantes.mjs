import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { trajectories } from '../herramientas/trazadas.mjs';
import { Skiers, SkiParty } from '../fuentes/bajadas.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Wake } from '../fuentes/estela.js';
import { Walkways } from '../fuentes/paseo.js';

export function checkVisitors(world, paths, snow, courses) {
  const skiers = new Skiers(trajectories(paths, snow));
  const { lifts, trails, dem } = world;
  const walk = new Walkways(world);
  const props = [
    ...trails.guns,
    ...trails.boards,
    ...trails.badges,
    ...trails.nets.flat(),
    ...lifts.lines.flatMap((l) => l.supports),
  ];
  const sq = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  const total = skiers.routes.reduce((sum, t) => sum + t.count, 0);
  assert.equal(total, 43);
  let person = Infinity,
    obstacle = Infinity;
  for (const trail of skiers.routes) {
    // Cada persona de una misma trazada sigue las mismas coordenadas en
    // momentos distintos. Bastan dos pasadas para el mobiliario estático.
    for (let j = 0; j < trail.period * 20; j++) {
      const here = [];
      for (let i = 0; i < trail.count; i++) {
        const p = trail.sample(j / 20, i);
        if (!p) continue;
        for (const q of here) person = Math.min(person, sq(p, q));
        here.push(p);
        if (i > 1) continue;
        assert.ok(walk.free(p.x, p.z), 'Cruce con un obstáculo en ' + trail.id + ' a ' + j / 20 + ' s');
        for (const q of props) obstacle = Math.min(obstacle, sq(p, q));
      }
    }
  }
  assert.ok(person > 30 ** 2 && obstacle > 5.5 ** 2);
  const camera = new PerspectiveCamera(48, 1.3, 0.16, 2000);
  const wake = new Wake(dem, true),
    groups = new Map();
  const state = { style: 1, exploring: true };
  const mock = {
    state,
    camera,
    near: true,
    dem,
    stats: {},
    distance(x, y, z, r) {
      return Math.hypot(x - camera.position.x, z - camera.position.z) < 11 + r ? 4 : -1;
    },
    batches: {
      use(key, make) {
        if (!groups.has(key)) groups.set(key, { model: make().freeze(), add() {} });
        return groups.get(key);
      },
    },
  };
  for (const route of skiers.routes) {
    for (const time of [0, 0.16, route.duration * 0.62, route.duration - 0.01, 7.3]) {
      state.seconds = route.period + Math.max(time, 0.0001) - route.delay;
      state.observer = route.id;
      const p = route.sample(state.seconds, 0),
        y = dem.get(p.x, p.z);
      camera.position.set(p.x, y + 1.9, p.z + 4);
      camera.lookAt(p.x, y + 0.6, p.z);
      camera.updateMatrixWorld(true);
      skiers.place(mock);
      assert.equal(mock.stats.skiers, 1, route.id + ' en ' + time);
      const model = groups.get('esquiando0').model;
      assert.ok(model.n > 10000 && model.data.subarray(0, model.n * 7).every(Number.isFinite));
      wake.update(route, time, camera);
      assert.ok(wake.tracks.n > 0);
      for (const part of wake.bodies) {
        if (!part.mesh.visible) continue;
        assert.ok(part.data.subarray(0, part.n * 7).every(Number.isFinite));
        assert.ok(part.index.subarray(0, part.j).every((k) => k < part.n));
      }
    }
  }
  state.exploring = false;
  skiers.place(mock);
  assert.equal(mock.stats.skiers, 0);
  let closest = Infinity;
  for (const course of courses) {
    const trail = skiers.routes.find((t) => t.id === course.def.id);
    for (const surface of ['pista', 'suelta', 'dura']) {
      const events = [];
      const run = new SkiRun(course, 'guia', (event) => events.push(event), surface, true);
      const party = new SkiParty(trail, run, world);
      run.collision = () => {
        if (!walk.free(run.x, run.z, run.height)) return 'fixed';
        if (party.nearPlayer()) return 'person';
      };
      while (!run.completed && run.clock < 160) {
        run.step();
        if (run.ticks % 24) continue;
        const near = [];
        for (let i = 0; i < party.count; i++) {
          const p = party.sample(run.clock, i);
          if (!p) continue;
          assert.ok(Math.abs(p.offset) < 12 && [p.x, p.z, p.yaw, p.bank, p.speed].every(Number.isFinite));
          assert.ok(walk.free(p.x, p.z), 'Acompañante dentro de un obstáculo en ' + course.def.slug);
          closest = Math.min(closest, sq(p, run));
          for (const q of near) assert.ok(sq(p, q) > 2.24 ** 2);
          near.push(p);
        }
      }
      assert.equal(run.completed, true);
      assert.equal(run.recovered + run.history.length + run.pass + run.penalty + run.outcomes.length, 0);
      assert.equal(events.filter((e) => e === 'finish').length, 1);
      assert.ok(!events.includes('gate'));
      // Si se esquía deliberadamente hacia una persona que ya está detenida,
      // se recupera la posición sin anotar una penalización.
      run.reset();
      const parked = trail.duration * 1.1;
      run.ticks = Math.floor(parked * 120);
      run.clock = run.ticks / 120;
      const p = party.sample(run.clock, 0);
      run.place(p.d, 5);
      run.x = p.x;
      run.z = p.z;
      run.p = course.locate(p.x, p.z, p.d);
      run.step();
      assert.equal(run.obstacle, 'person');
      assert.ok(run.recovered === 1 && run.penalty === 0 && run.d < p.d);
    }
  }
  assert.ok(closest > 3 ** 2);
  console.log(
    'Esquí libre · 12 descensos con guía, distancia mínima muestreada a otros esquiadores',
    Math.sqrt(closest).toFixed(2),
    'm'
  );
  console.log(
    'Exploración ·',
    total,
    'visitantes, separación mínima en m entre esquiadores y con objetos',
    Math.sqrt(person).toFixed(2),
    Math.sqrt(obstacle).toFixed(2)
  );
}
