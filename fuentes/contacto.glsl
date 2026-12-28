// Oclusión de contacto en espacio de vista. Sólo atenúa en los encuentros
// entre superficies próximas en metros. Ni el cielo ni un pico detrás del
// casco participan en los pliegues de la ropa.
uniform sampler2D frame,rangeMap;
uniform vec2 pixel,extent,clipRange;
uniform float lens,amount;
uniform int taps;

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

void main(){
    vec2 uv=gl_FragCoord.xy*pixel;
    float z=distanceAt(uv);
    vec3 col=texture(frame,uv).rgb;
    if(z<148.){
        float occlusion=obscurance(uv,z)*amount;
        col*=1.-occlusion*vec3(1.,.945,.849);
    }
    gl_FragColor=vec4(col,1.);
}
