// Las 75 palas, sus salidas y la cámara de juego sobre la misma nieve.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Rig } from '../fuentes/camara.js';
import { steepestGrade } from '../fuentes/rendimiento.js';
import { Survey } from '../fuentes/dem.js';
import { openGrid } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';
import { MountainCourse, MountainRun } from '../fuentes/libre.js';
import { Mountain } from '../fuentes/montana.js';
import { STEP, kmh } from '../fuentes/esqui.js';
import { crossingSpeed } from '../fuentes/movimiento.js';
import { sectionModel } from '../fuentes/perfil_tramo.js';
import { Walkways } from '../fuentes/paseo.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Forest } from '../fuentes/bosque.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Lodges } from '../fuentes/refugios.js';
import { catalogo, ejes, perfiles, puntoEnPista, salida } from '../fuentes/catalogo.js';
import { classify } from '../herramientas/inventario.mjs';

const read = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = ejes(classify(read('referencias').paths)),
  resort = read('estacion'),
  data = { paths, resort, profiles: perfiles(read('perfiles')) };
const dem = new Survey(read('niveles'));
const snow = new MountainSnow(await openGrid(read('nieve_jornada')), dem);
// Los rellanos de herramientas/rellanos.py son nieve añadida a propósito.
// El disco del plano marca la pala del terreno: se descuentan al compararlo.
const fills = Object.values(read('rellanos')).map((p) => new PreparedSnow({ ...p, step: 1, base: 0 }));
const terrainContact = (x, z) => snow.contactHeight(x, z) - fills.reduce((s, f) => s + f.contactHeight(x, z), 0);
const course = new MountainCourse(data, snow);
const signs = new TrailSigns();
const walkways = new Walkways({
  dem,
  data: resort,
  trails: signs,
  forest: new Forest(read('copas')),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});
const map = Object.assign(Object.create(Mountain.prototype), { app: { walkways }, course });
const trails = catalogo(paths);
map.byKey = new Map(trails.map((t) => [t.key, t]));

// Dos pasos por cada tramo. Primero se entra por el eje a 36 km/h. Después
// se arranca desde el mapa, 25 m antes. Ninguno dirige los esquís.
// Las dos secciones de cronometraje son perpendiculares a la cuerda en
// planta. Interpolar el instante del cruce evita contar un paso de más.
function pasar(trayecto, t, desde, n, mapa, actual, subida) {
  const [x, z] = puntoEnPista(t, desde);
  const [u, v] = puntoEnPista(t, desde + n);
  const largo = Math.hypot(u - x, v - z);
  const dx = (u - x) / largo, dz = (v - z) / largo;
  const p = mapa
    ? map.fromProfile(new URLSearchParams({ pista: t.key, desde, tramo: n }))
    : { x, z, yaw: Math.atan2(dx, -dz) };
  trayecto.spawn = trayecto.start(p.x, p.z, walkways, p.yaw);
  const s = new MountainRun(trayecto, undefined, 'pista');
  if (!mapa) {
    s.place(0, 10);
    s.startPush = 0;
    s.updateSurface();
  }
  const avance = () => (s.x - x) * dx + (s.z - z) * dz;
  const seccion = (d) => {
    while (s.clock < 15) {
      const previo = avance(), velocidad = s.speed, y = s.y;
      s.step();
      assert.ok(!s.recovered && s.p.onPiste && walkways.free(s.x, s.z, s.height), t.name);
      if (actual) assert.ok(!s.airborne, t.name + ' · despegue inesperado');
      const fin = avance();
      if (previo > d || fin <= d) continue;
      const k = (d - previo) / (fin - previo);
      return {
        y: y + k * (s.y - y),
        v: crossingSpeed(s, velocidad, k),
        t: s.clock - (1 - k) * STEP,
      };
    }
    assert.fail(t.name + ' · no alcanzó el control');
  };
  const a = seccion(0), b = seccion(largo);
  const energia = (b.v ** 2 - a.v ** 2) / 2;
  // Sin impulso ni salto, la ganancia de energía por kg debe proceder
  // del desnivel. Se admiten 5 cm de diferencia por el apoyo de los esquís.
  assert.ok(energia <= 9.81 * (a.y - b.y + 0.05), t.name);
  if (subida) {
    assert.ok(b.y > a.y + 0.1 && energia < 0 && b.v > 0, t.name);
  } else {
    assert.ok(energia > 0, t.name);
  }
  console.log(t.name, desde + '–' + (desde + n) + ' m ·', mapa ? 'mapa' : 'eje',
    actual ? 'actual' : 'anterior', '·', Math.abs(a.y - b.y).toFixed(2),
    subida ? 'm de subida ·' : 'm de caída ·',
    kmh(a.v).toFixed(2), '→', kmh(b.v).toFixed(2), 'km/h ·', (b.t - a.t).toFixed(3), 's');
}
const anterior = process.argv.find((arg) => arg.startsWith('--anterior='))?.slice(11);
const superficies = [course];
if (anterior) {
  const grid = await openGrid(JSON.parse(readFileSync(anterior, 'utf8')));
  superficies.unshift(new MountainCourse(data, new MountainSnow(grid, dem)));
}
for (const [clave, desde, longitud, subida = false] of [
  ['tempestades', 155, 10],
  ['perdiz-blanca', 613, 10],
  ['quebrantahuesos', 234, 50],
  ['camino-del-sarrau', 976, 10],
  // La plataforma sale del arroyo con una suave contrapendiente.
  ['epic-trail', 910, 10, true],
]) {
  for (const desdeMapa of [false, true])
    for (const c of superficies)
      pasar(c, map.byKey.get(clave), desde, longitud, desdeMapa, c === course, subida);
}

for (const query of [
  '?pista=x&desde=0&tramo=50',
  '?pista=abedules&tramo=10',
  '?pista=abedules&desde=3&tramo=5',
  ...['NaN', '-1', 'Infinity', '1e3', '5000'].map((d) => '?pista=tempestades&desde=' + d + '&tramo=10'),
]) {
  assert.equal(map.fromProfile(query), undefined);
}
const completo = process.argv.includes('--completa');
let links = 0,
  desplazados = 0,
  distanciaMax = 0;
for (const t of trails) {
  const profile = sectionModel(t, snow);
  assert.ok(!/NaN|Infinity/.test(profile.path), t.name);
  for (const n of [10, 50]) {
    const puntos = completo
      ? Array.from({ length: Math.ceil(t.length - n) + 1 }, (_, i) => Math.min(i, t.length - n))
      : [0, Math.min(155, t.length - n), t.length - n];
    for (const d of puntos) {
      // La selección del perfil y la del informe han de llevar a la misma nieve.
      // Igual escala vertical y horizontal, inclusive en las pistas cortas.
      const { where, first, last, grade } = profile.read(Math.ceil(d), n);
      assert.equal(where, d);
      const ratio = (profile.y(last) - profile.y(first)) / (profile.x(d + n) - profile.x(d));
      assert.ok(Math.abs(grade - ratio) < 1e-10);
      const p = map.fromProfile('?pista=' + t.key + '&desde=' + d.toFixed(3) + '&tramo=' + n);
      assert.equal(p.trail, t);
      assert.equal(p.segment.span, n);
      assert.ok(Math.abs(p.from - Math.max(0, d - 25)) < 0.001);
      const start = map.spawn(p);
      assert.ok(start && walkways.free(start.x, start.z), t.key + ' · ' + d);
      const radio = Math.hypot(start.x - p.x, start.z - p.z);
      if (radio > 0.1) desplazados++;
      distanciaMax = Math.max(distanciaMax, radio);
      links++;
    }
  }
}
console.log(
  'Acceso desde el informe ·',
  links,
  'salidas verificadas ·',
  desplazados,
  'recolocaciones por obstáculos · máximo',
  distanciaMax.toFixed(2),
  'm'
);
// Trazar rayos hasta el disco ya situado y redondeado al centímetro.
// Comprobar la nieve dibujada incluso a medio camino entre muestras del
// generador. Las carreras usan sus propias curvas de enlace.
const cursos = new Map(CIRCUITS.map((def) => [def.id, new Course(paths, snow, def)]));
const ejesPorId = new Map(paths.map((p) => [p.id, p]));
let libres = 0;
for (const p of signs.poles) {
  const camino = ejesPorId.get(p.id);
  const carrera = cursos.get(p.id);
  const dir = data.profiles[p.id]?.reverse ? -1 : 1;
  for (const d of [p.d, p.d - 29 * dir]) {
    const centro = carrera?.at(d);
    const [x, z] = centro ? [centro.x, centro.z] : puntoEnPista(camino, d);
    const y = snow.height(x, z) + 1.4;
    const destino = snow.height(p.x, p.z) + 2.035;
    const pasos = Math.ceil(2 * Math.hypot(p.x - x, p.z - z));
    for (let i = 1; i < pasos; i++) {
      const t = i / pasos;
      const libre = y + (destino - y) * t - snow.height(x + (p.x - x) * t, z + (p.z - z) * t);
      assert.ok(libre > 0, p.key + ' · disco bajo el relieve en ' + p.d + ' m');
    }
    libres++;
  }
}
console.log('Visibilidad del relieve ·', libres, 'rayos hasta las balizas');
const rig = new Rig({ get: (x, z) => snow.height(x, z) });
let checked = 0,
  shortcuts = 0,
  readings = 0,
  missed = 0,
  blocked = 0,
  maxErr = 0,
  minY = 1,
  maxY = 0,
  minCam = 10;
assert.equal(trails.length, 75);
for (const trail of trails) {
  const {
    name,
    profile: { peak, where },
  } = trail;
  assert.ok(where >= 0 && where + 50 <= trail.length + 0.05, name);
  const point = map.fromTrail(trail, where > 35);
  const reset = map.fromTrail(trail);
  // Barrido de control a 0,1° cada metro en la prueba completa. En la
  // habitual probar la entrada, el centro y el final de las 75 palas.
  const stops = completo
    ? Array.from({ length: Math.ceil(trail.length) + 1 }, (_, i) => Math.min(i, trail.length))
    : [where, where + 25, where + 50];
  for (const d of stops) {
    const [x, z] = puntoEnPista(trail, d);
    const peak = steepestGrade(snow, x, z, 0);
    let ref = 0;
    for (let i = 0; i < 1800; i++) ref = Math.max(ref, Math.abs(snow.grade(x, z, (i * Math.PI) / 1800, 5)));
    missed = Math.max(missed, ((Math.atan(ref) - Math.atan(peak)) * 180) / Math.PI);
    assert.ok(missed < 0.02, name + ' · lectura de la ladera en el metro ' + d);
    readings++;
  }
  assert.equal(reset.from, 0);
  assert.equal(point.from, where > 35 ? where - 25 : 0);
  if (point.from) shortcuts++;
  const spawn = map.spawn(point);
  assert.ok(spawn && walkways.free(spawn.x, spawn.z), name);
  const shift = Math.hypot(spawn.x - point.x, spawn.z - point.z);
  assert.ok(shift <= (point.from ? 0.01 : 1.751), name + ' · salida de la pala');
  if (shift > 0.1) blocked++;
  const [x, z] = puntoEnPista(trail, where),
    [u, v] = puntoEnPista(trail, where + 50);
  const angle = (Math.atan((terrainContact(x, z) - terrainContact(u, v)) / 50) * 180) / Math.PI;
  maxErr = Math.max(maxErr, Math.abs(angle - peak));
  assert.ok(Math.abs(angle - peak) < 0.35, name + ' · el disco del plano difiere de los esquís');
  // Sin interpolar con el relieve lejano. Comprobar la orientación en la
  // salida, la entrada a la pala, la zona central y la salida de la pala.
  for (const d of new Set([point.from, where, where + 25, where + 32])) {
    const pose = salida(trail, d);
    course.spawn = d === point.from ? spawn : { ...pose, y: snow.contactHeight(pose.x, pose.z), d: 0 };
    const run = new MountainRun(course, undefined, 'pista');
    const [ax, az] = puntoEnPista(trail, d + 18);
    for (const [w, h] of [
      [1536, 960],
      [390, 844],
      [844, 390],
    ]) {
      rig.resize(w, h);
      for (const speed of [0, 70 / 3.6]) {
        run.place(0, speed);
        for (const chase of [true, false])
          for (const stable of [true, false]) {
            rig.ski(run, 1 / 60, chase, true, stable);
            const desc = [name, d, w, speed, chase, stable].join(' · ');
            const above = rig.p.y - snow.height(rig.p.x, rig.p.z);
            minCam = Math.min(minCam, above);
            const p = rig.project(ax, snow.height(ax, az), az);
            assert.ok(
              p && p.x >= 0 && p.x <= w && p.y > 0 && p.y < h && above > 0.89,
              desc + ' · horizonte a 18 m'
            );
            minY = Math.min(minY, p.y / h);
            maxY = Math.max(maxY, p.y / h);
            if (chase) {
              const foot = rig.project(run.x, run.y, run.z);
              assert.ok(foot && foot.y > 0 && foot.y < 0.94 * h, desc + ' · esquís de la cámara exterior');
            }
            checked++;
          }
      }
    }
  }
}
assert.equal(checked, 7200);
assert.equal(shortcuts, 63);
console.log(
  'Ladera ·',
  readings,
  'posiciones · máxima subestimación frente al barrido',
  missed.toFixed(3) + '°'
);
console.log(
  'Palas ·',
  trails.length,
  'pistas ·',
  shortcuts,
  'atajos sin desplazar ·',
  blocked,
  'salida ordinaria ajustada ·',
  checked,
  'encuadres · proyección vertical entre',
  (minY * 100).toFixed(1) + ' y ' + (maxY * 100).toFixed(1) + ' % · altura mínima de cámara',
  minCam.toFixed(2),
  'm · diferencia máxima frente al mapa redondeado',
  maxErr.toFixed(3) + '°'
);
