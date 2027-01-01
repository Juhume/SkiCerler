import { randomBytes } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { RULES, PAGE_SIZE } from '../../fuentes/reglas_clasificacion.js';

const publicId = () => randomBytes(12).toString('hex');
const globalPeriod = '*';

// Las dos bases usan la misma consulta. Nunca salen las claves del jugador
// ni se lee la trayectoria al consultar una clasificación.
export function leaderboard(db, environment) {
  const table = db.table;
  return {
    async list(course, week, weekly, player, page) {
      const first = page * PAGE_SIZE + 1;
      // Leer por índice la página, la primera marca y la propia. UNION
      // quita duplicados. El puesto sólo depende de los tiempos mejores.
      // Para localizar la fila cuentan también los empatados hasta ese id.
      // Todo se calcula sobre la misma instantánea, incluso si hay mejoras.
      const rows = await db.query(
        `WITH tabla AS NOT MATERIALIZED (
          SELECT id, alias, pais, tiempo, penalizacion, jugador FROM ${table}
          WHERE entorno = ? AND reglas = ? AND pista = ? AND periodo = ?
        ), pagina AS (
          SELECT * FROM tabla ORDER BY tiempo, id LIMIT ? OFFSET ?
        ), primera AS (
          SELECT * FROM tabla ORDER BY tiempo, id LIMIT 1
        ), seleccion AS (
          SELECT * FROM pagina
          UNION SELECT * FROM primera
          UNION SELECT * FROM tabla WHERE jugador = ?
        )
        SELECT id, alias, pais, tiempo, penalizacion,
               CASE WHEN jugador = ? THEN 1 ELSE 0 END AS propio,
               (SELECT COUNT(*) FROM tabla t WHERE t.tiempo < s.tiempo) AS anteriores,
               (SELECT COUNT(*) FROM tabla t WHERE t.tiempo = s.tiempo AND t.id <= s.id) AS empate,
               (SELECT COUNT(*) FROM tabla) AS total
        FROM seleccion s ORDER BY tiempo, id`,
        [
          environment,
          RULES,
          course,
          weekly ? week.start : globalPeriod,
          PAGE_SIZE,
          first - 1,
          player,
          player,
        ]
      );
      const entries = [];
      let me = null;
      for (const row of rows) {
        const ahead = Number(row.anteriores);
        const position = ahead + Number(row.empate);
        const entry = {
          id: row.id,
          alias: row.alias,
          country: row.pais,
          cs: row.tiempo,
          penalty: row.penalizacion,
          rank: ahead + 1,
        };
        // Un empate puede ocupar dos páginas. La fila, no el puesto que
        // comparten los empatados, señala dónde está la marca del jugador.
        if (row.propio) me = { ...entry, page: Math.floor((position - 1) / PAGE_SIZE) };
        if (position >= first && position < first + PAGE_SIZE) entries.push(entry);
      }
      // La primera fila viene en todas las páginas. Se puede retar al líder
      // desde el propio puesto sin tener que volver al principio de la lista.
      const leader = rows[0]?.id ?? null;
      return { course, week, weekly, page, entries, me, leader, total: Number(rows[0]?.total ?? 0) };
    },

    async save(course, week, player, alias, country, cs, result) {
      // Los controles sólo viajan para verificar. Se guarda la silueta que
      // calcula el servidor y los parciales, nunca el cuerpo enviado.
      const track = { frames: result.frames, splits: result.splits };
      const ghost = deflateRawSync(JSON.stringify(track)).toString('base64');
      const periods = [globalPeriod];
      if (week.course === course) periods.push(week.start);
      const params = periods.flatMap((period) => [
        environment,
        RULES,
        course,
        period,
        player,
        publicId(),
        alias,
        country,
        cs,
        result.penalty,
        ghost,
      ]);
      // Conservar el id público al mejorar: el enlace sigue retando a la
      // mejor marca. Ni una repetición ni un envío concurrente la empeoran.
      const [saved] = await db.batch([
        [
          `INSERT INTO ${table} (entorno,reglas,pista,periodo,jugador,id,alias,pais,tiempo,penalizacion,fantasma)
          VALUES ${periods.map(() => '(?,?,?,?,?,?,?,?,?,?,?)').join(',')}
          ON CONFLICT (entorno,reglas,pista,periodo,jugador) DO UPDATE SET
            alias = excluded.alias, pais = excluded.pais, tiempo = excluded.tiempo,
            penalizacion = excluded.penalizacion, fantasma = excluded.fantasma
          WHERE marcas.tiempo > excluded.tiempo
          RETURNING periodo`,
          params,
        ],
        [
          `DELETE FROM ${table} WHERE entorno = ? AND periodo <> '*' AND periodo < ?`,
          [environment, week.start],
        ],
      ]);
      return {
        global: saved.some((r) => r.periodo === globalPeriod),
        weekly: saved.some((r) => r.periodo === week.start),
      };
    },

    async ghost(course, week, id) {
      const [row] = await db.query(
        `SELECT alias, tiempo, periodo, fantasma FROM ${table}
          WHERE entorno = ? AND reglas = ? AND pista = ? AND id = ? AND periodo IN ('*', ?)`,
        [environment, RULES, course, id, week.start]
      );
      if (!row) return null;
      const data = inflateRawSync(Buffer.from(row.fantasma, 'base64'), {
        maxOutputLength: 2 * 1024 * 1024,
      });
      const { frames, splits } = JSON.parse(data);
      return { id, alias: row.alias, cs: row.tiempo, weekly: row.periodo !== globalPeriod, frames, splits };
    },

    async remove(player) {
      // También las marcas con una física anterior y las semanas caducadas.
      await db.query(`DELETE FROM ${table} WHERE entorno = ? AND jugador = ?`, [environment, player]);
    },
  };
}
