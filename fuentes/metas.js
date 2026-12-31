import { raceTime, hundredths } from './esqui.js';
import { t } from './idioma.js';

// Tres metas por pista, de terminarla bien a bajarla rápido. Se leen de los
// resultados guardados, así que las marcas de versiones anteriores cuentan.
// El primer resultado es la bajada recién terminada: `done` dice si la meta
// se ha conseguido alguna vez y `now`, si ha sido en esa bajada.
// El tiempo sale de `target`, que deja cerca de un 5 % sobre una bajada
// agachada y sin fallos en cualquiera de las tres nieves. Se compara en
// centésimas, como se lee en la hoja.
export function metas(course, records) {
  const [last] = records;
  const runs = records.filter(Boolean);
  const gates = course.gates.length;
  const { target } = course.def;
  const goal = (id, text, met) => ({ id, text, done: runs.some(met), now: !!last && met(last) });
  const list = [
    goal('pista', t('meta.sinSalirte'), (r) => r.recovered === 0),
    goal('puertas', t('meta.todas'), (r) => r.pass === gates),
  ];
  if (target)
    list.push(goal('tiempo', t('meta.bajarDe', { tiempo: raceTime(target) }), (r) => hundredths(r.time) < hundredths(target)));
  return list;
}
