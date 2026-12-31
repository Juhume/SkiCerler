// Tras la meta: quien baja frena de lado sin atravesar nada construido y la
// cámara acaba fuera del arco, de frente, con el esquiador en la parte de la
// pantalla que deja libre la hoja. Sin saltos y, con la cámara estable, quieta.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SkiRun } from '../fuentes/esqui.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { Rig } from '../fuentes/camara.js';
import { Survey } from '../fuentes/dem.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Arrival } from '../fuentes/frenada.js';
import { snapshot } from '../fuentes/dinamica.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  snows = get('circuitos');
const dem = new Survey(get('ligero'));
const space = new Walkways({
  dem,
  data: resort,
  forest: new Forest(get('copas')),
  trails: new TrailSigns({ paths, resort }),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});
const clear = (x, z, h) => space.fixed(x, z, h);
const rig = new Rig(dem);
// La hoja ocupa la izquierda en las pantallas anchas. En el teléfono tapa casi
// todo y se encuadra al centro, para cuando se cierre.
const screens = [
  { name: '16:9', w: 1280, h: 720, free: { left: 420, right: 1280, top: 0, bottom: 720 } },
  { name: '4:5', w: 1080, h: 1350, free: { left: 430, right: 1080, top: 0, bottom: 1350 } },
  { name: 'teléfono', w: 412, h: 915, free: null },
];
const dt = 1 / 60;
const report = [];
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snows[def.id]), def);
  dem.snow = course.snow;
  const run = new SkiRun(course, 'guia', undefined, 'pista');
  run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
  while (!run.completed && run.clock < 170) run.advance(dt, { tuck: true });
  assert.ok(run.completed, def.slug);
  const state = () => JSON.stringify([run.result(), snapshot(run), run.p, run.clock, run.ticks]);
  const before = state();
  const gate = course.finish;
  const ahead = { x: Math.sin(gate.yaw), z: -Math.cos(gate.yaw) };
  const along = (p) => (p.x - gate.x) * ahead.x + (p.z - gate.z) * ahead.z;
  for (const screen of screens) {
    rig.resize(screen.w, screen.h);
    rig.ski(run, dt, true, true, false);
    const arrival = new Arrival();
    arrival.begin(run, rig, clear, false);
    // También el paso desde la cámara de la bajada al primer plano de la llegada.
    let last = { p: rig.p.clone(), yaw: rig.yaw },
      step = 0,
      turn = 0,
      pose;
    for (let i = 0; i < 4 / dt; i++) {
      pose = arrival.pose(dt);
      arrival.shot(rig, pose, dt, screen.free);
      assert.ok(space.fixed(pose.x, pose.z, 0), `${def.slug}: la frenada atraviesa algo construido`);
      assert.ok(rig.p.y > course.snow.height(rig.p.x, rig.p.z) + 0.5, `${def.slug}: cámara bajo la nieve`);
      if (last) {
        step = Math.max(step, rig.p.distanceTo(last.p));
        turn = Math.max(
          turn,
          Math.abs(Math.atan2(Math.sin(rig.yaw - last.yaw), Math.cos(rig.yaw - last.yaw)))
        );
      }
      last = { p: rig.p.clone(), yaw: rig.yaw };
      // Al segundo ya está en medio de la parte libre, aunque siga frenando.
      if (screen.free && i * dt > 1) {
        const c = rig.project(pose.x, pose.y + 0.9, pose.z),
          { left, right } = screen.free;
        assert.ok(
          c && Math.abs(c.x - (left + right) / 2) < 0.12 * (right - left),
          `${def.slug} ${screen.name}: a ${(i * dt).toFixed(2)} s sigue junto a la hoja`
        );
      }
    }
    const travel = Math.hypot(pose.x - run.x, pose.z - run.z);
    assert.ok(pose.speed < 0.3, `${def.slug}: sigue moviéndose a ${pose.speed}`);
    assert.ok(travel > 3 && travel < 30, `${def.slug}: frena en ${travel} m`);
    assert.ok(arrival.settled, `${def.slug} ${screen.name}: la imagen sigue cambiando`);
    // Fuera del arco y lejos de su pancarta, con la meta detrás del esquiador.
    const camera = rig.p;
    assert.ok(along(camera) > along(pose) + 2, `${def.slug} ${screen.name}: la cámara no queda delante`);
    assert.ok(along(pose) > 3, `${def.slug}: se detiene bajo el arco`);
    assert.ok(
      along(camera) > 8,
      `${def.slug} ${screen.name}: cámara a ${along(camera).toFixed(1)} m de la pancarta`
    );
    // Encuadrado en la parte libre, con margen.
    const chest = rig.project(pose.x, pose.y + 0.9, pose.z);
    const free = screen.free ?? { left: 0, right: screen.w, top: 0, bottom: screen.h };
    const mx = 0.18 * (free.right - free.left),
      my = 0.18 * (free.bottom - free.top);
    assert.ok(
      chest &&
        chest.x > free.left + mx &&
        chest.x < free.right - mx &&
        chest.y > free.top + my &&
        chest.y < free.bottom - my,
      `${def.slug} ${screen.name}: esquiador fuera de la parte libre ${JSON.stringify(chest)}`
    );
    // Sin saltos de un fotograma a otro.
    assert.ok(
      step < 0.6 && turn < 0.12,
      `${def.slug} ${screen.name}: salto de ${step.toFixed(2)} m y ${turn.toFixed(3)} rad`
    );
    if (screen.name === '16:9')
      report.push(
        `${def.slug} ${travel.toFixed(1)} m, ${(pose.yaw - run.yaw).toFixed(2)} rad, cámara a ${along(camera).toFixed(1)} m de la meta, paso ${step.toFixed(2)} m`
      );
  }
  // Con la cámara estable no hay rodeo: el primer plano es el último.
  rig.resize(1280, 720);
  rig.ski(run, dt, true, true, true);
  const calm = new Arrival();
  calm.begin(run, rig, clear, true);
  calm.shot(rig, calm.pose(dt), dt, screens[0].free);
  const first = rig.p.clone();
  for (let i = 0; i < 3 / dt; i++) calm.shot(rig, calm.pose(dt), dt, screens[0].free);
  assert.ok(rig.p.distanceTo(first) < 1e-9, def.slug + ': la cámara estable se mueve');
  // La bajada no cambia: ni el resultado, ni la posición, ni la hora.
  assert.equal(state(), before, def.slug + ': la frenada cambia la bajada');
}
console.log('Llegada ·', report.join(' · '));
