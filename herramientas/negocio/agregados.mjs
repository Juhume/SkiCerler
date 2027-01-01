// El receptor sólo acepta categorías conocidas. Los informes nunca necesitan
// una lista de navegaciones, usuarios o destinatarios individuales.
import { channels, devices, audiences, places, sources } from '../../fuentes/canales.js';

export const retention = 30;
const hour = 3600000;
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});
function slot(ms) {
  const p = Object.fromEntries(clock.formatToParts(ms).map(({ type, value }) => [type, value]));
  return [p.year + '-' + p.month + '-' + p.day, p.hour];
}
export function days(now = Date.now()) {
  const today = Date.parse(slot(now)[0] + 'T00:00:00Z');
  return Array.from({ length: retention }, (_, i) =>
    new Date(today - i * 24 * hour).toISOString().slice(0, 10)
  );
}
// Medianoche peninsular al abandonar la ventana, incluso con cambio de hora.
export function expires(day) {
  const utc = Date.parse(day + 'T00:00:00Z') + retention * 24 * hour;
  return (utc - Number(slot(utc)[1]) * hour) / 1000;
}
const milestones = ['visita', 'inicio', 'meta', 'repite', 'recomienda'];
const outcomes = ['intento', 'cancelacion', 'error', 'copiado', 'nativo', 'salida'];

function validRoute(event, via, group, place) {
  if (![event, via, group, place].every((x) => typeof x === 'string') || !Object.hasOwn(audiences, group))
    return false;
  const entry = milestones.includes(event);
  if (entry && Object.hasOwn(sources, via)) return group === 'sin' && place === 'sin';
  if (!Object.hasOwn(places, place)) return false;
  if (event === 'panel') return via === 'sin' && group === 'sin';
  if (!Object.hasOwn(channels, via)) return false;
  if (entry) return true;
  if (!outcomes.includes(event)) return false;
  if (event === 'copiado') return via === 'copiar';
  if (event === 'nativo' || event === 'cancelacion') return via === 'sistema';
  if (event === 'salida') return ['whatsapp', 'telegram', 'correo'].includes(via);
  return true;
}

// Formato versión 1. Cada cruce se guarda por separado. Nunca se almacena
// una fila que reúna dispositivo, público, origen y hora de una visita.
export function aggregate(batch, now = Date.now()) {
  if (!Array.isArray(batch) || batch.length !== 3) return;
  const [version, device, rows] = batch;
  if (
    version !== 1 ||
    typeof device !== 'string' ||
    !Object.hasOwn(devices, device) ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 12
  )
    return;
  const result = new Map(),
    seen = new Set(),
    labels = new Map();
  const current = Math.floor(now / hour);
  for (const item of rows) {
    if (!Array.isArray(item) || item.length !== 5) return;
    const [at, event, via, group, place] = item;
    if (!Number.isSafeInteger(at) || !validRoute(event, via, group, place)) return;
    if (milestones.includes(event)) {
      if (seen.has(event)) return;
      seen.add(event);
    }
    // Tolerar un reloj incorrecto sin dejar que el cliente elija claves
    // de otros días. Una bajada que cruce la hora conserva ambos tramos.
    const key = at >= current - 24 && at <= current ? at : current;
    if (!labels.has(key)) labels.set(key, slot(key * hour));
    const [day, h] = labels.get(key);
    if (!result.has(day)) result.set(day, new Map());
    const counters = result.get(day);
    const add = (axis, code) => {
      const name = axis + ':' + code + ':' + event;
      counters.set(name, (counters.get(name) || 0) + 1);
    };
    add('total', 'todas');
    add('hora', h);
    add('equipo', device);
    if (via !== 'sin') add('canal', via);
    if (place !== 'sin') add('lugar', place);
    if (Object.hasOwn(channels, via)) {
      if (event === 'visita') add('horaEnlace', h);
      if (event === 'visita' || outcomes.includes(event)) add('horaCanal', via + '.' + h);
      if (event === 'visita' || event === 'inicio' || event === 'meta')
        add('equipoCanal', via + '.' + device);
      add('publico', group);
      add('enlace', via + '.' + group);
    }
  }
  return result;
}

export function report(data, now = Date.now()) {
  const dates = days(now);
  return {
    schema: 'cerler.negocio/1',
    zone: 'Europe/Madrid',
    generated: new Date(now).toISOString(),
    days: dates.map((day) => ({ day, counts: Object.fromEntries(data.get(day) || []) })),
  };
}
