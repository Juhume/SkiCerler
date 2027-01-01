#include <logdepthbuf_pars_fragment>
uniform sampler2D coverMap;
uniform sampler2D horizonMap;
uniform sampler2D tracks;
uniform highp sampler2DArray trail;
uniform highp sampler2DShadow canopyDepth;
uniform mat4 canopyVP;
uniform float canopyPixel;
uniform vec4 trailBounds;
uniform sampler2D skiArea;
uniform vec4 areaUV;
uniform float passages;
uniform vec4 rider;
#ifdef PISTE_DETAIL
const int style=1;
const bool hasResort=true,descent=true,gridLines=false,showLines=false;
#else
uniform int style;
uniform bool hasResort,descent,gridLines,showLines;
#endif
uniform vec4 aerial;
uniform float guiding;
uniform int snowKind;
varying vec3 wp;
varying vec3 nv;
// Nieve añadida sobre la ladera, de 0 a 1 (taludes.js). Sólo la lleva su
// variante: en todo el suelo costaba un 4 % más de GPU.
#ifdef HEAP
varying float heap;
#else
const float heap=0.;
#endif
vec3 slopeColor(float steep){
    vec3 col=mix(vec3(.595,.796,.59),vec3(.158,.619,.636),smoothstep(.04,.18,steep));
    col=mix(col,vec3(.967,.789,.446),smoothstep(.18,.36,steep));
    col=mix(col,vec3(.87,.337,.228),smoothstep(.36,.52,steep));
    return mix(col,vec3(.28,.147,.239),smoothstep(.52,.75,steep));
}

uniform sampler2D mountainSun,forestSun,snowMap,rockMap;
uniform vec4 bootA,bootB;

// La nieve se sostiene hasta unos 40°. A partir de ahí la roca asoma por las
// juntas y sólo gana del todo pasados los 50°. La ortofoto y la cobertura
// adelantan ese paso donde el terreno ya es un cortado, nunca en una ladera.
// raster.c y canchales.js repiten estos números. Los compara pruebas/roca.mjs.
float outcrop(float steep,float exposed,float pistes){
    return mix(-.037,.214,exposed)*(1.-pistes)*smoothstep(.40,.70,steep);
}
float laidBare(float slope,float material){
    return smoothstep(.545,.685,slope)*smoothstep(.69,.762,material);
}
// Una veta vertical necesita dos planos. Con uno solo, en la ladera que mira
// en esa dirección la coordenada no cambia a lo largo de la curva de nivel y
// la textura se estira en rayas. Se mezclan muestras, no coordenadas, y la
// segunda sólo se lee donde pesa: tres de cada cuatro píxeles usan un plano.
vec3 strata(vec2 plan,float height,vec2 size,float side){
    vec3 a=vec3(.5),b=vec3(.5);
    if(side<.998)a=texture2D(rockMap,vec2(plan.x,height)/size).xyz;
    if(side>.002)b=texture2D(rockMap,vec2(plan.y,height)/size+vec2(.31,0.)).xyz;
    return mix(a,b,side)-.5;
}

// Los estratos tienen continuidad entre orientaciones. Las tres proyecciones
// se ponderan por la normal, sin estirar la textura por los escarpes.
vec4 crag(vec3 n,float broad,float high,float d) {
    vec3 w=n*n; w*=w; w/=max(.001,w.x+w.y+w.z);
    vec3 p=wp+vec3(19.,8.,12.)*(broad-.5);
    float seam=-p.y+dot(p.xz,vec2(.183,.091))+1.35*(high-.5);
    vec3 a=texture2D(rockMap,vec2(p.z*.84+.23*p.x,seam)/111.).xyz-.5;
    vec3 b=texture2D(rockMap,(p.xz+wp.y*vec2(.095,-.343))/97.).xyz-.5;
    vec3 c=texture2D(rockMap,vec2(p.x-.257*p.z,seam)/155.+.37).xyz-.5;
    vec3 tangent=w.x*vec3(0.,-a.y,a.x)+w.y*vec3(b.x,0.,b.y)+w.z*vec3(c.x,-c.y,0.);
    float pigment=dot(w,vec3(a.z,b.z,c.z));
    const mat2 compass=mat2(.827,.562,-.562,.827);
    vec2 plan=compass*wp.xz,facing=compass*n.xz;
    facing*=facing;
    float side=smoothstep(.3,.7,facing.x/max(1.e-5,facing.x+facing.y));
    // Rotura de los estratos a media distancia. Variar la escala con
    // el relieve conserva el corte fino de las repisas en las crestas.
    if(detailLevel>.5){
        // Fallas a distinta escala en el mismo frente. Dos paredes con la
        // misma inclinación no comparten la misma veta ni el mismo hielo.
        // A esta escala una junta mide decenas de metros. El ruido la quiebra
        // para que no cruce la ladera como una franja recta.
        float ragged=high+.8*broad-.9;
        vec3 plates=strata(plan-.26*wp.y+43.*ragged,seam+.21*p.x+29.*ragged,vec2(357.,231.),side);
        tangent+=vec3(.62*plates.x,-.74*plates.y,.91*plates.x);
        pigment+=.71*plates.z;
    }
    if(detailLevel>.5 && d<3900.){
        vec3 chips=strata(plan+.372*wp.y,seam,vec2(27.5,19.1),side);
        float k=1.-smoothstep(530.,3900.,d);
        tangent+=k*.938*vec3(chips.x,-chips.y,.41*chips.y-.53*chips.x);
        pigment+=k*.95*chips.z;
    }
    if(d<330. && detailLevel>.5){
        // Mezclar las dos muestras, nunca las coordenadas: entre 17° y 44°
        // la coordenada intermedia se pliega en cada faceta del MDT y dibuja
        // espigas en la roca que se esquía fuera de pista.
        vec3 rough=mix(strata(plan,-wp.y+.27*wp.z,vec2(5.7),side),
                       texture2D(rockMap,wp.xz/5.7).xyz-.5,smoothstep(.72,.958,n.y));
        float k=1.-smoothstep(20.,330.,d);
        tangent+=k*.57*vec3(rough.x,-rough.y,.41*rough.y-.53*rough.x);
        pigment+=k*.52*rough.z;
    }
    return vec4(tangent-n*dot(n,tangent),pigment);
}
vec3 geology(vec3 n,vec4 relief,float lit,float ao,float broad,float fine,float rock){
    vec3 h=normalize(n+relief.xyz*1.87);
    float face=dot(h,sun);
    // Las juntas más oscuras ven menos hemisferio y reciben menos luz
    // rasante que una placa. Se conserva la sombra del propio macizo.
    float fissure=smoothstep(-.223,.134,relief.w+.20*(fine-.5));
    float ledge=smoothstep(-.19,.47,face+.21*fissure);
    float direct=lit*max(0.,face)*mix(.36,1.,ledge);
    float altitude=smoothstep(1440.,2740.,wp.y+260.*(broad-.5));
    vec3 ground=mix(vec3(.384,.411,.285),vec3(.701,.606,.471),altitude);
    vec3 granite=mix(vec3(.262,.276,.305),vec3(.583,.538,.474),broad);
    granite*=mix(1.,.972,winter);
    vec3 winterGrass=mix(vec3(.268,.244,.191),vec3(.547,.462,.312),broad);
    ground=mix(ground,winterGrass,winter);
    vec3 albedo=mix(ground,granite,rock);
    albedo*=clamp(1.015+relief.w*1.83+.58*(fine-.5),.266,1.69);
    vec3 bounce=vec3(.086,.092,.098)*(.14+.86*winter)*(1.08-h.y);
    vec3 incident=(skylight*(.57+.43*h.y)+bounce)*ao*(.55+.58*fissure)+sunlight*direct;
    return expose(albedo*albedo*incident);
}

// Las fresadoras dejan un cordón cada 6,67 cm y una unión entre pasadas.
// La fase vive en la coordenada transversal métrica de cada pista. Se
// elimina la onda por debajo de un píxel antes de que pueda centellear.
float grooming(vec2 p,float across,float d,float lines,out vec2 ripple){
    float px=fwidth(across);
    float lane=abs(fract(across*.2222)-.5);
    float seam=(1.-smoothstep(.004,.028,lane))*(1.-smoothstep(.018,.09,px));
    // Las pasadas de ida y vuelta tumban el cordón en sentidos opuestos y
    // devuelven la luz con distinta intensidad, como un césped segado.
    float pass=mod(floor(across*.2222+.5),2.)*2.-1.;
    float joints=(.004*cos(across*1.396)-.024*seam+.0085*pass*(1.-seam))*lines;
    // A partir de 45 m se ha desvanecido la última marca individual.
    // Las juntas entre las pasadas de la máquina aún se distinguen.
    if(d>=45.){ripple=vec2(0.);return joints;}
    float broken=noise2(p*.39);
    float churn=noise2(p*.257+across*vec2(.164,.53));
    float disturbed=smoothstep(.412,.796,.66*churn+.34*broken+.306*(passages-1.));
    float u=across+.011*(noise2(p*1.85)-.5)+.055*(broken-.5)+.029*disturbed*(broken-.32);
    float phase=94.24778*u;
    float teeth=cos(phase);
    float ribs=teeth*.74+.26*(2.*teeth*teeth-1.);
    float weight=lines*(.328+.586*broken)*(1.-.986*disturbed)*(1.-smoothstep(.012,.034,px))*(1.-smoothstep(11.,45.,d));
    vec2 dx=dFdx(p),dy=dFdy(p);
    vec2 grad=vec2(dFdx(across),dFdy(across));
    float det=dx.x*dy.y-dx.y*dy.x;
    vec2 lateral=(grad.x*vec2(dy.y,-dy.x)+grad.y*vec2(-dx.y,dx.x))*sign(det);
    lateral*=inversesqrt(max(dot(lateral,lateral),1.e-19));
    ripple=lateral*weight*.236*sin(phase)*(.82+.47*teeth);
    float g=.030*weight*ribs+joints;
    // Marcas de giros anteriores en metros del terreno. Dos orientaciones,
    // distinta escala y reparto irregular para que no aparezca una trama
    // al avanzar. Los mipmaps filtran a distancia las incisiones finas.
    if(d<32.){
        const mat2 turn=mat2(.676,.737,-.737,.676);
        vec2 st=p+.087*(vec2(broken,churn)-.5);
        vec3 a=texture2D(grain,st/16.).gba-128./255.;
        vec3 b=texture2D(grain,turn*st/21.7).gba-128./255.;
        float mixTurns=smoothstep(.18,.83,noise2(p*.094+38.5));
        float wear=(.24+.74*min(passages,1.3))*(1.-smoothstep(8.,32.,d));
        vec3 relief=mix(a,vec3(b.xy*turn,b.z),mixTurns)*wear;
        ripple+=relief.xy;
        g+=relief.z*.51;
    }
    // Pequeños montones en los empalmes de la máquina y en zonas pisadas.
    // Se filtran por área de píxel al alejarse de la superficie.
    if(d<26. && detailLevel>.5){
        float spill=1.-smoothstep(.006,.145,lane);
        float lumps=clamp(disturbed+.79*spill+.074,0.,1.)*(1.-smoothstep(.016,.099,px));
        vec3 clods=texture2D(snowMap,p*1.316+vec2(.62,.44)).xyz-.5;
        vec2 rake=vec2(noise2(p*27.4),noise2(p.yx*24.1+32.4))-.5;
        ripple+=lumps*(.636*clods.xy+.27*rake);
        g+=lumps*(.192*clods.z+.071*rake.x-.017);
    }
    {
        vec2 q=vec2(dot(p,vec2(.153,.104)),dot(p,vec2(.112,-.124)));
        vec2 wiggle=sin(q)*vec2(2.093,3.376)+.22*cos(2.7*q.yx)+.092*sin(q.yx*4.77);
        vec2 a=(across+wiggle)/vec2(6.777,10.48)+vec2(.432,.68);
        vec2 groove=abs(fract(a)-.5)*vec2(6.777,10.48)-vec2(.159,.216);
        vec2 width=vec2(.073,.101)+.16*vec2(1.-lines)+min(vec2(.3),.73*fwidth(groove));
        vec2 shadow=1.-smoothstep(width*.18,width,abs(groove));
        vec2 lip=1.-smoothstep(width*.15,width,abs(abs(groove)-width*1.03));
        float worn=dot(.026*lip-.064*shadow,vec2(.88,.7));
        float traffic=passages*(.32+.98*noise2(p*.101))*(1.-smoothstep(8.,45.,d))*(1.-smoothstep(.049,.27,px));
        ripple+=.136*traffic*lateral*dot((lip-shadow)*sign(groove),vec2(.8,.691));
        g+=worn*traffic;
        // En un giro derrapado el patín barre la nieve y la acumula
        // sobre el labio exterior. Se interrumpe al enderezar los esquís.
        if(detailLevel>.5){
            vec3 phase=vec3(.39*q.y+.84*q.x,-.94*q.y+.34*q.x,.72*q.y-1.633*q.x);
            vec3 swing=sin(phase)+.162*sin(phase*1.638)+.073*cos(phase.yzx*1.991);
            vec3 pitch=vec3(5.39,7.127,9.533);
            vec3 pos=across+swing*vec3(3.486,4.319,2.638);
            vec3 track=(fract(pos/pitch)-.5)*pitch;
            vec3 aa=min(vec3(.29),.72*fwidth(pos));
            vec3 slide=smoothstep(vec3(.317),vec3(.918),abs(swing));
            vec3 drift=sign(swing);
            vec3 outside=track*drift-(.187+.636*slide+.177*churn);
            vec3 bank=1.-smoothstep(vec3(.023),.11+aa,abs(outside));
            vec3 skid=1.-smoothstep(vec3(.086),.312+.525*slide+aa,abs(track));
            vec3 cut=1.-smoothstep(vec3(.009),.045+aa,abs(abs(track)-vec3(.196,.158,.121)));
            vec3 ridges=bank*slide*(.43+.83*broken);
            vec3 weight=vec3(1.,.823,.624)*(1.-smoothstep(vec3(.051),vec3(.238),aa));
            weight*=traffic*smoothstep(vec3(.347,.642,.864),vec3(.679,1.091,1.391),vec3(passages));
            g+=dot(weight,.046*ridges-.023*slide*skid-.036*(1.-.587*slide)*cut);
            ripple+=lateral*dot(weight*drift,.172*ridges-.087*slide*skid+.096*cut*sign(track));
            g-=.009*disturbed*traffic;
        }
    }
    return g;
}

float skiContact(vec4 ends){
    vec2 edge=ends.zw-ends.xy;
    vec2 foot=wp.xz-ends.xy;
    float t=clamp(dot(foot,edge)/max(.001,dot(edge,edge)),0.,1.);
    vec2 v=foot-t*edge;
    return exp(-dot(v,v)*85.)*(.44+.56*sin(t*3.14159));
}

// Cristales de hielo sueltos. Cada celda del suelo guarda una faceta con una
// orientación fija, que sólo devuelve el sol cuando la mirada pasa por su
// reflejo. Al avanzar se encienden y se apagan solos, sin ruido animado. El
// tamaño de la celda sigue al del píxel para que no hiervan a lo lejos.
uvec3 scramble(uvec3 v){
    v=v*1664525u+1013904223u;
    v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
    v^=v>>16u;
    v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
    return v;
}
float crystals(vec2 p,vec3 n,vec3 h){
    vec2 dx=dFdx(p),dy=dFdy(p);
    float px=sqrt(max(length(dx)*length(dy),1.e-9));
    float level=max(0.,log2(px*1.35/.0042));
    float base=floor(level),blend=level-base,sum=0.;
    for(int k=0;k<2;k++){
        float octave=base+float(k);
        vec2 q=p/(.0042*exp2(octave));
        vec2 cell=floor(q);
        vec3 r=vec3(scramble(uvec3(ivec3(cell,int(octave)*7919+31))))/4294967295.;
        vec3 s=vec3(scramble(uvec3(ivec3(cell.yx,int(octave)*104729+5))))/4294967295.;
        vec2 away=q-cell-.5-(r.xy-.5)*.5;
        float speck=1.-smoothstep(.10,.36,length(away));
        vec2 tilt=sqrt(s.x)*.74*vec2(cos(TAU*s.y),sin(TAU*s.y));
        vec3 facet=normalize(n+vec3(tilt.x,0.,tilt.y));
        float flash=smoothstep(.9962,.9996,dot(facet,h));
        sum+=speck*flash*(.35+1.3*r.z)*(k==0?1.-blend:blend);
    }
    return sum;
}

vec3 snowCover(vec3 n,vec3 ray,float d,float lit,float ao,float broad,float grit,
               float piste,vec4 route,vec2 planar,float drape){
    float prepared=piste;
    float ribs=0.;
    vec2 cord=vec2(0.);
    float bank=0.;
    float path=0.;
    float loose=0.;
    float ice=0.;
    if(descent && d<105.){
        float across=(dot(route.rg,vec2(65280.,255.))-32768.)/512.;
        float margin=24.*route.b;
        float groomed=(1.-smoothstep(margin-5.,margin,abs(across)))*smoothstep(.0,.30,route.b);
        groomed*=1.-heap;
        prepared=max(prepared,groomed);
        path=smoothstep(.0,.30,route.b)*(1.-smoothstep(66.,105.,d));
        loose=snowKind==1?path:0.;
        ice=snowKind<0?path:0.;
        float lines=snowKind==1?.065:snowKind<0?.36:1.;
        if(groomed>0.){
            ribs=grooming(wp.xz,across,d,lines,cord)*groomed;
            cord*=groomed;
        }
        float b=abs(across)-margin+.6+.68*(broad-.5)+.24*(grit-.5);
        bank=(-.063*exp(-b*b*1.62)+.047*exp(-square(b-.68)*2.8))*path;
    }else if(areaUV.w>.5 && d<54.){
        vec4 field=texture2D(skiArea,(wp.xz-areaUV.xy)*areaUV.z);
        float across=(dot(field.rg,vec2(65280.,255.))-32768.)/512.;
        float band=field.b*(1.-smoothstep(21.,54.,d))*(1.-heap);
        ribs=grooming(wp.xz,across,d,1.,cord)*band;
        cord*=band;
        prepared=max(prepared,band);
    }
    vec2 snowUV=wp.xz+vec2(.062,.119)*wp.y;
    float sparkle=0.;
    float grain=0.;
    vec3 perturbed=n;
    float specular=0.;
    float grazing=fifth(1.-clamp(-dot(n,ray),0.,1.));
    float nearFade=1.-smoothstep(16.,166.,d);
    if(d<166.){
        // El segundo relieve es otra orientación y longitud de onda. Atenuar
        // el grano en la nieve pisada y dejar más volumen en nieve suelta.
        const mat2 r=mat2(.79864,.60182,-.60182,.79864);
        vec3 a=texture2D(snowMap,snowUV*.584).rgb-.5;
        vec3 b=texture2D(snowMap,r*snowUV/7.31).rgb-.5;
        float structure=1.-.346*prepared+.82*loose-.16*ice;
        vec2 flow=(.416*a.xy+.615*(b.xy*r))*structure;
        grain=(.094*a.z+.132*b.z)*structure;
        float dunes=snowKind!=0?noise2(planar*vec2(1.31,3.62))-.5:0.;
        grain+=loose*(.023+.091*dunes);
        if(heap>0.){
            // Amontonada a máquina y a pala: terrones en las caras y casi
            // lisa donde se pisa.
            float rough=heap*(.22+.78*smoothstep(.012,.17,1.-n.y));
            vec3 clods=texture2D(snowMap,snowUV*1.316+vec2(.62,.44)).rgb-.5;
            vec3 lumps=texture2D(snowMap,r*snowUV/2.63+vec2(.21,.83)).rgb-.5;
            flow+=rough*(.68*clods.xy+.87*(lumps.xy*r));
            grain+=rough*(.21*clods.z+.24*lumps.z);
        }
        float bumps=1.-smoothstep(7.,60.,d);
        vec2 h=(flow*bumps+cord)*nearFade;
        perturbed=normalize(n+vec3(h.x,0.,h.y));
        vec3 halfVector=normalize(sun-ray);
        float halfway=max(0.,dot(perturbed,halfVector));
        float glimmer=pow(halfway,74.);
        // Película de hielo de la superficie. El reflejo ancho dibuja el
        // camino del sol y el estrecho perfila los cantos del cordón.
        specular=(.045+.021*loose)*glimmer+.030*pow(halfway,14.);
        if(ice>0.){
            // La luz especular de una placa se desplaza al volver la cabeza.
            ice*=smoothstep(.242,.642,.56*grit+.44*broad+.13*dunes);
            specular+=ice*(.66*glimmer+.126*pow(halfway,12.)+.095*grazing);
        }
        if(d<16. && detailLevel>.5){
            float fleck=noise2(snowUV*129.61);
            float fade=(1.-smoothstep(3.,16.,d));
            float crystal=smoothstep(.827,.985,fleck);
            sparkle=crystal*(.081+.223*glimmer)*fade*lit*(1.-cloudiness);
            grain+=.051*(fleck-.5)*fade;
        }
    }
    // En laderas abiertas, el transporte eólico alisa una cara y talla
    // costillas en la opuesta. A ras de pista se acumula en los bordes
    // del pisado. Las dunas siguen coordenadas métricas, incluso al cambiar LOD.
    float slab=drape;
    if(detailLevel>.5){
        const mat2 drift=mat2(.821,-.571,.571,.821);
        vec2 st=drift*(wp.xz+wp.y*vec2(.191,-.254));
        float outside=1.-.821*prepared;
        float turbulence=noise2(st*vec2(.019,.052))-.5;
        vec2 uv=st*vec2(.0141,.0294)+vec2(.22,-.33)*(broad-.5)+.058*turbulence;
        vec3 lip=texture2D(snowMap,uv).rgb-.5;
        float edge=smoothstep(.22,.753,1.-perturbed.y+abs(turbulence)+.26*grit);
        vec2 bump=lip.xy*drift*outside*(.26+.54*edge);
        slab+=(.219*lip.z+.052*turbulence)*outside;
        perturbed=normalize(perturbed+vec3(bump.x,0.,bump.y));
        if(d<95.){
            vec2 scuff=st*vec2(.337,.947)+.107*grit;
            vec3 wear=texture2D(snowMap,scuff).rgb-.5;
            float k=(1.-smoothstep(24.,95.,d))*(.41+.96*loose+.361*(1.-piste*grit));
            vec2 relief=wear.xy*drift*k;
            perturbed=normalize(perturbed+vec3(relief.x,0.,relief.y));
            slab+=k*(.199*wear.z+.041*(noise2(scuff.yx*3.35)-.5));
        }
    }
    // La luz entra en la nieve y sale unos milímetros más allá. El azul llega
    // más lejos, así que el terminador y la penumbra se enfrían antes de
    // apagarse. Es lo que separa la nieve del yeso pintado de blanco.
    // El cálculo está en sombras.js: lo comparten las sombras de las puertas.
    vec3 passing=snowPassing(lit);
    vec3 solar=passing*snowDiffuse(perturbed,n.y);
    vec3 fill=snowFill(perturbed,n.y,ao,grazing);
    // La nieve devuelve más luz hacia delante. A contraluz la pista se
    // enciende hacia el sol y deja legible cada surco.
    float sunny=1.-cloudiness;
    vec2 ahead=ray.xz*inversesqrt(max(1.e-6,dot(ray.xz,ray.xz)));
    vec2 toSun=sun.xz*inversesqrt(max(1.e-6,dot(sun.xz,sun.xz)));
    float forward=max(0.,dot(ahead,toSun));
    float skim=1.-clamp(-dot(perturbed,ray),0.,1.);
    float glow1=.46*forward*forward*forward*skim*skim*skim*smoothstep(-.05,.22,dot(perturbed,sun));
    float wind=(broad-.5)*.136+(grit-.5)*.072;
    float albedo=.925+wind*(1.-.49*prepared)+.019*prepared+grain*nearFade+slab;
    vec3 snowLight=albedo*(fill+sunlight*solar)+sunlight*passing*(specular+sunny*glow1);
    // Surcos, cordones y montones modulan la luz que ya llega. Sumar un tono
    // fijo los convertía en brochazos sobre la nieve en sombra.
    float marks=nearFade*(ribs+bank)*2.35+(broad-.5)*.085+(grit-.5)*.07+slab*.42;
    marks*=mix(mix(.46,.78,cloudiness),1.,lit);
    snowLight*=max(vec3(.25),1.+marks*vec3(1.05,1.,.93));
    snowLight*=vec3(1.)+ice*vec3(-.174,-.067,.044);
    if(d<74. && detailLevel>.5 && sunny>.5 && lit>.03){
        float seen=1.-smoothstep(26.,74.,d);
        float flash=crystals(snowUV,perturbed,normalize(sun-ray));
        snowLight+=sunlight*lit*seen*flash*mix(.5,mix(17.,12.,prepared),film);
    }
    vec3 color=expose(snowLight);
    color+=sparkle*(1.-.7*film);
    return color;
}

void main(){
    #include <logdepthbuf_fragment>
    vec3 rel=wp-cameraPosition;
    float d=max(.001,length(rel));
    vec3 ray=rel/d;
    vec2 local=wp.xz-.25;
    float extent=max(abs(local.x),abs(local.y));
    float inner=1.-smoothstep(3920.,4096.,extent);
    float within=1.-smoothstep(15000.,16384.,extent);
    vec3 baked=normalMap(local);
    float lit=directAt(local);
    if(extent>3920.){
        vec2 uv=local/(16.*2049.)+.5;
        baked=mix(texture2D(horizonMap,uv).rgb,baked,inner);
        lit=mix(dot(texture2D(mountainSun,uv).rgb,lightChannel),lit,inner);
    }
    lit=mix(1.,lit,within)*cloudSun(wp);
    float ao=mix(1.,clamp(.918+(baked.b-.91)*1.47,.31,1.),within);
    vec2 normalXZ=baked.rg*2.-1.;
    vec3 fine=normalize(vec3(normalXZ.x,sqrt(max(.002,1.-dot(normalXZ,normalXZ))),normalXZ.y));
    vec3 n=normalize(mix(nv,fine,within*mix(.81,.939,inner)*smoothstep(44.,292.,d)));
    float cosine=dot(sun,n);
    float steep=sqrt(max(0.,1.-n.y*n.y));
    vec2 planar=wp.xz+wp.y*vec2(.115,.34);
    float broad=fbm(planar*.0073);
    float grit=fbm(planar*.204);
    vec2 tut=(wp.xz-trailBounds.xy)/max(vec2(1.),trailBounds.zw);
    vec4 route=descent||guiding>0.?texture(trail,vec3(tut,0.)):vec4(0.);
    // Primera mitad del atlas para las sombras de las copas. Segunda
    // mitad para las fracciones de bosque, roca y agua de WorldCover.
    vec3 cover=vec3(0.,8./15.,0.);
    float edge=max(abs(wp.x)-4000.,abs(wp.z)-3250.);
    float outer=smoothstep(-480.,-82.,edge);
    vec3 land=vec3(0.);
    if(hasResort && within>0.){
        vec2 uv=clamp(wp.xz/32768.+.5,.001,.999);
        land=texture2D(forestSun,vec2(uv.x,.5+.5*uv.y)).rgb*within;
    }
    float contact=0.;
    float shade=0.;
    // Con el cielo cubierto la luz llega de todas partes: una silla o una
    // puerta apenas dejan rastro y el cuerpo oscurece sólo lo que tiene debajo.
    float crisp=1.-.82*cloudiness;
    if(hasResort && inner>0.){
        vec2 mapUV=wp.xz/8192.+.5;
        cover=texture2D(coverMap,mapUV).rgb;
        float field=dot(texture2D(forestSun,vec2(mapUV.x,.5*mapUV.y)).rgb,lightChannel);
        float canopy=field*.79;
        // La sombra próxima usa la geometría 3D. A media distancia las
        // siluetas proyectan sobre la ladera. El atlas conserva el fondo.
        // Si esta capa no contribuye, evitar las cuatro consultas de penumbra.
        float canopyWeight=hasShade?smoothstep(28.,78.,d):1.;
        if(canopyPixel>0. && d<735. && canopyWeight>0.){
            vec3 q=(canopyVP*vec4(wp,1.)).xyz*.5+.5;
            float radius=max(abs(q.x-.5),abs(q.y-.5));
            if(radius<.498 && q.z>0. && q.z<1.){
                q.z-=.000068;
                float s=penumbra(canopyDepth,q,canopyPixel);
                float blend=(1.-smoothstep(.388,.498,radius))*(1.-smoothstep(528.,735.,d));
                canopy=mix(canopy,min(.935,s*.89*mix(.45,1.,crisp)+field*.18),blend);
            }
        }
        float trees=mix(.17*field,canopy,canopyWeight);
        shade=max(crisp*stationShade(wp,.000058),trees);
        contact+=.205*max(0.,(cover.g*15.-8.)/7.);
        if(areaUV.w>.5 && d<23.){
            vec2 uv=2.*(wp.xz-areaUV.xy)*areaUV.z-.5;
            contact+=texture2D(skiArea,uv).a*(1.-smoothstep(15.,23.,d));
        }
    }
    if(hasBody){
        vec2 foot=wp.xz-rider.xy;
        float dist2=dot(foot,foot);
        // El mapa de 4,6 m termina 36 m detrás del centro. Fuera de
        // este radio ni sus esquinas alcanzan el punto del terreno.
        if(d<120. && dist2<37.*37.) shade=max(shade,crisp*bodyShade(wp,.000021)*rider.w);
        if(dist2<6.25){
            float height=abs(rider.z-wp.y);
            contact+=mix(.19*exp(-dist2*1.78),.27*exp(-dist2*1.15),cloudiness)*exp(-height*1.53);
            contact+=.254*max(skiContact(bootA),skiContact(bootB))*exp(-height*1.69);
        }
    }
    // Ningún objeto suma una segunda sombra solar a la de la montaña.
    lit*=1.-shade;
    lit=mix(lit,1.-.7*shade,cloudiness);
    float weather=.168*(broad-.5)+.153*(grit-.5);
    float abrupt=steep+weather;
    float mineral=max(0.,1.-cover.g*1.875);
    float exposed=mix(.81*mineral+.19*land.g,land.g,outer);
    float rock=smoothstep(.246,.658,abrupt+.235*exposed);
    float canopyBase=mix(cover.r,land.r,outer);
    vec3 color=vec3(0.);
    float pistes=cover.b;
    if(descent){
        float margin=24.*route.b;
        pistes=max(pistes,smoothstep(.0,.30,route.b)*(1.-smoothstep(margin-4.,margin+1.,abs((dot(route.rg,vec2(65280.,255.))-32768.)/512.))));
    }
    pistes=max(pistes,heap);
    if(style==2) color=slopeColor(steep)*(.62+.52*lit*max(cosine,0.)+.124*n.y);
    else if(style==3) color=vec3(.765,.79,.78)*(.52+.70*lit*max(cosine,0.))*(.84+.16*ao);
    else{
        // Las celdas de cobertura representan porcentajes de bosque.
        // Descomponerlos en claros y árboles en vez de entintar la nieve.
        float bushes=0.,fleck=grit,coverage=0.;
        if(canopyBase>.001){
            float foliage,density;
            if(detailLevel>.5){
                vec2 copse=wp.xz+wp.y*vec2(-.35,.193);
                float clumps=noise2(copse*.057+vec2(.38,.47));
                bushes=noise2(wp.xz*.163)+.74*noise2(wp.xz*.048)-.87;
                fleck=noise2(copse*.249);
                density=canopyBase+.92*bushes+.87*(clumps-.5)+.89*(fleck-.5);
                foliage=mix(canopyBase,smoothstep(.274,.688,density),.852);
            }else{
                // El perfil ligero recorta la linde con el ruido que ya leyó.
                bushes=grit-.5;
                density=canopyBase+1.9*bushes+.6*(broad-.5);
                foliage=mix(canopyBase,smoothstep(.25,.62,density),.82);
            }
            float forestBlend=max(outer,smoothstep(243.,detailLevel>1.5?3320.:1920.,d));
            coverage=foliage*smoothstep(.0,.115,canopyBase)*mix(.091,.991,forestBlend);
            coverage=clamp(coverage,0.,.988);
        }
        float bare=1.;
        vec4 relief=vec4(0.);
        if(detailLevel<.5 && winter>.5 && coverage>.88){
            // Bajo una copa que tapa casi todo no se calcula la nieve entera.
            bare=0.;
            color=expose(.92*((.35+.5*ao)*skylight+sunlight*lit*max(cosine,0.)));
        }else if(winter>.5){
            // Leves acumulaciones a sotavento, rocas en caras muy inclinadas
            // y nieve en resaltes. El afloramiento se rompe en varias escalas.
            float wind=.041*n.x-.033*n.z+.033*(ao-.81);
            // Línea de nieve irregular más baja en las umbrías. La pista
            // preparada mantiene la base blanca al llegar a la estación.
            float climate=wp.y+257.*(broad-.5)+95.*(grit-.5)-83.*n.z;
            float thaw=(1.-smoothstep(1220.,1610.,climate))*(1.-pistes);
            // La malla de 32 m del valle suaviza los cortados que mide el
            // LiDAR. Devolverles esa pendiente evita un salto en el borde.
            float cliff=steep*mix(1.,1.055,outer);
            float slope=cliff+weather+wind-.55*pistes+.132*(.5-broad)+.019+outcrop(cliff,exposed,pistes)-.5*heap;
            float drape=0.;
            bare=0.;
            if(slope>.338 || thaw>.001){
                relief=crag(n,broad,grit,d);
                float chips=.109*(noise2(planar*.91)-.5);
                float ledge=relief.y+.49*relief.w;
                // Lenguas de nieve en las juntas donde la pared se quiebra.
                // La geología subyacente queda visible también a contraluz.
                float material=slope+.239*(grit-.5)-.823*ledge+chips+.106*(ao-.81);
                // La nieve se adhiere incluso a un corredor escarpado si
                // hay peldaños donde apoyarse.
                float cornice=smoothstep(.083,.287,ledge+.223*(grit-.5)+chips);
                material-=.282*cornice;
                bare=max(thaw,laidBare(slope,material));
                // Bajo el manto la roca sigue marcando lomos y canales: la
                // nieve se adelgaza en el saliente y se acumula en la junta.
                float buried=smoothstep(.338,.52,slope)*(1.-pistes);
                n=normalize(n+relief.xyz*(.46*buried));
                drape=buried*(.17*relief.w+.10*ledge);
            }
            if(bare<1.)color=snowCover(n,ray,d,lit,ao,broad,grit,pistes,route,planar,drape);
        }else relief=crag(n,broad,grit,d);
        if(bare>.001)color=mix(color,geology(n,relief,lit,ao,broad,grit,rock),bare);
        if(hasResort && within>0.){
            if(coverage>0.){
                vec3 pine=mix(vec3(.099,.179,.124),vec3(.128,.150,.118),winter);
                vec3 needles=pine*(.10+1.42*lit*clamp(cosine+.13,0.,1.)+.50*broad+1.24*fleck*fleck-.34*bushes);
                // Nieve retenida entre las copas y claros con sotobosque blanco.
                needles+=winter*(.32+.68*lit)*vec3(.245,.262,.292)*smoothstep(.55,.93,grit+.31*(fleck-.5)+.227*bushes);
                color=mix(color,needles,coverage);
            }
            float water=land.b*(1.-smoothstep(.014,.22,steep))*(1.-pistes);
            float ice=0.94*winter*smoothstep(1390.,2150.,wp.y);
            color=mix(color,mix(vec3(.09,.256,.32),vec3(.731,.825,.883),ice),water);
        }
        color*=1.-contact*vec3(1.,.88,.716)-shade*mix(.045,.147,cloudiness);
    }
    float dy=max(fwidth(wp.y),.015);

    if(gridLines){
        float big=abs(mod(wp.y+50.,100.)-50.);
        float small=abs(mod(wp.y+10.,20.)-10.);
        float hair=(1.-smoothstep(.04*dy,1.1*dy,big))*(1.-smoothstep(18.,34.,dy));
        float line=(1.-smoothstep(.02*dy,.75*dy,small))*(1.-smoothstep(3.,7.,dy));
        color=mix(color,vec3(.067,.115,.145),.52*hair+.29*line);
    }
    color=fogColor(color,ray,d,wp.y);
    if(showLines && inner>0.){
        vec4 paths=texture2D(tracks,wp.xz/8192.+.5);
        float amount=.94;
        if(aerial.w>=0.){
            float height=2790.-1530.*aerial.w;
            amount=.90*smoothstep(height,height+102.,wp.y);
        }
        color=mix(color,paths.rgb,paths.a*amount);
    }
    if(guiding>0.){
        vec4 field=descent?texture(trail,vec3(tut,1.)):route;
        float lateral=(dot(field.rg,vec2(65280.,255.))-32768.)/512.;
        float meters=max(abs(lateral),field.a*63.75);
        float px=clamp(fwidth(lateral),.045,11.);
        float width=descent?.245+.0025*min(d,110.):clamp(max(px*1.35,.61+d*.002),.36,20.);
        if(aerial.w>=0.) width*=1.+.34*smoothstep(0.,.26,aerial.w);
        float a=1.-smoothstep(width+.20*px,width+1.34*px,meters);
        float b=1.-smoothstep(max(.001,width-.49*px),width+.5*px,meters);
        vec3 hue=mix(vec3(1.,.96,.795),vec3(1.,.284,.09),b);
        if(aerial.w>=0.) hue=mix(hue,mix(vec3(1.),aerial.rgb,b),smoothstep(.0,.24,aerial.w));
        if(descent){
            hue=vec3(.113,.435,.813);
            a*=.47*smoothstep(3.,16.,d);
        }
        color=mix(color,hue,a*guiding*(descent?field.b:smoothstep(.0,.45,field.b)));
    }
    gl_FragColor=vec4(emit(color),1.);
}
