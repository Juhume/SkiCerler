const put = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

export const turnGoal = (best) => Math.max(3, best + 1);

// Evitar parpadeos al entrar o salir de un derrape o del surco.
export function supportLabel(s, legs, previous) {
  if (s.airborne) return 'Vuelo';
  if (s.speed < 0.18) return 'En reposo';
  if (s.pole > 0.31) return 'Bastones';
  if (s.brake > 0.28) {
    if (legs.parallel > 0.48) return 'Freno paralelo';
    if (Math.abs(s.steer) < 0.48) return 'En cuña';
  }
  if (s.skid > (previous === 'Derrape' ? 0.35 : 0.54)) return 'Derrape';
  const grip = Math.max(legs.leftGrip, legs.rightGrip);
  const cutting = previous === 'Conducido';
  if (grip > (cutting ? 0.53 : 0.72) && s.skid < (cutting ? 0.28 : 0.2)) return 'Conducido';
  if (Math.abs(s.edge) > 0.135) return 'En canto';
  return s.tuck > 0.6 ? 'Posición baja' : 'Paralelo';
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
    const steer = a.input.active
      ? 'Alterna los giros con la palanca'
      : a.touch
        ? 'Gira a ambos lados'
        : 'Alterna ← y →';
    return steer + ' · Enlaza ' + this.goal + ' virajes' + (a.touch || a.input.active ? '' : ' · ↓ Frena');
  }
  coaching(goal = this.goal) {
    const easing = this.app.input.active
      ? 'Acerca la palanca al centro'
      : this.app.touch
        ? 'Acerca el dedo al punto de inicio'
        : 'Usa toques breves o mantén Mayús';
    const control =
      '<p>' +
      easing +
      ' para suavizar la curva y conservar velocidad. A cierta velocidad, gira fuerte mientras frenas para derrapar con los esquís en paralelo.</p>';
    if (!this.app.showTurns) return control;
    return (
      control +
      '<h3>Enlaza ' +
      goal +
      ' virajes</h3>' +
      '<p>En una zona ancha, coge velocidad y mantén el giro medio segundo. Suelta y cambia de lado antes de cuatro segundos. ' +
      (this.app.mountain?.active
        ? 'Cuentan los giros dentro de pista. Tu mejor serie se conserva hasta que vuelvas al inicio.'
        : 'Cuenta el giro que haces tú sobre la nieve, también con guía.') +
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
          ? current + ' seguidos'
          : current + ' / ' + goal + ' virajes'
        : 'Mejor serie · ' + best
    );
    put(
      box.children[1],
      current ? (next < 0 ? 'Ahora a la izquierda' : 'Ahora a la derecha') : 'Vuelve a enlazar'
    );
    box.lastElementChild.style.transform = 'scaleX(' + Math.min(current / goal, 1) + ')';
  }
}
