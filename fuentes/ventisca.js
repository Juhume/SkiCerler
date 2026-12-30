import {
  BufferGeometry,
  DynamicDrawUsage,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Points,
  ShaderMaterial,
} from 'three';
import { smooth } from './dem.js';
import { seeded } from './mallas.js';
import { SNOW_EDGE } from './pista.js';

const grains = 320,
  flakes = 384;
const east = 4.7,
  south = -1.7;

// Se elige la copia periódica más cercana. El ojo no arrastra la nieve:
// al cruzar el borde el grano ya ha perdido toda su opacidad.
const around = (x, eye, span) => x - span * Math.round((x - eye) / span);

const vertexShader = `
  uniform vec2 screenPixel;
  uniform vec3 sunlight, skylight, sun, lightChannel;
  uniform sampler2D solarMap;
  uniform float cloudiness, windTime, film;
  attribute vec3 grainInfo;
  varying vec4 tint;
  varying vec2 across;
  void main() {
    vec3 ray = position - cameraPosition;
    vec3 eye = mat3(viewMatrix) * ray;
    gl_Position = projectionMatrix * vec4(eye, 1.);
    float lit = dot(textureLod(solarMap, (position.xz-.25)/8196.+.5, 0.).rgb, lightChannel);
    float forward = max(0., dot(normalize(ray), sun));
    float low = step(0., grainInfo.z);
    float roll = windTime * (5.3+.46*grainInfo.z) + grainInfo.z + 1.8*forward;
    float glint = low * lit * (1.-cloudiness) * smoothstep(.91,1.,sin(roll));
    vec3 light = 1.24*skylight + lit*sunlight*(.69+.43*forward*forward);
    float width = .5*grainInfo.x*projectionMatrix[1].y / (screenPixel.y*max(.5,-eye.z));
    gl_PointSize = clamp(width + glint, 1.65, 3.8);
    // Con destino de coma flotante el destello puede pasar del blanco.
    tint = vec4(min(vec3(mix(1.,3.,film)), sqrt(light)+glint*mix(.35,1.1,film)), grainInfo.y*(1.+.7*glint));
    // El barrido se acorta al mirar en la dirección del viento.
    vec3 drift = mat3(viewMatrix) * vec3(4.7, low-1., -1.7);
    across = drift.yx * mix(.08, .24, low);
  }
`;
const fragmentShader = `
  varying vec4 tint;
  varying vec2 across;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float d = dot(p, across);
    float cover = 1. - smoothstep(.04, 1., dot(p,p)+d*d);
    gl_FragColor = vec4(tint.rgb, cover*tint.a);
  }
`;

export class Spindrift {
  constructor(u) {
    this.u = u;
    this.seed = Float32Array.from({ length: 4 * (grains + flakes) }, seeded(44773));
    const geometry = new BufferGeometry();
    geometry.setDrawRange(0, 0);
    const stream = (this.stream = new InterleavedBuffer(new Float32Array(6 * (grains + flakes)), 6));
    stream.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', new InterleavedBufferAttribute(stream, 3, 0));
    geometry.setAttribute('grainInfo', new InterleavedBufferAttribute(stream, 3, 3));
    const material = new ShaderMaterial({
      uniforms: u,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    this.mesh = new Points(geometry, material);
    this.mesh.name = 'Ventisca';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  update(camera, state, renderer) {
    const { mesh, u, seed, stream } = this;
    mesh.visible = false;
    const { budget, quality } = renderer;
    if (
      state.spindrift === false ||
      state.stable ||
      state.style !== 1 ||
      state.air ||
      quality === 'baja' ||
      renderer.constrained ||
      renderer.slow ||
      budget?.low ||
      budget?.stalled ||
      budget?.slowStart
    )
      return;
    const cloudy = u.cloudiness.value > 0.5 && !renderer.snowfall?.mesh.visible;
    const loose = state.surface === 'suelta';
    if (!cloudy && !loose) return;

    const p = camera.position,
      dem = renderer.ground.dem;
    const above = p.y - dem.get(p.x, p.z);
    if (above >= 30 || (!cloudy && above >= 12)) return;
    const nearGround = smooth((12 - above) / 3);
    const snowfall = smooth((30 - above) / 5);
    // Si todo el radio está dentro de la nieve preparada, la cota no
    // requiere la segunda muestra que mezcla la pista con el MDT del borde.
    const snow = loose && dem.snow?.inside(p.x, p.z, SNOW_EDGE + 12) ? dem.snow : null;
    const t = u.windTime.value;
    const data = stream.array;
    const view = camera.matrixWorldInverse.elements;
    const stride = quality === 'alta' && !renderer.compact ? 1 : 2;
    const start = loose && above < 12 ? 0 : grains;
    const end = cloudy ? grains + flakes : grains;
    let n = 0,
      gust,
      drift;
    for (let i = start; i < end; i += stride) {
      const k = i * 4;
      const a = seed[k],
        b = seed[k + 1],
        c = seed[k + 2],
        size = seed[k + 3];
      let x, y, z, opacity, phase, limit;
      if (i < grains) {
        // Pequeñas rachas de ocho granos, más lentas por rozamiento. El
        // desplazamiento es la integral de la velocidad, sin reinicios.
        const group = (i & ~7) * 4;
        if (group === k) {
          const wave = 0.9 * t + 6.28 * seed[group + 2];
          gust = 0.5 + 0.5 * Math.sin(wave);
          drift = (0.32 + 0.1 * seed[group + 3]) * t - 0.12 * Math.cos(wave);
        }
        const travel = drift + (a - 0.5) * 0.68;
        x = around(24 * seed[group] + east * travel + 0.32 * (b - 0.5), p.x, 24);
        z = around(24 * seed[group + 1] + south * travel + 0.89 * (b - 0.5), p.z, 24);
        // Antes de consultar el terreno, descartar los que quedarían detrás
        // de la cámara a cualquier altura dentro de la esfera de 12 m.
        const vertical2 = 144 - (x - p.x) ** 2 - (z - p.z) ** 2;
        if (vertical2 <= 0) continue;
        const back = view[2] * (x - p.x) + view[10] * (z - p.z);
        if (back > 0 && back * back > view[6] * view[6] * vertical2) continue;
        // Saltación sobre la cota real. Arcos balísticos de hasta 34 cm.
        const duration = 0.24 + 0.28 * size;
        const flight = t / duration + c;
        const hop = (flight - Math.floor(flight)) * duration;
        const floor = snow ? snow.height(x, z) : dem.get(x, z);
        y = floor + 0.025 + 4.905 * hop * (duration - hop);
        opacity = (0.12 + 0.21 * size) * (0.42 + 0.58 * gust) * nearGround;
        phase = 6.28 * c;
        limit = 144;
      } else {
        // Caída a velocidad terminal con deriva y un leve bamboleo lateral.
        const travel = (0.53 + 0.18 * size) * t;
        const sway = 0.14 * Math.sin(2.7 * t + 6.28 * c);
        x = around(20 * a + east * travel + 0.34 * sway, p.x, 20);
        z = around(20 * b + south * travel + 0.94 * sway, p.z, 20);
        y = around(12 * c - (0.73 + 0.56 * size) * t, p.y, 12);
        opacity = (0.27 + 0.21 * size) * smooth((6 - Math.abs(y - p.y)) * 0.62) * snowfall;
        phase = -1;
        limit = 100;
      }
      const d2 = (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2;
      if (d2 >= limit || d2 < 2.25) continue;
      data[n++] = x;
      data[n++] = y;
      data[n++] = z;
      data[n++] = 0.012 + 0.023 * size;
      data[n++] = opacity * smooth((limit - d2) * 0.018) * smooth((d2 - 2.25) * 0.15);
      data[n++] = phase;
    }
    mesh.geometry.setDrawRange(0, n / 6);
    mesh.visible = n > 0;
    if (n) stream.needsUpdate = true;
  }
}
