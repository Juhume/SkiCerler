import { DEG } from './dem.js';
import { STEP, SNOWS } from './dinamica.js';
import { MIN_TURN_TIME, onPiste } from './virajes.js';
import { roughLength, roughSpeed } from './unidades.js';

// Cada reto en una línea, con la cifra delante. Entre cifra y unidad va un
// espacio duro para que no se separen al partir la línea. Las cifras se
// escriben al leerlas, en el sistema elegido y redondeadas: la física sigue
// con el umbral exacto.
export const retos = [
  {
    id: 'arista',
    title: 'Flota en polvo',
    goal: 30,
    unit: 'm',
    get description() {
      return roughLength(30) + ' girando en polvo, sin frenar.';
    },
  },
  {
    id: 'bruma',
    title: 'Giro corto',
    goal: 3,
    unit: 'giros',
    get description() {
      return '3 giros cortos a menos de ' + roughSpeed(40 / 3.6) + '.';
    },
  },
  {
    id: 'umbra',
    title: 'Línea limpia',
    goal: 50,
    unit: 'm',
    get description() {
      return roughLength(50) + ' agachado en polvo dura, sin derrapar.';
    },
  },
  {
    id: 'ritmo',
    title: 'Cambio de canto',
    goal: 4,
    unit: 'cambios',
    description: '4 cambios de canto, menos de 1\u00a0s entre ellos.',
  },
  {
    id: 'duna',
    title: 'Derrape medido',
    goal: 2,
    unit: 'derrapes',
    get description() {
      return '2 derrapes a unos ' + roughSpeed(30 / 3.6) + ' sin pararte.';
    },
  },
  {
    id: 'orbita',
    title: 'Aterrizaje suave',
    goal: 2,
    unit: 'saltos',
    description: '2 recepciones limpias.',
  },
];

const idle = {};
const inBounds = (s) => (!s.course.line || onPiste(s)) && Math.cos(s.yaw - s.p.yaw) > 0;

// Con guía, el mando debe pedir el giro que realiza el esquí exterior.
// Un cambio de tecla, por sí solo, no transfiere el peso.
function supported(s, side) {
  const outer = side > 0 ? s.left : s.right;
  return side * s.edge >= 0.14 && outer.weight >= 0.56 && side * outer.force > 0 && side * s.turn > 0;
}

// Una instancia por bajada y par. Lee el estado tras la física, sin consumir
// eventos del juego ni alterar el contador independiente de virajes.
export class Dominio {
  constructor(id) {
    this.id = id;
    this.goal = retos.find((r) => r.id === id).goal;
    this.current = this.value = this.meters = 0;
    this.tick = this.recovered = 0;
    this.x = this.y = this.z = 0;
    this.interrupt();
  }

  interrupt() {
    this.side = this.held = this.angle = this.supportTick = 0;
    this.sliding = this.charged = false;
    // Solo Umbra y Ritmo piden una serie ininterrumpida.
    if (this.id === 'umbra' || this.id === 'ritmo') this.current = this.meters = 0;
  }

  score(amount) {
    this.current = Math.min(this.goal, Math.floor(amount));
    this.value = Math.max(this.value, this.current);
  }

  step(s, input = idle) {
    if (s.ticks === this.tick) return;
    const cut = s.ticks !== this.tick + 1 || s.recovered !== this.recovered;
    this.tick = s.ticks;
    this.recovered = s.recovered;
    // La contrarreloj no lleva odómetro. Medir la misma distancia 3D que
    // en libre, sin sumar saltos de posición ni cambios de ramal en Jornada.
    let distance = 0;
    if (this.id === 'arista' || this.id === 'umbra') {
      if (!cut && s.ticks > 1) distance = Math.hypot(s.x - this.x, s.y - this.y, s.z - this.z);
      this.x = s.x;
      this.y = s.y;
      this.z = s.z;
    }
    // A 120 Hz ni siquiera el máximo de 55 m/s recorre un metro por
    // paso. Un salto de coordenadas no cuenta como deslizamiento limpio.
    if (cut || distance>1 || s.ski?.id !== this.id) return this.interrupt();
    const moving = s.speed >= 3;
    if (this.id === 'orbita') return moving ? this.landing(s, input) : this.interrupt();

    const steer = input.steer || 0;
    const side = Math.abs(steer) >= 0.25 ? Math.sign(steer) : 0;
    const grounded = moving && !s.flight;
    const clean = grounded && !input.brake && s.brake <= 0.28 && s.skid < 0.54;
    if (this.id === 'bruma')
      return this.shortTurn(s, side, steer, clean && s.speed * 3.6 < 40 && inBounds(s));
    if (!grounded) return this.interrupt();
    if (this.id === 'duna') return this.slide(s, side, input.brake);

    if (this.id === 'arista') {
      // La condición local de Montaña también puede ser polvo entre pistas.
      if (!clean || s.condition.name !== SNOWS.suelta.name || !side || !supported(s, side)) return;
    } else {
      if (!clean || !inBounds(s)) return this.interrupt();
      if (this.id === 'ritmo') return this.changeEdge(s, side);
      // Impulso también mueve los bastones. Esperar al deslizamiento en
      // posición baja según los umbrales del indicador de apoyo.
      const tucked = input.tuck > 0.6 && s.tuck > 0.6 && s.pole <= 0.31 && !input.jump;
      if (s.condition.name !== SNOWS.pista.name || !tucked) return this.interrupt();
    }
    this.meters += distance;
    this.score(this.meters);
  }

  shortTurn(s, side, steer, valid) {
    // Se cierra al centrar el mando. Una inversión directa o un giro largo
    // invalidan el gesto entero, aunque al final vuelva a bajar la velocidad.
    if (side) {
      if (!this.held) this.side = side;
      this.held++;
      if (!valid || side !== this.side) this.side = 0;
      else if (supported(s, side)) {
        const effort = Math.abs(steer);
        const share = s.mode === 'guia' ? effort / Math.max(effort, Math.abs(s.steer)) : 1;
        this.angle += side * s.turn * STEP * share;
      }
    } else if (this.held) {
      const duration = this.held * STEP;
      if (valid && this.side && duration >= MIN_TURN_TIME && duration <= 1 && this.angle >= 10 * DEG)
        this.score(this.current + 1);
      this.interrupt();
    }
  }

  changeEdge(s, side) {
    // Ritmo cuenta transferencias, no arcos. El primer apoyo solo da la
    // salida. Sostenerlo no renueva el segundo disponible para cambiar.
    const inTime = (s.ticks - this.supportTick) * STEP < 1;
    if (!inTime) {
      this.current = 0;
      if (!side) this.side = 0;
    }
    if (side && side !== this.side && supported(s, side)) {
      if (this.side && inTime) this.score(this.current + 1);
      this.side = side;
      this.supportTick = s.ticks;
    }
  }

  slide(s, side, brake) {
    // Mismos umbrales de freno paralelo y derrape que el indicador de apoyo.
    if (
      brake &&
      side * s.skiAngle > 0 &&
      s.brake > 0.28 &&
      s.edging.parallel > 0.48 &&
      s.skid > 0.54 &&
      s.acceleration < 0
    )
      this.sliding = true;
    if (this.sliding && !brake && s.brake <= 0.28 && s.skid < 0.35) {
      this.sliding = false;
      this.score(this.current + 1);
    }
  }

  landing(s, input) {
    if (!s.flight) {
      this.charged = !!input.jump && s.charge > 0;
      return;
    }
    if (s.airborne) return;
    // flight vive hasta el paso de contacto incluido. Aplicar el criterio
    // de «Recepción limpia» del juego solo al salto cargado por la persona.
    if (
      this.charged &&
      s.wasJump &&
      s.airTime > 0.08 &&
      Math.abs(s.skiAngle) < 9 * DEG &&
      s.flight.loss < 0.035
    )
      this.score(this.current + 1);
    this.charged = false;
  }
}
