// node pruebas/patines.mjs [--guardar] [--json] [--completa]
// --guardar renueva las tres medidas de las fichas del probador.
// --json imprime el informe ampliado sin escribirlo en el proyecto.
// --completa añade las bajadas guiadas de Circuitos, Jornada y Travesía.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { DEG } from '../fuentes/dem.js';
import { STEP } from '../fuentes/esqui.js';
import { MountainCourse, MountainRun } from '../fuentes/libre.js';
import { pares, patin } from '../fuentes/patines.js';
import { plane } from './plano.mjs';

const pendiente = 12;
const nieves = ['pista', 'dura', 'suelta'];
const modelos = [patin(''), ...pares];
const archivo = new URL('../datos/patines.json', import.meta.url);

function pista(id, nieve, velocidad, relieve) {
  const s = plane(velocidad, pendiente, 0, nieve, relieve);
  s.setSkis(id);
  assert.equal(s.mode, 'libre');
  assert.equal(s.ski.id, id);
  return s;
}

// En la pendiente sin peralte, x y -z/cos(pendiente) son coordenadas
// métricas en el plano de nieve. Ajustamos el círculo por tres posiciones
// del esquiador, sin consultar el radio de cotas ni el interno del motor.
function viraje(s) {
  const gesto = { steer: 0.75 };
  function punto() {
    s.advance(0.5, gesto);
    return [s.x, -s.z / Math.cos(pendiente * DEG)];
  }
  const [x0, y0] = punto(),
    [x1, y1] = punto(),
    [x2, y2] = punto();
  const a = Math.hypot(x1 - x0, y1 - y0);
  const b = Math.hypot(x2 - x1, y2 - y1);
  const c = Math.hypot(x2 - x0, y2 - y0);
  const dobleArea = (y1 - y0) * (x2 - x0) - (x1 - x0) * (y2 - y0);
  assert.ok(dobleArea > 0 && s.edge > 0 && s.turn > 0);
  const radioM = (a * b * c) / (2 * dobleArea);

  // Se mide hasta apoyar el canto opuesto, no solo hasta dejar el esquí
  // plano. El reloj corre también durante la descarga y el cruce por cero.
  const inicio = s.ticks,
    objetivo = -0.75 * s.edge;
  while (s.edge > objetivo && (s.ticks - inicio) * STEP < 1) s.step({ steer: -gesto.steer });
  assert.ok(s.edge <= objetivo && s.turn < 0 && !s.airborne);
  return { radioM, cambioMs: (s.ticks - inicio) * STEP * 1000 };
}

function frenada(s) {
  const inicio = s.y;
  while (s.speed > 0 && s.clock < 18) s.step({ brake: true });
  assert.equal(s.speed, 0, 'No se ha detenido');
  const parada = s.z;
  const frenadaM = Math.hypot(s.x, s.z, s.y - inicio);
  assert.ok(Math.abs(s.x) < 1e-8 && parada < 0);
  s.advance(0.5, { brake: true });
  assert.equal(s.z, parada, 'Se mueve con el freno mantenido');
  return frenadaM;
}

// Dos recepciones alineadas. Tras soltar el salto o pasar la rasante,
// la posición y la velocidad de impacto las determina el propio vuelo.
function recepcion(s, salto) {
  let contacto;
  s.event = (evento, dato) => {
    if (evento === 'land') contacto = dato;
  };
  if (salto) s.advance(0.55, { jump: true });
  while (!contacto && s.clock < 4) s.step();
  assert.ok(contacto && Math.abs(contacto.alignment) < 1e-6 && contacto.normal > 0);
  assert.ok(!s.airborne && s.impact > 0 && contacto.loss > 0 && contacto.loss < 1);
  return { impacto: s.impact, perdidaPct: 100 * contacto.loss };
}

function medir(id, nieve) {
  const recta = pista(id, nieve, 8);
  recta.advance(12, { tuck: true });
  assert.ok(!recta.brake && !recta.recovered && Math.abs(recta.x) < 1e-8 && recta.speed > 8);
  assert.equal(recta.result().skis, id);
  const derrape = pista(id, nieve, 16);
  derrape.advance(0.5, { steer: 0.8, brake: true });
  // Exigimos a ambos cantos un giro rápido hasta sobrepasar su capacidad.
  const apoyo = pista(id, nieve, 24);
  apoyo.advance(1, { steer: 1 });
  assert.ok(apoyo.left.excess > 0 && apoyo.left.weight > apoyo.right.weight);
  const salto = recepcion(pista(id, nieve, 15), true);
  const bache = recepcion(
    pista(id, nieve, 15, (_x, z) => -1.6 * (1 + Math.tanh((-z - 16) / 2.8))),
    false
  );
  const datos = {
    kmh: recta.speed * 3.6,
    ...viraje(pista(id, nieve, 12)),
    frenadaM: frenada(pista(id, nieve, 16)),
    pivoteGrados: derrape.skiAngle / DEG,
    apoyoLateralMS2: apoyo.left.force + apoyo.right.force,
    impactoSalto: salto.impacto,
    perdidaSaltoPct: salto.perdidaPct,
    impactoBache: bache.impacto,
    perdidaBachePct: bache.perdidaPct,
  };
  assert.ok(
    Object.values(datos).every((v) => Number.isFinite(v) && v > 0),
    id + ' ' + nieve
  );
  return datos;
}

function cruzarBorde(id) {
  // Dos franjas compactas separadas por polvo (`suelta`). Cruzarlas a favor
  // de pendiente obliga a la superficie y al esquí a cambiar en marcha.
  const dura = pista(id, 'dura', 12);
  const polvo = pista(id, 'suelta', 12);
  const paths = [0, -52].map((z, i) => ({
    id: i,
    line: [
      [-60, z],
      [60, z],
    ],
  }));
  const curso = new MountainCourse({ paths, profiles: {} }, dura.snow);
  curso.spawn = dura.course.at(0);
  const s = new MountainRun(curso, undefined, 'dura');
  s.setSkis(id);
  s.place(0, 12);
  let mezcla = false,
    fuera = false;
  while (s.meters < 52 && s.clock < 6) {
    s.step();
    const t = s.offTrail;
    mezcla ||= t > 0 && t < 1;
    fuera ||= t === 1;
    for (const k of ['edgeGrip', 'friction']) {
      const esperado = dura[k] * (1 - t) + polvo[k] * t;
      assert.ok(Math.abs(esperado - s[k]) < 1e-10, id + ' · cambio de nieve · ' + k);
    }
  }
  assert.ok(mezcla && fuera && s.offTrail === 0 && !s.recovered);
}

function frecuencias(id) {
  // Cada gesto dura un segundo. Cambiar solo el ritmo de presentación no
  // debe mover el límite entre gestos, ni alterar el apoyo del esquí.
  function ejecutar(hz) {
    const s = pista(id, 'pista', 12);
    return [{ tuck: true }, { steer: 0.75 }, { steer: -0.75 }, { brake: true }].map((gesto) => {
      for (let frame = 0; frame < hz; frame++) s.advance(1 / hz, gesto);
      return [s.ticks, s.speed, s.x, s.y, s.z, s.yaw, s.edge, s.skiAngle];
    });
  }
  const referencia = ejecutar(120);
  for (const hz of [30, 60, 144]) assert.deepEqual(ejecutar(hz), referencia, id + ' a ' + hz + ' Hz');
}

// Las especialidades se comprueban por su resultado al esquiar, sin fijar
// coeficientes internos ni exigir tiempos de carrera predeterminados.
function comparar(nieve, todos) {
  const dato = (id) => todos[id][nieve];
  const base = dato('');
  function destaca(id, medida, mayor) {
    const valor = dato(id)[medida];
    for (const otro of Object.keys(todos)) {
      if (id === otro) continue;
      const rival = dato(otro)[medida];
      assert.ok(
        mayor ? valor > rival : valor < rival,
        [nieve, medida, id, valor, otro || 'original', rival].join(' · ')
      );
    }
  }
  destaca(nieve === 'suelta' ? 'arista' : 'umbra', 'kmh', true);
  destaca('bruma', 'radioM', false);
  destaca('ritmo', 'cambioMs', false);
  destaca('duna', 'pivoteGrados', true);
  for (const medida of ['impactoSalto', 'impactoBache', 'perdidaSaltoPct', 'perdidaBachePct'])
    destaca('orbita', medida, false);
  assert.ok(dato('arista').cambioMs > base.cambioMs);
  assert.ok(dato('ritmo').radioM > base.radioM && dato('umbra').radioM > base.radioM);
  assert.ok(dato('orbita').kmh < base.kmh);
  if (nieve !== 'suelta') assert.ok(dato('bruma').kmh < base.kmh);
  if (nieve === 'dura') assert.ok(dato('duna').apoyoLateralMS2 < base.apoyoLateralMS2);
}

assert.equal(new Set(modelos.map(({ id }) => id)).size, 7);
assert.equal(patin('desconocido'), patin(''));
const informe = {},
  ficha = {};
for (const { id } of modelos) {
  informe[id] = {};
  ficha[id] = {};
  for (const nieve of nieves) {
    const datos = medir(id, nieve);
    informe[id][nieve] = datos;
    ficha[id][nieve] = {
      kmh: +datos.kmh.toFixed(2),
      radioM: +datos.radioM.toFixed(2),
      cambioMs: Math.round(datos.cambioMs),
    };
  }
  const { suelta, pista, dura } = informe[id];
  assert.ok(suelta.frenadaM < pista.frenadaM && pista.frenadaM < dura.frenadaM, 'Frenada ' + id);
  cruzarBorde(id);
  frecuencias(id);
}
for (const nieve of nieves) comparar(nieve, informe);

if (process.argv.includes('--guardar')) writeFileSync(archivo, JSON.stringify(ficha, null, 2) + '\n');
const guardado = JSON.parse(readFileSync(archivo, 'utf8'));
assert.deepEqual(Object.keys(guardado).sort(), Object.keys(ficha).sort());
for (const [id, resultados] of Object.entries(informe)) {
  for (const [nieve, valores] of Object.entries(resultados)) {
    // Solo se permite redondear a la unidad menos significativa publicada.
    for (const [clave, tolerancia] of Object.entries({ kmh: 0.005, radioM: 0.005, cambioMs: 0.5 })) {
      const dato = guardado[id]?.[nieve]?.[clave];
      assert.ok(
        Number.isFinite(dato) && Math.abs(dato - valores[clave]) <= tolerancia + 1e-9,
        [id || 'original', nieve, clave, dato, valores[clave], 'Revisar antes de usar --guardar'].join(
          ' · '
        )
      );
    }
  }
}

if (process.argv.includes('--json')) console.log(JSON.stringify(informe, null, 2));
else
  console.log(
    'Patines · 7 perfiles × 3 nieves, giro y cambio de canto, frenada, apoyo, vuelo, bordes y 4 frecuencias.'
  );
if (process.argv.includes('--completa')) {
  const { probarRutas } = await import('./patines_rutas.mjs');
  await probarRutas();
}
