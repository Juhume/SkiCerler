import { poseShader } from './articulacion.js';
import { reflection, equipment } from './acabados.js';
import { casting, fabric, stout } from './banderas.js';
import { billow, overhead, printing } from './arco.js';
import {
  CustomBlending,
  DepthTexture,
  DoubleSide,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  OrthographicCamera,
  RedFormat,
  Scene,
  ShaderMaterial,
  SrcColorFactor,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
} from 'three';

// Compartir referencias para que un cambio de hora o de resolución no deje
// ningún programa con un atlas o una dirección de luz anteriores.
export function lightUniforms(u) {
  const keys = [
    'sun',
    'sunlight',
    'skylight',
    'haze',
    'glow',
    'mist',
    'dome',
    'cloudiness',
    'windTime',
    'film',
    'lightChannel',
    'detailLevel',
    'winter',
    'grain',
    'timberMap',
    'wallMap',
    'barkMap',
    'rockMap',
    'snowMap',
    'sceneryDepth',
    'shadeVP',
    'hasShade',
    'shadePixel',
    'atlas',
    'lightSize',
    'solarMap',
    'bodyDepth',
    'bodyVP',
    'bodyPixel',
    'hasBody',
    'nearbyHeight',
    'distantHeight',
    'coverMap',
  ];
  return Object.fromEntries(keys.map((k) => [k, u[k]]));
}

// Cada cuerpo tiene sus propias transformaciones. La cámara de luz y
// la de la escena leen los mismos índices y la misma postura.
export function articulatedShadow(rig) {
  const mat = new ShaderMaterial({
    uniforms: rig.uniforms,
    vertexShader:
      poseShader + 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(articulated(),1.); }',
    fragmentShader: 'void main(){gl_FragColor=vec4(1.);}',
    colorWrite: false,
    side: DoubleSide,
  });
  mat.allowOverride = false;
  return mat;
}

// Segundo frustum de 4,6 m, centrado en el esquiador. Un mapa de toda la
// estación con el mismo paso que un bastón no cabría en un teléfono.
export class CharacterShadows {
  constructor(render) {
    this.render = render;
    this.scene = new Scene();
    this.cam = new OrthographicCamera(-2.3, 2.3, 2.3, -2.3, 0.02, 48);
    this.center = new Vector3();
    this.lastSun = new Vector3();
    Object.assign(render.u, {
      bodyDepth: { value: null },
      bodyVP: { value: new Matrix4() },
      hasBody: { value: false },
      bodyPixel: { value: 1 / 512 },
    });
  }
  prepare(body) {
    const material = body.rigging
      ? (body.rigging.shadow ??= articulatedShadow(body.rigging))
      : (this.simpleMaterial ??= new ShaderMaterial({
          vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
          fragmentShader: 'void main(){gl_FragColor=vec4(1.);}',
          colorWrite: false,
          side: DoubleSide,
        }));
    if (!this.mesh) {
      this.mesh = new Mesh(body.geo, material);
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    } else {
      this.mesh.material = material;
      this.mesh.geometry = body.geo;
    }
  }
  draw(body, focus = null, span = 4.6) {
    const { gpu, u, compact } = this.render;
    u.hasBody.value = !!body;
    if (!body) return;
    const size = u.detailLevel.value > 1 ? 1024 : focus ? 768 : compact || !u.detailLevel.value ? 384 : 512;
    if (!this.target || this.target.width !== size) {
      this.target?.dispose();
      const depth = new DepthTexture(size, size);
      depth.minFilter = depth.magFilter = LinearFilter;
      depth.compareFunction = LessEqualCompare;
      this.target = new WebGLRenderTarget(size, size, { format: RedFormat, depthTexture: depth });
      u.bodyDepth.value = depth;
      u.bodyPixel.value = 1 / size;
      this.lastBody = null;
    }
    // Orbitar o tomar varias muestras de una foto no cambia la postura.
    // La versión del lote cambia en cuanto vuelve a moverse el deportista.
    if (this.lastBody === body && this.version === body.stream.version && this.lastSun.equals(u.sun.value))
      return;
    if (this.mesh?.geometry !== body.geo) this.prepare(body);
    const c = this.cam,
      target = this.center.setFromMatrixPosition(body.transform);
    if (!u.descent.value) u.rider.value.set(target.x, target.z, target.y, 1);
    for (let i = 0; i < 2; i++) {
      const tail = body.tails[i],
        tip = body.tips[i];
      (i ? u.bootB : u.bootA).value.set(tail.x, tail.z, tip.x, tip.z);
    }
    if (focus) {
      // Encuadrar el producto en vez de perder la sombra de las hebillas
      // por cubrir los 4,6 m de todo el personaje al abrir el probador.
      target.set(...focus);
      c.right=c.top=span*.5;
      c.left=c.bottom=-c.right;
      c.near=12-span;
      c.far=12+span;
      c.updateProjectionMatrix();
      u.shadowSpan.value=span;
    } else target.y += 0.77;
    c.position.copy(target).addScaledVector(u.sun.value, 12);
    c.lookAt(target);
    c.updateMatrixWorld(true);
    u.bodyVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const last = gpu.getRenderTarget();
    const { start, count } = body.geo.drawRange;
    try {
      // El sol siempre ve el cuerpo completo, también desde el casco.
      if (start) body.geo.setDrawRange(0, body.j);
      this.lastBody = null;
      gpu.setRenderTarget(this.target);
      gpu.clear(false, true, false);
      gpu.render(this.scene, c);
      this.lastBody = body;
      this.version = body.stream.version;
      this.lastSun.copy(u.sun.value);
    } finally {
      gpu.setRenderTarget(last);
      if (start) body.geo.setDrawRange(start, count);
    }
  }
}

export const solar = `
uniform vec3 sun,skylight,sunlight,glow,haze,lightChannel;
uniform float cloudiness,mist,windTime;
#ifdef PISTE_DETAIL
const float detailLevel=PISTE_DETAIL,winter=1.;
#else
uniform float detailLevel,winter;
#endif
uniform sampler2D dome;
uniform sampler2D grain;
const float TAU=6.28318530718;
vec2 skyUV(vec3 ray){
  return vec2(.5+atan(ray.x,-ray.z)/TAU,clamp(1.-ray.y,.001,.999));
}
vec3 skySample(vec3 ray,float lod){
  return textureLod(dome,skyUV(ray),lod).rgb;
}
// Capa de cúmulos en metros de la estación. Tanto los materiales como el
// cielo consultan el mismo campo advectado. No se gasta otro muestreador
// en el programa del suelo (debe caber en 16 unidades de textura).
vec2 cloudPoint(vec2 xz){
  return xz-vec2(4.7,-1.7)*windTime;
}
float humidity(vec2 p){
  vec2 uv=p/vec2(2030.,1520.)+vec2(48.37,169.21);
  float large=textureLod(grain,uv/256.,0.).r;
  float small=textureLod(grain,(uv*2.35+11.57)/256.,0.).r;
  return .72*large+.28*small;
}
float cloudSun(vec3 p){
  if(cloudiness>.5 || detailLevel<.5 || p.y>=5340.)return 1.;
  vec2 q=cloudPoint(p.xz+sun.xz*((4380.-p.y)/sun.y));
  float misty=humidity(q);
  return 1.-.66*smoothstep(.578,.83,misty);
}
// Exposición común. Con destino de coma flotante se guarda la raíz de la
// radiancia sin recortar y la película se revela al final, en contacto.glsl.
// En 8 bits se comprimen aquí las altas luces para conservar las estrías.
uniform float film;
vec3 expose(vec3 radiance){
  vec3 c=sqrt(max(radiance,vec3(0.)));
  vec3 h=max(c-.843,vec3(0.));
  return mix(min(c,vec3(.843))+.157*(1.-exp(-h*6.36943)),c,film);
}
vec3 emit(vec3 c){return clamp(c,0.,mix(1.,9.,film));}
float square(float x){return x*x;}
float fifth(float x){return x*x*x*x*x;}
vec3 airTint(vec3 ray){
  float toward=max(.0,dot(ray,sun));
  float warm=toward*toward*toward;
  return mix(haze,glow,.87*warm);
}
`;

export const sunMap =
  solar +
  `
uniform highp sampler2DShadow sceneryDepth,bodyDepth;
uniform mat4 shadeVP,bodyVP;
uniform bool hasShade,hasBody;
uniform float shadePixel,bodyPixel;
uniform sampler2D atlas,solarMap;
uniform float lightSize;
vec3 normalMap(vec2 local){
  return texture2D(atlas,local*((lightSize-1.)/(lightSize*8192.))+.5).rgb;
}
float directAt(vec2 local){
  return dot(texture2D(solarMap,local/(2049.*4.)+.5).rgb,lightChannel);
}
// La luz de la nieve, con el sol y el cielo por separado. La usan el suelo y
// las sombras de las puertas: al quitar el mismo sol, las dos se oscurecen
// igual que la del esquiador, también si cambia el tono de la nieve.
vec3 snowPassing(float lit){
  return mix(vec3(lit),pow(vec3(clamp(lit,0.,1.)),vec3(1.16,1.,.80)),1.-cloudiness);
}
vec3 snowDiffuse(vec3 n,float level){
  vec3 wrap=vec3(.034,.066,.118);
  vec3 scatter=pow(clamp((dot(n,sun)+wrap)/(1.+wrap),0.,1.),vec3(1.05));
  return mix(scatter,vec3(.46+.32*level),cloudiness);
}
vec3 snowFill(vec3 n,float level,float ao,float grazing){
  float open=(.577+.423*n.y)*(.245+.816*ao);
  vec3 fill=skylight*open+vec3(.079,.074,.061)*(1.-level)*ao;
  // Luz rebotada de la ladera vecina y ligera transmisión a contraluz.
  return fill+vec3(.012,.018,.024)*(.5+.5*n.z)+vec3(.013,.025,.041)*grazing;
}
// Filtrado por comparación en hardware. Las cuatro posiciones giradas
// cubren 16 muestras y atenúan el escalón de un solo texel en las diagonales.
float penumbra(highp sampler2DShadow map,vec3 loc,float pixel){
  if(detailLevel<.5)return 1.-texture(map,loc);
  vec3 tap=vec3(.685*pixel,.347*pixel,0.);
  vec3 alt=vec3(-tap.y,tap.x,0.);
  return 1.-.25*(texture(map,loc-tap)+texture(map,loc+tap)+texture(map,loc-alt)+texture(map,loc+alt));
}
float stationShade(vec3 point,float bias){
  if(!hasShade)return 0.;
  vec3 loc=(shadeVP*vec4(point,1.)).xyz*.5+.5;
  float border=max(abs(loc.x-.5),abs(loc.y-.5));
  if(border>.497 || loc.z>1. || loc.z<0.)return 0.;
  loc.z-=bias;
  return penumbra(sceneryDepth,loc,shadePixel)*(1.-smoothstep(.41,.498,border));
}
float bodyShade(vec3 p,float bias){
  if(!hasBody)return 0.;
  vec3 q=(bodyVP*vec4(p,1.)).xyz*.5+.5;
  if(max(abs(q.x-.5),abs(q.y-.5))>.498 || q.z<0. || q.z>1.)return 0.;
  q.z-=bias;
  return penumbra(bodyDepth,q,bodyPixel)*(1.-smoothstep(.81,1.,q.z));
}
`;

export const receiveSun =
  sunMap +
  `
varying vec3 siteWorld;
#ifdef STUDIO
uniform float shadowSpan;
#endif
vec3 geometricNormal(){
    // Derivar posiciones relativas al ojo para retener precisión milimétrica.
    vec3 slope=cross(dFdx(siteWorld),dFdy(siteWorld));
    return slope*inversesqrt(max(dot(slope,slope),1e-16));
}
float siteLight(vec3 p,vec3 n,float cosine) {
    #ifdef STUDIO
      return 1.-.81*bodyShade(p+n*shadowSpan*bodyPixel*.79,bodyPixel*(.11+.32*(1.-abs(cosine))));
    #else
    float bias=.000073+shadePixel*(.046+.264*(1.-abs(cosine)));
    float coarse=stationShade(p+n*.021,bias);
    float close=bodyShade(p+n*.0034,.00005+bodyPixel*.146*(1.-abs(cosine)));
    return directAt(p.xz-.25)*cloudSun(p)*(1.-max(coarse,close));
    #endif
}
// Sol que llega a este punto, para los brillos que se suman después.
float sunny;
// through: parte de la luz que atraviesa la pieza hasta la cara en sombra.
vec3 daylight(vec3 base,vec3 n,float through,float directional){
    vec3 p=siteWorld+cameraPosition;
    float d=length(siteWorld);
    float facing=dot(n,sun);
    float lit=sunny=siteLight(p,n,facing);
    float ao=normalMap(p.xz-.25).b;
    vec3 indirect=skylight*(.8+.16*n.y)+vec3(.117,.109,.094)*(.95-.64*n.y);
    indirect*=.692+.385*ao;
    float penumbra=mix(max(.0,facing)+through*max(.0,-facing),.42,cloudiness);
    vec3 key=sunlight*lit*(.12+.92*penumbra);
    vec3 gain=(indirect+key)*mix(1.26,1.07,directional);
    vec3 col=expose(base*base*gain);
    return mix(col,airTint(siteWorld/max(.01,d)),smoothstep(80.,2900.,d)*.5);
}
`;

// signs: la textura de los rótulos y dónde está en ella el de la meta.
export function lightSkier(mesh, uniforms, detailed = false, rig = null, signs = null) {
  const mat = mesh.material;
  Object.assign(mat.uniforms, lightUniforms(uniforms));
  if (detailed) {
    mat.uniforms.loom = uniforms.loom;
    if(uniforms.shadowSpan) mat.uniforms.shadowSpan = uniforms.shadowSpan;
    if (rig) Object.assign(mat.uniforms, rig.uniforms, { screenPixel: uniforms.screenPixel });
    mat.vertexShader =
      (rig ? poseShader + '\n#define ARTICULATED\n' : '') +
      `
      uniform vec2 screenPixel;
      uniform float detailLevel;
      attribute vec4 paint,finish;
      attribute vec3 seam;
      centroid varying vec4 tone,fibre;
      varying vec3 siteWorld,pattern;
      void main(){
        tone=paint; fibre=finish; pattern=seam;
        vec3 p=position;
        #ifdef ARTICULATED
        if(segment>.5){
          mat4 joint=joints[int(segment)];
          p=rigOrigin+(joint*vec4(bent(joint),1.)).xyz;
          // Evitar huecos cuando la varilla ocupa menos de un píxel.
          // Sólo se ajusta su contorno en pantalla. El apoyo, la sombra
          // proyectada y el grosor en las fotos conservan la medida real.
          if(detailLevel<.5 && joint[0].w>.5 && position.y<-.12 && position.y>-1.14) {
            vec3 radius=mat3(joint)*vec3(position.x,0.,position.z);
            float z=-(viewMatrix*vec4(p,1.)).z;
            float limit=1.18*screenPixel.y*z/projectionMatrix[1].y;
            p+=radius*clamp(limit/max(.001,length(radius))-1.,0.,.83);
          }
          if(joint[0].w<0. && position.y > -joint[0].w)
            fibre.y-=dot(finish.xz,vec2(joint[1].w,joint[2].w));
          fibre.xyz=mat3(joint)*vec3(finish.x,fibre.y*joint[3].w,finish.z);
        }
        #endif
        siteWorld=p-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`;
    mat.fragmentShader = receiveSun + reflection + equipment;
    return;
  }
  // Quien baja, para no taparlo: pies y cabeza en pantalla, profundidad del
  // pecho y radio del cuerpo. Con el radio a cero no se aparta nada.
  mat.uniforms.subject = { value: new Vector4() };
  mat.uniforms.subjectTop = { value: new Vector3() };
  mat.uniforms.screenPixel = uniforms.screenPixel;
  // El rótulo de la meta y el viento de su pancarta (arco.js).
  mat.uniforms.signs = signs?.texture ?? { value: null };
  mat.uniforms.finishTile = { value: new Vector4(...(signs?.tile ?? [0, 0, 0, 0])) };
  mat.uniforms.billowing = { value: 0 };
  mat.uniforms.breeze = { value: 0 };
  mat.vertexShader = stout + billow + `
 varying vec4 tone;
 varying vec3 siteWorld,screen;
 varying vec3 thread,facing;
 attribute vec4 paint;
 attribute vec3 relief,weave;
 void main(){
   tone=paint;
   facing=relief;
   thread=weave;
   vec3 p=stout(position,relief,weave);
   if(weave.z>3.5&&weave.z<4.5)p=blown(p,relief,weave.xy,facing);
   siteWorld=p-cameraPosition;
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   screen=gl_Position.xyw;
 }`;
  // Solo las puertas usan esta rama. Lo que pasa rozando la cámara se
  // disuelve con un tramado fijo en pantalla: la lona no llena la imagen
  // al rozar la puerta con la vista de los ojos. Con una cámara exterior,
  // la lona que queda entre la cámara y el esquiador se aclara con el mismo
  // tramado dentro de su silueta. Se mide por fragmento, así que vale igual
  // para la lona en pie, al viento o doblada por un golpe.
  mat.fragmentShader =
    receiveSun +
    fabric +
    printing +
    `
 // Plástico liso: refleja el cielo de canto y el sol en una raya fina.
 vec3 gloss(vec3 color,vec3 n,vec3 eye){
   float grazing=fifth(1.-clamp(dot(n,eye),0.,1.));
   vec3 ray=reflect(-eye,n);
   vec3 around=mix(vec3(.74,.81,.9),skySample(ray,4.),smoothstep(-.02,.2,ray.y));
   float glint=pow(max(0.,dot(ray,sun)),70.)*sunny*(1.-cloudiness);
   return mix(color,around,.035+.4*grazing)+glow*glint*.3;
 }
 uniform vec4 subject;
 uniform vec3 subjectTop;
 varying vec4 tone;
 varying vec3 screen;
 float clearing(){
   if(subject.w<=0.)return 1.;
   float front=smoothstep(.3,.9,subject.z-screen.z);
   if(front<=0.)return 1.;
   vec2 aspect=vec2(subjectTop.z,1.);
   vec2 p=screen.xy/screen.z*aspect, a=subject.xy*aspect, ab=subjectTop.xy*aspect-a;
   float t=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-8),0.,1.);
   float inside=1.-smoothstep(.8,1.5,length(p-a-ab*t)/subject.w);
   return 1.-.72*front*inside;
 }
 void main(){
   vec3 n=geometricNormal(),base=tone.rgb;
   float through=0.;
   vec2 alongX=dFdx(thread.xy),alongY=dFdy(thread.xy);
   if(thread.z>4.5){
     n=normalize(facing);
     base=cover(base,thread.xy,abs(alongX)+abs(alongY));
   }else if(thread.z>3.5){
     float front=dot(facing,-siteWorld)<0.?-1.:1.;
     n=normalize(facing)*front;
     if(detailLevel>.5)n=crease(n,tension(thread.xy,max(length(alongX),length(alongY)))*front);
     base=banner(base,thread.xy,alongX,alongY,front);
     through=.2;
   }else if(thread.z>1.5){
     // La lona. facing mira a quien llega; por detrás el estampado se
     // transparenta. La malla deja pasar algo de luz, menos en el dobladillo.
     float pixel=max(length(dFdx(thread.xy)),length(dFdy(thread.xy)));
     float front=dot(facing,-siteWorld)<0.?-1.:1.;
     n=normalize(facing)*front;
     if(detailLevel>.5)n=crease(n,creases(thread.xy,fract(thread.z),pixel)*front);
     base=.94*mix(base,vec3(.98,1.,.97),emblem(thread.xy)*(front>0.?1.:.5));
     through=hemmed(thread.xy)?.14:.34;
   }else if(thread.z>.5){
     n=normalize(facing);
     if(thread.z>.9)base=enamel(base,thread);
   }
   vec3 color=daylight(base,n,through,0.);
   if((thread.z>.5 && thread.z<1.5)||thread.z>4.5)color=gloss(color,n,normalize(-siteWorld));
   // Descartar al final: las derivadas necesitan a los píxeles vecinos.
   float keep=smoothstep(.34,.8,length(siteWorld))*clearing();
   if(keep<1.){
     float dither=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
     if(dither>keep)discard;
   }
   gl_FragColor=vec4(color,tone.a);
 }`;
}

const REVEAL_HEIGHT = 1.65,
  REVEAL_RADIUS = 0.5,
  revealPoint = new Vector3();
// Coloca la silueta de quien baja para que las puertas no lo tapen. Devuelve
// false sin cambiar nada si el material no es el de la GPU.
export function revealSubject(mesh, cam, s, on) {
  const u = mesh.material?.uniforms?.subject;
  if (!u) return false;
  const top = mesh.material.uniforms.subjectTop.value;
  u.value.w = 0;
  if (!on) return true;
  const crouch = 1 - 0.22 * (s.crouch ?? 0);
  const view = (y) => revealPoint.set(s.x, s.y + y, s.z).applyMatrix4(cam.matrixWorldInverse);
  const depth = -view(0.9 * crouch).z;
  const feet = view(0).clone(),
    head = view(REVEAL_HEIGHT * crouch).clone();
  if (-feet.z < 0.1 || -head.z < 0.1) return true;
  const ndc = (v) => revealPoint.copy(v).applyMatrix4(cam.projectionMatrix);
  const a = ndc(feet).clone(),
    b = ndc(head);
  u.value.set(a.x, a.y, depth, (REVEAL_RADIUS * cam.projectionMatrix.elements[5]) / depth);
  top.set(b.x, b.y, cam.aspect);
  return true;
}

// Cuánto oscurece quitarle a la nieve el sol que tapa una pieza. Si debajo ya
// está la sombra de otra (hidden.y), sólo lo que quedaba por tapar.
export const darkened = `
vec3 darkened(vec3 p,float lit,vec2 hidden){
  vec3 baked=normalMap(p.xz-.25);
  vec2 flatly=baked.rg*2.-1.;
  vec3 n=vec3(flatly.x,sqrt(max(.002,1.-dot(flatly,flatly))),flatly.y);
  float ao=clamp(.918+(baked.b-.91)*1.47,.31,1.);
  vec3 fill=snowFill(n,n.y,ao,0.),key=sunlight*snowDiffuse(n,n.y);
  lit=mix(lit,1.,cloudiness)*(1.-hidden.y);
  vec3 before=expose(fill+key*snowPassing(lit));
  vec3 after=expose(fill+key*snowPassing(lit*(1.-hidden.x)))*(1.-.045*hidden.x);
  return after/max(before,vec3(.001));
}
`;

// El polvo, la nieve desplazada por los cantos y las sombras de las puertas
// son capas translúcidas. Se iluminan en su punto de origen, antes de mezclar.
export function lightSnow(batch, uniforms) {
  const mat = batch.mesh.material;
  Object.assign(mat.uniforms, lightUniforms(uniforms), { effect: { value: batch.effect } });
  if (batch.umbra) {
    // Multiplica lo que ya hay: la nieve conserva su grano dentro de la sombra.
    mat.blending = CustomBlending;
    mat.blendSrc = ZeroFactor;
    mat.blendDst = SrcColorFactor;
    mat.blendSrcAlpha = ZeroFactor;
    mat.blendDstAlpha = OneFactor;
  }
  mat.vertexShader = `
    attribute vec4 paint;
    varying vec4 pigment;
    varying vec3 local;
    void main() {
      local=position-cameraPosition;
      pigment=paint;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`;
  mat.fragmentShader =
    sunMap +
    darkened +
    casting +
    overhead +
    `
    varying vec4 pigment;
    varying vec3 local;
    uniform int effect;
    void main() {
      vec3 p=local+cameraPosition;
      float lit=directAt(p.xz-.25)*cloudSun(p)*(1.-max(stationShade(p,.00006),bodyShade(p,.000025)));
      if(effect==3){
        vec2 hidden=overhead(pigment)*(1.-.93*cloudiness);
        gl_FragColor=vec4(darkened(p,lit,hidden),1.);
        return;
      }
      vec3 tint;
      float sparkle=0.;
      if(effect==1){
        float back=max(0.,dot(normalize(local),sun));
        float scatter=.68+.41*pow(back,3.);
        tint=expose(skylight*1.22+sunlight*lit*scatter);
        sparkle=.071*lit*(1.-cloudiness);
      }else{
        tint=expose(skylight*1.04+sunlight*lit*(.24+.77*sun.y));
      }
      vec3 color=pigment.rgb*min(vec3(mix(1.,3.,film)),tint+sparkle);
      gl_FragColor=vec4(color,pigment.a);
    }`;
}
