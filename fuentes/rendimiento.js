import { kmh } from './esqui.js';

// Objetivo de cadencia para el modo automático. Los tres primeros niveles
// conservan las mallas, sombras y materiales de Alta. Sólo cambia el tamaño
// del lienzo. Los demás son los perfiles del modo Equilibrada original.
export const levels = [
  { quality: 'alta', cap: 4096000, slow: 0 },
  { quality: 'alta', cap: 2304000, slow: 0 },
  { quality: 'alta', cap: 1440000, slow: 0 },
  { quality: 'media', cap: 1230000, slow: 0 },
  { quality: 'media', cap: 850000, slow: 1 },
  { quality: 'media', cap: 620000, slow: 2 },
  { quality: 'media', cap: 510000, slow: 2, constrained: true },
];

export class FrameBudget {
  constructor(compact) {
    this.best = compact ? 3 : 0;
    this.level = this.best;
    this.target = 60;
    this.guided = false;
    this.idleCount = 0;
    this.idleTime = 0;
    this.retry = 12;
    this.lock = 0;
    this.reset();
  }
  get active() {
    return levels[this.level];
  }
  reset() {
    this.stalled = 0;
    this.extreme = 0;
    this.seconds = 0;
    this.samples = 0;
    this.missed = 0;
    this.longest = 0;
    this.low = 0;
    this.recovery = 0;
    this.warmup = 4;
    this.shortProbe = 0;
  }
  // En portada hay pulsos de pantalla sin trabajo 3D. Si un panel de
  // 48 o 50 Hz marca el límite, perder resolución no dará más imágenes.
  idle(dt) {
    if (dt < 0.006 || dt > 0.022) {
      this.idleCount = this.idleTime = 0;
      return;
    }
    this.idleTime += dt;
    if (++this.idleCount >= 32) {
      this.target = Math.min(60, Math.round(this.idleCount / this.idleTime));
      this.idleCount = this.idleTime = 0;
    }
  }
  sample(dt, pixels, countdown = false, guided = false) {
    // En un recorrido guiado se conserva el detalle si la cámara sostiene
    // 30 imágenes por segundo. El render sigue el refresco del dispositivo.
    // Al tomar el mando se vuelve al presupuesto normal de una bajada.
    if (this.guided !== guided) {
      this.guided = guided;
      this.lock = 0;
      this.probing = false;
      this.retry = 12;
      this.reset();
    }
    const target = guided ? Math.min(this.target, 30) : this.target;
    const severe = guided ? 19 : 38;
    // Cuatro dibujos consecutivos a menos de 10 FPS son carga sostenida.
    // Si todos tardan más de 250 ms, descartar cada uno por separado
    // dejaría la bajada bloqueada para siempre en resolución nativa.
    const stalled = dt > 0.1 && dt <= 0.4 ? this.stalled + 1 : 0;
    // Con cuatro retrasos seguidos, comprobar que al menos tres consuman
    // ocho intervalos objetivo. El redondeo absorbe la cuantización de rAF.
    // Incluso a 4,1 Mpx, un octavo ya corresponde al último perfil.
    const extreme = stalled && countdown ? this.extreme + Number(Math.round(dt * target) >= 8) : 0;
    if (stalled >= 4 && this.level < levels.length - 1) {
      this.level = this.level < 3 && extreme < 3 ? 4 : levels.length - 1;
      this.lock = this.retry;
      this.probing = false;
      this.reset();
      return true;
    }
    if (!(dt > 0) || dt > 0.25) {
      this.reset();
      this.stalled = stalled;
      this.extreme = extreme;
      return false;
    }
    this.stalled = stalled;
    this.extreme = extreme;
    if (this.warmup > 0) {
      this.warmup--;
      return false;
    }
    // Una carga aislada (por ejemplo, el primer modelo de una pilona) no
    // debe provocar una bajada de calidad. La estadística visible, en cambio,
    // siempre se calcula con el tiempo total de presentación.
    this.seconds += Math.min(0.08, dt);
    this.samples++;
    this.longest = Math.max(this.longest, dt);
    if (dt > 1.125 / target) this.missed++;
    this.lock = Math.max(0, this.lock - dt);
    // Tras una caída extrema la ventana de un segundo puede terminar ya en
    // marcha. Durante la cuenta atrás bastan ocho retrasos consecutivos
    // después del calentamiento si ni siquiera se alcanza el 45 % del objetivo.
    const overloadedStart = countdown && this.level === 4 && this.samples < this.seconds * target * 0.45;
    const early = overloadedStart && this.samples >= 8 && this.missed === this.samples;
    if (!early && (this.seconds < 1 || this.samples < 12)) return false;
    const fps = this.samples / this.seconds,
      misses = this.missed / this.samples;
    // A 90 Hz una imagen de dos refrescos dura 22,2 ms. Incluso a 75 FPS
    // habrá varias por segundo. Permitir recuperar detalle con un margen
    // sostenido del 10 % y sin tirones de más de 25 ms (objetivo de 60).
    const spare = fps >= target * 1.1 && this.longest <= 1.5 / target;
    this.seconds = this.samples = this.missed = this.longest = 0;
    const steady = this.recovery >= 2;
    const nativeMargin = this.recovery >= 8 && this.level === 0 && pixels > levels[2].cap;
    this.low = fps < target * 0.958 && misses > 0.042 ? this.low + 1 : 0;
    this.recovery = (fps > target * 0.983 && misses < 0.022) || spare ? this.recovery + 1 : 0;
    const current = this.level;
    // Un bache corto de CPU puede rebajar la media de un segundo aunque la
    // mayoría de sus imágenes lleguen a tiempo. Tras dos ventanas estables,
    // confirmar la caída antes de cambiar de malla. Conservar el arranque
    // rápido y la vía de emergencia para una máquina al límite.
    if (!countdown && steady && this.low === 1 && misses < 0.5 && current < 3) return false;
    // Si ocho segundos a resolución nativa van seguidos de una caída brusca,
    // conservar el relieve y los materiales de Alta durante la primera prueba.
    // Una carga duradera conserva la reducción y la histéresis habituales.
    if (!countdown && nativeMargin && fps < severe && !this.probing) {
      this.level = 2;
      this.lock = this.retry;
      this.reset();
      this.shortProbe = 4;
      return true;
    }
    if (this.shortProbe > 0) {
      this.shortProbe--;
      if (this.recovery >= 3) {
        this.level = 0;
        this.lock = 0;
        this.probing = true;
        this.reset();
        return true;
      }
    }
    if (this.low >= 2 || fps < target * 0.77) {
      let next = current + 1;
      // Evitar saltos entre dos topes que corresponden al mismo lienzo.
      while (
        next < levels.length &&
        levels[next].quality === this.active.quality &&
        levels[next].slow === this.active.slow &&
        levels[next].cap >= pixels
      )
        next++;
      if (fps < severe && current < 3) next = 3;
      // Si en la cuenta atrás el primer nivel reducido de Equilibrada
      // sigue por debajo de 27 FPS, evitar reservar otro lienzo durante
      // el arranque. Los dos últimos niveles comparten materiales y mallas.
      if (overloadedStart) next = levels.length - 1;
      if (next < levels.length) this.level = next;
      if (this.probing) this.retry = Math.min(120, this.retry * 2);
      this.probing = false;
      this.lock = this.retry;
    } else if (!this.lock && this.recovery >= 8 && this.level > this.best) {
      this.probing = true;
      this.level--;
      while (
        this.level > this.best &&
        this.active.cap >= pixels &&
        levels[this.level - 1].quality === this.active.quality &&
        levels[this.level - 1].slow === this.active.slow
      )
        this.level--;
    } else if (this.probing && this.recovery >= 6) {
      this.probing = false;
      this.retry = 12;
    }
    if (this.level === current) return false;
    this.reset();
    return true;
  }
}

const decimal = (n) => n.toFixed(1).replace('.', ',');
const profile = { alta: 'Alta', media: 'Equilibrada', baja: 'Fluida' };

// Se cuentan únicamente dibujos del juego que ya han sido enviados al
// navegador, independientemente de cuántos pasos de física hayan necesitado.
export class RideMeter {
  constructor(panel, renderer, enabled, gpuName = '') {
    this.panel = panel;
    this.renderer = renderer;
    const info = panel.querySelectorAll('span');
    [this.rate, this.size, this.sensor] = info;
    this.source = renderer.gpu
      ? (gpuName.match(/(?:RTX|GTX)\s+\d{3,4}(?:\s*Ti)?/i)?.[0] ??
        (/Intel/i.test(gpuName) ? 'Intel' : /AMD|Radeon/i.test(gpuName) ? 'AMD' : 'WebGL 2'))
      : 'CPU';
    this.toggle(enabled);
  }
  toggle(enabled) {
    this.panel.hidden = !enabled;
    this.reset();
  }
  reset() {
    this.start = null;
    this.count = 0;
    this.last = null;
    this.rate.textContent = '— FPS · ' + this.source;
    this.size.textContent = '';
    this.sensor.textContent = '';
  }
  update(time, s, standing) {
    if (this.panel.hidden) return;
    const r = this.renderer;
    if (this.start === null) this.start = time;
    else this.count++;
    const dt = time - this.start;
    if (dt >= 800) {
      this.rate.textContent = Math.round((1000 * this.count) / dt) + ' FPS · ' + this.source;
      this.start = time;
      this.count = 0;
    }
    if (this.last === null || time - this.last >= 125) {
      this.last = time;
      const size = r.canvas.width + ' × ' + r.canvas.height + ' · ' + profile[r.quality];
      if (this.size.textContent !== size) this.size.textContent = size;
      // Desnivel en la dirección del esquiador, en diez metros horizontales.
      // Es distinto de la máxima pendiente de la ladera, sobre todo al cruzar.
      const slope = -s.snow.grade(s.x, s.z, s.yaw, 5);
      const degrees = (Math.atan(Math.abs(slope)) * 180) / Math.PI;
      this.label = degrees < 0.5 ? 'Llano' : (slope < 0 ? '↗ ' : '↘ ') + decimal(degrees) + '°';
    }
    const reading =
      decimal(standing ? 0 : kmh(s.speed)) + ' km/h · ' + (s.airborne ? 'En vuelo' : this.label);
    if (this.sensor.textContent !== reading) this.sensor.textContent = reading;
  }
}
