// El reloj de la carrera es acumulado. Comparar duraciones en centésimas
// evita anunciar mejoras de 0,00 s y no altera los tiempos del fantasma.
function durations(splits) {
  return splits.map((t, i) => Math.round((t - (splits[i - 1] ?? 0)) * 100 + 1e-8));
}

function valid(times, course) {
  return (
    Array.isArray(times) &&
    times.length === course.splits.length &&
    course.splits.every((end, i) => {
      const meters = end - (course.splits[i - 1] ?? 0);
      // Rechazar también datos dañados de unas pocas centésimas para cientos
      // de metros. El límite en nieve es 55 m/s. Dejar margen para el vuelo.
      return Number.isSafeInteger(times[i]) && times[i] >= (100 * meters) / 80;
    })
  );
}

// Exigir la bajada limpia completa. Saltarse una puerta justo antes del
// parcial puede dar velocidad de entrada al siguiente tramo.
function cleanTimes(run, result) {
  if (
    !result ||
    result.mode !== run.mode ||
    result.surface !== run.surface ||
    result.recovered !== 0 ||
    result.penalty !== 0 ||
    result.pass !== run.course.gates.length ||
    !Array.isArray(result.gates) ||
    result.gates.length !== result.pass ||
    !result.gates.every((g) => g?.[2] === true) ||
    !Array.isArray(result.splits) ||
    !result.splits.every(Number.isFinite) ||
    result.splits.at(-1) !== result.time ||
    result.clock !== result.time
  )
    return null;
  const times = durations(result.splits);
  return valid(times, run.course) ? times : null;
}

function faster(a, b) {
  if (!a || !b) return a ?? b;
  return a.map((t, i) => Math.min(t, b[i]));
}

// Para una repetición solo sirve una trazada que se pueda reproducir.
// Los mejores tiempos de distintos intentos no forman un fantasma real.
export function referenciaTramo(run,last,best,entry) {
  const i=entry.sector;
  const record=cleanTimes(run,best) && best.frames?.length ? best : last;
  const offset=record===last ? entry.clock : record.splits[i-1]??0;
  const end=record===last ? run.sectors[i+1]?.clock??record.clock : record.splits[i];
  return {record,offset,time:end-offset,personal:record!==last};
}

// La puerta más ajustada de ese tramo queda preparada en «Practicar».
function nextGoal(run, result, times, best) {
  const { course, outcomes } = run;
  const section = (i) => course.splits.findIndex((end) => course.gates[i].d <= end);
  const missed = outcomes.findIndex((o) => !o.ok);
  if (missed >= 0) return { index: section(missed), gate: missed };

  const closest = (index) => {
    let gate = -1,
      tightest = -1;
    outcomes.forEach((o, i) => {
      if (index != null && section(i) !== index) return;
      const ratio = Math.abs(o.gap) / course.gates[i].r;
      if (ratio > tightest) {
        tightest = ratio;
        gate = i;
      }
    });
    return gate;
  };
  if (!times) {
    // Sin puertas falladas, el primer aumento de penalización de la
    // repetición (10 Hz) señala el tramo en el que hubo que volver a pista.
    const frame = result.frames?.findIndex((f) => f[8] > 0) ?? -1;
    const index = result.splits.findIndex((t) => t > frame / 10);
    return { index, gate: closest(index) };
  }
  const loss = times.map((t, i) => t - best[i]);
  const gap = Math.max(...loss);
  const index = gap ? loss.indexOf(gap) : section(closest());
  // Un paso de medio segundo como máximo. Al igualar o mejorar los tres
  // parciales, la propuesta es repetir un tiempo que ya se ha conseguido.
  const gain = Math.min(50, gap);
  return { index, gate: closest(index), gain, target: times[index] - gain };
}

export class SplitBests {
  constructor(read, store) {
    this.read = read;
    this.store = store;
    this.session = new Map();
  }
  finish(recordKey, run, result, previous) {
    if (!run.completed || run.freeSki || run.drill || run.outcomes.length !== run.course.gates.length)
      return null;
    const key = 'parciales.' + recordKey;
    const loaded = this.read(key, null);
    const stored = valid(loaded, run.course) ? loaded : null;
    // Al estrenar los parciales, aprovechar la marca limpia que ya existía.
    // La memoria de sesión conserva las mejoras si falla localStorage.
    const before = faster(faster(stored, this.session.get(key)), cleanTimes(run, previous));
    const times = cleanTimes(run, result);
    const best = faster(before, times);
    let saved = true;
    if (best) {
      this.session.set(key, best);
      if (best.some((t, i) => t !== stored?.[i])) saved = this.store(key, best);
    }
    const gains = times && before ? times.map((t, i) => before[i] - t) : null;
    return { times, best, gains, saved, goal: nextGoal(run, result, times, best) };
  }
}
