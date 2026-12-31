/*
 * Rasterizador alternativo para visores sin WebGL 2. No depende de libc.
 * Mismo sistema métrico, árbol de terreno, cámara y lotes de esquí que la GPU.
 * Se recorta en el plano cercano y se compara profundidad recíproca por píxel.
 */
typedef unsigned char u8;
typedef unsigned int u32;
typedef unsigned short u16;
#define EXPORT(name) __attribute__((export_name(#name)))
#define SQRT(x) __builtin_sqrtf(x)
#define ABS(x) __builtin_fabsf(x)
#define MIN(x,y) __builtin_fminf((x),(y))
#define MAX(x,y) __builtin_fmaxf((x),(y))
#define LIMIT 2400000
#define VERTICES 16384
#define ATLAS 1537
#define NEAR .07f
typedef struct {float x,y,z,r,g,b,a,h;} Node;
typedef struct {float x,y,z;} Vec;
typedef struct {float r,g,b;} RGB;
static u32 image[LIMIT];
static float depth[LIMIT], view[16], data[7*VERTICES];
static u16 idx[7*VERTICES];
static u8 norm[4*ATLAS*ATLAS];
static u8 cover[4*1024*1024],landUse[4*1024*1024];
EXPORT(land) u8* land(){return landUse;}
#define PISTE_SIDE 160
static u8 combs[4*PISTE_SIDE*PISTE_SIDE];
EXPORT(nearby) u8* nearby(){return combs;}
static u32 designs[2048*2048];
// Mapa solar local para el modo de exploración y la cámara fotográfica.
// La dirección del sol es la misma que en la escena WebGL y el atlas.
#define SHADOW_MAX 768
static float sunDepth[SHADOW_MAX*SHADOW_MAX];
// Con la cámara inmóvil la nieve y los edificios no cambian de posición.
// Cada grupo de 16 píxeles recuerda qué zona del mapa solar puede afectarle.
// Una suma por rectángulos permite omitir las zonas libres de sillas en vuelo.
#define SUN_GRID (SHADOW_MAX/8+1)
#define SHADOW_STRIPS 168000
typedef struct { u8 left,right,top,bottom; } Footprint;
static Footprint area[SHADOW_STRIPS];
static u16 sunMask[SUN_GRID*SUN_GRID];
static int movingLight;
static int span;
static float sunX,sunZ,texels;
static u8 horizonData[4*1025*1025];
EXPORT(horizon) u8* horizon(){return horizonData;}
EXPORT(letters) u32* letters(){return designs;}
static float placement[2048*12];
static int showResort;
EXPORT(transforms) float* transforms(){return placement;}
EXPORT(forest) u8* forest(){return cover;}
static Node v[VERTICES],screen[VERTICES];
static u8 reject[VERTICES];
typedef struct {float x,y;} Cell;
static Cell cells[VERTICES];
// Si los tres vértices están estrictamente entre las mismas dos columnas
// o filas de la pantalla no hay ningún centro de píxel dentro de la cara.
// Reservar las coordenadas enteras para que entren ambas caras en la arista.
static inline void markCell(int i,const Node *p){
 float x=__builtin_floorf(p->x),y=__builtin_floorf(p->y);
 cells[i].x=x==p->x?i+.5f:x;
 cells[i].y=y==p->y?i+.5f:y;
}
static inline int empty(int a,int b,int c){
 return (cells[a].y==cells[b].y && cells[a].y==cells[c].y) ||
        (cells[a].x==cells[b].x && cells[a].x==cells[c].x);
}
static int W,H,side,style,curves,mesh,atlasSize,playing;
static float lens,range,eye,px,pz;
EXPORT(pixels) u32* pixels(){return image;}
EXPORT(buffer) float* buffer(){return data;}
EXPORT(camera) float* camera(){return view;}
EXPORT(indices) u16* indices(){return idx;}
EXPORT(atlas) u8* atlas(){return norm;}
EXPORT(zbuffer) float* zbuffer(){return depth;}
static inline float sat(float x){return MAX(0.f,MIN(x,1.f));}
static inline float smooth(float x){x=sat(x);return x*x*(3-2*x);}
static inline float mix(float a,float b,float k){return a+(b-a)*k;}
static inline RGB color(float r,float g,float b){return (RGB){r,g,b};}
static inline RGB blend(RGB a,RGB b,float t){return color(mix(a.r,b.r,t),mix(a.g,b.g,t),mix(a.b,b.b,t));}
static inline int pack(float r,float g,float b){
 return (int)(sat(r)*255.99f) | ((int)(sat(g)*255.99f)<<8) | ((int)(sat(b)*255.99f)<<16) | 0xff000000u;
}
// Los colores del terreno se limitan ya en los vértices.
static inline int terrainPixel(float r,float g,float b){
 return (int)(r*255.5f)|((int)(g*255.5f)<<8)|((int)(b*255.5f)<<16)|0xff000000u;
}
static inline float rng(int x,int y){
 unsigned seed=(unsigned)x*3962129837u+(unsigned)y*10619883u;
 seed=(seed^(seed>>15))*3212393897u;
 return (seed>>8)*(1.f/16777216.f);
}
static inline float noise(float x,float y){
 int u=(int)__builtin_floorf(x),a=(int)__builtin_floorf(y);
 float p=x-u,q=y-a;
 return mix(mix(rng(u,a),rng(u+1,a),p),mix(rng(u,a+1),rng(u+1,a+1),p),q);
}
// Los 21 valores proceden del mismo perfil de luz que utiliza WebGL.
typedef struct {
 Vec sun,project;
 RGB sky,key,haze,glow;
 float mist,cloudy,passages;
} Lighting;
static Lighting day;
static RGB printGain;
static u32 dome[256*1024], pbr[6][87381];
EXPORT(daylight) Lighting* daylight(){return &day;}
EXPORT(environment) u32* environment(){return dome;}
EXPORT(material) u32* material(int id){return pbr[id];}
EXPORT(mipmaps) void mipmaps(){
 for(int i=0;i<6;i++){
   u8* prev=(u8*)pbr[i];
   for(int n=256;n>=2;n>>=1){
     u8* next=prev+4*n*n;
     for(int y=0;y<n;y+=2)for(int x=0;x<n;x+=2)for(int c=0;c<4;c++){
       u8* k=prev+4*(y*n+x)+c;
       next[y*n+x*2+c]=(k[0]+k[4]+k[4*n]+k[4*n+4]+2)>>2;
     }
     prev=next;
   }
 }
}
static inline float square(float v){return v*v;}
static inline RGB unpack(u32 p){
 return color((p&255)/255.f,((p>>8)&255)/255.f,((p>>16)&255)/255.f);
}
static inline float tone(float v){
 float x=SQRT(MAX(0,v)),k=MAX(x-.865f,0);
 // Aproximación racional al hombro exponencial de la GPU.
 return MIN(.865f,x)+k*(1+3.68f*k)/(1+7.41f*k+27.3f*k*k);
}
static inline RGB lightColor(float ambient,float key,float bounce){
 return color(tone(day.sky.r*ambient+day.key.r*key+.076f*bounce),
              tone(day.sky.g*ambient+day.key.g*key+.073f*bounce),
              tone(day.sky.b*ambient+day.key.b*key+.062f*bounce));
}
static inline float azimuth(float x,float z){
 // atan2(este,norte), reducido por octantes, en vueltas.
 float a=ABS(x),b=ABS(z),q=MIN(a,b)/MAX(.000001f,MAX(a,b)),q2=q*q;
 float angle=q*(.999866f+q2*(-.3302995f+q2*(.180141f+q2*(-.085133f+q2*.0208351f))))*.15915494f;
 if(a>b)angle=.25f-angle;
 if(z>0)angle=.5f-angle;
 return x<0?.5f-angle:.5f+angle;
}
static inline RGB sky(float x,float y,float z){
 float u=azimuth(x,z)*1024.f-.5f,v=MIN(254.999f,MAX(0,(1-y)*256.f-.5f));
 int ix=(int)__builtin_floorf(u),iy=(int)v;
 int p=iy*1024+(ix&1023),q=iy*1024+((ix+1)&1023);
 RGB c=playing?unpack(dome[p]):
    blend(blend(unpack(dome[p]),unpack(dome[q]),u-ix),
          blend(unpack(dome[p+1024]),unpack(dome[q+1024]),u-ix),v-iy);
 float dot=MAX(0,x*day.sun.x+y*day.sun.y+z*day.sun.z);
 RGB neutral=blend(color(.805f,.87f,.94f),color(.828f,.851f,.886f),day.cloudy);
 RGB horizon=blend(neutral,day.glow,.86f*dot*dot*dot);
 RGB raw=blend(horizon,c,smooth((y+.075f)/.211f));
 if(dot>.735f && day.cloudy<.5f){
   float power=square(square(square(square(dot))));
   float halo=.114f*power+.274f*square(square(square(square(power))))+smooth((dot-.999983f)*90000);
   raw.r+=halo*day.glow.r;raw.g+=halo*day.glow.g;raw.b+=halo*day.glow.b;
 }
 return raw;
}
EXPORT(begin) void begin(int w,int h,float focal,int mode,int isolines,float k,float height,float x,float z,int atlasN,int cells,int live,int resort){
 showResort=resort;
 playing=live;
 W=w;H=h;style=mode;curves=isolines;range=k;eye=height;px=x;pz=z;
 lens=focal;side=cells;atlasSize=atlasN;
 for(int i=0;i<W*H;i++)depth[i]=0;
}
// Dibujar el cielo detrás del terreno, solo en píxeles sin profundidad.
EXPORT(skyPass) void skyPass(){
 float il=1/lens;
 int step=playing?2:1;
 // En movimiento las nubes se pueden evaluar a media resolución. La
 // cobertura sigue siendo individual en cada píxel, también en las crestas.
 for(int j=0;j<H;j+=step){
   int bottom=playing&&j+1<H?W:0;
   float yy=(H*.5f-j-(bottom?.5f:0))*il, xx=yy*view[1]-view[2], zz=yy*view[9]-view[10],vy=yy*view[5]-view[6];
   for(int i=0;i<W;i+=step){
     int at=j*W+i,right=playing&&i+1<W;
     if(depth[at]>0 && (!playing||(depth[at+right]>0 && depth[at+bottom]>0 && depth[at+bottom+right]>0)))continue;
     float sx=(i-W*.5f+.5f*right)*il;
     float m=1.f/SQRT(1+sx*sx+yy*yy);
     RGB c=sky((xx+sx*view[0])*m,(vy+sx*view[4])*m,(zz+sx*view[8])*m);
     u32 tint=pack(c.r,c.g,c.b);
     if(!depth[at])image[at]=tint;
     if(playing){
       if(!depth[at+right])image[at+right]=tint;
       if(!depth[at+bottom])image[at+bottom]=tint;
       if(!depth[at+bottom+right])image[at+bottom+right]=tint;
     }
   }
 }
}
static inline Node project(Node input){
 float scale=1.f/input.z;
 input.x=W*.5f+input.x*lens*scale;
 input.y=H*.5f-input.y*lens*scale;
 input.z=scale;
 return input;
}
static inline void viewCoords(Node *n,float x,float y,float z){
 n->x=view[0]*x+view[4]*y+view[8]*z+view[12];
 n->y=view[1]*x+view[5]*y+view[9]*z+view[13];
 n->z=-(view[2]*x+view[6]*y+view[10]*z+view[14]);
}
// En los triángulos anchos de nieve, acotar primero el intervalo visible de
// cada fila y evaluar sólo sus fragmentos. Las funciones de arista son las
// mismas que se utilizan abajo para los triángulos pequeños de los objetos.
static inline void edgeSpan(float *left,float *right,float base,float slope,float y){
 if(slope>0)*left=MAX(*left,base-(y+.00024f)/slope);
 if(slope<0)*right=MIN(*right,base-(y+.00024f)/slope);
}
// En objetos cercanos la pendiente de 1/Z permite reconstruir la normal
// de la cara incluso si un triángulo se ha cortado contra el plano cercano.
typedef struct {
 Vec n;
 RGB gain;
 float lit,h;
 int type;
} Facet;
static inline RGB scan(int id,float u,float v,int level);
static inline float directAt(float x,float z);
static inline Vec direction(float x,float y,float z){
 return (Vec){view[0]*x+view[1]*y+view[2]*z,view[4]*x+view[5]*y+view[6]*z,view[8]*x+view[9]*y+view[10]*z};
}
static inline Facet facet(Node a,float du,float dv){
 float h=a.z+du*(.5f*W-a.x)+dv*(.5f*H-a.y);
 float m=1.f/SQRT(MAX(.00000001f,square(du*lens)+square(dv*lens)+h*h));
 Vec n=direction(-du*lens*m,dv*lens*m,h*m);
 Vec off=direction((a.x-.5f*W)/lens,(.5f*H-a.y)/lens,-1);
 float lit=directAt(px+off.x/a.z,pz+off.z/a.z);
 float f=n.x*day.sun.x+n.y*day.sun.y+n.z*day.sun.z;
 float key=(.047f+.97f*MAX(0,f))*lit;
 float up=.838f+.185f*n.y,bounce=(1-n.y)*(style?.157f:.065f);
 RGB gain=color(SQRT(day.sky.r*up+bounce+day.key.r*key),
                SQRT(day.sky.g*up+bounce+day.key.g*key),
                SQRT(day.sky.b*up+bounce+day.key.b*key));
 return (Facet){n,gain,lit,-(view[4]*view[12]+view[5]*view[13]+view[6]*view[14]),(int)(a.h+.25f)};
}
// Dos mallas del modelo de elevaciones, sin orografía inventada en el reflejo.
static u16 heights[2][513*513];
EXPORT(reflectionData) u16* reflectionData(int id){return heights[id];}
static inline float altitude(float x,float z){
 x-=.25f;z-=.25f;
 int outer=MAX(ABS(x),ABS(z))>4095;
 float m=outer?1.f/128:1.f/16;
 float u=MIN(511.999f,MAX(0,x*m+256)),v=MIN(511.999f,MAX(0,z*m+256));
 int a=(int)u,b=(int)v;
 const u16* p=heights[outer]+a+513*b;
 return mix(mix(p[0],p[1],u-a),mix(p[513],p[514],u-a),v-b)*.0625f;
}
static RGB mirror(float x,float y,float z,float rx,float ry,float rz){
 if(ry>.78f)return sky(rx,ry,rz);
 float m=1.f/SQRT(MAX(.00001f,rx*rx+rz*rz));
 float dx=rx*m,dz=rz*m,slope=ry*m;
 float base=MAX(y,altitude(x,z)+.59f);
 float d=5,prev=0;
 for(;d<17000;d*=1.477f){
   if(base+slope*d<altitude(x+dx*d,z+dz*d))break;
   prev=d;
 }
 if(d>=17000)return sky(rx,ry,rz);
 for(int j=0;j<4;j++){
   float t=.5f*(prev+d);
   if(base+slope*t<altitude(x+dx*t,z+dz*t))d=t;else prev=t;
 }
 x+=dx*d;z+=dz*d;
 float r=d<800?16:65;
 float nx=altitude(x-r,z)-altitude(x+r,z),nz=altitude(x,z-r)-altitude(x,z+r);
 float a=1.f/SQRT(nx*nx+nz*nz+4*r*r);
 float ny=2*r*a;
 float key=MAX(.035f,(nx*day.sun.x+nz*day.sun.z+2*r*day.sun.y)*a)*directAt(x,z);
 RGB snow=lightColor(.69f+.31f*ny,key,0);
 float l=.51f+(style==1?.49f*smooth((ny-.734f)/.131f):0);
 if(MAX(ABS(x),ABS(z))<4090){
   int i=(int)(512+.125f*x),j=(int)(512+.125f*z);
   l*=1-.69f*cover[(i+j*1024)*4]/255.f;
 }
 return blend(color(snow.r*l,snow.g*l,snow.b*l),day.haze,smooth((d-1000)/17400));
}
static inline float wave(float p){return ABS(p-__builtin_floorf(p)-.5f);}
static __attribute__((noinline)) RGB decorate(Facet face,int x,int y,float inv,RGB raw){
 RGB c=color(raw.r*face.gain.r,raw.g*face.gain.g,raw.b*face.gain.b);
 if(face.type==0 || face.type==10)return c;
 Vec n=face.n;
 float sx=(x-W*.5f)/lens,sy=(H*.5f-y)/lens;
 Vec ray=direction(sx,sy,-1);
 if(face.type==1||face.type==2||face.type==6||face.type==9){
   float worldX=px+ray.x/inv,worldY=face.h+ray.y/inv,worldZ=pz+ray.z/inv;
   float u=-worldX*n.z+worldZ*n.x,v=-worldY;
   if(ABS(n.y)>.73f){u=worldX;v=worldZ;}
   int lod=inv>.125f?0:inv>.051f?1:inv>.022f?2:3;
   RGB tex=face.type==1?scan(2,u/2.84f,(v+.66f)/2.08f,lod):
           face.type==2?scan(3,u/3.74f,v/2.93f,lod):face.type==9?scan(4,u/1.26f,v/2.12f,lod):scan(0,u*.43f,v*.43f,lod);
   float norm=(tex.r-.5f)*(day.sun.x*n.z-day.sun.z*n.x)-(tex.g-.5f)*day.sun.y;
   float k=1+((tex.b-.5f)*.96f+norm*.47f*face.lit)*(face.type==6?.115f:1.f);
   return color(c.r*k,c.g*k,c.b*k);
 }
 float scale=1.f/SQRT(1+sx*sx+sy*sy);
 float dot=-(n.x*ray.x+n.y*ray.y+n.z*ray.z)*scale*2;
 float rx=ray.x*scale+n.x*dot,ry=ray.y*scale+n.y*dot,rz=ray.z*scale+n.z*dot;
 float reflected=sat(rx*day.sun.x+ry*day.sun.y+rz*day.sun.z);
 float fresnel=square(square(sat(1.f-dot*.5f)));
 if(face.type==3 || face.type==4 || face.type==13){
   float wx=px+ray.x/inv,wy=face.h+ray.y/inv,wz=pz+ray.z/inv;
   RGB env=mirror(wx,wy,wz,rx,ry,rz);
   float path=2.61f*scale/MAX(.3f,.5f*dot);
   float u=(wx+path*ray.x)*n.z-(wz+path*ray.z)*n.x;
   float v=wy+path*ray.y;
   float posts=smooth((wave(u/2.29f)-.02f)/.089f);
   float beam=smooth((wave(v/2.86f)-.036f)/.125f);
   float room=.46f+.47f*posts*beam+.24f*noise(u*.86f,v*1.05f);
   RGB inside=face.type==4?color(.941f,.641f,.316f):color(.168f,.196f,.219f);
   if(face.type==13){
      float k=.49f+.32f*room;
      return blend(color(raw.r*k,raw.g*k,raw.b*k),color(.53f*env.r,.723f*env.g,.87f*env.b),.42f+.441f*fresnel);
   }
   float lamp=smooth((.065f-wave(u/3.05f))/.047f)*smooth((.053f-wave((v+.3f)/2.86f))/.036f);
   inside=color(inside.r*room+lamp*.96f,inside.g*room+lamp*.74f,inside.b*room+lamp*.46f);
   return blend(inside,color(.62f*env.r,.819f*env.g,.965f*env.b),.38f+.483f*fresnel);
 }
 float glint=square(square(square(square(square(reflected)))))*face.lit*(1-day.cloudy);
 float gloss=face.type==5?.59f:face.type==8?.082f:face.type==9?.019f:.29f;
 RGB env=blend(color(.671f,.783f,.875f),day.haze,smooth((ry-.024f)/.22f));
 c=blend(c,env,gloss*(.25f+.34f*fresnel));
 return color(c.r+day.glow.r*gloss*glint,c.g+day.glow.g*gloss*glint,c.b+day.glow.b*gloss*glint);
}
static void raster(const Node *first,const Node *second,const Node *third){
 // Descartar antes de calcular las pendientes las caras tan pequeñas
 // que no atraviesan ni una fila o columna de centros de píxel.
 float y0=MAX(0,__builtin_ceilf(MIN(first->y,MIN(second->y,third->y))));
 float y1=MIN(H-1,MAX(first->y,MAX(second->y,third->y)));
 if(y0>y1)return;
 float x0=MAX(0,__builtin_ceilf(MIN(first->x,MIN(second->x,third->x))));
 float x1=MIN(W-1,MAX(first->x,MAX(second->x,third->x)));
 if(x0>x1)return;
 Node a=*first,b=*second,c=*third;
 float bx=b.x-a.x,cx=c.x-a.x,by=b.y-a.y,cy=c.y-a.y;
 float det=bx*cy-cx*by;
 if(ABS(det)<.00001f)return;
 x1=__builtin_floorf(x1);
 y1=__builtin_floorf(y1);
 float inv=1.f/det, ux=cy*inv, vx=-by*inv, uy=-cx*inv,vy=bx*inv;
 // Rótulos y recortes vegetales. La interpolación en 1/Z conserva el texto
 // en perspectiva y los texeles transparentes no escriben profundidad.
 if(mesh&&a.a<0){
   float fog=a.b,brightness=a.h*(1-fog);
   float ur=a.r*a.z,ug=a.g*a.z,vr=b.r*b.z-ur,vg=b.g*b.z-ug,wr=c.r*c.z-ur,wg=c.g*c.z-ug;
   for(int y=(int)y0;y<=(int)y1;y++){
     float du=(y-a.y)*uy,dv=(y-a.y)*vy;
     float l=x0,r=x1;
     edgeSpan(&l,&r,a.x,ux,du);
     edgeSpan(&l,&r,a.x,vx,dv);
     edgeSpan(&l,&r,a.x,-ux-vx,1-du-dv);
     for(int col=(int)__builtin_ceilf(l);col<=(int)r;col++){
       float x=col-a.x,u=x*ux+du,w=x*vx+dv;
       int k=y*W+col;
       float z=a.z+u*(b.z-a.z)+w*(c.z-a.z);
       if(z<=depth[k])continue;
       float t=1/z;
       int tx=(int)((ur+vr*u+wr*w)*t),ty=(int)((ug+vg*u+wg*w)*t);
       if((u32)tx>=2048u||(u32)ty>=2048u)continue;
       u32 color=designs[ty*2048+tx];
       if(color<0x52000000u)continue;
       float red=(color&255)/255.f,green=((color>>8)&255)/255.f,blue=((color>>16)&255)/255.f;
       if(a.a< -1.5f&&style!=1){
         float w=smooth((green-.275f)/.34f),light=green+1;
         red=mix(red,.118f*light,w);green=mix(green,.235f*light,w);blue=mix(blue,.133f*light,w);
       }
       float lit=a.a< -1.5f?.9f:.43f;
       image[k]=pack(red*brightness*mix(1,printGain.r,lit)+fog*day.haze.r,
                     green*brightness*mix(1,printGain.g,lit)+fog*day.haze.g,
                     blue*brightness*mix(1,printGain.b,lit)+fog*day.haze.b);
       depth[k]=z;
     }
   }
   return;
 }
 if((playing && !mesh)||(mesh==1&&a.a>=.99f)){
   if(mesh||x1-x0<=9){
     for(int y=(int)y0;y<=(int)y1;y++){
       float du=(y-a.y)*uy,dv=(y-a.y)*vy;
       for(int col=(int)x0;col<=(int)x1;col++){
         float x=col-a.x,u=x*ux+du,w=x*vx+dv;
         if(u<-.00024f||w<-.00024f||u+w>1.00024f)continue;
         int k=y*W+col;
         float z=a.z+u*(b.z-a.z)+w*(c.z-a.z);
         if(z<=depth[k])continue;
         depth[k]=z;
         float r=a.r+u*(b.r-a.r)+w*(c.r-a.r),g=a.g+u*(b.g-a.g)+w*(c.g-a.g),blue=a.b+u*(b.b-a.b)+w*(c.b-a.b);
         image[k]=mesh?pack(r,g,blue):terrainPixel(r,g,blue);
       }
     }
     return;
   }
   float dr=ux*(b.r-a.r)+vx*(c.r-a.r),dg=ux*(b.g-a.g)+vx*(c.g-a.g);
   float db=ux*(b.b-a.b)+vx*(c.b-a.b),dz=ux*(b.z-a.z)+vx*(c.z-a.z);
   for(int y=(int)y0;y<=(int)y1;y++){
     float du=(y-a.y)*uy,dv=(y-a.y)*vy;
     float l=x0,r=x1;
     edgeSpan(&l,&r,a.x,ux,du);
     edgeSpan(&l,&r,a.x,vx,dv);
     edgeSpan(&l,&r,a.x,-ux-vx,1-du-dv);
     if(l>r)continue;
     int start=(int)__builtin_ceilf(l),end=(int)r;
     float red=a.r+du*(b.r-a.r)+dv*(c.r-a.r);
     float green=a.g+du*(b.g-a.g)+dv*(c.g-a.g);
     float blue=a.b+du*(b.b-a.b)+dv*(c.b-a.b);
     float z=a.z+du*(b.z-a.z)+dv*(c.z-a.z);
     for(int col=start;col<=end;col++){
       float x=col-a.x,d=z+x*dz;int k=y*W+col;
       if(d<=depth[k])continue;
       depth[k]=d;image[k]=terrainPixel(red+x*dr,green+x*dg,blue+x*db);
     }
   }
   return;
 }
 Facet face;
 if(mesh==3) face=facet(a,(b.z-a.z)*ux+(c.z-a.z)*vx,(b.z-a.z)*uy+(c.z-a.z)*vy);
 float dh=(b.h-a.h)*ux+(c.h-a.h)*vx,dv=(b.h-a.h)*uy+(c.h-a.h)*vy;
 float dw=MAX(.025f,ABS(dh)+ABS(dv));
 for(int y=(int)y0;y<=(int)y1;y++){
    const float du=(y-a.y)*uy,dv=(y-a.y)*vy;
    for(int col=(int)x0;col<=(int)x1;col++){
      float x=col-a.x,u=x*ux+du,w=x*vx+dv;
      if(u<-.00024f||w<-.00024f||u+w>1.00024f)continue;
      int k=y*W+col;
      float z=a.z+u*(b.z-a.z)+w*(c.z-a.z);
      if(z<=depth[k])continue;
      float r=a.r+u*(b.r-a.r)+w*(c.r-a.r);
      float g=a.g+u*(b.g-a.g)+w*(c.g-a.g);
      float bl=a.b+u*(b.b-a.b)+w*(c.b-a.b);
      if(mesh==3){
        RGB c=decorate(face,col,y,z,color(r,g,bl));
        r=c.r;g=c.g;bl=c.b;
      }
      if(!mesh && curves){
        float h=a.h+u*(b.h-a.h)+w*(c.h-a.h);
        float big=ABS(h-100*__builtin_roundf(h*.01f)),small=ABS(h-20*__builtin_roundf(h*.05f));
        float f=1-.49f*sat(1-big/dw)-.24f*sat(1-small/dw)*sat(2-dw*.24f);
        r*=f;g*=f;bl*=f;
      }
      if(mesh && a.a<.99f){
        u32 prev=image[k];
        float alpha=mesh==2?a.a+u*(b.a-a.a)+w*(c.a-a.a):a.a;
        r=mix((prev&255)*.003922f,r,alpha);g=mix(((prev>>8)&255)*.003922f,g,alpha);
        bl=mix(((prev>>16)&255)*.003922f,bl,alpha);
      }
      if(mesh!=2)depth[k]=z;
      image[k]=pack(r,g,bl);
    }
 }
}
static inline Node crossNear(Node a,Node b){
 float t=(NEAR-a.z)/(b.z-a.z);
 return project((Node){mix(a.x,b.x,t),mix(a.y,b.y,t),NEAR,mix(a.r,b.r,t),mix(a.g,b.g,t),mix(a.b,b.b,t),a.a,mix(a.h,b.h,t)});
}
static void triangle(Node *a,Node *b,Node *c){
 if(a->z<NEAR && b->z<NEAR && c->z<NEAR)return;
 if(a->z>=NEAR && b->z>=NEAR && c->z>=NEAR){
   Node p=project(*a),q=project(*b),r=project(*c);
   if((p.x<0&&q.x<0&&r.x<0)||(p.x>W&&q.x>W&&r.x>W)||
      (p.y<0&&q.y<0&&r.y<0)||(p.y>H&&q.y>H&&r.y>H))return;
   if(!mesh && (q.x-p.x)*(r.y-p.y)-(r.x-p.x)*(q.y-p.y)>0)return;
   raster(&p,&q,&r);return;
 }
 Node *ptr[4]={a,b,c,a},out[4];int n=0;
 for(int i=0;i<3;i++){
    Node x=*ptr[i],y=*ptr[i+1];
    if(x.z>=NEAR)out[n++]=project(x);
    if((x.z<NEAR)!=(y.z<NEAR))out[n++]=crossNear(x,y);
 }
 raster(out,out+1,out+2);if(n==4)raster(out,out+2,out+3);
}
static inline float texel(const u8* a,int row,int k,float u,float w){
 return mix(mix(a[k],a[k+4],u),mix(a[k+row],a[k+row+4],u),w)/255.f;
}
static inline float sample(int k,float u,float w){
 return texel(norm,atlasSize*4,k,u,w);
}
static inline RGB scan(int id,float u,float v,int level){
  int width=256>>level,mask=width-1;
  const u32* map=pbr[id]+4*(65536-width*width)/3;
  float x=u*width-.5f,z=v*width-.5f;
  int i=(int)__builtin_floorf(x),j=(int)__builtin_floorf(z);
  int a=i&mask,b=(i+1)&mask,c=(j&mask)*width,d=((j+1)&mask)*width;
  return blend(blend(unpack(map[a+c]),unpack(map[b+c]),x-i),
               blend(unpack(map[a+d]),unpack(map[b+d]),x-i),z-j);
}
static inline float directAt(float x,float z){
  if(atlasSize<2||MAX(ABS(x),ABS(z))>4094)return 1;
  float u=(x-.25f+4096)*(atlasSize-1)/8192.f,w=(z-.25f+4096)*(atlasSize-1)/8192.f;
  int i=(int)u,j=(int)w;
  return sample(4*(j*atlasSize+i)+3,u-i,w-j);
}
// Las tres componentes de la microtextura de nieve se combinan de forma
// lineal. Iluminar los mipmaps una sola vez al cambiar el sol.
static float snowTexels[87381],scuffedSnow[87381];
EXPORT(lightSnow) void lightSnow(){
 for(int i=0;i<87381;i++){
   RGB a=unpack(pbr[0][i]);
   float relief=(a.r-.5f)*day.sun.x+(a.g-.5f)*day.sun.z;
   snowTexels[i]=.137f*(a.b-.5f)+.217f*relief*(1-.83f*day.cloudy);
   RGB marks=unpack(pbr[5][i]>>8);
   float nx=marks.r-128.f/255.f,nz=marks.g-128.f/255.f;
   float light=(nx*day.sun.x+nz*day.sun.z)*(1-.83f*day.cloudy);
   scuffedSnow[i]=(.51f*(marks.b-128.f/255.f)+.357f*light)*(.24f+.74f*MIN(day.passages,1.3f));
 }
}
static inline float snowLookup(const float *texels,float x,float z,float scale,float footprint){
  float k=footprint*scale*256;
  int level=k<1.6f?0:k<3.2f?1:k<6.4f?2:k<12.8f?3:k<25.6f?4:k<51?5:6;
  int width=256>>level,mask=width-1;
  const float *map=texels+4*(65536-width*width)/3;
  float u=x*(scale*width)-.5f,v=z*(scale*width)-.5f;
  int i=(int)__builtin_floorf(u),j=(int)__builtin_floorf(v);
  int a=i&mask,b=(i+1)&mask,c=(j&mask)*width,d=((j+1)&mask)*width;
  return mix(mix(map[a+c],map[b+c],u-i),mix(map[a+d],map[b+d],u-i),v-j);
}
static inline float snowGrain(float x,float z,float scale,float footprint){
  return snowLookup(snowTexels,x,z,scale,footprint);
}
static inline float snowMarks(float x,float z,float d,float footprint){
  if(d>=32.f)return 0;
  // En la ruta por CPU basta una lectura con mipmaps. Se comparte la
  // misma primera capa de 16 metros que en la tarjeta gráfica.
  return snowLookup(scuffedSnow,x,z,1.f/16.f,footprint)*smooth((32.f-d)/24.f);
}
// Misma regla que suelo.glsl y canchales.js: la nieve se sostiene hasta unos
// 40° y la roca gana del todo pasados los 50°. La compara pruebas/roca.mjs.
static inline float outcrop(float steep,float exposed,float pistes){
 return mix(-.037f,.214f,exposed)*(1.f-pistes)*smooth((steep-.4f)/.3f);
}
static inline float laidBare(float slope,float material){
 return smooth((slope-.545f)/.14f)*smooth((material-.69f)/.072f);
}
static RGB shade(float x,float h,float z,float dx,float dz,float d){
 float m=1.f/SQRT(1+dx*dx+dz*dz),nx=dx*m,nz=dz*m,ny=m;
 float light=1,ao=1,extent=MAX(ABS(x),ABS(z));
 if(extent<4095.f){
   float u=(x-.25f+4096)*(atlasSize-1)/8192.f,w=(z-.25f+4096)*(atlasSize-1)/8192.f;
   int x1=(int)u,z1=(int)w,k=4*(z1*atlasSize+x1);
   float sx=sample(k,u-x1,w-z1)*2-1,sz=sample(k+1,u-x1,w-z1)*2-1;
   float data=sample(k+2,u-x1,w-z1);
   float factor=smooth((4096-extent)/210),detail=factor*smooth((d-64)/315)*.97f;
   nx=mix(nx,sx,detail);nz=mix(nz,sz,detail);ny=mix(ny,SQRT(MAX(.001f,1-sx*sx-sz*sz)),detail);
   light=mix(1,sample(k+3,u-x1,w-z1),factor);
   ao=mix(1,data,factor);
 }
 if(extent>3886.f&&extent<16382.f){
   float f=smooth((extent-3886.f)/210.f)*smooth((16382.f-extent)/1382.f);
   float u=512.f+(x-.25f)/32.f,w=512.f+(z-.25f)/32.f;
   int i=(int)u,j=(int)w,k=4*(i+1025*j);
   float sx=texel(horizonData,4100,k,u-i,w-j)*2-1;
   float sz=texel(horizonData,4100,k+1,u-i,w-j)*2-1;
   float b=texel(horizonData,4100,k+2,u-i,w-j);
   float amount=(dx==0&&dz==0?1.f:.837f)*f;
   nx=mix(nx,sx,amount);nz=mix(nz,sz,amount);
   ny=mix(ny,SQRT(MAX(.001f,1-sx*sx-sz*sz)),amount);
   light=mix(light,texel(horizonData,4100,k+3,u-i,w-j),f);
   ao=mix(ao,b,f);
 }
 float normalize=1.f/SQRT(nx*nx+ny*ny+nz*nz);
 nx*=normalize;ny*=normalize;nz*=normalize;
 float face=nx*day.sun.x+ny*day.sun.y+nz*day.sun.z;
 float cosine=MAX(0.f,face);
 float steep=SQRT(MAX(.0001f,1-ny*ny));
 float broad=.6f*noise(x*.007f,z*.007f)+.4f*noise(x*.019f,z*.019f);
 float woods=0,under=0,piste=0,mineral=0,water=0,regional=0;
 float outer=smooth((MAX(ABS(x)-4000.f,ABS(z)-3250.f)+480.f)/398.f);
 if(showResort && extent<4060.f){
   float ax=511.5f+.125f*x,az=511.5f+.125f*z;
   int u=(int)ax,w=(int)az,at=4*(u+1024*w);
   woods=texel(cover,4096,at,ax-u,az-w);
   float signedCover=texel(cover,4096,at+1,ax-u,az-w);
   mineral=MAX(0,1-signedCover*1.875f);
   under=MAX(0,(signedCover*15-8)*(.192f/7));
   piste=texel(cover,4096,at+2,ax-u,az-w);
   light*=1-.76f*smooth((d-17)/71.f)*texel(cover,4096,at+3,ax-u,az-w);
 }
 if(showResort && extent<16367.f && (outer>0||steep>.25f||d>650)){
   float ax=511.5f+x/32.f,az=511.5f+z/32.f;
   int u=(int)ax,w=(int)az,at=4*(u+1024*w);
   float fade=smooth((16367.f-extent)/1367.f);
   regional=texel(landUse,4096,at+1,ax-u,az-w)*fade;
   if(outer>0)woods=mix(woods,texel(landUse,4096,at,ax-u,az-w)*fade,outer);
   if(steep<.22f)water=texel(landUse,4096,at+2,ax-u,az-w)*fade;
 }
 woods*=mix(.067f,.967f,MAX(outer,smooth((d-75)/1380.f)));
 light=mix(light,1,day.cloudy);
 float sun=cosine*light;
 RGB col;
 if(style==2){
   RGB fill=blend(color(.595f,.796f,.59f),color(.158f,.619f,.636f),smooth((steep-.04f)/.14f));
   fill=blend(fill,color(.967f,.789f,.446f),smooth((steep-.18f)/.18f));
   fill=blend(fill,color(.87f,.337f,.228f),smooth((steep-.36f)/.16f));
   fill=blend(fill,color(.28f,.147f,.239f),smooth((steep-.52f)/.23f));
   float l=.62f+.52f*sun+.124f*ny;
   return color(fill.r*l,fill.g*l,fill.b*l);
 }
 if(style==3){
   float l=(.52f+.7f*sun)*(.84f+.16f*ao);
   return color(.765f*l,.79f*l,.78f*l);
 }
 float exposed=mix(.81f*mineral+.19f*regional,regional,outer);
 // La malla de 32 m del valle recupera la pendiente que suaviza.
 float cliff=steep*mix(1.f,1.055f,outer);
 float abrupt=cliff-.021f*(broad-.5f)-.55f*piste+.019f+.041f*nx-.033f*nz+.033f*(ao-.81f)+outcrop(cliff,exposed,piste);
 float thaw=(1-smooth((h+257.f*(broad-.5f)-83*nz-1220.f)/390.f))*(1-piste);
 if(style){
   float scatter=sat((face+.048f)/1.048f);
   float radiance=mix(.75f*scatter+.25f*SQRT(scatter),.46f+.32f*ny,day.cloudy);
   float albedo=.976f+.126f*(broad-.5f)+.024f*piste;
   float open=(.674f+.326f*ny)*(.534f+.507f*ao);
   col=lightColor(albedo*(open+.037f),albedo*light*radiance,ao*(1-ny));
 }
 if(!style||abrupt>.34f||thaw>.001f){
   // Reducir el contraste del grano subpíxel antes de decidir qué roca
   // sobresale. En las crestas lejanas un píxel ya cubre decenas de metros.
   float detail=1-.91f*smooth((d-310)/3700);
   float t=(-h+.183f*x+.091f*z)/127.f;
   int lod=d<370?0:d<830?1:d<1800?2:d<3700?3:d<7000?4:5;
   float u=(ABS(nx)>ABS(nz)?z*.84f+.23f*x:x-.257f*z)/127.f;
   if(!style && steep<.42f){u=x/32;t=z/32;}
   RGB a=scan(1,u,t,lod);
   if(!playing&&style&&detail>.12f){
     float second=(ABS(nx)>ABS(nz)?x-.257f*z:z*.84f+.23f*x)/127.f;
     a=blend(a,scan(1,second+.317f,t+.13f,lod),.5f*smooth(1-ABS(ABS(nx)-ABS(nz))*4));
   }
   float grit=(noise(x*.105f-z*.037f,h*.14f+z*.092f)-.5f)*detail;
   float rock=abrupt+(.34f*(a.g-.5f)-.13f*(a.b-.5f))*detail+.212f*grit;
   float bare=style?MAX(thaw,laidBare(abrupt,rock)):1.f;
   // Bajo el manto la roca sigue marcando lomos y canales.
   if(style){
     float drape=1+smooth((abrupt-.34f)/.18f)*(1-piste)*(.22f*(a.b-.5f)+.12f*(a.g-.5f))*detail;
     col=color(col.r*drape,col.g*drape,col.b*drape);
   }
   if(bare>.001f){
     float high=smooth((h-1440+260*(broad-.5f))/1360.f);
     RGB granite=blend(color(.363f,.361f,.346f),color(.544f,.508f,.465f),broad);
     RGB ground=style?blend(color(.268f,.244f,.191f),color(.547f,.462f,.312f),broad):
                          blend(color(.384f,.411f,.285f),color(.701f,.606f,.471f),high);
     RGB rock=blend(ground,granite,smooth((steep+.21f*exposed-.35f)/.41f));
     float lum=(.986f+(a.b-.5f)*.726f+grit*.346f)*(style?.945f:1);
     float rough=face+(a.r-.5f)*.52f-(a.g-.5f)*day.sun.y*.637f;
     RGB gain=lightColor((.53f+.47f*ny)*ao,light*MAX(0,rough),(1.08f-ny)*ao);
     RGB stone=color(rock.r*gain.r*lum,rock.g*gain.g*lum,rock.b*gain.b*lum);
     col=style?blend(col,stone,bare):stone;
   }
 }
 if(woods>.001f){
   float canopy=MIN(.954f,woods*(.839f+.39f*noise(x*.197f,z*.197f)));
   float tone=.75f+.84f*light*cosine+.315f*broad;
   col=blend(col,color(.127f*tone,.169f*tone,(style?.175f:.137f)*tone),canopy);
 }
 if(water>.001f){
   float ice=style?.94f*smooth((h-1390.f)/760.f):0.f;
   RGB lake=blend(color(.09f,.256f,.32f),color(.731f,.825f,.883f),ice);
   col=blend(col,lake,water*(1-smooth((steep-.014f)/.206f))*(1.f-piste));
 }
 return color(col.r*(1-under),col.g*(1-under*.88f),col.b*(1-under*.716f));
}
static RGB distanceColor(RGB col,float dist,float y,float x,float z){
 if(dist<=140)return col;
 float f=dist*.000093f;
 f*=(.61f+.56f*SQRT(f))*day.mist*mix(1.61f,.75f,smooth((y-1220)/1610));
 float atm=mix(f/(1+.625f*f),1,smooth((dist-16900)/11200));
 float toward=sat(((x-px)*day.sun.x+(z-pz)*day.sun.z)/dist);
 RGB air=blend(day.haze,day.glow,.84f*toward*toward*toward);
 return blend(col,blend(air,color(.8f,.87f,.94f),smooth((dist-5800)/19200)),sat(atm));
}
// Con la cámara quieta se pueden leer las normales y máscaras al nivel de
// cada píxel, sin aumentar la teselación del relieve ni el coste del descenso.
// Misma distancia lateral codificada en dos canales que la GPU.
static inline float groom(float x,float z,float d,float ax,float az,float footprint){
 float u=x-ax-.5f,v=z-az-.5f;
 if(u<0||u>=PISTE_SIDE-1||v<0||v>=PISTE_SIDE-1)return 0;
 float contact=0;
 if(d<23){
   float s=2*(x-ax)-PISTE_SIDE*.5f-.5f,t=2*(z-az)-PISTE_SIDE*.5f-.5f;
   if(s>=0&&s<PISTE_SIDE-1&&t>=0&&t<PISTE_SIDE-1){
     int a=(int)s,b=(int)t;
     contact=texel(combs,PISTE_SIDE*4,4*(a+b*PISTE_SIDE)+3,s-a,t-b)*(1-smooth((d-15)/8));
   }
 }
 int i=(int)u,j=(int)v,k=4*(i+j*PISTE_SIDE);
 float wx=u-i,wz=v-j;
 float strength=texel(combs,PISTE_SIDE*4,k+2,wx,wz);
 if(strength<.01f)return -contact;
 float a=(65280.f*texel(combs,PISTE_SIDE*4,k,wx,wz)+255.f*texel(combs,PISTE_SIDE*4,k+1,wx,wz)-32768.f)/512;
 float cycles=a*15;
 float seam=a*.2222f;
 float wear=smooth((noise(x*.257f,z*.257f)+.342f*(day.passages-1)-.447f)/.365f);
 float width=sat(1.17f-23.f*footprint)*(1-.9f*wear);
 float pattern=(.25f-ABS(cycles-__builtin_roundf(cycles)))*.15f*width-.024f*sat(1-ABS(seam-__builtin_roundf(seam))*36);
 float line=(a+4.5f*noise(x*.059f,z*.046f))/6.777f;
 float drift=ABS(ABS(line-__builtin_roundf(line))*6.777f-.159f);
 float tracks=.045f*sat(1-drift*11);
 if(day.passages>.6f){
   float sweep=noise(z*.078f,x*.062f);
   float turn=(a+8.45f*sweep)/8.1f;
   float arc=ABS(turn-__builtin_roundf(turn))*8.1f;
   tracks+=.026f*sat(1-ABS(arc-.207f)*14)+wear*(.016f*sat(1-arc*1.6f)-.025f*sat(1-ABS(arc-.634f)*6));
 }
 pattern-=tracks*day.passages*sat((36.f-d)/22.f)*sat(1.19f-footprint*4);
 pattern+=snowMarks(x,z,d,footprint);
 return pattern*strength*sat((54.f-d)/33.f)-contact;
}
EXPORT(landscape) void landscape(float cy,int prepared,float ax,float az){
 float il=1/lens;
 for(int j=0;j<H;j++){
   float sy=(H*.5f-j)*il, xx=sy*view[1]-view[2], zz=sy*view[9]-view[10],yy=sy*view[5]-view[6];
   for(int i=0;i<W;i++){
     int p=j*W+i;
     if(depth[p]<.000032f)continue;
     float d=1.f/depth[p],sx=(i-W*.5f)*il;
     float x=px+d*(xx+sx*view[0]),z=pz+d*(zz+sx*view[8]);
     float extent=MAX(ABS(x),ABS(z));
     if(extent>16382.f)continue;
     float y=cy+d*(yy+sx*view[4]);
     float dist=d*SQRT(1+sx*sx+sy*sy);
     float f=smooth((dist-47.f)/222.f)*smooth((16382.f-extent)/2560.f)*.936f;
     float grit=(noise(x*.46f+z*.073f,z*.69f+y*.13f)-.5f);
     u32 old=image[p];
     RGB a=color((old&255)/255.f,((old>>8)&255)/255.f,((old>>16)&255)/255.f);
     if(f>.001f){
       RGB lit=shade(x,y,z,0,0,MAX(624,dist));
       a=blend(a,distanceColor(lit,dist,y,x,z),f);
     }
     float k=1+grit*.052f*(1.f-smooth((dist-122)/1460));
     if(style==1 && dist<115){
       float sx=x+.062f*y,sz=z+.119f*y;
       float step=d*il;
       float sampleWidth=step;
       if(j+1<H && i+1<W && depth[p+W]>0 && depth[p+1]>0){
         float w=ABS(d-1.f/depth[p+W])+ABS(d-1.f/depth[p+1]);
         sampleWidth+=.27f*MIN(step*20,w);
       }
       k+=snowGrain(.799f*sx-.602f*sz,.602f*sx+.799f*sz,.137f,sampleWidth)*.66f*sat((115-dist)/96);
       if(dist<21)k+=snowGrain(sx,sz,.584f,sampleWidth)*.59f*sat((21-dist)/16);
       if(prepared&&dist<54)k+=groom(x,z,dist,ax,az,sampleWidth);
     }else if(dist<98)k+=(noise(x*5,z*5)-.5f)*.037f;
     image[p]=pack(a.r*k,a.g*k,a.b*k);
   }
 }
}
EXPORT(prelight) void prelight(){
 const int total=(side+1)*(side+1);
 for(int i=0;i<total;i++){
    float *a=data+7*i;
    const float d=a[6]*range*.718f;
    RGB shade0=shade(a[0],a[1],a[2],a[3],a[4],d);
    a[3]=shade0.r;a[4]=shade0.g;a[6]=shade0.b;
 }
}
static inline void littriangle(int a,int b,int c){
 if(reject[a]&reject[b]&reject[c])return;
 if((reject[a]|reject[b]|reject[c])&16){
    triangle(v+a,v+b,v+c);return;
 }
 Node *p=screen+a,*q=screen+b,*r=screen+c;
 if((q->x-p->x)*(r->y-p->y)-(r->x-p->x)*(q->y-p->y)>0)return;
 raster(p,q,r);
}
EXPORT(tile) void tile(float step){
 int n=side+1;mesh=0;
 const float inv=1.f/(step*range);
 for(int i=0;i<n*n;i++){
   float *a=data+7*i;
   float x=a[0],z=a[2],dist=SQRT((px-x)*(px-x)+(pz-z)*(pz-z)+eye*eye);
   float y=a[1]+a[5]*smooth((dist*inv-.84f)/.155f);
   Node *point=v+i;
   viewCoords(point,x,y,z);point->h=y;
   RGB col=color(a[3],a[4],a[6]);
   if(dist>140)col=distanceColor(col,dist,y,x,z);
   point->r=sat(col.r);point->g=sat(col.g);point->b=sat(col.b);point->a=1;
   if(point->z<NEAR){reject[i]=16;continue;}
   screen[i]=project(*point);
   float u=screen[i].x,w=screen[i].y;
   reject[i]=(u<0)|((u>W)<<1)|((w<0)<<2)|((w>H)<<3);
 }
 for(int j=0;j<side;j++)for(int i=0;i<side;i++){
   int a=j*n+i;
   littriangle(a,a+n,a+1);littriangle(a+1,a+n,a+n+1);
 }
}
// Un mismo vértice suele pertenecer a seis caras. Reutilizar su proyección
// y sus planos de rechazo evita proyectarlo otra vez por cada triángulo.
static inline void drawMesh(int count,int indicesLength){
 u8 outside=31;
 for(int i=0;i<count;i++){
   const Node p=v[i];
   if(p.z<NEAR){reject[i]=16;outside&=16;continue;}
   Node q=project(p);screen[i]=q;markCell(i,&q);
   u8 flags=(q.x<0)|((q.x>W)<<1)|((q.y<0)<<2)|((q.y>H)<<3);
   outside&=flags;reject[i]=flags;
 }
 if(outside)return;
 for(int i=0;i<indicesLength;i+=3){
   int a=idx[i],b=idx[i+1],c=idx[i+2];
   if(reject[a]&reject[b]&reject[c])continue;
   if((reject[a]|reject[b]|reject[c])&16){
     triangle(v+a,v+b,v+c);continue;
   }
   if(!empty(a,b,c))raster(screen+a,screen+b,screen+c);
 }
}
// Los identificadores son los de Powder, Tracks, markerShadows y markers.
// En marcha, los cristales de una misma estela comparten una única luz.
EXPORT(objects) void objects(int count,int indicesLength,int blend,int effect){
 mesh=blend?2:1;
 RGB tint=color(1,1,1);
 if((effect==1||effect==2)&&count){
   float open=directAt(data[0],data[2]);
   tint=effect==1?lightColor(1.34f,.78f*open,.83f):lightColor(1.04f,(.24f+.77f*day.sun.y)*open,0);
 }
 for(int i=0;i<count;i++){
   float *a=data+7*i;Node *p=v+i;
   viewCoords(p,a[0],a[1],a[2]);p->h=a[1];
   p->r=a[3];p->g=a[4];p->b=a[5];p->a=a[6];
   if(!effect||p->z<=0)continue;
   if(effect==3){
     if(p->z<220)p->a*=directAt(a[0],a[2]);
     else p->a=0;
     continue;
   }
   if(effect==4){
     if(p->z>205)continue;
     float sun=directAt(a[0],a[2]);
     tint=lightColor(1.12f,.49f*sun,1);
   }
   p->r*=tint.r;p->g*=tint.g;p->b*=tint.b;
 }
 drawMesh(count,indicesLength);
}
EXPORT(shadowStart) void shadowStart(int size,float x,float y,float z,float width,int moving){
 movingLight=moving;
 if(moving)for(int i=0;i<SUN_GRID*SUN_GRID;i++)sunMask[i]=0;
 span=size;
 texels=span/width;
 sunX=span*.5f-__builtin_roundf((x+day.project.x*y)*texels);
 sunZ=span*.5f-__builtin_roundf((z+day.project.y*y)*texels);
 for(int i=0;i<span*span;i++)sunDepth[i]=0;
}
static void castShadow(Node a,Node b,Node c){
 float bx=b.x-a.x,cx=c.x-a.x,by=b.y-a.y,cy=c.y-a.y;
 float det=bx*cy-cx*by;
 if(ABS(det)<.01f)return;
 int y0=(int)MAX(0,__builtin_ceilf(MIN(a.y,MIN(b.y,c.y))));
 int y1=(int)MIN(span-1,__builtin_floorf(MAX(a.y,MAX(b.y,c.y))));
 float x0=MAX(0,__builtin_ceilf(MIN(a.x,MIN(b.x,c.x))));
 float x1=MIN(span-1,__builtin_floorf(MAX(a.x,MAX(b.x,c.x))));
 if(y0>y1||x0>x1)return;
 float inv=1.f/det,ux=cy*inv,vx=-by*inv,uy=-cx*inv,vy=bx*inv;
 for(int j=y0;j<=y1;j++){
   float du=(j-a.y)*uy,dv=(j-a.y)*vy;
   float l=x0,r=x1;
   edgeSpan(&l,&r,a.x,ux,du);
   edgeSpan(&l,&r,a.x,vx,dv);
   edgeSpan(&l,&r,a.x,-ux-vx,1-du-dv);
   if(l>r)continue;
   for(int i=(int)__builtin_ceilf(l);i<=(int)r;i++){
     float x=i-a.x,u=x*ux+du,w=x*vx+dv;
     float h=a.z+u*(b.z-a.z)+w*(c.z-a.z);
     int k=j*span+i;
     if(h<=sunDepth[k])continue;
     if(a.a<0){
       int tx=(int)(a.r+u*(b.r-a.r)+w*(c.r-a.r)),ty=(int)(a.g+u*(b.g-a.g)+w*(c.g-a.g));
       if((u32)tx>=2048u||(u32)ty>=2048u||designs[ty*2048+tx]<0x78000000u)continue;
     }
     sunDepth[k]=h;
     if(movingLight)sunMask[(1+(j>>3))*SUN_GRID+1+(i>>3)]=1;
   }
 }
}
EXPORT(shadowMesh) void shadowMesh(int count,int indicesLength,int records){
 for(int j=0;j<records;j++){
   float *k=placement+12*j;
   if(k[10]>136*.000173f)continue;
   u8 outside=15;
   for(int i=0;i<count;i++){
     float *a=data+7*i;
     float y=k[1]+a[1]*k[8]+a[2]*k[9];
     float back=k[11]!=0?a[1]*k[11]+a[2]*k[8]:a[2];
     float u=sunX+(k[0]+a[0]*k[4]+back*k[6]+day.project.x*y)*texels;
     float t=sunZ+(k[2]+a[0]*k[5]+back*k[7]+day.project.y*y)*texels;
     screen[i]=(Node){u,t,y,a[3],a[4],0,a[6],0};
     u8 flags=(u<0)|((u>span)<<1)|((t<0)<<2)|((t>span)<<3);
     outside&=flags;reject[i]=flags;
   }
   if(outside)continue;
   for(int i=0;i<indicesLength;i+=3){
     int a=idx[i],b=idx[i+1],c=idx[i+2];
     if(reject[a]&reject[b]&reject[c])continue;
     castShadow(screen[a],screen[b],screen[c]);
   }
 }
}
// Las oclusiones de los objetos sólo se aplican sobre el terreno, antes de
// dibujar las propias mallas. Comparamos cuatro muestras y suavizamos el borde.
static inline void applyShade(float cy,int phase){
 float il=1/lens;
 int strip=0;
 for(int j=0;j<H;j++){
   float sy=(H*.5f-j)*il, xx=sy*view[1]-view[2], zz=sy*view[9]-view[10],yy=sy*view[5]-view[6];
   for(int off=0;off<W;off+=16,strip++){
    Footprint box={255,0,255,0};
    if(phase==2){
     box=area[strip];
     if(!box.right)continue;
     int top=box.top*SUN_GRID,bottom=box.bottom*SUN_GRID;
     if(sunMask[bottom+box.right]+sunMask[top+box.left]==sunMask[top+box.right]+sunMask[bottom+box.left])continue;
    }
    int last=(off+16<W?off+16:W);
    for(int i=off;i<last;i++){
     int p=j*W+i;
     if(depth[p]<.005f)continue;
     float d=1.f/depth[p],sx=(i-W*.5f)*il;
     float h=cy+d*(yy+sx*view[4]);
     float u=sunX+(px+d*(xx+sx*view[0])+day.project.x*h)*texels;
     float v=sunZ+(pz+d*(zz+sx*view[8])+day.project.y*h)*texels;
     float edge=MIN(MIN(u,v),span-1-MAX(u,v));
     if(edge<=0)continue;
     int a=(int)u,b=(int)v,k=a+b*span;
     if(phase==1){
       int x0=a>>3,x1=((a+1)>>3)+1,y0=b>>3,y1=((b+1)>>3)+1;
       if(x0<box.left)box.left=x0;
       if(x1>box.right)box.right=x1;
       if(y0<box.top)box.top=y0;
       if(y1>box.bottom)box.bottom=y1;
     }
     float limit=h+.047f;
     float f=mix(mix(sunDepth[k]>limit,sunDepth[k+1]>limit,u-a),
                  mix(sunDepth[k+span]>limit,sunDepth[k+span+1]>limit,u-a),v-b);
     if(f<=0)continue;
     float solar=directAt(px+d*(xx+sx*view[0]),pz+d*(zz+sx*view[8]));
     f*=smooth(edge*12/span)*mix(.13f+.87f*solar,.345f,day.cloudy);
     u32 old=image[p];
     image[p]=pack((old&255)*(1-.346f*f)/255.f,((old>>8)&255)*(1-.282f*f)/255.f,((old>>16)&255)*(1-.198f*f)/255.f);
    }
    if(phase==1)area[strip]=box;
   }
 }
}
EXPORT(shadowApply) void shadowApply(float cy,int phase){
 if(((W+15)>>4)*H>SHADOW_STRIPS)phase=0;
 if(phase==2){
   for(int y=1;y<SUN_GRID;y++){
     int sum=0;
     for(int x=1;x<SUN_GRID;x++){
       int i=y*SUN_GRID+x;
       sum+=sunMask[i];
       sunMask[i]=sum+sunMask[i-SUN_GRID];
     }
   }
   applyShade(cy,2);
 }else if(phase==1)applyShade(cy,1);
 else applyShade(cy,0);
}
// Misma instancia que en mallas.js. Las tres filas contienen traslación,
// orientación, escala, diferencia de altura en Z y neblina atmosférica.
EXPORT(visibility) float visibility(float x,float z){return directAt(x,z);}
EXPORT(instances) void instances(int count,int indicesLength,int records,int snowy,int dressed){
 mesh=1;
 for(int j=0;j<records;j++){
   float *k=placement+12*j;
   float mist=MIN(.7f,k[10]*day.mist),l=k[3]*(1-mist);
   mesh=(!dressed && !playing && k[10]<126*.000173f)?3:1;
   RGB ambient=color(1,1,1);
   if(!dressed && (data[6]<0||mesh!=3)){
     float open=directAt(k[0],k[2]);
     ambient=lightColor(1.05f,.455f*open+.041f,.87f);
     if(data[6]<0)printGain=ambient;
   }
   for(int i=0;i<count;i++){
     float *a=data+7*i;Node *p=v+i;
     float back=k[11]!=0?a[1]*k[11]+a[2]*k[8]:a[2];
     float x=k[0]+a[0]*k[4]+back*k[6];
     float y=k[1]+a[1]*k[8]+a[2]*k[9];
     float z=k[2]+a[0]*k[5]+back*k[7];
     viewCoords(p,x,y,z);
     if(a[6]<0){
       p->r=a[3];p->g=a[4];p->b=mist;p->a=a[6];p->h=k[3]*a[5];
       continue;
     }
     // En el esquiador articulado el canal restante es la opacidad. Su
     // equipo ya está iluminado y no recibe la capa de nieve del tejado.
     if(dressed){
       p->r=l*a[3]+mist*day.haze.r;p->g=l*a[4]+mist*day.haze.g;p->b=l*a[5]+mist*day.haze.b;
       p->a=1;p->h=0;continue;
     }
     float t=(a[6]-2.f*(int)(a[6]*.5f))*snowy;
     p->r=l*mix(a[3],.967f,t)*ambient.r+mist*day.haze.r;
     p->g=l*mix(a[4],.991f,t)*ambient.g+mist*day.haze.g;
     p->b=l*mix(a[5],1.f,t)*ambient.b+mist*day.haze.b;
     p->a=1;p->h=(int)(a[6]*.5f);
   }
   drawMesh(count,indicesLength);
 }
}

// El modo sin GPU conserva referencias de escala y velocidad junto al suelo.
// El campo se construye una vez por pista. Cada canal mide la distancia
// lateral con signo en unidades de 1/512 m respecto de una polilínea.
#define FIELD_MAX 1400000
static short piste[FIELD_MAX], guide[FIELD_MAX];
static u8 bankWidth[FIELD_MAX];
static u32 silhouetteBuffer[512*512];
#define shadow ((u8*)silhouetteBuffer)
static int cols,rows;
static float ox,oz;
EXPORT(silhouette) u8* silhouette(){return shadow;}
// Coordenadas u y v ya proyectadas en las dos primeras filas de data.
// Usar la misma regla de relleno semiabierto que la máscara de referencia.
// Los dos lados de una costura comparten el último píxel sin huecos.
static inline void coverEdge(int side,int i,int j,int y,int end,double x,double top,double m) {
 if (end<=y) return;
 const float *u=data,*v=data+VERTICES;
 double n=((double)u[j]-u[i])/((double)v[j]-v[i]);
 for(;y<end;y++){
   double a=x+(y-top)*m,b=u[i]+((double)y-v[i])*n;
   int left=(int)__builtin_ceil(a<b?a:b);
   int right=(int)__builtin_ceil(a>b?a:b);
   if(left<0)left=0;
   if(right>side)right=side;
   for(int k=left;k<right;k++)silhouetteBuffer[y*side+k]=0xffffffffu;
 }
}
EXPORT(shadowFaces) void shadowFaces(int side,int count){
 const float *u=data,*v=data+VERTICES;
 if((side!=256 && side!=512)||count>VERTICES*7)return;
 for(int i=0;i+2<count;i+=3){
   int a=idx[i],b=idx[i+1],c=idx[i+2];
   if((a|b|c)>=VERTICES)continue;
   int ya=(int)__builtin_ceilf(v[a]),yb=(int)__builtin_ceilf(v[b]),yc=(int)__builtin_ceilf(v[c]);
   if(ya==yb && yb==yc)continue;
   if(v[a]>v[b]){int k=a;a=b;b=k;}
   if(v[b]>v[c]){int k=b;b=c;c=k;}
   if(v[a]>v[b]){int k=a;a=b;b=k;}
   int lo=(int)__builtin_ceilf(v[a]),hi=(int)__builtin_ceilf(v[c]);
   if(lo<0)lo=0;
   if(hi>side)hi=side;
   if(hi<=lo)continue;
   int mid=(int)__builtin_ceilf(v[b]);
   if(mid<lo)mid=lo;
   if(mid>hi)mid=hi;
   const double slope=((double)u[c]-u[a])/((double)v[c]-v[a]);
   coverEdge(side,a,b,lo,mid,u[a],v[a],slope);
   coverEdge(side,b,c,mid,hi,u[a],v[a],slope);
 }
}
EXPORT(shadowReduce) void shadowReduce(){
 u32* row=silhouetteBuffer;
 u32* dest=row;
 for(int y=0;y<256;y+=2,row+=512)
   for(int x=0;x<256;x+=2){
     unsigned n=(row[x]&1)+(row[x+1]&1)+(row[x+256]&1)+(row[x+257]&1);
     *dest++=(n==4?255u:n*64u)<<24;
   }
}
EXPORT(field) int field(float x,float z,int w,int h,int count,int ideal){
 if(w<2||h<2||w>FIELD_MAX/h||count>VERTICES)return 0;
 cols=w; rows=h; ox=x; oz=z;
 short *dst=ideal?guide:piste;
 for(int k=0;k<w*h;k++){
   dst[k]=30000;
   if(!ideal)bankWidth[k]=170;
 }
 int pad=ideal?7:26;
 for(int k=1;k<count;k++){
   // Una semianchura negativa separa dos trazados de la ventana.
   if(data[4*k-2]<0.f||data[4*k+2]<0.f)continue;
   float ax=data[4*k-4]-x,az=data[4*k-3]-z;
   float bx=data[4*k]-x,bz=data[4*k+1]-z;
   float dx=bx-ax,dz=bz-az,len=dx*dx+dz*dz;
   if(len<.000001f)continue;
   float inv=1/len;
   int x0=MAX(0,MIN(ax,bx)-pad),x1=MIN(w,MAX(ax,bx)+pad+1);
   int z0=MAX(0,MIN(az,bz)-pad),z1=MIN(h,MAX(az,bz)+pad+1);
   for(int j=z0;j<z1;j++)for(int i=x0;i<x1;i++){
     float u=i-ax,v=j-az;
     float along=(dx*u+dz*v)*inv;
     if(ideal&&((k==1&&along<0)||(k==count-1&&along>1)))continue;
     float t=sat(along);
     float du=u-t*dx,dv=v-t*dz;
     float d=SQRT(du*du+dv*dv)*512;
     if(!ideal&&((k==1&&along<0)||(k==count-1&&along>1)))
       d=ABS(dx*v-dz*u)*SQRT(inv)*512;
     int idx=j*w+i;
     if(d<ABS((float)dst[idx])){
       int right=dx*v>dz*u;
       dst[idx]=(short)(right?d:-d);
       if(!ideal){
         int side=4*k+2+right;
         bankWidth[idx]=(u8)(sat(mix(data[side-4],data[side],t)/24.f)*255.f+.5f);
       }
     }
   }
 }
 return 1;
}
static inline float gridAt(const short *a,int k,float fx,float fy){
 return mix(mix(a[k],a[k+1],fx),mix(a[k+cols],a[k+cols+1],fx),fy)*(1.f/512.f);
}
// A partir del búfer de profundidad, volver a metros del mundo. La textura
// queda fija en la montaña al girar o saltar y no se dibuja sobre el avatar.
EXPORT(snowPass) void snowPass(float cy,float rx,float ry,float rz,float dim,int line,int kind,int step,int width){
 if(!cols||width<2||width>512)return;
 float il=1/lens;
 float open=mix(.14f+.86f*directAt(rx,rz),.31f,day.cloudy);
 for(int j=0;j<H;j+=step){
   float sy=(H*.5f-j)*il, xx=sy*view[1]-view[2], zz=sy*view[9]-view[10],yy=sy*view[5]-view[6];
   for(int i=0;i<W;i+=step){
     int p=j*W+i;
     if(depth[p]<(line?.005f:.02632f))continue;
     float d=1.f/depth[p],sx=(i-W*.5f)*il;
     float x=px+d*(xx+sx*view[0]),z=pz+d*(zz+sx*view[8]);
     float m=x-ox,n=z-oz;
     if(m<0||m>=cols-1||n<0||n>=rows-1)continue;
     int u=(int)m,v=(int)n,k=v*cols+u;
     float fx=m-u,fy=n-v;
     u32 old=image[p];
     float red=old&255,green=(old>>8)&255,blue=(old>>16)&255;
     if(d<38){
       float across=gridAt(piste,k,fx,fy),a=ABS(across);
       float edge=24.f/255.f*mix(mix(bankWidth[k],bankWidth[k+1],fx),
                      mix(bankWidth[k+cols],bankWidth[k+cols+1],fx),fy);
       float fade=sat((38-d)*.0357f);
       float grain=(rng((int)__builtin_floorf(x*17),(int)__builtin_floorf(z*17))-.5f)*7;
       if(playing && d<24)grain+=snowGrain(x,z,.328f,step*d*il)*147.f*sat((24-d)/17.f);
       float tone=grain*fade;
       if(playing && d<32)tone+=255.f*snowMarks(x,z,d,step*d*il)*sat((edge-a)*.25f);
       if(kind>0){
         tone+=fade*(noise(x*1.35f,z*2.15f)*27-7);
       }else{
         float cycles=a*15;
         float rib=ABS(cycles-__builtin_roundf(cycles));
         float seam=a*.2222f;
         float smoothness=sat(1.f-22*step*d*il);
         float pattern=(.25f-rib)*33*smoothness-6*sat(1-ABS(seam-__builtin_roundf(seam))*36);
         tone+=pattern*sat((edge-a)*.3f)*fade*(kind==0?1:.45f);
         if(kind<0){
           red-=10*fade;green-=3*fade;blue+=7*fade;
         }
       }
       tone-=10*sat(1-ABS(a-edge+.65f))*fade;
       red+=tone;green+=tone;blue+=tone;
     }
     if(line){
       if(d>=38 && ABS((float)guide[k])>1130)continue;
       float a=ABS(gridAt(guide,k,fx,fy));
       if(d>=38 && a>1.3f)continue;
       float blend=.46f*sat((d-3)*.10f)*sat((.25f+.003f*d-a)*lens/d+.5f)*sat((200-d)*.02f);
       red=mix(red,31,blend);green=mix(green,113,blend);blue=mix(blue,210,blend);
     }
     float dx=x-rx,dz=z-rz;
     if(ABS(dx)<10 && ABS(dz)<10){
       float h=cy-ry+d*(yy+sx*view[4]);
       float ax=(.5f+(dx+day.project.x*(h-.89f))*day.project.z)*width-.5f;
       float az=(.5f+(dz+day.project.y*(h-.89f))*day.project.z)*width-.5f;
       if(ax>0&&ax<width-1&&az>0&&az<width-1){
         int ix=(int)ax,iz=(int)az;
         int b=4*(ix+iz*width)+3,c=b+width*4;
         float opacity=mix(mix(shadow[b],shadow[b+4],ax-ix),mix(shadow[c],shadow[c+4],ax-ix),az-iz);
         opacity*=open;
         float ao=1-dim*.124f*sat(1-dx*dx-dz*dz);
         red*=ao*(1-dim*opacity*.00128f);
         green*=ao*(1-dim*opacity*.00108f);
         blue*=ao*(1-dim*opacity*.00082f);
       }
     }
     u32 result=pack(red*(1.f/255.f),green*(1.f/255.f),blue*(1.f/255.f));
     image[p]=result;
     // Sólo la capa de detalle cambia de resolución. El esquiador, los
     // jalones, los surcos y el búfer de profundidad conservan cada píxel.
     if(step>1){
       int x1=MIN(i+step,W),y1=MIN(j+step,H);
       for(int t=j;t<y1;t++)for(int l=i;l<x1;l++){
         int q=t*W+l;
         if(ABS(depth[q]-depth[p])<step*il*1.35f)image[q]=result;
       }
     }
   }
 }
}
