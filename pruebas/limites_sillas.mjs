import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SkiLifts } from '../fuentes/remontes.js';
import { ChairTour } from '../fuentes/telesilla.js';
import { conjunto } from '../fuentes/coleccion.js';

const data = (id) => JSON.parse(readFileSync(new URL('../datos/' + id + '.json', import.meta.url)));
const { lifts, houses } = data('estacion');
const station = new SkiLifts(lifts, houses);
const tour = new ChairTour({ resort: { lifts: station }, data: data('referencias') });
station.fine = 47;
station.mid = 124;

// Registrar el tramo usado por la silla del jugador. Sin generar geometría
// podemos recorrer todas las uniones y ambos lados de cada límite.
let current,
  riders,
  companions,
  samples = 0;
const model = { ride() {} };
const rider = {
  model,
  add() {
    riders.push(current);
  },
};
const companion = {
  model,
  add() {
    companions++;
  },
};
const batch = { add() {}, hinge() {}, legs() {} };
const world = {
  kit: conjunto('bruma'),
  stats: { carriers: 0 },
  batches: {
    use(key) {
      if (key === 'viajeroPropio') return rider;
      if (key.startsWith('companero')) return companion;
      return batch;
    },
  },
};
function check(time) {
  const { line } = tour;
  const { seconds } = tour.place(time);
  const phase = line.phase(seconds);
  world.state = { seconds, chair: { id: line.data.id } };
  line.visible = line.spans.filter((b) => b.up && !b.turn && Math.abs(b.progress - phase) <= line.spacing);
  const expected = line.visible.find((b) => b.progress <= phase && phase < b.until);
  assert.ok(expected);
  riders = [];
  companions = 0;
  station.chairs(world, line);
  const label = line.data.name + ' · ' + time + ' s';
  assert.deepEqual(riders, [expected.progress], label);
  assert.equal(companions, 2, label);
  samples++;
}

const castanesa = tour.lines.findIndex((line) => line.data.name === 'Castanesa');
assert.ok(castanesa >= 0);
for (let i = 0; i < tour.lines.length; i++) {
  tour.begin(i + castanesa);
  const { line } = tour;
  const point = line.point.bind(line);
  line.point = (span, t, out) => {
    current = span.progress;
    return point(span, t, out);
  };
  for (const span of line.spans) span.range = 5;
  check(tour.duration);
  for (const { progress } of line.spans) {
    if (progress < tour.start || progress > tour.stop) continue;
    for (const dt of [0, -1e-6, 1e-6, -1e-10, 1e-10, -1e-13, 1e-13]) {
      const t = (progress - tour.start) / line.speed + dt;
      if (t >= 0 && t <= tour.duration) check(t);
    }
  }
}
console.log(
  'Telesilla · un viajero y dos acompañantes en',
  samples,
  'muestras de',
  tour.lines.length,
  'líneas'
);
