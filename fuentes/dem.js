import { inflate, localWorker } from './codec.js';
export { inflate } from './codec.js';

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => ((t = clamp(t, 0, 1)), t * t * (3 - 2 * t));
export const DEG = Math.PI / 180;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const BOUNDS = [4000, 3250];
export const CELLS = 1024;
export const ORIGIN = [300500, 4715250];

// Se transfiere el Float32Array directamente desde un worker. Si una página
// impide crear workers blob:, el lector local sigue funcionando sin conexión.
class Decoder {
  constructor(code) {
    const worker = (this.channel = localWorker(code, 'relieve'));
    this.jobs = new Map();
    this.id = 0;
    if (worker) {
      worker.onmessage = ({ data: { id, h, error } }) => {
        const job = this.jobs.get(id);
        if (!job) return;
        this.jobs.delete(id);
        if (error) job.reject(new Error(error));
        else job.resolve(h);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        worker.terminate();
        this.channel = null;
        for (const entry of this.jobs.values()) entry.fallback();
        this.jobs.clear();
      };
    }
  }
  decode(text, n, base, scale) {
    const args = [text, n, base, scale];
    if (!this.channel) return Promise.resolve().then(() => inflate(...args));
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const fallback = () => {
        try {
          resolve(inflate(...args));
        } catch (e) {
          reject(e);
        }
      };
      this.jobs.set(id, { resolve, reject, fallback });
      this.channel.postMessage({ id, args });
    });
  }
}

// Mismo triángulo (diagonal NE–SO) en la representación, la marcha y la consulta de cotas.
export function triangular(h, n, u, v) {
  u = clamp(u, 0, n - 1);
  v = clamp(v, 0, n - 1);
  const x = Math.min(n - 2, u | 0),
    z = Math.min(n - 2, v | 0),
    k = z * n + x;
  const dx = u - x,
    dz = v - z;
  if (dx + dz <= 1) return h[k] * (1 - dx - dz) + h[k + 1] * dx + h[k + n] * dz;
  return h[k + n + 1] * (dx + dz - 1) + h[k + n] * (1 - dx) + h[k + 1] * (1 - dz);
}

class Grid {
  constructor(a) {
    this.step = a.step;
    this.extent = a.extent;
    this.n = (2 * a.extent) / a.step + 1;
    this.h = a.values || inflate(a.h, this.n, a.base, a.scale);
    a.h = '';
  }
  patch(finer) {
    const ratio = this.step / finer.step;
    const start = (this.extent - finer.extent) / this.step;
    for (let j = 0; j < finer.n; j += ratio) {
      let k = (start + j / ratio) * this.n + start;
      for (let i = 0; i < finer.n; i += ratio) this.h[k++] = finer.h[j * finer.n + i];
    }
  }
  // Recortes permanentes de las bases de la edición autónoma. Los bloques
  // de 32 m comparten el origen de la malla, incluido el cuarto de metro
  // que separa el primer centro de píxel del borde del recorte del IGN.
  install(bases) {
    this.bases = [null];
    this.span = (this.extent * 2) / 32;
    this.index = new Uint8Array(this.span ** 2);
    for (const entry of bases) {
      const area = new Grid(entry);
      area.x = entry.x;
      area.z = entry.z;
      const x0 = area.x - area.extent,
        z0 = area.z - area.extent;
      const col = (x0 + this.extent) / 32,
        row = (z0 + this.extent) / 32;
      for (let j = 0; j < area.n; j++) {
        const d = Math.min(j, area.n - 1 - j);
        for (let i = 0; i < area.n; i++) {
          const side = Math.min(d, i, area.n - 1 - i);
          if (side >= 16) continue;
          const k = j * area.n + i;
          const u = (x0 + i + this.extent) / this.step,
            v = (z0 + j + this.extent) / this.step;
          area.h[k] = mix(triangular(this.h, this.n, u, v), area.h[k], smooth(side / 16));
        }
      }
      // Los nodos de los anillos lejanos coinciden con los del bloque,
      // incluso cuando se dibujan con la lectura directa del búfer.
      const id = this.bases.push(area) - 1,
        blocks = area.extent / 16;
      for (let j = 0; j < blocks; j++)
        this.index.fill(id, (row + j) * this.span + col, (row + j) * this.span + col + blocks);
      for (let j = this.step; j < area.n - 1; j += this.step) {
        let k = ((z0 + j + this.extent) / this.step) * this.n + (x0 + this.extent) / this.step + 1;
        for (let i = this.step; i < area.n - 1; i += this.step) this.h[k++] = area.h[j * area.n + i];
      }
    }
  }
  local(x, z) {
    const k = ((z + this.extent) >> 5) * this.span + ((x + this.extent) >> 5);
    return this.bases[this.index[k]];
  }
  sample(x, z) {
    if (this.bases) {
      const area = this.local(x, z);
      if (area) return area.sample(x - area.x, z - area.z);
    }
    return triangular(this.h, this.n, (x + this.extent) / this.step, (z + this.extent) / this.step);
  }
}

export class Survey {
  constructor(layers, onChange) {
    this.grids = layers.map((a) => new Grid(a));
    if (layers[0].bases) this.grids[0].install(layers[0].bases);
    this.grids[1].patch(this.grids[0]);
    this.grids[2].patch(this.grids[1]);
    this.detailed = false;
    this.onChange = onChange;
    this.tiles = new Map();
    this.pending = new Set();
    // Tesela que falló → intentos y momento a partir del cual se repite.
    this.failed = new Map();
    this.retryAt = Infinity;
    this.wanted = [];
    this.limit = 30;
    this.revision = 0;
    this.loads = new Map();
    this.lastDetail = -1;
    this.active = false;
  }
  async upgrade(layers, code) {
    const reader = (this.reader ??= new Decoder(code));
    await Promise.all(
      layers.map(async (a) => {
        const n = (a.extent * 2) / a.step + 1;
        a.values = await reader.decode(a.h, n, a.base, a.scale);
        a.h = '';
      })
    );
    // HTTP puede sustituir primero el núcleo de 4 m y más tarde los dos
    // anillos del valle. No volver a descodificar el núcleo ni perder teselas.
    const grids = this.grids.slice();
    for (const a of layers) {
      const i = grids.findIndex((g) => g.extent === a.extent);
      if (i < 0) throw Error('Extensión de relieve desconocida');
      grids[i] = new Grid(a);
    }
    grids[1].patch(grids[0]);
    grids[2].patch(grids[1]);
    this.grids = grids;
    this.detailed = true;
    this.revision++;
    window.cerlerTile = (i, j, text) => {
      const key = j * 32 + i;
      if (!this.pending.has(key)) return;
      this.loads.set(key, reader.decode(text, 1025, 1024, 32));
    };
  }
  grid(x, z) {
    const d = Math.max(Math.abs(x), Math.abs(z));
    return this.grids[d <= 4096 ? 0 : d <= 8192 ? 1 : 2];
  }
  base(x, z) {
    return this.grid(x - 0.25, z - 0.25).sample(x - 0.25, z - 0.25);
  }
  get(x, z) {
    if (this.snow && this.snow.inside(x, z)) return this.snow.surface(x, z, this.base(x, z));
    x -= 0.25;
    z -= 0.25;
    if (this.detailed && Math.abs(x) <= 4096 && Math.abs(z) <= 3584) {
      const ix = Math.floor(x / 512),
        iz = Math.floor(z / 512),
        a = this.tiles.get(iz * 32 + ix);
      if (a) return triangular(a, 1025, (x - ix * 512) * 2, (z - iz * 512) * 2);
    }
    return this.grid(x, z).sample(x, z);
  }
  stepAt(x, z) {
    x -= 0.25;
    z -= 0.25;
    const key = Math.floor(z / 512) * 32 + Math.floor(x / 512);
    if (this.detailed && Math.abs(x) <= 4096 && Math.abs(z) <= 3584 && this.tiles.has(key)) return 0.5;
    const grid = this.grid(x, z);
    return (grid.bases && grid.local(x, z))?.step ?? grid.step;
  }
  slope(x, z, span = 2) {
    const dx = this.get(x + span, z) - this.get(x - span, z),
      dz = this.get(x, z + span) - this.get(x, z - span);
    return Math.atan(Math.hypot(dx, dz) / (2 * span)) / DEG;
  }
  // Se conservan las que ya se están descodificando. Al volver a mirar
  // desde una silla hay que calcular la petición con el nuevo encuadre.
  pauseDetail() {
    this.active = false;
    this.wanted.length = 0;
  }
  // Basta con las teselas de la cámara y de los anillos cercanos. Los scripts
  // clásicos se cargan también desde file://, sin servidor ni excepciones CORS.
  request(x, z, clearance, quality, force = false) {
    if (!this.detailed) return;
    // En un remonte se ve el relieve de 4 m de toda la estación. En móvil,
    // acercar el medio metro a la silla y una franja antes de cada borde.
    // Una estación vista desde arriba no necesita ninguna tesela adicional.
    const local = this.localDetail && !force;
    if (!force && clearance > (local ? 78 : 1300)) return this.pauseDetail();
    const radius = local ? 64 : quality === 'alta' ? 1078 : clearance < 390 ? 446 : 850;
    this.limit = local ? 5 : quality === 'alta' ? 39 : 26;
    const now = performance.now();
    if (
      !force &&
      this.active &&
      Math.hypot(this.lastX - x, this.lastZ - z) < (local ? 28 : 68) &&
      this.radius === radius &&
      now < this.retryAt
    )
      return;
    this.active = true;
    this.retryAt = Infinity;
    this.radius = radius;
    this.lastX = x;
    this.lastZ = z;
    const q = [];
    for (let j = -7; j < 7; j++)
      for (let i = -8; i < 8; i++) {
        const dx = Math.abs((i + 0.5) * 512 + 0.25 - x),
          dz = Math.abs((j + 0.5) * 512 + 0.25 - z);
        const gap = Math.hypot(Math.max(0, dx - 256), Math.max(0, dz - 256));
        if (gap > radius) continue;
        const key = j * 32 + i;
        const data = this.tiles.get(key);
        if (data) {
          this.tiles.delete(key);
          this.tiles.set(key, data);
        } else if (!this.pending.has(key)) {
          const until = this.failed.get(key)?.until ?? 0;
          if (until <= now) q.push({ i, j, key, d: gap + Math.hypot(dx, dz) * 0.01 });
          else this.retryAt = Math.min(this.retryAt, until);
        }
      }
    // Se puede bajar de Alta a Auto sin llegar a insertar otra tesela.
    // Ordenar primero las que rodean la cámara y después liberar las viejas.
    this.trimTiles(this.limit);
    this.wanted = q.sort((a, b) => a.d - b.d);
    this.pump();
  }
  pump() {
    while (this.pending.size < 2 && this.wanted.length) {
      const { i, j, key } = this.wanted.shift();
      if (this.tiles.has(key) || this.pending.has(key)) continue;
      this.pending.add(key);
      const tag = document.createElement('script');
      const log = globalThis.cerlerObserva;
      const id = log?.begin('tesela', { resource: i + '_' + j + '.js' });
      const finish = async () => {
        try {
          const values = await this.loads.get(key);
          if (values) this.put(i, j, values);
        } catch (e) {
          console.warn('Error de elevación', i, j, e);
        }
        this.loads.delete(key);
        this.pending.delete(key);
        log?.end(id, {}, !this.tiles.has(key));
        if (this.tiles.has(key)) this.failed.delete(key);
        else this.miss(key);
        tag.remove();
        this.pump();
      };
      tag.onload = finish;
      tag.onerror = finish;
      tag.src = 'terreno/' + i + '_' + j + '.js';
      document.head.appendChild(tag);
    }
  }
  // Un corte de red no deja un hueco para toda la visita: la tesela se vuelve
  // a pedir a los 2, 4, 8, 16 y 30 s si sigue a la vista. Sin servidor, falta
  // la carpeta y no tiene sentido esperar. El aviso sale al rendirse.
  miss(key) {
    const tries = (this.failed.get(key)?.tries ?? 0) + 1;
    const local = globalThis.location?.protocol === 'file:';
    const until = local || tries > 5 ? Infinity : performance.now() + Math.min(30000, 1000 * 2 ** tries);
    this.failed.set(key, { tries, until });
    this.retryAt = Math.min(this.retryAt, until);
    if (until === Infinity && !this.warned) {
      this.warned = true;
      this.onChange('missing');
    }
  }
  trimTiles(limit) {
    // Una petición en curso puede terminar después de entrar en pista.
    this.limit = limit;
    if (this.tiles.size <= limit) return;
    while (this.tiles.size > limit) this.tiles.delete(this.tiles.keys().next().value);
    this.revision++;
    this.onChange('tile');
  }
  put(i, j, values) {
    this.tiles.set(j * 32 + i, values);
    while (this.tiles.size > this.limit) this.tiles.delete(this.tiles.keys().next().value);
    this.revision++;
    this.onChange('tile', i, j);
  }
  inCore(x, z) {
    return Math.abs(x) < 4000 && Math.abs(z) < 3250;
  }
  // Intersección de un rayo con el relieve. El paso depende de su altura
  // y el último intervalo se biseca para evitar saltos en la superficie.
  hit(o, v, limit = 30000) {
    let a = 0.08,
      b = a,
      count = 0;
    while (b < limit && count++ < 650) {
      const x = o.x + v.x * b,
        z = o.z + v.z * b,
        y = o.y + v.y * b;
      if (Math.max(Math.abs(x), Math.abs(z)) >= 32765) break;
      const d = y - this.get(x, z);
      if (d < 0) {
        for (let i = 0; i < 16; i++) {
          const m = (a + b) * 0.5;
          if (o.y + v.y * m > this.get(o.x + v.x * m, o.z + v.z * m)) a = m;
          else b = m;
        }
        return { x: o.x + v.x * b, y: o.y + v.y * b, z: o.z + v.z * b, d: b };
      }
      a = b;
      b += clamp(d * 0.32, 0.4, 250);
    }
    return null;
  }
}
