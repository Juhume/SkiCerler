import { profiles } from './cotas.js';
import { mix } from './dem.js';

// Las cotas del simulador salen de las mismas secciones que dibuja el
// modelador. Aproximamos por un círculo la línea que une las zonas más
// anchas de espátula y cola con el patín bajo el pie. La cintura no suele
// caer exactamente a mitad de la cuerda. Distancias en mm y radio en m.
function geometry(id) {
  const rows=profiles[id];
  const widest=side=>rows.filter(p=>p[0]*side>0).reduce((a,b)=>a[1]>b[1]?a:b);
  const [rear,tail]=widest(-1), [front,tip]=widest(1);
  const waist=rows.find(p=>p[0]===0)[1];
  const a=Math.hypot(rear,(tail-waist)/2);
  const b=Math.hypot(front,(tip-waist)/2);
  const c=Math.hypot(front-rear,(tip-tail)/2);
  const radius=a*b*c/((tail-waist)*front-(tip-waist)*rear)/1000;
  return {length: (rows.at(-1)[0]-rows[0][0])/10, waist, tail, tip, radius};
}

// Ajustes de juego, no ensayos de laboratorio. Mu y agarre por nieve en el
// orden de SNOWS: pista (polvo dura), dura y suelta (polvo). El patín ancho reparte la carga en nieve
// blanda. La preparación de la suela favorece a la tabla de competición
// en nieve compacta. El aire y el peso del esquiador no cambian.
function pair(id, title, advice, mu, grip, flex, roll, pivot, impact) {
  return Object.freeze({id,title,advice,...(id?geometry(id):{radius:18.5}),mu,grip,flex,roll,pivot,impact});
}
const original=pair('', 'Equilibrado', 'Respuesta clásica de Cerler.', [0.041,0.027,0.078],[1,1,1],1,1,1,1);
export const pares=[
  pair('arista','Polvo','Flota mejor en polvo. Necesita más tiempo para cambiar de canto.',
    [.044,.033,.052],[.96,.89,1.14],1.03,.86,.95,.93),
  pair('bruma','Giro corto','Entra fácil en curva. Cede velocidad en rectas de nieve compacta.',
    [.047,.032,.072],[1.055,1.05,1.025],1.34,1.14,1.27,1),
  pair('umbra','Velocidad','Desliza más en nieve dura y en polvo dura. Anticipa las curvas cerradas.',
    [.025,.018,.093],[1.08,1.14,.91],.89,.94,.82,1.09),
  pair('ritmo','Cambios de canto','Pasa rápido de un canto al otro. Exige pivotar en los giros cerrados.',
    [.036,.025,.104],[1.035,1.09,.93],1.51,1.37,1.17,1.02),
  pair('duna','Derrape','Suelta la cola con facilidad para controlar el ritmo. Tiene menos agarre en dura.',
    [.056,.039,.096],[.91,.855,.95],1.25,1.02,1.46,1),
  pair('orbita','Recepciones','Absorbe mejor los baches y los aterrizajes alineados. Cede en recta.',
    [.052,.035,.086],[.985,.935,1.02],1.54,1.12,1.13,.62),
];
const catalog=new Map(pares.map(pair=>[pair.id,pair]));
export const patin=id=>catalog.get(id)??original;

// La misma interpolación que la transición de la nieve junto al borde
// de pista. No se toca SNOWS ni se asignan objetos en el paso de física.
export function apoyo(s){
  const ski=s.ski;
  const k=s.surface==='dura'?1:s.surface==='suelta'?2:0;
  const outside=s.offTrail??0;
  s.friction=mix(ski.mu[k],ski.mu[2],outside);
  s.edgeGrip=mix(ski.grip[k],ski.grip[2],outside);
}
