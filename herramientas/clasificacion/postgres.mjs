import { neon } from '@neondatabase/serverless';
import { leaderboard } from './marcas.mjs';

// Los parámetros no se interpolan en el texto de la consulta. Sólo cambia
// la sintaxis de las referencias entre SQLite y PostgreSQL.
export function statement(sql) {
  let index = 0;
  return sql.replaceAll('?', () => '$' + ++index);
}

export function remote(env = process.env) {
  if (!env.CERLER_PG_CLASIFICACION) return null;
  const environment = env.VERCEL_ENV === 'production' ? 'produccion' : 'pruebas';
  const fetchOptions = { redirect: 'error', cache: 'no-store' };
  const options = () => ({ fetchOptions: { ...fetchOptions, signal: AbortSignal.timeout(7000) } });
  let sql;
  const connect = () => (sql ??= neon(env.CERLER_PG_CLASIFICACION));
  return leaderboard(
    {
      table: 'clasificacion.marcas',
      query: (text, params) => connect().query(statement(text), params, options()),
      batch: (queries) =>
        connect().transaction(
          queries.map(([text, params]) => sql.query(statement(text), params)),
          options()
        ),
    },
    environment
  );
}
