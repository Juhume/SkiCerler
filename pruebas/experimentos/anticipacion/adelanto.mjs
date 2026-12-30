import { Ground } from '../../../fuentes/relieve.js';
import { wrap } from '../../../fuentes/dem.js';

export const hz = 60;
export const horizonte = 0.35;
export const cuadros = Math.round(horizonte * hz);
export const presupuesto = 2;

// Distancia al umbral de subdivisión de Ground.visit, en metros.
function margen(p, posicion, g) {
  const medio = (p.step * g.cells) / 2;
  const dx = Math.max(0, Math.abs(posicion.x - p.x - 0.25 - medio) - medio);
  const dz = Math.max(0, Math.abs(posicion.z - p.z - 0.25 - medio) - medio);
  return Math.sqrt(dx * dx + dz * dz + g.vertical ** 2) - (p.step * 0.5 * g.range + g.envelope.travel);
}

export class Adelanto {
  constructor(g, proyectar, camara) {
    this.g = g;
    this.proyectar = proyectar;
    this.futura = camara.clone();
    this.borrador = new Ground(g.dem, g.cells, g.range);
    this.borrador.queue = [];
    this.padres = [];
    this.siguiente = 0;
    this.pausa = 0;
    this.descartes = 0;
    this.planes = 0;
    this.vx = this.vz = 0;
    this.replanear = true;
  }

  estimar(n, actual, anterior) {
    const vx = (actual.x - anterior.x) * hz;
    const vz = (actual.z - anterior.z) * hz;
    const rapidez = Math.hypot(vx, vz);
    const giro =
      this.vx || this.vz ? Math.atan2(this.vx * vz - this.vz * vx, this.vx * vx + this.vz * vz) * hz : 0;
    const vista = actual.cam.quaternion.angleTo(anterior.cam.quaternion) * hz;
    this.vx = vx;
    this.vz = vz;
    if (rapidez < 1 || rapidez > 55 || Math.abs(giro) > 1.4 || vista > 1.6) {
      this.pausa = n + cuadros;
    }
    if (n < this.pausa) {
      this.descartes++;
      return false;
    }
    // El desplazamiento sigue el rumbo medio del arco. La mirada puede
    // girar independientemente de los esquís. No hay acceso a poses futuras.
    const a = giro * horizonte * 0.5;
    const cam = actual.cam;
    this.futura.position.copy(cam.position);
    this.futura.position.x += (vx * Math.cos(a) - vz * Math.sin(a)) * horizonte;
    this.futura.position.z += (vz * Math.cos(a) + vx * Math.sin(a)) * horizonte;
    this.futura.position.y += (actual.y - anterior.y) * cuadros;
    this.futura.rotation.copy(cam.rotation);
    this.futura.rotation.y += wrap(cam.rotation.y - anterior.cam.rotation.y) * cuadros;
    this.futura.projectionMatrix.copy(cam.projectionMatrix);
    this.futura.updateMatrixWorld(true);
    return true;
  }

  planear(n, actual, anterior) {
    const { g, borrador: b, padres, proyectar } = this;
    if (proyectar && !this.estimar(n, actual, anterior)) {
      b.queue.length = 0;
      this.replanear = true;
      return;
    }
    if (!this.replanear && g.reused) return;
    this.replanear = false;
    this.planes++;
    b.queue.length = padres.length = this.siguiente = 0;
    const cam = proyectar ? this.futura : actual.cam;
    b.camera.copy(cam.position);
    b.vertical = g.vertical;
    b.envelope.capture(cam, true, g.vertical);
    b.frustum.setFromProjectionMatrix(
      b.view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    );
    b.envelope.expand(b.frustum);

    // Incluir los bloques visitados que Ground genera incluso cuando luego
    // su caja en altura queda oculta. Un adelanto aún sin usar no es padre.
    for (const p of g.pool.values()) {
      if (p.last !== g.frame || p.step <= 1) continue;
      const d = margen(p, actual.cam.position, g);
      if (proyectar) {
        const fin = margen(p, b.camera, g);
        if (fin >= 0 || fin >= d) continue;
        padres.push({ p, prioridad: d / (d - fin) });
      } else if (d <= 8) padres.push({ p, prioridad: d });
    }
    padres.sort((a, b) => a.prioridad - b.prioridad);
    for (const { p } of padres) {
      const paso = p.step / 2;
      const lado = paso * g.cells;
      // Usar el mismo recorte, claves y máscaras que la producción.
      b.visit(p.x, p.z, paso);
      b.visit(p.x + lado, p.z, paso);
      b.visit(p.x, p.z + lado, paso);
      b.visit(p.x + lado, p.z + lado, paso);
    }
  }

  preparar() {
    const { g, borrador: b } = this;
    const nuevos = [];
    // La demanda real tiene prioridad. No provocar una expulsión al adelantar.
    const cupo = Math.min(presupuesto - g.generated, g.budget - g.pool.size);
    while (this.siguiente < b.queue.length && nuevos.length < cupo) {
      const [clave, x, z, paso, mascara] = b.queue[this.siguiente++];
      if (g.pool.has(clave)) continue;
      const bloque = g.create(x, z, paso, mascara);
      bloque.last = g.frame - 1;
      g.pool.set(clave, bloque);
      nuevos.push({ clave, bloque });
    }
    return nuevos;
  }
}
