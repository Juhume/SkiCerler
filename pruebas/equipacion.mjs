import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { coleccion, conjunto, coincide, elegido, modelo, piezas, seleccion } from '../fuentes/coleccion.js';
import { gafas } from '../fuentes/gafas.js';
import { SeatedRider } from '../fuentes/visitantes.js';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';
import { plane } from './plano.mjs';

const names=['', ...coleccion.map(c=>c.design)];
assert.equal(new Set(names).size,7);
assert.equal(Object.keys(piezas).length,7);
assert.equal(coleccion.filter(c=>c.retro).length,3);
assert.equal(new Set(coleccion.map(c=>c.brand)).size,3);
assert.deepEqual(seleccion({boots:'constructor',gloves:'__proto__',pants:55,pack:'false'}),conjunto());
for(const id of names){
 const q=conjunto(id);
 assert.deepEqual(seleccion(JSON.parse(JSON.stringify(q))),q);
 assert.equal(elegido(q),id);
 assert(!coincide(q,{...q,pack:!q.pack}));
 for (const piece of Object.keys(piezas)){
    const mixed={...q,[piece]:id?'':'duna'};
    assert.equal(elegido(mixed),null);
    assert.deepEqual(seleccion(mixed),mixed);
 }
 if(id){
   const variant=modelo(id,true,true,true);
   assert(variant.display&&variant.studio&&variant.detail);
   assert.equal(variant,modelo(id,true,true,true));
   assert.notEqual(variant,modelo(id,true,false,true));
   assert.notEqual(variant,modelo(id,true,true));
 }
}
const camera={matrixWorld:new Matrix4().makeTranslation(0,2001,-.07),position:new Vector3(0,2001,-.07)};
const source=plane(17,12,4);
for(let i=0;i<80;i++)source.step({steer:.64,tuck:true});
const vectors=Array.from({length:3},()=>new Vector3());
function mesh(part,name){
 const {vertices:v,index,count}=part;
 assert.equal(v.length,10*count);
 assert(v.every(Number.isFinite), name+' vértices');
 assert(index.every(k=>k<count),name+' índices');
 assert.equal(index.length%3,0);
 for(let i=0;i<v.length;i+=10)
   assert(Math.abs(Math.hypot(v[i+3],v[i+4],v[i+5])-1)<1e-4,name+' normal '+i);
 const [p,q,r]=vectors;
 for(let j=0;j<index.length;j+=3){
   p.fromArray(v,index[j]*10);
   q.fromArray(v,index[j+1]*10).sub(p);
   r.fromArray(v,index[j+2]*10).sub(p);
   assert(q.cross(r).lengthSq()>1e-20,name+' triángulo sin área '+j);
 }
}

function inspect(body){
 const {n,j,index,appearance,data}=body, {start,count}=body.geo.drawRange;
 assert(n*7<=data.length && j<=index.length && start+count<=index.length);
 assert(index.subarray(0,Math.max(j,start+count)).every(id=>id<n));
 assert(data.subarray(0,n*7).every(Number.isFinite));
 if(appearance)assert(appearance.subarray(0,n*7).every(Number.isFinite));
 return [n,Math.max(j,start+count)];
}

const widths=new Map();
for(const [detail,studio] of [[false,false],[true,false],[true,true]]){
 const body=new Athlete(false,detail,studio);
 const wardrobe=body.outfit;
 const label=studio?'Probador':detail?'WebGL':'CPU';
 if(detail){
    body.enableMaterials();
    if(!studio){
      body.rigging=new RiderRig(body);
      body.castShadow=true;
    }
 }
 for(const id of names.slice(1)){
   for(const isolated of [false,true]){
    wardrobe.equip(conjunto(id),isolated?'gloves':null);
    for(const k of ['glove','cuff'])mesh(wardrobe.kit[k],label+' '+id+' '+k);
   }
 }

 // Los tamaños de la chaqueta, el pantalón, el casco, los bastones y
 // el guante son independientes. Maximizar por separado cada sumando
 // comprueba incluso combinaciones mayores que cualquier conjunto de serie.
 // El par bota/tabla comparte herrajes, por eso se barre como una unidad.
 const groups={
   jacket:['shell','sleeve','arm'],pants:['shin','thigh'],helmet:['helmet'],gloves:['glove','cuff'],poles:['pole']
 };
 let most=[0,0],chair=[0,0];
 const guest=studio?null:new SeatedRider(detail);
 const lift={state:{seconds:4.7},camera,renderer:{lighting:body.lighting,api:{visibility:()=>1}},cpu:!detail};
 if(guest && detail)guest.enableMaterials();
 const outfits=[];
 for(const id of names){
   for(const [pack,bib] of [[false,false],[true,false],[false,true]]){
     outfits.push({...conjunto(id),pack,bib});
   }
   for(const glass of gafas)outfits.push({...conjunto(id),glasses:glass.id});
 }
 for(const metric of ['vertices','indices']){
   const largest=conjunto(),best={};
   for(const choice of outfits){
     wardrobe.equip(choice);
     for(const [key,parts] of Object.entries(groups)){
       const sum=parts.reduce((sum,k)=>{
         const item=wardrobe.kit[k];
         const copies=k==='shell'||k==='helmet'?1:2;
         return sum+copies*(metric==='vertices'?item.count:item.index.length);
       },0);
       if(sum>(best[key]??0)){
         best[key]=sum;
         largest[key]=choice[key];
         if(key==='jacket'){
           largest.pack=choice.pack;
           largest.bib=choice.bib;
         }
         if(key==='helmet')largest.glasses=choice.glasses;
       }
     }
   }
   for (const skis of names)for(const boots of names){
     const choice={...largest,skis,boots};
     body.equip(choice);
     body.pose(source,true,camera);
     most[0]=Math.max(most[0],body.n);most[1]=Math.max(most[1],body.j);
     if(!studio){
       body.pose(source,false,camera);
       const {start,count}=body.geo.drawRange;
       most[1]=Math.max(most[1],start+count);
       guest.ride(lift,1,false,0,2000,0,.1,.02,1,.05,choice);
       chair[0]=Math.max(chair[0],guest.n);
       chair[1]=Math.max(chair[1],guest.j);
       assert.equal(guest.choice,choice);
       assert.equal(guest.outfit.boardStyle?.design??'',skis);
       assert.equal(guest.outfit.kit.boot,body.outfit.kit.boot);
       assert(guest.n*7<=guest.data.length && guest.j<=guest.index.length);
     }
   }
 }
 assert(most[0]*7<=body.data.length && most[1]<=body.index.length);
 const line=names.map((id,i)=>({
    ...conjunto(id),boots:names[(i+2)%7],helmet:names[(i+3)%7],gloves:names[(i+5)%7],pack:i%2===0,bib:i%2===1,glasses:gafas[i]?.id??''
 }));
 for(const choice of [...line,...line.slice().reverse()]){
   body.equip(choice);
   body.pose(source,true,camera);
   inspect(body);
   if(!studio){
     body.pose(source,false,camera);
     inspect(body);
     if(body.rigging)assert(body.geo.drawRange.start && body.rigging.viewFaces);
     for(const sit of [0,.45,1])for(const eyes of [false,true]){
       guest.ride(lift,2,eyes,0,2000,0,-.8,2.6*(1-sit),sit,-.02,choice);
       inspect(guest);
       assert.equal(guest.filter,body.filter);
     }
     guest.ride(lift,2,false,0,2000,0,-.8,0);
     assert.equal(guest.choice,null);
     assert.equal(guest.outfit.boardStyle,undefined);
     inspect(guest);
   }
 }
 widths.set(label,most);
 console.log(label+' · máximos de vértices e índices de las combinaciones',most);
 if(guest)console.log(label+' · máximos en el telesilla',chair);
}
assert(widths.get('Probador')[0]>widths.get('WebGL')[0]);
assert(widths.get('WebGL')[0]>widths.get('CPU')[0]);

// Reconstruir en coordenadas del mundo el centro del botín deformado, sin
// leer las fórmulas del pantalón. Su eje de tela debe pasar por ese centro.
// En el mismo fotograma comprobar la distancia entre los dedos y el puño.
const b=new Athlete(false,true);
b.anticipate=true;b.enableMaterials();b.rigging=new RiderRig(b);
const local = new Vector3(),rim=new Vector3(),axis=new Vector3(),mat=new Matrix4();
let maxError=0,minAngle=90,tuckAngle=90,cases=0;
const scenarios=[
 [0,1,0,i=>({tuck:i<142,brake:i>=142&&i<167})],
 [18,13,9,i=>({jump:i>=36&&i<102,steer:i>=102&&i<175?1:0})],
 [22,18,0,i=>({jump:i>50&&i<111,steer:.77*Math.sin(i/43),tuck:i<78,brake:i>338})],
 [16,13,-6,i=>({jump:i>=36&&i<102,steer:i>10&&i<144?-.85:0})],
];
for (const [speed,pitch,roll,inputs] of scenarios) {
 const s=plane(speed,pitch,roll);
 for(let i=0;i<432;i++){
   s.step(inputs(i));
   if(i%11===0)b.equip({...conjunto(names[(i/11+1)%7]),boots:names[(i/11+3)%7]});
   b.pose(s,true);
   const {parts,matrices:m}=b.rigging;
   const {highY,highZ}=b.outfit.bootProfile;
   for(const side of [-1,1]){
     const spatial=side<0?'indexOf':'lastIndexOf';
     const at=key=>16*(1+parts[spatial](b.outfit.kit[key]));
     const boot=at('boot'),shin=at('shin');
     assert(boot>0&&shin>0);
     assert(m[boot+3]<-.14 && m[boot+3]>-.15);
     const dy=Math.max(0,highY+m[boot+3]);
     rim.set(dy*m[boot+7],highY,highZ+dy*m[boot+11]);
     mat.fromArray(m,boot);
     // La cuarta fila se reserva al pivote, no es una perspectiva.
     const e=mat.elements;e[3]=e[7]=e[11]=0;e[15]=1;
     rim.applyMatrix4(mat);
     local.fromArray(m,shin+12);axis.fromArray(m,shin+4).normalize();
     maxError=Math.max(maxError,rim.sub(local).cross(axis).length());
     const k=side<0?3:10,elbow=b.joints[k+2],hand=b.joints[k+3],tip=b.joints[k+4];
     const dot=local.subVectors(elbow,hand).normalize().dot(axis.subVectors(tip,hand).normalize());
     // En marcha la mano deja unos 45° entre la vara y el antebrazo: es cuando
     // sale del guante sin tocar la manga, que comprueba gesto.mjs con los
     // triángulos. Al rematar la remada afloja el puño y se acercan más.
     const grip=Math.acos(Math.abs(dot))*180/Math.PI;
     if(s.tuck<.02)minAngle=Math.min(minAngle,grip);
     else tuckAngle=Math.min(tuckAngle,grip);
     assert(Math.abs(tip.distanceTo(hand)-1.24)<1e-7);
     cases++;
   }
 }
}
console.log(cases+' apoyos · desviación máxima en mm y ángulo mínimo en grados',maxError*1000,minAngle,tuckAngle);
assert(maxError<.0002);
assert(minAngle>45);
assert(tuckAngle>24);
