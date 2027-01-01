import layout from '../datos/jornada.json' with { type: 'json' };
import { PreparedSnow, Course } from './pista.js';
import { smooth, wrap } from './dem.js';
import { gridFor, openGrid } from './nieve.js';
import { localWorker } from './codec.js';
import { readSnow } from './teselas_nieve.js';
import { nombre } from './catalogo.js';
import { t } from './idioma.js';

const LEVELS = ['novice', 'easy', 'intermediate', 'advanced'];
export const COLORS = ['#54d596', '#439dfb', '#fc5847', '#182639'];
export const LEVEL = LEVELS.map((name) => t('nivel.' + name));
// De una parada sólo se traduce lo descriptivo («Pie de Rincón»). El resto
// son nombres propios y salen de los datos.
const DESCRIBED = ['rincon', 'gallinero', 'alto'];
const distance = ([x, z], [u, v]) => Math.hypot(u - x, v - z);

// Todas las alternativas que comparten salida se esquían sobre la misma
// matriz. El terreno del resto de la estación se queda comprimido.
export class SnowDepot {
  constructor(data) {
    this.blocks = data.daySnow;
    this.url = data.dayUrl;
    this.code = data.snowWorker;
    this.serial = 0;
    this.jobs = new Map();
  }
  load() {
    if (!this.loading) {
      const read = this.blocks ? Promise.resolve(this.blocks) : this.download();
      this.loading = read
        .then((blocks) => {
          this.blocks = blocks;
          const w = (this.worker = localWorker(this.code, 'nieve'));
          if (w) {
            w.onmessage = ({ data: { id, grid, error } }) => {
              const job = this.jobs.get(id);
              if (!job) return;
              this.jobs.delete(id);
              if (error) job.reject(Error(error));
              else job.resolve(grid);
            };
            w.onerror = (e) => {
              e.preventDefault();
              w.terminate();
              this.worker = null;
              for (const job of this.jobs.values()) job.local();
              this.jobs.clear();
            };
            w.postMessage({ blocks });
          }
        })
        .catch((e) => {
          this.loading = null;
          throw e;
        });
    }
    return this.loading;
  }
  async download() {
    const log = globalThis.cerlerObserva;
    const id = log?.begin('nieve', { resource: this.url ? log.asset(this.url) : 'jornada.js' });
    let response;
    try {
      if (this.url) response = await fetch(this.url);
      if (response && !response.ok) throw Error(t('nieve.fallo', { codigo: response.status }));
      const snow = response
        ? readSnow(new Uint8Array(await response.arrayBuffer()))
        : await this.localSnow();
      log?.end(id, { status: response?.status });
      return snow;
    } catch (error) {
      log?.fail(id, error, { status: response?.status });
      throw error;
    }
  }
  localSnow() {
    return new Promise((ok, no) => {
      const tag = document.createElement('script');
      let blocks;
      window.cerlerSnow = (b) => {
        blocks = b;
      };
      tag.onload = tag.onerror = () => {
        delete window.cerlerSnow;
        tag.remove();
        if (blocks) ok(blocks);
        else no(Error(t('nieve.falloJornada')));
      };
      tag.src = 'terreno/jornada.js';
      document.head.appendChild(tag);
    });
  }
  // Basta con anticipar el grupo de la opción seleccionada. Reutilizar la
  // misma promesa si se elige otro destino con la misma salida.
  warm(group) {
    if (this.current === group) return this.ready;
    this.current = group;
    // Una sola matriz en preparación. Si se recorren las tarjetas muy rápido,
    // al terminar la actual solo se descomprime la última selección.
    const ready = Promise.all([this.load(), this.draining]).then(() => {
      if (this.ready !== ready) return null;
      const bounds = layout.bounds[group],
        side = layout.side;
      return new Promise((resolve, reject) => {
        const local = () => {
          try {
            resolve(gridFor(bounds, side, this.blocks));
          } catch (e) {
            reject(e);
          }
        };
        if (!this.worker) return local();
        const id = ++this.serial;
        this.jobs.set(id, { resolve, reject, local });
        this.worker.postMessage({ id, bounds, side });
      });
    });
    this.ready = ready;
    this.draining = ready.then(
      () => {},
      () => {
        if (this.ready === ready) this.clear();
      }
    );
    return ready;
  }
  open() {
    // Al cerrar y reabrir el mapa durante la preparación, compartir el
    // trabajo en curso. Liberar la matriz cuando termine la partida.
    return (this.opening ??= this.openOnce().finally(() => {
      this.opening = null;
    }));
  }
  async openOnce() {
    await this.load();
    if (!this.worker) return openGrid(this.blocks, true);
    return new Promise((resolve, reject) => {
      const id = ++this.serial;
      const local = () => resolve(openGrid(this.blocks, true));
      this.jobs.set(id, { resolve, reject, local });
      this.worker.postMessage({ id, open: true });
    });
  }
  clear() {
    this.current = null;
    this.ready = null;
  }
}

function describe(item, index, paths) {
  const line = [],
    widths = [];
  let level = 0;
  for (const [id, start, end] of item.sections) {
    const way = paths.get(id);
    // Las anchuras de Labert se midieron sobre el eje completo. Si se entra
    // por otro ramal hay que recuperar la distancia desde su propio origen.
    let origin = 0;
    for (let i = 1; i <= start; i++) origin += distance(way.line[i - 1], way.line[i]);
    if (!line.length) origin += distance(way.line[start], item.entry);
    widths.push({ id, index: Math.max(0, line.length - 1), origin });
    line.push(...way.line.slice(start + Number(!!line.length), end + 1));
    level = Math.max(level, LEVELS.indexOf(way.level));
  }
  line[0] = item.entry;
  line[line.length - 1] = item.exit;
  const name = nombre(item.name);
  const def = {
    id: 4000000000 + index,
    slug: 'dia-' + item.key,
    photo: t('foto.jornada', { pista: item.key }),
    name,
    title: name,
    level: LEVEL[level],
    color: COLORS[level],
    splits: [],
    gates: [],
  };
  return { ...item, name, id: def.id, def, line, level, widths, forks: [] };
}

function divergence(a, b) {
  let d = 0;
  const n = Math.min(a.line.length, b.line.length);
  for (let i = 1; i < n; i++) {
    if (distance(a.line[i], b.line[i]) > 0.01) return d;
    d += distance(a.line[i - 1], a.line[i]);
  }
  // Llegar a la parada de una ruta más corta que comparte todo su
  // recorrido con otra (Colladeta) no implica un desvío de esquís.
  return 0;
}

// Desplazamientos de la mirada del guía, en metros respecto al eje OSM.
// Se rodean las redes y las pilonas con los mismos cantos y frenos del jugador.
// Las coordenadas de la pista, el MDT y las colisiones no se modifican.
export function lineOfSight(course) {
  const { key, sections } = course.route;
  const last = sections.at(-1)[0];
  const clear = [];
  if (key === 'liebre') clear.push([1206, -5, 84], [1293, 2.8, 59]);
  if (key === 'cresta') clear.push([141, -9, 58]);
  // Pilona del Rincón del Cielo dentro de la pista, a 1,5 m del eje.
  if (key === 'guelles') clear.push([700, -3, 60]);
  if (key === 'torcaces') clear.push([1106, -3.3, 46]);
  if (key === 'snowspeed') clear.push([1246, 3.8, 43]);
  if (key === 'els-falcons') clear.push([1164, 2, 60], [2917, 2.4, 39]);
  if (key === 'ardillas') clear.push([878, 5.1, 62]);
  if (key === 'tubo-cogulla') clear.push([1019, -5, 84], [1106, 2.8, 59]);
  if (sections[0][0] === 27160467) clear.push([39, 2.3, 41]);
  if (key === 'tubo') clear.push([295, -2, 40]);
  if (key === 'fontanals') clear.push([542, -3.5, 72]);
  if (key === 'camino-sarrau') clear.push([775, -0.8, 25]);
  if (last === 27160859) clear.push([course.length - 66, key==='perdiz'||key==='padellasos'?4.35:6.1, 63]);
  if (last === 23320153) clear.push([course.length - 248, -1.7, 57]);
  course.aimAt = (d) => {
    let offset = 0;
    for (const [center, side, radius] of clear) offset += side * smooth(1 - Math.abs(center - d) / radius);
    return offset;
  };
  // Horquillas con más de 110° de cambio de rumbo en 28 m. Anticipar
  // la derrapada antes de que el objetivo de giro quede detrás del jugador.
  const bends = [];
  const { nodes } = course;
  for (let i = 7; i < nodes.length - 7; i++) {
    const t = Math.abs(wrap(nodes[i + 7].yaw - nodes[i - 7].yaw));
    if (t < 1.92) continue;
    const q = bends.at(-1);
    if (!q || nodes[i].d - q.d > 32) bends.push({ d: nodes[i].d, t });
    else if (t > q.t) Object.assign(q, { d: nodes[i].d, t });
  }
  // En estos apoyos sobre ladera la combinación de peralte y nieve
  // dura exige preparar el giro antes de llegar al cambio de dirección.
  if (key==='tubo') bends.push({d:553,t:1.001});
  // La Solana cruza la ladera justo al salir de una curva a izquierdas.
  if (key === 'solana') bends.push({ d: 701, t: 1.04 });
  if (key==='aguilas') bends.push({d:407,t:1.702});
  if (key==='bosque-encantado') bends.push({d:825,t:1.897},{d:860,t:1.894});
  if (sections[1]?.[0]===27161384) bends.push({d:178,t:1.84});
  course.tightBends = bends;
}

export class TrailNetwork {
  constructor(data) {
    this.stops = { ...layout.stops };
    for (const id of DESCRIBED) this.stops[id] = t('parada.' + id);
    const paths = new Map(data.paths.map((p) => [p.id, p]));
    this.routes = layout.routes.map((a, i) => describe(a, i, paths));
    this.lifts = layout.lifts.map(([id, from, to]) => {
      const lift = data.resort.lifts.find((l) => l.id === id);
      const h = data.profiles[id].points;
      return {
        id,
        from,
        to,
        key: 'lift-' + id,
        name: lift.name,
        seats: lift.seats,
        line: lift.osm,
        lift: true,
        drop: (h.at(-1) - h[0]) / 10,
      };
    });
    this.byKey = new Map([...this.lifts, ...this.routes].map((r) => [r.key, r]));
    this.sectors = new Map();
    for (const a of this.routes) {
      if (!this.sectors.has(a.group)) this.sectors.set(a.group, []);
      this.sectors.get(a.group).push(a);
      for (const b of this.routes) {
        if (a === b || a.group !== b.group) continue;
        const d = divergence(a, b);
        if (d > 110 && !a.forks.some((f) => f.d === d)) a.forks.push({ d, key: b.key });
      }
      a.forks.sort((a, b) => a.d - b.d);
    }
  }
  exits(stop) {
    return [...this.byKey.values()].filter((r) => r.from === stop);
  }
  // Dijkstra con coste por color. Una negra cuesta más que cualquier vuelta
  // sin negras y lo mismo sucede con rojas y azules. Al empatar, menos tramos.
  // Los pesos son aditivos, de modo que cada llegada conserva el resto del plan.
  backToBase(stop, base) {
    const radix = Object.keys(this.stops).length + 1;
    const queue = [{ stop, cost: 0, path: [] }];
    const seen = new Set();
    while (queue.length) {
      queue.sort((a, b) => a.cost - b.cost);
      const current = queue.shift();
      if (current.stop === base) return current.path;
      if (seen.has(current.stop)) continue;
      seen.add(current.stop);
      for (const route of this.exits(current.stop)) {
        const cost = current.cost + 1 + (route.level ? radix ** route.level : 0);
        queue.push({ stop: route.to, cost, path: [...current.path, route] });
      }
    }
    return [];
  }
  prepare(key, blocks, grid) {
    const route = this.byKey.get(key);
    if (this.current === route.group) return this.courses;
    const family = this.sectors.get(route.group),
      snow = new PreparedSnow(grid ?? gridFor(layout.bounds[route.group], layout.side, blocks));
    const courses = new Map();
    for (const branch of family) {
      const course = new Course([branch], snow, branch.def);
      course.route = branch;
      lineOfSight(course);
      courses.set(branch.key, course);
    }
    for (const course of courses.values()) {
      course.family = courses;
      course.forks = course.route.forks.map(({ d, key }) => {
        const other = courses.get(key);
        const here = course.at(d),
          a = course.at(d + 45),
          b = other.at(d + 45);
        const angle = (p) => Math.atan2(p.x - here.x, here.z - p.z);
        const right = wrap(angle(b) - angle(a)) > 0;
        return { d, choices: right ? [course, other] : [other, course] };
      });
    }
    this.current = route.group;
    return (this.courses = courses);
  }
}
