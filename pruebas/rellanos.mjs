// El rellano del pie de la pala de Quebrantahuesos, cubierto de nieve en
// herramientas/rellanos.py. El relleno solo añade nieve, no sale de su
// tramo y quita el despegue sin suavizar la pala. Jornada lleva el mismo
// parche: pruebas/nieve.mjs compara las dos nieves cota a cota.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { inflate } from '../fuentes/codec.js';
import { wrap } from '../fuentes/dem.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const patches = read('rellanos');
const { paths } = read('referencias');
const def = CIRCUITS.find((c) => c.slug === 'quebrantahuesos');
assert.deepEqual(Object.keys(patches), [String(def.id)], 'Un único rellano, el de Quebrantahuesos');
const course = new Course(paths, new PreparedSnow(read('circuitos')[def.id]), def);

// El parche: nunca negativo, nulo en su contorno y dentro del tramo.
const p = patches[def.id];
const fill = inflate(p.h, p.w, 0, p.scale, p.l);
let most = 0,
  nodes = 0;
for (let j = 0; j < p.l; j++)
  for (let i = 0; i < p.w; i++) {
    const v = fill[i + j * p.w];
    assert.ok(v >= 0, 'Relleno negativo');
    if (!v) continue;
    assert.ok(i > 0 && j > 0 && i < p.w - 1 && j < p.l - 1, 'Relleno en el contorno del parche');
    const q = course.locate(p.x + 0.25 + i, p.z + 0.25 + j, 290);
    // El tramo y el ancho de RELLANOS en herramientas/rellanos.py.
    assert.ok(q.d >= 270 && q.d <= 345 && Math.abs(q.offset) <= 44, 'Relleno fuera del pie de la pala');
    most = Math.max(most, v);
    nodes++;
  }
assert.ok(nodes > 3000 && most > 3 && most < 5, 'Relleno de ' + most + ' m en ' + nodes + ' nodos');

// El perfil sigue documentando el MDT en bruto. El relleno bajo el eje va
// en su propia columna, interpolado entre los nodos del parche.
const [header, ...rows] = readFileSync(
  new URL('../datos/Perfil_' + def.title + '.csv', import.meta.url),
  'utf8'
)
  .trim()
  .split(/\r?\n/);
assert.ok(header.endsWith(',cota_MDT_m,bajada_25m_grados,rellano_m'), header);
function under(x, z) {
  const u = x - p.x - 0.25,
    v = z - p.z - 0.25;
  const i = Math.floor(u),
    j = Math.floor(v);
  if (i < 0 || j < 0 || i >= p.w - 1 || j >= p.l - 1) return 0;
  const a = u - i,
    b = v - j,
    at = (di, dj) => fill[i + di + (j + dj) * p.w];
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}
let axis = 0;
const ground = [];
for (const row of rows) {
  const [d, , e, n, , , extra] = row.split(',').map(Number);
  const x = e - 300500,
    z = 4715250 - n;
  const want = under(x, z);
  assert.ok(
    Math.abs(extra - want) < 0.002,
    `Perfil con ${extra} m de relleno en ${d} m, el parche da ${want.toFixed(3)}`
  );
  axis = Math.max(axis, extra);
  const snow = course.snow.contactHeight(x, z);
  ground.push({ d, snow, bare: snow - want });
}
assert.ok(axis > 2, 'El perfil no recoge el relleno');

// Los 50 m más inclinados, los que enseñan el mapa y el perfil, acaban donde
// empieza la rampa. Solo el redondeo del pie del muro les quita algo.
function steepest(key) {
  let best = { angle: -90 };
  for (let i = 0; i + 50 < ground.length; i++) {
    const a = ground[i],
      b = ground[i + 50];
    const angle = (Math.atan((a[key] - b[key]) / (b.d - a.d)) * 180) / Math.PI;
    if (angle > best.angle) best = { angle, d: a.d };
  }
  return best;
}
const pala = steepest('snow'),
  bare = steepest('bare');
assert.ok(
  Math.abs(pala.d - bare.d) <= 2 && pala.angle > 35.7 && bare.angle - pala.angle < 0.35,
  `Pala de ${pala.angle.toFixed(2)}° en ${pala.d} m; sin relleno, ${bare.angle.toFixed(2)}° en ${bare.d} m`
);

// La pala conserva su inclinación: más de 33° en cada tramo de 4 m del eje.
const degrees = (a, b) => (Math.atan2(course.at(a).y - course.at(b).y, b - a) * 180) / Math.PI;
for (let d = 240; d < 272; d += 4)
  assert.ok(degrees(d, d + 4) > 33, 'Pala a ' + degrees(d, d + 4).toFixed(1) + '° en ' + d);

// Ningún vuelo de más de 0,3 s desde el pie de la pala, ni con la guía ni
// recto en recogido, en las tres nieves. Mismo piloto que pruebas/fisica.mjs.
function command(s, late) {
  const look = 7 + s.speed * (late ? 0.21 : 0.87);
  const target = course.at(s.d + look, course.racingLine(s.d + look));
  const turn = wrap(Math.atan2(target.x - s.x, s.z - target.z) - s.yaw) * 3.1 - s.turn * 0.26;
  const arc = wrap(course.at(s.d + look + 12).yaw - s.yaw);
  const brake = !late && (s.speed > 20.3 || Math.abs(arc) * s.speed > 11);
  return {
    steer: turn < -0.067 ? -1 : turn > 0.067 ? 1 : 0,
    digital: true,
    brake,
    tuck: !brake,
    jump: false,
  };
}
const riders = {
  'guía sola': ['guia', () => ({})],
  'con guía': ['guia', (s) => command(s, false)],
  'sin ayudas con freno': ['libre', (s) => command(s, false)],
  'recto en recogido': ['libre', (s) => command(s, true)],
};
let runs = 0;
for (const surface of ['pista', 'dura', 'suelta'])
  for (const [name, [mode, drive]] of Object.entries(riders)) {
    const run = new SkiRun(course, mode, undefined, surface);
    let keys = {},
      takeoff = null;
    while (!run.completed && run.clock < 120) {
      if (run.ticks % 4 === 0) keys = drive(run);
      const before = run.airborne;
      run.step(keys);
      if (run.airborne && !before) takeoff = run.d;
      if (before && !run.airborne && takeoff > 278 && takeoff < 300)
        assert.ok(
          run.airTime <= 0.3,
          `${name} en ${surface}: vuela ${run.airTime.toFixed(2)} s desde ${takeoff.toFixed(0)} m`
        );
    }
    assert.ok(run.completed, name + ' en ' + surface);
    runs++;
  }
console.log(
  `Rellanos · pie de la pala de Quebrantahuesos · ${nodes} nodos, hasta ${most.toFixed(2)} m, ${axis.toFixed(2)} m en el eje del perfil · pala de ${pala.angle.toFixed(2)}° en 50 m y > 33° · ${runs} bajadas sin vuelos de más de 0,3 s`
);
