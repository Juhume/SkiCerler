// La nieve se sostiene hasta unos 40° y la roca sólo gana en los cortados. La
// regla vive en tres sitios: la GPU, la ruta de CPU y las piedras sueltas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clamp, mix } from '../fuentes/dem.js';
import { outcrop, uncovered } from '../fuentes/canchales.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const smooth = (t) => smoothstep(0, 1, t);

// Las dos funciones son aritmética pura: el mismo texto vale como JavaScript.
function lift(source, name) {
  const body = source.match(new RegExp(`float ${name}\\(([^)]*)\\)\\{\\s*return ([^;]+);`));
  assert.ok(body, `falta ${name}`);
  const names = body[1].replaceAll('float ', '');
  const code = body[2].replace(/(\d*\.\d+|\d+\.?)f\b/g, '$1');
  return new Function('mix', 'smoothstep', 'smooth', `return (${names}) => ${code}`)(
    mix,
    smoothstep,
    smooth
  );
}
const [gpu, cpu] = ['../fuentes/suelo.glsl', '../fuentes/raster.c']
  .map(read)
  .map((text) => ({ outcrop: lift(text, 'outcrop'), laidBare: lift(text, 'laidBare') }));

for (let steep = 0; steep <= 1; steep += 0.02) {
  for (const exposed of [0, 0.3, 0.7, 1]) {
    for (const piste of [0, 0.5, 1]) {
      const a = gpu.outcrop(steep, exposed, piste);
      assert.ok(Math.abs(a - cpu.outcrop(steep, exposed, piste)) < 1e-6, 'la CPU descubre otra roca');
      if (!piste) assert.ok(Math.abs(a - outcrop(steep, exposed)) < 1e-6, 'las piedras usan otra regla');
    }
    assert.ok(
      Math.abs(gpu.laidBare(steep, exposed) - cpu.laidBare(steep, exposed)) < 1e-6,
      'GPU y CPU cubren con nieve distinta'
    );
  }
}

// Proporción de roca por pendiente, con el ruido que rompe los estratos.
let seed = 71;
const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
const share = (degrees, exposed) => {
  const steep = Math.sin((degrees * Math.PI) / 180);
  let sum = 0;
  for (let i = 0; i < 4000; i++) {
    const slope = steep + 0.019 + gpu.outcrop(steep, exposed, 0) + 0.2 * (random() - 0.5);
    sum += gpu.laidBare(slope, slope + 0.24 * (random() - 0.5));
  }
  return sum / 4000;
};
const slopes = [20, 25, 30, 35, 40, 45, 50, 55, 60];
const plain = slopes.map((a) => share(a, 0)),
  mineral = slopes.map((a) => share(a, 1));
const text = (list) => list.map((v, i) => `${slopes[i]}° ${Math.round(v * 100)} %`).join(', ');
console.log(`Roca sin ortofoto mineral: ${text(plain)}`);
console.log(`Roca donde la ortofoto la ve: ${text(mineral)}`);
for (const [i, degrees] of slopes.entries()) {
  if (degrees <= 25) assert.ok(mineral[i] < 0.01, `roca en una ladera de ${degrees}°`);
  if (degrees <= 30) assert.ok(mineral[i] < 0.1 && plain[i] < 0.01, `roca de más a ${degrees}°`);
  if (degrees <= 35) assert.ok(plain[i] < 0.1, `roca sin motivo a ${degrees}°`);
  if (degrees >= 55) assert.ok(mineral[i] > 0.9, `un cortado de ${degrees}° sigue nevado`);
  if (i) assert.ok(plain[i] >= plain[i - 1] - 0.01 && mineral[i] >= mineral[i - 1] - 0.01);
}
const sine = (degrees) => Math.sin((degrees * Math.PI) / 180);
assert.ok(!uncovered(sine(28), 1), 'una piedra suelta queda sola sobre la nieve');
assert.ok(uncovered(sine(42), 1), 'el canchal de un cortado ha desaparecido');

// Ninguna veta puede volver a colgar de un solo plano vertical.
const crag = read('../fuentes/suelo.glsl').split('vec4 crag(')[1].split('\n}')[0];
assert.equal(crag.match(/strata\(/g)?.length, 3, 'una muestra de roca se estira en rayas');
console.log('Roca correcta en GPU, CPU y canchales.');
