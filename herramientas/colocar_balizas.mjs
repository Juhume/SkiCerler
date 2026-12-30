// Posición en planta calculada fuera del navegador. Se vuelve a leer la cota
// al cambiar de nieve o de nivel de detalle, igual que para las demás señales.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Survey, clamp, mix, wrap } from '../fuentes/dem.js';
import { MountainCourse } from '../fuentes/libre.js';
import { openGrid } from '../fuentes/nieve.js';
import { MountainSnow } from '../fuentes/nieve_abierta.js';
import { edgeAt } from '../fuentes/lindes.js';
import { catalogo, ejes, perfiles } from '../fuentes/catalogo.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course } from '../fuentes/pista.js';
import { colocarMobiliario } from './mobiliario.mjs';
import { Forest } from '../fuentes/bosque.js';
import { seeded } from '../fuentes/mallas.js';
import { clearOfBuildings } from '../fuentes/accesos.js';
import { classify } from './inventario.mjs';
import { Skiers } from '../fuentes/bajadas.js';
import { trajectories } from './trazadas.mjs';

const file = (name) => new URL('../datos/' + name + '.json', import.meta.url);
const read = (name) => JSON.parse(readFileSync(file(name)));
const sq = (p, x, z) => (p.x - x) ** 2 + (p.z - z) ** 2;
const cell = (x, z) => (Math.floor(z / 128) + 32) * 64 + Math.floor(x / 128) + 32;

// No cambiar los vértices en una curva. Suavizar sólo la orientación de la
// sección y de la cara del disco que mira hacia la entrada de la curva.
function medir(path, carrera) {
  const way = path.line;
  const s = [0];
  for (let i = 1; i < way.length; i++)
    s.push(s[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
  const length = s.at(-1);
  function point(d) {
    d = clamp(d, 0, length);
    let i = 1;
    while (i < s.length - 1 && s[i] < d) i++;
    const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1);
    const [x, z] = way[i - 1],
      [u, v] = way[i];
    return { x: mix(x, u, t), z: mix(z, v, t) };
  }
  function at(d, off = 0) {
    if (carrera) return carrera.at(d, off);
    const a = point(d - 5),
      b = point(d + 5),
      p = point(d);
    const yaw = Math.atan2(b.x - a.x, a.z - b.z);
    return { x: p.x + off * Math.cos(yaw), z: p.z + off * Math.sin(yaw), yaw };
  }
  return { length, at };
}

function reservas(data, routes, forest) {
  const mapa = new MountainCourse(data, null);
  const celdas = new Map(forest.cells.map((c) => [cell(c.x, c.z), c]));
  const limites = new Map();
  function reservar(x, z, r) {
    const k = cell(x, z);
    if (!limites.has(k)) limites.set(k, []);
    limites.get(k).push({ x, z, r2: r * r });
  }
  for (const lift of data.resort.lifts) {
    for (const [x, z] of lift.nodes) reservar(x, z, 8.35);
  }
  for (const c of routes) {
    for (const [x, z] of c.ideal) reservar(x, z, 6.45);
    for (const g of c.gates) reservar(g.x, g.z, g.r + 2.55);
  }
  // El tráfico de Explorar interpola dos trayectorias por circuito. Evitar
  // las dos, incluso si un itinerario vecino desemboca aquí a media curva.
  const skiers = new Skiers(trajectories(data.paths, read('circuitos')));
  for (const route of skiers.routes) {
    for (let j = 0; j <= 1; j++)
      for (let i = 0; i <= Math.ceil(route.duration * 10); i++) {
        const p = route.at(Math.min(route.duration, i / 10), j);
        reservar(p.x, p.z, 5.69);
      }
  }
  const { points, count } = forest;
  function libre(x, z, margin = -0.65) {
    // Dejar también las desembocaduras y los accesos sin postes, incluso
    // en ramales cortos, sin nombre o con el eje en sentido ascendente.
    const cerca = mapa.cells.get(128 * Math.floor(z / 128) + Math.floor(x / 128));
    for (const l of cerca ?? []) {
      const dx = x - l.a[0],
        dz = z - l.a[1];
      const f = clamp((l.dx * dx + l.dz * dz) * l.inv, 0, 1);
      const d2 = (dx - f * l.dx) ** 2 + (dz - f * l.dz) ** 2;
      if (d2 < 7.5 ** 2) return false;
      const k = l.dx * dz - l.dz * dx < 0 ? 2 : 3;
      const borde = mix(l.a[k] ?? 16, l.b[k] ?? 16, f);
      if (d2 < (borde + margin) ** 2) return false;
    }
    const key = cell(x, z);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const n = key + i + 64 * j;
        const lst = limites.get(n);
        if (lst?.some((p) => sq(p, x, z) < p.r2)) return false;
        const c = celdas.get(n);
        if (!c || Math.abs(c.x + 64 - x) > 70 || Math.abs(c.z + 64 - z) > 70) continue;
        for (let t = c.start; t < c.end; t++) {
          const dx = c.x + points[t] - x;
          if (Math.abs(dx) > 5) continue;
          const r =
            0.8 + Math.min(3.43, points[t + 2 * count] * 0.193 * Math.max(points[t + 3 * count], 0.8));
          if (dx * dx + (c.z + points[t + count] - z) ** 2 < r * r) return false;
        }
      }
    return clearOfBuildings(data.resort.houses, x, z, 2.4);
  }
  return { libre, reservar };
}

export async function situar() {
  const paths = ejes(classify(read('referencias').paths));
  const data = { paths, profiles: perfiles(read('perfiles')), resort: read('estacion') };
  const routes = CIRCUITS.map((def) => new Course(paths, { height: () => 0 }, def));
  const espacio = reservas(data, routes, new Forest(read('copas')));
  const { libre, reservar } = espacio;
  const fichas = catalogo(paths);
  const snow = new MountainSnow(await openGrid(read('nieve_jornada')), new Survey(read('niveles')));
  const { boards, nets, guns, fenced } = colocarMobiliario(routes, paths, medir, espacio, fichas, snow);
  const nombres = new Map(),
    titular = new Map();
  for (const f of fichas) {
    for (const n of [f.name, ...f.aliases]) nombres.set(n, f.key);
    for (const [id, a, b] of f.sections) {
      if (f.shared?.includes(id)) continue;
      if (titular.has(id) || a >= b)
        throw Error('Revisar el sentido o los tramos compartidos de ' + f.name);
      titular.set(id, f.key);
    }
  }
  const byId = new Map(paths.map((p) => [p.id, p]));
  const plan = [],
    asignadas = new Map(),
    tramos = [];
  // Primero los ejes de ficha y después sus variantes. No asignar una
  // dificultad a un enlace que la cartografía deja sin clasificar.
  for (const id of [
    ...titular.keys(),
    ...paths.filter((p) => !titular.has(p.id) && !p.lift && p.level).map((p) => p.id),
  ]) {
    const path = byId.get(id);
    const key = titular.get(id) ?? nombres.get(path.name) ?? path.level;
    const carrera = routes.find((c) => c.def.id === id);
    const c = medir(path, carrera);
    const reverse = !titular.has(id) && data.profiles[id].reverse;
    const dir = reverse ? -1 : 1,
      rand = seeded(id);
    const tramo = { id, key, puntos: [] };
    tramos.push(tramo);
    const altura = (d) => {
      const p = c.at(d);
      return snow.height(p.x, p.z);
    };
    let prev = -Infinity;
    const lados = [-Infinity, -Infinity];
    let side = rand() < 0.5 ? 1 : -1;
    function candidato(s, sign) {
      const d = Math.round((reverse ? c.length - s : s) * 10) / 10;
      const net = carrera && fenced(carrera, d, sign * dir);
      const edge = edgeAt(id, d, sign * dir);
      const entrada = c.at(d - dir * 29);
      const centro = c.at(d);
      // Si una curva cierra sobre sí misma, ensayar hasta 1,4 m más fuera
      // sin invadir el ramal adyacente ni desplazar el centro de la pista.
      let off, q;
      for (const extra of net ? [0.26] : [0.26, 0.96, 1.66]) {
        off = sign * dir * (edge + extra);
        const test = c.at(d, off);
        if (libre(test.x, test.z) && visible(snow, centro, entrada, test)) {
          q = test;
          break;
        }
      }
      if (!q) return false;
      const { x, z, yaw } = q;
      const heading = yaw + (reverse ? Math.PI : 0);
      const delta = wrap(Math.atan2(x - entrada.x, entrada.z - z) - heading);
      const look = wrap(heading + clamp(delta, -0.67, 0.67));
      const row = [
        Math.round(100 * x),
        Math.round(100 * z),
        Math.round(1000 * look),
        Math.round(10 * d),
        Math.round(100 * off * dir),
        0,
      ];
      tramo.puntos.push(row);
      reservar(x, z, 10.6);
      if (titular.has(id)) {
        if (!asignadas.has(key)) asignadas.set(key, []);
        asignadas.get(key).push(row);
      }
      prev = s;
      lados[+(sign > 0)] = s;
      side = -sign;
      return true;
    }
    let s = 8 + rand() * 5;
    while (s < c.length - 5) {
      const d = reverse ? c.length - s : s;
      const a = c.at(d - 13),
        b = c.at(d + 13);
      const turn = Math.abs(wrap(a.yaw - b.yaw));
      const crest = Math.abs(altura(d - 13) + altura(d + 13) - 2 * altura(d)) / 13;
      const ritmo = clamp(2.2 * turn + 2.6 * crest, 0, 1);
      let ok = false;
      for (const sign of [side, -side]) {
        // Junto a una red o un enlace sólo queda disponible un margen.
        // Mantener algo más de 21 m entre balizas consecutivas del mismo lado.
        if (s - prev < 10.6 || s - lados[+(sign > 0)] < 21.2) continue;
        if (candidato(s, sign)) {
          ok = true;
          break;
        }
      }
      s += ok ? (path.level === 'novice' ? 16.1 : 18.7) - 5.3 * ritmo + rand() * 2.4 : 1;
    }
  }
  // Hitos decrecientes del juego, con el mismo nombre al cambiar de eje.
  // Los discos de los ramales secundarios se mantienen sin numerar.
  for (const f of fichas) {
    const puntos = asignadas.get(f.key) ?? [];
    const n = Math.min(puntos.length, Math.ceil(f.length / 115));
    for (let i = 0; i < n; i++) puntos[Math.floor(((i + 0.5) * puntos.length) / n)][5] = n - i;
    if (!n) console.warn('Sin marcar:', f.name);
  }
  for (const t of tramos) if (t.puntos.length) plan.push([t.id, t.key, t.puntos.flat()]);
  return { boards, nets, guns, poles: plan };
}

// Comprobar la vista del disco desde el eje y al llegar al viraje. Un
// poste detrás de un cambio de rasante no ayuda a encontrar el borde.
function visible(snow, centro, entrada, p) {
  const y = snow.height(p.x, p.z);
  for (const a of [centro, entrada]) {
    const ojo = snow.height(a.x, a.z) + 1.4;
    const metros = Math.hypot(p.x - a.x, p.z - a.z);
    if (a === centro && Math.abs(y - ojo + 1.4) > 0.84 * metros) return false;
    const pasos = Math.ceil(metros / 1.4);
    for (let i = 1; i < pasos; i++) {
      const t = i / pasos;
      if (snow.height(mix(a.x, p.x, t), mix(a.z, p.z, t)) > mix(ojo, y + 1.73, t) - 0.15) return false;
    }
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = await situar();
  console.log(
    plan.poles.length,
    'ejes,',
    plan.poles.reduce((n, [, , p]) => n + p.length / 6, 0),
    'balizas,',
    plan.nets.reduce((n, p) => n + p.length / 2 - 1, 0),
    'paños de red,',
    plan.boards.length,
    'carteles'
  );
  writeFileSync(file('balizas'), JSON.stringify(plan) + '\n');
}
