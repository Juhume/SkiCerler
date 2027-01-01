// Serie reproducible para explorar el informe sin conectarse a ningún almacén.
import { aggregate, days, report } from './agregados.mjs';

export function sample(now = Date.now()) {
  const data = new Map();
  let seed = 1848;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const invite = () => [
    pick(['whatsapp', 'whatsapp', 'sistema', 'copiar', 'telegram', 'correo']),
    pick(['sin', 'sin', 'amigos', 'amigos', 'familia', 'club', 'publico', 'grupo']),
    pick(['meta', 'meta', 'portada', 'portada', 'pausa', 'ayuda']),
  ];
  for (const date of days(now).reverse()) {
    const midnight = Date.parse(date + 'T00:00Z');
    const weekend = [0, 6].includes(new Date(midnight).getUTCDay());
    const total = Math.round((weekend ? 160 : 60) + 75 * rand());
    for (let i = 0; i < total; i++) {
      const ms = midnight + Math.floor(4 + 18 * rand()) * 3600000;
      if (ms > now) continue;
      const at = Math.floor(ms / 3600000);
      const device = pick([
        'movil',
        'movil',
        'movil',
        'movil',
        'movil',
        'movil',
        'ordenador',
        'ordenador',
        'tableta',
        'otro',
      ]);
      const via =
        rand() < 0.26
          ? invite()
          : [pick(['buscador', 'social', 'directa', 'directa', 'externa', 'interna']), 'sin', 'sin'];
      const entry = (event) => [at, event, ...via];
      const rows = [entry('visita')];
      const play = rand() < 0.71,
        finish = play && rand() < 0.62;
      if (play) rows.push(entry('inicio'));
      if (finish) rows.push(entry('meta'));
      if (play && rand() < 0.29) rows.push(entry('repite'));
      if (rand() < 0.24) {
        const path = invite();
        if ((!play && path[2] === 'pausa') || (!finish && path[2] === 'meta')) path[2] = 'portada';
        rows.push([at, 'panel', 'sin', 'sin', path[2]]);
        if (rand() < 0.75) {
          const outcome =
            rand() < 0.03
              ? 'error'
              : path[0] === 'copiar'
                ? 'copiado'
                : path[0] === 'sistema'
                  ? rand() < 0.25
                    ? 'cancelacion'
                    : 'nativo'
                  : 'salida';
          rows.push([at, 'intento', ...path], [at, outcome, ...path]);
          // La misma visita puede probar otro canal o enviar dos enlaces.
          const copy = path[0] !== 'copiar' && rand() < 0.22;
          if (copy) {
            for (const step of ['intento', 'copiado']) rows.push([at, step, 'copiar', path[1], path[2]]);
          }
          if (copy || !['error', 'cancelacion'].includes(outcome)) rows.push(entry('recomienda'));
        }
      }
      const result = aggregate([1, device, rows], ms).get(date);
      if (!data.has(date)) data.set(date, new Map());
      const target = data.get(date);
      for (const [key, n] of result) target.set(key, (target.get(key) || 0) + n);
    }
  }
  return { ...report(data, now), sample: true };
}
