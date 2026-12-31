// Cada navegación consentida aporta una sola visita. No hay identificador de
// usuario ni de sesión. El juego llama a este módulo al cambiar de estado.
import { device, source } from './canales.js';

export const preference = 'cerler.estadisticas.1';
export function allowed(nav, params) {
  return (
    !params.has('medir') &&
    params.get('observar') !== '0' &&
    params.get('negocio') !== '0' &&
    nav.doNotTrack !== '1' &&
    nav.globalPrivacyControl !== true
  );
}

export function audience({ route, hardware, now = Date.now, idle, playing, send }) {
  const events = [];
  const milestones = new Set();
  let active = false,
    waiting,
    quota = 60,
    arrival;
  const note = (event, from = route) => {
    if (!active || quota <= 0 || events.length >= 24) return;
    if (from === route) {
      if (milestones.has(event)) return;
      milestones.add(event);
    }
    // Los hitos pertenecen a la visita incluso si ésta cruza medianoche.
    // Las acciones de compartir llevan la hora en que se realizaron.
    if (event === 'visita') arrival = Math.floor(now() / 3600000);
    events.push([from === route ? arrival : Math.floor(now() / 3600000), event, ...from]);
    quota--;
  };
  function suspend() {
    if (!waiting) return;
    waiting.cancel?.();
    waiting = undefined;
  }
  function flush() {
    suspend();
    // Como máximo dos peticiones pequeñas sin esperas ni reintentos.
    while (active && events.length) {
      const rows = events.splice(0, 12);
      try {
        send(JSON.stringify([1, hardware, rows]));
      } catch {
        /* La partida no depende del receptor. */
      }
    }
  }
  function schedule() {
    if (!events.length || waiting || playing()) return;
    const request = {};
    waiting = request;
    request.cancel = idle(
      () => {
        if (waiting !== request) return;
        waiting = undefined;
        // El jugador ha podido arrancar entre la petición de hueco y su entrega.
        if (!playing()) flush();
      },
      events.length === 1 && events[0][1] === 'visita'
    );
  }
  return {
    get active() {
      return active;
    },
    enable(value) {
      active = value;
      if (!value) {
        suspend();
        // Al revocar el permiso se descartan incluso los hitos ya anotados
        // que aún no han salido. Volver a aceptar no duplica los enviados.
        for (const [, event] of events) milestones.delete(event);
        events.length = 0;
        return;
      }
      note('visita');
      schedule();
    },
    start() {
      note(milestones.has('inicio') ? 'repite' : 'inicio');
    },
    finish() {
      if (milestones.has('inicio')) note('meta');
    },
    share(event, channel) {
      note(event, channel);
      if (['copiado', 'nativo', 'salida'].includes(event)) note('recomienda');
      schedule();
    },
    schedule,
    suspend,
    flush,
  };
}

export function connect(app, changed) {
  const params = new URLSearchParams(location.search);
  if (!allowed(navigator, params)) return;
  let counters,
    choice,
    interactive = false;
  const playing = () =>
    !app.dialog.opened &&
    (app.view !== 'home' ||
      app.day?.active ||
      app.replay?.active ||
      app.watch?.active ||
      app.photo?.active);
  // Dejar libres los primeros segundos de la portada. Si se pulsa Esquiar
  // enseguida, visita, salida y meta viajarán juntas al terminar la bajada.
  function idle(fn, first) {
    let task;
    const delay = setTimeout(
      () => {
        if (globalThis.requestIdleCallback) task = requestIdleCallback(fn, { timeout: 2000 });
        else fn();
      },
      first ? 5000 : 200
    );
    return () => {
      clearTimeout(delay);
      if (task !== undefined) globalThis.cancelIdleCallback?.(task);
    };
  }
  function enable(value) {
    choice = value;
    if (value && (!interactive || document.hidden)) return;
    if (value && !counters) {
      counters = audience({
        route: source(new URL(location.href), document.referrer),
        hardware: device(navigator),
        playing,
        idle,
        send: (body) =>
          fetch('/api/negocio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            mode: 'same-origin',
            referrerPolicy: 'strict-origin',
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            keepalive: true,
            priority: 'low',
          }).catch(() => {}),
      });
    }
    counters?.enable(value);
  }
  try {
    const saved = localStorage.getItem(preference);
    if (saved === 'si' || saved === 'no') choice = saved === 'si';
  } catch {
    /* La elección puede durar sólo hasta la recarga. */
  }
  const leave = () => counters?.flush();
  addEventListener('pagehide', leave);
  addEventListener('storage', (event) => {
    if (event.key !== preference && event.key !== null) return;
    try {
      if (event.storageArea !== localStorage) return;
    } catch {
      return;
    }
    enable(event.newValue === 'si');
    changed();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
    else if (choice) enable(true);
  });
  return {
    // La preferencia se necesita para maquetar la portada. Las estadísticas
    // esperan al primer dibujo jugable, incluso en un arranque muy lento.
    ready() {
      if (interactive) return;
      interactive = true;
      if (choice) enable(true);
      // Una entrada directa puede haber iniciado la bajada durante la carga.
      if (app.view === 'race' && app.run) counters?.start();
    },
    get choice() {
      return choice;
    },
    get counters() {
      return counters;
    },
    choose(value) {
      enable(value);
      try {
        localStorage.setItem(preference, value ? 'si' : 'no');
      } catch {
        /* Sólo esta navegación. */
      }
    },
  };
}
