import { clamp, smooth } from './dem.js';

const idle = { steer: 0, tuck: 0, brake: 0, jump: false };
function axis(value, dead) {
  const v = clamp((Math.abs(value) - dead) / (1 - dead), 0, 1);
  return Math.sign(value) * v * (0.6 + 0.4 * v);
}

// Los eventos de teclado y de puntero llevan hora. Un toque breve no se
// pierde si empieza y termina entre dos cuadros, incluso en la ruta de CPU.
export class RideInput {
  constructor(app) {
    this.app = app;
    this.pause = false;
    this.camera = false;
    this.active = false;
    this.nextBuzz = 0;
    this.reset();
  }
  reset() {
    this.drag = null;
    this.leftBumper = this.rightBumper = false;
    this.events = [];
    this.held = idle;
    this.pad = idle;
    this.app.keys.clear();
    for (const b of this.app.pressed.values()) b.classList.remove('down');
    this.app.pressed.clear();
  }
  capture(event) {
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
      brake: down('ArrowDown', 'KeyS') ? (fine ? 0.45 : 1) : Math.max(0, -drive),
      tuck: down('ArrowUp', 'KeyW') ? 1 : Math.max(0, drive),
      jump: k.has('Space'),
    };
    const now = performance.now(),
      at = event.timeStamp;
    this.events.push({ time: at > 0 && at <= now + 3 ? at : now, state });
  }
  begin(canvas, event, p) {
    if (this.drag || event.button !== 0 || this.app.dialog.opened) return;
    canvas.setPointerCapture(event.pointerId);
    this.drag = {
      id: event.pointerId,
      x: p.x,
      y: p.y,
      angle: 0,
      power: 0,
      r: clamp(this.app.w * 0.14, 62, 132),
    };
  }
  move(event, p) {
    const d = this.drag;
    if (!d || event.pointerId !== d.id) return;
    d.angle = axis((p.x - d.x) / d.r, 0.04);
    d.power = axis((d.y - p.y) / d.r, 0.23);
    this.capture(event);
  }
  end(event) {
    if (this.drag?.id !== event.pointerId) return;
    this.drag = null;
    this.capture(event);
  }
  poll() {
    const a = this.app;
    const tour = a.journey?.active ? a.journey : null;
    if (this.blocked || (a.view !== 'race' && !tour) || tour?.ui.opened || a.run?.completed) return;
    let pad;
    try {
      const list = navigator.getGamepads?.();
      if (list)
        for (const entry of list) {
          if (entry?.mapping === 'standard' && entry.connected !== false) {
            pad = entry;
            break;
          }
        }
    } catch {
      this.blocked = true;
    }
    if (!pad) {
      if (this.active && !a.dialog.opened && !tour?.paused) a.action('pause');
      this.active = false;
      this.pause = this.camera = false;
      this.pad = idle;
      this.actuator = null;
      return;
    }
    const button = (i) => !!pad.buttons[i]?.pressed;
    const value = (i) => clamp(pad.buttons[i]?.value || 0, 0, 1);
    const steer = axis(pad.axes[0] || 0, 0.115);
    const brake = axis(value(6), 0.04),
      tuck = axis(value(7), 0.04),
      jump = button(0);
    this.pad = { steer, brake, tuck, jump };
    this.actuator = pad.vibrationActuator;
    if (steer || brake || tuck || jump) this.active = true;
    if (button(9) && !this.pause) {
      if (a.dialog.opened === 'pause') a.action('resume');
      else if (!a.dialog.opened) a.action('pause');
    }
    if (!a.dialog.opened && button(2) && !this.camera) a.action('camera');
    if (a.day?.active && !a.dialog.opened) {
      if (button(4) && !this.leftBumper) a.day.turn(0);
      if (button(5) && !this.rightBumper) a.day.turn(1);
    }
    this.leftBumper = button(4);
    this.rightBumper = button(5);
    this.pause = button(9);
    this.camera = button(2);
  }
  buzz(amount, impact = false, brief = false) {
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
  current() {
    const h = this.held,
      g = this.pad;
    if (g === idle) return h;
    return {
      steer: h.steer || g.steer,
      tuck: Math.max(h.tuck, g.tuck),
      brake: Math.max(h.brake, g.brake),
      jump: h.jump || g.jump,
    };
  }
  advance(s, dt, end) {
    let cursor = end - 1000 * dt;
    while (this.events.length && this.events[0].time <= end) {
      const { time, state } = this.events.shift();
      if (time > cursor) {
        s.advance((time - cursor) / 1000, this.current());
        cursor = time;
      }
      this.held = state;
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
  draw(ctx) {
    const d = this.drag;
    if (!d) return;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.strokeStyle = '#f9ffffae';
    ctx.fillStyle = '#12233335';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, d.r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = '#ff5a37';
    ctx.arc(d.angle * d.r * 0.48, -d.power * d.r * 0.48, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
