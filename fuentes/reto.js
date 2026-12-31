import { t } from './idioma.js';

const put = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

export const turnGoal = (best) => Math.max(3, best + 1);

// Qué hacen los esquís, por su nombre en los textos (`apoyo.derrape`).
// Evitar parpadeos al entrar o salir de un derrape o del surco.
export function supportLabel(s, legs, previous) {
  if (s.airborne) return 'vuelo';
  if (s.speed < 0.18) return 'reposo';
  if (s.pole > 0.31) return 'bastones';
  if (s.brake > 0.28) {
    if (legs.parallel > 0.48) return 'frenoParalelo';
    if (Math.abs(s.steer) < 0.48) return 'cuna';
  }
  if (s.skid > (previous === 'derrape' ? 0.35 : 0.54)) return 'derrape';
  const grip = Math.max(legs.leftGrip, legs.rightGrip);
  const cutting = previous === 'conducido';
  if (grip > (cutting ? 0.53 : 0.72) && s.skid < (cutting ? 0.28 : 0.2)) return 'conducido';
  if (Math.abs(s.edge) > 0.135) return 'canto';
  return s.tuck > 0.6 ? 'baja' : 'paralelo';
}

// Esquí libre conserva la serie por pista, ayuda y nieve. Jornada usa la mejor
// del día y Montaña la de esta sesión. El objetivo se fija al empezar a bajar.
export class TurnChallenge {
  constructor(app, box) {
    this.app = app;
    this.box = box;
    this.begin(0);
  }
  begin(previous) {
    this.previous = previous;
    this.goal = turnGoal(previous);
    this.linked = this.until = 0;
    this.box.hidden = true;
  }
  hint() {
    const a = this.app;
    const way = a.input.active ? 'mando' : a.touch ? 'dedo' : 'teclas';
    return t('viraje.' + way, { n: this.goal });
  }
  coaching(goal = this.goal) {
    const way = this.app.input.active ? 'Mando' : this.app.touch ? 'Dedo' : 'Teclas';
    const control = '<p>' + t('viraje.suave' + way) + ' ' + t('viraje.derrapa') + '</p>';
    if (!this.app.showTurns) return control;
    return (
      control +
      '<h3>' +
      t('viraje.titulo', { n: goal }) +
      '</h3><p>' +
      t('viraje.como') +
      ' ' +
      t(this.app.mountain?.active ? 'viraje.cuentaMontana' : 'viraje.cuentaPista') +
      '</p>'
    );
  }
  update(s, crossing = false) {
    const box = this.box;
    const { current, best, next } = s.turns;
    if (this.linked && !current) this.until = s.clock + 1.8;
    this.linked = current;
    // En un cruce manda el destino de la pista. Ocultar las indicaciones
    // de técnica también durante la salida del cruce y después de un salto.
    const hide =
      !this.app.showTurns ||
      !!crossing ||
      s.airborne ||
      this.app.feedbackTime > 0 ||
      (!current && s.clock >= this.until);
    if (box.hidden !== hide) box.hidden = hide;
    if (hide) return;
    const goal = this.goal;
    const done = current >= goal;
    box.classList.toggle('achieved', done);
    put(
      box.firstElementChild,
      current
        ? done
          ? t('viraje.seguidos', { n: current })
          : t('viraje.marcador', { n: current, meta: goal })
        : t('viraje.mejorSerie', { n: best })
    );
    put(
      box.children[1],
      t(current ? (next < 0 ? 'viraje.izquierda' : 'viraje.derecha') : 'viraje.otraVez')
    );
    box.lastElementChild.style.transform = 'scaleX(' + Math.min(current / goal, 1) + ')';
  }
}
