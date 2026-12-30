import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Rig } from '../../../fuentes/camara.js';
import { CIRCUITS } from '../../../fuentes/circuitos.js';
import { Survey } from '../../../fuentes/dem.js';
import { SkiRun } from '../../../fuentes/esqui.js';
import { RideInput } from '../../../fuentes/mando.js';
import { Course, PreparedSnow } from '../../../fuentes/pista.js';
import { Ground } from '../../../fuentes/relieve.js';
import { Adelanto, cuadros, horizonte, hz, presupuesto } from './adelanto.mjs';

const { values } = parseArgs({
  options: {
    completa: { type: 'boolean' },
    salida: { type: 'string' },
    repeticiones: { type: 'string', default: '6' },
  },
});
const larga = !!values.completa;
const rondas = larga ? Number(values.repeticiones) : 0;
assert(!larga || (Number.isSafeInteger(rondas) && rondas >= 3 && rondas % 3 === 0));
const cantidad = larga ? 600 : 96;
const politicas = ['actual', 'proximidad', 'proyeccion'];
const leer = (nombre) =>
  JSON.parse(readFileSync(new URL('../../../datos/' + nombre + '.json', import.meta.url)));
const terreno = new Survey(leer('ligero'), () => {});
const datos = leer('circuitos');
const pistas = leer('referencias').paths;

function recorrido(pista, giros, exterior) {
  const carrera = new SkiRun(pista, 'guia');
  const rig = new Rig(terreno);
  const control = new RideInput({ keys: new Set(), pressed: new Map() });
  rig.resize(1600, 900);
  const inicio = exterior ? 448 : 255;
  carrera.place(inicio, 70 / 3.6);
  carrera.next = pista.gates.filter((g) => g.d < inicio).length;
  carrera.ticks = 2400;
  carrera.clock = 20;
  const poses = [];
  let metros, recuperaciones;
  // Un cuadro de carga inicial y una cola sin adelantos ni cronómetro.
  for (let n = 0; n <= cantidad + cuadros; n++) {
    carrera.advance(1 / hz, { steer: 0, tuck: 1, brake: 0, jump: false });
    const pose = carrera.visiblePose();
    rig.ski(pose, 1 / hz, exterior, n === 0);
    if (giros) {
      // Mirada lateral de 0,82 rad en seis cuadros y retorno amortiguado.
      const fase = n % 120;
      control.look = fase >= 22 && fase < 50;
      if (control.look) control.pan = Math.min(1, (fase - 21) / 6) * (n % 240 < 120 ? 0.82 : -0.82);
      control.glance(rig.cam, 1 / hz);
    }
    poses.push({ cam: rig.cam.clone(), x: pose.x, y: pose.y, z: pose.z });
    if (n === cantidad) {
      metros = Math.round(carrera.d - inicio);
      recuperaciones = carrera.recovered;
    }
  }
  assert(!carrera.completed);
  return { poses, metros, recuperaciones };
}

const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
function comprobar(visibles, originales, vistos) {
  assert.equal(visibles.length, originales.length);
  for (let i = 0; i < visibles.length; i++) {
    const p = visibles[i];
    const q = originales[i];
    assert(p.x === q.x && p.z === q.z && p.step === q.step && p.mask === q.mask);
    if (vistos.has(p)) continue;
    assert.equal(p.lo, q.lo);
    assert.equal(p.hi, q.hi);
    assert(bytes(p.out).equals(bytes(q.out)), 'Geometría distinta');
    vistos.add(p);
  }
}

const suma = (a) => a.reduce((x, y) => x + y, 0);
const redondear = (n) => Math.round(n * 10000) / 10000;
function resumen(valores) {
  const a = valores.slice().sort((x, y) => x - y);
  const percentil = (p) => a[Math.ceil(a.length * p) - 1];
  return {
    suma: redondear(suma(a)),
    p95: redondear(percentil(0.95)),
    p99: redondear(percentil(0.99)),
    max: redondear(a.at(-1)),
  };
}

function ejecutar(config, poses, politica, referencia) {
  const g = new Ground(terreno, ...config);
  const adelanto = politica === 'actual' ? null : new Adelanto(g, politica === 'proyeccion', poses[0].cam);
  const pendientes = new Map();
  const sinMostrar = new Set();
  const vistos = new WeakSet();
  const demanda = [],
    coste = [],
    planes = [],
    preparacion = [],
    total = [],
    tiempo = [];
  let iniciales,
    aTiempo = 0,
    tarde = 0,
    expulsados = 0,
    picoCache = 0,
    adelantos = 0,
    enCola = 0;
  for (const [n, actual] of poses.entries()) {
    const inicio = performance.now();
    const visibles = g.update(actual.cam, true);
    const fin = performance.now();
    if (referencia) {
      if (!adelanto) referencia.push(visibles.slice());
      else comprobar(visibles, referencia[n], vistos);
    }
    if (n === 0) {
      iniciales = g.generated;
      continue;
    }
    // Ground marca la visita antes de descartar por altura. Una visita
    // evita trabajo aunque el bloque no termine siendo visible.
    if (!g.reused && adelanto) {
      for (const [clave, { bloque, origen }] of pendientes) {
        if (g.pool.get(clave) !== bloque) expulsados++;
        else if (bloque.last !== g.frame) continue;
        else {
          if (n - origen <= cuadros) aTiempo++;
          else tarde++;
          if (n > cantidad) enCola++;
        }
        pendientes.delete(clave);
      }
      for (const p of visibles) sinMostrar.delete(p);
    }

    if (n > cantidad) continue;
    let plan = 0,
      crear = 0,
      nuevos = 0;
    if (adelanto) {
      const t = performance.now();
      adelanto.planear(n, actual, poses[n - 1]);
      const preparado = performance.now();
      const lista = adelanto.preparar();
      crear = performance.now() - preparado;
      plan = preparado - t;
      nuevos = lista.length;
      assert(nuevos <= Math.max(0, presupuesto - g.generated));
      for (const { clave, bloque } of lista) {
        pendientes.set(clave, { bloque, origen: n });
        sinMostrar.add(bloque);
      }
    }
    picoCache = Math.max(picoCache, g.pool.size);
    adelantos += nuevos;
    demanda.push(g.generated);
    total.push(g.generated + nuevos);
    coste.push(fin - inicio);
    planes.push(plan);
    preparacion.push(crear);
    tiempo.push(fin - inicio + plan + crear);
  }
  const sinVisita = pendientes.size + expulsados;
  assert.equal(adelantos, aTiempo + tarde + sinVisita);
  const conteos = {
    iniciales,
    demanda: resumen(demanda),
    total: resumen(total),
    cuadrosCon4OMas: total.filter((v) => v >= 4).length,
    cuadrosCon8OMas: total.filter((v) => v >= 8).length,
    adelantos,
    aTiempo,
    tarde,
    enCola,
    sinVisita,
    expulsados,
    nuncaVisibles: sinMostrar.size,
    planes: adelanto?.planes ?? 0,
    cuadrosEnPausa: adelanto?.descartes ?? 0,
    picoCache,
    limiteCache: g.budget,
  };
  g.dispose();
  const ms = {
    demanda: resumen(coste),
    plan: resumen(planes),
    preparar: resumen(preparacion),
    total: resumen(tiempo),
  };
  return { conteos, ms };
}

function mediana(a) {
  const orden = a.slice().sort((x, y) => x - y);
  const i = Math.floor(a.length / 2);
  return redondear((orden[i] + orden[a.length - i - 1]) / 2);
}

function medir(config, poses) {
  const referencia = [];
  const resultados = {};
  for (const tipo of politicas) {
    const { conteos } = ejecutar(config, poses, tipo, referencia);
    resultados[tipo] = { conteos };
  }
  referencia.length = 0;
  // La verificación anterior calienta los tres recorridos. Rotar la
  // primera política en cada ronda para repartir el orden de ejecución.
  for (let r = 0; r < rondas; r++) {
    for (let j = 0; j < politicas.length; j++) {
      const tipo = politicas[(r + j) % politicas.length];
      const inicioMs = Date.now();
      const { conteos, ms } = ejecutar(config, poses, tipo);
      const finMs = Date.now();
      assert.deepEqual(conteos, resultados[tipo].conteos);
      (resultados[tipo].msPorRonda ??= []).push({ inicioMs, finMs, ...ms });
    }
  }
  if (rondas) {
    for (const resultado of Object.values(resultados)) {
      const muestras = resultado.msPorRonda;
      const ms = (resultado.medianaMs = {});
      for (const fase of ['demanda', 'plan', 'preparar', 'total']) {
        ms[fase] = {};
        for (const medida of ['suma', 'p95', 'p99', 'max']) {
          ms[fase][medida] = mediana(muestras.map((m) => m[fase][medida]));
        }
      }
    }
  }
  return resultados;
}

const casos = [];
for (const nombre of larga ? ['labert', 'cogulla'] : ['labert']) {
  const def = CIRCUITS.find((p) => p.slug === nombre);
  terreno.snow = new PreparedSnow(datos[def.id]);
  const pista = new Course(pistas, terreno.snow, def);
  const exterior = nombre === 'cogulla';
  for (const giros of [false, true]) {
    const { poses, metros, recuperaciones } = recorrido(pista, giros, exterior);
    for (const config of larga
      ? [
          [16, 96, 18],
          [32, 232, 42],
        ]
      : [[16, 96, 18]]) {
      const resultados = medir(config, poses);
      casos.push({
        nombre,
        exterior,
        giros,
        metros,
        recuperaciones,
        config,
        geometriaIdentica: true,
        resultados,
      });
    }
  }
}
const salida = { node: process.version, hz, horizonte, presupuesto, cantidad, rondas, casos };
const json = JSON.stringify(salida, null, 2) + '\n';
if (values.salida) writeFileSync(values.salida, json);
else process.stdout.write(json);
