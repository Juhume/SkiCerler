// Ensayo de esquiabilidad del juego. Ejecutar desde la raíz del proyecto.
//
//   node pruebas/esquiabilidad.mjs
//   node pruebas/esquiabilidad.mjs --superficies --json
//   node pruebas/esquiabilidad.mjs --nieve dura camino-del-sarrau urogallo
//   node pruebas/esquiabilidad.mjs --tramos
//   node pruebas/esquiabilidad.mjs --enlaces --superficies
//   node pruebas/esquiabilidad.mjs --accesos --nieve suelta
//
// Por defecto se recorre el catálogo entero con Arista en nieve pisada.
// Elegir un grupo distinto con --tramos (cada eje de referencias, incluso
// ramales anónimos), --enlaces (dos recorridos largos por Colladeta) o
// --accesos (enlaces a remontes). Se pueden añadir las claves a repetir,
// --nieve pista|dura|suelta o --superficies para probar las tres condiciones.
// --json devuelve un resumen e informes individuales en metros y segundos.
//
// El piloto usa únicamente los mandos de Montaña libre a 120 Hz, con las
// colisiones permanentes y sin esquiadores móviles. Se exige pasar en orden
// por todos los controles, seguir en pista a 12 m o menos del eje y llegar
// sobre nieve a 7 m o menos de la meta. Para cada ficha también se exige
// que la temporada la anote al llegar. Una ficha pendiente o un descenso
// fallido dejan código de salida 1, incluso si se pidió el informe JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Survey, clamp, smooth, wrap } from '../fuentes/dem.js';
import { openGrid } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';
import { MountainCourse, MountainRun, onMap } from '../fuentes/libre.js';
import { Walkways } from '../fuentes/paseo.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { Forest } from '../fuentes/bosque.js';
import { SkiLifts } from '../fuentes/remontes.js';
import { Lodges } from '../fuentes/refugios.js';
import { STEP, SNOWS } from '../fuentes/dinamica.js';
import { catalogo, ejes, masCercana, perfiles, salida } from '../fuentes/catalogo.js';
import { Temporada } from '../fuentes/temporada.js';
import { valleyRoute } from '../fuentes/valle.js';
import { classify } from '../herramientas/inventario.mjs';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const paths = classify(get('referencias').paths);
const profiles = perfiles(get('perfiles')),
  resort = get('estacion');
const data = { paths: ejes(paths), profiles, resort };
const dem = new Survey(get('niveles'));
const snow = new MountainSnow(await openGrid(get('nieve_jornada')), dem);
const course = new MountainCourse(data, snow);
const space = new Walkways({
  dem,
  data: resort,
  trails: new TrailSigns(data),
  forest: new Forest(get('copas')),
  lifts: new SkiLifts(resort.lifts, resort.houses),
  lodges: new Lodges(resort.houses),
});
assert.equal(STEP, 1 / 120);

// Ensayar la selección de los trazados, incluso donde se solapan. En la
// vista general hay 10 m por unidad de lienzo. Se redondea el toque y se
// usan los radios de atlas.js, tanto grande como compacto.
function checkSelection(available) {
  // La segunda línea está más cerca del toque. El siguiente toque debe
  // seleccionar la primera sólo si entra en el radio de búsqueda.
  const pair = [
    {
      line: [
        [0, 0],
        [100, 0],
      ],
    },
    {
      line: [
        [0, 4],
        [100, 4],
      ],
    },
  ];
  assert.equal(masCercana(pair, 50, 3, 5), pair[1]);
  assert.equal(masCercana(pair, 50, 3, 5, pair[1]), pair[0]);
  assert.equal(masCercana(pair, 50, 3, 2, pair[1]), pair[1]);
  for (const trail of available) {
    const path = route(trail.line);
    for (const d of [0, path.length / 2, path.length]) {
      const { x, z } = path.at(d);
      assert.ok(onMap(x, z), trail.name + ' queda fuera del mapa');
      const a = Math.round(x / 10) * 10,
        b = Math.round(z / 10) * 10;
      for (const radius of [70, 115]) {
        const found = new Set();
        let current = null;
        do {
          current = masCercana(available, a, b, radius, current);
          assert.ok(available.includes(current), 'Sin coincidencia para ' + trail.name);
          if (found.has(current)) break;
          found.add(current);
        } while (current !== trail);
        assert.ok(found.has(trail), 'No se puede seleccionar ' + trail.name);
      }
    }
  }
  assert.equal(masCercana(available, -4000, -3250, 115), null);
}

// Una ficha sin geometría también debe aparecer en el informe y fallar
// aunque no figure entre los itinerarios que deja elegir el juego.
function courses() {
  const cards = get('catalogo');
  const available = catalogo(paths);
  const byKey = new Map(available.map((r) => [r.key, r]));
  assert.equal(byKey.size, available.length);
  assert.ok(cards.filter((card) => card.level !== 'itinerary').length >= 74, 'Faltan fichas de pista');
  assert.ok(
    cards.some((card) => card.key === 'cibolles' && card.level === 'itinerary'),
    'Falta Cibollés'
  );
  checkSelection(available);
  return cards.map((card) => byKey.get(card.key) ?? card);
}

// Para ensayar tramos cartográficos por separado sin invertir el original.
const section = (p) => ({
  key: String(p.id),
  name: p.name,
  level: p.level,
  line: profiles[p.id]?.reverse ? [...p.line].reverse() : p.line,
});

const sections = paths.filter((p) => !p.lift).map(section);
const access = data.paths.filter((p) => p.type === 'connection').map(section);

// Probar también el cambio de pista en movimiento. De la llegada de
// Cogulla a la entrada de Barranco se cruzan 17 m de la misma explanada.
function connections() {
  const lines = new Map(data.paths.map((p) => [p.id, p.line]));
  const line = [lines.get(27160513)[0], ...lines.get(27160467)];
  for (const id of [702032987, 1255309881, 488043631, 1548589535, 27160688]) {
    const part = lines.get(id);
    assert.deepEqual(line.at(-1), part[0], 'Enlace discontinuo en ' + id);
    line.push(...part.slice(1));
  }
  const valley = valleyRoute(data);
  assert.equal(valley.gaps.length, 0, 'Hay una interrupción entre dos tramos del valle');
  return [
    { key: 'colladeta', name: 'Cogulla a Cota 2000 por Colladeta', level: 'intermediate', line },
    { key: 'valle', name: 'Del Gallinero a El Molino', level: 'intermediate', line: valley.line },
  ];
}

// Abscisa en planta sobre el eje original, sin redondear las curvas.
// Conservar los vértices y añadir controles como máximo cada 4 metros.
function route(line) {
  const segments = [],
    gates = [];
  let length = 0;
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [u, v] = line[i];
    const l = Math.hypot(u - x, v - z);
    assert.ok(Number.isFinite(l));
    if (!l) continue;
    const dx = (u - x) / l,
      dz = (v - z) / l;
    segments.push({ x, z, dx, dz, l, d: length, yaw: Math.atan2(dx, -dz) });
    const n = Math.ceil(l / 4);
    for (let j = 0; j < n; j++) {
      const t = (l * j) / n;
      gates.push({ x: x + t * dx, z: z + t * dz, d: length + t });
    }
    length += l;
  }
  assert.ok(length > 0);
  const [x, z] = line.at(-1);
  gates.push({ x, z, d: length });
  // La ventana local evita pasar a la vuelta de una horquilla cercana.
  function project(x, z, previous = null) {
    let best = Infinity,
      chosen;
    for (const a of segments) {
      if (previous !== null) {
        if (a.d + a.l < previous - 14) continue;
        if (a.d > previous + 14) break;
      }
      const u = x - a.x,
        v = z - a.z;
      const t = clamp(a.dx * u + a.dz * v, 0, a.l);
      const r2 = (u - a.dx * t) ** 2 + (v - a.dz * t) ** 2;
      if (r2 < best) {
        best = r2;
        chosen = { d: a.d + t, error: Math.sqrt(r2), offset: v * a.dx - u * a.dz, yaw: a.yaw };
      }
    }
    return chosen;
  }
  function at(d, off = 0) {
    const a = segments.find((s) => s.d + s.l >= d) ?? segments.at(-1);
    const t = d - a.d;
    return { x: a.x + t * a.dx - off * a.dz, z: a.z + t * a.dz + off * a.dx, yaw: a.yaw };
  }
  // Preparar el frenado antes de las horquillas. Una misma curva puede
  // estar dibujada con una única esquina o con varios vértices próximos.
  const bends = [];
  for (const { d } of segments) {
    if (Math.abs(wrap(at(d + 7).yaw - at(d - 7).yaw)) > 1.3) bends.push(d);
  }
  // En las curvas enlazadas del ramal de Epic Trail el rumbo cambia
  // más de 100° a lo largo de 32 m sin una esquina pronunciada.
  for (const { d } of segments) {
    if (bends.some((s) => Math.abs(s - d) < 24)) continue;
    if (Math.abs(wrap(at(d + 16).yaw - at(d - 16).yaw)) > 1.75) bends.push(d);
  }
  return { length, gates, project, at, bends };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round = (x) => Math.round(x * 100) / 100;
function start(item) {
  const { x, z, yaw } = salida(item);
  assert.ok(Number.isFinite(x + z + yaw));
  const spawn = course.start(x, z, space, yaw);
  if (!spawn) return null;
  assert.ok(onMap(spawn.x, spawn.z));
  for (let d = 0; d <= 6; d++)
    assert.ok(space.free(spawn.x + d * Math.sin(spawn.yaw), spawn.z - d * Math.cos(spawn.yaw)));
  assert.equal(spawn.y, snow.contactHeight(spawn.x, spawn.z));
  return spawn;
}

// Referencias de giro para el piloto. Punto del eje, rumbo en grados,
// separación lateral, adelanto del punto de paso y radio de aproximación.
// En los cruces sólo se toma la maniobra en la dirección ensayada.
const markers = [
  [-2237.84, -1107.89, -56, 1.65, 0, 29], // Ardillas, extremo de la red
  [-2733.85, -19.26, 85, 2, 0, 38], // Rincón del Cielo, baliza
  [-2190.91, 872.85, 129, -2.6, 0, 27], // Barranco, lanza
  [-2121.39, -172.45, 4, -3.8, 4, 45], // Tubo del Cogulla, red
  [-89.72, 568.97, 14, 3.2, 0, 45], // Ampriu, red
  [-1211.66, 2060.37, 54, -7, 3, 26], // Cresta, extremo de la red
  [-2112.36, 442.54, -18, -6.5, 11, 64], // Urogallo, red en S
  [-933.63, 1045.79, 146, -1.6, 0, 20], // Acceso al telesilla, pilona
  [-1425.86, 1554.15, -51, -1.6, 1, 21], // Las Torcaces, baliza de salida
];
// Las líneas de las colas terminan a menudo en la propia pilona. Tomar
// la cola por un lado. Distancia del paso, separación y aproximación en m.
const queues = new Map([
  [231241162, [24, -4.8, 20]], // Cartel del pie del Sarrau
  [1254130252, [36, 3.8, 22]], // Caseta del Sarrau
  [1254131506, [111, -2.5, 20]], // Ampriu
  [1290234896, [40, 3, 23]], // Debutantes de Ampriu
  [1291740055, [23, -2.8, 13]], // El Molino
  [1291740870, [21, -2.4, 14]], // Puentet
  [1581205860, [11, -3.6, 15]], // Rincón del Cielo
  [1581608282, [2, -3.9, 12]], // Pie de Cogulla
]);

function maneuvers(path, key) {
  const plan = [];
  const queue = queues.get(Number(key));
  if (queue) {
    const [d, bias, span] = queue;
    plan.push({ d, bias, span });
  }
  for (const [x, z, degrees, bias, shift, span] of markers) {
    const p = path.project(x, z);
    if (p.error < 2 && Math.abs(wrap(p.yaw - (degrees * Math.PI) / 180)) < 0.6)
      plan.push({ d: p.d + shift, bias, span });
  }
  return plan;
}

function control(path, pos, s, plan) {
  const v = s.speed;
  // En el giro casi en parado de Caragol a Rabachol, mirar a un metro
  // permite seguir la curva en vez de apuntar directamente a la cola.
  const narrow = path.length < 8;
  const ahead = narrow ? 0.68 + 0.55 * v : clamp(4 + 0.94 * v, 6, 20);
  const d = Math.min(pos.d + ahead, path.length + 3);
  let lateral = 0;
  for (const mark of plan) lateral += mark.bias * smooth(1 - Math.abs(d - mark.d) / mark.span);
  const target = path.at(d, lateral);
  const angle = wrap(Math.atan2(target.x - s.x, s.z - target.z) - s.yaw);
  const curve = Math.max(Math.abs(wrap(target.yaw - pos.yaw)), Math.abs(angle));
  const steer = clamp((2.26 * angle - 0.24 * s.turn) / clamp(11.6 / Math.max(3, v), 0.36, 1.3), -1, 1);
  if (narrow) return { steer, brake: clamp((v - 1.6) * 0.72, 0, 0.84), tuck: v < 0.8, jump: false };
  let brake = clamp((v - 13.4) * 0.3 + Math.max(0, curve * v - 4.5) * 0.17, 0, 0.94);
  for (const d of path.bends) {
    const gap = d - pos.d;
    if (gap < -4 || gap > 48) continue;
    const speed = Math.sqrt(23 + 4.1 * Math.max(0, gap - 6));
    brake = Math.max(brake, clamp((v - speed) * 0.42, 0, 0.94));
  }
  return { steer, brake, tuck: v < 5.4, jump: false };
}

// Cada descenso arranca desde reposo. No se asigna ninguna propiedad de
// movimiento. Si el juego activa un rescate se registra el punto del
// impacto y la prueba termina antes de dar un paso desde la recolocación.
function descend(path, spawn, plan, surface, item) {
  let poles = 0,
    hit = null,
    outside = null,
    over = null;
  let natural = 0;
  course.spawn = spawn;
  const s = new MountainRun(
    course,
    (type) => {
      if (type === 'pole') poles++;
      if (type === 'jump') assert.fail('El piloto no debe saltar para franquear una red');
    },
    surface
  );
  s.setSkis('arista');
  assert.equal(s.surface, surface);
  assert.equal(s.ski.id, 'arista');
  assert.equal(s.mode, 'libre');
  assert.ok(s.freeSki && !s.speed && !s.meters);
  // Estrenar temporada para cada intento impide que una anotación de
  // otro recorrido o de otra condición de nieve oculte un fallo.
  const trails = catalogo(data.paths);
  const official = trails.some((t) => t.key === item.key);
  const season =
    official || item.key === 'valle' || item.key === 'colladeta'
      ? new Temporada(trails, { lifts: [], stops: {} })
      : null;
  season?.start(s);
  s.collision = () => {
    if (space.free(s.x, s.z, s.height)) {
      // Una rasante puede lanzar al esquiador sin que pulse salto.
      // Registrar también las redes o postes que pasen por debajo.
      if (s.airborne && !space.free(s.x, s.z))
        over ??= { x: round(s.x), z: round(s.z), height: round(s.height) };
      return null;
    }
    hit = { x: s.x, z: s.z };
    return 'fixed';
  };
  let next = 0,
    high = 0,
    last = 0,
    slow = 0,
    stops = 0,
    still = 0;
  let turns = 0,
    direction = 0;
  let max = 0,
    sum = 0,
    off = 0,
    previous = 0,
    pos;
  const end = path.gates.at(-1);
  function result(reason) {
    assert.ok(!s.history.length && !s.completed);
    if (reason === 'meta' && outside) reason = 'fuera de pista';
    if (reason === 'meta' && over) reason = 'obstáculo sobrevolado';
    if (reason === 'meta' && item.level === 'itinerary' && !natural) reason = 'sin nieve natural';
    if (reason === 'meta' && s.meters + dist(spawn, path.gates[0]) < path.length * 0.94) reason = 'atajo';
    if (reason === 'meta' && official && !season.done.has(item.key)) reason = 'sin anotar en temporada';
    return {
      ok: reason === 'meta',
      reason,
      progress: round(high),
      coverage: round((100 * high) / path.length),
      recorded: season && [...season.done],
      gates: next,
      total: path.gates.length,
      ticks: s.ticks,
      time: round(s.clock),
      meters: round(s.meters),
      max: round(max),
      mean: round(sum / Math.max(1, s.ticks)),
      off: round(off * STEP),
      turns,
      poles,
      slow: round(slow),
      natural: round(natural * STEP),
      stops,
      collisions: s.recovered,
      end: round(dist(hit ?? s, end)),
      x: round(hit?.x ?? s.x),
      z: round(hit?.z ?? s.z),
      offset: round(pos.offset),
      outside,
      over,
    };
  }
  for (;;) {
    const pt = hit ?? s;
    pos = path.project(pt.x, pt.z, previous);
    previous = pos.d;
    if (s.recovered) return result(s.obstacle === 'fixed' ? 'colisión' : 'límite');
    // Cibollés comparte un empalme con Canal Amplla. Exigir la nieve
    // natural en el tercio central y comprobar su efecto sobre los esquís.
    if (s.p.path?.type === 'itinerary') {
      assert.equal(s.p.mix, 1);
      assert.equal(s.condition.name, SNOWS.suelta.name);
      assert.ok(Math.abs(s.friction - s.ski.mu[2]) < 1e-10);
      assert.ok(Math.abs(s.edgeGrip - s.ski.grip[2]) < 1e-10);
      if (pos.d > path.length / 3 && pos.d < (2 * path.length) / 3) natural++;
    }
    max = Math.max(max, pos.error);
    if (s.ticks) sum += pos.error;
    if (!s.p.onPiste) {
      outside ??= { x: round(s.x), z: round(s.z), d: round(pos.d) };
      if (s.ticks) off++;
    }
    if (pos.error > 12) return result('desvío');
    while (next < path.gates.length) {
      const gate = path.gates[next];
      if (gate.d > pos.d + 0.1) break;
      if (dist(gate, s) > 12) return result('control omitido');
      last = s.clock;
      high = gate.d;
      next++;
    }
    if (next === path.gates.length && !s.airborne)
      return result(dist(end, s) <= 7 ? 'meta' : 'llegada distante');
    if (s.clock - last > 16) return result('atasco');
    if (s.clock > 50 + path.length / 1.4) return result('tiempo');
    // Contar una detención por cada episodio por debajo de 0,5 m/s
    // que dure al menos un segundo. Se informa también del tiempo total.
    if (s.speed < 0.5) {
      slow += STEP;
      if (++still === 120) stops++;
    } else still = 0;
    const input = control(path, pos, s, plan);
    if (Math.abs(input.steer) > 0.1 && input.steer * direction <= 0) {
      direction = Math.sign(input.steer);
      turns++;
    }
    const { x, z } = s;
    s.step(input);
    // Incluso durante la salida de un salto natural el límite del
    // integrador sobre la nieve es 55 m/s en el plano horizontal.
    assert.ok(s.recovered || Math.hypot(s.x - x, s.z - z) <= 55 * STEP + 1e-4);
    assert.ok(Number.isFinite(s.x + s.y + s.z + s.yaw + s.speed + s.meters));
  }
}

export function trial(item, surface = 'pista') {
  assert.ok(Object.hasOwn(SNOWS, surface), 'Nieve desconocida');
  const { key, name, line, level, sector, status } = item;
  const path = line?.length >= 2 ? route(line) : null;
  const spawn = path && start(item);
  const base = {
    key,
    name,
    level,
    sector,
    status,
    surface,
    length: path && round(path.length),
    start: spawn && round(dist(spawn, path.gates[0])),
  };
  if (!spawn || base.start > 8) {
    const reason = !path ? 'sin trazado' : !spawn ? 'sin salida' : 'salida distante';
    return {
      ...base,
      ok: false,
      reason,
      gates: 0,
      total: path?.gates.length ?? 0,
      ticks: 0,
      time: 0,
      meters: 0,
      coverage: 0,
      progress: 0,
      collisions: 0,
      stops: 0,
      poles: 0,
      off: 0,
      max: null,
    };
  }
  return { ...base, ...descend(path, spawn, maneuvers(path, key), surface, item) };
}

function print(r) {
  const sign = r.ok ? '✓' : '✗';
  const point = r.outside ?? r.over ?? r;
  const fields = [
    `${sign} ${r.name} [${r.key}]`,
    SNOWS[r.surface].name,
    `${r.coverage}% (${r.gates}/${r.total} controles)`,
    `${r.meters} m`,
    `${r.time} s`,
    `desvío máx. ${r.max ?? '—'} m`,
    `fuera ${r.off} s`,
    `${r.stops} paradas`,
    `${r.collisions} choques`,
  ];
  if (r.recorded) fields.push(`${r.recorded.length} en temporada`);
  if (!r.ok) fields.push(r.reason + (point.x == null ? '' : ` (${point.x}, ${point.z})`));
  console.log(fields.join(' · '));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const flag = argv.indexOf('--nieve');
  const surface = flag === -1 ? 'pista' : argv.splice(flag, 2)[1];
  assert.ok(Object.hasOwn(SNOWS, surface), 'Usar --nieve pista, dura o suelta');
  const args = new Set(argv);
  const all = args.delete('--superficies');
  assert.ok(!all || flag === -1, 'Usar sólo una de las opciones de nieve');
  const surfaces = all ? Object.keys(SNOWS) : [surface];
  const json = args.delete('--json');
  const routes = args.delete('--tramos')
    ? sections
    : args.delete('--enlaces')
      ? connections()
      : args.delete('--accesos')
        ? access
        : courses();
  const items = routes.filter((t) => !args.size || args.has(String(t.key)));
  assert.ok(items.length && (!args.size || items.length === args.size), 'Clave de pista desconocida');
  assert.equal(new Set(items.map((t) => t.key)).size, items.length);
  const reports = [];
  for (const condition of surfaces) {
    for (const item of items) {
      const r = trial(item, condition);
      reports.push(r);
      if (!json) print(r);
    }
  }
  const sum = (key) => round(reports.reduce((s, r) => s + r[key], 0));
  const summary = {
    skis: 'arista',
    surface: all ? 'todas' : surface,
    hz: 1 / STEP,
    total: reports.length,
    starts: reports.filter((r) => r.start !== null && r.start <= 8).length,
    done: reports.filter((r) => r.ok).length,
    gates: sum('gates'),
    controls: sum('total'),
    meters: sum('meters'),
    seconds: round(sum('ticks') * STEP),
    deviations: Math.max(...reports.map((r) => r.max)),
    stops: sum('stops'),
    collisions: sum('collisions'),
    poles: sum('poles'),
    off: sum('off'),
  };
  if (json) console.log(JSON.stringify({ summary, reports }));
  else {
    const { starts, done, total, meters, gates, controls, collisions } = summary;
    console.log(
      `${starts} salidas válidas · ${done}/${total} descensos completos con Arista · ` +
        `${meters} m · ${gates}/${controls} controles · ${collisions} choques`
    );
  }
  if (summary.done !== summary.total) process.exitCode = 1;
}
