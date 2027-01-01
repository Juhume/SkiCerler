import { Vector3 } from 'three';
import { clamp, wrap, smooth } from './dem.js';
import { anchor } from './suspension.js';
import { CIRCUITS } from './circuitos.js';
import { recoil } from './reposapies.js';
import { t } from './idioma.js';

// Altura y fondo de los ojos en el marco del pasador. La barra baja a un palmo
// de la cara: la cabeza se echa atrás para que no la corte el plano cercano.
export function eyes(bar) {
  const back = recoil(bar);
  return [-1.855 - 0.022 * back, -0.343 + 0.155 * back];
}

// Instante, asiento y ojos en el mismo sistema que las sillas instanciadas.
// El tiempo recorre los tramos del propio cable, incluidos los carriles lentos.
// La cámara exterior mira desde el costado libre para no atravesar el fuste.
export class ChairTour {
  constructor(app) {
    this.app = app;
    this.lines = app.resort.lifts.lines.filter((l) => l.data.seats);
    this.onboard = false;
  }
  begin(i) {
    const n = this.lines.length;
    this.index = (i + n) % n;
    const line = (this.line = this.lines[this.index]);
    // Embarcar al salir de la rueda y llegar justo antes de que gire.
    this.start = line.mount;
    this.stop = line.release;
    this.duration = (this.stop - this.start) / line.speed;
    // Cada contrarreloj nombra la silla que lleva a su salida. Las demás
    // terminan en exploración libre, aunque una salida quede cerca.
    this.course = CIRCUITS.find((c) => c.chair === line.data.name);
  }
  place(elapsed) {
    const l = this.line;
    const d = clamp(this.start + elapsed * l.speed, this.start, this.stop);
    const point = l.position(d);
    // La silla cero tiene plazas ocupadas a ambos lados de la bancada.
    const seconds = (l.travel + d - (l.data.id % 31)) / l.speed;
    return { point, seconds, phase: d };
  }
  view(watch) {
    const { app: a, time, manual, reduced, state } = watch,
      r = a.rig;
    const { point: p, seconds, phase } = this.place(time);
    const l = this.line;
    state.seconds = seconds;
    const pitch = reduced ? 0 : p.pitch;
    const near = this.place(time + 0.84).point,
      far = this.place(time - 0.84).point;
    const angle = Math.atan2(near.y - far.y, Math.hypot(near.x - far.x, near.z - far.z));
    if (this.onboard) {
      // Ocultar sólo la cabeza propia. Rodillas, esquís y reposapiés
      // se conservan al mirar hacia abajo.
      const offset = (l.data.seats - 1) * 0.2675;
      r.p.set(...anchor(p, offset, ...eyes(l.restraint(phase)), pitch));
      if (!manual) {
        r.yaw = p.yaw + 0.245;
        r.pitch = clamp(0.65 * angle - 0.116, -0.34, 0.283);
      }
      r.yaw = wrap(p.yaw + clamp(wrap(r.yaw - p.yaw), -1.73, 1.98));
      r.pitch = clamp(r.pitch, -1.276, 0.969);
      r.orient(a.h > a.w ? 79 : 69);
    } else {
      if (!manual) {
        const cant = reduced ? 0 : 0.155 * Math.sin(time * 0.039);
        // La vía ascendente está a la derecha del eje (+X local).
        // Desde ese mismo lado nunca se interpone el fuste central.
        const terminal = 1 - smooth((Math.min(time, this.duration - time) * l.speed) / 16);
        r.yaw = wrap(p.yaw - 2.39 + cant - 0.118 * terminal);
        r.pitch = -0.107 - 0.17 * angle + 0.121 * terminal;
      }
      const ratio = a.w / a.h;
      const field = ratio < 0.87 ? 54 : 47;
      const usable = Math.max(0.529, (a.h - 191) / a.h);
      const inner = 2 * Math.tan((field * Math.PI) / 360);
      const vertical = 4.37 / (inner * usable);
      const horizontal = (l.data.seats === 6 ? 4.92 : 4.15) / (inner * ratio * 0.95);
      const radius = clamp(Math.max(vertical, horizontal, 6.6) * r.r, 3.7, 22);
      r.pitch = clamp(r.pitch, -1.27, 0.35);
      const reach = radius * Math.cos(r.pitch);
      r.pivot.set(...anchor(p, 0, -1.652, 0, pitch));
      const x = p.x - reach * Math.sin(r.yaw),
        z = p.z + reach * Math.cos(r.yaw);
      const y = Math.max(a.dem.get(x, z) + 0.84, r.pivot.y - radius * Math.sin(r.pitch));
      r.p.set(x, y, z);
      const wanted = r.pitch;
      r.pitch = Math.atan2(r.pivot.y - y, reach) - Math.atan((inner * 32) / a.h) * Math.min(1, r.r);
      r.orient(field);
      r.pitch = wanted;
    }
  }
  arrival(a) {
    // Solo se cambia de modo al pedirlo explícitamente.
    if (this.course) {
      a.selectCourse(this.course.id, true);
      return;
    }
    const p = this.line.supports.at(-1);
    const x = Math.cos(p.yaw),
      z = Math.sin(p.yaw);
    a.explore(false);
    a.style = 1;
    document.querySelector('#resort').checked = true;
    a.syncLayer();
    a.rig.move(
      new Vector3(p.x + 22 * x + 14 * z, p.y + 5, p.z + 22 * z - 14 * x),
      new Vector3(p.x, p.y - 0.84, p.z),
      false
    );
    a.stage.dataset.mode = 'orbit';
    a.placeName(t('lugar.llegada', { telesilla: this.line.data.name }));
  }
}
