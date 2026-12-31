// Puntos de partida de la escenografía en metros desde la salida. Los
// rangos describen zonas a proteger, nunca una orden de cerrar un cruce.
// El signo indica la orilla preferente, positiva a la derecha al bajar.
import { edgeAt } from '../fuentes/lindes.js';
import { wrap } from '../fuentes/dem.js';

const junctions = [
  'Rincón del Cielo',
  'Ampriu',
  'Basibé',
  'Cresta',
  'Pinar',
  'Abedules',
  'Barranco',
  'El Sarrau',
  'Robellóns',
  'Farnuserals',
  'Fontanals',
  'Els Salineras',
  'El Royero',
  'Urogallo',
  'Rabosa',
  'Nou Fons',
  'Perdiz Blanca',
  'Canal de Gallinero',
  'Les Pllanes',
  'Las Codornices',
  'El Tubo',
  'Tubo del Cogulla',
  'Diagonal del Royero',
];

export const sectores = {
  ampriu: {
    boards: [14, -136],
    nets: [
      [34, 99, 1],
      [176, 224, 1],
    ],
    guns: [-67, 152],
    fans: [67],
  },
  labert: {
    boards: [22, 566, -1110, 1482],
    nets: [
      [78, 167, -1],
      [413, 518, 1],
      [870, 976, -1],
      [1330, 1438, 1],
      [1640, 1714, 1],
    ],
    guns: [111, -358, 632, 826, 1001, -1247, 1583],
    fans: [111, 826, 1001, 1583],
  },
  cogulla: {
    boards: [-21, 337, 690, -1151],
    nets: [
      [48, 127, -1],
      [219, 342, 1],
      [509, 609, -1],
      [800, 922, 1],
      [1088, 1170, -1],
      [1199, 1277, 1],
    ],
    guns: [52, -182, 380, -602, 733, 919, -1132, 1235],
  },
  marmotas: {
    boards: [-20, 455, -782, 1165],
    nets: [
      [42, 128, 1],
      [241, 349, -1],
      [479, 594, 1],
      [760, 909, -1],
      [1126, 1202, 1],
    ],
    guns: [-94, 327, -558, 782, -1023],
  },
  // Las pistas nuevas van al final: el mobiliario se coloca en este orden y
  // lo ya situado conserva su sitio. Ni red ni cartel donde se sale quien
  // se pasa de frenada: fuera de la horquilla izquierda de Tempestades, al
  // pie de la pala de Quebrantahuesos y en su rellano. Lo construido rescata
  // con 3 s, y la red de la horquilla rescataba a media bajada sin ayudas.
  // Quebrantahuesos, a 2350 m y sin innivación prevista, no lleva cañones.
  tempestades: {
    boards: [-20, -355, -640],
    nets: [
      [150, 215, 1],
      [520, 600, -1],
      [715, 790, 1],
    ],
    guns: [-560, 660, 750],
  },
  quebrantahuesos: {
    boards: [-23],
    nets: [
      [225, 266, 1],
      [320, 420, -1],
    ],
    guns: [],
  },
};

const cm = (x) => Math.round(x * 100);
const giro = (x) => Math.round(wrap(x) * 1000);

// Las redes siguen el margen de la nieve. Se interrumpen al entrar en
// otro corredor, incluso si éste sólo es un acceso corto a un remonte.
function paños(route, a, b, side, libre) {
  const count = Math.ceil((b - a) / 3.8);
  const runs = [];
  let run = [];
  const end = () => {
    if (run.length >= 4) runs.push(run);
    run = [];
  };
  for (let i = 0; i <= count; i++) {
    const d = a + ((b - a) * i) / count;
    // La baliza queda por delante de la red, en la orilla de la nieve.
    const r = edgeAt(route.def.id, d, side) + 2.2;
    const { x, z } = route.at(d, side * r);
    const prev = run.at(-1);
    if (prev && (Math.hypot(x - prev.x, z - prev.z) > 5.6 || !libre((x + prev.x) / 2, (z + prev.z) / 2, 0)))
      end();
    if (libre(x, z, 0)) run.push({ x, z, d });
    else end();
  }
  end();
  return runs;
}

// El proyecto de innivación (BOA 20250620020, p. 3) da una previsión
// por pista y una separación aproximada, sin el replanteo de las arquetas.
// Usar sus cifras como límites, sobre ramales propios y con apoyo estable.
const previstas = new Map([
  ['epic-trail', 24],
  ['la-olla', 28],
  ['perdiz-blanca', 16],
  ['camino-del-sarrau', 25],
  ['abedules', 28],
]);

export function colocarMobiliario(routes, paths, medir, { libre, reservar }, fichas, snow) {
  const boards = [],
    nets = [],
    guns = [],
    spans = [];
  const fenced = (route, d, side) =>
    spans.some((s) => s.route === route && s.side === side && s.start <= d && d <= s.end);

  // Dejar sitio tanto al brazo de la lanza como a los dos apoyos del
  // cartel de dirección. Ante una bifurcación es preferible moverlo unos
  // metros a lo largo de la orilla a que parezca cerrar la otra pista.
  function sitio(route, id, desired, signs) {
    for (let k = 0; k <= 34; k++) {
      const d = Math.abs(desired) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3;
      if (d < 9 || d > route.length - 7) continue;
      for (const side of [Math.sign(desired), -Math.sign(desired)]) {
        if (fenced(route, d, side)) continue;
        for (const extra of signs ? [2.35, 3.55] : [1.35, 2.4]) {
          const off = side * (edgeAt(id, d, side) + extra);
          const { x, z, yaw } = route.at(d, off);
          if (!libre(x, z, signs ? 1.68 : 0.68)) continue;
          return { x, z, yaw, d, side };
        }
      }
    }
  }
  function cartel(route, path, d, sector) {
    const { id, level, name } = path;
    const p = sitio(route, id, d, true);
    if (!p) return false;
    const prev = route.at(Math.max(0, p.d - 34));
    const yaw = Math.atan2(p.x - prev.x, prev.z - p.z);
    // El rumbo se lee en planta entre el acceso y la salida, referido
    // al esquiador que está de frente al rótulo, no al norte geográfico.
    const next = route.at(Math.min(route.length, p.d + 36));
    const turn = Math.round((wrap(Math.atan2(next.x - p.x, p.z - next.z) - yaw) * 4) / Math.PI);
    boards.push([cm(p.x), cm(p.z), giro(yaw), sector, name, level, turn]);
    reservar(p.x, p.z, 5.25);
    return true;
  }
  for (const route of routes)
    if (!sectores[route.def.slug])
      throw Error('Falta el mobiliario de ' + route.def.slug + ' en herramientas/mobiliario.mjs');
  // El orden de `sectores`, no el de las flechas de la portada.
  const ordered = Object.keys(sectores).flatMap((slug) => routes.filter((r) => r.def.slug === slug));
  for (const route of ordered) {
    const { id, slug } = route.def;
    const source = sectores[slug];
    for (const d of source.boards) {
      const path = paths.find((p) => p.id === id);
      if (!cartel(route, { ...path, name: route.def.name }, d, slug))
        throw Error('Falta el cartel ' + slug + ' en ' + d);
    }
    for (const d of source.guns) {
      const p = sitio(route, id, d, false);
      if (!p) throw Error('Falta un cañón en ' + slug + ' · ' + d);
      const fan = source.fans?.includes(Math.abs(d));
      guns.push([cm(p.x), cm(p.z), giro(p.yaw - p.side * 1.17), fan ? 1 : 0]);
      reservar(p.x, p.z, 4.2);
    }
  }
  for (const route of ordered) {
    for (const [a, b, preferida] of sectores[route.def.slug].nets) {
      // Si una bifurcación atraviesa casi todo el tramo, probar el otro lado.
      const options = [preferida, -preferida].map((side) => {
        const parts = paños(route, a, b, side, libre);
        const length = parts.reduce((sum, p) => sum + p.at(-1).d - p[0].d, 0);
        return { side, parts, score: length * (side === preferida ? 1.4 : 1) };
      });
      const { parts, side } = options.sort((a, b) => b.score - a.score)[0];
      for (const part of parts) {
        spans.push({ route, side, start: part[0].d, end: part.at(-1).d });
        nets.push(part.flatMap((p) => [cm(p.x), cm(p.z)]));
        for (const p of part) reservar(p.x, p.z, 1.3);
      }
    }
  }
  for (const name of junctions) {
    // Los alias de OSM pueden faltar en los rótulos del plano. Usar el
    // mismo nombre, dificultad y primer ramal que al elegir la bajada.
    const ficha = fichas.find((f) => f.name === name);
    const path = paths.find((p) => p.id === ficha.sections[0][0]);
    const c = medir(path);
    cartel(c, { ...path, name, level: ficha.level }, -Math.min(c.length / 2, 23), null);
  }

  for (const [key, limit] of previstas) {
    const f = fichas.find((t) => t.key === key);
    const ejes = f.sections
      .filter(([id]) => !f.shared?.includes(id))
      .map(([id, a, b]) => {
        const path = paths.find((p) => p.id === id);
        if (a !== 0 || b !== path.line.length - 1) throw Error('Revisar el tramo de innivación de ' + key);
        return { id, ...medir(path) };
      });
    const length = ejes.reduce((s, c) => s + c.length, 0);
    const step = Math.max(55, length / limit);
    // En caminos con arquetas más espaciadas queda margen para sortear
    // las curvas. Dos desplazamientos opuestos deben dejar al menos 40 m.
    const shifts = [0, 5, -5, 10, -10, 15, -15];
    if (step >= 80) shifts.push(20, -20);
    let start = 0,
      prev = -Infinity,
      side = 1;
    for (const c of ejes) {
      for (let d = (Math.ceil(start / step - 0.5) + 0.5) * step - start; d < c.length; d += step) {
        // Mantener la misma orilla siempre que sea posible. Dejar huecos
        // en los enlaces, junto a edificios y en los cambios de talud.
        let placed = false;
        for (const sign of [side, -side]) {
          for (const shift of shifts) {
            const s = d + shift;
            if (s < 14 || s > c.length - 14 || start + s - prev < 40) continue;
            const off = sign * (edgeAt(c.id, s, sign) + 1.55);
            const q = c.at(s, off),
              p = c.at(s);
            if (!libre(q.x, q.z, 0.68)) continue;
            const height = (dx, dz) => snow.height(q.x + dx, q.z + dz);
            if (Math.abs(height(0, 0) - snow.height(p.x, p.z)) > 0.56 * Math.abs(off)) continue;
            if (Math.hypot(height(1, 0) - height(-1, 0), height(0, 1) - height(0, -1)) > 1.45) continue;
            guns.push([cm(q.x), cm(q.z), giro(q.yaw - sign * 1.17), 0, c.id]);
            reservar(q.x, q.z, 4.2);
            side = sign;
            prev = start + s;
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
      start += c.length;
    }
  }
  return { boards, nets, guns, fenced };
}
