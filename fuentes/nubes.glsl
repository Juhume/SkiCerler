uniform highp sampler3D vapourMap;
uniform sampler2D history;
uniform mat4 previousSky;
uniform vec2 weatherPixel;
uniform float retention,phaseSky;
varying vec3 dir;

// Manto de inversión con torres húmedas. Los dos últimos términos rompen
// la frontera de la nube sin introducir ruido en las zonas ya saturadas.
const float base=3710., span=1450.;
float density(vec3 p,float h,float moisture,float detail){
    vec3 q=p/4540.;
    float coarse=textureLod(vapourMap,q,0.).x;
    float weather=.576*moisture+.424*coarse;
    float top=.4+1.61*(moisture-.5);
    weather-=.154*smoothstep(top-.25,top+.24,h)+.458*square(max(0.,h-.53));
    if(weather<.46)return 0.;
    float curls=textureLod(vapourMap,q.zxy*4.58+vec3(.31,.28,.05),0.).x;
    weather+=.19*(curls-.5);
    if(detail>.1 && weather>.51 && weather<.82)
        weather+=detail*.085*(textureLod(vapourMap,q*15.384,.0).x-.5);
    return smoothstep(.618,.818,weather)*smoothstep(0.,.126,h)*(1.-smoothstep(.72,1.,h));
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
                vec3 lightPoint=p+sun*247.;
                float cover=density(lightPoint,h+sun.y*.17,humidity(lightPoint.xz),0.);
                float scattering=exp(-2.87*cover-.58*body);
                float attenuation=exp(-.0091*slice*body);
                vec3 indirect=mix(vec3(.235,.316,.461),vec3(.632,.733,.834),h);
                vec3 direct=glow*(.786+glowSide)*scattering;
                indirect*=mix(vec3(1.,.853,.82),vec3(1.),smoothstep(.24,.54,sun.y));
                vec3 tint=sqrt(indirect+direct);
                sum+=tint*(trans*(1.-attenuation));
                trans*=attenuation;
            }
        }
        p+=ray*slice;
    }
    return vec4(min(sum,vec3(1.-trans)),1.-trans)*(1.-smoothstep(6650.,23800.,nearD));
}
void main() {
    vec3 ray=normalize(dir);
    float nearD=max(.0,(base-cameraPosition.y)/max(.001,ray.y));
    float farD=min(23400.,(base+span-cameraPosition.y)/max(.001,ray.y));
    if(ray.y<.017 || farD<=nearD || cameraPosition.y>=base+span){
        gl_FragColor=vec4(0.);
        return;
    }
    float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+phaseSky);
    vec4 now=cumulus(ray,offset,nearD,farD);
    if(retention>.0){
        // Una nube está a kilómetros. Reproyectar su capa media en el
        // plano anterior evita que las muestras sigan al horizonte al girar.
        vec4 back=previousSky*vec4(cameraPosition+ray*mix(nearD,farD,.34),1.);
        vec2 uv=back.xy/back.w*.5+.5;
        if(back.w>0. && all(lessThan(abs(uv-.5),.498-weatherPixel))){
            vec4 old=textureLod(history,uv,0.);
            float agreement=1.-smoothstep(.22,.74,abs(old.a-now.a));
            now=mix(now,old,retention*agreement);
        }
    }
    gl_FragColor=now;
}
