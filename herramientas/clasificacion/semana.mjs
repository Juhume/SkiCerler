// Lunes a domingo en Cerler. Las operaciones de calendario se hacen sobre
// fechas civiles para que los dos cambios de hora no desplacen el relevo.
const localDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const day = 86400000;
const first = Date.UTC(2026, 11, 28);
const rotation = ['tempestades', 'cogulla', 'ampriu', 'labert', 'marmotas', 'quebrantahuesos'];
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

export function weekAt(now) {
  const today = Date.parse(localDay.format(now) + 'T00:00:00Z');
  const index = Math.floor((today - first) / (7 * day));
  const start = first + index * 7 * day;
  const n = rotation.length;
  return { course: rotation[((index % n) + n) % n], start: iso(start), end: iso(start + 6 * day) };
}
