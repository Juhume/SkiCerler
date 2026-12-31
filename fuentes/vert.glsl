#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 relief;
uniform vec2 lod;
varying vec3 wp;
varying vec3 nv;
#ifdef HEAP
varying float heap;
#endif
void main(){
    wp=position;
    // Distancia común a todos los parches. Conserva el triángulo padre
    // en las aristas exteriores del último anillo de cada nivel.
    float falloff=length(vec3(cameraPosition.xz-position.xz,lod.y))/(lod.x*relief.w);
    wp.y+=relief.z*smoothstep(.84,.995,falloff);
    nv=normalize(vec3(relief.x,1.,relief.y));
    // Nieve añadida (taludes.js): su paso es negativo y no cambia de nivel.
#ifdef HEAP
    heap=max(0.,-relief.w);
#endif
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    #include <logdepthbuf_vertex>
}
