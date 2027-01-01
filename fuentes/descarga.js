import { unzlibSync } from 'fflate';

// La distribución HTTP guarda JSON comprimido. El lector nativo descomprime
// en flujo. El mismo decodificador que lee las cotas sirve en navegadores antiguos.
export async function readPack(url, pending) {
  const log = globalThis.cerlerObserva;
  const id = log?.begin('paquete', { resource: log.asset(url), preload: !!pending });
  let response;
  try {
    response = (await pending) ?? (await fetch(url));
    if (!response.ok) throw Error('No se pudo cargar ' + url + ' (' + response.status + ')');
    let data;
    if (response.body && typeof DecompressionStream !== 'undefined') {
      data = await new Response(response.body.pipeThrough(new DecompressionStream('deflate'))).json();
    } else {
      const raw = unzlibSync(new Uint8Array(await response.arrayBuffer()));
      data = JSON.parse(new TextDecoder().decode(raw));
    }
    log?.end(id, { status: response.status });
    return data;
  } catch (error) {
    log?.fail(id, error, { status: response?.status, step: response?.ok ? 'lectura' : 'descarga' });
    throw error;
  }
}

// Al abrir el archivo localmente el navegador puede bloquear fetch(file:).
export function localTerrain() {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    let data;
    window.cerlerBase = (pack) => {
      data = pack;
    };
    tag.src = 'terreno/base.js';
    tag.onload = tag.onerror = () => {
      delete window.cerlerBase;
      tag.remove();
      if (data) resolve(data);
      else reject(Error('No se pudo leer el relieve.'));
    };
    document.head.appendChild(tag);
  });
}
