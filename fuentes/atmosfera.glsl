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
    vec3 neutral=mix(vec3(.8,.87,.94),vec3(.77,.823,.876),cloudiness);
    float glowAmount=pow(max(0.,dot(ray,sun)),3.);
    neutral+=vec3(.058,.002,-.027)*(.67-sun.y);
    return mix(neutral,glow,.86*glowAmount);
}
#ifdef VIEW_SKY
vec3 skyColor(vec3 ray){
    // Sólo el hemisferio superior de la panorámica. La línea de cumbres
    // pertenece por completo al modelo digital. Sin costura de azimut.
    vec3 sky=skySample(ray,0.);
    sky=mix(horizonColor(ray),sky,smoothstep(-.075,.136,ray.y));
    float c=max(dot(ray,sun),0.);
    float radius=length(ray-sun);
    float halo=.114*pow(c,19.)+.274*pow(c,408.);
    float sunDisk=1.-smoothstep(.0041,.0054,radius);
    sky+=(1.-cloudiness)*(sunDisk+glow*halo);
    // Dithering fijo en pantalla, útil al codificar en ocho bits.
    float dith=fract(52.982*.9999*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    return min(sky,vec3(1.))+(dith-.5)/245.;
}
#endif
vec3 fogColor(vec3 raw,vec3 ray,float d,float height){
    // Extinción más intensa en los valles. Sobre la línea de cumbres
    // domina la dispersión azul del cielo, a contraluz la aureola solar.
    float low=1.-smoothstep(1220.,2830.,height*.72+cameraPosition.y*.28);
    float density=mix(.75,1.61,low)*mist;
    float distanceFactor=d*.000093;
    float f=1.-exp(-distanceFactor*(.61+.56*sqrt(distanceFactor))*density);
    vec3 air=airTint(ray);
    air=mix(air,horizonColor(ray),smoothstep(5800.,25000.,d));
    return mix(raw,air,max(f,smoothstep(20800.,28100.,d)));
}
