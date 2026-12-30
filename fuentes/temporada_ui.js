import { grados, medidas, precision } from './catalogo.js';
import { modelo } from './coleccion.js';
import { retos } from './dominio.js';
import { dibujarRecorrido } from './recorrido.js';
import { sello } from './sellos.js';

const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const distance=m=>m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km';
const count=(rows,done)=>rows.reduce((n,t)=>n+Number(done.has(t.key)),0);

function card(t,value,action,heading,label,icon){
  const ready=value>=t.goal;
  const progress=value+' / '+t.goal+(t.unit==='m'?' m':'');
  return '<button class="sGoal'+(ready?' achieved':'')+'" '+action+' aria-label="'+
    heading+' · '+t.title+'. '+t.description+' '+progress+'. '+label+'">'+
    '<span class="sArt">'+sello(t.id)+'</span><span class="sText"><span class="sBrand">'+heading+
    '</span><b>'+t.title+'</b><span>'+t.description+'</span></span>'+
    '<span class="sProgress"><i style="--score:'+(100*value/t.goal)+'%"></i><strong>'+
    (ready?icon.Check:progress)+'</strong></span></button>';
}

function goals(a) {
  const {season:s,data:{icons:i}}=a;
  const challenges=s.goals;
  const finished=challenges.filter(t=>t.value===t.goal).length;
  const mastered=retos.filter(t=>s.skills[t.id]===t.goal).length;
  return '<div class="sHead"><h3>Por sectores</h3><span>'+finished+' / '+challenges.length+'</span></div>'+
    '<div class="sCards sAreas">'+challenges.map(t=>card(t,t.value,'data-area="'+t.key+'"',
        t.sector,'Ver en el mapa',i)).join('')+'</div>'+
    '<div class="sHead"><h3>Con tus esquís</h3><span>'+mastered+' / '+retos.length+'</span></div>'+
    '<div class="sCards sSkills">'+retos.map(t=>card(t,s.skills[t.id],'data-skill="'+t.id+'"',
        modelo(t.id).name+(a.kit.skis===t.id?' · En uso':''),'Ver en el vestuario',i)).join('')+'</div>'+
    '<div class="sHelp">Elige un sector para ver una salida o un par para probarlo. Cada reto de esquís se completa en una sola bajada.</div>';
}

function mapPage(s,i){
  const pistes=s.routes.filter(t=>t.level!=='itinerary');
  return '<div class="sMapPage"><section><div class="sHead"><h3>Pistas recorridas</h3><span>'+
    count(pistes,s.done)+' / '+pistes.length+'</span></div>'+
    '<canvas id="seasonMap" role="img" aria-label="Mi mapa de pistas y remontes. Selecciona también desde la lista."></canvas>'+
    '<div class="sLegend"><span>Recorridas</span><span>Pendientes</span><span>Selección</span></div>'+
    '<div id="seasonPick" aria-live="polite"></div></section>'+
    '<section class="sInventory"><div class="sHead"><h3>Remontes usados</h3><span>'+count(s.lifts,s.done)+' / '+s.lifts.length+'</span></div>'+
    '<label class="sFind">'+i.Search+'<input type="search" id="seasonFind" autocomplete="off" placeholder="Buscar pista o remonte" aria-label="Buscar pista o remonte"></label>'+
    '<div id="seasonList" role="group" aria-label="Pistas y remontes"></div></section></div>'+
    '<div class="sHelp">Sigue la pista de arriba abajo para marcarla. En Jornada, algunas variantes comparten solo parte de la pista. Los trazados estimados son orientativos para el juego.</div>';
}

export function enlacesTemporada(a) {
  if(!a.season)return '';
  return '<div class="sLinks"><button data-action="season">'+a.data.icons.Medal+
    'Temporada</button><button data-action="personalMap">'+a.data.icons.Map+'Mi mapa</button></div>';
}

// En la meta solo se habla de la temporada si la bajada la ha movido. El
// acceso de siempre está en la pausa.
export function noticia(a) {
  const change=a.season?a.run?.season?.changes??[]:[];
  if(!change.length)return '';
  return '<button class="sNote" data-action="season">'+a.data.icons.Medal+'<span>Temporada · '+
    change.join(' · ')+'</span>'+a.data.icons.ChevronRight+'</button>';
}

export class MiTemporada {
  constructor(dialog) {
    this.app=dialog.app;
    this.dialog=dialog;
    this.season=this.app.season;
    this.key=this.season.last??this.season.goals.find(t=>t.value<t.goal)?.key??'cogulla';
    this.mode=dialog.seasonTab??'goals';
  }
  mount() {
    const {app:a,dialog:d}=this;
    this.root=d.panel.querySelector('#seasonBody');
    this.tabs=d.panel.querySelector('.sTabs');
    this.tabs.onclick=e=>{
      const tab=e.target.closest('[data-sview]');
      if(tab)this.render(tab.dataset.sview);
    };
    this.root.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      const {skill,area,showTrail,visit}=button.dataset;
      if(skill) {
        d.showChild('wardrobe');
        const w=d.wardrobe;
        w.select('skis');
        const sample=w.find('[data-design="'+skill+'"]');
        w.click(sample);
        sample.focus({preventScroll:true});
      } else if(area) {
        this.key=area;
        this.render('map');
        this.tabs.querySelector('[data-sview="map"]').focus({preventScroll:true});
      } else if (showTrail) this.choose(showTrail);
      else if(visit) {
        const t=this.season.byKey.get(visit);
        if(t.lift) {
          a.mountain.show();
          a.mountain.select(t.from);
        }else a.mountain.show(t);
      }
    };
    this.render(this.mode);
  }
  stop() { this.observer?.disconnect(); }
  resume() {
    if(this.mode==='map')this.observer.observe(this.canvas);
    else {
      for (const button of this.root.querySelectorAll('[data-skill]')){
        const id=button.dataset.skill;
        const title=button.querySelector('.sBrand');
        const label=modelo(id).name+(this.app.kit.skis===id?' · En uso':'');
        button.setAttribute('aria-label',button.getAttribute('aria-label').replace(title.textContent,label));
        title.textContent=label;
      }
    }
  }
  render(mode) {
    this.stop();
    this.mode=mode;
    const {season:s,app:a,root}=this;
    const i=a.data.icons;
    for (const b of this.tabs.children)b.setAttribute('aria-pressed',String(b.dataset.sview===mode));
    this.dialog.panel.scrollTop=0;
    root.innerHTML=mode==='map'?mapPage(s,i):goals(a);
    if(!s.durable)root.insertAdjacentHTML('beforeend','<div class="sHelp">Esta vez, el progreso solo se conserva en esta ventana.</div>');
    if(mode!=='map')return;
    const canvas=this.canvas=root.querySelector('#seasonMap');
    this.list=root.querySelector('#seasonList');
    const filter=this.filter=root.querySelector('#seasonFind');
    filter.oninput=()=>this.updateList();
    filter.onkeydown=e=>{
      if(e.key==='Enter'||e.key==='ArrowDown'){
        const first=this.list.querySelector('button');
        if(first){e.preventDefault();first.focus();this.choose(first.dataset.showTrail);}
      }
    };
    canvas.onclick=e=>{
      const r=canvas.getBoundingClientRect();
      const key=this.pick((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
      if(!key)return;
      if(filter.value){filter.value='';this.updateList();}
      this.choose(key,true);
    };
    this.observer=new ResizeObserver(()=>this.paint());
    this.observer.observe(canvas);
    this.updateList();
    this.choose(this.key,true);
  }
  updateList(){
    const {season:s,app:a}=this;
    const term=normal(this.filter.value);
    const all=[...s.routes,...s.lifts];
    const rows=all.filter(t=>normal([t.name,t.sector,grados[t.level],...(t.aliases??[]),t.lift?'telesilla remonte':''].join(' ')).includes(term));
    this.list.innerHTML=rows.map(t=>'<button data-show-trail="'+t.key+'" aria-pressed="'+(t.key===this.key)+'">'+
      (t.lift?a.data.icons.CableCar:'<i class="sGrade '+t.level+'" aria-label="'+grados[t.level]+'"></i>')+
      '<span>'+t.name+'</span>'+(s.done.has(t.key)?'<b aria-label="Completada">'+a.data.icons.Check+'</b>':'')+'</button>').join('')||
      '<div class="sEmpty">No hay coincidencias</div>';
    this.list.scrollTop=0;
  }
  paint(){
    if(!this.canvas.isConnected||!this.canvas.clientWidth)return;
    this.pick=dibujarRecorrido(this.canvas,this.app.map,this.season,this.season.done,this.key);
  }
  choose(key,scroll=false){
    const {app:a,season:s,list}=this;
    const t=s.byKey.get(key);
    if(!t)return;
    this.key=key;
    const selected=list.querySelector('[data-show-trail="'+key+'"]');
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    selected?.setAttribute('aria-pressed','true');
    if(scroll && selected) {
      const {top}=list.getBoundingClientRect();
      list.scrollTop+=selected.getBoundingClientRect().top-top-(list.clientHeight-selected.offsetHeight)/2;
    }
    let data;
    if(t.lift) data=s.stops[t.from]+' → '+s.stops[t.to];
    else {
      const {distancia,desnivel}=medidas(t);
      data=[t.sector,grados[t.level],distance(distancia),Math.round(desnivel)+' m de desnivel',precision(t)].filter(Boolean).join(' · ');
    }
    this.root.querySelector('#seasonPick').innerHTML='<div><strong>'+t.name+
      (s.done.has(key)?a.data.icons.Check:'')+'</strong><span>'+data+'</span></div>'+
      '<button data-visit="'+key+'">'+(t.lift?'Ver base':'Ver salida')+a.data.icons.ArrowRight+'</button>';
    this.paint();
  }
}
