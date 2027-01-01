import { days, report, expires } from './agregados.mjs';
import { postgresReader, postgresWriter } from './postgres.mjs';

export function destination(env) {
  return env.VERCEL_ENV && env.VERCEL_ENV !== 'production' ? 'pruebas' : 'produccion';
}

// Una tabla de contadores por día, común a todas las instancias.
function connection(env, request) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  // Las visitas a copias de prueba no deben contaminar la serie publicada.
  const preview = destination(env) === 'pruebas';
  const name = (day) => (preview ? 'cerler:negocio:pruebas:1:' : 'cerler:negocio:1:') + day;
  async function commands(path, batch, key) {
    if (!key || !url || new URL(url).protocol !== 'https:')
      throw Error('Falta la conexión privada de Redis');
    const res = await request(new URL(path, url), {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw Error('No se pudo acceder a los contadores');
    const result = await res.json();
    if (
      !Array.isArray(result) ||
      result.length !== batch.length ||
      result.some((x) => x?.error || x?.result == null)
    )
      throw Error('Respuesta incompleta al consultar contadores');
    return result.map((x) => x.result);
  }
  return { name, commands, preview };
}

// La función publicada se compila sólo con la ruta de escritura.
export function remoteWriter(env = process.env, request = fetch) {
  if (env.CERLER_PG_ESCRITURA) return postgresWriter(env.CERLER_PG_ESCRITURA, destination(env));
  const { name, commands } = connection(env, request);
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return {
    async add(data) {
      const batch = [];
      for (const [day, bucket] of data) {
        const key = name(day);
        for (const [field, n] of bucket) batch.push(['HINCRBY', key, field, n]);
        batch.push(['EXPIREAT', key, expires(day)]);
      }
      await commands('/multi-exec', batch, token);
    },
  };
}

function redisReader(env, request) {
  const { name, commands, preview } = connection(env, request);
  const reader =
    env.UPSTASH_REDIS_REST_READ_ONLY_TOKEN ||
    env.KV_REST_API_READ_ONLY_TOKEN ||
    env.UPSTASH_REDIS_REST_TOKEN ||
    env.KV_REST_API_TOKEN;
  return async (now = Date.now(), previous) => {
    // El receptor admite sucesos de las últimas 24 horas. Tres días
    // cubren también el salto del reloj de primavera en la Península.
    const dates = previous ? days(now).slice(0, 3) : days(now);
    const rows = await commands(
      '/pipeline',
      dates.map((day) => ['HGETALL', name(day)]),
      reader
    );
    const data = new Map();
    rows.forEach((row, i) => {
      if (!row || typeof row !== 'object') throw Error('Serie no válida');
      const fields = Array.isArray(row) ? row : Object.entries(row).flat();
      if (fields.length % 2) throw Error('Serie incompleta');
      const bucket = new Map();
      for (let j = 0; j < fields.length; j += 2) {
        const value = Number(fields[j + 1]);
        if (!Number.isSafeInteger(value) || value < 0) throw Error('Contador no válido');
        bucket.set(fields[j], value);
      }
      data.set(dates[i], bucket);
    });
    const result = report(data, now);
    if (previous) result.days.splice(3, result.days.length - 3, ...previous.days.slice(3));
    result.remote = preview ? 'pruebas' : 'produccion';
    return result;
  };
}

export function remoteReader(env = process.env, request = fetch) {
  const read = env.CERLER_PG_LECTURA
    ? postgresReader(env.CERLER_PG_LECTURA, destination(env))
    : redisReader(env, request);
  // Las pestañas del operador comparten la lectura. Una consulta fallida
  // conserva el último informe y permite un nuevo intento al actualizar.
  let latest, updated, pending;
  async function live(now = Date.now()) {
    if (pending) return pending;
    const sameDay = latest && now >= updated && latest.days[0].day === days(now)[0];
    if (sameDay && now - updated < 10000) return latest;
    pending = read(now, sameDay ? latest : null);
    try {
      latest = await pending;
      updated = now;
      return latest;
    } finally {
      pending = null;
    }
  }
  return { read, live };
}
