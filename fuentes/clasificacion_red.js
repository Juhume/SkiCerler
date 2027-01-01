import {
  RULES,
  PAGE_SIZE,
  validAlias,
  validCountry,
  validKey,
  validRival,
} from './reglas_clasificacion.js';

// La identidad se crea al publicar por primera vez. La consulta pública,
// un reto recibido y el panel de audiencia no crean identificadores.
const storageKey = 'cerler.clasificacion.1';

export function profile() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (validKey(data?.key) && validAlias(data.alias) && validCountry(data.country)) return data;
  } catch {
    // Con el almacenamiento bloqueado se sigue pudiendo consultar y competir.
  }
  return null;
}

export function remember(alias, country) {
  const prior = profile();
  const key =
    prior?.key ??
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => n.toString(16).padStart(2, '0')).join('');
  // Si el servidor guarda la marca aunque se pierda la respuesta, el jugador
  // debe conservar la posibilidad de reconocerla y retirarla.
  localStorage.setItem(storageKey, JSON.stringify({ key, alias, country }));
  if (profile()?.key !== key) throw Error('storage');
  return key;
}

export function forget(key) {
  if (profile()?.key === key) localStorage.removeItem(storageKey);
}

export function challengeURL(url, course, id) {
  const link = new URL('./', url);
  link.username = link.password = '';
  link.searchParams.set('reto', course);
  if (validRival(id)) link.searchParams.set('rival', id);
  return link.href;
}

function score(entry) {
  return (
    validRival(entry?.id) &&
    validAlias(entry.alias) &&
    Number.isSafeInteger(entry.cs) &&
    entry.cs > 0 &&
    entry.cs < 360000
  );
}

function row(entry) {
  return (
    score(entry) &&
    validCountry(entry.country) &&
    Number.isSafeInteger(entry.rank) &&
    entry.rank > 0 &&
    Number.isSafeInteger(entry.penalty) &&
    entry.penalty >= 0
  );
}

export function validBoard(data, request, circuits) {
  const known = (slug) => circuits.some((c) => c.slug === slug);
  const day = (value) =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
  return (
    data &&
    data.weekly === request.weekly &&
    data.page === (request.page ?? 0) &&
    known(data.week?.course) &&
    day(data.week.start) &&
    day(data.week.end) &&
    data.course === (request.weekly ? data.week.course : request.course) &&
    Number.isSafeInteger(data.total) &&
    data.total >= 0 &&
    (data.total ? validRival(data.leader) : data.leader === null) &&
    (data.me === null ||
      (row(data.me) &&
        Number.isSafeInteger(data.me.page) &&
        data.me.page >= 0 &&
        data.me.page * PAGE_SIZE < data.total)) &&
    Array.isArray(data.entries) &&
    data.entries.length <= PAGE_SIZE &&
    data.entries.every(row)
  );
}

export async function request(data, timeout = 10000, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch('/api/clasificacion', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, rules: RULES }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const error = new Error('HTTP');
      error.status = response.status;
      if (response.status === 409) error.changedWeek = (await response.json()).error === 'week';
      throw error;
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

// El fantasma sólo guía el dibujo y los parciales. Comprobar el formato
// antes de entregarlo al mismo interpolador que el de una marca personal.
export async function loadRival(course, id, timeout, signal) {
  const data = await request({ action: 'ghost', course, id }, timeout, signal);
  if (
    !score(data) ||
    data.id !== id ||
    typeof data.weekly !== 'boolean' ||
    !Array.isArray(data.frames) ||
    data.frames.length < 2 ||
    data.frames.length > 4000 ||
    !data.frames.every((f) => Array.isArray(f) && f.length === 28 && f.every(Number.isFinite)) ||
    !Array.isArray(data.splits) ||
    data.splits.length !== 3 ||
    !data.splits.every(Number.isFinite)
  )
    throw Error('ghost');
  return {
    alias: data.alias,
    time: data.cs / 100,
    frames: data.frames,
    splits: data.splits,
    weekly: data.weekly,
  };
}
