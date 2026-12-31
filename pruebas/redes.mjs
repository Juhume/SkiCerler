// Redes de seguridad (redes.js): hilo fino que cede entre postes, con su
// sombra sobre la nieve. El choque sigue siendo el de paseo.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Object3D, Vector3 } from 'three';
import { Survey } from '../fuentes/dem.js';
import { TrailSigns } from '../fuentes/balizas.js';
import { CELL, NET, Nets, REACH, droop, panel, shadow } from '../fuentes/redes.js';
import { whole } from '../fuentes/taludes.js';

// Medidas de una red de verdad: cuadro de unos 5 cm, hilo de pocos milímetros
// y cuerdas de un par de centímetros. La hebra de antes medía dos.
assert.ok(NET.pitch >= 0.04 && NET.pitch <= 0.06);
assert.ok(NET.thread >= 0.003 && NET.thread <= 0.006, 'hilo de ' + NET.thread);
assert.ok(2 * NET.rope <= 0.03);
const { low, high } = NET;
assert.equal(droop(0, high), 0);
assert.equal(droop(1, high), 0);
assert.ok(droop(0.5, high) > 0.04 && droop(0.5, high) < 0.09, 'la cuerda de arriba cede unos centímetros');
assert.ok(droop(0.5, low) < droop(0.5, high));
assert.ok(low - droop(0.5, low) > 0.1, 'la de abajo no toca la nieve');

// El paño va de poste a poste, atado a los dos, y se abomba poco.
const m = panel();
for (let i = 0; i < m.v.length; i += 7) {
  const [x, y, z, t, v] = m.v.slice(i, i + 7);
  assert.ok(z <= 0 && z >= -1 && t === -z);
  assert.ok(Math.abs(y - (v - droop(t, v))) < 1e-9);
  assert.ok(Math.abs(x) < 0.08);
  if (t === 0 || t === 1) assert.ok(Math.abs(x) < 1e-9 && y === v);
}

// Los colores y los nombres de los programas no usan palabras reservadas.
const reserved = /\b(cast|sample|filter|input|output|active|common|partition|noise|half|fixed|using)\b/;
const code = readFileSync(new URL('../fuentes/redes.js', import.meta.url), 'utf8');
for (const [, type, name] of code.matchAll(/\b(float|vec[234]|int|bool) (\w+)[ =;,(]/g))
  assert.ok(!reserved.test(name), `${type} ${name} es una palabra reservada de GLSL`);

// La sombra cae en la nieve, a lo largo del rayo de sol.
const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const dem = new Survey(get('ligero'));
const signs = new TrailSigns({});
const ground = (x, z) => dem.get(x, z);
const suns = [new Vector3(0.62, 0.34, -0.7), new Vector3(-0.35, 0.62, 0.7), new Vector3(-0.9, 0.17, 0.4)];
let spans = 0;
for (const sun of suns) {
  sun.normalize();
  for (const line of signs.nets)
    for (let i = 0; i + 1 < line.length; i += 2) {
      const [a, b] = [line[i], line[i + 1]],
        s = whole(shadow(ground, sun, a, b));
      assert.equal(s.length, 7 * CELL.vertices);
      for (let k = 0; k < s.length; k += 7) {
        const [x, y, z, u, v, far] = s.slice(k, k + 7);
        assert.ok(Math.abs(y - ground(x, z) - 0.02) < 1e-3, 'la sombra se separa de la nieve');
        assert.ok(far >= 0 && far <= 15);
        const t = u / (NET.pitch * Math.round(a.span / NET.pitch));
        const X = a.x + (b.x - a.x) * t,
          Z = a.z + (b.z - a.z) * t;
        assert.ok(Math.hypot(X - sun.x * far - x, Z - sun.z * far - z) < 2e-3, 'la sombra no sigue al sol');
        const height = ground(a.x, a.z) * (1 - t) + ground(b.x, b.z) * t + v - droop(t, v);
        // Si el rayo no se perdió ladera abajo, llega justo a la nieve.
        if (far && far < 14) assert.ok(Math.abs(height - sun.y * far - ground(x, z)) < 0.03);
      }
      spans++;
    }
}

// De cerca y con GPU, el hilo sustituye a la cinta y a la lámina. En calidad
// baja, en móvil y por CPU siguen las de siempre.
const u = new Proxy({ sun: { value: suns[0].clone() } }, { get: (o, k) => (o[k] ??= { value: null }) });
const group = { count: 0, add: () => group.count++ };
const nets = new Nets({ u }, dem, { use: () => group, scene: new Object3D() });
const here = signs.nets[0][2];
const place = (extra) => {
  const drawn = {};
  const w = {
    quality: 2,
    cpu: false,
    revision: 1,
    dem,
    nets,
    stats: {},
    state: { style: 1 },
    camera: { position: new Vector3(here.x, ground(here.x, here.z) + 2, here.z) },
    cards: { add() {}, panel() {}, tiles: new Map([['red', [0, 0, 1, 1]]]) },
    distanceAtGround: (x, z, _, r, far) => {
      const d = Math.hypot(x - here.x, z - here.z);
      return d > far ? -1 : d;
    },
    batches: { use: (key) => ({ add: (...a) => (drawn[key] ??= []).push(a.at(-1)) }) },
    ...extra,
  };
  group.count = 0;
  nets.begin();
  signs.place(w);
  nets.finish();
  return { drawn, w };
};
const { drawn, w } = place();
assert.ok(group.count > 5);
assert.ok(!drawn.redMalla && !(drawn.redCinta ?? []).some((d) => d < REACH), 'dos redes en el mismo sitio');
assert.ok(drawn.redTubo.every((d) => d < 60) && (drawn.redPoste ?? []).every((d) => d >= 60));
assert.ok(nets.near.size > 3 && nets.mesh.visible);
nets.work(w, 1e4);
assert.ok([...nets.near.values()].every((o) => o.slot >= 0 && !o.task && !o.stale));
// Al cambiar la hora se rehacen todas; hasta entonces queda la anterior.
u.sun.value.copy(suns[1]);
nets.work(w, 0);
assert.ok([...nets.near.values()].some((o) => o.task || o.stale));
nets.work(w, 1e4);
assert.ok([...nets.near.values()].every((o) => !o.task && !o.stale));
for (const extra of [{ quality: 0 }, { nets: null }]) {
  const { drawn } = place(extra);
  assert.equal(group.count, 0);
  assert.ok(drawn.redCinta.length > 5 && drawn.redMalla.length > 5 && !drawn.redTubo);
  assert.ok(!nets.mesh.visible && nets.slots.every((s) => !s));
}
console.log(
  `Redes de hilo de ${1000 * NET.thread} mm en cuadros de ${100 * NET.pitch} cm. ` +
    `${spans} sombras en la nieve, con tres soles.`
);
