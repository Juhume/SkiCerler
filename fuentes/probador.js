import { coleccion, coincide, conjunto, elegido, emblema, modelo, pantalla, piezas } from './coleccion.js';
import { gafas } from './gafas.js';
import { Maniqui, vista } from './maniqui.js';
import { clamp } from './dem.js';
import { comparar } from './comparar.js';
import { patin } from './patines.js';

const labels = {
  all: 'Conjuntos', ...piezas, helmet: 'Casco', glasses:'Gafas', bib:'Peto',turn:'En giro', jump:'En salto',grip:'Agarre',closure:'Cierres'
};
const names = { all:'Conjuntos', ...piezas,helmet:'Casco',glasses:'Gafas de sol' };
const tint = {
  yellow:'Espejo irisado',white:'Espejo ámbar',silver:'Espejo plata',
  gold:'Lente ahumada',black:'Espejo ámbar','white-rave':'Lente amarilla'
};
const eras = [
  ['Actual',coleccion.filter((m)=>!m.retro)],
  ['Retro',coleccion.filter((m)=>m.retro)],
];
const styles = {
  arista:'Freeride',bruma:'Travesía',umbra:'Competición',
  ritmo:'1992',duna:'1977',orbita:'1986',
};
const details = {
  all:['Freeride','Travesía','Competición','Estilo de 1992','Estilo de 1977','Estilo de 1986'],
  jacket:['Canesú y capucha','Corte de travesía','Paneles de competición','Anorak de nailon','Plumífero a franjas','Canesú tricolor'],
  pants:['Bolsillo de carga','Corte ligero','Refuerzo de carrera','Paneles neón','Bajo de campana','Bandas laterales'],
  helmet:['Visor panorámico','Perfil ventilado','Carcasa integral','Máscara iridiscente','Lente doble','Máscara de época'],
  gloves:['Correa de ajuste','Dorso con refuerzo','Protector de nudillos','Cortes en diagonal','Cuero acolchado','Acolchado a bandas'],
  skis:['184 cm · Freeride','182 cm · Polivalente','180 cm · Pista','195 cm · Eslalon','180 cm · Clásico','185 cm · Baches'],
  boots:['Caña de tres piezas','Cierre de rueda','Cuatro hebillas','Lengüeta flexible','Ganchos metálicos','Entrada trasera'],
  poles:['Empuñadura larga','Tubo de carbono','Curva de gigante','Franjas de color','Aluminio dorado','Puño clásico'],
};
const line = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
const symbols = {
 all:line('M3 5a2 2 0 0 1 2-2h5v7H3zM14 3h5a2 2 0 0 1 2 2v5h-7zM14 14h7v5a2 2 0 0 1-2 2h-5zM3 14h7v7H5a2 2 0 0 1-2-2z'),
 jacket:line('M8 5V3h8v2l4 2 2 11-3 1-2-6v8H7v-8l-2 6-3-1L4 7zM12 6v15M8 5l4 2 4-2'),
 pants:line('M6.5 3h11l2 18h-5L12 9 9.5 21h-5zM6.5 6h11'),
 helmet:line('M3 12a9 9 0 1 1 18 0v5l-4 3-2-4v-4zM4 13v3l3 2 4-1 1-4M7.5 8h5'),
 glasses:line('M2 9c5-2 15-2 20 0l-1 6a2 2 0 0 1-2 2l-4-1-3-3-3 3-4 1a2 2 0 0 1-2-2zM5 11h3M3 9 5 5M21 9l-2-4'),
 bib:line('m4 10 2-1 1-6h3c0 3 1 4 2 4s2-1 2-4h3l1 6 2 1v11H4zM4 14h16M4 17h16'),
 gloves:line('M6 17 2.8 11a1.8 1.8 0 0 1 2.7-2.1l2.2 2.3V5a1.6 1.6 0 0 1 3.2 0v4-5.8a1.65 1.65 0 1 1 3.3 0V9 4.7a1.6 1.6 0 1 1 3.2 0v5.5V7a1.6 1.6 0 0 1 3.2 0v4l-2.5 6v4H6zM6 17h12'),
 skis:line('M6 21 9 6q.4-3 3-4 1.4 2 1 5L10 22zM15 22l2-13q.4-3 3-4 1.5 2 1 5l-2 12zM8 12l3.5.7M16.5 14l3.5.7'),
 boots:line('M4 4h9l-1 7 3 2 5 1.5 1 2v4H3v-4l1-5zM3 17h18M9 8h4M8 11h4M11 14l3-2'),
 poles:line('M8 2l-1 4M7.5 4c-4-2-5 4-.8 4M6.7 8 4 22M2 18l5 .9M19 2l-1 4M18.5 4c-4-2-5 4-.8 4M17.7 8 15 22M13 18l5 .9'),
};
function marca(m) {
 if(!m) return '';
 return '<svg aria-hidden="true" viewBox="-50 -50 100 100" fill="currentColor">'+
   emblema(m.design).map(poly=>'<polygon points="'+poly.map(([x,y])=>(x*100)+','+(-y*100)).join(' ')+'"/>').join('')+'</svg>';
}
const active=(el,yes)=>el.setAttribute('aria-pressed',String(yes));
const focus=(el)=>el?.focus({preventScroll:true});
const degree = (x) => (x%360+360)%360;
const tool=(op,caption,icon)=>'<button data-ward="'+op+'" aria-label="'+caption+'" title="'+caption+'">'+icon+'</button>';

function showroom(i) {
  const tabs=Object.entries(names).map(([k,name])=>
    '<button data-piece="'+k+'" title="'+name+'" aria-label="'+name+'">'+symbols[k]+'<span>'+labels[k]+'</span></button>').join('');
  const choices=eras.map(([era,items])=>'<section aria-label="'+era+'"><div class="wEra">'+era+'</div><div class="wRack">'+items.map((m)=>
    '<button data-design="'+m.design+'"><span class="wSample"><canvas width="248" height="164" aria-hidden="true"></canvas>'+
    '<span class="wTick">'+i.Check+'</span></span><b>'+m.name+'</b><small>'+m.brand+(m.retro?' · '+m.year:'')+'</small></button>').join('')+'</div></section>').join('');
  return '<div class="wStudio">'+
    '<div class="wMark" aria-live="polite" aria-atomic="true"><div class="wBrand"></div><strong></strong><span></span><div class="wTip"></div></div>'+
    '<canvas id="kitPreview" role="img" aria-label="Vista en 3D del esquiador" tabindex="0" aria-describedby="wHelp"></canvas>'+
    '<button data-ward="latch" aria-controls="kitPreview" hidden></button>'+
    '<div class="wAngles">'+tool('left','Girar a la izquierda',i.ChevronLeft)+
     tool('right','Girar a la derecha',i.ChevronRight)+'</div>'+
    '<div class="wControls">'+tool('front','Restablecer vista',i.Rotate3d)+'<div class="wPose" role="group" aria-label="Vista del modelo"></div>'+
    tool('zoom','Acercar',i.ZoomIn)+'</div>'+
    '<span id="wHelp">Arrastra para girar o usa las flechas</span></div>'+
    '<section class="wEdit"><div class="wHeading"><h2 id="dialogTitle">Vestuario</h2>'+
    '<button data-action="dismiss" class="close" aria-label="Cerrar sin guardar" title="Cerrar sin guardar · Esc">'+i.X+'</button></div>'+
    '<div class="wTabs" role="group" aria-label="Elegir pieza">'+tabs+'</div>'+
    '<div class="wCatalog">'+choices+'</div>'+
    '<div class="wManage"><button data-design="" title="Usar el modelo original de Cerler">'+i.RotateCcw+'<span>Original</span></button>'+
    '<button data-ward="bib" title="Peto de aviso · sustituye a la mochila">'+symbols.bib+'Peto<i aria-hidden="true"></i></button>'+
    '<button data-ward="pack" title="Mochila · sustituye al peto">'+i.Backpack+'Mochila<i aria-hidden="true"></i></button></div>'+
    '<div class="wBottom"><span class="wState" role="status"></span><button class="primary" data-ward="save">Equipar'+i.Check+'</button></div></section>';
}

export class Probador {
  constructor(dialog) {
    this.dialog=dialog;
    this.previous=dialog.opened;
    const {app,modal,panel,icon}=dialog;
    this.app=app;
    this.panel=panel;
    this.icon=icon;
    this.choice=app.kit;
    this.sample=app.surface;
    this.rememberPack=this.choice.pack;
    this.piece=this.pose='all';
    this.zoom=1;
    this.rack=new Map();
    dialog.opened='wardrobe';
    panel.classList.remove('mountainSheet');
    panel.classList.add('wardrobe');
    panel.innerHTML=showroom(icon);
    modal.hidden=false;
    panel.scrollTop=0;
    this.find=selector=>panel.querySelector(selector);
    const canvas=this.canvas=this.find('#kitPreview');
    this.model=null;
    app.input.reset();
    this.cancel=new AbortController();
    const on=(node,kind,fn)=>node.addEventListener(kind,fn,{signal:this.cancel.signal});
    on(panel,'click',e=>this.click(e.target.closest('button')));
    on(canvas,'keydown',e=>this.key(e));
    on(canvas,'pointerdown',e=>{
      if(e.button!==0 || this.drag)return;
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:this.angle,e:this.el,o:this.offset};
      canvas.setPointerCapture(e.pointerId);
      focus(canvas);
    });
    on(canvas,'pointermove',e=>{
      const d=this.drag;
      if(d?.id!==e.pointerId)return;
      this.angle=degree(d.a-(e.clientX-d.x)*320/canvas.clientWidth);
      const dy = (e.clientY-d.y)/canvas.clientHeight;
      if(this.zoom>1 || this.pose==='closure') this.pan(d.o+dy/this.zoom);
      else this.el=clamp(d.e+dy*110,-26,64);
      this.draw();
    });
    on(canvas,'lostpointercapture',()=>{this.drag=null;this.draw();});
    this.observer=new ResizeObserver(()=>this.draw());
    this.observer.observe(canvas);
    this.select('all');
    if(document.hasFocus()) focus(this.find('[data-piece="all"]'));
  }
  click(btn) {
    if(!btn)return;
    const {piece,pose,ward,sample,pair}=btn.dataset;
    const design=pair??btn.dataset.design;
    if(ward==='compare') {
      this.compare=!this.compare;
      this.update();
      if(this.compare) focus(this.find('.wSlopes [aria-pressed=true]'));
      return;
    }
    if(sample) {
      this.sample=sample;
      return comparar(this.panel,this.choice.skis,sample);
    }
    if(piece)return this.select(piece);
    if(pose)return this.view(pose);
    if(design!==undefined){
      if(this.piece==='all'){
        this.choice=conjunto(design);
        this.rememberPack=this.choice.pack;
      }
      else this.choice={...this.choice,[this.piece]:design};
      if(this.pose==='closure') return this.view('closure');
    }else if(ward==='latch'){
      const target=this.unlatched?0:1;
      this.unlatched=!!target;
      if(this.app.stable || matchMedia('(prefers-reduced-motion: reduce)').matches){
        this.opened=target;
        this.motion=null;
      }else{
        this.motion={from:this.opened,to:target,start:performance.now()};
      }
    }else if(ward==='pack' || ward==='bib'){
      const {pack,bib}=this.choice;
      if(ward==='bib') {
        if(!bib)this.rememberPack=pack;
        this.choice={...this.choice,bib:!bib,pack:bib&&this.rememberPack};
      }else{
        this.choice={...this.choice,pack:!pack,bib:false};
        this.rememberPack=!pack;
      }
      if(this.piece!=='jacket' && this.piece!=='all')this.select('all');
      this.poses();
      this.view('all');
      this.angle=ward==='bib'?346:22;
    }else if(ward==='save'){
      const durable=this.app.setKit(this.choice);
      const {run}=this.app;
      const postponed=this.app.view==='race' && run && !run.completed && !run.freeSki && run.ski.id!==this.choice.skis;
      this.leave();
      this.app.message((durable?'Equipación guardada':'Equipación activa solo durante esta sesión')+(postponed?' · Nuevos esquís en la próxima salida':''),durable&&!postponed?1800:3800);
      return;
    }else if(ward==='left' || ward==='right'){
      this.angle=degree(this.angle+(ward==='left'? -38:38));
    }else if(ward==='front'){
      return this.view(this.pose);
    }else if(ward==='zoom')this.magnify(this.zoom===1);
    else return;
    this.update();
  }
  pan(offset){
    const limit=(this.pose==='closure'?.83:.5)-.5/this.zoom;
    this.offset=clamp(offset,-limit,limit);
  }
  magnify(on) {
    this.zoom=on?({poles:4.5,skis:2.9,all:1.9}[this.pose]??1.64):1;
    this.pan(on?({poles:0.36,skis:0.275,all:0.23}[this.pose]??0):0);
  }
  key(e){
    switch(e.key){
      case 'ArrowLeft':this.angle=degree(this.angle-12);break;
      case 'ArrowRight':this.angle=degree(this.angle+12);break;
      case 'ArrowUp':if(this.zoom>1 || this.pose==='closure')this.pan(this.offset+0.08);else this.el=Math.min(this.el+7,64);break;
      case 'ArrowDown':if(this.zoom>1 || this.pose==='closure')this.pan(this.offset-0.08);else this.el=Math.max(this.el-7,-26);break;
      case 'Home':this.view(this.pose);break;
      case '+':case '=':this.magnify(true);break;
      case '-':this.magnify(false);break;
      default:return;
    }
    e.preventDefault();
    this.update();
  }
  select(piece){
    this.compare=false;
    this.find('.wTest')?.remove();
    this.find('[data-ward=compare]')?.remove();
    if (piece==='skis') this.find('.wState').insertAdjacentHTML('beforebegin','<button data-ward="compare"></button>');
    this.piece=piece;
    this.panel.dataset.wear=piece;
    for(const btn of this.panel.querySelectorAll('[data-piece]'))active(btn,btn.dataset.piece===piece);
    const sun=piece==='glasses';
    const stock=this.find('.wManage [data-design]');
    stock.querySelector('span').textContent=sun?'De serie':'Original';
    stock.title=sun?'Volver a la máscara del casco':'Usar el modelo original de Cerler';
    for (const [k,section] of this.panel.querySelectorAll('.wCatalog section').entries()){
      const label=sun?(k?'Otras monturas':'Send-O-Vision'):eras[k][0];
      section.setAttribute('aria-label',label);
      section.querySelector('.wEra').textContent=label;
    }
    for(const [k,btn] of this.panel.querySelectorAll('.wRack button').entries()){
      const item=(sun?gafas:coleccion)[k];
      btn.dataset.design=sun?item.id:item.design;
      btn.querySelector('b').textContent=item.name;
      btn.querySelector('small').textContent=sun?tint[item.id]:piece==='skis'?patin(item.design).title:item.brand+(item.retro?' · '+item.year:'');
    }
    this.poses();
    this.view(piece);
    this.samples();
  }
  poses(){
    const piece=this.piece;
    const choices=piece==='all'?[['all','De pie'],['turn','Giro'],['jump','Salto']]:[['all','Puesto'],[piece,'Pieza']];
    if(piece==='glasses')choices.push(['helmet','Casco']);
    if(piece==='jacket' && this.choice.bib)choices.push(['bib','Peto']);
    if(piece==='gloves')choices.push(['grip','Agarre']);
    if(piece==='boots')choices.push(['closure','Cierres']);
    this.find('.wPose').innerHTML=choices.map(([pose,label])=>'<button data-pose="'+pose+'">'+label+'</button>').join('');
  }
  view(pose){
    this.pose=pose;
    this.motion=null;
    this.unlatched=false;
    this.opened=0;
    this.offset=0;
    [this.angle,this.el]=vista(pose,this.choice);
    this.zoom=1;
    for(const btn of this.panel.querySelectorAll('[data-pose]'))active(btn,btn.dataset.pose===pose);
    this.update();
  }
  update(){
    const {choice,piece,pose,find}=this;
    this.panel.dataset.study=pose;
    this.panel.classList.toggle('magnified',this.zoom>1);
    const selected=piece==='all'?elegido(choice):choice[piece];
    const sun=piece==='glasses';
    const glass=sun && pantalla(selected);
    const m=sun?null:modelo(selected);
    for(const btn of this.panel.querySelectorAll('[data-design]')){
      const id=btn.dataset.design;
      const item=modelo(id);
      active(btn,id===selected);
      const ski=piece==='skis'||piece==='all'?' · '+patin(id).title:'';
      btn.setAttribute('aria-label',sun?(id?'Send-O-Vision '+pantalla(id).name+' · '+tint[id]:'Máscara de serie'):(piece==='all'?'Conjunto':piezas[piece])+' '+(item?item.brand+' '+item.name+' · '+styles[id]:'original de Cerler')+ski);
    }
    active(find('[data-ward="pack"]'),choice.pack);
    active(find('[data-ward="bib"]'),choice.bib);
    const latch=find('[data-ward="latch"]');
    latch.hidden=pose!=='closure'||!choice.boots;
    if(!latch.hidden){
      latch.innerHTML=(this.unlatched?this.icon.LockKeyhole:this.icon.LockKeyholeOpen)
        +'<span>'+(this.unlatched?'Cerrar':'Abrir')+'</span><span>cierres</span>';
      latch.title=this.unlatched?'Cerrar las palancas de la bota':'Abrir las palancas de la bota';
      latch.setAttribute('aria-label',latch.title);
    }
    find('#wHelp').textContent=this.zoom>1 || pose==='closure'?'Arrastra en vertical para recorrer el modelo':'Arrastra para girar o usa las flechas';
    const zoom=find('[data-ward="zoom"]');
    zoom.innerHTML=this.zoom>1?this.icon.ZoomOut:this.icon.ZoomIn;
    zoom.title=this.zoom>1?'Alejar':'Acercar';
    zoom.setAttribute('aria-label',zoom.title);
    const title=pose==='bib'?'Caution':sun?glass?.name??'De serie':m?.name ?? (selected===null?'A medida':'Cerler');
    find('.wBrand').innerHTML=pose==='bib'?'Peto':sun?(glass?'Send-O-Vision':'Máscara'):marca(m)+(m?.brand??(selected===null?'Combinación':'Original'));
    find('.wMark strong').textContent=title;
    find('.wMark > span').textContent=pose==='bib'?'Bandas reflectantes':sun?tint[selected]??'De tu casco':m?details[piece][coleccion.indexOf(m)]:(piece==='all'?'Esquí alpino':piezas[piece]);
    this.canvas.setAttribute('aria-label','Vista 3D · '+(labels[pose] ?? '')+' · '+title);
    const saved=coincide(choice,this.app.kit);
    const ski=patin(choice.skis);
    const state=find('.wState');
    state.hidden=piece==='skis';
    state.textContent=saved?'En uso':elegido(choice)===null?'Conjunto a medida':'Sin guardar';
    if (piece==='all') state.insertAdjacentHTML('beforeend','<b>'+ski.title+'</b>');
    const explanation=find('.wTip');
    explanation.textContent=pose==='skis'?ski.advice:'';
    if(piece==='skis'){
      const compare=find('[data-ward=compare]');
      compare.textContent=this.compare?'Ver en 3D':'Comparar';
      compare.setAttribute('aria-pressed',String(!!this.compare));
      find('.wMark > span').textContent=ski.id?ski.length+' cm · Patín de '+ski.waist+' mm':ski.title;
      if(this.compare) return comparar(this.panel,choice.skis,this.sample);
      find('.wTest')?.remove();
    }
    this.draw();
  }
  // El estudio comparte contexto con la pista, pero tiene sus propias
  // escenas y sombras. Soltarlas mientras aún pertenecen al contexto viejo.
  suspend(){
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.model?.dispose();
    this.model=null;
  }
  draw(){
    if(this.frame || this.closed || this.app.contextLost)return;
    this.frame=requestAnimationFrame((now)=>{
      this.frame=0;
      if(this.closed || this.app.contextLost)return;
      const c=this.canvas,w=c.clientWidth,h=c.clientHeight;
      if(!w || !h)return;
      // Si se cierra antes de pintar, no se reservan los búferes del cuerpo.
      // Tras una restauración se crea aquí con la selección vigente.
      this.model??=new Maniqui(this.app.render);
      if(this.motion){
        const {from,to,start}=this.motion;
        const change=Math.max(0,now-start)/650;
        if(change>=Math.abs(to-from)){
          this.opened=to;
          this.motion=null;
        }else this.opened=from+Math.sign(to-from)*change;
      }
      const moving=!!(this.drag || this.motion);
      const {studio}=this.model, small=this.app.render.compact;
      const density=Math.min(3.2,Math.max(2.12,(window.devicePixelRatio || 1)*1.32));
      const budget=studio ? moving ? small?612:940 : small?1136:1740 : moving?508:1248;
      const factor=Math.min(moving ? 1.4 : density,budget/Math.max(w,h));
      const W=Math.round(w*factor),H=Math.round(h*factor);
      if(c.width!==W || c.height!==H){c.width=W;c.height=H;}
      this.model.paint(c,this.choice,this.pose,this.angle,this.el,this.zoom,false,this.offset,moving,this.opened);
      if(this.motion)this.draw();
    });
  }
  cancelSamples(){
    cancelAnimationFrame(this.batch);
    this.batch=0;
    this.request?.cancel?.();
    this.request=null;
  }
  async samples(){
    this.cancelSamples();
    const request = this.request = {};
    const {piece}=this;
    // Las nueve hojas siguen disponibles. Sólo conservar los doce recortes
    // de las dos últimas categorías, también al volver a la anterior.
    if(piece!==this.lastPiece){
      for(const [key,slot] of this.rack){
        if(key.startsWith(piece+'-') || key.startsWith(this.lastPiece+'-'))continue;
        slot.width=0;
        this.rack.delete(key);
      }
      this.lastPiece=piece;
    }
    const queue=[];
    for (const btn of this.panel.querySelectorAll('.wRack button')) {
      const id=btn.dataset.design,key=piece+'-'+id;
      const canvas=btn.querySelector('canvas'),cached=this.rack.get(key);
      if(cached) canvas.replaceWith(cached);
      else{
        const blank=document.createElement('canvas');
        blank.width=360;blank.height=288;blank.setAttribute('aria-hidden','true');
        canvas.replaceWith(blank);
        queue.push({slot:blank,id,key});
      }
    }
    if(!queue.length)return;
    // Seis fotos del mismo modelo de estudio, con transparencia. Un único
    // fichero por categoría. Al cambiar de pestaña se descarta la petición
    // anterior aunque su descodificación termine más tarde.
    const src=this.app.data.wardrobe?.[piece];
    if(src){
      const sheet=new Image();
      const log=globalThis.cerlerObserva;
      const trace=log?.begin('vestuario',{resource:log.asset(src,piece)});
      sheet.src=src;
      try{
        // Una descodificación pendiente no debe retener el panel cerrado.
        const cancelled=new Promise(resolve=>{
          request.cancel=()=>{
            sheet.removeAttribute?.('src');
            resolve();
          };
        });
        await Promise.race([sheet.decode(),cancelled]);
        if(this.closed || this.request!==request)return;
        const w=sheet.naturalWidth/3,h=sheet.naturalHeight/2;
        for(const {slot,id,key} of queue){
          const i=piece==='glasses'?gafas.indexOf(pantalla(id)):coleccion.indexOf(modelo(id));
          slot.width=w;slot.height=h;
          slot.getContext('2d').drawImage(sheet,(i%3)*w,Math.floor(i/3)*h,w,h,0,0,w,h);
          this.rack.set(key,slot);
        }
        log?.end(trace);
        return;
      }catch(error){
        if(this.closed || this.request!==request)return;
        log?.fail(trace,error,{fallback:true});
      }finally{
        log?.end(trace,{cancelled:true});
        request.cancel=null;
      }
    }
    // Una categoría sin imagen en caché o sin conexión se puede reconstruir.
    const next=()=>{
      if(!queue.length || this.closed || this.request!==request)return;
      this.batch=0;
      if(!this.drag){
        const {slot,id,key}=queue.shift();
        (this.mockup??=new Maniqui(null,false)).sample(slot,id,piece);
        this.rack.set(key,slot);
      }
      if(queue.length)this.batch=requestAnimationFrame(next);
    };
    this.batch=requestAnimationFrame(next);
  }
  leave(){
    const {dialog,previous}=this;
    if(previous==='season'){
      dialog.releaseWardrobe();
      return dialog.back();
    }
    if(previous==='pause') {
      dialog.show('pause');
      focus(dialog.panel.querySelector('[data-action="wardrobe"]'));
    }else{
      dialog.hide();
      focus(document.getElementById('wardrobeBtn'));
    }
  }
  dispose(){
    if(this.closed)return;
    this.closed=true;
    this.observer.disconnect();
    this.cancel.abort();
    this.suspend();
    this.cancelSamples();
    this.panel.classList.remove('wardrobe','magnified');
    delete this.panel.dataset.wear;
    delete this.panel.dataset.study;
    this.panel.replaceChildren();
    if(this.canvas)this.canvas.width=0;
    this.canvas=null;
    for(const slot of this.rack.values())slot.width=0;
    this.rack.clear();
    this.mockup?.dispose();
    this.mockup=null;
  }
}
