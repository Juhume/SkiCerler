// Se carga sólo al pedir un informe remoto en el equipo del operador.
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { destination, remoteReader } from './remoto.mjs';

export async function operator(env = process.env) {
  if (env.CERLER_PG_LECTURA || env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL) return remoteReader(env);
  const path = join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'skicerler', 'negocio.json');
  const file = await open(path, 'r').catch(() => {
    throw Error('Falta la conexión de lectura. Consulta NEGOCIO.md.');
  });
  try {
    const stat = await file.stat();
    if (!stat.isFile() || (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o077)))
      throw Error('El archivo de lectura debe ser privado (permisos 600).');
    let url;
    try {
      url = JSON.parse(await file.readFile('utf8'))[destination(env)];
    } catch {
      throw Error('Archivo de lectura no válido.');
    }
    if (typeof url !== 'string' || !url) throw Error('Falta la conexión de lectura para este entorno.');
    return remoteReader({ ...env, CERLER_PG_LECTURA: url });
  } finally {
    await file.close();
  }
}
