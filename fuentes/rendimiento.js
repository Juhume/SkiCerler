import { t } from './idioma.js';
import { number, speed } from './unidades.js';

// Objetivo de cadencia para el modo automático. Los tres primeros niveles
// conservan las mallas, sombras y materiales de Alta. Sólo cambia el tamaño
// del lienzo. Los dos últimos son para pantallas o equipos con muy poco
// margen. Se mantienen los dos relieves, el cuerpo y su sombra móvil.
export const levels = [
  { quality: 'alta', cap: 4096000, slow: 0 },
  { quality: 'alta', cap: 2304000, slow: 0 },
  { quality: 'alta', cap: 1440000, slow: 0 },
  { quality: 'media', cap: 1230000, slow: 0 },
  { quality: 'media', cap: 850000, slow: 1 },
  { quality: 'media', cap: 620000, slow: 2 },
  { quality: 'media', cap: 510000, slow: 2, constrained: true },
  { quality: 'baja', cap: 356000, slow: 2, constrained: true },
  { quality: 'baja', cap: 245000, slow: 2, constrained: true },
];

// Distingue la lentitud sostenida del vuelo de portada de los tirones de una
// carga. Seis imágenes lentas de las ocho últimas aligeran el vuelo. Si la
// causa era pasajera y llegan 16 rápidas seguidas, se recupera una vez la
// versión completa para medirla.
export class FlightLoad {
  constructor() {
    this.trace = this.fast = 0;
    this.lite = this.relieved = false;
  }
  update(dt) {
    const slow = dt > 0.031;
    this.trace = ((this.trace << 1) | slow) & 255;
    this.fast = slow ? 0 : this.fast + 1;
    let late = 0;
    for (let bits = this.trace; bits; bits &= bits - 1) late++;
    if (!this.lite && late >= 6) this.lite = true;
    else if (this.lite && !this.relieved && this.fast >= 16) {
      this.lite = false;
      this.relieved = true;
      this.trace = 0;
    }
    return this.lite;
  }
}

export class FrameBudget {
  constructor(compact) {
    this.best = compact ? 3 : 0;
    this.tryDetail = this.triedDetail = false;
    this.level = this.best;
    this.entry = 5;
    // Imágenes del vuelo vistas, y las que miden su cadencia.
    this.flightFrames = 0;
    this.rateFrames = this.rateTime = 0;
    this.target = 60;
    this.fresh = true;
    this.starting = false;
    this.idleCount = 0;
    this.idleTime = 0;
    this.retry = 12;
    this.lock = 0;
    this.floorRate = 0;
    this.busy = 0;
    this.holdTime = 0;
    this.reset();
  }
  // Instalar el relieve, la luz, los modelos o los programas ocupa el hilo,
  // y las imágenes siguientes suben texturas a la GPU. No dicen nada de lo
  // que cuesta dibujar: mientras dura (busy) y un rato después, no se aprende.
  hold(seconds = 0.3) {
    this.holdTime = Math.max(this.holdTime, seconds);
  }
  // Una imagen larga sólo gasta 50 ms de la espera: el tirón de una
  // instalación no se come el margen pensado para las subidas que le siguen.
  holding(dt) {
    if (this.busy > 0) {
      this.hold(0.4);
      return true;
    }
    if (!(this.holdTime > 1e-6)) return false;
    this.holdTime -= Math.min(dt, 0.05);
    return true;
  }
  get active() {
    return levels[this.level];
  }
  get initial() {
    return levels[this.entry];
  }
  // El relieve fino cambia el número de vértices mucho más que la escala
  // de dibujo. En táctil, probarlo sólo al comenzar OTRA bajada después
  // de 16 ventanas fluidas. Una foto o una pausa no cuentan como salida.
  nextRun(saving = false) {
    const tryNow = this.tryDetail && this.level === 3 && !this.lock && this.target >= 58 && !saving;
    this.tryDetail = false;
    this.reset();
    if (!tryNow) return false;
    this.triedDetail = true;
    this.starting = true;
    this.level = this.best = 2;
    return true;
  }
  // Tomar la medida durante el vuelo de portada, cuando ya hay relieve,
  // materiales y cielo en movimiento. No hace falta dibujar otra escena.
  flight(dt, lite) {
    if (!this.fresh || !(dt > 0)) return false;
    this.flightFrames++;
    const previous = this.entry;
    if (lite) {
      this.entry = 5;
      // Si el vuelo recupera la versión completa, medirla desde cero.
      this.rateFrames = this.rateTime = 0;
    } else {
      // Un tirón suelto es una carga, no la cadencia del equipo.
      if (dt > 0.1) return false;
      this.rateTime += dt;
      this.rateFrames++;
      if (this.rateTime < 0.46) return false;
      const rate = this.rateFrames / this.rateTime;
      // Evitar reanudar la precarga en cada oscilación de un solo cuadro.
      const good = this.target * (previous === this.best ? 0.92 : 0.958);
      const fair = this.target * (previous <= 3 ? 0.78 : 0.81);
      this.entry = rate >= good ? this.best : rate >= fair ? 3 : 5;
    }
    return previous !== this.entry;
  }
  // Un enlace directo no pasa por la portada. Probar como máximo 2,3 Mpx
  // y ajustar en cuanto se conozca el coste real de la primera bajada.
  direct(pixels) {
    if (this.fresh) this.entry = Math.max(this.best, pixels > levels[1].cap ? 1 : 0);
  }
  // El descenso y sus siguientes remontes comparten el último nivel útil,
  // incluidas las pausas para hacer fotos.
  begin() {
    this.reset();
    if (!this.fresh) return;
    this.fresh = false;
    this.starting = true;
    this.level = this.entry;
  }
  improve(pixels) {
    if (this.level <= this.best) return;
    this.floorRate = 0;
    this.level--;
    while (
      this.level > this.best &&
      this.active.cap >= pixels &&
      levels[this.level - 1].quality === this.active.quality &&
      levels[this.level - 1].slow === this.active.slow
    )
      this.level--;
  }
  reset() {
    // Si la prueba obligó a bajar, mantener Equilibrada como máximo
    // durante el resto de esta sesión para no repetir el tirón.
    if (this.triedDetail && this.level > 2) this.best = 3;
    this.stalled = 0;
    this.slowStart = 0;
    this.extreme = 0;
    this.seconds = 0;
    this.samples = 0;
    this.missed = 0;
    this.longest = 0;
    this.low = 0;
    this.recovery = 0;
    this.warmup = 4;
    this.shortProbe = 0;
    this.trialRate = 0;
    this.firstRate = 0;
  }
  // En portada hay pulsos de pantalla sin trabajo 3D. Si un panel de
  // 48 Hz o el ahorro de batería a 30 Hz marcan el límite, perder resolución
  // no dará más imágenes. No confundir un salto aislado con la frecuencia.
  idle(dt) {
    if (dt < 0.0035 || dt > 0.035) {
      this.idleCount = this.idleTime = 0;
      return;
    }
    if (this.idleCount && Math.abs((dt * this.idleCount) / this.idleTime - 1) > 0.08)
      this.idleCount = this.idleTime = 0;
    this.idleTime += dt;
    if (++this.idleCount >= 32) {
      const target = Math.min(60, Math.round(this.idleCount / this.idleTime));
      if (target !== this.target) this.reset();
      this.target = target;
      this.idleCount = this.idleTime = 0;
    }
  }
  sample(dt, pixels, countdown = false) {
    // Que los tirones de una instalación no se encadenen con los de después.
    if (this.holding(dt)) {
      this.stalled = this.slowStart = this.extreme = 0;
      return false;
    }
    // Mismo objetivo en bajada manual, visita guiada y telesilla.
    // Al pulsar una tecla no se descarta la medición del tramo anterior.
    const target = this.target;
    const severe = target * 0.63;
    // Si la primera escena resulta mucho más pesada que la portada, salir
    // de Alta sin agotar varias resoluciones ni esperar toda una ventana.
    if (this.starting && this.level < 4) {
      this.slowStart = dt > 2.4 / target && dt <= 0.4 ? this.slowStart + 1 : 0;
      if (this.slowStart >= 4) {
        this.level = dt > 5.5 / target ? 6 : 5;
        this.starting = false;
        this.lock = this.retry;
        this.reset();
        return true;
      }
    }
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
      this.starting = false;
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
    // Con una salida corta, anticipar el siguiente cambio de resolución
    // mientras los esquís están quietos. Solo en escritorio, después de
    // 16 cuadros regulares y sin saltar peldaños por falta de mediciones.
    const earlyStart =
      countdown &&
      this.best === 0 &&
      this.level > 0 &&
      this.missed === 0 &&
      this.samples >= 16 &&
      this.seconds >= 0.23;
    // Durante el primer encuadre se mide la cadencia real. Si no alcanza
    // el objetivo, saltar directamente al tamaño sostenible y evitar una
    // sucesión de reservas. Un solo fotograma largo no basta para decidir.
    if (this.starting && this.samples >= 10 && (earlyStart || this.seconds >= 0.44)) {
      const rate = this.samples / this.seconds;
      const delays = this.missed / this.samples;
      if (rate < target * 0.86 && delays >= 0.13) {
        const previous = this.level;
        const affordable = (Math.min(pixels, this.active.cap) * rate) / target;
        if (previous < 4) {
          this.level = rate < severe ? 4 : previous + 1;
          while (this.level < 3 && this.active.cap >= pixels) this.level++;
        } else {
          do this.level++;
          while (this.level < levels.length - 1 && this.active.cap > affordable * 1.16);
        }
        this.starting = false;
        this.lock = this.retry;
        this.reset();
        return this.level !== previous;
      }
      if (
        this.level > this.best &&
        rate >= target * 0.985 &&
        (delays < 0.024 || (rate >= 1.1 * target && this.longest <= 1.5 / target))
      ) {
        this.improve(pixels);
        this.starting = this.level > this.best;
        this.reset();
        return true;
      }
      if (this.seconds >= 1) this.starting = false;
    }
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
    if (this.paced && this.best === 3 && !this.triedDetail) {
      if (current !== 3 || this.low || target < 58 || this.lock) this.tryDetail = false;
      else if (!countdown && this.recovery >= 16) this.tryDetail = true;
    }
    // Si el sistema sale del ahorro de energía con la partida en curso,
    // recuperar el objetivo sin esperar a que el jugador vuelva a portada.
    if (!this.paced && target < 60 && fps > target * 1.12) this.target = Math.min(60, Math.round(fps));
    // En el último escalón sólo cambia la resolución. Comparar dos ventanas
    // con la anterior. Si el límite es de CPU o del compositor, conservar el
    // lienzo más nítido hasta que cambie de verdad la carga del equipo.
    if (this.trialRate) {
      if (!this.firstRate) {
        this.firstRate = fps;
        return false;
      }
      const before = this.trialRate;
      this.trialRate = 0;
      if ((this.firstRate + fps) * 0.5 < Math.min(before * 1.07, target * 0.95)) {
        this.floorRate = before * 0.76;
        this.level--;
        this.reset();
        return true;
      }
    }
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
      // Una cuenta atrás muy lenta no debe gastar los primeros metros
      // de la bajada en varios cambios de tamaño consecutivos.
      if (overloadedStart) next = levels.length - 1;
      if (next === levels.length - 1 && current === next - 1 && this.floorRate && fps >= this.floorRate)
        return false;
      if (next < levels.length) this.level = next;
      if (this.probing) this.retry = Math.min(120, this.retry * 2);
      this.probing = false;
      this.lock = this.retry;
    } else if (!this.lock && this.recovery >= 8 && this.level > this.best) {
      this.probing = true;
      this.improve(pixels);
    } else if (this.probing && this.recovery >= 6) {
      this.probing = false;
      this.retry = 12;
    }
    if (this.level === current) return false;
    this.reset();
    if (current === levels.length - 2 && this.level === current + 1) this.trialRate = fps;
    return true;
  }
}

const decimal = (n) => number(n, 1);
const profile = { alta: t('opcion.alta'), media: t('opcion.media'), baja: t('opcion.baja') };

// Se cuentan únicamente dibujos del juego que ya han sido enviados al
// navegador, independientemente de cuántos pasos de física hayan necesitado.
export class FrameMeter {
  constructor(panel, renderer, enabled, gpuName = '') {
    this.panel = panel;
    this.renderer = renderer;
    const info = panel.querySelectorAll('span');
    [this.rate, this.size, this.sensor, this.hill] = info;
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
  }
  update(time) {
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
      const size =
        r.canvas.width + ' × ' + r.canvas.height + ' · ' + (r.ultra ? 'Ultra' : profile[r.quality]);
      if (this.size.textContent !== size) this.size.textContent = size;
      return true;
    }
    return false;
  }
}

// Busca la mayor caída real en un diámetro horizontal de 10 m. Cerca de
// una rasante, las secciones norte-sur y este-oeste no forman un plano.
// Cada 0,5° el extremo avanza menos de 4,4 cm. Afinar sólo el mejor sector.
// Se ejecuta al actualizar el panel visible (hasta ocho veces por segundo).
export function steepestGrade(snow, x, z, along) {
  const sections = 360;
  const step = Math.PI / sections;
  let best = 0,
    heading = 0;
  for (let i = 0; i < sections; i++) {
    const grade = Math.abs(snow.grade(x, z, i * step, 5));
    if (grade > best) {
      best = grade;
      heading = i * step;
    }
  }
  for (let delta = step / 2; delta >= step / 64; delta /= 2) {
    const left = Math.abs(snow.grade(x, z, heading - delta, 5));
    const right = Math.abs(snow.grade(x, z, heading + delta, 5));
    if (left > best || right > best) {
      heading += left > right ? -delta : delta;
      best = Math.max(left, right);
    }
  }
  return Math.max(best, Math.abs(along));
}

export class RideMeter extends FrameMeter {
  reset() {
    super.reset();
    this.sensor.textContent = '';
    this.hill.textContent = '';
  }
  update(time, s, standing) {
    if (this.panel.hidden) return;
    if (super.update(time)) {
      // Desnivel en la dirección del esquiador, en diez metros horizontales.
      // Es distinto de la máxima pendiente de la ladera, sobre todo al cruzar.
      const slope = -s.snow.grade(s.x, s.z, s.yaw, 5);
      const degrees = (Math.atan(Math.abs(slope)) * 180) / Math.PI;
      this.label = (degrees < 0.5 ? '→ ' : slope < 0 ? '↗\uFE0E ' : '↘\uFE0E ') + decimal(degrees) + '°';
      const grade = steepestGrade(s.snow, s.x, s.z, slope);
      const label = t('carrera.ladera', {
        grados: decimal(Math.atan(grade) * 180 / Math.PI) + '°',
        porcentaje: Math.round(100 * grade),
      });
      if (this.hill.textContent !== label) this.hill.textContent = label;
    }
    const reading =
      speed(standing ? 0 : s.speed, 1) + ' · ' + (s.airborne ? t('carrera.enVuelo') : this.label);
    if (this.sensor.textContent !== reading) this.sensor.textContent = reading;
  }
}
