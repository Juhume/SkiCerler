import { t } from './idioma.js';

// Antes de conocer el número de ficheros, la primera pantalla es indeterminada.
// Después cuenta trabajo terminado, nunca tiempo transcurrido.
const splash = document.querySelector('#splash');
const message = document.querySelector('#boot');
const meter = document.querySelector('#bootMeter');
const count = document.querySelector('#bootCount');

function status(phase, text) {
  const step = { textures: 'texturas', station: 'estacion', render: 'dibujo', ready: 'llegada' }[phase];
  if (step) globalThis.cerlerObserva?.boot(step);
  splash.dataset.phase = phase;
  message.textContent = text;
  count.textContent = '';
}

function mark(now, total) {
  meter.setAttribute('aria-valuemax', total);
  meter.setAttribute('aria-valuenow', now);
  splash.model?.advance(now / total);
}

// Una tarea tras el fotograma permite pintar el texto antes del siguiente
// cálculo síncrono. Una pestaña oculta puede dejar de recibir fotogramas.
function present() {
  if (document.hidden) return;
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const frame = requestAnimationFrame(() => port2.postMessage(null));
    function resume() {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', resume);
      port1.close();
      port2.close();
      resolve();
    }
    port1.onmessage = resume;
    document.addEventListener('visibilitychange', resume);
  });
}

export async function textures(data, read, compact = false) {
  const materials = Object.entries(data.materials);
  const layers = ['light', 'map', 'cover', 'pines', 'horizon'];
  const total = layers.length + materials.length;
  // Un relieve ya leído, las texturas y dos hitos finales de la escena.
  let loaded = 0;
  status('textures', t('carga.texturas'));
  const update = () => {
    count.textContent = loaded + ' / ' + total;
    mark(1 + loaded, total + 3);
  };
  update();
  const load = async ([name, uri]) => {
    const img = await read(uri, name);
    if (splash.dataset.phase === 'textures') {
      loaded++;
      update();
    }
    return img;
  };
  // Limitar las decodificaciones simultáneas durante el arranque en móvil.
  // Conservar el orden de los mapas aunque termine antes la última descarga.
  const queue = [...layers.map((key) => [key, data[key]]), ...materials];
  const images = [];
  let next = 0;
  async function decode() {
    while (next < queue.length) {
      const i = next++;
      images[i] = await load(queue[i]);
    }
  }
  await Promise.all([
    ...Array.from({ length: compact ? 4 : total }, decode),
    document.fonts.load('750 28px Inter').catch(() => {}),
    document.fonts.load('italic 800 36px Barlow').catch(() => {}),
  ]);
  status('station', t('carga.estacion'));
  if (!data.frame) await present();
  return [
    ...images.slice(0, layers.length),
    materials.map(([name], i) => [name, images[layers.length + i]]),
  ];
}

export function painting(data) {
  status('render', t('carga.dibujo'));
  const max = Number(meter.getAttribute('aria-valuemax'));
  mark(max - 1, max);
  if (!data.frame) return present();
}

export async function playable(stage, direct, rig) {
  status('ready', t('carga.lista'));
  const max = Number(meter.getAttribute('aria-valuemax'));
  mark(max, max);
  // El vuelo hasta la montaña espera al primer fotograma del juego. Los accesos
  // directos, una vista incrustada y el movimiento reducido son inmediatos.
  const action = await splash.model?.arrive(direct, rig);
  splash.setAttribute('aria-hidden', 'true');
  splash.inert = true;
  stage.tabIndex = 0;
  stage.classList.add('ready');
  // Un consejo sin responder no se funde con la carga: sigue en la portada.
  splash.model?.tip?.(stage, !direct);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#142633');
  // Retirar la maqueta tras el fundido.
  function release() {
    splash.hidden = true;
    splash.model?.dispose();
    delete splash.model;
  }
  let gone;
  if (direct || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) release();
  // Si el vuelo ha terminado, el papel se deshace sobre la montaña. Quien lo
  // omite pasa directamente al juego.
  else if (action === undefined && splash.model) gone = splash.model.melt(rig).then(release);
  else {
    const fade = splash.getAnimations().filter((a) => a.transitionProperty === 'opacity');
    if (fade.length) gone = Promise.allSettled(fade.map((a) => a.finished)).then(release);
    else release();
  }
  return { action, gone };
}

export function failed() {
  splash.model?.stop();
  splash.model?.dispose();
  const failedTexture = splash.dataset.phase === 'textures';
  status('error', t(failedTexture ? 'carga.errorTextura' : 'carga.errorEstacion'));
  meter.hidden = true;
  const retry = document.querySelector('#bootRetry');
  retry.hidden = false;
  retry.addEventListener('click', () => location.reload());
  retry.focus({ preventScroll: true });
}
