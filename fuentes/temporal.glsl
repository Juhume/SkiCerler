// Cada muestra de la imagen en movimiento se observa desde un punto
// ligeramente distinto. Acumular sólo las que corresponden al mismo
// fragmento de ladera. El canal A guarda la distancia logarítmica.
uniform sampler2D frame,rangeMap,previousFrame;
uniform mat4 reproject;
uniform vec3 subject;
uniform vec2 pixel,extent,clipRange;
uniform float previousWeight;
varying vec2 filmUV;
float brightness(vec3 color){return dot(color,vec3(.25,.5,.25));}
vec3 stabilise(vec3 center,vec2 uv,float z) {
    vec3 position=vec3((uv*2.-1.)*extent,-1.)*z;
    float keep=smoothstep(1.48,2.52,length(position-subject));
    // No arrastrar guantes, bastones, partículas ni reflejos en el casco.
    if(previousWeight<=0.||keep==0.||z<2.1||z>27000.)return center;
    vec4 projected=reproject*vec4(position,1.);
    vec2 old=.5+.5*projected.xy/projected.w;
    if(projected.w<=0. || any(greaterThan(abs(old-.5),.5-pixel)))return center;
    vec4 memory=texture2D(previousFrame,old);
    float gap=abs(memory.a-(.139+.051*log2(projected.w)));
    float coverage=1.-smoothstep(.0022,.0088,gap);
    if(coverage<=0.)return center;
    // Acotar las muestras viejas al rango y a la desviación locales
    // evita estelas de otros esquiadores o de las sillas que se cruzan.
    vec3 dx=vec3(pixel.x,0.,0.);
    vec3 dy=vec3(0.,pixel.y,0.);
    vec3 l=texture2D(frame,uv-dx.xy).rgb;
    vec3 r=texture2D(frame,uv+dx.xy).rgb;
    vec3 u=texture2D(frame,uv+dy.xy).rgb;
    vec3 b=texture2D(frame,uv-dy.xy).rgb;
    vec3 avg=.20*(center+l+r+u+b);
    vec3 sigma=sqrt(abs(.20*(center*center+l*l+r*r+u*u+b*b)-avg*avg));
    vec3 bound=sigma*1.57+.009;
    vec3 history=clamp(memory.rgb,min(center,avg-bound),max(center,avg+bound));
    float diff=abs(brightness(memory.rgb-history));
    float confidence=1.-smoothstep(.021,.116,diff);
    float motion=length((uv-old)/pixel);
    float hold=mix(.72,.54,smoothstep(2.,31.,motion));
    // Compensar ligeramente el filtrado bilineal de la reproyección.
    vec3 enhanced=center+clamp((center-avg)*.17,vec3(-.021),vec3(.021));
    return mix(center,mix(enhanced,history,hold),confidence*coverage*keep*previousWeight);
}
void main() {
    float depth=texture2D(rangeMap,filmUV).r;
    float z=clipRange.x/(1.-depth*clipRange.y);
    vec3 now=texture2D(frame,filmUV).rgb;
    gl_FragColor=vec4(stabilise(now,filmUV,z),.139+.051*log2(z));
}
