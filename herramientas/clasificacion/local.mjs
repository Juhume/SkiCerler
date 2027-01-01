import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { leaderboard } from './marcas.mjs';

// El servidor de pruebas nunca escribe en la clasificación publicada.
export function local(file = '.cache/clasificacion/marcas.sqlite') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=1000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS marcas (
      entorno TEXT NOT NULL, reglas TEXT NOT NULL, pista TEXT NOT NULL, periodo TEXT NOT NULL,
      jugador TEXT NOT NULL, id TEXT NOT NULL UNIQUE, alias TEXT NOT NULL, pais TEXT NOT NULL,
      tiempo INTEGER NOT NULL, penalizacion INTEGER NOT NULL, fantasma TEXT NOT NULL,
      PRIMARY KEY(entorno,reglas,pista,periodo,jugador)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS tabla ON marcas(entorno, reglas, pista, periodo, tiempo, id);
    CREATE INDEX IF NOT EXISTS jugador ON marcas(entorno, jugador);
    CREATE INDEX IF NOT EXISTS semanas ON marcas(entorno, periodo) WHERE periodo <> '*';
  `);
  const query = (statement, values) => db.prepare(statement).all(...values);
  function batch(queries) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const rows = queries.map(([sql, params]) => query(sql, params));
      db.exec('COMMIT');
      return rows;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return { ...leaderboard({ table: 'marcas', query, batch }, 'local'), close: () => db.close() };
}
