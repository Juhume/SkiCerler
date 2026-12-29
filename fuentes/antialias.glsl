// Suavizado espacial en la salida ligera. No se mezcla la posición anterior
// de una mano, copo o bastón con la actual. Las zonas de poco contraste
// conservan la textura de la nieve y la huella de cada esquí.
uniform sampler2D frame;
uniform vec2 pixel;
float grey(vec3 c){ return dot(c,vec3(.25,.55,.20)); }
void main(){
    vec2 uv=gl_FragCoord.xy*pixel;
    vec2 x=vec2(pixel.x,0.),y=vec2(0.,pixel.y);
    vec3 c=texture2D(frame,uv).rgb;
    vec3 l=texture2D(frame,uv-x).rgb,r=texture2D(frame,uv+x).rgb;
    vec3 t=texture2D(frame,uv+y).rgb,b=texture2D(frame,uv-y).rgb;
    float mid=grey(c);
    vec4 n=vec4(grey(l),grey(r),grey(t),grey(b));
    float high=max(mid,max(max(n.x,n.y),max(n.z,n.w)));
    float low=min(mid,min(min(n.x,n.y),min(n.z,n.w)));
    float range=high-low;
    vec3 avg=.25*(l+r+t+b);
    vec3 detail=clamp(.18*(c-avg),vec3(-.013),vec3(.013));
    vec3 color=c+detail;
    if(range>.079){
        // El gradiente local da la tangente al contorno. Reconstruir en
        // esa dirección antes de compensar los píxeles aislados y finos.
        vec2 axis=vec2(n.w-n.z,n.y-n.x);
        axis*=.79*pixel*inversesqrt(max(.00001,dot(axis,axis)));
        vec3 along=.5*(texture2D(frame,uv-axis).rgb+texture2D(frame,uv+axis).rgb);
        float edge=smoothstep(.079,.213,range);
        float thin=smoothstep(.18,.85,abs(mid-grey(avg))/range);
        vec3 blend=mix(mix(c,along,.55),avg,.065+.275*thin);
        color=mix(color,blend,edge);
    }
    gl_FragColor=vec4(color,1.);
}
