// Nieve trabajada (taludes.js): se dibuja con el programa del suelo y no puede
// dejar un borde a la vista, separarse de la nieve por la que se anda ni
// repetir el mismo montón al pie de cada poste.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Survey } from '../fuentes/dem.js';
import { SkiLifts } from '../fuentes/remontes.js';
import {
  apron,
  flatY,
  layout,
  platformSurface,
  podium,
  ramp,
  shelfHeight,
  snowBank,
} from '../fuentes/accesos.js';
import { FOOT, SnowBanks, embankment, esplanade, footing, plinth, whole } from '../fuentes/taludes.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { lifts, houses } = get('estacion');
const dem = new Survey(get('ligero'));
const network = new SkiLifts(lifts, houses);

// La forma por la que se anda. Si cambia esta suma, cambia el paseo.
const sum = (m) =>
  m.i.reduce((s, i, k) => s + ((k % 97) + 1) * (m.v[7 * i] + 3 * m.v[7 * i + 1] + 7 * m.v[7 * i + 2]), 0);
const shapes = [4, 6].flatMap((n) =>
  [false, true].flatMap((t) => [false, true].map((r) => snowBank(n, t, r)))
);
const walked = [...shapes, apron()].map((m) => +sum(m).toFixed(3));
if (process.argv.includes('--formas')) console.log(walked);
assert.deepEqual(
  walked,
  [
    -3388360.794, -451793.119, -3808519.851, -451932.983, -3385686.125, -451154.435, -3807229.811,
    -450878.411, 1301716.983,
  ]
);

const read = ({ data }, i) => [...data.subarray(7 * i, 7 * i + 7)];
function check(piece, name, hidden, place, limit = 0.002) {
  const { data, index } = piece;
  assert.ok(data.every(Number.isFinite), name);
  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => read(piece, index[t + k]));
    // Una cara al revés no la dibuja el programa del suelo.
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    assert.ok(up >= -1e-6, name + ': cara hacia abajo ' + up);
    for (let k = 0; k < 3; k++) {
      const [i, j] = [index[t + k], index[t + ((k + 1) % 3)]].sort((p, q) => p - q);
      const key = i * 65536 + j;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (let i = 0; i < data.length / 7; i++) {
    const [, , , sx, sz, morph, weight] = read(piece, i);
    // Paso negativo: el vértice no cambia de nivel y dice cuánta nieve lleva.
    assert.ok(morph === 0 && weight < 0 && weight >= -1 && Math.hypot(sx, sz) < 6, name);
  }
  // Los bordes libres quedan bajo la ladera o bajo la chapa. Los de los taludes,
  // con margen: el relieve fino tarda en llegar y la ladera dibujada es otra.
  let worst = -Infinity,
    where;
  for (const [key, count] of edges) {
    if (count > 1) continue;
    for (const i of [Math.floor(key / 65536), key % 65536]) {
      const [x, y, z] = read(piece, i);
      if (hidden?.(x, y, z)) continue;
      const above = y - dem.get(x, z);
      if (above > worst) [worst, where] = [above, [x, z]];
    }
  }
  if (worst > limit)
    assert.fail(`${name}: el borde asoma ${worst.toFixed(3)} m en ${place?.(...where) ?? where}`);
}

let platforms = 0,
  apart = 0;
for (const l of network.lines) {
  if (!l.data.seats) continue;
  for (const a of [l.supports[0], l.supports.at(-1)]) {
    const yaw = a.yaw + (a.end ? Math.PI : 0),
      plan = layout(dem, l, a, yaw),
      name = l.data.name + (a.end ? ' arriba' : ' abajo');
    const local = (x, z) => [
      (x - plan.x) * plan.c + (z - plan.z) * plan.s,
      (z - plan.z) * plan.c - (x - plan.x) * plan.s,
    ];
    const flat = a.apron ? flatY(a) : -Infinity;
    for (const detail of [1, 2]) {
      const bank = whole(embankment(dem, plan, a, detail));
      // Los cantos de la chapa tapan el arranque del talud.
      // En el extremo cerrado, la nieve de la tarima acaba bajo la del talud.
      const head = (u, v, y) =>
        Math.abs(u) < plan.width / 2 && v > -5.3 && v <= -4.85 && y < plan.deck - 0.06;
      const covered = (x, y, z) => {
        const [u, v] = local(x, z);
        // Pasado el final, la cola de la rampa sigue unida a la de los lados.
        const end = plan.length + (Math.abs(u) > plan.width / 2 - 0.05 ? 1.8 : 0.01);
        return (Math.abs(u) < plan.width / 2 + 0.01 && v > -4.85 && v < end) || y < flat || head(u, v, y);
      };
      check(bank, name, covered, (x, z) => local(x, z).map((v) => v.toFixed(2)), -0.08);
      // En el canto de la tarima hay un escalón: vale el lado alto.
      const floor = (x, z) =>
        Math.max(
          ...[-0.01, 0, 0.01].flatMap((i) =>
            [-0.01, 0, 0.01].map((j) => platformSurface(a, plan, x + i, z + j, dem.get(x + i, z + j)))
          )
        );
      // La del pilar sólo sobresale donde no se puede entrar (paseo.js).
      const post = whole(plinth(dem, plan, a, detail));
      check(post, name + ' pilar', (x, y, z) => {
        const [u, v] = local(x, z);
        return y - floor(x, z) < 0.002 || Math.hypot(u + plan.center, v) < 0.9;
      });
      for (let i = 0; i < post.data.length / 7; i++) {
        const [x, y, z] = read(post, i),
          [u, v] = local(x, z);
        if (Math.hypot(u + plan.center, v) < 1.41) continue;
        const above = y - floor(x, z);
        assert.ok(
          above < 0.12,
          `${name}: la nieve del pilar sube ${above.toFixed(3)} m fuera de su círculo`
        );
      }
      const pieces = [bank];
      if (a.apron) {
        pieces.push(whole(esplanade(dem, plan, a, detail)));
        check(pieces[1], name + ' explanada', null, null, -0.08);
      }
      for (const [k, piece] of pieces.entries())
        for (let i = 0; i < piece.data.length / 7; i++) {
          const [x, y, z] = read(piece, i),
            [u, v] = local(x, z);
          const ground = dem.get(x, z),
            floor = platformSurface(a, plan, x, z, ground);
          // La rampa de salida se redondea en el canto. La explanada pasa bajo
          // el andén.
          if (floor - ground < 0.25) continue;
          const shelf = a.apron ? flat + shelfHeight(u, v) : -Infinity;
          if (k ? floor > shelf + 0.001 : floor < shelf + 0.2) continue;
          // El arranque del talud queda bajo el perfil naranja.
          const inner = plan.width / 2 - Math.abs(u);
          if (!plan.top && inner > 0 && inner < 0.05) continue;
          const lip = plan.top && Math.abs(Math.abs(u) - plan.width / 2 - 0.2) < 0.35;
          const gap = Math.abs(y - floor);
          assert.ok(
            gap < (lip ? 0.24 : 0.13),
            `${name}: ${gap.toFixed(3)} m de la nieve pisable en ${u.toFixed(2)}, ${v.toFixed(2)}`
          );
          if (!lip) apart = Math.max(apart, gap);
        }
    }
    platforms++;
  }
}
assert.equal(platforms, 18);

// Los pies: bajos, abiertos por algún lado y todos distintos.
const tops = new Set();
let highest = 0;
for (let id = 1; id <= 60; id++) {
  const shape = id % 3 ? { r: [0.75, 0.33, 0.185][id % 3] ?? 0.75 } : { half: 0.35, yaw: id };
  const [x, z] = [id * 9 - 300, 40 - id * 5];
  const piece = footing(dem, x, z, shape, id * 7919);
  assert.equal(piece.data.length, 7 * FOOT.vertices);
  assert.equal(piece.index.length, FOOT.indices);
  check(piece, 'pie ' + id, (u, y, v) => Math.hypot(u - x, v - z) < (shape.r ?? 0.35 * 1.3) + 0.01);
  const rise = [];
  for (let i = 0; i < FOOT.vertices; i++) {
    const [u, y, v] = read(piece, i);
    const fill = dem.get(x, z) - 0.04 - dem.get(u, v);
    rise.push(y - dem.get(u, v) - Math.max(0, fill));
  }
  const ring = Array.from({ length: FOOT.vertices / 7 }, (_, j) =>
    Math.max(...rise.slice(7 * j, 7 * j + 7))
  );
  const top = Math.max(...ring);
  highest = Math.max(highest, top);
  assert.ok(top > 0.02 && top < 0.22, 'pie ' + id + ' de ' + top);
  assert.ok(Math.min(...ring) < 0.45 * top, 'pie ' + id + ' en forma de rosquilla');
  tops.add(ring.map((h) => h.toFixed(3)).join());
}
assert.equal(tops.size, 60);
// En un cortado no hay montón ni relleno.
const cliff = footing({ get: (x) => 1.05 * x }, 0, 0, { half: 0.35, yaw: 0.4 }, 7);
for (let i = 0; i < FOOT.vertices; i++) {
  const [x, y] = read(cliff, i);
  assert.ok(y <= 1.05 * x + 1e-6, 'nieve colgada en un cortado');
}
// En marcha se construye a ratos. Al subir a una silla la cámara ya está en el
// andén, así que ése tiene que salir terminado en la primera imagen.
{
  const l = network.lines.find((l) => l.data.name === 'Cogulla'),
    a = l.supports[0];
  const plan = layout(dem, l, a, a.yaw + (a.end ? Math.PI : 0));
  const render = {
    batches: { adopt: (mesh) => mesh, release() {} },
    prepareHeaps: () => true,
  };
  const ready = (departing, d) =>
    new SnowBanks(render, dem).platform({ revision: 1, departing }, l, a, plan, d);
  assert.deepEqual([ready(true, 5), ready(true, 200), ready(false, 5)], [true, false, false]);
}
// La chapa enterrada da sombra aunque no se vea. A unos centímetros bajo la
// nieve se la echa a rayas a la que tiene encima: 7 cm mide cada punto del mapa.
for (const [name, m] of [4, 6]
  .flatMap((n) => [false, true].map((top) => ['tarima ' + n + top, podium(n, top, true)]))
  .concat([false, true].map((top) => ['rampa ' + top, ramp(top, true)])))
  for (let t = 0; t < m.i.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.v.slice(7 * m.i[t + k], 7 * m.i[t + k] + 3));
    const [wide, high, long] = [0, 1, 2].map(
      (d) => Math.max(a[d], b[d], c[d]) - Math.min(a[d], b[d], c[d])
    );
    if (high > 0.01 || wide < 0.2 || long < 0.2) continue;
    assert.ok(
      a[1] > 0.004 || a[1] < -0.17,
      `${name}: chapa a ${(-100 * a[1]).toFixed(1)} cm bajo la nieve`
    );
  }
// El dato de la nieve añadida sólo viaja en su variante: en el programa de todo
// el suelo costaba un 4 % de la imagen.
for (const name of ['suelo', 'vert']) {
  const source = readFileSync(new URL('../fuentes/' + name + '.glsl', import.meta.url), 'utf8');
  const plain = source.replace(/#ifdef HEAP[\s\S]*?(?:#else|#endif)/g, '');
  assert.ok(source.includes('varying float heap;') && !plain.includes('varying float heap;'), name);
}
console.log(
  `Taludes de ${platforms} andenes, a ${(100 * apart).toFixed(0)} cm como mucho de la nieve pisable. ` +
    `Pies de hasta ${(100 * highest).toFixed(0)} cm, sin repetir.`
);
