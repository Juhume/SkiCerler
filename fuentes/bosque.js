import { unzlibSync } from 'fflate';
import { Box3, Frustum, Matrix4 } from 'three';
import { Model, DistantTrees } from './mallas.js';
import { smooth } from './dem.js';

// Los ocho tipos tienen una proyección ortográfica en la mitad superior
// del atlas. La mitad inferior contiene los ramilletes, de perfil y en planta.
function silhouette(level, variant) {
  const m = new Model();
  const planes = level === 3 ? 1 : level === 2 ? 2 : 3;
  for (let j = 0; j < planes; j++) {
    const a = (pi * j) / planes;
    const x = Math.cos(a) * 0.256,
      z = Math.sin(a) * 0.256;
    const mirror = j % 2 !== 0;
    m.print(
      [-x, 1.011, -z],
      [x, 1.011, z],
      [x, -0.017, z],
      [-x, -0.017, -z],
      [variant * 256 + (mirror ? 254 : 2), 1026, mirror ? -252 : 252, 506],
      1.019 + j * 0.021,
      true
    );
  }
  return m;
}
const pi = Math.PI;
export function pine(level, variant = 0, part) {
  if (!part?.foliage || level >= 2) return silhouette(level, variant);
  const a = part.foliage,
    count = a.length / 14;
  const m = new Model();
  // Se conservan las bases de los brotes del .blend, incluidas las torsiones.
  // El fotograma sólo cambia el tamaño y orientación del árbol completo.
  for (let i = 0; i < count; i++) {
    const point = (u, v, w) => {
      const p = [];
      for (let d = 0; d < 3; d++) {
        const j = i + d * count;
        p.push(0.0001 * (a[j] + u * a[j + 3 * count] + v * a[j + 6 * count] + w * a[j + 9 * count]));
      }
      return p;
    };
    const kind = a[i + 12 * count],
      light = a[i + 13 * count] * 0.001;
    const u = kind * 512 + 1;
    // En el anillo intermedio basta con el perfil de cada rama.
    m.print(
      point(0.004, 0.608, 0),
      point(1.996, 0.608, 0),
      point(1.996, -0.388, 0),
      point(0.004, -0.388, 0),
      [u, 1537, 510, 254],
      light,
      true
    );
    if (!level || kind === 3 || i % 4 === 0) {
      const offset = kind === 2 ? 0.083 : kind === 3 ? 0.003 : 0.047;
      m.print(
        point(0.004, offset, 0.497),
        point(1.996, offset, 0.497),
        point(1.996, offset, -0.497),
        point(0.004, offset, -0.497),
        [u, 1793, 510, 254],
        light * 1.019,
        true
      );
    }
  }
  return m;
}
// Las alturas y los centros proceden de datos de vegetación. La especie es
// una hipótesis visual. La selección permanece idéntica en cada nivel.
function variation(x, z) {
  // La semilla depende del lugar. Al recuperar el linde de una pista no
  // cambian los ejemplares situados en el resto del valle.
  const i = Math.round((x + 4096) * 4) + 32768 * Math.round((z + 4096) * 4);
  let k = Math.imul(i + 31, 0x9e3779b1);
  k = Math.imul(k ^ (k >>> 16), 0x85ebca6b);
  k = Math.imul(k ^ (k >>> 13), 0xc2b2ae35);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
}
export function species(y, seed) {
  if (y < 1820 && (seed * 8191) % 1 < Math.min(0.377, (1820 - y) / 840)) return 7;
  if (y > 2020 && seed < 0.249 * smooth((y - 2020) / 185)) return 6;
  return Math.floor(7 * ((seed * 43) % 1));
}
function stem() {
  const m = new Model();
  m.bar([0, -0.08, 0], [0, 0.49, 0], 0.017, 0x524336, 6, 0.01);
  m.bar([0, 0.49, 0], [0, 0.977, 0], 0.01, 0x4a3f34, 5, 0.001);
  return m;
}
export class Forest {
  constructor(data) {
    this.split = new URLSearchParams(globalThis.location?.search).get('pinos') !== 'original';
    this.frustum = new Frustum();
    this.vp = new Matrix4();
    const packed = Uint8Array.fromBase64
      ? Uint8Array.fromBase64(data.trees)
      : Uint8Array.from(atob(data.trees), (ch) => ch.charCodeAt(0));
    const q = unzlibSync(packed);
    const count = (this.count = data.count);
    if (q.length !== 4 * count) throw Error('Datos de copas incompletos');
    this.flight = data.flight;
    const points = (this.points = new Float32Array(count * 4));
    for (let i = 0; i < count; i++) {
      const factor = q[3 * count + i];
      const center = factor ? 0 : 0.25;
      points[i] = q[i] * 0.5 + center;
      points[count + i] = q[count + i] * 0.5 + center;
      points[2 * count + i] = q[2 * count + i] * 0.125;
      points[3 * count + i] = factor / 128;
    }
    let i = 0;
    this.cells = data.cells.map(([tile, n]) => {
      const cell = { x: 128 * (tile % 64) - 4095.75, z: 128 * (tile >> 6) - 4095.75, start: i, end: i + n };
      i += n;
      return cell;
    });
    this.ground = new Float32Array(count);
    data.trees = '';
  }
  // Tanto la vista como la pasada de sombra leen las mismas copas y la
  // misma altura en el terreno, incluidas las celdas que quedan a la espalda.
  instances(cell, w) {
    if (cell.revision === w.revision && cell.buffer) return cell.buffer;
    const raw = this.points,
      n = this.count,
      dem = w.dem;
    cell.revision = w.revision;
    const points = (cell.buffer ??= new Float32Array((cell.end - cell.start) * 8));
    const bounds = (cell.bounds ??= new Box3()).makeEmpty();
    const { min, max } = bounds;
    let tallest = 0;
    for (let i = cell.start, j = 0; i < cell.end; i++) {
      const x = cell.x + raw[i],
        z = cell.z + raw[n + i],
        h = raw[2 * n + i];
      const y = (this.ground[i] = dem.get(x, z));
      const seed = variation(x, z);
      points[j++] = x;
      points[j++] = y;
      points[j++] = z;
      points[j++] = h;
      const width = raw[3 * n + i] || 0.981 + 0.319 * seed;
      // Envolvente conservadora de ambas láminas de DistantTrees, con
      // cualquier orientación y sin descontar el desvanecimiento por distancia.
      const radius = h * width * 0.256;
      min.x = Math.min(min.x, x - radius);
      min.z = Math.min(min.z, z - radius);
      min.y = Math.min(min.y, y - 0.52 - (h + 0.52) * 0.017);
      max.x = Math.max(max.x, x + radius);
      max.z = Math.max(max.z, z + radius);
      max.y = Math.max(max.y, y + h + (h + 0.52) * 0.011);
      tallest = Math.max(tallest, h);
      points[j++] = Math.cos(seed * 6.28) * width;
      points[j++] = Math.sin(seed * 6.28) * width;
      points[j++] = seed;
      points[j++] = species(y, seed);
    }
    bounds.expandByScalar(0.25);
    cell.maxFactor = 0.58 + Math.min(1, tallest * 0.032);
    return points;
  }
  place(w) {
    const { cpu, near, quality, camera, dem, batches, revision } = w;
    const pos = camera.position;
    const cap = cpu
      ? near
        ? quality === 0
          ? 215
          : 350
        : 2350
      : quality === 2 || !near
        ? quality === 2
          ? 4270
          : 3290
        : quality === 0
          ? 1140
          : 1750;
    const fine = cpu ? (quality === 0 ? 10 : 16) : quality === 2 ? 103 : quality === 0 ? 38 : 55;
    const normal = cpu ? (quality === 0 ? 21 : 34) : quality === 2 ? 215 : quality === 0 ? 88 : 136;
    const mid = cpu ? (near ? 83 : 312) : quality === 2 ? 905 : 565;
    const heading = Math.atan2(w.view[8], w.view[0]);
    // Los cortes dependen del tamaño aparente. La misma copa conserva su
    // variación, color y orientación al pasar de un anillo a otro.
    const raw = this.points,
      n = this.count;
    const far = cpu ? null : (this.far ??= new DistantTrees(batches, n, this.split));
    const travel = w.envelope?.travel || 0;
    far?.start(normal, mid, cap, revision);
    if (far)
      this.frustum.setFromProjectionMatrix(
        this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      );
    if (far) w.envelope?.expand(this.frustum);
    let candidates = 0;
    let drawn = 0,
      close = 0;
    let volumetric = 0;
    const levels = [[], [], [], []];
    for (const cell of this.cells) {
      const dx = pos.x - cell.x - 64,
        dz = pos.z - cell.z - 64;
      if (dx * dx + dz * dz > (cap + 112) ** 2) continue;
      // La sombra puede preparar las instancias antes de que la cámara
      // mire aquí. La cota del centro también se reutiliza fuera de vista.
      if (cell.centerRevision !== revision) {
        cell.y = dem.base(cell.x + 64, cell.z + 64);
        cell.centerRevision = revision;
      }
      const d = w.distance(cell.x + 64, cell.y + 5, cell.z + 64, 141, cap + 125);
      if (d < 0) continue;
      if (d > 500 && w.hidden(cell.x + 64, cell.y + 72, cell.z + 64)) continue;
      const change = cell.revision !== revision;
      if (far) {
        const instances = this.instances(cell, w);
        candidates += cell.end - cell.start;
        // Solo se descartan las siluetas de la vista. Las sombras del
        // bosque y los árboles cercanos también necesitan la parte trasera.
        const minimum = cell.bounds.distanceToPoint(pos);
        if (minimum < cap && this.frustum.intersectsBox(cell.bounds))
          far.add(instances, minimum > mid * cell.maxFactor + travel + 0.05);
        if (d > normal * 1.58 + 146) continue;
        const ax = Math.max(0, Math.abs(dx) - 64),
          az = Math.max(0, Math.abs(dz) - 64);
        if (ax * ax + az * az > (normal * cell.maxFactor) ** 2) continue;
      }
      cell.revision = revision;
      for (let i = cell.start; i < cell.end; i++) {
        const x = cell.x + raw[i],
          z = cell.z + raw[n + i],
          h = raw[2 * n + i];
        if (cpu && change) this.ground[i] = dem.get(x, z);
        const y = this.ground[i];
        const factor = 0.58 + Math.min(1, h * 0.032);
        if (far && (pos.x - x) ** 2 + (pos.z - z) ** 2 > (normal * factor) ** 2) continue;
        const dist = w.distance(x, y + 0.5 * h, z, 0.69 * h, cap);
        if (dist < 0) continue;
        const f = dist / factor;
        if (far && f >= normal) continue;
        const lod = f < fine ? 0 : f < normal ? 1 : f < mid ? 2 : 3;
        // En vistas generales sin GPU se refuerza el mapa de cobertura con
        // siluetas dispersas. El recorrido cercano conserva árboles completos.
        if (cpu && lod === 3 && (dist > 500 ? i % 5 : i % 2)) continue;
        const seed = variation(x, z);
        const key = species(y, seed);
        const shape = 'fuste-' + key;
        // La versión sin GPU intercala siluetas cuando el follaje ocuparía
        // pocos píxeles. La rama de detalle sigue siendo la misma en ambas.
        const detailed = w.models && (lod === 0 || (!cpu && quality > 0 && lod === 1 && f < fine * 1.61));
        const full = detailed && !lod && (!cpu || !w.state.skiing || w.state.photo || dist < 7);
        const part = detailed ? w.models.get(shape) : null;
        const row = levels[lod],
          slot = key + (detailed ? 8 : 0);
        const g = (row[slot] ??= batches.use(
          'pino' + lod + '-' + slot,
          () => pine(lod, key, part),
          [32, 96, 610, 1850][lod],
          lod < 2
        ));
        const fade = 1 - smooth((dist / cap - 0.8) * 5);
        const width = h * (raw[3 * n + i] || 0.981 + 0.319 * seed);
        const floor = lod > 1 ? 0.52 : 0;
        g.add(
          x,
          y - floor,
          z,
          lod === 3 ? heading : seed * 6.28,
          width * fade,
          h * fade + floor,
          width * fade,
          0,
          0.978 + 0.32 * seed,
          dist
        );
        if (full) {
          batches
            .use(shape, () => part, 26)
            .add(x, y, z, seed * 6.28, width * 0.1, h * 0.1, width * 0.1, 0, 0.91 + 0.211 * seed, dist);
        } else if (detailed) {
          batches
            .use('tronco', stem, 62)
            .add(x, y, z, seed * 6.28, width, h, width, 0, 0.79 + 0.22 * seed, dist);
        }
        if (detailed) volumetric++;
        drawn++;
        if (lod === 0) close++;
      }
    }
    far?.finish();
    w.stats.trees = far ? candidates : drawn;
    w.stats.closeTrees = close;
    w.stats.canopies = volumetric;
    w.stats.forestBatch = far?.used || 0;
    w.stats.forestCross = far?.cross?.geometry.instanceCount ?? w.stats.forestBatch;
    w.stats.forestGroups = far?.cross?.visible ? 2 : 1;
  }
}
