import referencias from '../../datos/referencias.json' with { type: 'json' };
import circuitos from '../../datos/circuitos.json' with { type: 'json' };
import estacion from '../../datos/estacion.json' with { type: 'json' };
import { TrailSigns } from '../../fuentes/balizas.js';
import { CIRCUITS } from '../../fuentes/circuitos.js';
import { SkiRun } from '../../fuentes/esqui.js';
import { Walkways } from '../../fuentes/paseo.js';
import { Course, PreparedSnow } from '../../fuentes/pista.js';
import { replayRace } from '../../fuentes/registro_carrera.js';
import { SkiLifts } from '../../fuentes/remontes.js';

// Lo fijo de la montaña se prepara una vez y sólo cuando hace falta. Para
// chocar basta lo construido: ni el bosque ni el relieve cuentan en carrera.
const courses = new Map();
let space;

// Una bajada como la que empieza en el juego, o null si no hay tal pista.
export function startRace(slug) {
  const def = CIRCUITS.find((circuit) => circuit.slug === slug);
  if (!def) return null;
  if (!courses.has(slug))
    courses.set(slug, new Course(referencias.paths, new PreparedSnow(circuitos[def.id]), def));
  space ??= new Walkways({
    dem: null,
    data: estacion,
    forest: { cells: [] },
    trails: new TrailSigns(),
    lifts: new SkiLifts(estacion.lifts, estacion.houses),
    lodges: { items: [] },
  });
  const run = new SkiRun(courses.get(slug), 'libre');
  run.collision = () => (space.fixed(run.x, run.z, run.height) ? null : 'fixed');
  return run;
}

// Repite la bajada con la física del juego y devuelve lo que daría
// SkiRun.result() en la meta, o null si la prueba es falsa o está rota. Del
// resultado que diga el jugador no se lee nada.
export function verifyRace(slug, proof) {
  const run = startRace(slug);
  return run && replayRace(run, proof) ? run.result() : null;
}
