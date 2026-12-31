import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { PreparedSnow, Course } from '../fuentes/pista.js';
import { SkiRun, STEP, kmh } from '../fuentes/esqui.js';
import { speedParts } from '../fuentes/unidades.js';
import { sampleFlight } from '../fuentes/dinamica.js';
import { wrap } from '../fuentes/dem.js';

const load = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const terrain = load('circuitos'),
  paths = load('referencias').paths;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const quantile = (a, q) => a.slice().sort((x, y) => x - y)[Math.ceil(q * a.length) - 1];
const read = (s) => ({ x: s.x, y: s.y, z: s.z, speed: s.speed, clock: s.clock, airborne: s.airborne });
const rates = [30, 48, 60, 90, 120, 144];
const counts = { ground: 0, turn: 0, braking: 0, air: 0, landings: 0 };
// La cifra del velocímetro, sin la unidad.
const speedText = (v) => speedParts(v)[0];
let worstGround = 0,
  worstAir = 0,
  flightPeak = 0;
assert.equal(speedText(0), '0');
assert.equal(speedText(20), '72');
assert.equal(speedText(30), '108');
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(terrain[def.id]), def);
  const s = new SkiRun(course, 'libre');
  assert.equal(s.speed, 0);
  assert.equal(s.visiblePose().speed, 0);
  let controls = {};
  // Piloto con controles a 30 Hz sobre la pista cartográfica. El patrón
  // de referencia es la cuerda 3D entre dos posiciones, sin usar s.d.
  while (!s.completed && s.clock < 150) {
    const { speed: v, d } = s;
    if (s.ticks % 4 === 0) {
      const look = 7 + v * 0.87,
        p = course.at(d + look, course.racingLine(d + look));
      const turn = wrap(Math.atan2(p.x - s.x, s.z - p.z) - s.yaw) * 3.1 - s.turn * 0.26;
      const brake = v > 20.3 || Math.abs(wrap(course.at(d + look + 12).yaw - s.yaw)) * v > 11;
      controls = {
        steer: turn < -0.067 ? -1 : turn > 0.067 ? 1 : 0,
        brake,
        tuck: !brake,
        jump: d > def.jumpAt && d < def.jumpAt + 10,
      };
    }
    const before = read(s);
    s.step(controls);
    assert.ok(Number.isFinite(s.speed) && s.speed >= 0 && s.speed <= s.maxSpeed);
    assert.ok(Math.abs(+speedText(s.speed) - kmh(s.speed)) <= 0.5000001);
    const measured = kmh(distance(before, s) / STEP);
    const expected = kmh((s.speed + before.speed) * 0.5);
    if (!s.flight) {
      worstGround = Math.max(worstGround, Math.abs(expected - measured));
      counts.ground++;
      if (Math.abs(s.turn) > 0.1) counts.turn++;
      if (s.brake > 0.1) counts.braking++;
    } else {
      // La velocidad puede saltar al despegar y al recibir el impacto.
      // Medir por separado el arco hasta tocar nieve y el apoyo posterior.
      const f = s.flight,
        p = {},
        half = {};
      sampleFlight(f, f.until, p);
      sampleFlight(f, f.until / 2, half);
      assert.ok(Math.abs(kmh(distance(before, p) / (STEP * f.until)) - kmh(half.speed)) < 0.001);
      flightPeak = Math.max(flightPeak, p.speed);
      assert.ok(s.maxSpeed >= p.speed - 1e-8);
      if (!s.airborne) {
        assert.ok(f.until >= 0 && f.until <= 1);
        assert.ok(Math.abs(s.snow.contactHeight(p.x, p.z) - p.y) < 0.00001);
        assert.ok(Math.abs(distance(p, s) - s.speed * STEP * (1 - f.until)) < 0.00001);
        counts.landings++;
      } else {
        counts.air++;
        if (before.airborne) worstAir = Math.max(worstAir, Math.abs(expected - measured));
      }
    }
  }
  assert.equal(s.recovered, 0);
  assert.equal(s.pass, course.gates.length);
  assert.ok(s.completed);
  const frameStats = {};
  // A igual paso de reloj, comprobar también la velocidad del cuerpo visible
  // en una pantalla de 48, 60 o 90 Hz, incluso si hay dos imágenes entre pasos.
  for (const hz of rates) {
    const errors = [];
    for (const pos of [0.14, 0.27, 0.39, 0.61, 0.8]) {
      const ride = new SkiRun(course, 'libre');
      ride.place(course.length * pos, 16);
      let last;
      for (let i = 0; i < Math.floor(hz * 0.9); i++) {
        ride.advance(1 / hz, { steer: Math.sin((4 * i) / hz) * 0.34, brake: i / hz > 0.55 });
        const p = ride.visiblePose();
        // Al arrancar aún no hay dos posiciones resueltas para interpolar.
        const shown = Math.max(0, (i + 1) / hz - STEP);
        assert.ok(Math.abs(p.clock - shown) < 1e-8, [def.title, hz, i, p.clock, shown]);
        if (last) {
          const elapsed = p.clock - last.clock;
          assert.ok(elapsed > 0);
          const real = distance(last, p) / elapsed;
          const diff = Math.abs(kmh(real - (last.speed + p.speed) * 0.5));
          assert.ok(Number.isFinite(diff));
          if (p.airborne === last.airborne) errors.push(diff);
        }
        last = read(p);
      }
      ride.recover();
      assert.equal(ride.visiblePose(), ride, 'No atravesar la montaña al reponer al esquiador');
    }
    const p95 = quantile(errors, 0.95);
    frameStats[hz] = +p95.toFixed(5);
    assert.ok(p95 < 0.02, def.title + ' ' + hz + ' Hz, desviación ' + p95 + ' km/h');
  }
  console.log(def.name, '· error del movimiento visible P95 en km/h', JSON.stringify(frameStats));
}
assert.ok(
  counts.ground > 25000 &&
    counts.turn > 2000 &&
    counts.braking > 1000 &&
    counts.air > 100 &&
    counts.landings >= 4
);
assert.ok(worstGround < 0.001 && worstAir < 0.001 && flightPeak > 12);
console.log(
  'Distancia 3D, pasos comprobados',
  counts,
  'máximos sin impactos en km/h',
  worstGround,
  worstAir
);
