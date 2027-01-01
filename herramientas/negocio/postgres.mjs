// Sólo para la función y el operador. Cada lote usa una sentencia HTTPS,
// sin conexiones persistentes ni reintentos de incrementos ya enviados.
import { neon } from '@neondatabase/serverless';
import { report } from './agregados.mjs';

function connection(url) {
  let sql;
  return async (query, params) => {
    try {
      sql ??= neon(url);
      return await sql.query(query, params, {
        fetchOptions: { signal: AbortSignal.timeout(6000), redirect: 'error', cache: 'no-store' },
      });
    } catch {
      // Algunos errores del controlador reproducen parte de la conexión.
      throw Error('No se pudo acceder a los contadores de PostgreSQL');
    }
  };
}

export function postgresWriter(url, destination) {
  const query = connection(url);
  return {
    async add(data) {
      const rows = [];
      for (const [dia, bucket] of data) for (const [campo, n] of bucket) rows.push({ dia, campo, n });
      const result = await query('SELECT cerler.sumar($1, $2::jsonb) AS filas', [
        destination,
        JSON.stringify(rows),
      ]);
      if (result.length !== 1 || result[0].filas !== rows.length)
        throw Error('Escritura incompleta de contadores');
    },
  };
}

export function postgresReader(url, destination) {
  const query = connection(url);
  return async (now = Date.now()) => {
    const data = new Map();
    const rows = await query('SELECT dia, campo, n FROM cerler.leer($1)', [destination]);
    for (const { dia, campo, n } of rows) {
      const value = Number(n);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dia) ||
        typeof campo !== 'string' ||
        !Number.isSafeInteger(value) ||
        value <= 0 ||
        data.get(dia)?.has(campo)
      )
        throw Error('Contador no válido');
      if (!data.has(dia)) data.set(dia, new Map());
      data.get(dia).set(campo, value);
    }
    return { ...report(data, now), remote: destination };
  };
}
