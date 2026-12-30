// Generar las entradas una vez, con las botas y los dos cantos reales de
// Cogulla. Medir aparte el emisor y la escritura de los vértices de nieve.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Athlete, Powder } from '../fuentes/esquiador.js';
import { SnowSpray } from '../fuentes/polvo.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Rig } from '../fuentes/camara.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { DEFAULT } from '../fuentes/circuitos.js';

const load = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const snow = new PreparedSnow(load('circuitos')[DEFAULT.id]);
const course = new Course(load('referencias').paths, snow, DEFAULT);
const rig = new Rig({ get: (x, z) => snow.height(x, z) });
rig.resize(844, 390);
const actor = new Athlete();
const seed = DEFAULT.id;
const source = process.argv.indexOf('--referencia');
const ref = (name) => import(pathToFileURL(resolve(process.argv[source + 1], 'fuentes', name + '.js')));
const oldSpray = source > 0 ? (await ref('polvo')).SnowSpray : SnowSpray;
const oldPowder = source > 0 ? (await ref('esquiador')).Powder : Powder;
const timed = process.argv.includes('--medir');
const clone = (v) => v.clone();
function scenario(hz, surface) {
  const dt = 1 / hz;
  const s = new SkiRun(course, 'guia', () => {}, surface, true);
  const frames = [];
  for (let turn = 0; turn < 3; turn++) {
    s.reset();
    s.place(123 + turn * 287, 18 + turn * 3);
    for (let i = 0; i < 2 * hz; i++) {
      const t = i / hz;
      s.advance(dt, {
        steer: 0.72 * Math.sin(t * 5.7),
        brake: t > 1.17 && t < 1.53,
        tuck: t < 0.44,
        jump: turn === 2 && t > 0.3 && t < 0.65,
      });
      rig.ski(s, dt, true, !i);
      actor.pose(s, true);
      const { yaw, speed, condition, left, right, brake, load, airborne, grade, cross, impact } = s;
      const state = {
        yaw,
        speed,
        condition,
        left: { ...left },
        right: { ...right },
        brake,
        load,
        airborne,
        grade,
        cross,
        impact,
      };
      frames.push({
        state,
        dt,
        tails: actor.tails.map(clone),
        tips: actor.tips.map(clone),
        cam: { position: rig.cam.position.clone(), matrixWorld: rig.cam.matrixWorld.clone() },
      });
    }
  }
  return frames;
}
const step = (spray, f) => spray.step(f.state, f.dt, f.tails, f.tips);
function validate(gpu, frames) {
  const spray = new SnowSpray(snow, gpu, seed);
  const reference = new oldSpray(snow, gpu, seed);
  const model = new Powder(),
    before = new oldPowder();
  const ids = new Set();
  let sum = 0,
    peak = 0,
    verts = 0;
  for (const f of frames) {
    step(reference, f);
    step(spray, f);
    assert.deepEqual(spray.flakes, reference.flakes);
    assert.equal(spray.hasTips, reference.hasTips);
    assert.equal(new Set(spray.flakes).size, spray.flakes.length);
    for (const a of spray.flakes) {
      ids.add(a);
      sum += a.age === 0;
    }
    peak = Math.max(peak, spray.flakes.length);
    model.update(spray.flakes, f.cam);
    before.update(reference.flakes, f.cam);
    assert.equal(model.mesh.visible, before.mesh.visible);
    if (!model.mesh.visible) continue;
    assert.equal(model.n, before.n);
    assert.equal(model.j, before.j);
    assert.deepEqual(model.data.subarray(0, 7 * model.n), before.data.subarray(0, 7 * model.n));
    assert.deepEqual(model.index.subarray(0, model.j), before.index.subarray(0, model.j));
    verts += model.n;
  }
  assert.ok(peak <= spray.capacity && verts > 0 && sum > peak);
  if (spray.reset) {
    assert.equal(ids.size, peak);
    spray.reset(snow, seed);
    const fresh = new SnowSpray(snow, gpu, seed);
    for (const f of frames) {
      step(fresh, f);
      step(spray, f);
      assert.deepEqual(spray.flakes, fresh.flakes);
      assert.ok(spray.flakes.every((a) => ids.has(a)));
    }
  }
  return { particles: sum, objects: ids.size, peak, vertices: verts };
}
function sample(Spray, Mesh, frames) {
  const spray = new Spray(snow, true, seed),
    mesh = new Mesh();
  const start = performance.now();
  for (const f of frames) {
    step(spray, f);
    mesh.update(spray.flakes, f.cam);
  }
  return performance.now() - start;
}
for (const [hz, surface, gpu] of [
  [30, 'dura', false],
  [60, 'suelta', true],
  [120, 'pista', true],
]) {
  const frames = scenario(hz, surface);
  console.log(hz, surface, JSON.stringify(validate(gpu, frames)));
  if (!timed || hz !== 60) continue;
  const variants = [
    [oldSpray, oldPowder],
    [SnowSpray, oldPowder],
    [SnowSpray, Powder],
  ];
  const runs = variants.map(() => []);
  for (let i = -3; i < 15; i++) {
    for (let k = 0; k < 3; k++) {
      const j = (i + 3 + k) % 3;
      const ms = sample(...variants[j], frames);
      if (i >= 0) runs[j].push(ms);
    }
  }
  console.log(
    JSON.stringify({
      frames: frames.length,
      medianMs: runs.map((r) => r.toSorted((a, b) => a - b)[7]),
      runs,
    })
  );
}
