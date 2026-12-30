import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { TrailNetwork } from '../fuentes/red.js';
import { DayParty } from '../fuentes/grupo.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { circuit, carving, locateLeg, TourRun } from '../fuentes/itinerario.js';
import { transfer } from '../fuentes/forfait.js';
import { Rig } from '../fuentes/camara.js';
import { Survey, mix } from '../fuentes/dem.js';
import { Director } from '../fuentes/realizacion.js';
import { ChairTour } from '../fuentes/telesilla.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  resort = get('estacion'),
  profiles = get('perfiles');
const data = { paths, resort, profiles };
const network = new TrailNetwork(data);
const blocks = get('nieve_jornada');
const lifts = new SkiLifts(resort.lifts, resort.houses);
const world = {
  data: resort,
  trails: new TrailSigns(data),
  forest: new Forest(get('copas')),
  lifts,
  lodges: new Lodges(resort.houses),
};
const space = new Walkways(world);
const reel = circuit(network, lifts.lines);
const dem = (world.dem = new Survey(get('niveles'), () => {}));
const rig = new Rig(dem);
const w = process.argv.includes('--vertical') ? 390 : 1536;
const h = w === 390 ? 844 : 960;
rig.resize(w, h);
const app = { w, h, data, dem, rig, resort: world, stable: false };
const director = new Director(app);
const lift = new ChairTour(app);
const every = process.argv.includes('--completa');
const dt = 1 / 24;
const views = new Set();
let frames = 0,
  trails = 0,
  chairs = 0,
  cuts = 0;
assert.equal(reel.legs.length, 21);
assert.equal(new Set(reel.legs.map((l) => l.route.key)).size, 21);
assert.equal(new Set(reel.legs.map((l) => l.route.from)).size, 15);
// La vuelta incluye Mirador completo, desde el comienzo de la pista verde.
assert.equal(reel.legs.find(leg => leg.route.key === 'mirador').length, 356.9);
// La línea de Epic Trail cruza el arroyo por el camino. El cambio añade
// 2,6 m a Alto Epic. Se conservan las 21 etapas, el desnivel y los remontes.
assert.equal(Math.round(reel.down * 10), 189351);
assert.equal(Math.round(reel.total), 32034);
assert.equal(Math.round(reel.drop), 3488);
assert.deepEqual(locateLeg(reel, -1), { index: 0, fraction: 0 });
assert.deepEqual(locateLeg(reel, reel.total + 5), { index: 20, fraction: 1 });

// Proyectar los extremos y el centro del sujeto en lugar de comprobar
// sólo si el ojo queda por encima de la nieve en la posición de cámara.
function check(p, ride, label) {
  frames++;
  views.add(director.key);
  if (director.cut) cuts++;
  const eye = rig.p;
  assert.ok(rig.cam.matrixWorld.elements.every(Number.isFinite), label);
  if (director.key === 'ojos') return;
  const y = p.y + (ride ? -0.11 : 0.86);
  const center = rig.project(p.x, y, p.z);
  const head = rig.project(p.x, y + (ride ? 1.6 : 0.89), p.z);
  const skis = rig.project(p.x, y - (ride ? 1.6 : 0.88), p.z);
  assert.ok(center && center.x > 0.11 * w && center.x < 0.89 * w, label + ' centrado');
  assert.ok(head && head.y > 0.03 * h && skis && skis.y < 0.978 * h, label + ' encuadre');
  for (let i = 1; i <= 38; i++) {
    const k = i / 38;
    const x = mix(p.x, eye.x, k),
      z = mix(p.z, eye.z, k);
    const clear = mix(y, eye.y, k) - dem.get(x, z);
    assert.ok(clear > 0.11, label + ' rasante');
    if (!ride && clear < 7) assert.ok(space.free(x, z, clear), label + ' obstáculo');
  }
}

for (const leg of reel.legs) {
  const { index, route, start, length } = leg;
  const next = reel.legs[(index + 1) % reel.legs.length].route;
  assert.equal(next.from, route.to);
  assert.ok(transfer(route, next) < 210);
  assert.deepEqual(locateLeg(reel, start), { index, fraction: 0 });
  assert.ok(Math.abs(locateLeg(reel, start + 0.76 * length).fraction - 0.76) < 1e-10);
  if (route.lift) {
    chairs++;
    dem.snow = null;
    lift.begin(lift.lines.findIndex((l) => l.data.id === route.id));
    const tour = { app, ride: lift, state: { chair: {} }, reduced: false };
    director.start(leg, null, lift);
    const shots = director.shots;
    assert.equal(shots[0].start, 0);
    assert.equal(shots.at(-1).end, lift.duration);
    assert.equal(shots.length, 4);
    for (const [i, shot] of shots.entries()) {
      if (i) assert.ok(shot.start > shots[i - 1].end);
      for (let time = shot.start; time < shot.end; time += every ? dt : 0.25) {
        tour.time = time;
        director.chair(tour, dt);
        assert.equal(tour.state.seconds, lift.place(time).seconds);
        assert.equal(tour.state.chair.eyes, shot.view === 'ojos');
        check(director.subject, true, route.name + ' ' + time.toFixed(2));
      }
    }
    continue;
  }
  const source = network.prepare(route.key, blocks).get(route.key);
  const course = carving(source, space);
  assert.notEqual(course.aimAt, source.aimAt);
  dem.snow = course.snow;
  for (const surface of ['pista', 'suelta', 'dura']) {
    const s = new TourRun(course, surface);
    const party = new DayParty(s, space);
    s.collision = () => (!space.free(s.x, s.z, s.height) ? 'fixed' : party.nearPlayer() ? 'person' : null);
    director.start(leg, s, null);
    assert.equal(director.shots.at(-1).end, course.length);
    const label = route.name + ' · ' + surface;
    let previous;
    let bank = 0;
    let count = 0;
    while (!s.completed && s.clock < 500 && !s.recovered) {
      s.advance(dt);
      bank = Math.max(bank, Math.abs(s.bank));
      const pose = s.visiblePose();
      director.ski(pose, course, dt, false);
      if (!director.cut && previous)
        assert.ok(previous.angleTo(rig.cam.quaternion) / dt < 1.61, label + ' giro brusco');
      (previous ??= rig.cam.quaternion.clone()).copy(rig.cam.quaternion);
      if (every || !(count++ % 8) || director.cut) check(pose, false, label + ' ' + s.d.toFixed(1));
    }
    assert.equal(s.recovered, 0, label + ' ' + s.obstacle + ' ' + s.d);
    assert.ok(s.completed, label);
    assert.ok(bank > 0.18, label + ' cantos');
    assert.equal(s.history.length, 0);
    trails++;
  }
}
assert.equal(chairs, 9);
assert.equal(trails, 36);
assert.ok(views.size >= 11);
assert.ok(cuts > 260);
console.log(
  'Travesía · ' +
    trails +
    ' bajadas con guía, ' +
    chairs +
    ' remontes, ' +
    frames +
    ' encuadres verificados a ' +
    w +
    ' × ' +
    h +
    '.'
);
