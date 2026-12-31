import { clamp, mix, wrap, smooth } from './dem.js';
import { raceTime } from './esqui.js';
import { plain, speed } from './unidades.js';
import { saveScene } from './foto.js';
import { t } from './idioma.js';
import { Take } from './toma.js';
import { Director, together } from './realizacion.js';
import { Vector3 } from 'three';

const $ = (id) => document.getElementById(id);
const titles = ['repeticion.orbita', 'camara.seguimiento', 'camara.primera', 'repeticion.aerea', 'repeticion.cine'];

// Ritmo de «Ver puerta». Frena al llegar al cruce. Si hubo golpe, frena en
// el primer contacto, se queda lento mientras el palo cae y luego acelera.
function gatePace(gate, t) {
  const focus = gate.hit === null ? gate.time : Math.min(gate.time, gate.hit);
  if (t < focus || gate.hit === null) return 0.25 + 0.75 * smooth((focus - t - 0.14) / 0.6);
  return 0.25 + 0.35 * smooth((t - focus - 0.4) / 0.5);
}

export class Replay {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.enabled = new URLSearchParams(location.search).get('repeticion') !== '0';
    const panel = (this.panel = $('replay'));
    this.scrub = $('replayTime');
    this.scrub.oninput = () => this.seek(this.scrub.valueAsNumber);
    panel.addEventListener('pointerdown', (e) => {
      if (e.target !== panel || this.drag) return;
      panel.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, angle: this.angle, level: this.level };
    });
    panel.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d?.id !== e.pointerId) return;
      const dx = e.clientX - d.x,
        dy = e.clientY - d.y;
      if (!d.moved && dx * dx + dy * dy < 16) return;
      d.moved = true;
      this.angle = d.angle - (4.9 * dx) / Math.max(390, app.w);
      this.level = clamp(d.level + (3.1 * dy) / Math.max(365, app.h), -0.43, 1.39);
      if (this.view !== 0) this.camera(0);
      this.manual = true;
      app.dirty = true;
    });
    for (const name of ['pointerup', 'lostpointercapture', 'pointercancel'])
      panel.addEventListener(name, (e) => {
        if (this.drag?.id !== e.pointerId) return;
        if (name === 'pointerup' && !this.drag.moved) this.pause(!this.paused);
        this.drag = null;
      });
  }
  begin(run, party) {
    if (this.enabled && !this.app.day.active && !this.app.mountain.active)
      run.take = new Take(run, party, this.app.company);
  }
  start() {
    const a = this.app;
    const take = a.run?.take;
    if (!take || a.dialog.opened !== 'finish' || !(take.end > take.start)) return;
    this.gate = null;
    this.take = take;
    this.active = true;
    this.rate = 1;
    this.time = take.start;
    this.moments = take.moments();
    // La puerta de la meta, la del consejo o la elegida en «Parciales», es un
    // momento más: primero si se falló y al final si se pasó.
    const pick = Number($('practiceGate')?.value ?? NaN);
    const studied = Number.isInteger(pick) && take.gate(pick, a.run);
    if (studied) {
      const moment = { kind: t('carrera.puerta', { n: pick + 1 }), gate: pick, time: studied.time };
      if (studied.ok) this.moments.push(moment);
      else this.moments.unshift(moment);
    }
    this.moment = this.moments[0];
    this.nextMoment = 0;
    this.highlight = false;
    $('replayMoment').hidden = !this.moment;
    $('replayTrain').hidden = true;
    $('replayMeasure').setAttribute('hidden', '');
    if (this.moment) this.labelMoment();
    this.state = { ...a.state, guide: 0, company: null, seconds: 0 };
    this.cut = true;
    this.manual = false;
    this.angle = 2.58;
    this.level = 0.12;
    this.scrub.min = take.start;
    this.scrub.max = take.end;
    $('replayName').textContent = a.course.def.name;
    $('replayLabel').textContent = t(take.first ? 'repeticion.ultimos' : 'repeticion.titulo');
    $('replaySave').hidden = !!a.data.frame;
    $('replayRate').textContent = '1×';
    this.camera(a.stable ? 1 : 0);
    this.pause(false);
    this.scroll = a.dialog.panel.scrollTop;
    a.dialog.hide();
    a.input.reset();
    a.sports.clear();
    a.sports.reset();
    a.stage.classList.add('reviewing');
    this.panel.hidden = false;
    $('replayPlay').focus({ preventScroll: true });
    a.lastFrame = performance.now();
  }
  // La vista aérea de una puerta, a cámara lenta y con su «Practicar». El
  // botón de momentos sigue a la vista y lleva al siguiente.
  study(index) {
    const gate = this.take.gate(index, this.app.run);
    if (!gate) return;
    this.endHighlight();
    this.duo = false;
    this.gate = gate;
    this.time = gate.from;
    this.cut = true;
    $('replayMoment').hidden = this.moments.length < 2;
    $('replayTrain').hidden = false;
    $('replayName').textContent = gate.cue;
    $('replayLabel').textContent = t(gate.ok ? 'repeticion.puertaPaso' : 'meta.puertaFallo', { n: index + 1 });
    $('replayRate').textContent = 'Auto';
    this.camera(3);
  }
  leave() {
    if (!this.active) return;
    const a = this.app;
    this.pause(true);
    this.take = this.state = this.drag = this.moment = this.gate = this.director = null;
    this.moments = null;
    this.active = false;
    this.panel.hidden = true;
    a.stage.classList.remove('reviewing');
    a.sports.reset();
    a.resort.skiers.arrivals.follow(a.run);
    a.resetCamera = true;
    a.dialog.show('finish');
    a.dialog.panel.scrollTop = this.scroll;
    a.dialog.panel.querySelector('[data-action="review"]')?.focus({ preventScroll: true });
    a.lastFrame = performance.now();
    a.dirty = true;
  }
  labelMoment() {
    const button = $('replayMoment');
    const next = this.moments[this.nextMoment];
    const total = this.moments.length;
    button.querySelector('span').textContent = next.kind;
    button.querySelector('small').textContent = total > 1 ? this.nextMoment + 1 + '/' + total : '';
    const about = { momento: next.kind, tiempo: raceTime(next.time), n: this.nextMoment + 1, total };
    button.title = t('repeticion.lentaEn', about);
    button.setAttribute('aria-label', t('repeticion.lentaPuesto', about));
  }
  camera(n) {
    this.view = n;
    this.cut = true;
    this.manual = this.duo = false;
    if (n === 4) {
      const { course, run } = this.app;
      this.director ??= new Director(this.app);
      this.director.start({ index: course.def.id % 4, route: { key: course.def.slug } }, run);
    }
    $('replayView').textContent = t(titles[n]);
    this.app.dirty = true;
  }
  pause(paused = true) {
    this.paused = paused;
    if (!paused && !this.highlight) this.duo = false;
    const a = this.app;
    if (paused) a.audio.update(null);
    else if (this.gate && this.time >= this.gate.end) {
      this.time = this.gate.from;
      this.cut = true;
    } else if (this.time >= this.take.end) {
      this.endHighlight();
      this.time = this.take.start;
      this.cut = true;
    }
    const button = $('replayPlay');
    button.innerHTML = a.data.icons[paused ? 'Play' : 'Pause'];
    button.setAttribute('aria-label', t(paused ? 'repeticion.reproducir' : 'repeticion.pausar'));
    a.lastFrame = performance.now();
    a.dirty = true;
  }
  seek(t) {
    this.duo = false;
    this.endHighlight();
    this.endGate();
    this.pause();
    this.time = clamp(t, this.take.start, this.take.end);
    this.cut = true;
  }
  endHighlight() {
    if (!this.highlight) return;
    this.highlight = false;
    $('replayRate').textContent = plain(this.rate) + '×';
    $('replayLabel').textContent = t(this.take.first ? 'repeticion.ultimos' : 'repeticion.titulo');
  }
  endGate() {
    if (!this.gate) return;
    this.gate = null;
    $('replayMeasure').setAttribute('hidden', '');
    $('replayTrain').hidden = true;
    $('replayMoment').hidden = !this.moment;
    $('replayName').textContent = this.app.course.def.name;
    $('replayLabel').textContent = t(this.take.first ? 'repeticion.ultimos' : 'repeticion.titulo');
    $('replayRate').textContent = '1×';
  }
  key(e) {
    if (e.code === 'Escape') this.leave();
    else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') this.pause(!this.paused);
    else if (e.code === 'KeyC') this.action('replayView');
    else if (e.code === 'ArrowRight') this.seek(this.time + 1);
    else if (e.code === 'ArrowLeft') this.seek(this.time - 1);
    else return;
    e.preventDefault();
  }
  action(name) {
    if (name === 'dismiss' || name === 'replayBack') return this.leave();
    if (name === 'replayView') return this.camera((this.view + 1) % titles.length);
    if (name === 'replayPlay') return this.pause(!this.paused);
    if (name === 'replayTrain' && this.gate) {
      const gate = String(this.gate.index);
      this.leave();
      return this.app.action('practice', { dataset: { gate } });
    }
    if (name === 'replayMoment' && this.moment) {
      this.moment = this.moments[this.nextMoment];
      this.nextMoment = (this.nextMoment + 1) % this.moments.length;
      this.labelMoment();
      if (this.moment.gate !== undefined) {
        this.study(this.moment.gate);
        return this.pause(false);
      }
      this.endGate();
      this.time = this.moment.from;
      this.highlight = true;
      this.camera(this.app.stable ? 1 : 0);
      this.duo = this.view === 0 && this.moment.person !== undefined;
      $('replayLabel').textContent = t('repeticion.lenta', { momento: this.moment.kind });
      $('replayRate').textContent = 'Auto';
      this.pause(false);
    }
    if (name === 'replayRate') {
      this.duo = false;
      this.endHighlight();
      this.endGate();
      this.rate = this.rate === 1 ? 0.5 : this.rate === 0.5 ? 0.25 : 1;
      $('replayRate').textContent = plain(this.rate) + '×';
    }
    if (name === 'replaySave' && !this.app.data.frame) {
      this.pause();
      this.frame(0);
      const a = this.app;
      saveScene(a, a.course.def.slug, () => a.render.render(a.rig.cam, this.state));
    }
  }
  compose(s, dt, reset) {
    const a = this.app,
      r = a.rig;
    if (this.view === 4) {
      if (reset) this.director.clear();
      this.director.ski(s, s.course, dt, false);
      return;
    }
    if (this.view === 1 || this.view === 2) {
      r.ski(s, dt, this.view === 1, reset, a.stable);
      return;
    }
    // El travelling sigue la dirección media del esquiador, no cada
    // cambio de canto. La inclinación del terreno limita la altura mínima.
    const overhead = this.view === 3;
    if (overhead && this.gate) {
      const m = this.gate;
      // Fijar el rumbo local de la pista. Encuadrar ambos postes y el
      // punto de cruce, incluso si se falló por el exterior en vertical.
      const outside = m.gap - clamp(m.gap, -m.radius, m.radius);
      const radius = m.radius + Math.abs(outside) * 0.5 + 1.25;
      const distance = Math.max(10, 2.67 * radius * Math.max(0.64, a.h / a.w));
      const lead = smooth(1 - (m.time - this.time) / 1.3);
      const shift = lead * (outside * 0.5 - m.gap);
      const dx = shift * Math.cos(m.yaw),
        dz = shift * Math.sin(m.yaw);
      // Tras un golpe la cámara se queda en la puerta y deja ir al esquiador.
      const hold = m.end > m.time ? smooth((this.time - m.time) / 0.6) : 0;
      const x = mix(s.x, m.cross.x, hold),
        y = mix(s.y, m.cross.y, hold),
        z = mix(s.z, m.cross.z, hold);
      r.p.set(
        x + dx - distance * 0.39 * Math.sin(m.yaw),
        y + distance * 0.92,
        z + dz + distance * 0.39 * Math.cos(m.yaw)
      );
      r.yaw = m.yaw;
      r.pitch = -1.17;
      r.orient(49);
      return;
    }
    if (this.duo && !this.manual && s.company) {
      const other = this.take.cast.sampleInto(this.time, this.moment.person, (this.other ??= {}));
      if (other) {
        together(a, s, other, this.moment, this.time);
        this.heading = s.yaw;
        this.angle = wrap(r.yaw - s.yaw);
        this.level = clamp(-r.pitch, -0.43, 1.39);
        return;
      }
    }
    if (!this.manual) {
      const orbit = a.stable ? 0 : Math.sin(s.clock * 0.34);
      if (!overhead && this.highlight && !a.stable) {
        const m = this.moment;
        const t = smooth((this.time - m.from) / (m.to - m.from));
        this.angle = m.side * (2.45 - 1.42 * t);
        this.level = 0.16 - 0.09 * Math.sin(Math.PI * t);
      } else {
        this.angle = overhead ? 0.34 : 2.55 + 0.53 * orbit;
        this.level = overhead ? 1.06 : 0.147 + 0.078 * orbit;
      }
    }
    this.heading = reset ? s.yaw : this.heading + wrap(s.yaw - this.heading) * (1 - Math.exp(-4.8 * dt));
    const yaw = this.heading + this.angle;
    const distance = overhead ? 18 : 5.35 * Math.max(1, (0.617 * a.h) / a.w);
    const across = distance * Math.cos(this.level);
    const x = s.x - across * Math.sin(yaw);
    const z = s.z + across * Math.cos(yaw);
    const target = s.y + 0.89 - 0.19 * s.crouch;
    const floor = Math.max(s.snow.height(x, z), a.dem.get(x, z));
    const y = Math.max(floor + 0.41, target + distance * Math.sin(this.level));
    r.p.set(x, y, z);
    r.yaw = yaw;
    r.pitch = Math.atan2(target - y, across);
    r.orient(overhead ? 49 : 43);
  }
  measureGate() {
    const layer = $('replayMeasure');
    const gate = this.gate;
    if (this.view !== 3 || gate.time - this.time > 0.85) {
      layer.setAttribute('hidden', '');
      return;
    }
    const rig = this.app.rig;
    const project = (p) => rig.project(p.x, p.y + 0.14, p.z);
    const l = project(gate.left),
      r = project(gate.right),
      p = project(gate.cross);
    if (!l || !r || !p) {
      layer.setAttribute('hidden', '');
      return;
    }
    const line = (a, b) => 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y;
    const [range, loss, outline, ring, label] = layer.children;
    layer.removeAttribute('hidden');
    const size = this.sizeMeasure(layer, rig);
    range.setAttribute('d', line(l, r));
    const pole = gate.gap < 0 ? l : r;
    loss.setAttribute('d', gate.ok ? '' : line(pole, p));
    for (const outlineOrRing of [outline, ring]) {
      outlineOrRing.setAttribute('cx', p.x);
      outlineOrRing.setAttribute('cy', p.y);
    }
    ring.setAttribute('stroke', gate.ok ? '#0c8877' : '#f25322');
    const text = gate.ok ? '' : gate.meters;
    if (label.textContent !== text) label.textContent = text;
    if (gate.ok) return;
    // La distancia perdida, junto a su tramo y del lado por el que se llega:
    // al otro lado cuelga la lona y sigue el esquiador tras el cruce.
    const length = Math.hypot(r.x - l.x, r.y - l.y) || 1;
    let nx = (l.y - r.y) / length,
      ny = (r.x - l.x) / length;
    const up = project(gate.uphill);
    if (up ? (up.x - p.x) * nx + (up.y - p.y) * ny < 0 : ny < 0) [nx, ny] = [-nx, -ny];
    const away = size.ring + size.font * 0.75;
    const half = (size.font * gate.meters.length * 0.5) / 2 + size.font * 0.2;
    const x = clamp((pole.x + p.x) / 2 + nx * away, half, rig.w - half);
    const y = clamp((pole.y + p.y) / 2 + ny * away, size.font, rig.h - size.font);
    label.setAttribute('x', x);
    label.setAttribute('y', y);
  }
  // En un teléfono el aro de 9 px se perdía. Las marcas crecen con el lado
  // corto de la vista y nunca quedan por debajo de lo que ya había.
  sizeMeasure(layer, { w, h }) {
    const u = 0.013 * Math.min(w, h);
    if (this.measureSize?.u === u) return this.measureSize;
    const [range, loss, outline, ring, label] = layer.children;
    const size = { u, ring: Math.max(13, 2.4 * u), stroke: Math.max(3.5, 0.5 * u), font: Math.max(24, 3.8 * u) };
    const dash = Math.max(2.5, 0.32 * u);
    range.setAttribute('stroke-width', dash);
    range.setAttribute('stroke-dasharray', 2.4 * dash + ' ' + 2.4 * dash);
    loss.setAttribute('stroke-width', Math.max(5, 0.8 * u));
    for (const outlineOrRing of [outline, ring]) outlineOrRing.setAttribute('r', size.ring);
    ring.setAttribute('stroke-width', size.stroke);
    outline.setAttribute('stroke-width', size.stroke + Math.max(2, 0.3 * u));
    label.setAttribute('font-size', size.font);
    label.setAttribute('stroke-width', size.font * 0.22);
    return (this.measureSize = size);
  }
  rebuild(recovered) {
    // Recuperar sólo los 2,7 s de huellas visibles. Las posiciones de
    // las botas y los ángulos ya están en la toma. No repetir la física.
    const a = this.app,
      sports = a.sports;
    sports.reset();
    const pair = () => [new Vector3(), new Vector3()];
    const actor = (this.supports ??= { tails: pair(), tips: pair() });
    for (let i = 54; i > 0; i--) {
      const t = this.time - i * 0.05;
      if (t < this.take.start) continue;
      const p = this.take.sample(t);
      if (p.recovered !== recovered) continue;
      for (let j = 0; j < 2; j++) {
        const k = j ? p.right : p.left;
        for (const [end, reach] of [
          [actor.tails[j], -0.8],
          [actor.tips[j], 0.96],
        ]) {
          const length = reach / Math.hypot(1, k.rise);
          const x = k.x + length * Math.sin(k.yaw),
            z = k.z - length * Math.cos(k.yaw);
          end.set(x, p.snow.height(x, z) + 0.014, z);
        }
      }
      sports.tracks.update(p, actor, false);
      // La cortina de escritorio tarda más en posarse que el polvo ligero.
      if (i <= (sports.plume?.active ? 34 : 14)) sports.dust(p, 0.05, actor.tails, actor.tips);
    }
    this.take.sample(this.time);
  }
  frame(elapsed) {
    const a = this.app;
    if (this.paused && !a.dirty) return;
    const previous = this.time;
    const end = this.gate?.end ?? (this.highlight ? this.moment.to : this.take.end);
    if (!this.paused) {
      const speed = this.gate
        ? gatePace(this.gate, this.time)
        : this.highlight
          ? 0.25 + 0.75 * smooth((Math.abs(this.time - this.moment.time) - 0.15) / 0.55)
          : this.rate;
      this.time = Math.min(end, this.time + Math.min(elapsed, 0.13) * speed);
      if (this.time >= end) {
        if (this.highlight && !this.duo && !this.manual && this.view === 0) this.manual = true;
        this.endHighlight();
        this.pause();
      }
    }
    const s = this.take.sample(this.time);
    const cut = this.cut || this.recovered !== s.recovered;
    if (cut) this.rebuild(s.recovered);
    this.recovered = s.recovered;
    const dt = cut ? 0 : this.time - previous;
    this.compose(s, dt, cut);
    if (this.gate) this.measureGate();
    const state = this.state;
    state.company = s.company ? this.take.cast : null;
    state.seconds = this.time;
    // Los del telesilla se apartan de quien baja en la repetición.
    a.resort.skiers.arrivals.follow(s);
    state.cut = cut || (this.view === 4 && this.director.cut);
    const external = this.view === 4 ? this.director.key !== 'ojos' : this.view !== 2;
    a.sports.render(s, null, external, dt, false, external && !this.gate);
    if (dt > 0) a.render.tune?.(elapsed, false);
    a.resort.prepare(a.rig.cam, state);
    a.render.render(a.rig.cam, state);
    if (!this.paused) a.audio.update(s, a.resort.trails, state.company ? a.resort.skiers.traffic : null);
    this.scrub.value = this.time;
    this.scrub.style.setProperty('--pos', (this.time - this.take.start) / (this.take.end - this.take.start));
    $('replayClock').textContent = raceTime(this.time);
    $('replaySpeed').textContent = speed(s.speed);
    this.cut = false;
    a.dirty = false;
  }
}
