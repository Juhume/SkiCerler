float noise2(vec2 uv) {return texture2D(grain,uv/256.).x;}
float fbm(vec2 p) {
    mat2 m=mat2(1.74,1.08,-1.08,1.74);
    float h=.52*noise2(p); p=m*p;
    h+=.26*noise2(p); p=m*p;
    // En calidad fluida, sustituir las dos octavas más finas por su
    // media. Se conservan el color medio y las grandes manchas de nieve.
    if(detailLevel<.5)return h+.11;
    h+=.14*noise2(p); p=m*p;
    return h+.08*noise2(p);
}
vec3 horizonColor(vec3 ray){
    vec3 neutral=mix(vec3(.738,.831,.944),vec3(.828,.851,.886),cloudiness);
    float toward=max(.0,dot(ray,sun));
    neutral+=vec3(.162,.018,-.133)*(.67-sun.y);
    return mix(neutral,glow,.875*toward*toward*toward);
}
#ifdef VIEW_SKY
uniform sampler2D clouds;
uniform vec2 screenPixel;
uniform bool skyVolume;
vec3 skyColor(vec3 ray){
    float rnd=fract(52.982*.9999*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float c=max(dot(ray,sun),0.);
    vec3 horizon=horizonColor(ray);
    // El domo conserva sus cirros y su luz a las tres horas solares.
    // Atenuar el rojo a medida que se reduce la columna de aire.
    vec3 domeColor=skySample(ray,0.);
    vec3 clear=mix(horizon,vec3(.101,.316,.661),1.-exp(-7.12*max(0.,ray.y+.043)));
    clear=mix(clear,glow,pow(c,5.)*.337);
    float background=skyVolume?.185:.68;
    vec3 sky=mix(clear,domeColor,background+.184*(.67-sun.y));
    sky=mix(sky,domeColor,cloudiness);
    sky=mix(horizon,sky,smoothstep(-.061,.132,ray.y));
    float radius=length(ray-sun);
    float halo=.114*pow(c,19.)+.274*pow(c,408.);
    sky+=(1.-cloudiness)*glow*halo;
    float sunDisk=1.-smoothstep(.0041,.0054,radius);
    sky+=(1.-cloudiness)*sunDisk*mix(1.,6.4,film);
    sky+=film*(1.-cloudiness)*glow*(.62*pow(c,1750.)+.115*pow(c,90.));
    if(skyVolume && ray.y>0.){
        vec2 uv=gl_FragCoord.xy*screenPixel;
        vec2 stepUV=vec2(.59)/vec2(textureSize(clouds,0));
        vec4 cloud=(texture2D(clouds,uv+stepUV)+texture2D(clouds,uv-stepUV)
            +texture2D(clouds,uv+vec2(-stepUV.x,stepUV.y))
            +texture2D(clouds,uv+vec2(stepUV.x,-stepUV.y))
            +texture2D(clouds,uv)*2.)/6.;
        float aerial=1.-exp(-.000045*max(.0,(3560.-cameraPosition.y)/ray.y-1500.));
        cloud.rgb*=1.+film*.2*smoothstep(.62,.98,dot(cloud.rgb,vec3(.334))/max(.02,cloud.a));
        sky=sky*(1.-cloud.a)+mix(cloud.rgb,horizon*cloud.a,aerial*.78);
    }
    return min(sky,vec3(mix(1.,7.5,film)))+(rnd-.5)/245.;
}
#endif
vec3 fogColor(vec3 raw,vec3 ray,float d,float height){
    // Aproximar la integral de una capa de aerosoles que se acumula en el
    // valle. El aire de cumbre deja leer la nieve de las crestas lejanas.
    float valley=1.-smoothstep(900.,2490.,.74*height+.26*cameraPosition.y);
    float sunward=max(0.,dot(ray,sun));
    float t=d*.000054*mist;
    float tau=t*(.584+1.88*valley+.314*t+.32*pow(sunward,6.)+.51*cloudiness);
    vec3 air=mix(airTint(ray),horizonColor(ray),smoothstep(5700.,24600.,d));
    // Más dispersión en el azul en la parte próxima de la columna. Sobre la
    // película de coma flotante se suma en radiancia: las umbrías de la otra
    // vertiente se aclaran antes que su nieve y se ordenan los planos.
    tau*=mix(1.,1.34,film);
    vec3 f=1.-exp(-tau*mix(vec3(.873,1.,1.24),vec3(1.),cloudiness));
    f=max(f,vec3(smoothstep(18300.,28100.,d)));
    vec3 veil=mix(raw*raw,air*air,f);
    return mix(mix(raw,air,f),sqrt(max(veil,vec3(0.))),film*.72);
}
