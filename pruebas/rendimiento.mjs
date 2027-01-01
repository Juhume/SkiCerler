import assert from 'node:assert/strict';
import { FlightLoad, FrameBudget, RideMeter, levels } from '../fuentes/rendimiento.js';
import { SurfaceFilter } from '../fuentes/filtro.js';
import { Texture } from 'three';

// Las dos texturas ya residentes se conservan al ir y volver de Fluida.
// Si no hay recurso, se solicita una actualización ordinaria de Three.
{
  const snow = new Texture(),
    rock = new Texture();
  snow.anisotropy = rock.anisotropy = 8;
  const handles = new Map([
    [snow, { __webglTexture: 'nieve' }],
    [rock, { __webglTexture: 'roca' }],
  ]);
  const calls = [];
  let bound = null;
  const gpu = {
    extensions: { get: () => ({ TEXTURE_MAX_ANISOTROPY_EXT: 34 }) },
    getContext: () => ({
      TEXTURE0: 55,
      TEXTURE_2D: 4,
      texParameterf: (type, key, value) => calls.push([bound, type, key, value]),
    }),
    properties: handles,
    state: {
      activeTexture: (slot) => assert.equal(slot, 55),
      bindTexture(type, texture, slot) {
        assert.deepEqual([type, slot], [4, 55]);
        bound = texture;
      },
    },
  };
  const filter = new SurfaceFilter(gpu, snow, rock);
  for (const quick of [false, true, true, false, false]) filter.apply(quick);
  assert.deepEqual(calls, [
    ['nieve', 4, 34, 1],
    ['roca', 4, 34, 1],
    ['nieve', 4, 34, 8],
    ['roca', 4, 34, 8],
  ]);
  assert.equal(snow.version + rock.version, 0);
  filter.apply(false, true);
  filter.apply(false, true);
  assert.deepEqual(calls.slice(4), [
    ['nieve', 4, 34, 4],
    ['roca', 4, 34, 4],
  ]);
  assert.equal(snow.version + rock.version, 0);
  handles.clear();
  filter.apply(true);
  assert.deepEqual([snow.anisotropy, rock.anisotropy, snow.version, rock.version], [1, 1, 1, 1]);
  filter.apply(false);
  assert.deepEqual([snow.anisotropy, rock.anisotropy, snow.version, rock.version], [8, 8, 2, 2]);
  const unsupported = new SurfaceFilter(null, new Texture(), new Texture());
  unsupported.apply(true);
  unsupported.apply(false);
}

const current = new FrameBudget(false),
  native = 2560 * 1600;
function play(budget, time, rate, pixels = native, countdown = false) {
  const switches = [];
  for (let f = 0; f < Math.round(rate * time); f++) {
    if (budget.sample(1 / rate, pixels, countdown)) switches.push(budget.level);
  }
  return switches;
}
{
  const launch = (touch = false) => {
    const budget = new FrameBudget(touch);
    budget.direct(native);
    budget.begin();
    return budget;
  };
  assert.deepEqual(play(launch(), 0.35, 60, native, true), [0], 'Subir antes de empezar a esquiar');
  assert.deepEqual(play(launch(), 0.35, 60, native, false), [], 'Mantener la ventana habitual en marcha');
  assert.deepEqual(play(launch(), 0.35, 52, native, true), [], 'Esperar si faltan cuadros sostenidos');
  const miss = launch();
  play(miss, 0.2, 60, native, true);
  miss.sample(2 / 60, native, true);
  assert.deepEqual(play(miss, 0.2, 60, native, true), [], 'Un salto impide la promoción temprana');
  const touch = new FrameBudget(true);
  touch.begin();
  assert.deepEqual(play(touch, 0.35, 60, native, true), [], 'En móvil conservar la medición larga');
}
{
  for (const compact of [false, true]) {
    const budget = new FrameBudget(compact);
    budget.begin();
    assert.equal(budget.target, 60);
    assert.equal(budget.active.cap, 620000);
    assert.deepEqual(play(budget, 3.2, 60), compact ? [4, 3] : [4, 3, 2, 1, 0]);
    assert.equal(budget.level, budget.best);
    play(budget, 5, 30);
    assert.ok(budget.level >= 6, 'El viaje guiado y el control libre buscan la misma cadencia');
    const before = budget.level;
    budget.begin();
    assert.equal(budget.level, before, 'La cámara siguiente recuerda el rendimiento del equipo');
    const cold = new FrameBudget(compact);
    cold.begin();
    assert.deepEqual(play(cold, 0.8, 24), [8], 'Evitar pasos intermedios si ni siquiera se llega a 30 FPS');
    const warm = new FrameBudget(compact);
    warm.begin();
    play(warm, 0.4, 60);
    warm.sample(0.13, native);
    play(warm, 0.35, 60);
    assert.equal(warm.level, 5, 'Una carga aislada no sacrifica detalle');
  }
}
for (const touch of [false, true]) {
  const b = new FrameBudget(touch);
  for (let i = 0; i < 60; i++) b.flight(1 / 60, false);
  b.begin();
  assert.equal(b.level, b.best, 'Usar el margen demostrado por el vuelo de portada');
  const jitter = new FrameBudget(touch);
  let changes = 0;
  for (let i = 1; i <= 248; i++) {
    if (jitter.flight((i % 24 ? 1 : 2) / 60, false)) changes++;
  }
  assert.equal(changes, 1, 'No reiniciar la precarga por pulsos perdidos cerca del umbral');
  assert.equal(jitter.entry, jitter.best);
  assert.deepEqual(play(b, 3, 60), []);
  const direct = new FrameBudget(touch);
  direct.direct(1920 * 1200);
  direct.begin();
  assert.equal(direct.level, direct.best);
  assert.deepEqual(play(direct, 0.25, 20), [5]);
  const heavy = new FrameBudget(touch);
  for (let i = 0; i < 32; i++) heavy.flight(1 / 24, i > 12);
  heavy.begin();
  assert.equal(heavy.level, 5, 'La portada aligerada no justifica volver a Alta');
  // Tres tirones de 200 ms al instalar modelos y programas, cada uno con
  // dos imágenes de subida detrás. El equipo sigue dibujando a 60.
  const loaded = new FrameBudget(touch);
  for (let i = 0; i < 220; i++) loaded.flight([34, 110, 190].some((k) => i - k >= 0 && i - k < 3) ? [0.2, 0.04, 0.035][i % 3] : 1 / 60, false);
  assert.equal(loaded.entry, loaded.best, 'Los tirones de una carga no son la cadencia del vuelo');
}
{
  // Una carga suelta no aligera el vuelo; la lentitud sostenida, sí.
  const load = new FlightLoad();
  const run = (frames) => frames.map((dt) => load.update(dt));
  assert.ok(!run([0.2, 0.04, 0.035, 0.04, 1 / 60, 1 / 60]).some(Boolean), 'Cuatro imágenes lentas son un tirón');
  assert.ok(run(Array(6).fill(0.04)).at(-1), 'Seis de ocho lentas aligeran el vuelo');
  // Pasado el tirón, el vuelo ligero va sobrado: probar otra vez el completo.
  const relief = run(Array(16).fill(1 / 60));
  assert.ok(relief.at(-2) && !relief.at(-1), 'Recuperar la versión completa tras 16 imágenes rápidas');
  // Si vuelve a ir lento, se queda ligero hasta el final del vuelo.
  run(Array(6).fill(0.04));
  assert.ok(run(Array(64).fill(1 / 60)).every(Boolean), 'Sólo una recuperación por vuelo');
  // Al recuperar, la cadencia se mide de nuevo sin arrastrar lo ligero.
  const budget = new FrameBudget(false);
  for (let i = 0; i < 40; i++) budget.flight(0.04, i > 6);
  assert.equal(budget.entry, 5);
  for (let i = 0; i < 40; i++) budget.flight(1 / 60, false);
  assert.equal(budget.entry, budget.best, 'El vuelo recuperado vuelve a Alta');
}
{
  // Instalar el relieve y la luz en plena cuenta atrás produce imágenes de
  // 150 a 300 ms. Sin la espera, la primera bajada caería al último perfil.
  const ride = (hold) => {
    const b = new FrameBudget(false);
    for (let i = 0; i < 60; i++) b.flight(1 / 60, false);
    b.begin();
    if (hold) b.busy++;
    const changes = [];
    for (const dt of [0.3, 0.16, 0.22, 0.15, 0.3, 0.12]) if (b.sample(dt, native, true)) changes.push(b.level);
    if (hold) b.busy--;
    // La subida de la luz a la GPU alarga aún las dos imágenes siguientes.
    for (const dt of [0.18, 0.12]) if (b.sample(dt, native, true)) changes.push(b.level);
    changes.push(...play(b, 2, 60, native, true));
    return [b.level, changes];
  };
  assert.notDeepEqual(ride(false)[1], [], 'Sin espera, los tirones de la instalación hunden la calidad');
  assert.deepEqual(ride(true), [0, []], 'La instalación del relieve no cuenta para la calidad automática');
  const tail = new FrameBudget(false);
  tail.hold(0.4);
  let held = 0;
  while (tail.holding(0.5)) held++;
  assert.equal(held, 8, 'Un tirón sólo gasta 50 ms de la espera');
}
assert.equal(current.active.cap, native);
for (const hz of [30, 48, 50, 60, 90, 120, 144, 240]) {
  for (let i = 0; i < 32; i++) current.idle(1 / hz);
  assert.equal(current.target, Math.min(60, hz));
  assert.deepEqual(play(current, 3, hz), []);
}
{
  const stable = new FrameBudget(false);
  for (let n = 0; n < 128; n++) stable.idle(1 / (n % 16 ? 60 : 30));
  assert.equal(stable.target, 60, 'Pulsos perdidos no equivalen a un panel de 30 Hz');
  for (let n = 0; n < 32; n++) stable.idle(1 / 30);
  assert.equal(stable.target, 30);
  play(stable, 1.4, 60);
  assert.equal(stable.target, 60, 'Salir del ahorro de batería durante la partida');
}
for (const [result, expected] of [
  [40, 7],
  [42, 7],
  [48, 8],
  [60, 8],
]) {
  const b = new FrameBudget(false);
  b.level = 7;
  assert.deepEqual(play(b, 1.2, 40), [8]);
  play(b, 4, result);
  assert.equal(b.level, expected, 'Conservar el último escalón sólo cuando mejoró la cadencia');
  if (expected === 7) {
    assert.deepEqual(play(b, 30, result), [], 'Evitar un vaivén cuando domina la CPU');
    assert.deepEqual(play(b, 2, 21), [8], 'Reaccionar si la escena se vuelve mucho más cara');
  }
}
current.sample(0.19, native);
play(current, 2, 60);
current.sample(0.72, native);
assert.deepEqual(play(current, 1.5, 50), []);
assert.equal(current.level, 0);
assert.deepEqual(play(current, 1, 50), [1]);
assert.equal(current.active.quality, 'alta');
assert.deepEqual(play(current, 1.5, 44), [2]);
assert.deepEqual(play(current, 11, 60), []);
assert.deepEqual(play(current, 1.5, 60), [1]);
assert.deepEqual(play(current, 1.3, 42), [2]);
assert.ok(current.lock > 20, 'Evitar alternar resoluciones cuando no hay margen');
assert.deepEqual(play(current, 35, 60), [1, 0]);
// Tras dos segundos fluidos, siete pausas agrupadas rebajan la media de
// un segundo a menos de 38 FPS y no justifican regenerar el terreno.
const burst = new FrameBudget(false);
for (let i = 0; i < 4 + 120 + 30; i++) assert.equal(burst.sample(1 / 60, native), false);
for (let i = 0; i < 7; i++) assert.equal(burst.sample(0.08, native), false);
assert.equal(burst.level, 0);
assert.deepEqual(play(burst, 3, 60), []);
assert.deepEqual(play(burst, 1.4, 28), [3], 'La carga continua sí reduce calidad');
// La misma caída en un equipo que ya sostuvo Alta nativa conserva la malla.
for (const sustained of [false, true]) {
  const desktop = new FrameBudget(false);
  play(desktop, 9.1, 60);
  assert.deepEqual(play(desktop, 1.1, 20), [2]);
  assert.equal(desktop.active.quality, 'alta');
  if (sustained) {
    assert.deepEqual(play(desktop, 1.5, 20), [3]);
  } else {
    assert.deepEqual(play(desktop, 4.2, 60), [0]);
    assert.deepEqual(play(desktop, 1.5, 20), [3], 'La segunda caída evita el vaivén');
  }
}
const low = new FrameBudget(false);
assert.deepEqual(play(low, 1.4, 28), [3]);
assert.deepEqual(play(low, 7, 24), [4, 5, 6, 7, 8]);
assert.equal(low.active.constrained, true);
assert.ok(levels.every((level, i) => !i || level.cap < levels[i - 1].cap));
const phone = new FrameBudget(true);
const stalled = new FrameBudget(false);
assert.deepEqual(play(stalled, 1, 2.5), []);
assert.deepEqual(play(stalled, 1, 60), []);
assert.equal(stalled.level, 0, 'Una interrupción aislada no cambia la resolución');
assert.deepEqual(play(stalled, 4, 2.5), [4, 8]);
assert.deepEqual(play(stalled, 85, 60), [7, 6, 5, 4, 3, 2, 1, 0]);
for (const [intervals, level] of [
  [[0.38, 0.19, 0.2, 0.18], 8],
  [[0.4, 0.4, 0.4, 0.4], 8],
  [[0.117, 0.183, 0.2, 0.2], 8],
  [[0.1333, 0.15, 0.14, 0.1333], 8],
  [[0.18, 0.11, 0.11, 0.3], 4],
  [[0.11, 0.11, 0.11, 0.4], 4],
  [[0.11, 0.11, 0.11, 0.11], 4],
  [[0.2, 0.2, 0.016, 0.2], 0],
]) {
  const start = new FrameBudget(false);
  for (const dt of intervals) start.sample(dt, native, true);
  assert.equal(start.level, level);
  play(start, 85, 60);
  assert.equal(start.level, 0, 'Se vuelve a Alta cuando el equipo recupera margen');
}
const limited = new FrameBudget(false);
for (let i = 0; i < 32; i++) limited.idle(1 / 48);
assert.deepEqual(play(limited, 0.6, 7, native, true), [4]);
assert.deepEqual(play(phone, 16, 60), []);
assert.equal(phone.active.quality, 'media');
const small = new FrameBudget(false);
// A esta resolución nativa 3 perfiles sucesivos con distinta cota superior
// generarían el mismo lienzo. Ir directamente al que cambia el coste.
assert.deepEqual(play(small, 1.3, 42, 1280 * 720), [3]);

// A 90 Hz, cuatro cuadros cortos y otro de dos refrescos dan 75 FPS.
// La tasa media idéntica con saltos de tres refrescos no acredita margen.
function panel90(pattern) {
  const budget = new FrameBudget(false);
  for (let i = 0; i < 32; i++) budget.idle(1 / 90);
  assert.deepEqual(play(budget, 1.5, 42), [1]);
  const switches = [];
  for (let i = 0; i < 1230; i++)
    if (budget.sample(pattern[i % pattern.length] / 90, native)) switches.push(budget.level);
  return switches;
}
assert.deepEqual(panel90([1, 1, 1, 1, 2]), [0], 'Recuperar Alta nativa al quedar margen');
assert.deepEqual(panel90([1, 1, 1, 1, 1, 1, 1, 1, 1, 3]), [], 'Evitar subidas con tirones');
assert.deepEqual(panel90([1, 2]), [], '60 FPS justos en un panel de 90 Hz');

for (const [fps, countdown, expected] of [
  [21, true, 8],
  [21, false, 5],
  [31, true, 5],
]) {
  const start = new FrameBudget(false);
  assert.deepEqual(play(start, 0.8, 5), [4]);
  assert.deepEqual(play(start, 1.4, fps, native, countdown), [expected]);
  assert.deepEqual(play(start, 85, 60).at(-1), 0);
}

const cold = new FrameBudget(false);
assert.deepEqual(play(cold, 0.8, 5), [4]);
cold.sample(0.4, native, true);
assert.deepEqual(play(cold, 0.55, 20, native, true), []);
assert.ok(cold.sample(0.05, native, true));
assert.equal(cold.level, 8);
assert.deepEqual(play(cold, 3, 20), [], 'Sin otra reserva de lienzo al empezar la bajada');
const isolated = new FrameBudget(false);
assert.deepEqual(play(isolated, 0.8, 5), [4]);
assert.deepEqual(play(isolated, 0.2, 20, native, true), []);
isolated.sample(1 / 60, native, true);
assert.deepEqual(play(isolated, 0.35, 20, native, true), []);
assert.equal(isolated.level, 4, 'Una imagen a tiempo interrumpe la secuencia de retrasos');

const panel = {
  hidden: true,
  children: [{}, {}, {}, {}],
  querySelectorAll() {
    return this.children;
  },
};
const renderer = { gpu: true, quality: 'alta', canvas: { width: 2560, height: 1600 } };
const meter = new RideMeter(panel, renderer, true, 'ANGLE (NVIDIA GeForce RTX 4060 Laptop GPU)');
const ride = {
  x: 0,
  z: 0,
  yaw: 0,
  speed: 19.97,
  snow: { grade: (x, z, yaw, range) => -Math.cos(yaw) * Math.tan(Math.PI / 6) },
};
meter.update(0, ride, true);
assert.equal(meter.sensor.textContent, '0,0 km/h · ↘\uFE0E 30,0°');
assert.equal(meter.hill.textContent, 'Ladera 30,0° · 58 %');
for (let i = 1; i <= 90; i++) meter.update((1000 * i) / 90, ride, false);
assert.equal(meter.rate.textContent, '90 FPS · RTX 4060');
assert.equal(meter.size.textContent, '2560 × 1600 · Alta');
assert.equal(meter.sensor.textContent, '71,9 km/h · ↘\uFE0E 30,0°');
ride.speed = 18.41;
meter.update(1010, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · ↘\uFE0E 30,0°');
ride.yaw = Math.PI / 2;
meter.update(1200, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · → 0,0°');
assert.equal(meter.hill.textContent, 'Ladera 30,0° · 58 %');
ride.airborne = true;
meter.update(1212, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · En vuelo');
ride.airborne = false;
ride.yaw = Math.PI;
ride.snow.grade = (x, z, yaw, span) => {
  assert.equal(span, 5);
  return -0.8 * Math.cos(yaw) - 0.6 * Math.sin(yaw);
};
meter.update(1400, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · ↗\uFE0E 38,7°');
assert.equal(meter.hill.textContent, 'Ladera 45,0° · 100 %');
// Cresta diagonal sin caída en los dos ejes cardinales. La dirección del
// jugador no debe cambiar la máxima local ni hacerla menor que la de marcha.
ride.snow.grade = (x, z, yaw) => -2 * Math.cos(yaw) ** 2 * Math.sin(yaw);
ride.yaw = Math.asin(1 / Math.sqrt(3));
meter.update(1600, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · ↘\uFE0E 37,6°');
assert.equal(meter.hill.textContent, 'Ladera 37,6° · 77 %');
ride.yaw = Math.PI / 2;
meter.update(1800, ride, false);
assert.equal(meter.sensor.textContent, '66,3 km/h · → 0,0°');
assert.equal(meter.hill.textContent, 'Ladera 37,6° · 77 %');
meter.reset();
meter.update(6000, ride, false);
for (let f = 0; f < 40; f++) meter.update(6020 + f * 20, ride, false);
assert.equal(meter.rate.textContent, '50 FPS · RTX 4060');
meter.toggle(false);
assert.ok(panel.hidden);
console.log('Perfil automático, pantallas de 30 a 240 Hz, velocidad y pendiente verificados');
