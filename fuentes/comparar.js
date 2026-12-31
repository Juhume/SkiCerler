import medidas from '../datos/patines.json' with {type:'json'};
import { modelo } from './coleccion.js';
import { pares, patin } from './patines.js';
import { SNOWS } from './dinamica.js';
import { heightUnit, kmh, kmhParts, lengthParts, speedUnit } from './unidades.js';
import { t } from './idioma.js';

// La tabla guarda km/h y metros: se escriben en el sistema elegido.
const pace = v => kmhParts(v, 1)[0];
const radius = m => lengthParts(m)[0];
const original=patin('');

// Las cifras se reproducen con pruebas/patines.mjs en el integrador del juego.
// Elegir la superficie de comparación nunca cambia la nieve de la partida.
export function comparar(panel, id, nieve) {
  const rows=[...pares,original].map(p=>{
    const m=medidas[p.id][nieve];
    return '<tr class="'+(id===p.id?'chosen':'')+'"><th scope="row"><button data-pair="'+p.id+'" aria-pressed="'+(id===p.id)+'">'+(modelo(p.id)?.name??t('practica.original'))+'</button></th><td>'+pace(m.kmh)+'</td><td>'+radius(m.radioM)+'</td><td>'+m.cambioMs+'</td></tr>';
  }).join('');
  const options=Object.entries(SNOWS).map(([key,v])=>'<button data-sample="'+key+'" aria-pressed="'+(key===nieve)+'">'+v.name+'</button>').join('');
  const ski=patin(id);
  const node=panel.querySelector('.wTest');
  const active=document.activeElement;
  const target=node?.contains(active)?active.dataset:null;
  const scroll=node?.scrollTop??0;
  const test = node??document.createElement('section');
  test.className='wTest';
  test.setAttribute('aria-label',t('esquis.titulo'));
  test.innerHTML='<div class="wTitle">'+t('esquis.prueba')+'<span>'+t('esquis.ensayo')+'</span></div><div class="wSlopes" role="group" aria-label="'+t('esquis.nieve')+'">'+options+'</div>'+
    '<table aria-label="'+t('esquis.tabla',{nieve:SNOWS[nieve].name.toLowerCase()})+'"><thead><tr><th>'+t('esquis.par')+'</th><th>'+t('esquis.recta')+'<small>'+speedUnit()+'</small></th><th>'+t('esquis.radio')+'<small>'+heightUnit()+'</small></th><th>'+t('esquis.canto')+'<small>ms</small></th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '<div class="wRead" aria-live="polite"><b>'+ski.title+'</b> '+ski.advice+'</div>'+
    '<details><summary>'+t('esquis.como')+'</summary>'+t('esquis.explica',{salida:kmh(28.8,1),giro:kmh(43.2,1)})+'</details>';
  if (!node) panel.querySelector('.wStudio').appendChild(test);
  test.scrollTop=scroll;
  if(target) test.querySelector(target.sample?'[data-sample="'+nieve+'"]':'[data-pair="'+id+'"]')?.focus({preventScroll:true});
}
