// Cuatro alturas lineales, una por material. Un mosaico de 64 mm a 4 téxeles/mm.
// La luz, el pigmento y la intensidad del relieve se aplican en el sombreador.
// Muestrear con repetición y mipmaps, sin sRGB ni alfa premultiplicado.
const tau = 2 * Math.PI;
const cuadrado = (x) => x * x;
const lomo = (x) => Math.exp(-x * x);

function refuerzo(d) {
  return 46 * lomo(d / 0.066) - 17 * lomo((d - 0.1) / 0.04);
}

// Solo tabulamos un cruce de refuerzos, una lazada y dos filas de placas.
// La tensión varía a lo largo de toda la pieza al muestrear estas tres tablas.
function motivos() {
  const nailon = new Uint8Array(4096);
  const punto = new Uint8Array(4096);
  const placas = new Uint8Array(4096);
  for (let fila = 0; fila < 64; fila++) {
    const v = fila / 64;
    const y = Math.abs(v - 0.5);
    const b = Math.cos(4 * tau * v),
      reves = Math.cos(tau * v);
    const s = refuerzo(y);
    // La otra mitad de cada motivo se obtiene por simetría.
    for (let j = 0; j <= 32; j++) {
      const i = 64 * fila + j,
        reflejo = 64 * fila + ((64 - j) & 63);
      const u = j / 64;
      const x = 0.5 - u;

      // Agrupar filamentos por debajo de un téxel. El hilo grueso pasa
      // por encima de la trama y se hunde en las ataduras.
      const a = Math.cos(5 * tau * u);
      const r = refuerzo(x);
      nailon[i] = nailon[reflejo] =
        123 + 23 * a * b + 7 * a + 6 * b + r * (1 + 0.25 * b) + s * (1 - 0.22 * a) - 0.012 * r * s;

      // Dos brazos inclinados se solapan con los de la vuelta siguiente.
      // El revés asoma entre las columnas de punto de derecho.
      const d = x - 0.176;
      const t = v - Math.floor(v + 0.5 + 2.77 * d);
      const brazo = Math.max(0, 1 - cuadrado((d + 0.239 * t) / 0.147) - cuadrado(t / 0.86));
      const canal = lomo((x - 0.5) / 0.16);
      punto[i] = punto[reflejo] =
        119 - (58 + 12 * reves) * canal + 69 * brazo + 6 * brazo * Math.sin(tau * (4 * x - 2 * t));

      // Dos redes de centros al tresbolillo. Distancia a las tres parejas
      // de caras para biselar las placas y dejar la base textil entre ellas.
      const diagonal = 0.5 * x + 1.5 * y;
      const borde = Math.min(Math.max(x, diagonal), Math.max(0.5 - x, 1 - diagonal));
      const z = Math.max(0, Math.min(1, (0.487 - borde) * 6.7));
      const cara = z * z * (3 - 2 * z);
      placas[i] = placas[reflejo] = 68 + (95 - 72 * borde * borde) * cara + (1 - cara) * 17 * a * b;
    }
  }
  return { nailon, punto, placas };
}

// Campo suave en un toro. El último intervalo interpola hacia la primera
// muestra de la fila o la columna; los téxeles del borde no se duplican.
function tension() {
  const n = new Float32Array(65536);
  let semilla = 597371;
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      semilla = (Math.imul(1664525, semilla) + 1013904223) | 0;
      n[y * 256 + x] = semilla / 2147483648;
    }
  }
  for (let y = 0; y < 256; y += 8) {
    const fila = y * 256;
    for (let x = 0; x < 256; x += 8) {
      const a = n[fila + x],
        b = n[fila + ((x + 8) & 255)];
      for (let j = 1; j < 8; j++) n[fila + x + j] = a + ((b - a) * j) / 8;
    }
  }
  for (let y = 0; y < 256; y++) {
    const fila = (y & ~7) * 256,
      sig = (fila + 2048) & 65535;
    const t = (y & 7) / 8;
    for (let x = 0; x < 256; x++) n[256 * y + x] = n[fila + x] * (1 - t) + n[sig + x] * t;
  }
  return n;
}

const fase = (u, v) => (Math.floor(u) & 63) + ((Math.floor(v) & 63) << 6);
const direccion = (x, y) => (x & 255) + ((y & 255) << 8);

export function generaTejido() {
  const datos = new Uint8Array(4 * 256 * 256);
  const { nailon, punto, placas } = motivos();
  const n = tension();
  // Las transformaciones enteras de x e y conservan el período de 256.
  // Cada byte del ruido fino de xorshift32 se reserva para un material.
  let semilla = 95391;
  for (let i = 0; i < 65536; i++) {
    const x = i & 255,
      y = i >> 8;
    semilla ^= semilla << 13;
    semilla ^= semilla >>> 17;
    semilla ^= semilla << 5;
    const a = n[i],
      b = n[direccion(x, y + 106)];
    const c = n[direccion(x + y, y - 2 * x)],
      d = n[direccion(2 * x - y, y + x + 53)];

    // R · Nailon ripstop. Dieciséis cuadros de 4 mm en cada dirección.
    datos[4 * i] =
      nailon[fase(x * 4 + 2.1 * a + 0.6 * c + 19.5, y * 4 + 2 * b + 0.6 * d + 45.5)] +
      15 * a -
      13 * c +
      ((semilla & 255) - 127) * 0.067;

    // G · Flor de cuero. Dos familias de surcos irregulares de distinta
    // profundidad, grano abombado, poros finos y pliegues más anchos.
    const f = n[direccion(2 * x + y, x - 2 * y + 71)];
    const g = n[direccion(3 * y - x, 2 * x + 3 * y)];
    const surco = 1 / (1 + cuadrado(6 * (c + 0.24 * g + 0.26 * a)));
    const grano = 1 / (1 + cuadrado(4.7 * (f + 0.18 * d + 0.24 * b)));
    const ruido = (semilla >>> 8) & 255;
    // Los poros se agrupan y van perdiendo profundidad en el fondo del surco.
    const poro = Math.max(0, 25 + 19 * f - ruido) * (1.45 - 0.55 * (surco + grano));
    datos[4 * i + 1] =
      168 + 16 * b + 14 * d + 11 * g - 48 * surco - 46 * grano + (ruido - 127) * 0.055 - poro;

    // B · Canalé elástico. Veinte columnas en V y cuarenta vueltas.
    datos[4 * i + 2] =
      punto[fase(5 * x + 4 * b + c + 62, 10 * y + 6 * a + 2 * d + 6)] +
      16 * d +
      11 * f +
      (((semilla >>> 16) & 255) - 127) * 0.089;

    // A · Protección. Veintiuna placas por fila y veinticuatro filas.
    datos[4 * i + 3] =
      placas[fase(5.25 * x + 1.8 * c + 0.6 * g + 25, 3 * y + d + 43)] +
      11 * b -
      10 * g +
      ((semilla >>> 24) - 127) * 0.05;
  }
  return datos;
}
