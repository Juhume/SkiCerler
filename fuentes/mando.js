import { clamp, smooth } from './dem.js';

const idle = { steer: 0, tuck: 0, brake: 0, jump: false };
function axis(value, dead) {
  const v = clamp((Math.abs(value) - dead) / (1 - dead), 0, 1);
  return Math.sign(value) * v * (0.6 + 0.4 * v);
}

function cancelCharge(run) {
  if (!run?.wasHeld || run.completed) return;
  run.wasHeld = false;
  run.charge = 0;
}

// Los eventos de teclado y de puntero llevan hora. Un toque breve no se
// pierde si empieza y termina entre dos cuadros, incluso en la ruta de CPU.
export class RideInput {
  constructor(app) {
    this.app = app;
    this.keyboard = new Set();
    this.pause = false;
    this.camera = false;
    this.nextBuzz = 0;
    this.reset();
  }
  reset() {
    cancelCharge(this.app.run);
    this.drag = null;
    this.look = null;
    this.pan = this.tilt = 0;
    this.chairKeys = null;
    this.leftBumper = this.rightBumper = false;
    this.events = [];
    this.held = idle;
    this.pad = idle;
    this.active = false;
    this.padIndex = -1;
    this.keyboard.clear();
    this.app.keys.clear();
    for (const b of this.app.pressed.values()) b.classList.remove('down');
    this.app.pressed.clear();
  }
  capture(event, cancelJump = false) {
    const a = this.app;
    const tour = a.journey;
    const skiing = tour?.active && tour.run && !tour.paused && !tour.ui.opened;
    if ((a.view !== 'race' && !skiing) || a.dialog.opened) return;
    const k = a.keys,
      down = (x, y) => k.has(x) || k.has(y);
    const fine = down('ShiftLeft', 'ShiftRight');
    const horizontal = +down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA');
    const drive = this.drag?.power || 0;
    const state = {
      steer: horizontal ? horizontal * (fine ? 0.41 : 1) : this.drag?.angle || 0,
      digital: !!horizontal && !fine,
      brake: down('ArrowDown', 'KeyS') ? (fine ? 0.45 : 1) : Math.max(0, -drive),
      tuck: down('ArrowUp', 'KeyW') ? 1 : Math.max(0, drive),
      jump: k.has('Space'),
    };
    const now = performance.now(),
      at = event.timeStamp;
    this.events.push({ time: at > 0 && at <= now + 3 ? at : now, state, cancelJump });
  }
  begin(canvas, event, p) {
    if (event.button !== 0 || this.app.dialog.opened) return;
    // El primer dedo conserva siempre su función hasta soltarlo. Un segundo
    // sobre la nieve mira alrededor sin añadir eventos a la simulación.
    const a = this.app;
    if (
      event.pointerType === 'touch' &&
      a.view === 'race' &&
      (this.drag || a.keys.has('ArrowLeft') || a.keys.has('ArrowRight'))
    ) {
      if (this.look) return;
      canvas.setPointerCapture(event.pointerId);
      this.look = { id: event.pointerId, x: p.x, y: p.y, pan: this.pan, tilt: this.tilt };
      return;
    }
    if (this.drag) return;
    canvas.setPointerCapture(event.pointerId);
    this.drag = {
      id: event.pointerId,
      x: p.x,
      y: p.y,
      angle: 0,
      power: 0,
      r: clamp(this.app.w * 0.14, 62, 132),
      response: event.pointerType === 'touch' ? a.response : 'normal',
    };
  }
  move(event, p) {
    if (this.look?.id === event.pointerId) {
      const { x, y, pan, tilt } = this.look;
      const scale = 2.4 / Math.max(320, Math.min(this.app.w, this.app.h));
      this.pan = clamp(pan + (p.x - x) * scale, -1.32, 1.32);
      this.tilt = clamp(tilt + (p.y - y) * scale, -0.61, 0.83);
      return;
    }
    const d = this.drag;
    if (!d || event.pointerId !== d.id) return;
    // Variar la curva sin cambiar la zona muerta ni el desplazamiento
    // máximo. El eje vertical conserva el freno y el impulso habituales.
    const turn = axis((p.x - d.x) / d.r, 0.04);
    const extra = d.response === 'suave' ? -0.5 : d.response === 'rapida' ? 0.6 : 0;
    d.angle = turn * (1 + extra * (1 - Math.abs(turn)));
    d.power = axis((d.y - p.y) / d.r, 0.23);
    this.capture(event);
  }
  end(event) {
    if (this.look?.id === event.pointerId) {
      this.look = null;
      if (event.type !== 'pointerup') this.pan = this.tilt = 0;
      return;
    }
    if (this.drag?.id !== event.pointerId) return;
    this.drag = null;
    this.capture(event);
  }
  glance(camera, dt) {
    if (!this.pan && !this.tilt) return;
    if (!this.look) {
      const decay = Math.exp(-13 * dt);
      this.pan *= decay;
      this.tilt *= decay;
      if (Math.abs(this.pan) + Math.abs(this.tilt) < 0.0002) {
        this.pan = this.tilt = 0;
        return;
      }
    }
    // Aplicar al final de la pose para conservar la amortiguación original
    // de la cabeza y la dirección de los esquís en la siguiente actualización.
    camera.rotation.y += this.pan;
    camera.rotation.x = clamp(camera.rotation.x + this.tilt, -1.48, 1.45);
    camera.updateMatrixWorld(true);
  }
  poll() {
    const a = this.app;
    const tour = a.journey?.active ? a.journey : null;
    const chair = a.view === 'day' && !!a.day?.ride;
    if (
      this.blocked ||
      (a.view !== 'race' && !tour && !chair) ||
      tour?.ui.opened ||
      (!chair && a.run?.completed)
    )
      return;
    let list;
    try {
      list = navigator.getGamepads?.();
    } catch {
      this.blocked = true;
    }
    let pad, steer, brake, tuck, jump, pause, camera, leftBumper, rightBumper, back, end;
    let otherPause = false;
    // El primer mando que actúa conserva el control incluso al centrar
    // la palanca. Si desaparece, pausar antes de aceptar otro mando.
    for (let i = 0; i < (list?.length ?? 0); i++) {
      const entry = list[i];
      if (entry?.mapping !== 'standard' || entry.connected === false) continue;
      const index = entry.index ?? i;
      if (this.active && index !== this.padIndex) {
        otherPause ||= !!entry.buttons[9]?.pressed;
        continue;
      }
      pad = entry;
      const buttons = pad.buttons;
      steer = axis(pad.axes[0] || 0, 0.115);
      brake = axis(clamp(buttons[6]?.value || 0, 0, 1), 0.04);
      tuck = axis(clamp(buttons[7]?.value || 0, 0, 1), 0.04);
      jump = !!buttons[0]?.pressed;
      pause = !!buttons[9]?.pressed;
      camera = !!buttons[2]?.pressed;
      leftBumper = !!buttons[4]?.pressed;
      rightBumper = !!buttons[5]?.pressed;
      back = chair && !!buttons[1]?.pressed;
      end = chair && !!buttons[3]?.pressed;
      const action =
        pause ||
        camera ||
        back ||
        end ||
        ((a.day?.active || a.mountain?.active) && (leftBumper || rightBumper));
      if (this.active || steer || brake || tuck || jump || action) {
        this.active = true;
        this.padIndex = index;
        break;
      }
    }
    if (!pad) {
      if (this.active && !a.dialog.opened && !tour?.paused) {
        if (!chair) a.action('pause');
        else if (!a.day.paused) a.action('chairPause');
      }
      this.chairKeys = null;
      this.active = false;
      this.padIndex = -1;
      // Menú ya pulsado en otro mando no debe reanudar al siguiente sondeo.
      this.pause = otherPause;
      this.camera = false;
      this.leftBumper = this.rightBumper = false;
      this.pad = idle;
      this.actuator = null;
      return;
    }
    if (chair) {
      // El botón de embarque puede seguir pulsado al sentarse. Esperar una
      // nueva pulsación, también al conectar el mando a mitad de la subida.
      const keys = +pause | (+camera << 1) | (+rightBumper << 2) | (+back << 3) | (+end << 4);
      const press = this.chairKeys === null ? 0 : keys & ~this.chairKeys;
      this.chairKeys = keys;
      this.pause = pause;
      this.camera = camera;
      if (press & 1) a.action('chairPause');
      else if (press & 2) a.action('chairCamera');
      else if (press & 4) a.action('chairSpeed');
      else if (press & 8) a.action('chairBack');
      else if (press & 16) a.action('chairEnd');
      return;
    }
    this.pad = steer || brake || tuck || jump ? { steer, brake, tuck, jump, digital: false } : idle;
    this.actuator = pad.vibrationActuator;
    if (pause && !this.pause) {
      if (a.dialog.opened === 'pause') a.action('resume');
      else if (!a.dialog.opened) a.action('pause');
    }
    if (!a.dialog.opened && camera && !this.camera) a.action('camera');
    if (a.day?.active && !a.dialog.opened) {
      if (leftBumper && !this.leftBumper) a.day.turn(0);
      if (rightBumper && !this.rightBumper) a.day.turn(1);
    } else if (a.mountain?.active && !a.dialog.opened && !pause) {
      if (leftBumper && !this.leftBumper) a.mountain.boardOption(0);
      else if (rightBumper && !this.rightBumper) a.mountain.boardOption(1);
    }
    this.leftBumper = leftBumper;
    this.rightBumper = rightBumper;
    this.pause = pause;
    this.camera = camera;
  }
  buzz(amount, impact = false, brief = false) {
    if (impact && amount >= 0.2) this.pulse(12 + Math.round(23 * clamp(amount, 0, 1)));
    if (!this.active || !this.app.vibration || !this.actuator?.playEffect || amount < 0.2) return;
    const now = performance.now();
    if (!impact && now < this.nextBuzz) return;
    this.nextBuzz = now + (impact ? 200 : 96);
    try {
      const intensity = clamp(amount, 0, 1);
      const pending = this.actuator.playEffect('dual-rumble', {
        duration: impact ? 115 : brief ? 36 : 62,
        strongMagnitude: intensity * (impact ? 0.63 : 0.06),
        weakMagnitude: intensity * (impact ? 0.28 : 0.22),
      });
      pending?.catch(() => {});
    } catch {
      this.actuator = null;
    }
  }
  // El teléfono sólo avisa de acontecimientos puntuales. Los dos motores
  // de un mando sí pueden reproducir el derrape sostenido de los cantos.
  pulse(ms) {
    if (!this.app.haptic || !this.app.touch || this.active || document.hidden) return;
    const now = performance.now();
    if (now < this.nextPulse) return;
    this.nextPulse = now + 220;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Puede estar bloqueado en una vista embebida.
      this.nextPulse = Infinity;
    }
  }
  current() {
    const h = this.held,
      g = this.pad;
    if (g === idle) return h;
    if (h === idle) return g;
    return {
      steer: h.steer || g.steer,
      digital: !!h.digital,
      tuck: Math.max(h.tuck, g.tuck),
      brake: Math.max(h.brake, g.brake),
      jump: h.jump || g.jump,
    };
  }
  advance(s, dt, end) {
    let cursor = end - 1000 * dt;
    while (this.events.length && this.events[0].time <= end) {
      const { time, state, cancelJump } = this.events.shift();
      globalThis.cerlerObserva?.input(time);
      if (time > cursor) {
        s.advance((time - cursor) / 1000, this.current());
        cursor = time;
      }
      this.held = state;
      // Si el sistema interrumpe el gesto, descartar la carga en ese
      // instante salvo que otra entrada siga manteniendo el salto.
      if (cancelJump && !state.jump && !this.pad.jump) cancelCharge(s);
    }
    if (end > cursor) s.advance((end - cursor) / 1000, this.current());
    if (this.active && this.app.vibration && !s.completed && !s.airborne && s.speed > 4) {
      // Pulso de presión sobre una compresión de la ladera. La velocidad
      // escala el golpe, pero por sí sola no produce vibración constante.
      const skid = s.skid * Math.min(s.load, 1.3);
      const compression = Math.max(0, s.load - 1.08);
      const bend = Math.max(Math.abs(s.left.bump), Math.abs(s.right.bump)) - 0.012;
      const surface = Math.min(
        0.54,
        (0.58 * compression + 4 * Math.max(0, bend)) * smooth((s.speed - 8) / 15) * s.condition.tone
      );
      this.buzz(Math.max(skid, surface), false, surface > skid);
    }
  }
}
