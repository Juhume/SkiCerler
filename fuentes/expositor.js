// Oclusión del probador. En la cámara ortográfica el paso por píxel es
// constante. Tomar las medidas en metros permite abarcar tanto un cierre de
// guante como los pliegues de una chaqueta en la figura de cuerpo entero.
export const contacto = `
uniform sampler2D frame, rangeMap;
uniform float stepSize, range, radius;

float zAt(ivec2 p) {
    ivec2 last=textureSize(rangeMap,0)-ivec2(1);
    return -range*texelFetch(rangeMap,clamp(p,ivec2(0),last),0).x;
}
float slope(ivec2 p,ivec2 d,float z) {
    float a=z-zAt(p-d), b=zAt(p+d)-z;
    return abs(a)<abs(b)?a:b;
}
void main(){
    ivec2 pos=ivec2(gl_FragCoord.xy);
    vec4 c=texelFetch(frame,pos,0);
    if(c.a<=.001){gl_FragColor=vec4(0.);return;}
    // MSAA produce cobertura premultiplicada. El ImageData de destino
    // necesita color recto incluso en los bordes de bastones y cordones.
    c.rgb/=c.a;
    float z=zAt(pos);
    if(z>-.999*range && c.a>.45){
        vec3 n=normalize(vec3(-slope(pos,ivec2(1,0),z),-slope(pos,ivec2(0,1),z),stepSize));
        float angle=6.283185*fract(52.982*fract(dot(vec2(pos),vec2(.06711056,.00583715))));
        vec2 dir=vec2(cos(angle),sin(angle));
        float shade=0.;
        float pixels=min(66.,radius/stepSize);
        for(int i=0;i<24;i++){
            float t=(float(i)+.51)/24.;
            ivec2 offset=ivec2(round(dir*(1.+pixels*t*t)));
            vec3 delta=vec3(vec2(offset)*stepSize,zAt(pos+offset)-z);
            float length2=dot(delta,delta);
            float w=max(0.,1.-length2/(radius*radius));
            float lambert=(dot(delta,n)-.19*stepSize)*inversesqrt(max(1.e-10,length2));
            shade+=max(0.,lambert-.074)*w*w;
            dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
        }
        float ao=min(.52,shade*.091);
        c.rgb*=vec3(1.)-ao*vec3(1.,.957,.924);
    }
    gl_FragColor=c;
}`;
