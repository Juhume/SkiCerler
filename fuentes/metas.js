import { raceTime } from './esqui.js';

// Tres metas por pista, de terminarla bien a bajarla rápido. Se leen de los
// resultados guardados, así que las marcas de versiones anteriores cuentan.
// El tiempo sale de `target`, que deja cerca de un 5 % sobre una bajada
// agachada y sin fallos en cualquiera de las tres nieves.
export function metas(course, records) {
  const runs = records.filter(Boolean);
  const gates = course.gates.length;
  const { target } = course.def;
  const list = [
    { id: 'pista', text: 'Sin salirte', done: runs.some((r) => r.recovered === 0) },
    { id: 'puertas', text: 'Todas las puertas', done: runs.some((r) => r.pass === gates) },
  ];
  if (target)
    list.push({
      id: 'tiempo',
      text: 'Bajar de ' + raceTime(target),
      done: runs.some((r) => r.time < target),
    });
  return list;
}
