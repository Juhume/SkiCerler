// Saltos: absorber una rasante, elegir el momento, inclinarse en el aire y
// recibir bien o mal. Una mala recepción cuesta tiempo, nunca una caída.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEGS, STAGGER, offBalance } from '../fuentes/cuerpo.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { DEG, wrap } from '../fuentes/dem.js';
import { snapshot } from '../fuentes/dinamica.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { plane } from './plano.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));

// Una rasante de 1,7 m sobre una pista de 8°, y la de Labert tal y como es.
const crest = (_, z) => -0.85 * (1 + Math.tanh((-z - 30) / 2.8));
const analytic = { edge: 26.6, end: 95, before: 15, start: () => plane(21, 8, 0, 'pista', crest) };
const def = CIRCUITS.find((c) => c.slug === 'labert');
const course = new Course(get('referencias').paths, new PreparedSnow(get('circuitos')[def.id]), def);
const labert = {
  edge: 400.4,
  end: 455,
  before: 8,
  start(mode = 'libre') {
    const s = new SkiRun(course, mode);
    s.place(366, 24.6);
    return s;
  },
};

// Mismo punto de partida y misma trazada. Cambian el salto y la postura.
const none = () => false;
function ride(place, jump = none, air = {}, mode) {
  const s = place.start(mode);
  s.startPush = 0;
  const out = { s, lands: [], air: 0, height: 0, reach: 0, stagger: 0, spin: 0, attitude: 0 };
  s.event = (type, info) => type === 'land' && out.lands.push({ ...info, d: s.d });
  while (s.d < place.end && s.clock < 12) {
    const look = 7 + s.speed * 0.87,
      p = s.course.at(s.d + look, 0);
    const aim = wrap(Math.atan2(p.x - s.x, s.z - p.z) - s.yaw) * 3.1 - s.turn * 0.26;
    const pitch = s.pitch,
      flying = s.airborne;
    s.step({ steer: s.airborne ? 0 : Math.max(-1, Math.min(1, aim)), jump: jump(s), ...(s.airborne ? air : {}) });
    if (s.airborne) {
      out.air += STEP;
      out.height = Math.max(out.height, s.height);
      const path = Math.atan2(s.up, s.forward);
      out.attitude = Math.max(out.attitude, Math.abs(s.pitch - path));
      if (flying) out.spin = Math.max(out.spin, Math.abs(s.pitch - pitch) / STEP);
    }
    out.reach = Math.max(out.reach, s.stretch);
    if (s.upsetTime > 0) out.stagger += STEP;
  }
  assert.equal(s.recovered, 0, 'Un salto no puede acabar en caída');
  out.time = s.clock;
  return out;
}
// Pulsar nueve metros antes y aguantar hasta que las piernas se estiran.
const absorb = (edge) => {
  let done = false;
  return (s) => {
    if (s.airborne || (s.spent && !s.hipHeight)) done = true;
    return !done && s.d > edge - 9;
  };
};
const release = (edge, at) => (s) => s.d > edge + at - 11 && s.d < edge + at;

// 1. El momento del salto. Absorber vuela menos y llega antes. Soltar en el
// borde sube más, vuela más y llega después. Adelantarlo lo justo aterriza
// al otro lado sin apenas vuelo y también gana a quien no hace nada.
const summary = [];
for (const [name, place] of Object.entries({ analítica: analytic, labert })) {
  const { edge } = place;
  const idle = ride(place),
    soaked = ride(place, absorb(edge)),
    popped = ride(place, release(edge, -1.5)),
    early = ride(place, release(edge, -place.before));
  assert.ok(idle.air > 0.3, name + ' debe despegar sin tocar nada: ' + idle.air);
  assert.ok(soaked.air < 0.5 * idle.air, name + ' absorber acorta el vuelo: ' + soaked.air);
  assert.ok(soaked.time < idle.time && soaked.s.speed > idle.s.speed, name + ' absorber es más rápido');
  assert.ok(soaked.reach > 0.05 && soaked.reach <= LEGS + 0.02, name + ' recorrido ' + soaked.reach);
  assert.ok(popped.height > idle.height + 0.4 && popped.air > 1.4 * idle.air, name + ' el borde da altura');
  assert.ok(popped.time > idle.time, name + ' volar más cuesta tiempo');
  assert.ok(early.air < popped.air + 0.01 && early.lands[0].d < edge + 4, name + ' adelantar ' + early.air);
  assert.ok(early.time < idle.time && soaked.time < early.time + 0.05, name + ' adelantar gana algo de tiempo');
  const s = (r) => r.air.toFixed(2);
  summary.push(`${name} ${s(idle)} s sin tocar, ${s(soaked)} absorbiendo, ${s(popped)} en el borde`);
}

// 2. Lo que no cabe en las piernas despega, pero más tarde y más bajo.
const drop = { edge: 25.7, end: 130, start: () => plane(22, 8, 0, 'pista', (_, z) => 1.9 * crest(0, z)) };
const big = ride(drop),
  soft = ride(drop, absorb(25.7));
assert.ok(big.air > 0.6 && soft.air > 0.2 && soft.air < big.air - 0.1, 'rasante grande ' + soft.air);
assert.ok(soft.reach > 0.9 * LEGS && soft.time < big.time);

// 3. Ni vivir flexionado ni bombear salen gratis. La reserva se cansa, un
// recorrido gastado no salta y en una ladera lisa saltar nunca acelera.
const tired = ride(labert, (s) => s.d > 367);
assert.ok(tired.air > ride(labert, absorb(400.4)).air, 'aguantar abajo cansa las piernas');
{
  const s = labert.start();
  s.startPush = 0;
  const hold = absorb(400.4);
  let jumps = 0;
  s.event = (type) => type === 'jump' && jumps++;
  for (let i = 0; i < 260; i++) s.step({ jump: hold(s) });
  assert.equal(jumps, 0, 'Soltar con las piernas ya estiradas no es un salto');
}
const slope = (keys) => {
  const s = plane(12, 13);
  for (let i = 0; i < 1200; i++) s.step(keys(i));
  return s;
};
const smoothRide = slope(() => ({}));
for (const [press, period] of [
  [6, 12],
  [24, 36],
  [60, 72],
  [50, 110],
]) {
  const pumped = slope((i) => ({ jump: i % period < press }));
  assert.ok(pumped.d < smoothRide.d && pumped.speed < smoothRide.speed + 0.01, 'Bombear acelera ' + period);
}
const held = slope(() => ({ jump: true }));
assert.ok(Math.abs(held.d - smoothRide.d) < 0.5, 'Llevar el salto pulsado no acelera');

// 4. Un salto corto justo antes de una rasante no la anula: al recibir, las
// piernas también tienen un recorrido limitado.
{
  const cliff = (_, z) => 1.9 * crest(0, z);
  const s = plane(23, 8, 0, 'pista', cliff);
  s.cooldown = 0.38;
  let flew = false;
  for (let i = 0; i < 160; i++) {
    s.cooldown = Math.max(s.cooldown, i < 150 ? 0.2 : 0);
    s.step({});
    flew ||= s.airborne;
  }
  assert.ok(flew, 'La recepción anterior no puede pegar los esquís a la nieve');
}

// 5. La postura en el aire. Sin tocar nada las colas llegan algo antes. ↓ las
// levanta y ↑ las lleva a apuntar a donde se cae. Con guía se corrige sola.
const jump = release(400.4, -1.5);
const neutral = ride(labert, jump),
  back = ride(labert, jump, { brake: true }),
  front = ride(labert, jump, { tuck: true });
const tilt = (r) => r.lands[0].tilt / DEG;
assert.ok(tilt(neutral) > 2 && tilt(neutral) < 15, 'neutra ' + tilt(neutral));
assert.ok(tilt(back) > tilt(neutral) + 5 && tilt(front) < tilt(neutral) - 5, tilt(back) + ' ' + tilt(front));
assert.ok(back.lands[0].sit > 0.4 && back.lands[0].sit > neutral.lands[0].sit + 0.2);
assert.ok(back.time > neutral.time && back.stagger > neutral.stagger, 'caer sentado cuesta tiempo');
for (const r of [neutral, back, front]) {
  assert.ok(r.spin < 1.3, 'El cuerpo gira demasiado deprisa ' + r.spin);
  assert.ok(r.attitude < 0.72, 'El cuerpo no puede rotar libremente ' + r.attitude);
}
for (const air of [{}, { brake: true }, { tuck: true }]) {
  const guided = ride(labert, jump, air, 'guia');
  assert.ok(Math.abs(tilt(guided)) < 3 && !guided.stagger, 'La guía recibe paralela ' + tilt(guided));
}

// 6. Desequilibrio. Dura entre 0,5 y 1,2 s según lo grave, quita autoridad de
// giro, frena un poco y se recupera solo, sin parar ni devolver a la pista.
let previous = 0,
  staggers = 0;
for (let lift = 0; lift <= 32; lift += 4)
  for (const height of [0.3, 1, 2.5]) {
    const s = plane(18, 14);
    s.step({ jump: true });
    for (let i = 0; i < 30; i++) s.step({ jump: true });
    s.step({});
    let hit;
    s.event = (type, info) => (hit = type === 'land' ? info : hit);
    s.up += 2.6 * Math.sqrt(height);
    while (s.airborne) {
      // Fijar la inclinación de llegada con las espátulas cada vez más altas.
      s.pitch = s.poise = s.slope + lift * DEG;
      s.pitchRate = 0;
      s.step({});
    }
    assert.ok(hit && hit.loss < 0.58 && s.speed > 5);
    const total = s.upsetTime;
    if (hit.sit > 0.08) {
      staggers++;
      assert.ok(total > STAGGER[0] - 2 * STEP && total <= STAGGER[1], 'dura ' + total);
      const at = s.speed;
      let ticks = 0;
      while (s.upsetTime > 0) {
        s.step({});
        ticks++;
        assert.ok(offBalance(s) <= 1 && !s.airborne);
      }
      assert.ok(ticks * STEP <= STAGGER[1] + STEP && s.speed > 0.8 * at && s.recovered === 0);
      assert.equal(offBalance(s), 0);
    } else assert.equal(total, 0);
    if (height === 2.5) {
      assert.ok(hit.sit >= previous - 1e-9, 'Más inclinación nunca puede ser menos grave');
      previous = hit.sit;
    }
  }
assert.ok(previous > 0.95 && staggers >= 8);
const carve = (upset) => {
  const s = plane(18, 12);
  if (upset) Object.assign(s, { upset, upsetTime: STAGGER[1] });
  for (let i = 0; i < 72; i++) s.step({ steer: 1 });
  return Math.abs(s.yaw);
};
assert.ok(carve(1) < 0.8 * carve(0) && carve(1) > 0.25 * carve(0), 'Aun desequilibrado se puede girar');

// 7. De puntas o muy fuerte, compresión honda. Un golpe suave apenas se nota.
const depth = (up, pitch) => {
  const s = plane(18, 14);
  for (let i = 0; i < 31; i++) s.step({ jump: true });
  s.step({});
  s.up += up;
  while (s.airborne) {
    if (pitch != null) s.pitch = s.poise = s.slope + pitch * DEG;
    s.step({});
  }
  let seat = 0;
  for (let i = 0; i < 60; i++) {
    s.step({});
    seat = Math.max(seat, s.seat);
  }
  return seat;
};
assert.ok(depth(3, -25) > depth(0, 0) + 0.12 && depth(5, 0) > depth(0, 0) + 0.12);

// 8. Lo mismo a cualquier cadencia de pantalla y al repetir desde una copia.
const script = [
  [0.9, {}],
  [0.45, { jump: true }],
  [0.35, { brake: true }],
  [0.4, { tuck: true, steer: 0.4 }],
  [0.3, { jump: true }],
  [1, {}],
];
function play(hz) {
  const s = labert.start();
  s.startPush = 0;
  for (const [duration, keys] of script)
    for (let i = 0; i < hz * duration - 1e-9; i++) s.advance(Math.min(1 / hz, duration - i / hz), keys);
  return s;
}
const reference = play(120);
assert.ok(reference.bestAir > 0.2);
for (const hz of [10, 30, 48, 60, 90, 144]) assert.deepEqual(snapshot(play(hz)), snapshot(reference), hz + ' Hz');
{
  const s = labert.start(),
    hold = absorb(400.4);
  s.startPush = 0;
  while (!(s.stretch > 0.05)) s.step({ jump: hold(s) });
  const copy = labert.start();
  Object.assign(copy, snapshot(s), { p: { ...s.p } });
  for (let i = 0; i < 90; i++) for (const r of [s, copy]) r.step({ jump: i < 12 });
  assert.deepEqual(snapshot(copy), snapshot(s), 'Practicar desde media absorción');
}

console.log('Saltos · ' + summary.join(' · '));
console.log(
  `Recepción en grados sobre la ladera: sin tocar ${tilt(neutral).toFixed(0)}, atrás ${tilt(back).toFixed(0)}, ` +
    `delante ${tilt(front).toFixed(0)} · desequilibrio de ${back.stagger.toFixed(2)} s como mucho, sin caídas · ` +
    'igual de 10 a 144 Hz'
);
