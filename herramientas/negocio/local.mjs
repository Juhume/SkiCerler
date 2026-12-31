import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { days, report } from './agregados.mjs';

export const database = '.cache/negocio/audiencia.sqlite';
export function local(file = database) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=25;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS contadores(
      dia TEXT NOT NULL, campo TEXT NOT NULL, n INTEGER NOT NULL,
      PRIMARY KEY (dia,campo)
    ) WITHOUT ROWID;
  `);
  const upsert = db.prepare(
    'INSERT INTO contadores VALUES(?,?,?) ON CONFLICT(dia,campo) DO UPDATE SET n=n+excluded.n'
  );
  const prune = db.prepare('DELETE FROM contadores WHERE dia < ?');
  const counts = db.prepare('SELECT dia,campo,n FROM contadores ORDER BY dia,campo');
  let last;
  const expire = (now) => {
    const cutoff = days(now).at(-1);
    if (cutoff === last) return;
    prune.run(cutoff);
    last = cutoff;
  };
  return {
    add(data, now = Date.now()) {
      expire(now);
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [day, bucket] of data) for (const [key, n] of bucket) upsert.run(day, key, n);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    read(now = Date.now()) {
      expire(now);
      const data = new Map();
      for (const { dia, campo, n } of counts.iterate()) {
        if (!data.has(dia)) data.set(dia, new Map());
        data.get(dia).set(campo, n);
      }
      return report(data, now);
    },
    close() {
      db.close();
    },
  };
}
