import { FrameMeter } from './rendimiento.js';
import { clamp } from './dem.js';
import { distance, heightParts, speedParts } from './unidades.js';
import { LIGHTS } from './luz.js';
import { saveScene } from './foto.js';
import { COLORS, LEVEL } from './red.js';
import { locateLeg } from './itinerario.js';
import { t } from './idioma.js';

const $ = (id) => document.getElementById('cine' + id);
const put = (el, text) => {
  if (el.textContent !== String(text)) el.textContent = text;
};
const km = (m) => distance(m, { long: true });
const number = (n) => String(n).padStart(2, '0');
const views = { cine: t('travesia.cine'), seguimiento: t('camara.seguimiento'), ojos: t('camara.primera') };

export class FilmControls {
  constructor(tour) {
    this.tour = tour;
    const a = (this.app = tour.app);
    const panel = (this.panel = document.getElementById('cinema'));
    this.meter = new FrameMeter($('Stats'), a.render, false, a.gpuName);
    const { legs, total } = tour.route;
    const { icons } = a.data;
    const tape = $('Tape');
    const seek = (this.seek = $('Seek'));
    seek.max = Math.round(total);
    if (a.data.frame) $('Start').hidden = true;
    if (!a.render.gpu) $('Quality').querySelector('[value="auto"]').remove();
    $('Day').innerHTML =
      '<option value="-1">' + t('travesia.luzTramo') + '</option>' +
      LIGHTS.map((l) => '<option value="' + l.id + '">' + l.title + '</option>').join('');
    for (const { route, index, start } of legs) {
      const section = document.createElement('button');
      section.dataset.leg = index;
      const icon = route.lift ? icons.CableCar : '<i style="background:' + COLORS[route.level] + '"></i>';
      section.innerHTML =
        '<small>' +
        number(index + 1) +
        '</small>' +
        icon +
        '<span><b>' +
        route.name +
        '</b><small>' +
        (route.lift ? t('comun.telesilla') : LEVEL[route.level]) +
        ' · ' +
        tour.network.stops[route.from] +
        ' → ' +
        tour.network.stops[route.to] +
        '</small></span><em></em>';
      $('Legs').append(section);
      if (index === 0) continue;
      const notch = document.createElement('span');
      notch.style.left = (100 * start) / total + '%';
      tape.append(notch);
    }
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.leg !== undefined) {
        this.close();
        tour.go(+b.dataset.leg);
      } else if (b.dataset.film) this.action(b.dataset.film);
      if (e.detail && !this.opened) a.stage.focus({ preventScroll: true });
    });
    panel.addEventListener('change', (e) => {
      e.stopPropagation();
      const f = e.target;
      if (f === seek) this.commit();
      if (f === $('Day')) tour.light(+f.value);
      if (f === $('Quality')) a.setQuality(f.value);
      if (f === $('Readings')) this.readings(f.value === '1');
      if (f === $('Duration')) {
        tour.whole = !!+f.value;
        this.transport();
      }
    });
    $('Volume').addEventListener('input', () => {
      if (this.music) this.music.volume = +$('Volume').value / 100;
      if (!this.playMusic && +$('Volume').value > 0) this.toggleMusic();
    });
    panel.addEventListener('pointermove', () => this.show());
    panel.addEventListener('focusin', () => this.show());
    seek.addEventListener('pointerdown', () => {
      this.scrubbing = true;
      this.show();
    });
    seek.addEventListener('input', () => {
      this.scrubbing = true;
      this.preview(+seek.value);
    });
    seek.addEventListener('pointermove', (e) => {
      if (this.scrubbing) return;
      const box = seek.getBoundingClientRect();
      this.preview(total * clamp((e.clientX - box.x) / box.width, 0, 1));
    });
    seek.addEventListener('pointerleave', () => {
      if (!this.scrubbing) $('SeekTip').hidden = true;
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
      seek.addEventListener(name, () => {
        this.scrubbing = false;
        $('SeekTip').hidden = true;
        if (name === 'pointerup') a.stage.focus({ preventScroll: true });
      });
  }
  readings(visible) {
    this.meter.toggle(visible);
    $('Readings').value = visible ? '1' : '0';
  }
  // Al entrar, por si en la portada se han cambiado las unidades.
  distances() {
    const { legs, down } = this.tour.route;
    const climbs = legs.filter((l) => l.route.lift).length;
    put(
      $('Overview'),
      t('travesia.resumen', { bajadas: legs.length - climbs, telesillas: climbs, distancia: km(down) })
    );
    for (const { index, length } of legs) put($('Legs').children[index].querySelector('em'), km(length));
  }
  enter() {
    this.panel.hidden = false;
    this.distances();
    this.readings(this.app.showMeter);
    this.scrubbing = false;
    $('Quality').value = this.app.quality;
    this.show(7.4);
  }
  leave() {
    this.close();
    this.panel.hidden = true;
    this.music?.pause();
    this.playMusic = false;
    this.app.stage.classList.remove('cleanFilm');
    clearTimeout(this.waitTimer);
    clearTimeout(this.hintTimer);
    $('Hint').hidden = $('Wait').hidden = true;
  }
  loading(leg) {
    this.meter.reset();
    this.show(5.7);
    this.nextUpdate = 0;
    this.panel.classList.remove('failed');
    $('Wait').hidden = true;
    $('Wait').querySelector('button').hidden = true;
    put($('Wait').querySelector('span'), t('travesia.preparando', { tramo: leg.route.name }));
    clearTimeout(this.waitTimer);
    this.waitTimer = setTimeout(() => {
      $('Wait').hidden = false;
    }, 340);
  }
  error() {
    clearTimeout(this.waitTimer);
    this.panel.classList.add('failed');
    $('Wait').hidden = $('Wait').querySelector('button').hidden = false;
    put($('Wait').querySelector('span'), t('travesia.fallo'));
  }
  caption() {
    clearTimeout(this.waitTimer);
    $('Wait').hidden = true;
    const {
      leg: { index, route },
      route: { legs },
      network,
    } = this.tour;
    const icons = this.app.data.icons;
    put($('From'), network.stops[route.from]);
    put($('To'), network.stops[route.to]);
    $('Kind').innerHTML = route.lift
      ? icons.CableCar
      : '<i style="background:' + COLORS[route.level] + '"></i>';
    put($('List').querySelector('span'), number(index + 1) + ' / ' + legs.length);
    put($('Title'), route.name);
    for (const [i, b] of Array.from($('Legs').children).entries()) {
      if (i === index) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
    // La cota del asiento sólo está disponible tras colocar la silla.
    // La primera imagen refresca la posición incluso si se llega en pausa.
    this.nextUpdate = 0;
  }
  lighting(light) {
    $('Day').value = this.tour.timeOfDay;
    $('Sky').innerHTML = this.app.data.icons[light.icon] + '<span>' + light.time + '</span>';
    $('Sky').title = (this.tour.timeOfDay < 0 ? t('travesia.luzTramo') + ' · ' : '') + light.title + ' · T';
  }
  transport() {
    const tour = this.tour,
      icons = this.app.data.icons;
    this.panel.classList.toggle('steering', !!tour.run && (tour.locked || tour.hold > 0));
    $('Take').hidden = !!tour.ride;
    $('Climb').hidden = !tour.ride || tour.reduced || tour.director.mode !== 'cine';
    $('Duration').disabled = tour.reduced || tour.director.mode !== 'cine';
    $('Duration').value = +tour.whole;
    put($('Climb').querySelector('span'), t(tour.whole ? 'travesia.completo' : 'travesia.planos'));
    $('Take').setAttribute('aria-pressed', String(tour.locked));
    const label = t(tour.locked ? 'travesia.guia' : tour.hold > 0 ? 'travesia.fijar' : 'travesia.control');
    put($('Take').querySelector('span'), label);
    $('Take').title = label + ' · R';
    $('Take').setAttribute('aria-label', label);
    const mode = views[tour.director.mode];
    put($('View').querySelector('span'), mode);
    $('View').setAttribute('aria-label', t('travesia.camara', { camara: mode }));
    const title = t(tour.paused ? 'travesia.reanudar' : 'comun.pausar');
    $('Pause').innerHTML = icons[tour.paused ? 'Play' : 'Pause'];
    $('Pause').setAttribute('aria-label', title);
    $('Pause').title = title + ' · P';
    $('Sound').innerHTML = icons[this.app.audio.enabled ? 'Volume2' : 'VolumeX'];
    $('Sound').setAttribute('aria-pressed', String(this.app.audio.enabled));
    this.syncMusic();
  }
  toggleMusic() {
    if (!this.music) {
      this.music = new Audio(this.app.data.music);
      this.music.loop = true;
    }
    this.playMusic = !this.playMusic;
    if (this.playMusic && !$('Volume').valueAsNumber) $('Volume').value = 42;
    this.music.volume = $('Volume').valueAsNumber / 100;
    this.syncMusic();
    this.hint(this.playMusic ? '♫  Aire de altura' : t('travesia.sinMusica'));
  }
  syncMusic() {
    $('Track').setAttribute('aria-pressed', String(!!this.playMusic));
    if (!this.music) return;
    // Un corte a otro plano no interrumpe el compás de la banda sonora.
    if (this.playMusic && !this.tour.paused && this.tour.active) {
      if (this.music.paused)
        this.music.play().then(() => globalThis.cerlerObserva?.resolve('audio.travesia')).catch((e) => {
          if (e.name === 'AbortError' || !this.tour.active) return;
          globalThis.cerlerObserva?.problem('audio.travesia');
          this.playMusic = false;
          $('Track').setAttribute('aria-pressed', 'false');
          this.hint(t('travesia.falloMusica'));
        });
    } else this.music.pause();
  }
  hint(text) {
    clearTimeout(this.hintTimer);
    put($('Hint'), text);
    $('Hint').hidden = false;
    this.hintTimer = setTimeout(() => {
      $('Hint').hidden = true;
    }, 2200);
  }
  update(now) {
    if (!this.tour.paused) this.meter.update(now);
    if (this.hidden || now < this.nextUpdate) return;
    this.nextUpdate = now + 91;
    const { run, ride, time, director, position, route, leg } = this.tour;
    const high = ride ? director.subject.y : run.y;
    put($('Altitude'), heightParts(high)[0]);
    put($('Speed'), speedParts(ride ? ride.line.speed : run.speed)[0]);
    put($('Position'), km(position) + ' / ' + km(route.total));
    if (!this.scrubbing) {
      this.seek.value = Math.round(position);
      this.seek.setAttribute('aria-valuetext', leg.route.name + ' · ' + km(position));
      $('Tape').style.setProperty('--pos', (position / route.total) * 100 + '%');
    }
  }
  preview(value) {
    this.show();
    const { route } = this.tour;
    const { index } = locateLeg(route, value);
    const tip = $('SeekTip');
    put(tip, route.legs[index].route.name + ' · ' + km(value));
    tip.hidden = false;
    const pct = (100 * value) / route.total + '%';
    const side = tip.offsetWidth * 0.5;
    tip.style.left = 'clamp(' + side + 'px, ' + pct + ', 100% - ' + side + 'px)';
    if (this.scrubbing) $('Tape').style.setProperty('--pos', pct);
  }
  commit() {
    this.scrubbing = false;
    $('SeekTip').hidden = true;
    this.tour.seek(+this.seek.value);
  }
  toggle(name) {
    if (this.opened === name) return this.close();
    this.close();
    this.opened = name;
    this.panel.dataset.sheet = name;
    $('UI').inert = true;
    this.opener = name === 'Index' ? $('List') : $('Settings');
    this.opener.setAttribute('aria-expanded', 'true');
    const panel = $(name);
    panel.hidden = false;
    const selected = panel.querySelector('[aria-current]');
    (selected ?? panel.querySelector('button')).focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'center' });
    this.app.input.reset();
  }
  close() {
    if (!this.opened) return false;
    $(this.opened).hidden = true;
    $('UI').inert = false;
    delete this.panel.dataset.sheet;
    this.opener.setAttribute('aria-expanded', 'false');
    this.opener.focus({ preventScroll: true });
    this.opened = null;
    this.show();
    return true;
  }
  focus(e) {
    this.show();
    const root = this.opened ? $(this.opened) : this.tour.failure ? this.panel : $('UI');
    const buttons = Array.from(root.querySelectorAll('button,input,select')).filter(
      (b) => !b.disabled && b.getClientRects().length
    );
    const i = buttons.indexOf(document.activeElement);
    const n = buttons.length;
    e.preventDefault();
    buttons[i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + n) % n]?.focus();
  }
  show(seconds = 4.15) {
    this.visibleFor = seconds;
    if (this.hidden) {
      this.hidden = false;
      this.nextUpdate = 0;
      this.app.dirty = true;
      this.app.stage.classList.remove('cleanFilm');
    }
  }
  hide() {
    if (this.opened || this.scrubbing) return;
    this.hidden = true;
    this.app.stage.focus({ preventScroll: true });
    this.app.stage.classList.add('cleanFilm');
  }
  idle(dt) {
    if (this.hidden || this.opened || this.tour.paused || this.scrubbing || this.tour.reduced) return;
    // Usar el tiempo de la bajada. La carga de la nieve y los bloqueos
    // al compilar shaders no deben agotar el plazo para tocar los mandos.
    this.visibleFor -= dt;
    if (this.visibleFor <= 0 && !this.panel.contains(document.activeElement)) this.hide();
  }
  save() {
    const a = this.app,
      tour = this.tour;
    if (tour.pending || tour.failure) return;
    const state = { ...tour.state, photo: true, cut: true };
    saveScene(a, t('travesia.archivo', { tramo: tour.leg.route.key }), () => {
      // Al terminar la copia volver a dibujar el tramo a su tamaño real,
      // incluso si el visitante ha detenido el reloj en este encuadre.
      const current = a.render.exportScale ? state : tour.state;
      a.resort.prepare(a.rig.cam, current);
      a.render.render(a.rig.cam, current);
    });
    this.meter.reset();
    a.dirty = true;
    a.lastFrame = performance.now();
  }
  action(name) {
    const t = this.tour,
      a = this.app;
    if (name === 'readings') return this.readings(this.meter.panel.hidden);
    if (name === 'hide') return this.hidden ? this.show() : this.hide();
    this.show();
    switch (name) {
      case 'exit':
        return t.leave();
      case 'close':
        return this.close();
      case 'retry':
        t.paused = false;
        return t.go(t.leg.index);
      case 'options':
        return this.toggle('Options');
      case 'list':
        return this.toggle('Index');
      case 'pause':
        return t.pause();
      case 'prev':
        return t.go(t.leg.index - 1);
      case 'next':
        return t.go(t.leg.index + 1);
      case 'camera':
        return t.camera();
      case 'photo':
        return this.save();
      case 'take':
        return t.control();
      case 'climb':
        t.whole = !t.whole;
        return this.transport();
      case 'recover':
        if (t.run && !t.paused) t.run.recover();
        return;
      case 'light':
        return t.light(t.timeOfDay === LIGHTS.length - 1 ? -1 : t.timeOfDay + 1);
      case 'sound':
        a.action('audio');
        return this.transport();
      case 'music':
        return this.toggleMusic();
    }
  }
}
