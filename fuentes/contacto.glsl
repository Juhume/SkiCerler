// Oclusión de contacto en espacio de vista. Sólo atenúa en los encuentros
// entre superficies próximas en metros. Ni el cielo ni un pico detrás del
// casco participan en los pliegues de la ropa.
uniform sampler2D frame,rangeMap;
uniform vec2 pixel,extent,clipRange;
uniform float lens,amount,settled;
uniform int taps;
uniform sampler2D reduction,exposure;
uniform mat4 reproject;
uniform vec3 subject;
uniform float shutter,finish,film;
uniform sampler2D bloom;
uniform vec3 sunView,sunColor;

float distanceAt(vec2 uv) {
    float z=texture(rangeMap,uv).r;
    return clipRange.x/(1.-z*clipRange.y);
}
vec3 viewPoint(vec2 uv,float depth) {
    return vec3((2.*uv-1.)*extent,-1.)*depth;
}
vec3 tangent(vec3 origin,vec2 uv,vec2 stepUV){
    float a=distanceAt(uv-stepUV),b=distanceAt(uv+stepUV);
    return abs(origin.z+a)<abs(origin.z+b)?
        origin-viewPoint(uv-stepUV,a):viewPoint(uv+stepUV,b)-origin;
}
float obscurance(vec2 uv,float z) {
    vec3 p=viewPoint(uv,z);
    vec3 tx=tangent(p,uv,vec2(pixel.x,0.));
    vec3 ty=tangent(p,uv,vec2(0.,pixel.y));
    vec3 normal=normalize(cross(tx,ty));
    float metresPerPixel=z/lens;
    float radius=min(1.86,.132+.061*z);
    float span=min(46.,radius/metresPerPixel);
    if(span<1.6)return 0.;
    float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir=vec2(cos(angle),sin(angle));
    float sum=0.;
    float bias=max(.0012,.162*metresPerPixel);
    // Disk de Vogel. La potencia concentra más muestras en el centro.
    for(int i=0;i<20;i++){
        if(i>=taps)break;
        float frac=(float(i)+.531)/float(taps);
        float len=1.+span*frac*frac;
        vec2 pos=uv+round(dir*len)*pixel;
        float depth=distanceAt(pos);
        vec3 delta=viewPoint(pos,depth)-p;
        float d2=max(dot(delta,delta),1e-8);
        float weight=max(0.,1.-d2/(radius*radius));
        float angleWeight=max(.0,(dot(delta,normal)-bias)*inversesqrt(d2)-.075);
        sum+=angleWeight*weight*weight;
        dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    }
    return min(.423,1.56*sum/float(taps))*(1.-smoothstep(68.,148.,z));
}

// Desplazamiento óptico desde la última vista. La profundidad impide que
// una roca tiña la pista detrás de ella. La silueta que sigue la cámara
// viaja con el objetivo y queda fuera de la integración del paisaje.
vec3 motion(vec3 center,vec2 uv,float z) {
    if(shutter<=.0 || z<1.46 || z>1240.)return center;
    vec3 point=viewPoint(uv,z);
    vec4 projected=reproject*vec4(point,1.);
    if(projected.w<=.0)return center;
    vec2 delta=(uv-.5-.5*projected.xy/projected.w)*shutter;
    float keep=smoothstep(1.37,2.52,length(point-subject));
    delta*=keep*smoothstep(1.42,2.71,z);
    // Obturador rápido, de fotografía deportiva. La nieve cercana conserva
    // el cordón de la pisadora y sólo se arrastra el borde de la imagen.
    // Lo lejano sólo se mueve al girar la cabeza, y el ojo lo sigue.
    delta*=mix(1.,mix(.46,.17,smoothstep(26.,190.,z)),film);
    float span=length(delta/pixel);
    if(span<1.09)return center;
    float maximum=taps>15?19.:11.;
    delta*=min(1.,maximum/span);
    vec3 outColor=center;
    float weight=1.;
    int pairs=taps>15?4:2;
    // Desplazar las muestras una fracción distinta en cada píxel cambia las
    // copias escalonadas de un canto por un arrastre continuo.
    float shift0=film*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.00583715,.06711056))))-.5)*.62;
    for(int i=1;i<=4;i++) {
        if(i>pairs)break;
        float t=(float(i)+shift0)/(float(pairs)+.38);
        vec2 shift=delta*.5*t;
        vec2 a=uv-shift,b=uv+shift;
        vec2 err=abs(vec2(distanceAt(a),distanceAt(b))/z-1.);
        vec2 k=(1.-smoothstep(vec2(.037),vec2(.168),err))*(1.-.56*t*t);
        outColor+=texture2D(frame,a).rgb*k.x+texture2D(frame,b).rgb*k.y;
        weight+=k.x+k.y;
    }
    return mix(center,outColor/weight,smoothstep(1.,3.,span));
}

float value(vec3 rgb) {return dot(rgb,vec3(.2126,.7152,.0722));}
vec3 develop(vec3 col,vec2 uv){
    vec2 readout=texture2D(exposure,vec2(.5)).rg;
    float ev=dot(readout,vec2(1.,1./255.))-.5;
    float y=value(col);
    vec3 close=sqrt(textureLod(reduction,uv,.74).rgb);
    vec3 wide=sqrt(textureLod(reduction,uv,3.54).rgb);
    // El efecto local actúa sobre luminancia. El límite protege el borde
    // de un casco oscuro contra la nieve y las siluetas de las cumbres.
    float local=clamp(y-value(close),-.084,.084);
    float contrast=clamp(y-value(wide),-.136,.136);
    col+=.211*local+.153*contrast;
    col*=1.+ev*(.355-.274*y);
    // Respuesta suave en el hombro. Las sombras del cielo conservan su
    // matiz y los reflejos blancos se acercan gradualmente al blanco.
    float mid=mix(.489,.544,finish);
    col+=.524*col*(1.-col)*(col-mid);
    col=mix(vec3(value(col)),col,1.061);
    vec3 halo=.42*close*smoothstep(.851,.979,value(close))
             +.58*wide*smoothstep(.813,.963,value(wide));
    col+=.086*halo*(1.-col);
    float r2=dot(uv-.5,uv-.5);
    col*=1.-.35*r2*r2;
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    return clamp(col+(.5-grain)*.009,0.,1.);
}

// Revelado de la imagen en coma flotante. Entra la raíz de la radiancia y
// sale la señal del monitor. La curva es casi recta hasta los tonos medios de
// la nieve en sombra y se dobla despacio por encima, de forma que una ladera al
// sol, un canto con hielo y el disco solar siguen siendo tres blancos distintos.
vec3 curve(vec3 x){
    const float knee=.32,slope=1.02;
    vec3 t=max(vec3(0.),x-knee)*(slope/(1.-knee));
    vec3 roll=t/pow(1.+pow(t,vec3(1.62)),vec3(1./1.62));
    return min(x,vec3(knee))+(1.-knee)*roll;
}
vec3 monitor(vec3 x){
    return mix(12.92*x,1.055*pow(max(x,vec3(1.e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),x));
}
vec3 reveal(vec3 col,vec2 uv){
    vec3 lin=col*col;
    vec2 readout=texture2D(exposure,vec2(.5)).rg;
    float ev=dot(readout,vec2(1.,1./255.))-.5;
    // Claridad moderada. Un halo de contraste local muy marcado delata un
    // filtro. Aquí sólo separa la textura de la nieve de la luz difusa.
    float y=value(lin);
    float around=value(textureLod(reduction,uv,2.6).rgb);
    float local=clamp(log2((y+.02)/(around+.02)),-1.1,1.1);
    lin*=exp2(.105*local);
    // Velo óptico de todo el encuadre y halo de lo que supera el blanco.
    vec3 glare=texture2D(bloom,uv).rgb;
    lin=mix(lin,glare,.052);
    lin+=.10*max(vec3(0.),glare-1.05);
    if(sunView.z>.004){
        vec2 aspect=vec2(pixel.y/pixel.x,1.);
        vec2 d=(uv-sunView.xy)*aspect;
        float r2=dot(d,d);
        // Una cresta, una nube o un pino delante del sol cortan el velo.
        vec2 inside=clamp(sunView.xy,vec2(.004),vec2(.996));
        float seen=smoothstep(1.2,6.5,value(textureLod(reduction,inside,1.4).rgb))*sunView.z;
        float veil=.34*exp(-5.2*sqrt(r2))+.030/(.012+r2*7.);
        float angle=atan(d.y,d.x);
        float rays=pow(.5+.5*cos(angle*6.+.7),26.)+.55*pow(.5+.5*cos(angle*6.+3.6),40.);
        veil+=.23*rays*exp(-8.4*sqrt(r2));
        lin+=sunColor*sunColor*veil*seen;
        // Dos reflejos internos muy tenues, al otro lado del centro.
        vec2 axis=(.5-sunView.xy)*aspect,q=(uv-.5)*aspect;
        float ghost=.021*(1.-smoothstep(.052,.071,length(q-.58*axis)))
                   +.013*(1.-smoothstep(.115,.128,length(q-1.21*axis)));
        lin+=vec3(.55,.86,1.)*ghost*seen;
    }
    lin*=1.17*exp2(clamp(ev*1.22,-.21,.46))*mix(1.,.98,finish);
    // Pie suave: los negros de los pinos ganan cuerpo sin empastarse.
    lin=.19*pow(max(lin/.19,vec3(0.)),vec3(1.075));
    float l=value(lin);
    // Sombra ligeramente fría y luz ligeramente cálida, a igual luminancia.
    vec3 tone=mix(vec3(.972,.996,1.038),vec3(1.012,1.,.982),smoothstep(.04,.72,l));
    lin=max(vec3(0.),mix(vec3(l),lin,1.045))*tone;
    vec3 outColor=monitor(clamp(curve(lin),0.,1.));
    float r2=dot(uv-.5,uv-.5);
    outColor*=1.-.42*r2*r2;
    float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    return clamp(outColor+(.5-noise)*.0085,0.,1.);
}

#ifdef CREASES
// Sola, entre lo opaco y lo transparente: oscurece la ropa y los encuentros
// con la nieve antes de que la nube pase por delante. Aplicada al final
// dibujaba a lápiz, dentro de la nube, el contorno de quien estaba detrás.
void main(){
    vec2 uv=gl_FragCoord.xy*pixel;
    float z=distanceAt(uv);
    if(z>=148.)discard;
    float occlusion=obscurance(uv,z)*amount;
    if(occlusion<.002)discard;
    gl_FragColor=vec4(1.-occlusion*vec3(1.,.945,.849),1.);
}
#else
void main(){
    vec2 uv=gl_FragCoord.xy*pixel;
    float z=distanceAt(uv);
    vec3 center=texture(frame,uv).rgb;
    if(film>.5){
        // Recuperar el detalle fino que suaviza la acumulación temporal. El
        // límite evita un ribete claro en el casco y en los cables.
        vec2 e=pixel;
        vec3 around=.25*(texture(frame,uv+vec2(e.x,0.)).rgb+texture(frame,uv-vec2(e.x,0.)).rgb
                        +texture(frame,uv+vec2(0.,e.y)).rgb+texture(frame,uv-vec2(0.,e.y)).rgb);
        center=max(vec3(0.),center+clamp(.46*(center-around),vec3(-.045),vec3(.06)));
    }
    vec3 col=motion(center,uv,z);
    if(settled<.5 && z<148.){
        float occlusion=obscurance(uv,z)*amount;
        col*=1.-occlusion*vec3(1.,.945,.849);
    }
    gl_FragColor=vec4(film>.5?reveal(col,uv):develop(col,uv),1.);
}
#endif
