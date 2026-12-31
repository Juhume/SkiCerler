// La guía de la contrarreloj ayuda a pasar las puertas a quien gira hacia ellas
// y no pasa ninguna por quien no toca nada.
// `node pruebas/guia.mjs --todas [jugadores]` mide las seis pistas puerta a puerta.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { clamp, wrap } from '../fuentes/dem.js';
import { staggerTime } from '../fuentes/cuerpo.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  snow = get('circuitos');
const wide = process.argv.includes('--todas');
const courses = CIRCUITS.map((def) => new Course(paths, new PreparedSnow(snow[def.id]), def));
const bySlug = (slug) => courses.find((c) => c.def.slug === slug);
// La misma pista con la guía de los itinerarios, que solo conoce el eje.
const axisOnly = (c) => Object.assign(Object.create(c), { aimAt: () => 0 });
const bearing = (s, g) => wrap(Math.atan2(g.x - s.x, s.z - g.z) - s.yaw);

// La orden final se deduce del amortiguador de `s.steer`. Con una orden
// analógica, lo que no sale del jugador lo ha puesto la guía.
const DAMP = Math.exp(-13 * STEP);
function guided(s, keys) {
  const before = s.steer,
    recovered = s.recovered;
  s.step(keys);
  return s.recovered === recovered ? (s.steer - before * DAMP) / (1 - DAMP) : keys.steer;
}

// 1. Sin órdenes, la guía es exactamente la del eje.
const alone = courses.map((c) => {
  const s = new SkiRun(c, 'guia'),
    plain = new SkiRun(axisOnly(c), 'guia');
  while (!s.completed) {
    s.step();
    plain.step();
    assert.equal(s.x, plain.x, c.def.name + ' guía sola en ' + s.d);
    assert.equal(s.z, plain.z);
    assert.equal(s.speed, plain.speed);
  }
  assert.equal(s.intent, 0);
  return s.pass + '/' + c.gates.length;
});

// 2. Fuera de la contrarreloj tampoco cambia nada, aunque se gire.
for (const slug of ['cogulla', 'quebrantahuesos']) {
  const c = bySlug(slug);
  const s = new SkiRun(c, 'guia', undefined, 'pista', true),
    plain = new SkiRun(axisOnly(c), 'guia', undefined, 'pista', true);
  for (let i = 0; i < 30 / STEP && !s.completed; i++) {
    const keys = {
      steer: Math.sign(Math.round(Math.sin(i / 160) * 1.2)),
      digital: i % 2400 < 1200,
      tuck: i % 900 < 300,
    };
    s.step(keys);
    plain.step(keys);
    assert.equal(s.x, plain.x, 'Esquí libre en ' + s.d);
    assert.equal(s.yaw, plain.yaw);
  }
}

// Ni en la curva con la que se sale en Marmotas: la recta a la primera puerta
// cruza la caseta, y la guía la rodea por el eje aunque se gire hacia ella.
{
  const c = bySlug('marmotas'),
    s = new SkiRun(c, 'guia'),
    plain = new SkiRun(axisOnly(c), 'guia');
  while (s.d < 14) {
    const keys = { steer: clamp(bearing(s, c.gates[0]) * 3, -1, 1), tuck: true };
    s.step(keys);
    plain.step(keys);
    assert.equal(s.x, plain.x, 'curva de salida de Marmotas en ' + s.d);
  }
}

// 3. Girar hacia la puerta hasta apuntarle y soltar. Desde el eje, a 50 m.
// Dónde es exacto que una orden acerca a la puerta. Más lejos, la guía mira por
// el eje. En los últimos 5 m, ya entre los palos, el rumbo a su centro no dice
// nada. Y en una horquilla la recta a la puerta se sale de la pista.
function straight(s, g) {
  const look = g.d - s.d;
  const bow = (look * Math.abs(wrap(s.course.at(s.d + look).yaw - s.course.at(s.d).yaw))) / 8;
  return look > 5 && look <= 50 && bow < 4;
}
let released = 0;
for (const c of courses) {
  for (const [i, g] of c.gates.entries()) {
    for (const surface of ['pista', 'dura']) {
      for (const digital of [true, false]) {
        const label = [c.def.name, 'puerta', i + 1, surface, digital ? 'teclado' : 'táctil'].join(' ');
        const s = new SkiRun(c, 'guia', undefined, surface);
        s.place(Math.max(2, g.d - 50), 15);
        s.next = i;
        // Si la pista ya apunta a la puerta, espera a que haga falta girar: sin
        // ninguna orden manda la guía sola, que no pasa puertas.
        let turned = false,
          free = false;
        while (s.next === i) {
          const error = bearing(s, g),
            aimed = Math.abs(error) < 0.02;
          free ||= turned && aimed;
          const steer = free || aimed ? 0 : digital ? Math.sign(error) : clamp(error * 3, -0.6, 0.6);
          turned ||= steer !== 0;
          const keys = { steer, digital, brake: s.speed > 19 };
          const near = straight(s, g),
            aim = guided(s, keys);
          if (steer && !digital && !s.airborne && near)
            assert.ok(aim * Math.sign(steer) >= Math.abs(steer) - 1e-9, label + ' se opone');
          assert.ok(s.clock < 20, label);
        }
        const { ok, gap } = s.outcomes.at(-1);
        assert.ok(ok, `${label} soltada con rumbo y perdida por ${gap.toFixed(1)} m`);
        released++;
      }
    }
  }
}

// 4. En el aire manda el jugador. Lo que gira hacia la puerta antes de caer se
// conserva después, también si la caída lo desequilibra.
function hop(c, i, mode, turn) {
  const g = c.gates[i],
    s = new SkiRun(c, mode);
  s.place(Math.max(2, g.d - 75), 19);
  s.next = i;
  let flown = 0,
    landed = 0,
    side = 0;
  while (s.next === i && landed < 1 && s.clock < 6) {
    const flying = s.airborne;
    if (flying && !flown) side = Math.sign(bearing(s, g));
    // Un toque de 0,35 s en vuelo o, con `hold`, girando hasta el final.
    const steer =
      turn && flown < 0.35 && flying
        ? 0.9 * side
        : turn === 'hold' && landed
          ? 0.5 * Math.sign(bearing(s, g))
          : 0;
    const near = straight(s, g),
      aim = guided(s, { steer, tuck: true, jump: !flown && s.clock < 0.5 });
    if (flying) flown += STEP;
    if (flying && s.airborne)
      assert.ok(Math.abs(aim - steer) < 1e-9, `${c.def.name} puerta ${i + 1}: la guía gira en el aire`);
    if (flying && !s.airborne) {
      s.upset = 0.8;
      s.upsetTime = staggerTime(0.8);
    }
    if (landed && steer && near && !s.airborne)
      assert.ok(
        aim * Math.sign(steer) >= 0.5 - 1e-9,
        `${c.def.name} puerta ${i + 1}: se opone al recuperar el equilibrio`
      );
    if (flown && !s.airborne) landed += STEP;
  }
  return landed ? side * bearing(s, g) : null;
}
const kept = ['guia', 'libre'].map((mode) => {
  let total = 0;
  for (const slug of ['labert', 'cogulla', 'tempestades', 'marmotas'])
    for (const i of bySlug(slug).gates.keys()) {
      const [still, turned] = [false, true].map((turn) => hop(bySlug(slug), i, mode, turn));
      if (still !== null && turned !== null) total += still - turned;
      hop(bySlug(slug), i, mode, 'hold');
    }
  return total;
});
assert.ok(
  kept[0] > 0.6 * kept[1],
  `Del giro en el aire quedan ${kept[0].toFixed(2)} rad con guía y ${kept[1].toFixed(2)} sin ella`
);

// 5. Jugadores aproximados: miran la siguiente puerta con retraso, con teclas de
// todo o nada o arrastrando el dedo, y con un tope de velocidad propio.
function random(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function person(p, digital) {
  const rnd = random(p.seed),
    past = [];
  let key = 0,
    held = 0,
    finger = 0,
    slow = false;
  return (s) => {
    past.push({ x: s.x, z: s.z, yaw: s.yaw, d: s.d, next: s.next, v: s.speed * 3.6 });
    const seen = past[Math.max(0, past.length - 1 - Math.round(p.delay * 30))];
    const { gates, finish } = s.course;
    const g = gates[seen.next] ?? finish,
      after = gates[seen.next + 1] ?? finish;
    const cut = 0.35 * clamp(1 - (g.d - seen.d) / (p.lead * 30), 0, 1);
    const target = { x: g.x + (after.x - g.x) * cut, z: g.z + (after.z - g.z) * cut };
    const error = bearing(seen, target) + (rnd() - 0.5) * p.noise;
    slow = seen.v > p.top + 4 || (seen.v > p.top - 4 && slow);
    held += 1 / 30;
    const want = Math.abs(error) > p.on ? Math.sign(error) : Math.abs(error) < p.off ? 0 : key;
    if (want !== key && held >= 0.08) {
      key = want;
      held = 0;
    }
    finger += (clamp(error * p.gain, -1, 1) - finger) * (1 - Math.exp(-1 / 30 / p.lag));
    return { steer: digital ? key : finger, digital, brake: slow, tuck: !slow };
  };
}
const rnd = random(2027);
const people = Array.from({ length: wide ? +process.argv.at(-1) || 60 : 16 }, (_, seed) => ({
  seed: seed + 1,
  delay: 0.15 + rnd() * 0.25,
  on: 0.05 + rnd() * 0.2,
  off: 0.01 + rnd() * 0.05,
  top: 45 + rnd() * 75,
  noise: rnd() * 0.08,
  lead: 0.3 + rnd() * 0.9,
  gain: 1.5 + rnd() * 3.5,
  lag: 0.06 + rnd() * 0.2,
}));
const table = [];
for (const slug of wide ? CIRCUITS.map((c) => c.slug) : ['tempestades', 'quebrantahuesos']) {
  const c = bySlug(slug);
  for (const digital of [true, false]) {
    const [help, none] = ['guia', 'libre'].map((mode) => {
      const hits = c.gates.map(() => 0);
      for (const p of people) {
        const s = new SkiRun(c, mode),
          act = person(p, digital);
        let keys;
        while (!s.completed && s.clock < 240) {
          if (s.ticks % 4 === 0) keys = act(s);
          const g = c.gates[s.next],
            error = g && Math.abs(keys.steer) > 0.1 && !s.airborne ? bearing(s, g) : 0;
          const near = g && straight(s, g);
          const aim = guided(s, keys);
          if (digital || !near || Math.abs(error) < 0.03) continue;
          // Acercarse a la puerta no se discute. Alejarse conserva la mitad.
          const kept = aim / keys.steer;
          assert.ok(
            kept >= (error * keys.steer > 0 ? 1 : 0.5) - 1e-9,
            `${c.def.name} ${mode} ${s.d} conserva ${kept}`
          );
        }
        s.outcomes.forEach((o, i) => (hits[i] += o.ok));
      }
      return hits;
    });
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const label = c.def.name + (digital ? ' teclado' : ' táctil');
    assert.ok(sum(help) >= sum(none), `${label}: ${sum(help)} puertas con guía y ${sum(none)} sin ella`);
    // Alguna puerta puede ceder un poco: quien no llega a girar va por el eje.
    const worse = help.map((n, i) => (none[i] - n) / people.length);
    assert.ok(Math.max(...worse) <= 0.13, `${label}: la guía resta ${worse}`);
    if (wide)
      console.log(
        label,
        help
          .map(
            (n, i) =>
              `${i + 1}: ${Math.round((100 * n) / people.length)}/${Math.round((100 * none[i]) / people.length)}`
          )
          .join(' · ')
      );
    table.push(
      `${label} ${Math.round((100 * sum(help)) / people.length / c.gates.length)}/${Math.round((100 * sum(none)) / people.length / c.gates.length)} %`
    );
  }
}
console.log(
  `Guía · sola ${alone.join(', ')} · ${released} puertas soltadas con rumbo y pasadas · conserva el ${Math.round((100 * kept[0]) / kept[1])} % del giro en el aire · acierto con guía/sin ayudas: ${table.join(', ')}`
);
