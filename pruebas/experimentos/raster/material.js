// En alfa se marca cielo (0), relieve (1) o copa (0,5) para comprobar
// cobertura y oclusión sin una segunda pasada ni otra textura.
export const sky = [166 / 255, 202 / 255, 225 / 255, 0];
export const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec4 relief;
layout(std140) uniform View { mat4 vp; vec4 lod; };
out vec4 data;
void main(){
  vec3 p=position;
  if(relief.w>0.){
    float f=length(vec3(p.xz,lod.y))/(lod.x*relief.w);
    p.y+=relief.z*smoothstep(.84,.995,f);
  }
  gl_Position=vp*vec4(p,1.);
  data=vec4(relief.xyz,sign(relief.w)*gl_Position.w);
}`;

export const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D atlas;
in vec4 data;
out vec4 pixel;
void main(){
  vec3 color;
  float mask=1.;
  if(data.w<0.){
    vec4 leaf=texelFetch(atlas,ivec2(data.xy),0);
    if(leaf.a<.45)discard;
    color=leaf.rgb*data.z;
    mask=.5;
  }else{
    vec3 n=normalize(vec3(data.x,1.,data.y));
    float l=max(0.,dot(n,vec3(.35,.8,.42)));
    color=vec3(.42,.57,.72)+l*vec3(.56,.44,.32);
  }
  float haze=min(.95,abs(data.w)*.0004);
  pixel=vec4(mix(color,vec3(.65,.79,.88),haze),mask);
}`;

export const wgsl = `
struct View { vp:mat4x4f, lod:vec4f };
struct Out { @builtin(position) clip:vec4f, @location(0) data:vec4f };
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var atlas:texture_2d<f32>;

@vertex fn vertex(@location(0) position:vec3f,@location(1) relief:vec4f)->Out{
  var p=position;
  if(relief.w>0.){
    let f=length(vec3f(p.xz,view.lod.y))/(view.lod.x*relief.w);
    p.y+=relief.z*smoothstep(.84,.995,f);
  }
  let clip=view.vp*vec4f(p,1.);
  // La matriz de Three tiene z normalizada en [-1,1]. WebGPU usa [0,1].
  return Out(vec4f(clip.xy,(clip.z+clip.w)*.5,clip.w),vec4f(relief.xyz,sign(relief.w)*clip.w));
}
@fragment fn fragment(@location(0) data:vec4f)->@location(0) vec4f{
  var color:vec3f;
  var mask=1.;
  if(data.w<0.){
    let leaf=textureLoad(atlas,vec2i(data.xy),0);
    if(leaf.a<.45){discard;}
    color=leaf.rgb*data.z;
    mask=.5;
  }else{
    let n=normalize(vec3f(data.x,1.,data.y));
    let l=max(0.,dot(n,vec3f(.35,.8,.42)));
    color=vec3f(.42,.57,.72)+l*vec3f(.56,.44,.32);
  }
  let haze=min(.95,abs(data.w)*.0004);
  return vec4f(mix(color,vec3f(.65,.79,.88),haze),mask);
}`;
