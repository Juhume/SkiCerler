// La nieve que levantan los cantos: cuánto brilla, cuánta sale y qué queda
// debajo de ella. Sin GPU: la luz de la nube es aritmética pura.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Vector3 } from 'three';
import { clamp, mix } from '../fuentes/dem.js';
import { SNOWS } from '../fuentes/dinamica.js';
import { LIGHTS } from '../fuentes/luz.js';
import { Plume } from '../fuentes/rociada.js';

const plume = () => new Plume({ u: {}, quality: 'alta', slow: 0, compact: false });
const shader = plume().mesh.material;

// --- Brillo -----------------------------------------------------------------
// El mismo texto del programa, con mix() por componentes escalares.
const body = shader.fragmentShader.match(/vec2 airlight\(([^)]*)\)\{([\s\S]*?)\n\}/);
assert.ok(body, 'falta airlight');
const airlight = new Function(
  'mix',
  `return (${body[1].replaceAll('float ', '')}) => {${body[2]
    .replace('float reach', 'const reach')
    .replace(/return vec2\(([\s\S]*)\);/, 'return [$1];')}}`
)(mix);
const gain = Number(shader.fragmentShader.match(/sqrt\(max\(light\*([\d.]+)/)[1]);
const luminance = (f) => 0.2126 * f(0) + 0.7152 * f(1) + 0.0722 * f(2);
// Lo que devuelve la pista con esa luz (snowLight, suelo.glsl), sin relieve.
const piste = (light, facing, up) =>
  luminance(
    (i) =>
      0.925 *
      (light.sky[i] * (0.577 + 0.423 * up) * 1.061 +
        light.key[i] * (light.cloudy ? 0.46 + 0.32 * up : Math.max(0, facing) ** 1.05))
  );
const airborne = (light, level, rise, face, through, front) => {
  const [sky, sun] = airlight(rise, face, through, front, level);
  return luminance((i) => gain * (light.sky[i] * sky + light.key[i] * sun));
};
const unit = [0, 0.25, 0.5, 0.75, 1];
const ahead = Number(
  shader.vertexShader.match(/level=mix\(clamp\(dot\(slope,sun\),\.3,1\.\),1\.,([\d.]+)\)/)[1]
);
for (const light of LIGHTS) {
  let brightest = 0,
    core = 1;
  const even = [];
  for (const degrees of [0, 10, 20, 30]) {
    for (let turn = 0; turn < 360; turn += 20) {
      const a = (turn * Math.PI) / 180,
        s = Math.sin((degrees * Math.PI) / 180);
      const slope = new Vector3(Math.cos(a) * s, Math.sqrt(1 - s * s), Math.sin(a) * s);
      const facing = clamp(slope.dot(light.sun), 0.3, 1),
        level = mix(facing, 1, ahead);
      const sunlit = piste(light, 1, slope.y);
      for (const rise of unit)
        for (const face of unit)
          for (const front of unit)
            for (const through of unit)
              brightest = Math.max(brightest, airborne(light, level, rise, face, through, front) / sunlit);
      core = Math.min(core, airborne(light, level, 0, 0, 0, 0) / airborne(light, level, 1, 1, 0, 1));
      // Con el sol detrás de la cámara, una nube media iguala a la pista.
      even.push(airborne(light, level, 0.7, 0.7, 0, 1) / piste(light, facing, slope.y));
    }
  }
  const show = (v) => v.toFixed(2);
  const [low, high] = [Math.min(...even), Math.max(...even)];
  console.log(
    `${light.label}: como mucho ${show(brightest)} de la nieve al sol, de frente entre ${show(low)} y ${show(high)} de la pista, base ${show(core)} de la cresta`
  );
  assert.ok(brightest <= 1, `${light.label}: la nube brilla más que la nieve al sol (${show(brightest)})`);
  assert.ok(brightest > 0.9, `${light.label}: la nube sale apagada`);
  assert.ok(low > 0.75 && high < 1.35, `${light.label}: de frente la nube no se parece a la pista`);
  // Sin núcleo en sombra la cortina es una mancha blanca plana.
  assert.ok(
    core < (light.cloudy ? 0.85 : 0.5),
    `${light.label}: la nube no tiene interior (${show(core)})`
  );
}
// La dirección del sol en la vista: con el signo cambiado, la nube de cara
// brilla por la espalda.
assert.equal(shader.vertexShader.match(/\(viewMatrix\*vec4\(sun,0\.\)\)\.z/g)?.length, 2);
assert.ok(!/-\(viewMatrix\*vec4\(sun/.test(shader.vertexShader), 'el sol queda del revés');

// --- Cantidad ---------------------------------------------------------------
// Tres segundos de bajada sobre una ladera del 30 %.
const ground = { height: (x, z) => 0.3 * z };
const SHEET = 1;
function ride(speed, condition, { slip = 0, edge = 0, brake = 0 } = {}) {
  const cloud = plume();
  cloud.reset(ground, 5);
  const ski = (side) => ({ side, slip, edge, weight: 0.5, force: 0 });
  const state = { yaw: 0, speed, grade: -0.3, cross: 0, load: 1, brake, impact: 0, airborne: false };
  Object.assign(state, { condition, left: ski(-1), right: ski(1) });
  for (let i = 0, z = 0; i < 180; i++) {
    z -= speed / 60;
    const at = (d) => [-0.12, 0.12].map((x) => new Vector3(x, 0.3 * (z + d), z + d));
    cloud.step(state, 1 / 60, at(0), at(-1.7));
  }
  const heights = [];
  for (let i = 0; i < cloud.count; i++) {
    const [y, kind, floor] = [1, 10, 12].map((k) => cloud.pool[15 * i + k]);
    if (kind === SHEET) heights.push(y - floor);
  }
  heights.sort((a, b) => a - b);
  return {
    count: cloud.count,
    sheet: heights.length,
    top: heights[Math.floor(0.95 * heights.length)] || 0,
  };
}
const { pista, dura, suelta } = SNOWS;
const report = {};
for (const [name, condition] of Object.entries({ pista, dura, suelta })) {
  // Un esquí recto nunca va del todo derecho: a 84 km/h cruza 1 m/s.
  report[name] = {
    lenta: ride(4, condition, { slip: 0.15, edge: 0.05 }),
    recta: ride(23.4, condition, { slip: 1.1, edge: 0.08 }),
    giro: ride(20, condition, { slip: 2.6, edge: 0.75 }),
    frenada: ride(14, condition, { slip: 9, edge: 0.6, brake: 0.9 }),
  };
  console.log(
    `${name}: ` +
      Object.entries(report[name])
        .map(([k, v]) => `${k} ${v.sheet} jirones hasta ${v.top.toFixed(2)} m`)
        .join(', ')
  );
}
for (const { lenta, recta, giro, frenada } of Object.values(report)) {
  assert.ok(lenta.sheet < 12, 'yendo despacio y recto no se levanta nieve');
  assert.ok(recta.sheet > 8, 'a gran velocidad queda un hilo tras cada cola');
  assert.ok(
    giro.sheet > 1.5 * recta.sheet && giro.top > 2 * recta.top,
    'el giro no se distingue de la recta'
  );
  assert.ok(
    frenada.sheet > 1.4 * recta.sheet && frenada.top > 2 * recta.top,
    'la frenada no levanta nieve'
  );
}
// Un hilo por debajo de la rodilla. Lo que toca la pista baja con ella.
for (const { recta, giro } of [report.pista, report.dura]) {
  assert.ok(recta.top < 0.35, 'yendo recto sale un penacho: ' + recta.top);
  assert.ok(giro.sheet > 3.5 * recta.sheet, 'yendo recto se levanta casi tanta nieve como girando');
}
assert.ok(report.suelta.recta.sheet > 2 * report.pista.recta.sheet, 'en nieve suelta hay estela');

// --- Orden de dibujo --------------------------------------------------------
// La oclusión se aplica al acabar lo opaco. Sirve si es el primer transparente
// y si ninguno escribe profundidad: la suya ya no llegaría a resolverse.
const folder = new URL('../fuentes/', import.meta.url);
const sources = readdirSync(folder)
  .filter((name) => name.endsWith('.js'))
  .map((name) => [name, readFileSync(new URL(name, folder), 'utf8')]);
const all = Object.fromEntries(sources);
const first = Number(all['contacto.js'].match(/creases\.renderOrder = (-?\d+)/)[1]);
const layers = [...all['webgl.js'].matchAll(/new ViewLayer\([^,]+, (-?[\d.]+)\)/g)].map((m) =>
  Number(m[1])
);
assert.ok(
  layers.length >= 4 && Math.min(...layers) > first,
  'algo transparente se dibuja antes de la oclusión'
);
let checked = 0;
for (const [name, text] of sources) {
  for (const { index } of text.matchAll(/transparent(: | = )true/g)) {
    const near = text.slice(Math.max(0, index - 420), index + 420);
    assert.match(near, /depth(Write|Test)(: | = )false/, `${name}: un transparente escribe profundidad`);
    checked++;
  }
}
assert.ok(checked >= 6, 'no se han encontrado los materiales transparentes');
console.log(`Rociada correcta: ${checked} materiales transparentes tras la oclusión.`);
