// Antes de conocer el número de ficheros, la primera pantalla es indeterminada.
// Después cuenta trabajo terminado, nunca tiempo transcurrido.
const splash = document.querySelector('#splash');
const message = document.querySelector('#boot');
const meter = document.querySelector('#bootMeter');
const count = document.querySelector('#bootCount');

function status(phase, text) {
  splash.dataset.phase = phase;
  message.textContent = text;
  count.textContent = '';
}

function mark(now, total) {
  meter.setAttribute('aria-valuemax', total);
  meter.setAttribute('aria-valuenow', now);
  splash.style.setProperty('--snow', now / total);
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

export async function textures(data, read) {
  const materials = Object.entries(data.materials);
  const layers = [data.light, data.map, data.cover, data.pines, data.horizon];
  const total = layers.length + materials.length;
  // Un relieve ya leído, las texturas y dos hitos finales de la escena.
  let loaded = 0;
  status('textures', 'Cargando texturas');
  const update = () => {
    count.textContent = loaded + ' / ' + total;
    mark(1 + loaded, total + 3);
  };
  update();
  const load = async (uri) => {
    const img = await read(uri);
    if (splash.dataset.phase === 'textures') {
      loaded++;
      update();
    }
    return img;
  };
  const assets = await Promise.all([
    ...layers.map(load),
    Promise.all(materials.map(async ([name, uri]) => [name, await load(uri)])),
    document.fonts.load('750 28px Inter').catch(() => {}),
    document.fonts.load('italic 800 36px Barlow').catch(() => {}),
  ]);
  status('station', 'Preparando pistas y remontes');
  if (!data.frame) await present();
  return assets;
}

export function painting(data) {
  status('render', 'Dibujando la montaña');
  const max = Number(meter.getAttribute('aria-valuemax'));
  mark(max - 1, max);
  if (!data.frame) return present();
}

export function playable(stage) {
  status('ready', '¡A esquiar!');
  const max = Number(meter.getAttribute('aria-valuemax'));
  mark(max, max);
  splash.setAttribute('aria-hidden', 'true');
  splash.inert = true;
  stage.tabIndex = 0;
}

export function failed() {
  const failedTexture = splash.dataset.phase === 'textures';
  status('error', failedTexture ? 'Error al cargar una textura.' : 'Error al preparar la estación.');
  meter.hidden = true;
  const retry = document.querySelector('#bootRetry');
  retry.hidden = false;
  retry.addEventListener('click', () => location.reload());
  retry.focus({ preventScroll: true });
}
