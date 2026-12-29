import { unzlibSync } from 'fflate';

// La distribución HTTP guarda JSON comprimido. El lector nativo descomprime
// en flujo. El mismo decodificador que lee las cotas sirve en navegadores antiguos.
export async function readPack(url, pending) {
  const response = (await pending) ?? (await fetch(url));
  if (!response.ok) throw Error('No se pudo cargar ' + url + ' (' + response.status + ')');
  if (response.body && typeof DecompressionStream !== 'undefined') {
    return new Response(response.body.pipeThrough(new DecompressionStream('deflate'))).json();
  }
  const raw = unzlibSync(new Uint8Array(await response.arrayBuffer()));
  return JSON.parse(new TextDecoder().decode(raw));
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
