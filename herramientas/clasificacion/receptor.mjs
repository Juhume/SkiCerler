import { createHash } from 'node:crypto';
import { CIRCUITS } from '../../fuentes/circuitos.js';
import { hundredths } from '../../fuentes/esqui.js';
import {
  RULES,
  validAlias,
  validCountry,
  validKey,
  validRival,
} from '../../fuentes/reglas_clasificacion.js';
import { MAX_PROOF_BYTES } from '../../fuentes/registro_carrera.js';
import { verifyRace } from './verificar.mjs';
import { weekAt } from './semana.mjs';

const courses = new Set(CIRCUITS.map((c) => c.slug));
const maxBytes = MAX_PROOF_BYTES + 1024;
const hash = (key) => createHash('sha256').update(key).digest('hex');
const formats = {
  list: ['course', 'weekly', 'key', 'page'],
  publish: ['course', 'weekly', 'key', 'alias', 'country', 'cs', 'proof'],
  ghost: ['course', 'id'],
  remove: ['key'],
};

// Vercel puede haber leído el JSON. En local, acotar también las peticiones
// sin Content-Length y drenar el resto sin acumularlo en memoria.
async function content(req) {
  if ('body' in req) {
    const data = req.body;
    if (Buffer.byteLength(JSON.stringify(data)) <= maxBytes) return data;
    return;
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length <= maxBytes) chunks.push(chunk);
  }
  if (length <= maxBytes) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function valid(data) {
  const { action, course, weekly, key } = data;
  if (typeof action !== 'string' || !Object.hasOwn(formats, action)) return false;
  const allowed = formats[action];
  if (Object.keys(data).some((k) => k !== 'rules' && k !== 'action' && !allowed.includes(k))) return false;
  if (action === 'remove') return validKey(key);
  if (!courses.has(course)) return false;
  if (action === 'ghost') return validRival(data.id);
  if (typeof weekly !== 'boolean') return false;
  if (action === 'list')
    return (
      (key == null || validKey(key)) && Number.isInteger(data.page) && data.page >= 0 && data.page < 100000
    );
  return (
    validKey(key) &&
    validAlias(data.alias) &&
    validCountry(data.country) &&
    Number.isSafeInteger(data.cs) &&
    data.cs > 0 &&
    data.cs < 360000 &&
    data.proof != null
  );
}

// También la consulta va por POST. La clave privada del navegador no debe
// aparecer en la URL, las cachés, el historial ni los enlaces de reto.
export function raceReceiver(store, { verify = verifyRace, now = Date.now, limit = 60 } = {}) {
  let minute, requests, checks;
  const attempts = new Map();
  return async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, {
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data ?? {}));
    };
    if (req.method !== 'POST') return reply(405);
    const h = req.headers;
    if (
      !h.host ||
      !['https://' + h.host, 'http://' + h.host].includes(h.origin) ||
      (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin')
    )
      return reply(403);
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type'] ?? '')) return reply(415);
    if (Number(h['content-length']) > maxBytes) return reply(413);
    const instant = now();
    const slot = Math.floor(instant / 60000);
    if (slot !== minute) {
      minute = slot;
      requests = checks = 0;
      attempts.clear();
    }
    if (++requests > 1200) return reply(429);
    let data;
    try {
      data = await content(req);
    } catch {
      return reply(400);
    }
    if (data === undefined) return reply(413);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400);
    if (data.rules !== RULES) return reply(409, { error: 'rules' });
    if (!valid(data)) return reply(400);
    if (!store) return reply(503);
    const { course, action, weekly, key } = data;
    const player = key ? hash(key) : null;
    const week = weekAt(instant);
    try {
      if (action === 'remove') {
        await store.remove(player);
        return reply(200);
      }
      if (action === 'ghost') {
        const ghost = await store.ghost(course, week, data.id);
        return ghost ? reply(200, ghost) : reply(404);
      }
      if (action === 'list')
        return reply(200, await store.list(weekly ? week.course : course, week, weekly, player, data.page));
      if (weekly && course !== week.course) return reply(409, { error: 'week' });
      // Presupuesto por proceso y por jugador. Sólo cuentan los intentos de
      // verificación, nunca el tiempo que se tarda en esquiar o en leer la tabla.
      const count = (attempts.get(player) ?? 0) + 1;
      if (count > 8 || ++checks > limit) return reply(429);
      attempts.set(player, count);
      const result = verify(course, data.proof);
      if (!result || hundredths(result.time) !== data.cs) return reply(422);
      const saved = await store.save(
        course,
        week,
        player,
        data.alias,
        data.country,
        hundredths(result.time),
        result
      );
      const board = await store.list(course, week, weekly, player, 0);
      return reply(200, { ...board, saved });
    } catch {
      // No filtrar errores de la conexión ni detalles del almacenamiento.
      return reply(503);
    }
  };
}
