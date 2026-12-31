// Ejecutar por separado con node pruebas/patines_rutas.mjs [--par=arista] [--ruta=tubo].
// También se incluye al ejecutar node pruebas/patines.mjs --completa.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism, totalmem } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { once } from 'node:events';
import { pares } from '../fuentes/patines.js';
import { ejes, perfiles } from '../fuentes/catalogo.js';
import { classify } from '../herramientas/inventario.mjs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { PreparedSnow, Course } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { MountainCourse } from '../fuentes/libre.js';
import { TrailNetwork } from '../fuentes/red.js';
import { DayRun } from '../fuentes/forfait.js';
import { DayParty } from '../fuentes/grupo.js';
import { Forest } from '../fuentes/bosque.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Walkways } from '../fuentes/paseo.js';
import { Lodges } from '../fuentes/refugios.js';
import { circuit, carving, TourRun } from '../fuentes/itinerario.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const nieves = ['pista', 'dura', 'suelta'];

function avisar(...datos) {
  const linea = datos.join(' ');
  if (isMainThread) console.error(linea);
  else parentPort.postMessage(linea);
}

// Usar los bordes de Montaña libre en el punto que pisan los esquís.
// El eje suavizado del itinerario puede diferir del eje cartografiado,
// y el borde se estrecha junto a los árboles. Se comprueba cada paso,
// también a la salida, sin reemplazar la proyección que usa el guía.
function vigilarBordes(mapa) {
  const punto = {},
    salidas = [];
  let tramo;
  function medir(s, x, y, z) {
    mapa.locate(s.x, s.z, punto);
    if (punto.onPiste) {
      tramo = null;
      return;
    }
    if (!tramo) {
      tramo = { inicio: s.clock, desde: s.d, metros: 0, pasos: 0, maximo: -1 };
      salidas.push(tramo);
    }
    if (s.ticks) tramo.pasos++;
    tramo.metros += Math.hypot(s.x - x, s.y - y, s.z - z);
    tramo.hasta = s.d;
    if (punto.error > tramo.maximo) {
      tramo.maximo = punto.error;
      tramo.pico = s.d;
      tramo.eje = punto.path?.name || punto.path?.id || 'sin eje cercano';
      tramo.x = s.x;
      tramo.z = s.z;
    }
  }
  return { medir, salidas };
}

function describir(t) {
  return [
    'fuera de pista a los',
    t.inicio.toFixed(3),
    's, del m',
    t.desde.toFixed(2),
    'al',
    t.hasta.toFixed(2),
    'durante',
    (t.pasos * STEP).toFixed(3),
    's,',
    t.metros.toFixed(2),
    'm recorridos.',
    'Pico a',
    t.maximo.toFixed(2),
    'm de',
    t.eje,
    'en el m',
    t.pico.toFixed(2),
    '(x',
    t.x.toFixed(2),
    'z',
    t.z.toFixed(2) + ')',
  ].join(' ');
}

// Mismo guía, esquís y obstáculos que en el juego. Se vigila el ramal en
// cada paso, incluso si más adelante la guía vuelve a la pista inicialmente
// elegida. La distancia al eje por sí sola no indica un desvío de ruta.
// El guía rodea pilonas y en Travesía traza eses anchas deliberadamente.
function bajar(tipo, curso, nieve, id, espacio, mapa) {
  const s =
    tipo === 'Circuitos'
      ? new SkiRun(curso, 'guia', undefined, nieve)
      : tipo === 'Jornada'
        ? new DayRun(curso, 'guia', undefined, nieve)
        : new TourRun(curso, nieve);
  s.setSkis(id);
  assert.equal(s.ski.id, id);
  assert.equal(s.mode, 'guia');
  // Un rescate recoloca al esquiador diez metros más arriba. Conservar
  // el punto real del choque y la velocidad antes de esa recolocación.
  let d = 0,
    velocidad = 0;
  if (s.freeSki) {
    const grupo = new DayParty(s, espacio);
    s.collision = () => {
      d = s.d;
      velocidad = s.speed;
      if (!espacio.free(s.x, s.z, s.height)) return 'fixed';
      return grupo.nearPlayer() ? 'person' : null;
    };
  }

  let lateral = 0,
    canto = 0;
  const borde = vigilarBordes(mapa);
  borde.medir(s, s.x, s.y, s.z);
  // Cotas de seguridad contra bucles, no objetivos de tiempo.
  const limite = tipo === 'Circuitos' ? 190 : tipo === 'Jornada' ? 450 : 500;
  while (!s.completed && !s.recovered && s.clock < limite && s.course === curso) {
    d = s.d;
    velocidad = s.speed;
    const { x, y, z } = s;
    s.step();
    // Una recolocación invalida el recorrido sin añadir un salto ficticio
    // al registro de metros fuera de pista.
    if (!s.recovered) borde.medir(s, x, y, z);
    lateral = Math.max(lateral, Math.abs(s.p.offset));
    canto = Math.max(canto, Math.abs(s.bank));
  }
  let fallo;
  if (s.recovered) {
    const motivo = { fixed: 'obstáculo fijo', person: 'otro esquiador' };
    fallo = 'rescate por ' + (motivo[s.obstacle] ?? 'salida del trazado');
  } else if (s.course !== curso) fallo = 'desvío a ' + s.course.route.key;
  else if (!s.completed) fallo = 'sin llegada';
  else if (![s.x, s.y, s.z, s.speed, s.maxSpeed, lateral, canto].every(Number.isFinite))
    fallo = 'movimiento inválido';
  else if (s.freeSki && (s.history.length || s.turns.total || s.penalty || s.pass))
    fallo = 'registro en automático';
  else if (s.freeSki && s.meters < curso.length * 0.83) fallo = 'recorrido incompleto';
  else if (tipo === 'Jornada' && s.speed >= 5) fallo = 'entrada rápida en la cola';
  else if (tipo === 'Travesía' && canto <= 0.18) fallo = 'sin apoyos';
  else if (
    tipo === 'Circuitos' &&
    (s.next !== curso.gates.length || s.splitTimes.length !== curso.splits.length)
  )
    fallo = 'faltan controles';
  if (!s.recovered) {
    d = s.d;
    velocidad = s.speed;
  }
  return { fallo, lateral, d, velocidad, salidas: borde.salidas };
}

function recorrer({ casos, rutas }) {
  // Misma clasificación y mismos ejes que en la compilación del juego.
  const paths = ejes(classify(get('referencias').paths)),
    resort = get('estacion'),
    profiles = perfiles(get('perfiles'));
  const data = { paths, resort, profiles };
  const red = new TrailNetwork(data);
  const mapa = new MountainCourse(data);
  const nieve = get('nieve_jornada');
  const lifts = new SkiLifts(resort.lifts, resort.houses);
  const espacio = new Walkways({
    data: resort,
    trails: new TrailSigns(data),
    forest: new Forest(get('copas')),
    lifts,
    lodges: new Lodges(resort.houses),
  });
  const circuitos = get('circuitos');
  const etapas = circuit(red, lifts.lines).legs.filter((leg) => !leg.route.lift);
  const descensos = new Set(etapas.map((leg) => leg.route.key));
  assert.equal(descensos.size, etapas.length);
  assert.equal(CIRCUITS.length, 6);
  assert.equal(red.routes.length, 76);
  assert.equal(red.byKey.get('boardercross').def.level, 'Roja');
  assert.equal(descensos.size, 12);
  const solicitada = (clave) => !rutas.size || rutas.has(clave);
  const claves = {
    Circuitos: CIRCUITS.map((c) => c.slug),
    Jornada: red.routes.map((r) => r.key),
    Travesía: [...descensos],
  };
  const esperadas = new Set();
  for (const [tipo, lista] of Object.entries(claves))
    for (const clave of lista.filter(solicitada)) esperadas.add(tipo + '/' + clave);
  for (const ruta of rutas)
    assert.ok(
      Object.values(claves).some((lista) => lista.includes(ruta)),
      'Ruta desconocida ' + ruta
    );
  const totales = {};
  function probar(tipo, curso) {
    const ruta = curso.route?.key ?? curso.def.slug;
    if (!solicitada(ruta)) return;
    assert.ok(esperadas.delete(tipo + '/' + ruta), 'Ruta duplicada ' + ruta);
    const total = (totales[tipo] ??= { pruebas: 0, fallos: 0, salidas: 0, maximo: 0 });
    for (const { id, superficie } of casos) {
      const { fallo, lateral, d, velocidad, salidas } = bajar(tipo, curso, superficie, id, espacio, mapa);
      const caso = [tipo, ruta, superficie, id || 'original'].join(' · ');
      total.pruebas++;
      if (lateral > total.maximo) Object.assign(total, { maximo: lateral, caso });
      total.salidas += salidas.length;
      for (const tramo of salidas) avisar(caso, describir(tramo));
      if (fallo) avisar(caso, fallo, 'en', d.toFixed(1), 'm a', velocidad.toFixed(1), 'm/s');
      if (fallo || salidas.length) total.fallos++;
    }
  }
  for (const def of CIRCUITS)
    if (solicitada(def.slug))
      probar('Circuitos', new Course(paths, new PreparedSnow(circuitos[def.id]), def));
  for (const familia of red.sectors.values()) {
    if (!familia.some((r) => solicitada(r.key))) continue;
    const cursos = red.prepare(familia[0].key, nieve);
    for (const curso of cursos.values()) {
      probar('Jornada', curso);
      if (solicitada(curso.route.key) && descensos.has(curso.route.key))
        probar('Travesía', carving(curso, espacio));
    }
  }
  assert.deepEqual([...esperadas], [], 'Recorridos sin verificar');
  for (const [tipo, lista] of Object.entries(claves)) {
    const cantidad = lista.filter(solicitada).length;
    assert.equal(totales[tipo]?.pruebas ?? 0, cantidad * casos.length, tipo);
  }
  return totales;
}

// La red, el relieve y los acompañantes se construyen una vez por lote.
// Limitar el paralelismo también por memoria. --par reproduce un solo lote.
export async function probarRutas(par, rutas = new Set()) {
  const modelos = par === 'original' ? [''] : pares.map((p) => p.id).filter((id) => !par || par === id);
  assert.ok(modelos.length, 'Par desconocido ' + par);
  const casos = nieves.flatMap((superficie) => modelos.map((id) => ({ id, superficie })));
  const hilos = Math.max(
    1,
    Math.floor(Math.min(casos.length / 2, availableParallelism() / 2, totalmem() / 2 ** 30))
  );
  const lotes = await Promise.all(
    Array.from({ length: hilos }, async (_, i) => {
      if (hilos === 1) return recorrer({ casos, rutas });
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { casos: casos.filter((_, n) => n % hilos === i), rutas },
      });
      // Entregar también los avisos por el puerto. El flujo de error de
      // un hilo puede seguir en cola al terminar un lote largo.
      let total;
      worker.on('message', (dato) => {
        if (typeof dato === 'string') console.error(dato);
        else total = dato;
      });
      const [codigo] = await once(worker, 'exit');
      assert.ok(!codigo && total, 'El lote terminó sin comunicar los resultados');
      return total;
    })
  );
  let errores = 0;
  for (const tipo of Object.keys(lotes[0])) {
    const filas = lotes.map((lote) => lote[tipo]);
    const pruebas = filas.reduce((n, fila) => n + fila.pruebas, 0);
    const fallos = filas.reduce((n, fila) => n + fila.fallos, 0);
    const salidas = filas.reduce((n, fila) => n + fila.salidas, 0);
    const { maximo, caso } = filas.reduce((a, b) => (a.maximo > b.maximo ? a : b));
    console.error(
      tipo,
      pruebas,
      'bajadas,',
      fallos,
      'fallos,',
      salidas,
      'salidas de pista. Máx. al eje',
      maximo.toFixed(1),
      'm en',
      caso
    );
    errores += fallos;
  }
  assert.equal(errores, 0, 'Revisar las bajadas anteriores');
}
if (!isMainThread) parentPort.postMessage(recorrer(workerData));
else if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const par = process.argv.find((arg) => arg.startsWith('--par='))?.slice(6);
  const rutas = new Set(process.argv.filter((arg) => arg.startsWith('--ruta=')).map((arg) => arg.slice(7)));
  await probarRutas(par, rutas);
}
