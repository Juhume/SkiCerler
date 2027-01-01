import { clamp } from './dem.js';
import { LIGHTS } from './luz.js';
import { MenuPad, moveFocus } from './foco.js';
import { chooseLanguage, t } from './idioma.js';
import { setUnits } from './unidades.js';
const $ = (s) => document.querySelector(s);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export function controls(a) {
  const stage = a.stage,
    canvas = $('#vista'),
    rig = a.rig,
    drag = new Map();
  const local = (e) => {
    const box = stage.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  let previousTap = null;
  a.menuPad = new MenuPad(a);
  // El esquí y la cámara leen la unión de las teclas físicas y los botones
  // pulsados. Soltar un dedo no debe cancelar otro dedo ni el teclado.
  function touched(code) {
    for (const key of a.pressed.values()) if (key.dataset.key === code) return true;
    return false;
  }
  function touchKey(e, key) {
    const previous = a.pressed.get(e.pointerId);
    if (previous === key) return;
    if (key) {
      a.pressed.set(e.pointerId, key);
      a.keys.add(key.dataset.key);
      key.classList.add('down');
    } else a.pressed.delete(e.pointerId);
    if (previous && !touched(previous.dataset.key)) {
      if (!a.input.keyboard.has(previous.dataset.key)) a.keys.delete(previous.dataset.key);
      previous.classList.remove('down');
    }
    const cancelJump = previous?.dataset.key === 'Space' && e.type !== 'pointerup';
    a.input.capture(e, cancelJump);
    a.dirty = true;
  }
  stage.addEventListener('contextmenu', (e) => {
    if (e.target.closest('#vista, [data-key], #stick')) e.preventDefault();
  });
  // El navegador puede enviar el clic sintetizado al diálogo que acaba de
  // aparecer bajo el dedo al cruzar la meta. Los botones de presión ya se
  // gestionan por Pointer Events. Conservar los toques normales del menú.
  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.cancelable && e.target.closest('button[data-key]')) e.preventDefault();
    },
    { passive: false }
  );
  stage.addEventListener('pointerdown', (e) => {
    stage.classList.remove('con-mando');
    if (a.audio?.enabled && a.audio.ctx?.state !== 'running') a.audio.init();
    if (e.pointerType === 'touch' && !a.touch) {
      a.touch = true;
      stage.classList.add('touch');
    }
    if (!e.target.closest('button,input,select,a,[tabindex="0"]')) stage.focus({ preventScroll: true });
    const key = e.target.closest('button[data-key]');
    if (key) {
      e.preventDefault();
      key.setPointerCapture(e.pointerId);
      touchKey(e, key);
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!a.pressed.size) return;
    const key = a.pressed.get(e.pointerId);
    const code = key?.dataset.key;
    if (code !== 'ArrowLeft' && code !== 'ArrowRight') return;
    // La captura sigue en la flecha inicial. Cambiar al entrar en la otra
    // con un único evento, sin soltar el giro al cruzar el hueco.
    const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('button[data-key]');
    const other = code === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
    if (next?.dataset.key === other && next.parentElement === key.parentElement) touchKey(e, next);
  });
  for (const evt of ['pointerup', 'pointercancel', 'lostpointercapture'])
    stage.addEventListener(evt, (e) => touchKey(e));
  canvas.addEventListener('pointerdown', (e) => {
    if (a.journey.active) return a.journey.down(canvas, e, local(e));
    if (a.view === 'race') return a.input.begin(canvas, e, local(e));
    a.hidePop();
    rig.interrupt();
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    drag.set(e.pointerId, {
      ...p,
      origin: p,
      pan: e.button === 2 || e.button === 1 || e.shiftKey,
      ts: performance.now(),
    });
    if (drag.size > 1) for (const d of drag.values()) d.multi = true;
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    // Solo consultar la geometría del escenario si se usan las coordenadas.
    const steering = a.input.drag?.id === e.pointerId;
    if (a.journey.active) {
      if (!steering && a.journey.director.drag?.id !== e.pointerId) return a.journey.ui.show();
      return a.journey.move(e, local(e));
    }
    if (a.view === 'race') {
      if (steering || a.input.look?.id === e.pointerId) a.input.move(e, local(e));
      return;
    }
    const d = drag.get(e.pointerId);
    if (!d && (a.view !== 'explore' || a.watch.active || a.day.ride)) return;
    const p = local(e);
    a.cursor = p;
    if (a.watch.active || a.day.ride) {
      if (a.day.ride) a.day.manual = true;
      else a.watch.manual = true;
    }
    if (!d) {
      a.read(p);
      return;
    }
    const dx = p.x - d.x,
      dy = p.y - d.y;
    if ((a.watch.active && a.watch.ride?.onboard) || a.day.ride?.onboard) {
      rig.yaw -= dx * 0.00424;
      rig.pitch = clamp(rig.pitch + dy * 0.00424, -1.276, 0.969);
    } else if (drag.size === 1) rig.rotate(dx, dy, d.pan);
    else {
      const other = [...drag.values()].find((x) => x !== d);
      const factor = Math.max(2, distance(d, other)) / Math.max(2, distance(p, other));
      if ((a.watch.active && a.watch.ride) || a.day.ride) rig.r = clamp(rig.r * factor, 0.55, 1.9);
      else {
        rig.wheel(Math.log(factor) / 0.00138);
        if (rig.mode === 'orbit') rig.pan(-dx * 0.5, dy * 0.5);
      }
    }
    Object.assign(d, p);
    a.dirty = true;
  });
  const release = (e) => {
    if (a.journey.active) return a.journey.up(e);
    a.input.end(e);
    const d = drag.get(e.pointerId);
    drag.delete(e.pointerId);
    if (!drag.size) canvas.style.cursor = '';
    if (!d || d.multi || a.view === 'race' || a.day.active || a.watch.active || e.type !== 'pointerup')
      return;
    const p = local(e);
    if (distance(d.origin, p) > 7 || performance.now() - d.ts > 450) return;
    if (previousTap && performance.now() - previousTap.ts < 360 && distance(p, previousTap) < 36) {
      const hit = rig.pick(p.x, p.y);
      if (hit && a.dem.inCore(hit.x, hit.z)) {
        if (a.view === 'home') a.explore(false);
        rig.focus(hit.x, hit.z);
        a.placeName(t('lugar.libre'));
        a.dirty = true;
      }
      previousTap = null;
    } else {
      previousTap = { ...p, ts: performance.now() };
      a.read(p, true);
      if (a.view === 'explore' && a.state.paths) {
        const tap = previousTap;
        setTimeout(() => {
          if (previousTap === tap && !a.dialog.opened && a.view === 'explore') a.profiles.nearby(p);
        }, 365);
      }
    }
  };
  for (const evt of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(evt, release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (a.view === 'race') return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      if (a.journey.active) {
        a.journey.director.scale(delta);
        a.dirty = true;
        return;
      }
      if ((a.watch.active && a.watch.ride) || a.day.ride)
        rig.r = clamp(rig.r * Math.exp(delta * 0.00138), 0.55, 1.9);
      else {
        const p = local(e);
        rig.wheel(delta, p.x, p.y);
      }
      a.dirty = true;
    },
    { passive: false }
  );
  const stick = $('#stick');
  const move = (e) => {
    const box = stick.getBoundingClientRect(),
      rx = e.clientX - box.left - box.width * 0.5,
      ry = e.clientY - box.top - box.height * 0.5;
    const r = Math.max(32, Math.hypot(rx, ry));
    a.joy.x = rx / r;
    a.joy.z = -ry / r;
    stick.firstElementChild.style.transform = 'translate(' + a.joy.x * 28 + 'px,' + -a.joy.z * 28 + 'px)';
    a.dirty = true;
  };
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId);
    move(e);
  };
  stick.onpointermove = (e) => {
    if (stick.hasPointerCapture(e.pointerId)) move(e);
  };
  stick.onlostpointercapture = () => {
    a.joy.x = a.joy.z = 0;
    stick.firstElementChild.style.transform = '';
  };
  $('#mapCanvas').onclick = (e) => {
    const loc = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - loc.left) / loc.width) * 8000 - 4000,
      z = ((e.clientY - loc.top) / loc.height) * 6500 - 3250;
    rig.focus(x, z, clamp(rig.r * 0.6, 350, 1800));
    a.placeName(t('lugar.libre'));
    a.dirty = true;
  };
  stage.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (e.target === $('#modal')) {
      a.action('dismiss');
      return;
    }
    if (!b) return;
    const t = b.dataset;
    // El botón acompaña a la acción: «Practicar» y «Repetir» llevan su puerta o su tramo.
    if (t.action) a.action(t.action, b);
    if (t.turn !== undefined) a.day.turn(Number(t.turn));
    if (t.base && a.day.active && !a.day.log.entries.length) a.day.fresh(t.base);
    if (t.route && a.day.active) {
      a.day.select(a.day.network.byKey.get(t.route));
      if (e.detail) a.stage.focus({ preventScroll: true });
    }
    if (t.mode) a.setMode(t.mode);
    if (t.destination) a.dialog.chooseMode(t.destination);
    if (t.circuit) a.selectCourse(Number(t.circuit));
    if (t.place) a.goto(Number(t.place));
    if (t.style) a.setStyle(Number(t.style));
    if (t.session) {
      a.freeSki = t.session === 'free';
      a.saveOptions();
      const { panel } = a.dialog;
      const expanded = panel.querySelector('.prefs')?.open;
      const top = panel.scrollTop;
      a.dialog.show('settings');
      panel.querySelector('.prefs').open = expanded;
      panel.scrollTop = top;
      panel.querySelector('[data-session="' + t.session + '"]').focus({ preventScroll: true });
    }
    if (t.difficulty) a.dialog.choose('difficulty', t.difficulty);
    if (t.snow) a.dialog.choose('snow', t.snow);
    if (t.camera) a.dialog.choose('camera', t.camera);
  });
  stage.addEventListener('change', (e) => {
    if (e.target === a.homeProfile.slider) return;
    if (e.target.matches('[data-light]')) {
      a.setLight(Number(e.target.value));
      return;
    }
    const k = e.target.dataset.toggle,
      v = e.target.checked;
    if (k === 'sound') a.action('audio');
    if (k === 'ghost') a.ghostEnabled = v;
    if (k === 'rival' && a.run?.competition) a.run.competition.visible = v;
    if (k === 'line') a.guide = v;
    if (k === 'stable') {
      a.stable = v;
      a.resetCamera = true;
    }
    if (k === 'technique') a.technique = v;
    if (k === 'company') a.company = v;
    if (k === 'wind') a.options.wind = a.render.windEnabled = v;
    if (k === 'turns') a.showTurns = v;
    if (k === 'telemetry') a.telemetry(v);
    if (k === 'vibration') a.vibration = v;
    if (k === 'steerRight') {
      a.steerRight = v;
      stage.classList.toggle('steer-right', v);
    }
    if (k === 'haptic') {
      a.haptic = v;
      if (v) a.input.pulse(16);
    }
    if (k) a.saveOptions();
    if (e.target.matches('[data-quality]')) {
      a.preferredQuality = null;
      a.setQuality(e.target.value);
      a.saveOptions();
    }
    if (e.target.matches('[data-fps]')) {
      a.pacer.set(e.target.value);
      a.options.fps = a.pacer.mode;
      a.saveOptions();
    }
    if (e.target.matches('[data-response]')) {
      a.response = e.target.value;
      a.saveOptions();
    }
    if (e.target.matches('[data-lang]')) return chooseLanguage(e.target.value);
    if (e.target.matches('[data-units]')) setUnits(e.target.value);
    a.syncLayer();
    a.dirty = true;
  });
  const special = new Set([
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'KeyA',
    'KeyD',
    'KeyS',
    'KeyW',
    'KeyQ',
    'KeyE',
    'ShiftLeft',
    'ShiftRight',
    'Space',
  ]);
  function keydown(e) {
    if (!stage.classList.contains('ready')) return;
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      ((e.target.tagName === 'SELECT' || e.target.type === 'range') &&
        !['Escape', 'Tab', 'KeyT'].includes(e.code) &&
        !(e.target.id === 'openStop' && e.code === 'KeyB') &&
        !(
          e.target === a.homeProfile.slider &&
          ['Enter', 'KeyJ', 'KeyL', 'KeyM', 'KeyB', 'KeyG', 'KeyU', 'Digit1'].includes(e.code)
        ) &&
        !(a.photo.active && e.target.matches('[data-light]') && ['KeyV', 'KeyP'].includes(e.code)))
    )
      return;
    const code = e.code;
    if (a.data.frame && document.activeElement !== stage && !stage.contains(document.activeElement)) return;
    if (a.journey.active) return a.journey.key(e);
    if (a.replay?.active) return a.replay.key(e);
    if (code === 'KeyU' && ((a.view === 'home' && !a.dialog.opened) || a.dialog.opened === 'pause')) {
      e.preventDefault();
      if (!e.repeat) a.action('wardrobe');
      return;
    }
    if (code === 'KeyG' && a.modeBarAvailable && !a.data.frame) {
      e.preventDefault();
      if (!e.repeat) a.action('cine');
      return;
    }
    if (code === 'KeyI' && a.view === 'race' && !a.dialog.opened && !a.photo.active) {
      e.preventDefault();
      if (!e.repeat) {
        a.telemetry(!a.showMeter);
        a.saveOptions();
      }
      return;
    }
    if (code === 'Tab' && (a.dialog.opened || a.photo.active)) {
      const panel = a.photo.active ? a.photo.panel : a.dialog.panel;
      const items = [...panel.querySelectorAll('button,a,input,select,summary,[tabindex="0"]')].filter(
        (el) => !el.disabled && el.getClientRects().length
      );
      const pos = items.indexOf(document.activeElement);
      if (pos < 0 || (e.shiftKey ? pos === 0 : pos === items.length - 1)) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0]?.focus();
      }
      return;
    }
    if (code === 'KeyT' && (!a.dialog.opened || ['pause', 'settings'].includes(a.dialog.opened))) {
      e.preventDefault();
      if (!e.repeat) a.setLight((a.lighting.id + 1) % LIGHTS.length);
      return;
    }
    if (a.photo.active) return a.photo.key(e);
    if (a.watch.active) return a.watch.key(e);
    if ((a.day.active || a.day.ride) && a.day.key(e)) return;
    if (a.mountain.key(e)) return;
    if (code === 'KeyJ' && !a.dialog.opened && !a.day.active && a.view !== 'race') {
      e.preventDefault();
      if (!e.repeat) a.action('day');
      return;
    }
    if (code === 'KeyV' && a.view === 'race' && (!a.dialog.opened || a.dialog.opened === 'pause')) {
      e.preventDefault();
      if (!e.repeat) a.action('photo');
      return;
    }
    if (code === 'Escape') {
      e.preventDefault();
      if (!e.repeat) a.action('dismiss');
      return;
    }
    if (a.dialog.opened) {
      if (code === 'KeyR' && ['pause', 'finish', 'practiceEnd'].includes(a.dialog.opened) && !e.repeat) {
        a.action('restart');
        e.preventDefault();
      }
      if (code === 'KeyP' && a.dialog.opened === 'pause' && !e.repeat) {
        a.action('resume');
        e.preventDefault();
      }
      // El giro del vestuario y la búsqueda de Temporada usan sus flechas.
      const typing = e.target.tagName === 'INPUT' && /Left|Right/.test(code);
      if (!e.defaultPrevented && !typing && moveFocus(a.dialog.panel, code)) {
        stage.classList.remove('con-mando');
        e.preventDefault();
      }
      return;
    }
    if (code === 'KeyL' && a.view === 'home' && !a.dialog.opened) {
      if (!e.repeat) {
        a.freeSki = !a.freeSki;
        a.saveOptions();
        a.message(
          t(a.freeSki ? 'bajada.libre' : 'bajada.crono') +
            ' · ' +
            t(a.mode === 'guia' ? 'ayuda.guia' : 'ayuda.libre')
        );
      }
      e.preventDefault();
      return;
    }
    if (e.target.tagName === 'BUTTON' && (code === 'Space' || code === 'Enter')) return;
    if (special.has(code)) {
      e.preventDefault();
      if (e.repeat && a.view === 'race') return;
      a.input.keyboard.add(code);
      a.keys.add(code);
      if (!e.repeat) a.input.capture(e);
      a.dirty = true;
      return;
    }
    if (e.repeat) return;
    if (code === 'KeyM') {
      a.action('audio');
      return;
    }
    if (a.view === 'race') {
      const act = { KeyC: 'camera', KeyR: 'restart', KeyF: 'recover', KeyP: 'pause' }[code];
      if (act) {
        e.preventDefault();
        a.action(act);
      }
      return;
    }
    if (code === 'Enter' && a.view === 'home') {
      e.preventDefault();
      a.action('play');
      return;
    }
    if (['Digit1', 'Digit2', 'Digit3'].includes(code)) {
      if (a.view === 'home') a.explore(false);
      a.setMode(['orbit', 'fly', 'walk'][Number(code.at(-1)) - 1]);
    }
    if (code === 'KeyH') a.action('reset');
    if (code === 'KeyL' && a.view === 'explore') a.action('layers');
    if (code === 'Equal' || code === 'NumpadAdd') a.action('zoomIn');
    if (code === 'Minus' || code === 'NumpadSubtract') a.action('zoomOut');
  }
  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', (e) => {
    a.input.keyboard.delete(e.code);
    if (!touched(e.code)) a.keys.delete(e.code);
    if (special.has(e.code)) a.input.capture(e);
    a.dirty = true;
  });
  const releaseAll = (a.releaseAll = () => {
    drag.clear();
    previousTap = null;
    canvas.style.cursor = '';
    a.input.reset();
    a.joy.x = a.joy.z = 0;
    if (stick.firstElementChild) stick.firstElementChild.style.transform = '';
  });
  const stop = () => {
    releaseAll();
    if (a.selection) a.selection.play = false;
    if (a.day.ride) a.day.pause(true);
    if (a.journey.active) a.journey.pause(true);
    a.audio?.update(null);
    if (a.replay?.active) return a.replay.pause();
    if (a.view === 'race' && !a.dialog.opened && !a.photo.active) a.action('pause');
  };
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  window.addEventListener('orientationchange', releaseAll);
  function returned() {
    a.lastFrame = performance.now();
    a.render.budget?.reset();
    a.dirty = true;
    a.resize();
  }
  window.addEventListener('pageshow', returned);
  // Atrás dentro de una bajada: ver App.back. Otra # en la misma pestaña,
  // como un enlace con #jornada, se abre igual que una visita nueva, porque
  // la entrada directa sólo se lee al arrancar. El cambio de # también
  // provoca un popstate, que aquí no cuenta como atrás.
  const hash = globalThis.location?.hash;
  window.addEventListener('popstate', (event) => {
    if (location.hash === hash && !event.state?.cerler) a.back();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash !== hash) location.reload();
  });
  if (a.render.gpu) {
    // Algunos móviles desalojan WebGL al cambiar de aplicación. Detener
    // la partida igual que al perder el foco y dejar la reanudación al jugador.
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      a.contextLost = true;
      a.dialog.wardrobe?.suspend();
      stop();
      a.render.suspend();
      a.message(t('fallo.imagen'), 15000);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      a.render.restored();
      a.contextLost = false;
      a.lastFrame = performance.now();
      a.dirty = true;
      a.dialog.wardrobe?.draw();
      a.message('');
      a.preloadStart();
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stop();
      a.audio?.ctx?.suspend().catch(() => {});
    } else returned();
  });
  document.addEventListener('fullscreenchange', () => {
    a.syncFull();
    a.resize();
  });
}
