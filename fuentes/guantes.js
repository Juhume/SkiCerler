// Guante cerrado alrededor de una empuñadura de 36 mm. El eje Y sigue el
// bastón, X mira al dorso de la mano y Z apunta al antebrazo. Cotas en mm.
// Se monta una sola mano. El sistema de articulaciones refleja la otra.
import { Vector3 } from 'three';
import { emblema } from './coleccion.js';
import { padDepth, press } from './agarre.js';
const PI = Math.PI;
const v = (x=0,y=0,z=0)=>new Vector3(x,y,z);
const xyz = p => [p.x*0.001,p.y*0.001,p.z*0.001];
const power = (x,p=0.76)=>Math.sign(x)*Math.abs(x)**p;
const jet=0x0f1721, coal=0x212835, chrome=0xc4c7c7, bone=0xfff0ce;
// La parte entera selecciona piel, punto, malla de carreras o ante.
// El resto es el acabado superficial que también usa la ruta de CPU.
const hide=1.118, rib=2.037, mesh=3.061, suede=4.036;

function palette(style) {
  const {design,dark,accent,light,trim,shoulder,coat} = style;
  const [outside,inside,welt,mark,cuff,finish] = {
    arista: [0x232e3b,jet,0x101a24,light,coat,hide],
    bruma: [0x214241,0x152125,0x142b2e,trim,0x1b2a32,hide],
    umbra: [0x232936,0x0d1523,0x101a2b,trim,dark,mesh],
    ritmo: [0xb81d9e,0x181830,0x20182f,coat,0x241d38,0.049],
    duna: [0xc08345,0xa86631,0x70381c,bone,0x95562c,suede],
    orbita: [0x22304a,0x152237,0x131b2b,0x8bc4ce,0x152238,hide],
  }[design];
  return {design,dark,accent,light,trim,shoulder,coat,outside,inside,welt,mark,cuff,finish,studio:style.studio,open:style.display};
}

// Parametrización de un paño continuo con normales compartidas. Las costuras
// y los ribetes son geometría aparte para que también cambie su silueta.
function panel(a, nx, ny, position, color, surface, close=false, caps=true) {
  const ix=a.count, stride=close?nx:nx+1;
  for(let j=0;j<=ny;j++) for(let i=0;i<stride;i++) {
    const u=i/nx, w=j/ny;
    const p=position(u,w);
    const l=position(close?u-0.001:Math.max(0,u-0.001),w);
    const r=position(close?u+0.001:Math.min(1,u+0.001),w);
    const b=position(u,Math.max(0,w-0.001)),t=position(u,Math.min(1,w+0.001));
    const n=r.sub(l).cross(t.sub(b)).normalize();
    const [col,ao=1]=typeof color==='number'?[color]:color(u,w,i,j);
    const k=a.pt(xyz(p),n,col,ao,surface);
    if(j && i<nx){
      const o=i+1===stride?k+1-stride:k+1;
      a.quad(k-stride,o-stride,o,k);
    }
  }
  if(close && caps){
    const end=ix+ny*stride;
    for(let i=1;i<stride-1;i++)
      a.index.push(ix,ix+i+1,ix+i,end,end+i,end+i+1);
  }
}

// Cordón de una sola pieza. A diferencia de una sucesión de cilindros
// comparte el corte en cada curva y remata los dos extremos.
function cord(a, path, radius, col, gloss=0.06, n=4){
  const first=a.count;
  let frame;
  for(let i=0;i<path.length;i++){
    const p=path[i];
    const axis=path[Math.min(path.length-1,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize();
    if(!frame) frame=Math.abs(axis.x)<0.89?v(1):v(0,1);
    const b=axis.clone().cross(frame).normalize();
    frame=b.clone().cross(axis);
    for(let j=0;j<n;j++){
      const angle=2*PI*j/n;
      const normal=v().addScaledVector(frame,Math.cos(angle)).addScaledVector(b,Math.sin(angle));
      const k=a.pt(xyz(p.clone().addScaledVector(normal,radius)),normal,col,1,gloss);
      if(i){
        const o=j===n-1?k-j:k+1;
        a.quad(k-n,o-n,o,k);
      }
    }
  }
  const last=a.count-n;
  for(let j=1;j<n-1;j++)a.index.push(first,first+j+1,first+j,last,last+j,last+j+1);
}
const trace=(a,point,n,r,color,gloss,sides)=>
  cord(a,Array.from({length:n+1},(_,i)=>point(i/n)),r,color,gloss,sides);

// Pespunte visto sobre una pieza vuelta. Las puntadas salen y vuelven a
// entrar en el paño en lugar de formar una raya de grosor constante.
function stitches(a,at,count,tone,size=.28){
  for(let i=0;i<count;i++){
    const point=at((i+.5)/count);
    const l=at((i+.1)/count),r=at((i+.9)/count);
    point.x+=Math.sign(point.x)*.22;
    cord(a,[l,point,r],size,tone,.054,4);
  }
}

// Colocar los puntos de un tubo sobre la línea media de cada falange.
// Una sección redondeada y aplanada forma el canto cosido junto al dedo vecino.
function digit(a,p,rows,i){
  const thumb=i===4, sport=p.design==='bruma'||p.design==='umbra', vintage=p.design==='orbita';
  const steps=p.studio?2:1;
  if(p.studio){
    const last=(rows.length-1)*steps;
    rows=Array.from({length:last+1},(_,j)=>spline(rows,j/last,true));
  }
  const base=rows.map(([x,y,z])=>v(x,y,z));
  const size=base.length;
  const outer=base.map((_,j)=>{
    const dir=base[Math.min(j+1,size-1)].clone().sub(base[Math.max(j-1,0)]).normalize();
    const radial=dir.clone().cross(v(0,1)).normalize();
    if(thumb && !p.open) radial.negate();
    return [radial,radial.clone().cross(dir).normalize()];
  });
  const point=(j,t,lift=0)=>{
    const [n,h]=outer[j];
    const w=rows[j][3];
    const surface=base[j].clone().addScaledVector(n,power(Math.cos(t),0.79)*(w+lift))
      .addScaledVector(h,power(Math.sin(t),0.8)*w*(thumb?0.98:0.94));
    return p.open ? surface : press(surface,p.grip,p.studio);
  };
  const n=p.studio?18:10;
  for(let j=0;j<size;j++){
    const [radial,side]=outer[j];
    for(let k=0;k<n;k++){
      const t=2*PI*k/n, c=Math.cos(t), s=Math.sin(t);
      const normal=v().addScaledVector(radial,c).addScaledVector(side,s).normalize();
      if(j===size-1)normal.addScaledVector(base[j].clone().sub(base[j-1]).normalize(),1.7).normalize();
      const crease=j===4*steps || j===7*steps;
      const wrinkle=p.studio?.31*Math.sin(t*5+1.6*j)*Math.sin(PI*j/(size-1)):0;
      const at=point(j,t, crease ? -.83 : wrinkle);
      let color=c< -0.1?p.inside:p.outside;
      if(p.design==='ritmo') {
        if(i===3 || thumb) color=p.cuff;
        else if(j>=(i===1?10:8)*steps && c>0)color=p.coat;
      }
      const index=a.pt(xyz(at),normal,color,crease?0.74:0.99-0.19*Math.abs(s),p.finish);
      if(j){
        const o=k===n-1?index-k:index+1;
        a.quad(index-n,o-n,o,index);
      }
    }
  }
  const end=a.count-n;
  for(let k=1;k<n-1;k++)a.index.push(end,end+k,end+k+1);
  // Costura vuelta de piel. Evita pegar los cuatro dedos entre sí.
  const path=[];
  for(let j=2;j<size;j++) path.push(point(j,thumb?-0.95:0.96,0.45));
  cord(a,path,0.78,p.welt,p.finish);
  if(sport || vintage){
    // Dos protectores articulados por dedo, con una garganta en el pliegue.
    const color=vintage&&i!==3?p.shoulder:sport&&i<4?p.dark:p.welt;
    for(const [a0,b0] of [[1,4],[4,7]]){
      const pad=(u,w)=>{
        const id=(a0+w*(b0-a0-0.32)+0.16)*steps,lo=Math.floor(id);
        const t=(u-0.5)*(1.26+Math.sin(PI*w)*0.46);
        const height=0.3+(vintage?3.2:4.7)*Math.sin(PI*u)**0.6*Math.sin(PI*w)**0.65;
        return point(lo,t,height).lerp(point(lo+1,t,height),id-lo);
      };
      panel(a,p.studio?8:4,p.studio?7:4,pad,(u,w)=>[color,0.71+0.36*Math.sin(PI*u)*Math.sin(PI*w)],vintage?hide:mesh);
      if(p.studio && !vintage)trace(a,u=>pad(.09+.82*u,.87),9,.43,0x354557,hide);
    }
  } else {
    for(const j of [4,7])trace(a,t=>point(j*steps,(t-0.5)*1.59,-0.25),p.studio?9:3,0.42,p.welt);
  }
  if(p.studio){
    for(const side of [-1,1]){
      const welt=side*.898;
      const rim=[];
      for(let j=2*steps;j<size;j++)rim.push(point(j,welt,1.08));
      cord(a,rim,p.design==='duna'?.87:.5,p.welt,p.finish,5);
    }
  }
}

// Mano de exposición. Mismo patrón de palma, ribetes y cierre de la
// versión que abraza el mango. Los dedos descansan a diferentes alturas.
function relaxed(a,p){
  const knots=[0,.072,.149,.245,.35,.433,.53,.637,.739,.82,.904,.969,1];
  const volume=[1.11,1.08,1.02,1.025,.94,.98,.957,.879,.891,.88,.764,.46,.093];
  for(let i=0;i<4;i++){
    const len=[73,93,97,88][i];
    const y=[-36.5,-11.6,14.4,39.6][i],w=[11.74,13.13,13.4,12.7][i];
    const start=[-43,-49,-51,-47][i];
    const spread=[-10.2,-4.5,1.9,10.8][i];
    const curl=[34,28,21,17][i];
    const profile=knots.map((q,j)=>[
      1.8-4*Math.abs(y)/50+3*Math.sin(q*PI)-curl*q*q,
      y+q*spread-.7*q*q, start-len*q+q*q*q*curl*.18,w*volume[j]]);
    digit(a,p,profile,i);
  }
  digit(a,p,[
    [-7,24,27,13],[-8,33,24,17],[-9,40,18,20],[-11,48,11,20.2],
    [-13,54,3,18.3],[-15,59,-5,17.4],[-18,64,-14,16.4],
    [-22,69,-23,14.3],[-26,72,-32,14.5],[-31,73,-39,14],
    [-36,73,-45,12],[-39,72,-49,7],[-40,71,-50,1.8]
  ],4);
}

function fingers(a,p){
  // Índice arriba, meñique más corto. Separación, longitud y curvatura
  // independientes. La segunda falange abraza la cara delantera del mango.
  for(let i=0;i<4;i++){
    const y=[-36.5,-11.3,14.4,40.5][i],w=[12.84,13.85,14.5,13.93][i];
    const end=[-8,0,4,1][i],reach=[4,0,-1,1][i];
    const curl=[3.9,1.3,-1.2,-4.1][i];
    const rows=[
      [40,y*0.83,20,w*0.86],[46,y*0.94,8,w*1.12],[47,y,-7,w*1.09],
      [42,y,-20+reach,w*1.06],[35,y,-29+reach,w],[25,y,-36+reach,w*1.05],
      [10,y+curl*.12,-40+reach,w],[0,y+curl*.3,-40+reach,w*0.94],[-13,y+curl*.4,-36+reach,w],
      [-23,y+curl*.62,-28+reach,w],[-30,y+curl*.75,-17,w*0.95],[-32,y+curl*.86,end-4,w*0.81],[-31,y+curl,end+2,w*0.38],
    ];
    const close=40-reach-w*.94-padDepth(y,p.grip)-.83;
    const bend=[0,0,.03,.24,.52,.79,.96,1,.95,.69,.31,.06,0];
    for (let k=0;k<rows.length;k++)rows[k][2]+=bend[k]*close;
    digit(a,p,rows,i);
  }
  digit(a,p,[
    [12,16,43,17],[-5,24,44,21],[-19,31,38,21],[-28,38,31,19],
    [-34,43,25,17],[-38,47,17,17],[-40,47,6,16],[-40,46,-2,15],
    [-39,43,-11,15],[-39,39,-20,15],[-38,33,-26,13],[-36,30,-30,6],
  ],4);
}

function spline(rows, f, smooth=false){
  const t=Math.min(rows.length-1,Math.max(0,f*(rows.length-1)));
  const i=Math.min(Math.floor(t),rows.length-2),k=t-i;
  if(!smooth)return rows[i].map((x,j)=>x+(rows[i+1][j]-x)*k);
  return rows[i].map((b,j)=>{
    const a=rows[Math.max(i-1,0)][j], c=rows[i+1][j], d=rows[Math.min(rows.length-1,i+2)][j];
    return b+.5*k*((c-a)+k*((2*a-5*b+4*c-d)+k*(3*(b-c)+d-a)));
  });
}
function palm(a,p) {
  // Sección de la palma desde la base de los dedos hasta el puño.
  const rows=p.open?[
    [-67,-1,2,6,40],[-63,-1,2,12,48],[-55,-1,1,17,51],
    [-47,0,1,20,53],[-36,1,2,22,54],[-21,1,3,23,53],
    [-5,1,5,24,52],[8,0,6,23,48],[20,0,5,21,42],
    [35,0,3,20,38],[46,0,2,18,34],[58,0,2,13,28]
  ]:[
    [-24,34,2,9,38],[-17,37,2,18,47],[-6,40,2,21,53],
    [5,39,2,24,55],[13,36,3,26,56],[23,31,5,28,55],
    [33,24,6,31,53],[42,18,6,31,52],[53,12,6,32,49],
    [62,8,7,30,44],[70,4,7,25,38],[77,0,7,21,31],
  ];
  const section=(t,z,lift=0)=>{
    const [d,x,y,w,r]=spline(rows,z,p.studio);
    const bend=0.82*Math.sin(t*7+z*2.7)*Math.sin(PI*z);
    const pt=v(x+(w+lift+bend)*power(Math.cos(t)),y+(r+lift)*power(Math.sin(t)),d);
    return p.open ? pt : press(pt,p.grip,p.studio);
  };
  panel(a,p.studio?40:20,(rows.length-1)*(p.studio?2:1),(u,w)=>section(u*PI*2,w),(u,w)=>{
    const inward=Math.cos(u*2*PI)<-0.36;
    return [inward?p.inside:p.outside,0.84+0.16*Math.sin(PI*w)];
  },p.finish,true);
  // Punto sobre el dorso. U positivo hacia los dedos, V hacia el pulgar.
  const back=(u,w,h=0)=>section(w*0.986,0.425-u*0.297,h+1.1);
  const mid=(u,w,h)=>back((u-0.5)*2,(w-0.5)*1.78,h);
  const piping=(point,r=0.69,c=p.welt)=>trace(a,point,8,r,c);
  if(p.open){
    const patchAt=(x,y,r=.92)=>section(PI-(y-.5)*2.12,.13+.71*x,r);
    const race=p.design==='umbra'||p.design==='bruma';
    const heel=(u,w)=>patchAt(.37+.45*u+.041*Math.cos(w*PI),.021+w*(.57-.14*u),1.71);
    const fingers=(u,w)=>patchAt(.03+(.223+.04*Math.sin(w*5))*u+.047*w,w,1.65);
    const tone=p.design==='duna'?0x85532a:p.design==='orbita'?0x29354a:0x151d27;
    for(const patch of [heel,fingers]){
      panel(a,9,13,patch,tone,race?mesh:hide);
      for(const edge of [0,1]){
        trace(a,w=>patch(edge,w),14,.88,p.welt,hide);
        if(p.studio)stitches(a,w=>patch(edge?.946:.054,w).add(v(-.28)),13,p.inside);
      }
    }
    for(const gap of [0,.064]){
      const line=(t)=>patchAt(.36+.51*t,.84-.31*t+gap,1.1);
      trace(a,line,20,.78,p.welt,hide,6);
      if(p.studio)stitches(a,t=>line(t).add(v(-.52)),16,coal);
    }
  }
  if(p.design==='bruma'||p.design==='umbra'){
    const race=p.design==='umbra';
    const shellPoint=(u,w,r=0)=>mid(.21+.67*u+.04*Math.sin(PI*w),.05+.9*w,2.4+Math.sin(w*PI)+r);
    panel(a,p.studio?14:6,p.studio?17:8,(u,w)=>shellPoint(u,w), (u,w)=>[
      race?0x204c99:0x91b42b,.67+.32*Math.sin(w*PI)],mesh);
    // Protector inyectado con bisel y una tapa satinada embutida.
    const edge=[[-0.74,-0.55],[-0.24,-0.72],[0.59,-0.44],[0.78,-0.19],[0.8,0.16],[0.61,0.44],[-0.24,0.72],[-0.74,0.55],[-0.86,0.34],[-0.86,-0.34]];
    const rings=[[1,4.4],[0.94,6.6],[0.86,7.3],[0.84,7.1],[0.79,8.6],[0.52,10],[0.14,10.5]];
    const n=edge.length;
    for(let i=0;i<rings.length;i++)for(let j=0;j<n;j++){
      const [k,h]=rings[i],[u,w]=edge[j];
      const pos=back(.12+u*k*.72,w*k*.91,h);
      const normal=v(1,0.43*w,-0.52*u).normalize();
      const idx=a.pt(xyz(pos),normal,i===2?p.mark:i<4?jet:0x263344,1,0.23);
      if(i){const o=j===n-1?idx-j:idx+1;a.quad(idx-n,o-n,o,idx);}
    }
    const last=a.count-n;
    for(let i=1;i<n-1;i++)a.index.push(last,last+i,last+i+1);
    patch(a,p,(u,w)=>back(.115+u*.36,.345*w,11.32),p.mark);
    if(p.studio){
      for(const h of [0,1]) {
        trace(a,t=>shellPoint(h,t,.16),21,1.21,jet,hide,6);
        stitches(a,t=>shellPoint(h?.931:.06,t,.57),22,race?0x5479ad:p.trim);
      }
      for(const edge of [1,-1]){
        for(let i=0;i<3;i++){
          const inset=.28+i*.105;
          trace(a,t=>back(.258-t*.27,inset*edge,10.66+.78*Math.sin(PI*t)),13,.78,0x141d2a,.198,6);
        }
      }
    }
  } else if(p.design==='duna'){
    const at=(u,w,h=0)=>mid(0.35+0.15*Math.abs(2*w-1)+0.29*u,w,h+1.6);
    panel(a,3,8,at,0xd39757,suede);
    for(const edge of [0,1]) piping(w=>at(edge,w,0.2),0.49);
    for(let j=0;j<2;j++) for(let i=0;i<8;i++){
      const w=(i+0.5)/8,u=0.25+0.5*j;
      const pin=(x,y)=>xyz(at(u+x*0.055,w+y*0.012,0.33));
      a.face(pin(-1,0),pin(0,-1),pin(1,0),pin(0,1),p.welt,0.77);
    }
  } else if(p.design==='orbita'){
    const pad=(u,w)=>mid(0.18+0.54*u+0.08*Math.sin(PI*w),w,2.4+2.9*Math.sin(PI*u));
    panel(a,5,10,pad,0xe8ddc1,hide);
    for(const x of [0,1]) piping(y=>pad(x,y),1.22,0x4a9ea1);
    patch(a,p,(u,w)=>pad(0.53+u*0.29,0.5+w*0.23).add(v(1.3)),p.shoulder);
  } else {
    const old=p.design==='ritmo';
    const panelAt=(u,w)=>mid(0.055+u*(0.66-(old?0.29*w:0.23*Math.abs(2*w-1))),w,2.3);
    panel(a,6,10,panelAt,old?p.cuff:p.coat,0.056);
    piping(w=>panelAt(1,w),1.06,old?p.coat:p.welt);
    piping(w=>panelAt(0.9,w),0.46,old?p.accent:p.light);
    patch(a,p,(u,w)=>panelAt(0.49+u*0.39,0.5+w*0.25).add(v(1.87)),old?p.coat:p.light);
  }
  for(const sign of [-1,1]) piping(w=>back(1.02-2.1*w,sign*0.95,0.1),0.76,p.welt);
  if(p.studio){
    const thread=p.design==='duna'?0xd89a54:p.design==='ritmo'?p.coat:0x4c5560;
    for(const sign of [-1,1])stitches(a,w=>back(1-2*w,sign*.865,1.13),20,thread);
  }
}
function patch(a,p,at,color){
  a.imprint(flip=>sew(a,p,(u,w)=>at(flip*u,w),color,flip));
}
function sew(a,p,at,color,flip){
  for(const shape of emblema(p.design)){
    const polygon=flip<0?[...shape].reverse():shape;
    if(polygon.length===3){
      const [x,y,z]=polygon.map(([u,w])=>xyz(at(u,w)));
      a.face(x,y,z,null,color,1.04,.07);
      continue;
    }
    // El bordado debe seguir la convexidad de los nudillos, también cuando
    // el parche es tan largo como la palma.
    const [q,r,s,t]=polygon;
    panel(a,3,3,(u,w)=>{
      const curve=i=>(1-w)*((1-u)*q[i]+u*r[i])+w*((1-u)*t[i]+u*s[i]);
      return at(curve(0),curve(1));
    },color,.068);
  }
}

export function tailoredGlove(a,style,grip){
  const p=palette(style);
  p.grip=grip;
  palm(a,p);
  if(p.open)relaxed(a,p);
  else fingers(a,p);
  return a.done();
}

export function tailoredCuff(a,style){
  const p=palette(style);
  const old=p.design==='duna',broad=p.design==='ritmo',race=p.design==='umbra'||p.design==='bruma';
  const base=p.open?[
    [23,21,39],[28,22,39],[34,23,39],[39,24,40],[45,24,40],[52,24,39],
    [58,24,38],[65,24,39],[72,25,40],[81,27,42],[90,30,44],[102,32,46],
    [112,34,48],[117,35,48],[119,35,47],[120,31,44],
  ]:[
    [28,27,34],[39,37,42],[48,44,47],[57,46,49],[63,48,50],[68,47,48],
    [74,45,46],[80,46,47],[91,48,49],[98,49,51],[108,55,57],[117,59,61],
    [126,63,64],[133,65,66],[136,65,66],[137,59,60],
  ];
  const shell=(f,h,r=0)=>{
    const [y,rx,rz]=spline(base,h,p.studio);
    const elastic=(0.56+1.75*Math.exp(-((h-0.44)**2)/0.029))*Math.sin(17*f+2*h);
    const width=elastic+0.58*Math.sin(6*f-h*8)+r+(broad?2:0);
    const length=p.open && (old || race)?.83:1;
    return v((rx+width)*Math.cos(f),y*length+1.9*Math.sin(f*3+0.7)*(1-h),(rz+width)*Math.sin(f));
  };
  const n=p.studio?(old?72:54):old?36:24;
  panel(a,n,(base.length-1)*(p.studio?2:1),(u,w)=>shell(2*PI*u,w),(u,w,i)=>{
    const j=w*(base.length-1);
    if(old)return [j<5?0xb3773b:p.cuff,i%2?1.09:0.87];
    const c=j<4?p.outside:j<9?p.welt:j>12?p.welt:p.cuff;
    return [c,0.86+0.15*Math.sin(PI*j/3)];
  },old?rib:race?hide:0.037,true,false);
  // El elástico vuelve hacia dentro y se estrecha al llegar al forro.
  // Cerrar el fondo ahí, a 65 mm del ribete, evita una tapa plana de punto.
  const inside = old ? 0x4f301d : jet;
  const lining=(u,w)=>{
    return shell(2*PI*u,1-.56*w,-6*Math.sin(PI*.5*w));
  };
  panel(a,n,p.studio?10:6,lining,(u,w)=>[inside,.24+.69*(1-w)**2],old?suede:rib,true,false);
  const start=a.count-n;
  const plug=a.pt([0,.058,0],v(0,1),inside,.23,.034);
  for(let i=0;i<n;i++)a.index.push(start+i,start+(i+1)%n,plug);
  // Borde vuelto, vivos de una sola pieza y cincha de muñeca.
  const seam=(h,tone,r)=>trace(a,(u)=>shell(u*PI*2,h,0.8),p.studio?n:26,r,tone);
  seam(0.84,old?0xe0b57d:p.welt,1.58);
  if(old){
    seam(0.32,p.welt,1.1);
    const tab=(u,w,h=0)=>shell(-0.49+u*0.68,0.49+w*0.27,3.8+h);
    panel(a,5,3,tab,0x754120,hide);
    patch(a,p,(u,w)=>tab(0.5-u*0.64,0.49+w*0.64,1.5),p.light);
    return a.done();
  }
  const strap=(u,w,h=0)=>{
    const theta=-1.24+u*3.1+w*0.038;
    const curve=Math.max(0,Math.abs(w-0.5)*2-0.44);
    const t=theta+curve*curve*(u>0.5?-0.26:0.26);
    return shell(t,0.375+w*(race?0.291:0.237)+0.029*Math.cos(2*t),5.25+h);
  };
  panel(a,p.studio?41:18,p.studio?11:5,strap,(u,w)=>[p.welt,0.86+0.21*Math.sin(PI*w)],race?mesh:rib);
  for(const w of [0,1]){
    trace(a,(u)=>strap(u,w,0.56),p.studio?41:17,1.2,broad?p.coat:p.inside);
    if(p.studio)stitches(a,t=>strap(t,.11+.78*w,.77),40,broad?p.accent:0x555b6b,.33);
  }
  if(p.design==='orbita'){
    for(let i=0;i<2;i++)trace(a,t=>strap(0.05+0.58*t,0.26+i*0.24,2.4),10,1.27,i?p.shoulder:p.mark);
  }
  const badge=(u,w)=>strap(0.365-u*0.13,0.522+0.55*w,4.2);
  patch(a,p,badge,p.design==='orbita'?bone:p.mark);
  // Hebilla de alambre de sección redonda. La presilla pasa por su centro.
  const buckle=(u,w)=>strap(0.67+u*0.113,-0.096+w*1.17,5.1);
  cord(a,[[0.13,0],[0.83,0],[1,0.09],[1,0.91],[0.82,1],[0.16,1],[0,0.91],[0,0.1],[0.13,0]]
    .map(uv=>buckle(...uv)),1.57,chrome,0.64,6);
  panel(a,3,3,(u,w)=>strap(0.724+0.134*u,0.06+w*0.88,4.8+3.9*Math.sin(PI*u)),broad?p.coat:p.outside,rib);
  return a.done();
}
