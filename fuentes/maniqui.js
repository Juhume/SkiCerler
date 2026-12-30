// El probador usa los mismos patrones, gafas, bastones y tablas de la bajada.
// Una proyección ortográfica sobre lienzo 2D evita reservar un segundo contexto
// gráfico o descargar fotografías. Sólo hay trabajo cuando cambia la imagen.
import { Color, DepthTexture, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { contacto } from './expositor.js';
import { Cierre } from './cierres.js';
import { conjunto, modelo } from './coleccion.js';
import { bootFocus, trimStudio } from './equipo.js';
import { Athlete, ski } from './esquiador.js';
import { CharacterShadows, lightSkier } from './sombras.js';

const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const basis = [vec(1), vec(0, 1), vec(0, 0, 1)];
const rad = Math.PI / 180;
const stand = {
  x:0, y:0, z:0, yaw:0, pitch:0, roll:0, bank:0, pressure:0.5, pole:1, stance:0.15,
  fore:0.5, lead:0.018, wedge:0, brake:0, seat:0.11, fold:0.18, skiAngle:0,
  speed:0, tuck:0, edge:0, gaze:-0.085, planted:true,
};
const carve = {
  ...stand, planted:false, fore:0.53, bank:0.61, pressure:0.81, stance:0.18, seat:0.42, fold:0.59,
  skiAngle:0.087, counter:-0.26, lead:0.05, speed:18, edge:0.61, gaze:-0.41, reach:0.54,
};
const jump = {
  ...stand, planted:false, airborne:true, seat:0.51, fold:0.59, stance:0.18, lead:0.047, pitch:0.11,
  skiAngle:-0.09, airTurn:-0.14, bank:-0.08, gaze:0.18, spread:0.72, counter:0.14, height:0.57,
};

// Ángulo inicial, elevación y altura del encuadre en metros.
const views = {
  all: [145,11,2.38], turn: [202,14,2.15], jump: [149,9,2.29], jacket: [161,6,0.96],
  pants: [141,6,1.22], helmet: [141,7,0.53], gloves: [161,6,0.375],
  grip:[117,13,.325], bib:[-12,5,.79], glasses:[147,12,.42],
  skis: [-17,3,2.28], boots: [112,12,0.52], poles: [153,5,1.54],
};
export function vista(piece,choice) {
  if(piece==='closure'){
    const {angle,elevation,span}=bootFocus(modelo(choice?.boots));
    return [angle,elevation,span];
  }
  if(piece==='gloves' && choice && !choice.gloves)return views.grip;
  return views[piece] ?? views.all;
}

function producto(body, part, camera, choice, boot) {
  const { outfit } = body;
  const { kit } = outfit;
  const origin = vec();
  body.reset();
  body.frame(0,0,0,0);
  body.eye.copy(camera.position).normalize();
  if (part === 'skis') {
    // Mismo perfil milimétrico y serigrafía de pista, con espátula hacia arriba.
    body.frame(0,0,0,0,Math.PI / 2);
    for (const sign of [-1,1]) {
      const foot=vec(sign * 0.095);
      ski(body,foot,0,0,0,0,0,sign,true,false);
      if(!outfit.boardStyle) outfit.classicBinding().apply(body,foot,...basis,sign);
    }
  } else if (part === 'poles') {
    for (const sign of [-1,1]) kit.pole.apply(body,vec(sign * 0.076),...basis,sign);
  } else if (part === 'gloves' && choice.gloves && outfit.detail) {
    kit.glove.apply(body,origin,vec(0,0,-1),vec(1),vec(0,-1));
    kit.cuff.apply(body,origin,vec(0,0,-1),vec(0,-1),vec(-1));
  } else if (part === 'gloves' || part === 'grip') {
    kit.glove.apply(body,origin,...basis);
    const up = vec(0,0.246,1).normalize();
    const back = vec().crossVectors(basis[0],up).normalize();
    kit.cuff.apply(body,origin,vec().crossVectors(up,back),up,back);
    kit.pole.apply(body,origin,...basis);
  } else if (part === 'boots' || part === 'closure') {
    (boot??kit.boot).apply(body,origin,...basis);
  } else if (part === 'helmet' || part === 'glasses') {
    outfit.head(body,origin,{bank:0,gaze:0},0.88);
  } else if (part === 'bib') {
    outfit.jacket(body,origin,basis[1],basis[0]);
  } else if (part === 'jacket') {
    outfit.jacket(body,origin,basis[1],basis[0]);
    for (const sign of [-1,1]) {
      const root = vec(0.188*sign,0.502,0), elbow = vec(0.278*sign,0.208,0.01);
      const hand = vec(0.325*sign,-0.058,-0.11);
      outfit.sleeve(body,sign,root,elbow);
      const up = elbow.sub(hand).normalize();
      const back = vec().crossVectors(basis[0],up).normalize();
      kit.arm.apply(body,hand,vec().crossVectors(up,back),up,back,sign);
    }
  } else if (part === 'pants') {
    for (const sign of [-1,1]) {
      outfit.trousers(body,sign,vec(sign*0.15),vec(sign*0.14,0.45,-0.083),vec(sign*0.098,0.89,0),basis[0]);
    }
    const tone = modelo(choice.pants)?.pants ?? 0x192c43;
    if(!choice.pants) body.loft(vec(0,0.8),vec(0,0.94),[[0,0.168,0.109,tone],[0.44,0.194,0.135,tone],
      [0.83,0.166,0.134,tone],[0.85,0.171,0.14,0x151f2c],[1,0.17,0.138,0x151f2c]],18);
  } else {
    body.pose(part === 'turn' ? carve : part === 'jump' ? jump : stand,true,camera);
  }
  if(part==='closure'){
    const {x,y,z}=bootFocus(modelo(choice.boots));
    return [x,y,z];
  }
  return {
    jacket: [0,0.268,0], pants:[0,0.445,0], helmet:[0,0,-0.025], gloves:choice.gloves?[.005,.004,0]:[0,0,.046],
    grip:[0,0,.046],bib:[0,.294,0],glasses:[0,0,-.045],
    skis:[0,0.085,0], boots:[0,0.189,-0.015], poles:[0,-0.57,0],
    all:[0,0.88,-0.06], turn:[0.29,0.74,-0.15], jump:[0,0.73,-0.09],
  }[part];
}

// Se comparte el contexto WebGL del valle. La cámara, la textura de sombra
// y los parámetros del estudio viven sólo mientras esté abierto el panel.
class Studio {
  constructor(render, body) {
    this.gpu = render.gpu;
    this.camera = new OrthographicCamera(-1,1,1,-1,0.1,14);
    this.scene = new Scene();
    this.clear = new Color();
    this.develop = new Scene();
    const material = new ShaderMaterial({
      uniforms:{
        frame:{value:null},rangeMap:{value:null},stepSize:{value:1},range:{value:13.9},radius:{value:.04},
      },
      depthWrite:false,depthTest:false,
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:contacto,
    });
    this.screen=new Mesh(new PlaneGeometry(2,2),material);
    this.screen.frustumCulled=false;
    this.develop.add(this.screen);
    this.light = body.lighting.sun;
    const u = {
      ...render.u, sun:{value:this.light}, sunlight:{value:vec(1.05,0.967,0.92)},
      skylight:{value:vec(0.224,0.295,0.403)}, cloudiness:{value:0}, film:{value:0},
      winter:{value:1}, detailLevel:{value:render.compact?1:2}, descent:{value:true},
      bootA:{value:new Vector4()}, bootB:{value:new Vector4()},
      shadowSpan:{value:4.6},
    };
    this.shadow = new CharacterShadows({ gpu:render.gpu,u,compact:render.compact });
    body.enableMaterials();
    lightSkier(body.mesh,u,true);
    body.mesh.material.defines.STUDIO = 1;
    this.scene.add(body.mesh);
    this.body=body;
  }
  draw(image,scale,focus,dir,point,part,moving) {
    const {gpu,camera,body}=this;
    const {width:w,height:h}=image;
    const develop=!moving;
    const uniforms=this.screen.material.uniforms;
    if(!this.target || this.target.width!==w || this.target.height!==h || !!this.output!==develop) {
      this.target?.dispose();
      this.output?.dispose();
      this.target = new WebGLRenderTarget(w,h,{
        samples:Math.min(gpu.capabilities.maxSamples,4),
        depthTexture:develop?new DepthTexture(w,h):null
      });
      this.output=develop?new WebGLRenderTarget(w,h,{depthBuffer:false}):null;
      uniforms.frame.value=this.target.texture;
      uniforms.rangeMap.value=this.target.depthTexture;
      this.row=new Uint32Array(w);
    }
    const last=gpu.getRenderTarget(),alpha=gpu.getClearAlpha();
    gpu.getClearColor(this.clear);
    camera.right=w*.5/scale;
    camera.top=h*.5/scale;
    camera.left=-camera.right;
    camera.bottom=-camera.top;
    const center=vec(...focus);
    camera.position.copy(center).addScaledVector(dir,0.244);
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    const rgba=new Uint8Array(image.data.buffer);
    try {
      const span = {gloves:.42,grip:.42,helmet:.51,glasses:.52,bib:1.1,boots:.55,closure:.65,jacket:1.22,pants:1.24,poles:1.62,skis:2.34}[part] ?? 3.08;
      this.shadow.draw(body,point,span);
      gpu.setRenderTarget(this.target);
      gpu.setClearColor(0,0);
      gpu.clear();
      gpu.render(this.scene,camera);
      if(develop){
        uniforms.stepSize.value=1/scale;
        uniforms.radius.value=Math.min(.149,span*.061);
        uniforms.range.value=camera.far-camera.near;
        gpu.setRenderTarget(this.output);
        gpu.render(this.develop,camera);
      }
      gpu.setRenderTarget(last);
      gpu.readRenderTargetPixels(this.output??this.target,0,0,w,h,rgba);
    } finally {
      gpu.setClearColor(this.clear,alpha);
      gpu.setRenderTarget(last);
    }
    // Los píxeles de WebGL empiezan por la esquina inferior izquierda.
    const pixels=new Uint32Array(rgba.buffer);
    for(let i=0,j=(h-1)*w;i<j;i+=w,j-=w){
      this.row.set(pixels.subarray(i,i+w));
      pixels.copyWithin(i,j,j+w);
      pixels.set(this.row,j);
    }
  }
  dispose(){
    this.target?.dispose();
    this.output?.dispose();
    this.screen.geometry.dispose();
    this.screen.material.dispose();
    this.shadow.target?.dispose();
    this.shadow.simpleMaterial?.dispose();
    this.body.mesh.material.dispose();
    this.body.geo.dispose();
  }
}

export class Maniqui {
  constructor(render, detail=true) {
    this.latch=new Cierre();
    this.compact=detail && (!render?.gpu || render.compact);
    this.body = new Athlete(false,detail,detail);
    this.body.photograph = this.body.anticipate = true;
    this.body.lighting = {...this.body.lighting,sun:vec(),sky:[0.275,0.329,0.401],key:[0.95,0.885,0.78]};
    this.camera = {position:vec()};
    if(render?.gpu) this.studio=new Studio(render,this.body);
    else this.coords = new Float32Array(3 * this.body.data.length / 7);
  }
  sample(canvas, id, piece){
    const [angle,el]=vista(piece);
    const zoom={all:2.57,skis:2.18,poles:3.98,pants:1.14,helmet:1.1,jacket:1.07}[piece]??1.06;
    const offset={skis:.146,poles:.313}[piece]??0;
    const choice=piece==='glasses'?{...conjunto('arista'),glasses:id}:conjunto(id);
    this.paint(canvas,choice,piece,angle,el,zoom,true,offset);
  }
  paint(canvas, choice, part, angle, elevation, zoom = 1, miniature = false, offset = 0, moving = false, opened = 0) {
    const { body, camera } = this;
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!w || !h) return;
    const change=this.choice !== choice || this.part !== part;
    if (change) {
      if(this.latch.source)this.latch=new Cierre();
      // La bota expuesta fuera del esquí va sin las fijaciones del par clásico.
      body.equip(choice,part);
      this.choice = choice;
      this.part = part;
    }
    const a=angle*rad, e=elevation*rad;
    const c=Math.cos(a), s=Math.sin(a), t=Math.cos(e), v=Math.sin(e);
    camera.position.set(s*t, v, c*t).multiplyScalar(15);
    body.lighting.sun.set(s*0.58-c*0.45,0.69,c*0.58+s*0.45).normalize();
    const full = part === 'all' || part === 'turn' || part === 'jump';
    if(change || !this.studio || this.opened!==opened){
      this.opened=opened;
      const boot=part==='closure'?this.latch.open(body.outfit.kit.boot,opened):null;
      this.focus=producto(body,part,camera,choice,boot);
      if(this.studio && !full) body.done();
      if(change && this.compact)trimStudio(12 * 1024 ** 2);
    }
    let [ox,oy,oz]=this.focus;
    const width = full ? Math.max(1.43, 2.26*Math.abs(s)+0.4*Math.abs(c)) : part==='jacket'?0.94:part==='glasses'?.397:0;
    const span=vista(part,choice)[2];
    const layout = !miniature && (zoom>1 || part==='grip' || part==='closure') ? .82 : 1;
    let scale=zoom*Math.min(h*layout/span,width ? w/width : Infinity);
    // Los esquís clásicos son más largos y una mano se aleja bastante
    // del centro al inclinarse. Encuadrar los extremos de la pose real
    // sin recorrer los más de cien mil vértices en cada giro del visor.
    if(full && !miniature && zoom===1){
      let xlo=Infinity, xhi=-Infinity, ylo=Infinity, yhi=-Infinity;
      const joint=vec();
      for (let i=0;i<body.joints.length;i++) {
        const p=joint.copy(body.joints[i]).applyMatrix4(body.transform);
        const dx=p.x-ox, dz=p.z-oz;
        const x=dx*c-dz*s, y=(p.y-oy)*t-(dx*s+dz*c)*v;
        const radius=i<=1?.29:i===2?.2:[.14,.135,.119,.13,.06,.085,.092][(i-3)%7];
        xlo=Math.min(xlo,x-radius); xhi=Math.max(xhi,x+radius);
        ylo=Math.min(ylo,y-radius); yhi=Math.max(yhi,y+radius);
      }
      scale=Math.min(scale,w*.936/(xhi-xlo),h*.844/(yhi-ylo));
      const halfW=w*.468/scale, halfH=h*.422/scale;
      const right=Math.max(xhi-halfW,Math.min(0,xlo+halfW));
      const up=Math.max(yhi-halfH,Math.min(0,ylo+halfH));
      ox+=right*c-up*v*s; oy+=up*t; oz-=right*s+up*v*c;
    }
    // El retrato de cada ficha se recorta a la altura de la cintura.
    const centerY = (miniature && part==='all' ? 0.49 : 0.5)*h;
    const focusY = miniature && part==='all' ? 1.432 : oy+offset*span;
    const focusZ = miniature && part==='all' ? -0.15 : oz;
    const center = [ox,focusY,focusZ];
    if(this.image?.width !== w || this.image.height !== h) this.image=ctx.createImageData(w,h);
    if(this.studio) this.studio.draw(this.image,scale,center,camera.position,this.focus,part,moving);
    else this.raster(scale,ox,focusY,focusZ,centerY,c,s,t,v);
    ctx.putImageData(this.image,0,0);
    if(miniature)return;
    if(!full && part!=='boots' && part!=='helmet')return;
    if(v<=0 || zoom>1)return;
    // Proyección de los dos cantos en el suelo del estudio. Los puntos
    // se toman del par que se está mostrando, con su longitud y su apoyo.
    const project=(x,y,z)=>[
      w/2 + scale*(c*(x-ox)-s*(z-focusZ)),
      centerY + scale*((focusY-y)*t+v*(s*(x-ox)+c*(z-focusZ))),
    ];
    const footprint=(p,q,penumbra,density,span)=>{
      const ax=q[0]-p[0],ay=q[1]-p[1],length=Math.hypot(ax,ay);
      const short=Math.max(1,scale*(penumbra+span*v));
      ctx.save();
      ctx.translate((p[0]+q[0])*.5,(p[1]+q[1])*.5);
      ctx.rotate(Math.atan2(ay,ax));
      ctx.scale(Math.max(short,.56*length+scale*penumbra),short);
      ctx.globalAlpha=density*Math.min(1,v*16);
      const fade=ctx.createRadialGradient(0,0,0,0,0,1);
      fade.addColorStop(0,'#1a3043');
      fade.addColorStop(.58,'#1a304362');
      fade.addColorStop(1,'#1a304300');
      ctx.fillStyle=fade;
      ctx.fillRect(-1,-1,2,2);
      ctx.restore();
    };
    ctx.save();
    ctx.globalCompositeOperation='destination-over';
    if(part==='boots'){
      const heel=project(0,.022,.12),toe=project(0,.022,-.18);
      footprint(heel,toe,.03,.35,.15);
      footprint(heel,toe,.007,.6,.073);
    }else if(part==='helmet'){
      const anchor=project(0,-.183,0);
      footprint([anchor[0]-scale*.143,anchor[1]],[anchor[0]+scale*.143,anchor[1]],.016,.14,.18);
    }else{
      const floating=part==='jump',level=floating?-.27:0;
      for(let i=0;i<2;i++){
        const a=body.tails[i],b=body.tips[i];
        const tail=project(a.x,level,a.z),tip=project(b.x,level,b.z);
        footprint(tail,tip,floating?.15:.057,floating?.16:.26,.24);
        if(!floating)footprint(tail,tip,.01,.58,.082);
        if(part==='all'){
          const pole=body.joints[i===0?7:14].clone().applyMatrix4(body.transform);
          const base=project(pole.x,0,pole.z);
          footprint(base,base,.022,.29,.066);
        }
      }
    }
    ctx.restore();
  }
  dispose(){
    this.studio?.dispose();
    // Cabe el último conjunto completo incluso con sus accesorios. El
    // miniaturizador de CPU no interviene en la caché del maniquí principal.
    if(this.body.outfit.studio)trimStudio(6 * 1024 ** 2);
  }
  raster(scale,ox,focusY,focusZ,centerY,c,s,t,v){
    const {body}=this;
    const {data,index}=body, p=this.coords;
    const {width:w,height:h}=this.image;
    const size = w*h;
    if (!this.depth || this.depth.length < size) this.depth=new Float32Array(size);
    const depth = this.depth;
    depth.fill(-Infinity,0,size);
    const pixels=this.image.data;
    pixels.fill(0);
    for (let i=0,k=0; i<body.n*7; i+=7,k+=3) {
      const x=data[i]-ox, y=data[i+1]-focusY, z=data[i+2]-focusZ;
      const d=x*s+z*c;
      p[k]=w/2 + scale*(x*c-z*s);
      p[k+1]=centerY - scale*(y*t-d*v);
      p[k+2]=y*v + d*t;
    }
    for (let i=0;i<body.j;i+=3) {
      const A=index[i]*3, B=index[i+1]*3, C=index[i+2]*3;
      const x=p[A],y=p[A+1],x1=p[B],y1=p[B+1],x2=p[C],y2=p[C+1];
      const u1=x1-x,u2=x2-x,v1=y1-y,v2=y2-y;
      const det=u1*v2-v1*u2;
      if (Math.abs(det)<0.001) continue;
      const left=Math.max(0,Math.ceil(Math.min(x,x1,x2))),right=Math.min(w-1,Math.floor(Math.max(x,x1,x2)));
      const top=Math.max(0,Math.ceil(Math.min(y,y1,y2))),bottom=Math.min(h-1,Math.floor(Math.max(y,y1,y2)));
      if(left>right || top>bottom) continue;
      const dx1=v2/det,dx2=-v1/det,dy1=-u2/det,dy2=u1/det;
      const ca=index[i]*7+3,cb=index[i+1]*7+3,cc=index[i+2]*7+3;
      const z=p[A+2],z1=p[B+2]-z,z2=p[C+2]-z;
      for(let j=top;j<=bottom;j++){
        let f=(left-x)*dx1+(j-y)*dy1,g=(left-x)*dx2+(j-y)*dy2;
        for(let l=j*w+left,end=j*w+right;l<=end;l++,f+=dx1,g+=dx2) {
          if(f < -1e-6 || g < -1e-6 || f+g > 1.000001)continue;
          const d=z+z1*f+z2*g;
          if(d<=depth[l])continue;
          depth[l]=d;
          for(let k=0;k<3;k++)pixels[l*4+k]=255*((1-f-g)*data[ca+k]+f*data[cb+k]+g*data[cc+k]);
          pixels[l*4+3]=255;
        }
      }
    }
  }
}
