import { clamp, mix } from './dem.js';
import { t as say } from './idioma.js';
import { degrees, roughLength, span } from './unidades.js';

// Las muestras de los cuatro CSV conservan la distancia sobre el relieve,
// la distancia en planta a lo largo del eje y la cota, en centímetros.
export class CourseProfile {
  constructor(profile) {
    this.rows = profile.samples;
    this.length = this.rows.at(-1)[0] / 100;
    this.top = this.bottom = this.rows[0][2];
    for (const [, , h] of this.rows) {
      this.top = Math.max(this.top, h);
      this.bottom = Math.min(this.bottom, h);
    }
    this.peak = profile.peak;
    this.middle = this.at(profile.where + 25, 1).distance;
  }
  at(meters, column = 0) {
    const rows = this.rows;
    let a = 0,
      b = rows.length - 1;
    const target = 100 * meters;
    while (b - a > 1) {
      const i = (a + b) >> 1;
      if (rows[i][column] < target) a = i;
      else b = i;
    }
    const p = rows[a],
      q = rows[b];
    const t = clamp((target - p[column]) / (q[column] - p[column]), 0, 1);
    const value = (i) => mix(p[i], q[i], t) / 100;
    const height = value(2);
    return {
      distance: value(0),
      run: value(1),
      height,
      y: (this.top - height * 100) / Math.max(1, this.top - this.bottom),
    };
  }
  graph(width, height, margin) {
    const points = [];
    for (let x = 0; x <= width; ++x) {
      const y = this.at((this.length * x) / width).y;
      points.push(x + ',' + (margin + y * (height - 2 * margin)).toFixed(2));
    }
    return points.join(' ');
  }
}

export function previewProfile(profile) {
  const shape = new CourseProfile(profile).graph(100, 32, 3);
  return (
    '<svg class="courseProfile" aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none">' +
    '<polygon points="0,32 ' +
    shape +
    ' 100,32" fill="currentColor" opacity=".15"/>' +
    '<polyline points="' +
    shape +
    '" stroke="currentColor" stroke-width="1.7" fill="none" vector-effect="non-scaling-stroke"/></svg>'
  );
}

// Se proyecta el eje de la cartografía. La trazada física de la contrarreloj
// puede separarse de esa línea para cruzar una puerta.
export function pointOnAxis(line, run) {
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1],
      [xx, zz] = line[i];
    const d = Math.hypot(xx - x, zz - z);
    if (run <= d || i === line.length - 1) {
      const t = clamp(run / (d || 1), 0, 1);
      return { x: mix(x, xx, t), z: mix(z, zz, t) };
    }
    run -= d;
  }
}


export class HomeProfile {
  constructor(app) {
    this.app = app;
    const panel = (this.panel = document.querySelector('#homeProfile'));
    const pin = (this.pin = document.createElement('i'));
    pin.id = 'homeSample';
    pin.hidden = true;
    pin.setAttribute('aria-hidden', 'true');
    document.querySelector('#endpoints').append(pin);
    panel.innerHTML =
      '<div class="profileHead"><span class="profileTitle">' +
      say('perfil.titulo') +
      '</span><output class="profileRead" for="homeDistance"></output></div>' +
      '<div class="profileGraph"><svg viewBox="0 0 300 68" preserveAspectRatio="none" aria-hidden="true" overflow="visible">' +
      '<defs><linearGradient id="snowField" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#c1e7f2" stop-opacity=".42"/><stop offset="1" stop-color="#c1e7f2" stop-opacity=".04"/></linearGradient></defs>' +
      '<path d="M0 17H300M0 34H300M0 51H300" stroke="#c1e7f2" opacity=".26" stroke-dasharray="2 4"/>' +
      '<polygon fill="url(#snowField)"/><polyline fill="none" stroke="#f7faf8" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
      '<line y1="0" y2="68" stroke="#ff9262" stroke-width="1.5" vector-effect="non-scaling-stroke"/>' +
      '</svg><i class="profileDot" aria-hidden="true"></i>' +
      '<input id="homeDistance" type="range" min="0" step="1" aria-label="' +
      say('perfil.distancia') +
      '" title="' +
      say('perfil.recorre') +
      '"></div>' +
      '<div class="profileFoot"><span>' +
      say('comun.salida') +
      '</span><span class="profileSlope"></span><span>' +
      say('comun.meta') +
      '</span></div>';
    this.slider = panel.querySelector('input');
    this.dot = panel.querySelector('.profileDot');
    this.line = panel.querySelector('line');
    this.read = panel.querySelector('output');
    const input = this.slider;
    input.oninput = () => this.update(+input.value, true);
    input.onfocus = () => this.update(+input.value, true);
    input.onblur = () => this.hidePin();
    // El control nativo reserva medio tirador a cada lado. Usamos toda la
    // anchura del gráfico para que también se puedan tocar los extremos.
    const seek = (e) => {
      const box = input.getBoundingClientRect();
      if (!box.width) return;
      const f = clamp((e.clientX - box.left) / box.width, 0, 1);
      const value = f === 1 ? +input.max : Math.round(f * this.section.length);
      input.value = value;
      this.update(value, true);
    };
    input.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
      input.setPointerCapture(e.pointerId);
      seek(e);
    };
    input.onpointermove = (e) => {
      if (
        e.isPrimary &&
        (input.hasPointerCapture(e.pointerId) || (e.pointerType === 'mouse' && !e.buttons))
      )
        seek(e);
    };
    input.onpointerleave = () => {
      if (document.activeElement !== input) this.hidePin();
    };
    input.onpointercancel = () => this.hidePin();
  }
  hidePin() {
    this.point = null;
    this.pin.hidden = true;
  }
  select(course, profile) {
    this.hidePin();
    this.axis = course.path;
    const section = (this.section = new CourseProfile(profile));
    const shape = section.graph(300, 68, 6);
    this.panel.querySelector('polygon').setAttribute('points', '0,68 ' + shape + ' 300,68');
    this.panel.querySelector('polyline').setAttribute('points', shape);
    this.panel.querySelector('.profileSlope').textContent = say('perfil.maxima', {
      grados: degrees(section.peak),
      tramo: roughLength(50, ' '),
    });
    this.slider.max = Math.ceil(section.length);
    this.slider.value = Math.round(section.middle);
    this.update(+this.slider.value, false);
  }
  update(d, active) {
    const s = this.section.at(d);
    const x = (300 * s.distance) / this.section.length;
    // El panel cambia de proporción. El cursor queda redondo también en móvil.
    this.dot.style.left = x / 3 + '%';
    this.dot.style.top = ((6 + 56 * s.y) / 68) * 100 + '%';
    this.line.setAttribute('x1', x);
    this.line.setAttribute('x2', x);
    this.read.textContent = say('perfil.lectura', {
      distancia: span(s.distance, true),
      cota: span(s.height, true),
    });
    this.slider.setAttribute(
      'aria-valuetext',
      say('perfil.lecturaVoz', { distancia: span(s.distance), cota: span(s.height) })
    );
    if (!active) return;
    this.point = pointOnAxis(this.axis, s.run);
    this.project();
  }
  project() {
    if (!this.point) return;
    const { x, z } = this.point,
      a = this.app;
    if (this.panel.hidden || a.view !== 'home') return this.hidePin();
    const q = a.rig.project(x, a.dem.base(x, z) + 1, z);
    this.pin.hidden = !q || q.x < 6 || q.x > a.w - 6 || q.y < 6 || q.y > a.h - 6;
    if (!this.pin.hidden) {
      this.pin.style.left = q.x + 'px';
      this.pin.style.top = q.y + 'px';
    }
  }
}
