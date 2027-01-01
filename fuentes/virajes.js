import { DEG, mix } from './dem.js';
import { STEP } from './dinamica.js';

export const MIN_TURN_TIME = 0.25;

// Interpolar el borde del lado que se esquía, como al dibujar la nieve.
// Course.line toma un nodo de cada tres y siempre incluye el último.
export function onPiste({ course, p }) {
  if (course.open) return p.onPiste;
  const { line, interval, length } = course;
  const span = 3 * interval;
  const i = Math.min(Math.floor(p.d / span), line.length - 2);
  const t = (p.d - i * span) / Math.min(span, length - i * span);
  const edge = p.offset < 0 ? 2 : 3;
  return p.error <= mix(line[i][edge], line[i + 1][edge], t);
}

// Observa los pasos de física en Jornada y Esquí libre. El mando da la intención,
// el esquí exterior confirma el apoyo y turn mide el cambio real de rumbo.
export class LinkedTurns {
  constructor() {
    this.total = this.best = 0;
    this.breakSeries();
  }
  // Otra cuenta en la misma bajada. El total no retrocede: lo siguen los retos.
  restart() {
    this.best = 0;
    this.breakSeries();
  }
  breakSeries() {
    this.current = this.next = this.lastTick = 0;
    this.side = 0;
    this.counted = false;
    this.clearArc();
  }
  clearArc() {
    this.steps = this.meters = this.angle = 0;
  }
  step(s, steer, distance) {
    // Cuatro segundos de simulación para rectificar o preparar el otro canto.
    // Agotar el plazo no vuelve a premiar el mismo giro sostenido.
    if (this.current && (s.ticks - this.lastTick) * STEP > 4) this.current = this.next = 0;
    const effort = Math.abs(steer);
    const side = effort >= 0.25 ? Math.sign(steer) : 0;
    if (side !== this.side) {
      this.side = side;
      this.counted = false;
      this.clearArc();
    }
    if (!side || this.counted || (this.next && side !== this.next)) return;

    // flight incluye el paso de recepción. Girar en el aire o a paso de
    // persona, frenar a fondo y derrapar en exceso interrumpen solo el arco.
    const outer = side > 0 ? s.left : s.right;
    if (
      s.flight ||
      s.speed < 3 ||
      s.brake > 0.6 ||
      s.skid > 0.72 ||
      s.edge * side < 0.14 ||
      outer.weight < 0.56 ||
      outer.force * side <= 0 ||
      s.turn * side <= 0 ||
      Math.cos(s.yaw - s.p.yaw) <= 0 ||
      !onPiste(s)
    )
      return this.clearArc();

    // Si la guía amplifica una orden analógica, solo se abona la fracción
    // del giro que corresponde al mando. Al soltar deja de sumar de inmediato.
    const share = s.mode === 'guia' ? effort / Math.max(effort, Math.abs(s.steer)) : 1;
    this.angle += s.turn * side * STEP * share;
    this.meters += distance;
    this.steps++;
    if (this.steps * STEP < MIN_TURN_TIME || this.meters < 1.5 || this.angle < 10 * DEG) return;

    this.counted = true;
    this.next = -side;
    this.lastTick = s.ticks;
    this.total++;
    this.current++;
    this.best = Math.max(this.best, this.current);
  }
}
