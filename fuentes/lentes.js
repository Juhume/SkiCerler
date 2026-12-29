// Óptica de las máscaras y las gafas de sol. El vidrio comparte los mapas
// de relieve, iluminación y nieve que ya utiliza el esquiador.
export const lentes = `
#ifdef STUDIO
// Distancia en metros al corte, antes de engastar el vidrio. La superficie
// óptica no se deforma al recortar el tabique nasal.
float lensClearance(vec3 q,bool bubble,bool race,bool roundLens,bool squareLens){
    if(bubble){
        float x=.866*(abs(q.x)-.066)+.5*(q.z+.146);
        return .062*(.824-length(vec2(x/.066,(q.y+.003)/.059)));
    }
    float arc=asin(clamp(abs(q.x)/.145,0.,.9999));
    float cornerArc=roundLens?.116:.058;
    float u=min(1.,arc/(1.25-cornerArc));
    float corner=roundLens?square(u):squareLens?square(square(square(u))):fifth(u);
    float bridge=(squareLens?.024:race?.029:.026)*(1.-smoothstep(.048,.234,u));
    float bottom=(race?-.047:-.053)+corner*(squareLens?.016:.027)+bridge;
    float top=(roundLens?.048:race?.043:.046)-corner*(roundLens?.013:.007);
    float v=clamp((2.*q.y-top-bottom)/(top-bottom),-1.,1.);
    float roll=1.-sqrt(max(0.,1.-square(v*v*v)));
    float edge=1.25-cornerArc*roll;
    return min(.145*(edge-arc),min(q.y-bottom,top-q.y));
}
// Perfil bajo, una sola pantalla y un alojamiento más fino que el de la
// máscara doble. Las cotas del reborde coinciden con las de montarGafas.
float shieldClearance(vec3 q){
    float arc=asin(clamp(abs(q.x)/.139,0.,.9999));
    float u=arc/1.223;
    float low=-.032+.034*u*u*u;
    float high=.0215-.0017*u*u;
    float v=clamp((2.*q.y-high-low)/(high-low),-1.,1.);
    float edge=1.223-(v<0.?.166:.079)*(1.-sqrt(max(0.,1.-v*v)));
    return min(.139*(edge-arc),min(q.y-low,high-q.y));
}

vec3 lensSlope(vec2 hit,vec3 r,float distanceToSlope,float width){
    float scale=mix(13.,52.,smoothstep(590.,1700.,distanceToSlope));
    float size=max(scale,min(349.,.56*width*distanceToSlope));
    vec2 d=vec2(size,0.);
    vec3 n=normalize(vec3(altitude(hit-d)-altitude(hit+d),2.*size,altitude(hit-d.yx)-altitude(hit+d.yx)));
    float light=1.,woods=0.;
    if(max(abs(hit.x),abs(hit.y))<4090.){
        float mip=max(1.,log2(size*.18));
        light=dot(textureLod(solarMap,(hit-.25)/8196.+.5,mip).rgb,lightChannel);
        woods=textureLod(coverMap,hit/8192.+.5,mip).r;
    }
    vec3 flux=skylight*(.69+.31*n.y)+sunlight*light*max(.035,dot(n,sun));
    vec3 land=expose(flux)*mix(.532,1.,smoothstep(.72,.875,n.y)*winter);
    land=mix(land,vec3(.118,.182,.205),woods*.82);
    return mix(land,airTint(r),smoothstep(950.,18900.,distanceToSlope));
}

// Sólo en el probador. La distancia angular mínima al relieve permite
// filtrar la cresta aunque el rayo del centro del píxel pase por encima.
// Guardamos el primer cruce y afinamos la cota sin escalones de distancia.
vec3 lensMountain(vec3 p,vec3 r,float width,float blur){
    vec3 sky=skySample(r,1.43+blur*2.7);
    if(r.y>.43) return sky;
    float span=max(.00001,length(r.xz));
    vec2 dir=r.xz/span;
    float pitch=r.y/span;
    float aa=clamp(.65*width,.0013,.062);
    float t=4., x=0., z=p.y-altitude(p.xz);
    float gap=1.e5, best=t, foreground=0., cover=0.;
    float a=0.,b=0.,ya=0.,yb=0.;
    for(int i=0;i<27;i++){
        float y=p.y+t*pitch-altitude(p.xz+t*dir);
        // Si un píxel roza la pista y también ve la cordillera posterior,
        // reservar su cobertura y seguir el mismo rayo hasta el segundo plano.
        float clearance=y/t;
        if(clearance>aa && gap<aa && foreground==0.){
            foreground=best;
            cover=1.-smoothstep(-aa,aa,gap);
            gap=1.e5;
            b=0.;
        }
        if(clearance<gap){gap=clearance;best=t;}
        if(y<0. && b==0.){a=x;b=t;ya=z;yb=y;}
        if(gap< -aa) break;
        x=t; z=y; t*=1.398;
    }
    if(gap>=aa && foreground==0.) return sky;
    if(b>0.){
        for(int i=0;i<5;i++){
            float m=.5*(a+b);
            float h=p.y+m*pitch-altitude(p.xz+m*dir);
            if(h<0.){b=m;yb=h;}else{a=m;ya=h;}
        }
        best=mix(a,b,clamp(ya/max(.00001,ya-yb),0.,1.));
    }
    vec3 land=sky;
    if(gap<aa){
        vec3 ridge=lensSlope(p.xz+best*dir,r,best,width);
        land=mix(ridge,sky,smoothstep(-aa,aa,gap));
    }
    if(foreground>0.){
        vec3 piste=lensSlope(p.xz+foreground*dir,r,foreground,width);
        land=mix(land,piste,cover);
    }
    return land;
}
mat3 lensBasis(vec3 x,vec3 y){
    vec3 normal=cross(x,y);
    vec3 n=normal*inversesqrt(max(1.e-30,dot(normal,normal)));
    vec3 u=x*inversesqrt(max(1.e-30,dot(x,x)));
    return mat3(u,cross(n,u),n);
}
#endif
vec3 visor(vec3 p,vec3 r,float facing,float lit){
    bool amber=fibre.w< -1.12, violet=fibre.w>-.88;
    // Las pantallas de sol usan rojo a plena escala para las iridiscentes
    // y la amarilla, o un tono neutro para la plata y el humo.
    bool neutral=max(abs(tone.r-tone.b),abs(tone.r-tone.g))<.075;
    bool shield=neutral || tone.r>.98;
    bool yellow=shield && tone.g>.8;
    bool bubble=!shield && amber && tone.b<.24;
    bool glacier=tone.g>.68;
    bool cobalt=tone.b>.68 && tone.r<.25;
    vec3 dx=dFdx(r),dy=dFdy(r);
    float width=max(length(dx),length(dy));
    float blur=smoothstep(.02,.19,width);
    #ifdef STUDIO
    // Vista desde Cogulla, con el ojo a 1,67 m del suelo. Recuperar la
    // orientación de la pieza evita pinzar el reflejo junto a la nariz.
    p=vec3(-2236.03+p.x,2369.4+pattern.y,852.32+p.z);
    vec3 dp=dFdx(pattern),dq=dFdy(pattern);
    mat3 localToWorld=lensBasis(dFdx(siteWorld),dFdy(siteWorld))*transpose(lensBasis(dp,dq));
    vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    vec3 localEye=transpose(localToWorld)*eye;
    vec3 axis=transpose(localToWorld)*normalize(fibre.xyz);
    if(!bubble && !shield){
       float x=clamp(pattern.x/.145,-.998,.998);
       float z=sqrt(1.-x*x);
       float curve=violet?10.6:amber?5.8:glacier?5.7:cobalt?4.9:8.1;
       axis=normalize(vec3(1.09*x,(pattern.y+.003)*curve*(.84+.16*z),-z));
       vec3 n=localToWorld*axis;
       facing=clamp(abs(dot(n,eye)),0.,1.);
       r=reflect(-eye,n);
    }

    // Desplazamiento por refracción entre la lámina delantera y el sello.
    vec3 slide=(axis*dot(axis,localEye)-localEye)*((shield?.0021:.006)*inversesqrt(1.31+facing*facing));
    // Invertir la normal de la elipse permite cambiar la talla global de
    // las gafas sin que se desplacen el reborde ni las plaquetas.
    vec3 pane=pattern;
    if(shield){
      float z=max(.17,-axis.z);
      pane.x=.139*normalize(vec2((139./148.)*axis.x,z)).x;
      pane.y=axis.y/(6.*z)-.004;
    }
    float rim=shield?shieldClearance(pane):lensClearance(pane,bubble,amber,violet,cobalt);
    float rear=shield?shieldClearance(pane+slide):lensClearance(pane+slide,bubble,amber,violet,cobalt);
    #endif

    float edge=1.-facing;
    #ifdef STUDIO
    vec3 env=lensMountain(p,r,width,blur);
    #else
    // En pista se conserva una sola consulta al entorno. El grupo 2×2
    // comparte cobertura en bordes y reflejos que ocupan pocos píxeles.
    float sky;
    vec3 env=environmentColor(p,r,1.34+2.7*blur,sky);
    vec2 quad=fract(.5*gl_FragCoord.xy)-.5;
    float change=min(1.,fwidth(sky));
    env-=clamp(.24+.54*change+.35*blur,0.,1.)*(quad.x*dFdx(env)+quad.y*dFdy(env));
    #endif
    // Surcos a la distancia de la nieve más próxima.
    vec2 hit=p.xz+(1.62/max(.09,-r.y))*r.xz;
    vec3 tracks=textureLod(grain,hit/16.,log2(max(1.,width*23./max(.036,r.y*r.y)))).gba-128./255.;
    float snow=(1.-smoothstep(-.44,-.06,r.y))*winter*(1.-blur);
    env*=1.+snow*dot(tracks,vec3(.235,.39,.395));

    float luma=dot(env,vec3(.23,.66,.11));
    vec3 incident=mix(vec3(luma),env,.66);
    float angle=smoothstep(.001,.348,edge);
    float soft=exp(-square((r.y+.082)*2.88));
    vec3 body=vec3(.025,.069,.132);
    vec3 coat=mix(vec3(.043,.670,.94),vec3(.083,.142,.451),angle);
    if(shield){
      if(neutral){
        // Espejo de plata y policarbonato ahumado.
        body=vec3(.052,.055,.061);
        coat=tone.rgb*vec3(1.12,1.08,1.02);
      }else if(yellow){
        body=vec3(.78,.692,.216);
        coat=vec3(1.,.947,.621);
      }else{
        // La respuesta del multicapa se desplaza del magenta al azul
        // según la incidencia. El baño dorado de la blanca y la negra es más ancho.
        float incidence=edge+clamp(.011-.221*r.y,-.055,.099);
        bool gold=tone.g>.51;
        vec3 base=gold?vec3(1.,.481,.072):vec3(.771,.172,.403);
        vec3 warm=gold?vec3(1.,.823,.046):vec3(1.,.623,.058);
        coat=mix(base,warm,smoothstep(-.046,.171,incidence));
        coat=mix(coat,vec3(.722,.93,.193),smoothstep(.141,.372,incidence));
        coat=mix(coat,vec3(.114,.82,.941),smoothstep(.236,.47,incidence));
        body=vec3(.105,.057,.061);
      }
    }else if(amber){
      coat=bubble?mix(vec3(1.,.716,.215),vec3(.835,.366,.132),angle)
                 :mix(vec3(.984,.622,.154),vec3(.959,.183,.076),angle);
      body=vec3(.145,.055,.022);
    }else if(violet){
      coat=mix(vec3(.373,.278,.927),vec3(.811,.119,.513),angle);
      body=vec3(.114,.026,.153);
    }else if(glacier){
      coat=mix(vec3(.071,.737,.783),vec3(.039,.207,.403),angle);
    }else if(cobalt){
      coat=mix(vec3(.054,.551,.956),vec3(.222,.085,.714),angle);
    }else{
      coat=mix(coat,vec3(.842,.281,.079),smoothstep(.22,.62,edge));
    }
    float gain=(.316+.731*soft)*(1.-.315*angle);
    vec3 c=body*(.78-.41*soft)+coat*incident*gain;
    if(shield){
      if(yellow) c=body+incident*coat*.337;
      else if(neutral) c=mix(c,coat*vec3(.696,.684,.641),.29);
      else c=mix(c,coat*(.376+.501*soft),.37);
    }
    float fresnel=fifth(edge);
    c=mix(c,env*vec3(.85,.902,.98),.048+.83*fresnel);
    float sunDot=clamp(dot(r,sun),0.,1.);
    vec3 spec=glow*(.237*pow(sunDot,86.)+.918*pow(sunDot,1400.))*lit*(1.-cloudiness);
    #ifdef STUDIO
    vec3 viewR=mat3(viewMatrix)*r;
    float strip=viewR.y-.131*viewR.x+.421;
    float bounce=(1.-smoothstep(.0,.309,abs(strip)))*smoothstep(.01,.83,viewR.z);
    float shade=exp(-square((viewR.y+.285+.152*viewR.x)*5.31));
    vec3 panels=softboxes(r,.982);
    vec3 halo=softboxes(r,.19);
    float ceiling=viewR.y-.136+.083*viewR.x;
    float sweep=smoothstep(-.48,.24,viewR.z)*(1.-smoothstep(-.44,.68,viewR.x));
    float top=(1.-smoothstep(.023,.054,abs(ceiling)))*sweep;
    float ghost=(1.-smoothstep(.0,.055,abs(ceiling+.088)))*sweep;
    float turn=exp(-square((viewR.x+.62)*4.41)-square((viewR.y-.142)*5.5))*smoothstep(-.16,.22,viewR.z);
    float side=exp(-square((facing-.17)*7.4));
    c*=.773+.22*smoothstep(-.72,.16,viewR.z)-.176*shade;
    c+=coat*(.045*bounce+.109*halo);
    spec+=panels*(.261+.216*edge)+halo*.128;
    spec+=vec3(.85,.96,1.)*(bounce*.05+.136*top+.068*ghost+.244*turn+.226*side);
    // El puente y las dos plaquetas se entrevén con paralaje en los
    // filtros más claros. El reflejo superficial permanece continuo.
    if(shield && dot(fibre.xyz,eye)<0.){
      // La cara interior está tratada contra reflejos.
      if(!yellow) c=mix(c,vec3(.114,.105,.133)+incident*.16,.79);
      spec*=.36;
    }else if(shield){
      vec2 back=pane.xy+5.*slide.xy;
      float bridge=1.-smoothstep(.0037,.0056,abs(back.x));
      vec2 pad=vec2(abs(back.x)+.16*back.y-.0158,back.y+.032);
      float pads=1.-smoothstep(.87,1.13,length(pad/vec2(.0056,.022)));
      float behind=max(bridge,pads)*smoothstep(.22,.7,facing);
      c*=1.-behind*(yellow?.319:neutral?.176:.092);
      if(yellow) spec*=.37;
    }
    // Medir la huella en las coordenadas originales, antes de reconstruir
    // la normal, para evitar segundas derivadas indefinidas en WebGL.
    float aa=max(.00028,.73*max(length(dp),length(dq)));
    float seal=smoothstep(.0,(shield?.003:.008)+aa,rear);
    float face=smoothstep(-aa,.002+aa,rim);
    float line=(1.-smoothstep(.00022,.00052+aa,abs(rim-.00153)))*(.00069/(aa+.0005));
    float inner=(1.-smoothstep(.00035,.00103+aa,abs(rear-.00453)))*(.0013/(aa+.001));
    c*=.568+.432*seal;
    if(!shield) c+=(coat+.28)*.081*inner;
    c*=.41+.59*face;
    spec*=.31+.69*face;
    spec+=vec3(.84,.9,1.)*line*(.251+.41*panels.g);
    #else
    if(!shield) c*=1.-.28*smoothstep(.034,.054,abs(pattern.y));
    #endif
    return c+spec*(1.-.58*c);
}
`;
