import { Dominio, retos } from './dominio.js';
import { onPiste } from './virajes.js';
import { clamp } from './dem.js';

const bin = x=>Math.floor(x/64);
const cell = (x,z)=>256*z+x;
const limit = (n,goal)=>Number.isSafeInteger(n)?clamp(n,0,goal):0;

// Índice en coordenadas del juego. El registro no depende del itinerario
// elegido ni de la última pista que el HUD haya identificado en un cruce.
function red(routes) {
  const index = new Map();
  for(const trail of routes) {
    let d=0;
    for(let i=1;i<trail.line.length;i++) {
      const [x,z]=trail.line[i-1],[u,v]=trail.line[i];
      const dx=u-x,dz=v-z,len=Math.hypot(dx,dz);
      if(!len)continue;
      const part={trail,x,z,dx,dz,d,len,inv:1/(len*len)};
      d+=len;
      for(let j=bin(Math.min(z,v)-20);j<=bin(Math.max(z,v)+20);j++){
        for(let k=bin(Math.min(x,u)-20);k<=bin(Math.max(x,u)+20);k++){
          const id=cell(k,j);
          if(!index.has(id))index.set(id,[]);
          index.get(id).push(part);
        }
      }
    }
  }
  return index;
}

// Un mismo descenso puede atravesar varias pistas. La cobertura se mide
// una sola vez en el sentido de bajada y en pasos consecutivos sobre el
// trazado. Un remonte, un traslado y una recuperación no añaden metros.
class Seguimiento {
  constructor(season,s) {
    this.season=season;
    this.states=new Map();
    this.before=s.recovered;
    this.hasControl=s.mode==='libre';
    this.changes=[];
    this.pair(s);
    this.sample(s);
  }
  pair(s) {
    const id=s.ski.id;
    this.drill=id?new Dominio(id):null;
  }
  step(s,input) {
    if(s.drill)return;
    if(!this.hasControl && (input.steer||input.tuck||input.brake||input.jump)) this.hasControl=true;
    if(this.drill?.id!==s.ski.id && (this.drill||s.ski.id))this.pair(s);
    const d=this.drill;
    if (d) {
      d.step(s,input);
      if(d.value>this.season.skills[d.id]) {
        this.season.skills[d.id]=d.value;
        if(d.value===d.goal)this.changes.push(retos.find(t=>t.id===d.id).title);
        this.season.changed(d.value===d.goal);
      }
    }
    if (s.ticks%12===0 || (!s.course.open && s.d>=s.course.length-4)) this.sample(s);
  }
  sample(s) {
    const {season}=this;
    const {x,z,ticks}=s;
    const nearby=season.grid.get(cell(bin(x),bin(z)));
    const gap=this.before!==s.recovered;
    this.before=s.recovered;
    // Los saltos naturales conservan la continuidad. Las recolocaciones
    // con el menú y los fotogramas de prueba no acreditan un atajo.
    const consecutive=!gap && ticks>this.tick && ticks-this.tick<=12 &&
      (x-this.x)**2+(z-this.z)**2<=36;
    const last=this.tick;
    if(last!=null && !consecutive && !gap) this.states.clear();
    this.x=x;this.z=z;this.tick=ticks;
    if(!nearby || !onPiste(s))return;
    for(const segment of nearby){
      const {trail,dx,dz}=segment;
      const a=x-segment.x,b=z-segment.z;
      const f=clamp((a*dx+b*dz)*segment.inv,0,1);
      const error=(a-f*dx)**2+(b-f*dz)**2;
      if(error>19*19)continue;
      let state=this.states.get(trail);
      if(!state) {
        state={max:0,metres:0};
        this.states.set(trail,state);
      }
      if(state.tick===ticks && error>=state.error)continue;
      if(state.tick!==ticks)state.prev=state.tick;
      state.tick=ticks;
      state.d=segment.d+f*segment.len;
      state.error=error;
    }
    for(const [trail,state] of this.states){
      if(state.tick!==ticks)continue;
      const len=trail.length;
      const d=state.d;
      if(!state.started && d<=Math.min(32,len*.12)){
        state.started=true;
        state.recoveries=s.recovered;
        state.max=d;
      }
      if(trail.sector==='Ampriu' && s.turns){
        if(state.turns==null || state.prev!==last || !consecutive)state.turns=s.turns.total;
        const n=Math.min(3,s.turns.current,s.turns.total-state.turns);
        if(this.hasControl && n>season.linked) {
          season.linked=n;
          if(n===3)this.changes.push('Tres virajes');
          season.changed(n===3);
        }
      }
      if(!state.started || state.finished || d<=state.max)continue;
      if(consecutive && state.prev===last)state.metres+=Math.min(9,d-state.max);
      state.max=d;
      if(this.hasControl && consecutive && state.prev===last && d>=len-Math.min(16,len*.09) && state.metres>=len*.78) {
        state.finished=true;
        if(season.mark(trail,state.recoveries===s.recovered)) this.changes.push(trail.name);
      }
    }
  }
}

export class Temporada {
  constructor(routes,network,saved,save) {
    const valid=saved?.v===1?saved:{};
    this.routes=routes;
    this.lifts=network.lifts;
    this.byKey=new Map([...routes,...this.lifts].map(t=>[t.key,t]));
    this.stops=network.stops;
    this.done=new Set((Array.isArray(valid.done)?valid.done:[]).filter(key=>this.byKey.has(key)));
    this.last=this.done.has(valid.last)?valid.last:null;
    this.skills=Object.fromEntries(retos.map(r=>[r.id,limit(valid.skills?.[r.id],r.goal)]));
    this.clean=valid.clean===true && routes.some(t=>t.sector==='Cerler' && this.done.has(t.key));
    this.linked=limit(valid.linked,3);
    this.save=save;
    this.durable=true;
  }
  start(s) {
    if (s.drill) return;
    this.grid??=red(this.routes);
    s.season=new Seguimiento(this,s);
  }
  mark(trail,clean) {
    const fresh=!this.done.has(trail.key);
    if(clean && trail.sector==='Cerler')this.clean=true;
    this.done.add(trail.key);
    this.last=trail.key;
    this.changed(true);
    return fresh;
  }
  lift(key) {
    if(!this.byKey.get(key)?.lift||this.done.has(key))return;
    this.done.add(key);
    this.changed(true);
  }
  restoreLifts(mountain,log) {
    for(const lift of this.lifts) {
      if(mountain.stamps.has(lift.id)||log.entries.some(t=>t.key===lift.key))this.lift(lift.key);
    }
  }
  get goals() {
    const seen=level=>this.routes.some(t=>t.sector==='Castanesa'&&t.level===level&&this.done.has(t.key));
    const blue=seen('easy'),red=seen('intermediate');
    return [
      {id:'limpia',sector:'Cerler',title:'De una vez',description:'Completa una pista del sector sin tener que volver atrás.',goal:1,value:Number(this.clean),key:'labert'},
      {id:'virajes',sector:'Ampriu',title:'Tres virajes',description:'Enlaza tres virajes en una misma pista en esquí libre.',goal:3,value:this.linked,key:'debutante-ampriu'},
      {id:'valle',sector:'Castanesa',title:'Dos colores',description:'Recorre una pista azul y otra roja del sector.',goal:2,value:Number(blue)+Number(red),key:blue?'els-salineras':'nou-fons'},
    ];
  }
  data(){
    return {v:1,done:[...this.done],last:this.last,clean:this.clean,linked:this.linked,skills:{...this.skills}};
  }
  changed(milestone) {
    this.dirty=true;
    if(!this.save || this.queued || !milestone)return;
    this.queued=true;
    const store=()=>{this.queued=false;this.flush()};
    if(typeof requestIdleCallback==='function')requestIdleCallback(store,{timeout:1000});
    else queueMicrotask(store);
  }
  flush(){
    if(!this.save||!this.dirty)return;
    this.durable=this.save(this.data());
    this.dirty=!this.durable;
  }
}
