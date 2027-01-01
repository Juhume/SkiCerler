import fichas from '../datos/catalogo.json' with { type: 'json' };
import enlaces from '../datos/enlaces.json' with { type: 'json' };
import cotas from '../datos/perfiles_enlaces.json' with { type: 'json' };
import descensos from '../datos/perfiles_catalogo.json' with { type: 'json' };
import { t } from './idioma.js';

// Un mismo tramo puede servir a dos descensos, y algunos ejes de OSM
// tienen varias ramas. Conservamos todos en la nieve. Para la salida y el
// progreso elegimos un itinerario continuo y orientado por cada ficha.
export function ejes(paths) {
  const ids = new Set(paths.map(p => p.id));
  const extra = enlaces.filter(p => !ids.has(p.id));
  return extra.length ? paths.concat(extra) : paths;
}

export function perfiles(originales) {
  return { ...cotas, ...originales };
}

const cache = new WeakMap();
export const grados = {
  novice: t('nivel.novice'),
  easy: t('nivel.easy'),
  intermediate: t('nivel.intermediate'),
  advanced: t('nivel.advanced'),
  itinerary: t('nivel.itinerary'),
};
export const sectores = ['Cerler', 'Ampriu', 'Castanesa'];

// Los datos llaman a los remontes y a los tramos sin nombre oficial por lo que
// son: «Telesilla Cogulla», «Paso de Barranco a El Tubo». Eso se dice en el
// idioma del juego. Los nombres propios salen como están.
const descriptivos = [
  ['telesilla', /^Telesilla (.+)$/],
  ['enlacePie', /^Enlace al pie de (.+)$/],
  ['enlace', /^Enlace de (.+)$/],
  ['enlaza', /^Enlace (.+)$/],
  ['acceso', /^Acceso a (.+)$/],
  ['salida', /^Salida de (.+)$/],
  ['pasoPie', /^Paso al pie de (.+)$/],
  ['pasoEntre', /^Paso de (.+) a (.+)$/],
  ['paso', /^Paso de (.+)$/],
];
export function nombre(texto) {
  for (const [forma, patron] of descriptivos) {
    const [, lugar, otro] = patron.exec(texto) ?? [];
    if (!lugar) continue;
    const dicho = t('via.' + forma, { lugar, otro });
    return dicho[0].toUpperCase() + dicho.slice(1);
  }
  return texto;
}

export function precision(ruta) {
  if (ruta.status === 'ambigua') return t('precision.nombre');
  if (ruta.status === 'parcial') return t(ruta.shared?.length ? 'precision.compartido' : 'precision.tramo');
  if (ruta.status !== 'cubierta') return t('precision.estimado');
  return '';
}

export function medidas({profile}) {
  const { points, distance }=profile;
  return { cota:points[0]*.1, distancia:distance, desnivel:(points[0]-points.at(-1))*.1 };
}

// Para poder elegir ejes contiguos o que compartan un tramo, un segundo
// toque en el mismo sitio avanza a la siguiente coincidencia.
export function masCercana(rutas,x,z,radio,foco) {
  const matches = [];
  for (const ruta of rutas) {
    let best = radio*radio;
    for (let i=1; i<ruta.line.length; i++) {
      const [a,b]=ruta.line[i-1], [c,d]=ruta.line[i];
      const dx=c-a, dz=d-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
      const error=(x-a-t*dx)**2 + (z-b-t*dz)**2;
      if (error<best) best=error;
    }
    if(best<radio*radio) matches.push({ruta,best});
  }
  if (!matches.length) return null;
  matches.sort((a,b)=>a.best-b.best);
  const index=matches.findIndex(m=>m.ruta===foco);
  return matches[(index+1)%matches.length].ruta;
}

export function catalogo(paths) {
  if (cache.has(paths)) return cache.get(paths);
  const lineas = new Map(ejes(paths).map(p => [p.id, p.line]));
  const rutas = [];
  for (const ficha of fichas) {
    if (!ficha.sections.length) continue;
    const line = [];
    let length = 0;
    for (const [id, first, last] of ficha.sections) {
      const points = lineas.get(id);
      if (!points?.[first] || !points[last]) throw Error('Eje incompleto en ' + ficha.name + ' · ' + id);
      const step = last < first ? -1 : 1;
      for (let i = first; i !== last + step; i += step) {
        const p = points[i], a = line.at(-1);
        if (a) {
          const d = Math.hypot(p[0] - a[0], p[1] - a[1]);
          if (!d) continue;
          if (i === first) throw Error('Enlace discontinuo en ' + ficha.name + ' · ' + id);
          length += d;
        }
        line.push(p);
      }
    }
    const id = 'pista-' + ficha.key;
    if (line.length >= 2) rutas.push({ ...ficha,id,profile:descensos[id], line, length });
  }
  cache.set(paths, rutas);
  return rutas;
}

// Las distancias de los perfiles son metros en planta, acumulados a lo
// largo del eje, incluidos los cambios de dirección dentro del intervalo.
export function puntoEnPista({line}, distancia) {
  let rest = Math.max(0, distancia);
  for (let i = 1; i < line.length; i++) {
    const [u,v] = line[i-1], [a,b] = line[i];
    const d = Math.hypot(a-u,b-v);
    if (!d) continue;
    if (d >= rest || i === line.length-1) {
      const f = Math.min(1,rest/d);
      return [u + (a-u)*f, v + (b-v)*f];
    }
    rest -= d;
  }
  return line.at(-1);
}

export function salida(trail, distance = 0) {
  const [x,z] = puntoEnPista(trail, distance);
  // La cuerda de 8 m evita que un primer nodo casi coincidente decida la
  // dirección. En una horquilla, dejar también a la vista los siguientes
  // diez metros en formato vertical. Sólo se aplica al colocar al jugador.
  const rumbo = (d) => {
    const [a,b] = puntoEnPista(trail, distance+d);
    return Math.atan2(a-x,z-b);
  };
  const initial = rumbo(8);
  const delta = rumbo(18) - initial;
  const turn = Math.atan2(Math.sin(delta),Math.cos(delta));
  const extra = Math.min(0.23, Math.max(0, Math.abs(turn)-0.30));
  return { x, z, yaw: initial + Math.sign(turn) * extra };
}
