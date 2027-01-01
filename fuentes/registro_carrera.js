import { clamp } from './dem.js';
import { STEP, snapshot } from './dinamica.js';
import { unpack } from './codec.js';

// Grabación de una contrarreloj para la clasificación. Guarda las órdenes del
// jugador, no el resultado: quien la recibe repite la bajada con la misma
// física y el tiempo sale de ahí. Grabar sólo mira. La bajada es idéntica, bit
// a bit, con grabación y sin ella.
//
// Las órdenes solas no bastan. Math.sin o Math.hypot no dan el mismo último bit
// en Chrome, Firefox, Safari y Node, y tras unos golpes a las puertas esa
// diferencia llega a cambiar el tiempo. La cinta lleva también por dónde pasó la
// bajada: en cada punto se comprueba la simulación y se sigue desde él. Lo
// corregido en toda la carrera no puede sumar más que SLACK, así que mentir en
// los puntos no sirve para ganar nada.

// Seis minutos. Más allá la bajada no puntúa.
const MAX_TICKS = Math.round(360 / STEP);
// Tamaño de la prueba en JSON. Caben los seis minutos con un mando analógico
// que cambia a 60 Hz y nunca repite un valor. El margen es para lo que aún
// puede escribir el último paso.
export const MAX_PROOF_BYTES = 1 << 20;
const MAX_TAPE = 0.75 * MAX_PROOF_BYTES - 1024;
// Formato de la cinta. La física y los trazados los identifica el reglamento.
const VERSION = 1;

// Un punto por segundo, y otro antes y después de cada golpe.
const PACE = Math.round(1 / STEP);
// En metros, radianes y m/s. Entre navegadores la suma ronda 1e-10.
const SLACK = 1e-5;
// Las partes del cuerpo que entran a la vez en una lona empatan, y el último bit
// decide cuál cuenta. Si la simulación elige otra, el tramo se repite desde una
// centésima de nanómetro más allá, que es volver a echarlo a suertes. Con un
// golpe entre dos puntos, eso es un solo paso. SPARE son los que se pueden
// repetir en toda la bajada, y volver atrás cuesta REWIND.
const NUDGE = 1e-11;
const SPARE = 50 * PACE;
const REWIND = 10;

// Lo que sigue a los pasos dados con las mismas órdenes.
const ORDER = 0, // otras órdenes
  RESCUE = 1, // vuelta atrás, por salirse o con el botón
  CANCEL = 2, // salto cargado que se suelta sin saltar, al pausar por ejemplo
  PIN = 3; // punto de comprobación
// Lo más que se admite de cada uno, en el mismo orden. Seis minutos chocando
// adrede contra los palos dan unos 2000 puntos.
const MOST = [MAX_TICKS, 200, MAX_TICKS, 4000];

const still = { steer: 0, brake: 0, tuck: 0, jump: false, digital: false };
const axes = ['steer', 'brake', 'tuck'];
// Una tecla sólo da estos valores. Los demás se escriben enteros.
const keys = [0, 1, -1];
const ANALOG = 3;

// Posición, rumbo y velocidad. Lo demás sale de ahí o se olvida en décimas de
// segundo. El último número resume los golpes del tramo: un empate resuelto al
// revés cambia el sitio del contacto antes que la trayectoria.
const place = (run, hits) => [
  run.x,
  run.z,
  run.yaw,
  run.speed,
  run.hits.slice(hits).reduce((sum, hit) => sum + hit.a + hit.h, 0),
];

class Writer {
  constructor() {
    this.bytes = new Uint8Array(4096);
    this.view = new DataView(this.bytes.buffer);
    this.length = 0;
    this.seen = new Map();
  }
  reserve(size) {
    if (this.length + size <= this.bytes.length) return;
    const wider = new Uint8Array(2 * this.bytes.length);
    wider.set(this.bytes);
    this.bytes = wider;
    this.view = new DataView(wider.buffer);
  }
  byte(value) {
    this.reserve(1);
    this.bytes[this.length++] = value;
  }
  integer(value) {
    for (; value > 127; value >>= 7) this.byte((value & 127) | 128);
    this.byte(value);
  }
  number(value) {
    this.reserve(8);
    this.view.setFloat64(this.length, value, true);
    this.length += 8;
  }
  // Una palanca o un dedo repiten mucho los mismos valores. Cada uno se escribe
  // entero la primera vez y después por su número de orden.
  analog(value) {
    const known = this.seen.get(value);
    this.integer(known ?? this.seen.size);
    if (known !== undefined) return;
    this.seen.set(value, this.seen.size);
    this.number(value);
  }
  order(order) {
    const codes = axes.map((axis) => {
      const k = keys.indexOf(order[axis]);
      return k < 0 ? ANALOG : k;
    });
    const [steer, brake, tuck] = codes;
    this.byte(steer | (brake << 2) | (tuck << 4) | (order.jump << 6) | (order.digital << 7));
    axes.forEach((axis, i) => codes[i] === ANALOG && this.analog(order[axis]));
  }
  text() {
    const bytes = this.bytes.subarray(0, this.length);
    if (bytes.toBase64) return bytes.toBase64();
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  }
}

// El reverso del anterior. Una cinta cortada o mal formada lanza un error.
class Reader {
  constructor(bytes) {
    this.view = new DataView(bytes.buffer);
    this.at = 0;
    this.seen = [];
  }
  byte() {
    return this.view.getUint8(this.at++);
  }
  integer() {
    let value = 0;
    for (let shift = 0; shift < 21; shift += 7) {
      const part = this.byte();
      value |= (part & 127) << shift;
      if (part < 128) return value;
    }
    throw RangeError('Entero demasiado largo');
  }
  number() {
    this.at += 8;
    return this.view.getFloat64(this.at - 8, true);
  }
  analog() {
    const k = this.integer();
    if (k === this.seen.length) this.seen.push(this.number());
    return this.seen[k];
  }
  order() {
    const flags = this.byte();
    const [steer, brake, tuck] = axes.map((_, i) => keys[(flags >> (2 * i)) & 3] ?? this.analog());
    if (!(Math.abs(steer) <= 1 && brake >= 0 && brake <= 1 && tuck >= 0 && tuck <= 1))
      throw RangeError('Orden imposible');
    return { steer, brake, tuck, jump: !!(flags & 64), digital: !!(flags & 128) };
  }
  // Tramos de la bajada: los movimientos y el punto en que acaba cada uno.
  legs() {
    const legs = [],
      count = [0, 0, 0, 0];
    let moves = [],
      order = still,
      ticks = 0,
      pinned = 0;
    while (this.at < this.view.byteLength) {
      const head = this.integer(),
        kind = head & 3,
        steps = head >> 2;
      moves.push({ steps, order, kind });
      ticks += steps;
      if (ticks > MAX_TICKS || ticks - pinned > PACE || ++count[kind] > MOST[kind])
        throw RangeError('Bajada demasiado larga');
      if (kind === ORDER) order = this.order();
      if (kind !== PIN) continue;
      legs.push({ moves, steps: ticks - pinned, pin: Array.from({ length: 5 }, () => this.number()) });
      moves = [];
      pinned = ticks;
    }
    if (moves.length) throw RangeError('La cinta no acaba en la meta');
    return legs;
  }
}

class Recorder {
  constructor(run) {
    this.run = run;
    this.tape = new Writer();
    this.order = still;
    // Pasos grabados, paso del último apunte y paso del último punto.
    this.ticks = this.noted = this.pinned = 0;
    // Rescates apuntados y golpes ya resumidos en un punto.
    this.recovered = this.hits = 0;
  }
  note(kind, ticks = this.run.ticks) {
    this.tape.integer((ticks - this.noted) * 4 + kind);
    this.noted = ticks;
  }
  pin(here, ticks) {
    this.note(PIN, ticks);
    for (const value of here) this.tape.number(value);
    this.pinned = this.noted;
  }
  // La llama SkiRun.step al empezar, antes de que la física lea las órdenes.
  step(input) {
    const { run, tape } = this,
      { ticks, recovered } = run;
    if (!tape) return;
    // Si los pasos no cuadran, la bajada ha vuelto a empezar sin avisar.
    if (ticks !== this.ticks || ticks >= MAX_TICKS || recovered > MOST[RESCUE] || tape.length > MAX_TAPE) {
      this.tape = null;
      return;
    }
    this.ticks++;
    const struck = run.hits.length > this.hits;
    if (struck && this.pinned < ticks - 1) this.pin(this.before, ticks - 1);
    // Pausar o pedir la vuelta a la pista no son órdenes de ningún paso. Se
    // deducen de cómo ha quedado la bajada desde el anterior, sin que quien lo
    // provoca tenga que avisar.
    for (; this.recovered < recovered; this.recovered++) this.note(RESCUE);
    if (this.order.jump && !run.wasHeld) this.note(CANCEL);
    this.before = place(run, this.hits);
    if (struck || ticks - this.pinned >= PACE) {
      this.pin(this.before);
      this.hits = run.hits.length;
    }
    // Con los mismos límites que aplica la física al leerlas.
    const order = {
      steer: clamp(Number(input.steer) || 0, -1, 1),
      brake: clamp(Number(input.brake) || 0, 0, 1),
      tuck: clamp(Number(input.tuck) || 0, 0, 1),
      jump: !!input.jump,
      digital: !!input.digital,
    };
    if (Object.keys(still).every((key) => order[key] === this.order[key])) return;
    this.note(ORDER);
    tape.order((this.order = order));
  }
  // Se puede llamar desde el aviso de meta, dentro del último paso. Devuelve
  // null si la bajada no puntúa.
  finish() {
    const { run, tape } = this;
    const scores =
      tape &&
      run.completed &&
      run.mode === 'libre' &&
      run.surface === 'pista' &&
      !(run.freeSki || run.drill || run.ski.id);
    if (scores) this.pin(place(run, this.hits));
    run.recorder = this.tape = null;
    return scores ? { v: VERSION, tape: tape.text() } : null;
  }
}

// Llamar una vez con la bajada recién creada, antes del primer paso.
export function recordRace(run) {
  return (run.recorder = new Recorder(run));
}

// Lo que cambia al dar un paso. Se comparte lo que no: la pista, la nieve, los
// esquís y lo ya apuntado en las listas, que sólo crecen.
function keep(run) {
  const copy = { ...run, ...snapshot(run), loose: new Set(run.loose) };
  for (const key of Object.keys(copy)) if (Array.isArray(copy[key])) copy[key] = copy[key].slice();
  copy.poles = new Map(
    Array.from(run.poles, ([key, flag]) => [
      key,
      { ...flag, poles: flag.poles.map((pole) => ({ ...pole })) },
    ])
  );
  return copy;
}

// Da los pasos de un tramo y devuelve cuánto se aparta del punto en que acaba.
function follow(run, { moves, pin }) {
  const hits = run.hits.length;
  let rescued = run.recovered;
  for (const { steps, order, kind } of moves) {
    for (let n = 0; n < steps; n++) {
      if (run.completed) return Infinity;
      run.step(order);
    }
    // Si se salió, la simulación ya ha vuelto atrás. Si no, lo pidió el jugador.
    if (kind === RESCUE && run.recovered < ++rescued) run.recover();
    if (kind === CANCEL) {
      run.wasHeld = false;
      run.charge = 0;
    }
  }
  return Math.max(...place(run, hits).map((value, i) => Math.abs(value - pin[i])));
}

// Repite una prueba sobre una bajada recién creada, con su modo, su nieve, sus
// esquís y sus obstáculos. Devuelve true si llega a la meta tal como dice. El
// resultado queda en la propia bajada.
export function replayRace(run, proof) {
  let legs;
  try {
    if (proof.v !== VERSION || typeof proof.tape !== 'string' || proof.tape.length > MAX_PROOF_BYTES)
      return false;
    legs = new Reader(unpack(proof.tape)).legs();
  } catch {
    return false;
  }
  let slack = SLACK,
    spare = SPARE;
  for (const leg of legs) {
    const start = keep(run);
    let gap = follow(run, leg);
    for (let n = 1; !(gap <= slack); n++) {
      spare -= leg.steps + REWIND;
      if (spare < 0) return false;
      Object.assign(run, keep(start));
      run.x += n * NUDGE;
      gap = follow(run, leg);
    }
    slack -= gap;
    [run.x, run.z, run.yaw, run.speed] = leg.pin;
  }
  return run.completed;
}
