import { lentes } from './lentes.js';

// Superficies opacas y reflectantes. Las lecturas de cota sólo se hacen
// en fragmentos de vidrio cercanos, incluidos los de las gafas.
export const reflection = `
uniform sampler2D nearbyHeight,distantHeight,coverMap;
float readHeight(sampler2D field,vec2 coord){
    float size=float(textureSize(field,0).x);
    vec2 sampleAt=coord*((size-1.)/size)+.5;
    return dot(textureLod(field,sampleAt,0.).rg,vec2(4080.,15.9375));
}
float altitude(vec2 p){
    vec2 d=p-.25;
    if(max(abs(d.x),abs(d.y))<4096.)return readHeight(nearbyHeight,d/8192.);
    return readHeight(distantHeight,d/65536.);
}
vec3 environmentColor(vec3 origin,vec3 r,float gloss,out float visibleSky){
    vec3 clearSky=skySample(r,gloss);
    float highlight=pow(max(0.,dot(r,sun)),361.);
    clearSky+=glow*highlight*(1.-cloudiness)*.49;
    visibleSky=1.;
    if(r.y>.78)return clearSky;
    vec2 s=origin.xz;
    float ground=altitude(s);
    float start=max(origin.y,ground+.59);
    float angle=r.y/max(.001,length(r.xz));
    vec2 dir=normalize(r.xz+vec2(.000001,0.));
    float t=5.,back=0.,gap=1.;
    // Medir la primera intersección en vez de pintar una franja fija.
    // El horizonte de las gafas rota con la cabeza y la ladera del valle.
    for(int i=0;i<21;i++){
      vec2 p=s+t*dir;
      gap=start+angle*t-altitude(p);
      if(gap<0.)break;
      back=t;
      t*=1.477;
    }
    if(gap>=0.)return clearSky;
    visibleSky=0.;
    for(int i=0;i<4;i++){
      float middle=.5*(t+back);
      if(start+angle*middle<altitude(s+middle*dir))t=middle;
      else back=middle;
    }
    vec2 hit=s+dir*t;
    vec2 local=hit-.25;
    float range=max(abs(local.x),abs(local.y));
    float stepSize=t<800.?13.:55.;
    vec2 delta=vec2(stepSize,0.);
    vec3 slope=normalize(vec3(altitude(hit-delta)-altitude(hit+delta),2.*stepSize,
                              altitude(hit-delta.yx)-altitude(hit+delta.yx)));
    float light=1.,woods=0.;
    if(range<4090.){
      light=dot(textureLod(solarMap,local/(2049.*4.)+.5,1.).rgb,lightChannel);
      woods=textureLod(coverMap,hit/8192.+.5,1.).r;
    }
    vec3 snowLight=skylight*(.69+.31*slope.y)+sunlight*light*max(.035,dot(slope,sun));
    vec3 land=expose(snowLight)*mix(.51,1.,smoothstep(.734,.865,slope.y)*winter);
    land=mix(land,vec3(.118,.182,.205),woods*.82);
    vec3 tint=mix(land,airTint(r),smoothstep(1000.,18400.,t));
    return tint;
}
vec3 brushed(float gloss,vec3 ray){
    vec3 ground=mix(vec3(.35,.34,.31),vec3(.75,.827,.91),winter);
    return mix(ground,skySample(ray,gloss),smoothstep(.025,.205,ray.y));
}
`;

export const station = `
 uniform sampler2D timberMap,wallMap,snowMap,barkMap,rockMap;
 varying vec3 rgb;
 varying vec3 smoothN;
 varying vec2 faceUV;
 varying vec3 coating;
 void main(){
    vec3 p=siteWorld+cameraPosition;
    float d=length(siteWorld);
    vec3 ray=siteWorld/max(.001,d);
    int kind=int(coating.x+.25);
    vec3 n=geometricNormal();
    float snowLoad=coating.y;
    float fine=1.-smoothstep(28.,163.,d);
    vec3 albedo=rgb;
    float gloss=.025;
    float veins=0.;
    if(kind==14){
      // La veta se prolonga entre caras contiguas. Nieve únicamente
      // en repisas orientadas hacia arriba y en sus grietas.
      vec2 uv=vec2(dot(p.xz,vec2(.736,.642))+.19*p.y,-p.y+.204*p.x-.21*p.z);
      uv=mix(uv,p.xz,smoothstep(.57,.91,n.y));
      vec3 slab=texture2D(rockMap,uv/4.7).rgb-.5;
      vec3 grit=texture2D(rockMap,uv.yx/1.49).rgb-.5;
      float mineral=slab.z+.59*grit.z;
      albedo*=clamp(.984+mineral*2.13,.436,1.62);
      float cap=smoothstep(.527,.843,n.y+.49*slab.y-.43*mineral);
      snowLoad=max(snowLoad,winter*cap);
      n=normalize(n+vec3(slab.x,slab.y,-slab.x*.84)*.93*(1.-snowLoad));
    }
    if(fine>0.){
      if(kind==1||kind==2){
        vec2 st=(faceUV+vec2(.07,.66))/(kind==1?vec2(2.84,2.08):vec2(3.74,2.93));
        vec3 surface=(kind==1?texture2D(timberMap,st):texture2D(wallMap,st)).rgb-.5;
        float age=texture2D(grain,st*.079+.985).r-.5;
        vec3 right=abs(n.y)<.8?normalize(vec3(n.z,0.,-n.x)):vec3(1.,0.,0.);
        vec3 down=abs(n.y)<.8?vec3(0.,-1.,0.):vec3(0.,0.,1.);
        float rough=kind==1?.481:1.04;
        n=normalize(n+fine*rough*(right*surface.x+down*surface.y));
        veins=surface.z;
        albedo*=1.+fine*(surface.z*(kind==1?1.063:1.17)+age*.184);
        if(kind==1){
          // Variación entre tablas de 26 cm y veta del escaneado.
          float board=texture2D(grain,vec2((floor((faceUV.y+.66)/.26)+.5)/256.,.4297)).r-.5;
          albedo*=1.+.139*fine*board;
          gloss=.078;
        }
      }else if(kind==9){
        float cap=1.-smoothstep(14.,55.,d);
        vec2 st=(faceUV+vec2(.02,.298))/vec2(1.184,2.081);
        vec3 sampleBark=texture2D(barkMap,st).rgb-.5;
        float age=texture2D(grain,st*vec2(.293,.054)).r-.5;
        vec3 tangent=normalize(vec3(n.z+.0001,0.,-n.x));
        if(dot(smoothN,smoothN)>.00000001){
          vec3 ns=normalize(smoothN);
          float same=dot(ns,n);
          n=normalize(mix(n,ns*sign(same),.783*smoothstep(.57,.872,abs(same))));
        }
        // El patrón claro queda restringido a la cara superior de cada brazo.
        n=normalize(n+cap*(tangent*sampleBark.r+vec3(0.,-.78*sampleBark.g,0.)));
        albedo*=1.+cap*(1.243*sampleBark.z+.302*age);
        float deposit=smoothstep(.614,.919,n.y+age*.219+sampleBark.z*.46);
        albedo=mix(albedo,vec3(.69,.748,.815),deposit*winter*.758);
        gloss=.029;
      } else if(kind==5||kind==7||kind==8||kind==11||kind==12){
        if(dot(smoothN,smoothN)>.0000001 && (kind==5||kind==8||kind==12)){
          vec3 ns=normalize(smoothN);
          float same=dot(ns,n);
          n=normalize(mix(n,ns*sign(same),.92*smoothstep(.52,.908,abs(same))));
        }
        float marks=texture2D(grain,faceUV*vec2(.052,.621)).r-.5;
        gloss=kind==5?.61:kind==8?.127:kind==11?.293:kind==12?.398:.214;
        albedo*=1.+fine*(.044*marks-.056*smoothstep(-.5,.1,-faceUV.y));
        if(kind==8 && d<14.){
          // Grano duro del vinilo en el acolchado y el caucho de la pinza.
          vec3 g=texture2D(grain,faceUV*1.966).rgb-.5;
          float span=1.-smoothstep(3.,14.,d);
          albedo*=1.+.118*span*g.x;
          n=normalize(n+g*.116*span);
        }
        if(kind==12){
          // Paso de los torones en metros, atenuado cuando baja de un píxel.
          float angle=6.*atan(n.x+.00001,n.y+.00001)-faceUV.x*109.;
          float twist=sin(angle)*(1.-smoothstep(.75,3.8,fwidth(angle)));
          albedo*=1.+.164*twist;
          n=normalize(n+vec3(n.y,-n.x,.06)*.069*twist);
        }
      }
      if(kind==6&&snowLoad<.5){
        float joint=abs(fract(faceUV.y/.293)-.5);
        albedo*=.97-.227*(1.-smoothstep(.0,.06,joint))+.091*(texture2D(grain,faceUV*.055).r-.5);
      }
      if(snowLoad>.0){
        if(kind==0&&snowLoad>.88&&dot(smoothN,smoothN)>.0000001){
          vec3 ns=normalize(smoothN);
          n=normalize(mix(n,ns*sign(dot(ns,n)),.86));
        }
        vec3 frost=texture2D(snowMap,p.xz*.431).rgb-.5;
        albedo=mix(albedo,vec3(.97,.991,1.)*(1.+.09*frost.z),snowLoad);
        n=normalize(n+vec3(frost.x,0.,frost.y)*.323*fine*snowLoad);
        gloss*=1.-snowLoad;
      }
    }else albedo=mix(albedo,vec3(.97,.991,1.),snowLoad);
    float facing=dot(n,sun);
    float lit=siteLight(p,n,facing);
    float ao=normalMap(p.xz-.25).b;
    float diffuse=max(0.,facing);
    float up=n.y;
    vec3 bounce=vec3(.153,.155,.156)*(.43+.57*winter);
    vec3 indirect=(skylight*(.83+.18*up)+bounce*(1.-up))*(.744+.31*ao);
    vec3 direct=sunlight*lit*(.047+.97*diffuse);
    float viewCos=clamp(dot(n,-ray),0.,1.);
    float rim=fifth(1.-viewCos);
    vec3 reflected=reflect(ray,n);
    float sunRef=max(.0,dot(reflected,sun));
    vec3 col=expose(albedo*albedo*(indirect+direct));
    if((kind==3||kind==4||kind==13) && fine>0.){
      float outside=0.;
      vec3 env;
      if(d<95. && detailLevel>.5)env=environmentColor(p,reflected,1.66,outside);
      else env=brushed(3.4,reflected);
      // El plano de las vigas se sitúa detrás del cristal. Al recorrer la
      // fachada a pie se desplaza respecto a los marcos y al paisaje reflejado.
      vec3 side=normalize(vec3(n.z,.00001,-n.x));
      vec2 uv=vec2(dot(side,p),p.y);
      vec2 room=uv+vec2(dot(side,ray),ray.y)*2.61/max(.29,viewCos);
      vec2 repeatUV=room/vec2(2.29,2.96);
      vec2 frame=abs(fract(repeatUV)-.5);
      float wood=smoothstep(.02,.086,frame.x)*smoothstep(.043,.114,frame.y);
      float contrast=1.-smoothstep(.08,.38,max(fwidth(room.x),fwidth(room.y)));
      float shading=texture2D(grain,room*vec2(.004,.006)).r-.5;
      float shade=.725+.38*(wood-.5)*contrast+.265*shading;
      float transmission=.374+.483*rim;
      vec3 tint=vec3(.62,.819,.965);
      vec3 inside=kind==4?vec3(.954,.673,.364):albedo*.46+vec3(.089,.053,.041);
      if(kind==13){
        // El interior de las terminales lleva arriostramientos y conductos
        // detrás del acristalamiento continuo, con paralaje respecto al marco.
        vec2 v=room*vec2(.529,.816);
        vec2 edges=abs(fract(v)-.5);
        float diagonal=abs(fract(v.x+.673*v.y)-.5);
        float recess=smoothstep(.019,.087,min(min(edges.x,edges.y),diagonal));
        inside=mix(vec3(.066,.099,.12),albedo*1.117,.391+.427*recess*contrast);
        tint=mix(vec3(.51,.694,.842),vec3(.69,.832,.901),rim);
        transmission=.438+.441*rim;
        shade=.847+.312*shading;
      }
      inside*=shade;
      vec2 lamps=abs(fract((room+vec2(.0,.3))/vec2(3.05,2.96))-.5);
      float bulbs=(1.-smoothstep(.016,.052,lamps.y))*(1.-smoothstep(.034,.12,lamps.x));
      if(kind!=13)inside+=vec3(.912,.681,.359)*(.065*exp(-23.*length(lamps))+bulbs*contrast);
      vec3 pane=mix(inside,env*tint,transmission);
      pane+=.016*(texture2D(grain,uv*.013).r-.5);
      pane+=glow*pow(sunRef,412.)*lit*.419*(1.-cloudiness);
      col=mix(col,pane,fine);
    }else if(fine>0.){
      if(gloss>.12){
        vec3 metal=brushed(kind==5?4.7:3.64,reflected);
        col=mix(col,metal*mix(vec3(1.),albedo,.42),fine*gloss*(.45+.384*rim));
      }
      float spot=pow(sunRef,kind==5?49.:(kind==7||kind==11)?144.:kind==12?82.:19.);
      col+=glow*(.921-.625*veins)*gloss*lit*spot*fine*(1.-cloudiness);
    }
    float fog=clamp(coating.z*mist,0.,.675);
    gl_FragColor=vec4(emit(mix(col,airTint(ray),fog)),1.);
 }
`;

// La profundidad y el color deben conservar exactamente las mismas siluetas.
export const cutout = `
    vec4 c=texture2D(designs,coord);
    if(c.a<.32)discard;`;

// Las láminas de ramas comparten una normal de copa orientada hacia el
// exterior del árbol. Así no se ven las esquinas de las tarjetas cruzadas.
export const vegetation = `
 uniform float snow;
 uniform sampler2D designs;
 varying vec2 coord;
 varying vec3 ink;
 varying vec3 origin;
 void main(){
    ${cutout}
    vec3 p=siteWorld+cameraPosition;
    float d=length(siteWorld);
    vec3 viewDir=siteWorld/max(.01,d);
    float sky=directAt(p.xz-.25)*cloudSun(p);
    float fog=min(.78,ink.y*mist);
    bool tree=ink.z < -1.5;
    if(tree){
      float frosted=smoothstep(.286,.673,c.g);
      if(snow<.5)c.rgb=mix(c.rgb,vec3(.118,.235,.133)*(1.+c.g),frosted);
      vec3 n=normalize(vec3((p.x-origin.x),max(.04,(p.y-origin.y)*.143),p.z-origin.z)-.23*viewDir);
      float face=dot(n,sun);
      float layer=smoothstep(0.,.75,p.y-origin.y);
      float shade=d<95.?stationShade(p,.00031):0.;
      float key=(.14+.69*max(.0,face)+.174*max(.0,dot(viewDir,sun)))*sky*(1.-.78*shade);
      vec3 ambient=skylight*(.859+.39*n.y)+vec3(.12,.133,.122);
      vec3 gain=(ambient+sunlight*key)*(.65+.425*layer);
      vec3 base=c.rgb*ink.x;
      // Rebote de la nieve y transmisión cálida en las puntas.
      vec3 needles=vec3(1.047,1.105,.897)*base;
      base=mix(needles,base*(1.+.114*sky),frosted);
      c.rgb=expose(base*base*gain);
    } else{
      vec3 n=geometricNormal();
      float facing=max(0.,dot(n,sun));
      float pos=siteLight(p,n,facing);
      vec3 gain=vec3(.587,.645,.702)+(.468*facing+.117)*pos*sunlight;
      c.rgb*=ink.x*sqrt(gain);
    }
    gl_FragColor=vec4(mix(c.rgb,airTint(viewDir),fog),1.);
 }`;

// El casco, la lente y los tejidos se dibujan en una única llamada por
// deportista. El último componente de la normal codifica el tipo de acabado.
export const equipment = `
uniform sampler2D loom;
// En el canto de una pieza el centro del píxel cae fuera del triángulo. Sin
// "centroid" el color se extrapola y el contorno se llena de puntos claros.
centroid varying vec4 fibre;
varying vec3 pattern;
centroid varying vec4 tone;
float thread(vec2 uv) {return texture2D(grain,uv).r-.5;}
#ifdef STUDIO
// Paneles del estudio reflejados en la lente, herrajes y laca.
vec3 softboxes(vec3 r,float gloss){
    vec3 a=mat3(viewMatrix)*r;
    float blur=.152-.127*gloss;
    vec2 h=abs(a.xy-vec2(-.65,.4))-vec2(.155,.393);
    vec2 l=abs(a.xy-vec2(.87,.07))-vec2(.066,.59);
    float key=1.-smoothstep(-blur,blur,max(h.x,h.y));
    float window=1.-smoothstep(-blur,blur,max(l.x,l.y));
    float top=smoothstep(.72,.925,a.y);
    vec3 panels=key*vec3(1.,.945,.862)+window*vec3(.69,.806,1.);
    return panels*smoothstep(-.19,.1,a.z)+top*vec3(.66,.728,.79);
}
// Ventanas verticales, banderas negras de contraste y el rebote del suelo.
// En los redondeos submilimétricos ensanchar el reflejo evita dientes al girar.
vec3 metalRoom(vec3 r,vec3 panels,float rough,float footprint) {
    vec3 v=mat3(viewMatrix)*r;
    float blur=rough*rough*.66+min(footprint,.16);
    float strip=1.-smoothstep(.043-blur,.056+blur,abs(v.x-.363-.078*v.y));
    float side=1.-smoothstep(.115-blur,.12+blur,abs(v.x+.87-.12*v.y));
    float flag=1.-smoothstep(.047-blur,.069+blur,abs(v.y+.231+v.x*.09));
    vec3 base=mix(vec3(.029,.044,.061),vec3(.49,.54,.64),smoothstep(.08,.84,v.y));
    base+=vec3(.54,.54,.52)*(1.-smoothstep(-.56,-.11,v.y));
    base*=1.-flag*.90;
    vec3 streaks=(vec3(1.,.945,.84)*strip+vec3(.73,.84,1.)*side)*smoothstep(-.81,.15,v.y);
    return base+panels*1.72+streaks*1.47;
}

vec4 triplanarThread(vec3 p){
    vec3 g=abs(cross(dFdx(p),dFdy(p)));
    g/=max(1.e-16,max(g.x,max(g.y,g.z)));
    g*=g;
    g*=g;
    g/=max(.001,g.x+g.y+g.z);
    return texture2D(loom,p.zy/.064)*g.x+texture2D(loom,p.xz/.064)*g.y+texture2D(loom,p.xy/.064)*g.z;
}
#endif
${lentes}
float fabric(vec2 uv,float distanceToEye){
    vec2 weave=uv*vec2(383.,413.);
    vec2 size=fwidth(weave);
    float fade=1.-smoothstep(.19,.62,max(size.x,size.y));
    float stitch=cos(TAU*weave.x)*cos(TAU*weave.y);
    float seam=sin(TAU*(weave.x-weave.y));
    vec2 grid=abs(fract(uv*109.)-.5);
    float crossweave=1.-smoothstep(.015,.106,min(grid.x,grid.y));
    float cord=.024*crossweave*(1.-smoothstep(.37,1.,max(size.x,size.y)));
    float grain=thread(uv*1.73)*.178+thread(uv*.236)*.064;
    return (.053*stitch+.029*seam)*fade+cord+grain*(1.-smoothstep(2.,11.,distanceToEye));
}
void main(){
    vec3 p=siteWorld+cameraPosition;
    float d=max(.001,length(siteWorld));
    #ifdef STUDIO
    vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    d=clamp(920.*max(length(dFdx(siteWorld)),length(dFdy(siteWorld))),.35,5.);
    #else
    vec3 eye=-siteWorld/d;
    #endif
    vec3 flatN=geometricNormal();
    bool rigid=fibre.w< -1.5;
    bool lens=fibre.w<-.5 && !rigid;
    vec3 n=flatN;
    if(!rigid){
      n=fibre.xyz*inversesqrt(max(.0000001,dot(fibre.xyz,fibre.xyz)));
      if(dot(n,eye)<0.)n=-n;
    }
    float kind=floor(max(0.,fibre.w)+.00001);
    float gloss=rigid?(fibre.w< -2.005?min(.92,-2.-fibre.w):.116):clamp(fibre.w-kind,.0,.92);
    float hard=smoothstep(.061,.247,gloss);
    bool lacquer=kind==5.;
    float fabricWeight=rigid||lens||lacquer?0.:kind>0.?.92:1.-smoothstep(.053,.108,gloss);
    float mat=0.;
    vec2 uv=vec2(pattern.x-.458*pattern.z,pattern.y+.168*pattern.z);
    #ifdef STUDIO
    vec4 fibres=triplanarThread(pattern);
    #endif
    if(d<25. && detailLevel>.5 && fabricWeight>0.){
       // En el patrón del fabricante cada mosaico cubre 64 mm. Los cuatro
       // relieves comparten una lectura filtrada y sus niveles de detalle.
       #ifdef STUDIO
       vec4 loomSample=fibres;
       #else
       vec4 loomSample=texture2D(loom,uv/.064);
       #endif
       float relief=kind==1.?loomSample.g-.52:kind==2.?loomSample.b-.5:kind==3.?loomSample.a-.5:
                    kind==4.?loomSample.g-.52:loomSample.r-.5;
       float height=kind==1.?.00042:kind==2.?.00054:kind==3.?.00034:kind==4.?.00027:.000185;
       mat=fabricWeight*(fabric(uv,d)*.58+relief*(kind==2.?.48:.31));
       // Altura en metros sobre la pieza antes de articularla. Los pliegues
       // largos se curvan al envolver el codo y cambian de dirección en la
       // cara opuesta. Las costuras finas se atenúan con la huella del píxel.
       float bend=thread(uv*.026);
       vec2 crease=vec2(uv.x*.042+.053*pattern.z,
           .123*uv.y+pattern.x*(.044+.29*pattern.z)+.0041*bend);
       float wrinkle=thread(crease);
       float wrinkle2=thread(crease*vec2(.67,1.94)+.41);
       float wear=1.-smoothstep(8.,25.,d);
       float pinch=exp(-116.*square(wrinkle+.296));
       float h=((.00225*wrinkle+.00085*wrinkle2-.00098*pinch)*(kind>0.?.43:1.) + height*relief)*fabricWeight*wear;
       // Derivada de superficie en el espacio del mundo. La inclinación
       // del tejido modifica la luz directa y el brillo a ras de la prenda.
       vec3 dx=dFdx(siteWorld), dy=dFdy(siteWorld);
       vec3 a=cross(dy,n), b=cross(n,dx);
       float det=dot(dx,a);
       vec3 grad=(a*dFdx(h)+b*dFdy(h))*sign(det)/max(1.e-10,abs(det));
       n=normalize(n-grad*min(1.,.51/max(.0001,length(grad))));
       mat+=fabricWeight*wear*(.029*bend+.061*wrinkle-.045*pinch);
    }
    #ifdef STUDIO
    // Grano muy fino del polímero inyectado. En la calota barnizada sólo
    // modifica la reflexión y deja la pintura uniforme.
    float grainMask=(1.-smoothstep(.6,1.9,d))*hard;
    float grainHeight=(fibres.g-.513)*grainMask*(lacquer?.000017:.000068);
    vec3 dp=dFdx(siteWorld),dq=dFdy(siteWorld);
    vec3 ba=cross(dq,n),bb=cross(n,dp);
    float determinantUV=dot(dp,ba);
    vec3 tiltN=(ba*dFdx(grainHeight)+bb*dFdy(grainHeight))*sign(determinantUV)/max(1.e-10,abs(determinantUV));
    n=normalize(n-tiltN*min(1.,.068/max(.0001,length(tiltN))));
    #endif
    float cosine=clamp(dot(n,eye),0.,1.);
    float facing=dot(n,sun);
    float lit=siteLight(p,n,facing);
    vec3 r=reflect(-eye,n);
    if(lens){
      gl_FragColor=vec4(emit(visor(p,r,cosine,lit)),1.);
      return;
    }
    float rim=fifth(1.-cosine);
    #ifdef STUDIO
    float ao=.89;
    #else
    float ao=normalMap(p.xz-.25).b;
    #endif
    vec3 bounce=vec3(.251,.265,.286)*(1.-n.y);
    vec3 ambient=skylight*(1.015+.37*n.y)+bounce;
    ambient=(ambient+.046)*(.756+.309*ao);
    vec3 key=sunlight*lit*(.067+.967*max(0.,facing));
    vec3 albedo=tone.rgb*(1.+mat);
    vec3 radiance=albedo*albedo*(ambient+key);
    // Lóbulo especular de microfacetas dieléctricas (GGX y Fresnel de Schlick).
    vec3 h=normalize(eye+sun);
    float metal=smoothstep(.345,.624,gloss);
    float rough=mix(.657,.304,smoothstep(.047,.326,gloss));
    if(lacquer) rough=mix(.358,.219,smoothstep(.183,.245,gloss));
    rough=mix(rough,.197,metal);
    float a2=square(square(rough));
    float cs=max(.0,dot(n,h));
    float k=square(rough+1.)*.125;
    float spec=a2/(3.141593*square(cs*cs*(a2-1.)+1.));
    float F=mix(.024,.051,hard)+(1.-.04)*fifth(1.-clamp(dot(eye,h),0.,1.));
    float nl=max(0.,facing);
    float visibility=nl/(4.*mix(nl,1.,k)*mix(cosine,1.,k));
    radiance+=sunlight*min(2.,spec*visibility*F)*lit*(1.-cloudiness);
    #ifdef STUDIO
    float footprint=max(length(dFdx(r)),length(dFdy(r)));
    if(hard>.001){
      vec3 panels=softboxes(r,clamp(1.46-rough*3.1,0.,.94));
      vec3 room=metalRoom(r,panels,rough,footprint);
      float fresnel=(lacquer?.049:.032)+.57*rim;
      vec3 finish=room*mix(vec3(.22,.24,.27),albedo*albedo,.88);
      vec3 glaze=panels*(.67+.78*hard)+room*.196;
      radiance=mix(radiance,glaze,fresnel*hard);
      radiance=mix(radiance,finish*(.46+.76*lit),.854*metal);
    }
    vec3 col=expose(radiance);
    #else
    vec3 col=expose(radiance);
    if(hard>.001){
      vec3 refl=brushed(3.38,r);
      col=mix(col,refl*mix(vec3(1.),.42+.69*albedo,metal),(.106+.328*rim+.351*metal)*hard);
    }
    #endif
    // El reflejo rasante de las fibras suaviza el borde de mangas y muslos.
    col+=fabricWeight*(.063+.11*lit)*pow(1.-cosine,3.)*vec3(.784,.881,1.);
    gl_FragColor=vec4(emit(col),1.);
}`;
