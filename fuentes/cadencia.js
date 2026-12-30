// El pulso del navegador y las imágenes que se envían a la GPU son dos
// relojes distintos. Los pasos de física conservan siempre el tiempo real.
// Usar divisores enteros evita alternar intervalos cortos y largos (por
// ejemplo 45 FPS en una pantalla de 90 Hz cuando no se sostienen los 90).
const rates = [24, 25, 30, 40, 48, 50, 60, 72, 75, 80, 90, 96, 100, 120, 144, 165, 180, 240];
function identify(hz) {
  const match = rates.find((x) => Math.abs(x - hz) < x * 0.016);
  return match || Math.round(hz);
}

export class FramePacer {
  constructor(mode) {
    this.refresh = 60;
    this.previous = this.count = this.window = 0;
    this.set(mode);
  }
  set(mode) {
    this.mode = ['30', '60', 'nativa'].includes(String(mode)) ? String(mode) : 'auto';
    this.cap = this.mode === 'nativa' ? Infinity : this.mode === '30' ? 30 : 60;
    this.ceiling = this.cap;
    this.retry = 16;
    this.test = this.active = false;
    this.clear();
    this.choose();
  }
  clear() {
    this.last = this.low = this.steady = 0;
    this.elapsed = this.frames = this.misses = 0;
  }
  observe(now, live) {
    const dt = now - this.previous;
    this.previous = now;
    if (dt < 3.4 || dt > 43 || (this.count && Math.abs((dt * this.count) / this.window - 1) > 0.09)) {
      this.count = this.window = 0;
      return;
    }
    this.window += dt;
    if (++this.count < 24) return;
    const hz = identify((1000 * this.count) / this.window);
    this.count = this.window = 0;
    // Un dibujo pesado puede parecer una pantalla de 30 Hz. Para bajar
    // el refresco nativo exigimos pulsos en reposo. Al subir no hay duda.
    if (hz > this.refresh || (!live && hz >= 24 && hz < this.refresh)) {
      this.refresh = hz;
      this.choose();
    }
  }
  choose() {
    const divisor = Math.max(1, Math.ceil(this.refresh / this.ceiling - 0.015));
    const rate = this.refresh / divisor;
    this.limited = divisor > 1;
    if (rate === this.target) return;
    this.target = rate;
    this.interval = 1000 / rate;
    this.clear();
  }
  sample(ms, budget) {
    this.frames++;
    this.elapsed += ms;
    this.misses += Number(ms > this.interval * 1.24);
    if (this.elapsed < 1100 || this.frames < 10) return;
    const ratio = (this.frames * this.interval) / this.elapsed;
    const misses = this.misses / this.frames;
    this.elapsed = this.frames = this.misses = 0;
    this.low = ratio < 0.87 && misses > 0.13 ? this.low + 1 : 0;
    this.steady = ratio > 0.971 && misses < 0.035 ? this.steady + 1 : 0;
    // Antes de renunciar a 60, dejar ajustar escala, sombras y mallas.
    // Una solicitud de frecuencia nativa también debe superar la prueba.
    const high = this.target > 60;
    if (this.low >= 2 && (high || (this.target > 30 && budget?.level >= 6))) {
      if (this.test) this.retry = Math.min(120, 2 * this.retry);
      this.test = false;
      this.ceiling = high ? 60 : 30;
      this.choose();
    } else if (this.ceiling < this.cap && this.steady >= this.retry) {
      this.ceiling = this.ceiling === 30 ? 60 : this.cap;
      this.test = true;
      this.choose();
    } else if (this.steady >= 7) {
      this.test = false;
    }
  }
  draw(stamp, live, budget) {
    this.observe(stamp, live);
    if (this.active !== live || stamp - this.last > 440 || stamp < this.last) {
      this.active = live;
      this.clear();
    }
    if (!live) return true;
    const delta = stamp - this.last;
    if (this.last && this.limited && delta < this.interval - 350 / this.refresh) return false;
    if (this.last && (this.mode === 'auto' || this.mode === 'nativa')) this.sample(delta, budget);
    this.last = stamp;
    if (budget) {
      budget.paced = true;
      if (budget.target !== this.target) {
        budget.target = this.target;
        budget.reset();
      }
    }
    return true;
  }
}
