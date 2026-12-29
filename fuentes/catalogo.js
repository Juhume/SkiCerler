import fichas from '../datos/catalogo.json' with { type: 'json' };
import enlaces from '../datos/enlaces.json' with { type: 'json' };
import cotas from '../datos/perfiles_enlaces.json' with { type: 'json' };
import descensos from '../datos/perfiles_catalogo.json' with { type: 'json' };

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
  novice: 'Verde',
  easy: 'Azul',
  intermediate: 'Roja',
  advanced: 'Negra',
  itinerary: 'Itinerario',
};
export const sectores = ['Cerler', 'Ampriu', 'Castanesa'];

export function precision(ruta) {
  if (ruta.status === 'ambigua') return 'Nombre orientativo';
  if (ruta.status === 'parcial') return ruta.shared?.length ? 'Final compartido' : 'Tramo cartografiado';
  if (ruta.status !== 'cubierta') return 'Trazado estimado';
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

export function salida({line}) {
  const [x,z] = line[0];
  // Varios nodos al inicio pueden distar solo unos centímetros.
  let rest = 8;
  for (let i = 1; i < line.length; i++) {
    const [u,v] = line[i-1], [a,b] = line[i];
    const d = Math.hypot(a-u,b-v);
    if (d >= rest || i === line.length-1) {
      const f = Math.min(1,rest/d);
      return { x, z, yaw: Math.atan2(u + (a-u)*f - x, z - v - (b-v)*f) };
    }
    rest -= d;
  }
}
