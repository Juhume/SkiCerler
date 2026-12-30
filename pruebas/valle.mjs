import assert from 'node:assert/strict';
import { clamp, smooth, wrap } from '../fuentes/dem.js';
import { SNOWS } from '../fuentes/dinamica.js';
import { DayParty } from '../fuentes/grupo.js';
import { Course } from '../fuentes/pista.js';
import { valleyRoute, ValleyRun } from '../fuentes/valle.js';

// Reproductor de entradas analógicas solo para esta prueba. Nunca accede a
// la flecha del mapa y no modifica la posición, el rumbo ni la velocidad.
// Prepara el viraje en el Camino del Sarrau y rodea la red de Les Pllanes.
function testInput(course, s, pos) {
  const v = s.speed;
  const d = pos.d + clamp(6 + v * 1.1, 10, 26);
  const offset =
    d >= course.length - 290
      ? -5 * smooth(1 - Math.abs(d - (course.length - 248)) / 57)
      : -4 * smooth(1 - Math.abs(d - 2503) / 48);
  const q = course.at(d, offset);
  const arc = wrap(q.yaw - pos.yaw);
  const aim = Math.atan2(q.x - s.x, s.z - q.z);
  const steer = clamp(
    (wrap(aim - s.yaw) * 1.95 - s.turn * 0.22) / clamp(11.6 / Math.max(3, v), 0.36, 1.3),
    -1,
    1
  );
  // En las horquillas, preparar la entrada antes del ápice. Al abrir la
  // trazada sobre nieve dura queda menos margen entre el borde y el bosque.
  const bend = Math.abs(wrap(course.at(pos.d + 26).yaw - pos.yaw));
  const brake = clamp(Math.max(
    (Math.abs(arc) * v - 5.8) * 0.16 + (v - 16.5) * 0.24,
    smooth((bend - 1.15) / 0.7) * (v - 7.5) * 0.33
  ), 0, 0.94);
  return { steer, brake, tuck: v < 4 ? 1 : 0 };
}

function snowDistance(line, snow) {
  let length = 0;
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [u, v] = line[i];
    const plan = Math.hypot(u - x, v - z),
      n = Math.ceil(plan);
    assert.ok(n > 0);
    let y = snow.height(x, z);
    for (let j = 1; j <= n; j++) {
      const next = snow.height(x + ((u - x) * j) / n, z + ((v - z) * j) / n);
      length += Math.hypot(next - y, plan / n);
      y = next;
    }
  }
  return length;
}

export function checkValley({ data, snow, stops, start, traffic, space, full }) {
  const route = valleyRoute(data);
  const { line, gaps } = route;
  const expected = ['Colladeta', 'Cota 2000', 'Robellons', 'Les Pllanes', 'El Molino'];
  assert.deepEqual(
    route.stops.map((p) => p.name),
    expected
  );
  assert.deepEqual(gaps, []);
  const cut = route.stops[0].end;
  assert.deepEqual(line[cut], [-1395.24,985.05]);
  assert.ok(line.slice(cut,cut+24).some(([x,z])=>x===-1399.5 && z===959.08));
  const distance = snowDistance(line, snow);
  // El paso por el firme del Camino del Sarrau conserva los nodos de
  // conexión y acorta 1,66 m el recorrido frente al que pisaba el talud.
  assert.equal(Math.round(distance * 10), 74318);
  assert.equal(Math.round(route.meters / 100), Math.round(distance / 100));
  const trial = new ValleyRun(route);
  const probe = { ...route.stops[4], event: () => assert.fail('Fuera de orden') };
  trial.step(probe);
  trial.step({ ...probe, ...route.stops[0], airborne: true });
  assert.equal(trial.count, 0);
  assert.ok(trial.cue(probe).far);
  const origin = stops.get('pico');
  // El gesto del jugador produce exactamente la misma bajada con y sin indicador.
  const status = (enabled) => {
    const s = start(origin);
    if (enabled) s.itinerary = new ValleyRun(route);
    for (let i = 0; i < 2400; i++) {
      s.step({ steer: 0.28 * Math.sin(i / 120), tuck: i < 890 });
      if (enabled && i % 10 === 0) s.itinerary.cue(s);
    }
    return [s.x, s.y, s.z, s.speed, s.yaw, s.ticks, s.meters];
  };
  assert.deepEqual(status(true), status(false));
  console.log(
    'Valle ·',
    line.length,
    'vértices ·',
    distance.toFixed(1),
    'm sobre nieve · cinco tramos continuos · giro y freno independientes del mapa'
  );
  if (!full) return;

  const def = { id: 1, gates: [], splits: [] };
  const reference = new Course([{ id: 1, line }], snow, def);
  for (const surface of Object.keys(SNOWS)) {
    const seen = [];
    const s = start(origin, surface, (type, name) => {
      if (type === 'valley') seen.push(name);
    });
    const party = new DayParty(s, space, traffic);
    s.collision = () => (!space.free(s.x, s.z, s.height) ? 'fixed' : party.nearPlayer() ? 'person' : null);
    s.itinerary = new ValleyRun(route);
    let d = 0;
    while (s.clock < 900 && d < reference.length - 3) {
      const pos = reference.locate(s.x, s.z, d);
      d = pos.d;
      assert.ok(pos.error < 30);
      if (s.ticks % 15 === 0 && s.itinerary.next) {
        const cue = s.itinerary.cue(s);
        assert.ok(Number.isFinite(cue.x + cue.z));
      }
      s.step(testInput(reference, s, pos));
      assert.equal(s.recovered, 0, surface + ' · ' + s.obstacle + ' · ' + d);
    }
    assert.deepEqual(seen, expected);
    assert.ok(s.clock < 900 && !s.completed && s.itinerary.count === 5 && !s.itinerary.cue(s));
    assert.ok(s.mode === 'libre' && s.freeSki && !s.history.length);
    const [x, z] = line.at(-1);
    assert.ok(Math.hypot(s.x - x, s.z - z) < 6);
    console.log(
      surface,
      '·',
      s.meters.toFixed(1),
      'm recorridos ·',
      s.clock.toFixed(2),
      's de simulación · cinco pasos y cero rescates'
    );
  }
}
