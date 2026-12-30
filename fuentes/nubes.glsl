uniform highp sampler3D vapourMap;
uniform sampler2D history;
uniform mat4 previousSky;
uniform vec2 weatherPixel;
uniform float retention,phaseSky,elapsedSky,refreshSky;
varying vec3 dir;

// Manto de inversión con torres húmedas. Los dos últimos términos rompen
// la frontera de la nube sin introducir ruido en las zonas ya saturadas.
const float base=3560., span=1710.;
float density(vec3 p,float h,float moisture,float detail){
    vec3 q=p/5210.;
    vec2 front=textureLod(vapourMap,q,0.).rg;
    float weather=.62*moisture+.38*front.x;
    float top=.411+1.41*(moisture-.5);
    weather-=.151*smoothstep(top-.23,top+.18,h)+.522*square(max(0.,h-.53));
    if(weather<.475)return 0.;
    weather+=.089*(front.y-.44);
    vec2 curls=textureLod(vapourMap,q.zxy*4.58+vec3(.31,.28,.05),0.).rg;
    weather+=.082*(curls.x-.5)+.078*(curls.y-.426);
    if(detail>.1 && weather>.532 && weather<.79){
        vec2 filaments=textureLod(vapourMap,q*15.384,.0).rg;
        weather+=.056*(filaments.x-.5)+.037*(filaments.y-.44);
    }
    return smoothstep(.633,.756,weather)*smoothstep(0.,.084,h)*(1.-smoothstep(.78,1.,h));
}

// RGB contiene radiancia premultiplicada. El alfa conserva la opacidad
// óptica del recorrido para tapar también el disco solar y su aureola.
vec4 cumulus(vec3 ray, float rz, float nearD, float farD) {
    float steps=clamp(ceil((farD-nearD)/81.),28.,112.);
    if(detailLevel<1.5)steps*=.54;
    float slice=(farD-nearD)/steps;
    vec3 p=cameraPosition+ray*(nearD+slice*rz);
    p.xz=cloudPoint(p.xz);
    float forward=max(0.,dot(ray,sun));
    float glowSide=.44*pow(forward,9.)+.52*pow(forward,90.);
    float trans=1.;
    vec3 sum=vec3(0.);
    for(int i=0;i<112;i++){
        if(float(i)>=steps || trans<.018)break;
        float h=(p.y-base)/span;
        float moisture=humidity(p.xz);
        if(moisture>.296){
            float body=density(p,h,moisture,1.);
            if(body>.001){
                vec3 lightPoint=p+sun*144.;
                float cover=density(lightPoint,h+sun.y*144./span,humidity(lightPoint.xz),0.);
                // Luz que llega a través de los siguientes cúmulos. El
                // borde expuesto recibe sol aunque el interior quede gris.
                if(detailLevel>1.5){
                    vec3 farP=p+sun*477.;
                    cover+=.59*density(farP,h+sun.y*477./span,humidity(farP.xz),0.);
                }
                float scattering=exp(-1.86*cover-.41*body);
                float attenuation=exp(-.0128*slice*body);
                vec3 indirect=mix(vec3(.241,.319,.454),vec3(.74,.831,.892),smoothstep(.03,.81,h));
                vec3 direct=glow*(.893+glowSide)*scattering;
                indirect*=mix(vec3(1.,.853,.82),vec3(1.),smoothstep(.24,.54,sun.y));
                vec3 tint=sqrt(indirect+direct);
                sum+=tint*(trans*(1.-attenuation));
                trans*=attenuation;
            }
        }
        p+=ray*slice;
    }
    return vec4(min(sum,vec3(1.-trans)),1.-trans)*(1.-smoothstep(9710.,23500.,nearD));
}
void main() {
    vec3 ray=normalize(dir);
    float nearD=max(.0,(base-cameraPosition.y)/max(.001,ray.y));
    float farD=min(23400.,(base+span-cameraPosition.y)/max(.001,ray.y));
    if(ray.y<.017 || farD<=nearD || cameraPosition.y>=base+span){
        gl_FragColor=vec4(0.);
        return;
    }
    vec4 old=vec4(0.);
    float weight=0.;
    if(retention>.0){
        // Llevar el punto al instante anterior en la dirección del
        // viento. Sólo se guarda vapor, sin personajes ni montañas.
        vec3 previous=cameraPosition+ray*mix(nearD,farD,.34);
        previous.xz-=vec2(4.7,-1.7)*elapsedSky;
        vec4 back=previousSky*vec4(previous,1.);
        vec2 uv=back.xy/back.w*.5+.5;
        if(back.w>0. && all(lessThan(abs(uv-.5),.498-weatherPixel))){
            old=textureLod(history,uv,0.);
            // Un grupo de píxeles contiguos toma la misma decisión para
            // que los demás no esperen las 112 muestras de un único rayo.
            // 4 deja los cuatro grupos en reproyección. Las franjas que
            // entran en la vista siguen calculándose fuera de este bloque.
            vec2 tile=mod(floor(gl_FragCoord.xy/16.),2.);
            if(refreshSky>=0. && dot(tile,vec2(1.,2.))!=refreshSky){
                gl_FragColor=old;
                return;
            }
            weight=retention;
        }
    }
    float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+phaseSky);
    vec4 now=cumulus(ray,offset,nearD,farD);
    // Con la cámara a la altura de la capa el rayo rasante la recorre entera.
    // Disolverla hacia el horizonte evita un corte recto en el cielo.
    now*=mix(1.,smoothstep(.017,.19,ray.y),smoothstep(base-620.,base+40.,cameraPosition.y));
    float agreement=1.-smoothstep(.22,.74,abs(old.a-now.a));
    gl_FragColor=mix(now,old,weight*agreement);
}
