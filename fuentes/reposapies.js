import { mix, smooth } from './dem.js';

// Los pies de quien va en la silla seguida frente al reposapiés. Todo depende
// de la distancia a la estación, del sentido de la marcha, de la hora y de
// la persona: rebobinar, acelerar o saltar a la llegada da la misma postura.
//
// La almohadilla gira con la barra a 1,31 m de la bisagra. Al cerrar llega
// por delante y desde arriba, y al abrir sale hacia delante y hacia arriba:
// para quedar debajo de unas tablas apoyadas tiene que cruzar su parte
// delantera. Las botas y las piernas se apartan de su camino. Ver DECISIONES.md.

// Almohadilla cerrada en el marco local del viajero, ya sin la escala de la
// plaza (0,91 × 1 × 0,97). Queda bajo la mitad trasera de la fijación.
export const PAD = { top: 0.006, front: -0.576, back: -0.477 };
// Fijación de la tabla en la postura sentada.
const SEATED = { y: 0.005, z: -0.569 };

const hash = (id, k) => {
  const s = Math.sin(id * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

// Envolvente de un gesto de `length` segundos que empieza en 0.
const envelope = (x, length) => smooth(x / 0.42) * smooth((length - x) / 0.48);

// La silla seguida pasa los metros hasta la estación más próxima (23 como
// máximo, igual que armAngle) y si se aleja de ella.
export function footrest(b, t, out = {}) {
  out.metres = mix(b.fromStation, b.toStation, t);
  out.leaving = b.toStation > b.fromStation;
  return out;
}

// Gestos muy espaciados con la barra cerrada, en ventanas de 11 s. Cada
// ventana decide si hay gesto, cuál, con qué pie y cuándo empieza.
const WINDOW = 11;
function gesture(id, sign, clock, out) {
  const offset = WINDOW * hash(id, 11);
  const k = Math.floor((clock + offset) / WINDOW);
  const x = clock + offset - k * WINDOW;
  const seed = id * 31 + k;
  if (hash(seed, 12) > 0.27) return;
  const kind = Math.floor(hash(seed, 13) * 3);
  const length = kind === 2 ? 1.7 : 2.3 + 0.5 * hash(seed, 14);
  const start = 0.4 + (WINDOW - length - 0.8) * hash(seed, 15);
  const e = envelope(x - start, length);
  if (e <= 0) return;
  const u = (x - start) / length;
  const own = sign === (hash(seed, 16) < 0.5 ? -1 : 1);
  if (kind === 0 && own) {
    // Recolocar la bota: se levanta, se acomoda y vuelve a su sitio.
    out.lift += 0.031 * e;
    out.pitch += 0.07 * e;
    out.yaw += 0.06 * Math.sin(Math.PI * u) * e * sign;
  } else if (kind === 1 && own) {
    // Girar el tobillo dos veces, con la tabla en el aire.
    out.lift += 0.022 * e;
    out.yaw += 0.075 * Math.sin(4 * Math.PI * u) * e;
    out.pitch += 0.05 * e + 0.035 * Math.sin(4 * Math.PI * u + 1.2) * e;
  } else if (kind === 2) {
    // Chocar las espátulas dos veces para soltar la nieve.
    const tap = Math.sin(2 * Math.PI * u) ** 2;
    out.lift += 0.016 * e;
    out.pitch += 0.04 * e;
    out.yaw -= sign * 0.056 * tap * e;
  }
}

// Metros a la estación en que cada pie empieza a bajar tras el cierre. Una de
// cada cuatro personas se acomoda más tarde.
const SETTLE = 2.4;
const settle = (id, second) =>
  10.4 + (hash(id, 7) < 0.25 ? 1.5 + 2 * hash(id, 8) : 0) + (second ? 0.8 + 1.8 * hash(id, 6) : 0);
// Metros en que la suela llega a la almohadilla, para el sonido.
export const landings = (id) => [false, true].map((second) => settle(id, second) + 0.9 * SETTLE);

// Desplazamiento del punto de apoyo de la tabla (`lift` hacia arriba,
// `reach` hacia el asiento), cabeceo y guiñada añadidos a la postura
// sentada, y cuánto conserva del balanceo de las piernas colgando.
const step = { lift: 0, reach: 0, pitch: 0, yaw: 0, swing: 1, weight: 0 };
// `sole(desde, hasta, cabeceo)` da el punto más bajo de la tabla entre esas
// distancias a la fijación.
export function footing(ride, id, sign, clock, delta, sole) {
  const m = ride.metres;
  const lead = hash(id, 1) < 0.5 ? -1 : 1;
  const second = sign !== lead;
  // Cada pie tiene su propia medida: las dos tablas nunca van a la par.
  const own = id * 2 + (sign > 0 ? 1 : 0);
  // Toque de puntas: las tablas suben justo cuando la almohadilla las cruza
  // hacia abajo, y bajan cuando sale hacia arriba. Ir a contramano deja el
  // cruce en la mitad. Pasado ese momento la pierna se relaja.
  const flick = smooth((m - 8.2) / 1.1) * (1 - smooth((m - 10.3) / 2));
  const height = 0.11 + 0.015 * hash(own, 2) + 0.057 * flick;
  // Las dos botas se recogen hasta la misma línea, venga cada una de donde
  // venga. Más atrás, la pantorrilla toca el frente del asiento.
  const reach = 0.087 - delta;
  const tips = 0.11 + 0.06 * hash(own, 3) + (0.25 + 0.03 * hash(id, 13)) * flick;
  const resting = 0.03 + 0.04 * hash(own, 4);
  let lifted,
    onPad,
    hang = 0;
  if (ride.leaving) {
    // Cierre: levantar una pierna y luego la otra mientras baja la barra, y
    // apoyar cada pie a su ritmo cuando la almohadilla ya está debajo.
    const up = smooth((m - 3.9 - 0.8 * hash(id, 5) - (second ? 0.2 + 0.5 * hash(id, 14) : 0)) / 3.1);
    const down = smooth((m - settle(id, second)) / SETTLE);
    lifted = up * (1 - down);
    onPad = down;
  } else {
    // Apertura: sacar las tablas al empezar a subir la barra, dejarlas
    // colgar con las puntas arriba y bajarlas antes de pisar la rampa.
    const off = smooth((12.9 + 0.3 * hash(id, 9) + (second ? 0.2 : 0) - m) / 2.4);
    const fall = smooth((8.3 - 0.6 * hash(own, 15) - m) / 2.4);
    const level = smooth((3.6 - m) / 1.0);
    lifted = off * (1 - fall);
    onPad = 1 - off;
    hang = fall * (1 - level);
  }
  const pitch = lifted * tips + onPad * resting + hang * (0.14 + 0.1 * hash(own, 10));
  // Sobre la almohadilla, el punto más bajo de la suela toca su tope. El
  // canto biselado deja un par de milímetros en el contacto real.
  const at = SEATED.z + delta;
  const seat = PAD.top - sole(at - PAD.back, at - PAD.front, resting) - SEATED.y;
  step.lift = lifted * height + onPad * seat;
  step.reach = lifted * reach;
  step.pitch = pitch;
  step.yaw = 0;
  step.swing = (1 - onPad) * (1 - 0.7 * lifted);
  const calm = onPad * smooth((m - 13.5) / 3);
  if (calm > 0) {
    const lift = step.lift,
      p = step.pitch;
    step.lift = 0;
    step.pitch = 0;
    gesture(id, sign, clock, step);
    step.lift = lift + calm * step.lift;
    step.pitch = p + calm * step.pitch;
    step.yaw *= calm;
  }
  step.weight = lifted + onPad + hang;
  return step;
}
