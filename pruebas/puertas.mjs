import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { markers, markerShadows } from '../fuentes/esquiador.js';
import { GateHits } from '../fuentes/palos.js';
import { COUNT, LONE, RELIEF, SHEET, gauge, slack } from '../fuentes/banderas.js';
import { PATCHES } from '../fuentes/logo.js';
import { BANNER, BILLOW, FOAM, STEEL, arch, billow, rise } from '../fuentes/arco.js';
import { LIGHTS } from '../fuentes/luz.js';
import { GATE } from '../fuentes/golpes.js';
import { NU, NV } from '../fuentes/tela.js';

// Cómo se ve una puerta: que el dibujo de la lona vaya siempre sobre la tela,
// también doblada, suelta o tendida, y que no haya dos lonas calcadas.

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  snow = get('circuitos');
const courses = new Map(
  CIRCUITS.map((def) => [def.slug, new Course(paths, new PreparedSnow(snow[def.id]), def)])
);
const camera = { position: new Vector3(), matrixWorld: { elements: new Array(16).fill(0) } };

// Una pasada recta junto al palo interior, metida e metros en la lona.
function pass(c, gi, side, e, speed) {
  const g = c.gates[gi],
    run = new SkiRun(c, 'guia');
  run.place(g.d - 7, speed);
  const p = c.at(g.d - 7, g.offset + side * (g.r + e));
  run.x = p.x;
  run.z = p.z;
  run.y = run.snow.contactHeight(p.x, p.z);
  run.p = { ...c.locate(p.x, p.z, g.d - 7) };
  run.d = run.p.d;
  run.next = gi;
  run.history = [];
  for (let i = 0; i < 360 && run.d < g.d + 20; i++) run.step({});
  return run.hits;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Lo que sobresale la tinta de los triángulos de tela que tiene debajo,
// medido hacia la cara de quien llega. Negativo: la tela la tapa.
function ink(b, f, seen) {
  const at = (i) => [b.data[7 * i], b.data[7 * i + 1], b.data[7 * i + 2]];
  const start = f.edges[0],
    faces = [],
    print = [];
  for (let j = 0; j < b.j; j += 3) {
    const t = [b.index[j], b.index[j + 1], b.index[j + 2]];
    if (t[0] < start || t[0] >= f.edges[1]) continue;
    (t[0] < start + COUNT ? faces : print).push(t);
  }
  assert.equal(faces.length, 2 * (NU - 1) * (NV - 1));
  assert.ok(print.length > 20, 'estampado por CPU');
  for (const t of print) {
    // Los nudos de la celda en la que está impreso este triángulo.
    const own = new Set(f.ink.slice(8 * (t[0] - start - COUNT), 8 * (t[0] - start - COUNT) + 4));
    const below = faces.filter((n) => n.every((i) => own.has(i - start)));
    assert.equal(below.length, 2);
    const p = t.map(at);
    for (const w of [
      [1 / 3, 1 / 3, 1 / 3],
      [0.8, 0.1, 0.1],
      [0.1, 0.8, 0.1],
      [0.1, 0.1, 0.8],
    ]) {
      const s = [0, 1, 2].map((c) => w[0] * p[0][c] + w[1] * p[1][c] + w[2] * p[2][c]);
      for (const n of below) {
        const [a, q, r] = n.map(at);
        const normal = cross(sub(q, a), sub(r, a)),
          area = Math.hypot(...normal);
        if (area < 1e-6) continue;
        const lift = dot(sub(s, a), normal) / area;
        const foot = sub(
          s,
          normal.map((v) => (v * lift) / area)
        );
        // Sólo cuenta el triángulo que de verdad queda debajo del punto.
        const inside = [
          [a, q],
          [q, r],
          [r, a],
        ].every(([u, v]) => dot(cross(sub(v, u), sub(foot, u)), normal) >= 0);
        if (inside) seen(lift);
      }
    }
  }
}

let checks = 0,
  lowest = Infinity,
  highest = 0;

// 1. El emblema sobre la tela: en reposo, apartada por un golpe y suelta.
for (const [slug, gi, side, e, speed] of [
  ['ampriu', 1, -1, 0.25, 15],
  ['marmotas', 2, -1, 0, 15],
  ['quebrantahuesos', 2, 1, 0.5, 15],
  ['cogulla', 8, -1, 1.2, 22],
]) {
  const c = courses.get(slug);
  const hits = pass(c, gi, side, e, speed);
  assert.ok(hits.length, 'golpe en ' + slug);
  const key = hits[0].key,
    cpu = markers(c, false),
    gpu = markers(c);
  const scenes = [cpu, gpu].map((b) => new GateHits(b, markerShadows(c), c, b === gpu));
  const still = [cpu.data.slice(), gpu.data.slice(), gpu.relief.slice()];
  const f = gpu.panels[key],
    geo = scenes[1].geo[key];
  let bent = 0;
  for (let t = hits[0].t - 0.05; t < hits[0].t + 3; t += t < hits[0].t + 0.5 ? STEP : 0.05) {
    for (const s of scenes) s.update({ hits, clock: t }, camera, STEP);
    ink(cpu, cpu.panels[key], (lift) => {
      lowest = Math.min(lowest, lift);
      highest = Math.max(highest, lift);
    });
    // Las dos versiones mueven la misma tela, y con GPU el dibujo sale de la
    // posición sobre ella, que un golpe no cambia.
    for (let i = 0; i < COUNT; i++) {
      const a = f.edges[0] + i,
        o = cpu.panels[key].edges[0] + i;
      for (let k = 0; k < 3; k++) assert.equal(gpu.data[7 * a + k], cpu.data[7 * o + k]);
      const r = RELIEF * a;
      for (let k = 3; k < 6; k++) assert.equal(gpu.relief[r + k], still[2][r + k]);
      const n = gpu.relief.subarray(r, r + 3);
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-4, 'normal de la lona');
      bent = Math.max(bent, 1 - Math.abs(n[0] * geo.nx + n[2] * geo.nz));
    }
    checks++;
  }
  assert.ok(bent > 0.2, 'las normales siguen a la tela en ' + slug);
  for (const s of scenes) s.update({ hits: [], clock: 0 }, camera, 0);
  assert.deepEqual(cpu.data, still[0]);
  assert.deepEqual(gpu.data, still[1]);
  assert.deepEqual(gpu.relief, still[2], 'normales en su sitio');
}
assert.ok(lowest > 0.002, 'la tela tapa el emblema ' + (100 * lowest).toFixed(1) + ' cm');

// 2. Los palos miden lo que manda la norma, 32 mm como mucho, y giran a ras de
// su propia nieve: también el exterior, que suele estar más alto o más bajo.
let hinge = 0;
const spoke = (b, i, base, u) => {
  // Distancia de un vértice al eje del palo, y su altura a lo largo de él.
  const p = [0, 1, 2].map((k) => b.data[7 * i + k] - base[k]);
  const h = dot(p, u);
  return [
    Math.hypot(
      ...sub(
        p,
        u.map((v) => v * h)
      )
    ),
    h,
  ];
};
for (const c of courses.values()) {
  const b = markers(c),
    scene = new GateHits(b, markerShadows(c), c);
  b.flags.forEach((flag, key) => {
    const geo = scene.geo[key];
    [flag.inner, flag.outer].forEach(([start, end], k) => {
      const n = flag.sides[k],
        ground = c.snow.height(geo.x[k], geo.z[k]);
      hinge = Math.max(hinge, Math.abs(ground - geo.y));
      const base = [geo.x[k], ground, geo.z[k]];
      let level = false;
      for (let i = start; i < end; i++) {
        const [r, h] = spoke(b, i, base, [0, 1, 0]);
        if (i < end - 1) assert.ok(Math.abs(r - (k ? 0.014 : 0.016)) < 5e-4, 'grosor ' + r);
        assert.ok(Math.abs(b.relief[RELIEF * i + 4] - h) < 6e-4);
        level ||= Math.abs(h) < 6e-4;
      }
      assert.ok(level && (end - start) % n === 1, 'el palo gira a ras de nieve');
    });
  });
  checks++;
}
assert.ok(hinge > 0.5, 'hay laderas donde se nota');
// Tumbado sigue siendo un tubo: ni se aplana ni pierde la luz.
{
  const c = courses.get('marmotas'),
    b = markers(c),
    scene = new GateHits(b, markerShadows(c), c);
  const worst = scene.geo.reduce((a, g) => (Math.abs(g.rise) > Math.abs(a.rise) ? g : a));
  const flag = b.flags[worst.key],
    still = b.relief.slice();
  const down = { ux: 0.8, uy: 0.28, uz: Math.sqrt(1 - 0.64 - 0.0784) };
  scene.prepare(worst.key);
  const saved = scene.live.get(worst.key);
  for (const k of [0, 1]) {
    const foot = k ? worst.rise : 0,
      base = [worst.x[k], worst.y + foot, worst.z[k]];
    const [start, rest] = saved.rest[k];
    scene.pole(rest, start, base, down, { x: 0, y: 0, z: 0 }, GATE.tops[k] - foot, saved.facing[k][1]);
    const u = [down.ux, down.uy, down.uz],
      [first, end] = k ? flag.outer : flag.inner;
    for (let i = first + 2 * flag.sides[k]; i < end - 1; i++) {
      const [r, h] = spoke(b, i, base, u);
      const n = [...b.relief.subarray(RELIEF * i, RELIEF * i + 3)];
      assert.ok(Math.abs(r - (k ? 0.014 : 0.016)) < 5e-4 && h > 0.04);
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-5 && Math.abs(dot(n, u)) < 1e-5);
    }
    // El muelle no se mueve de la nieve.
    for (let i = first; i < first + 2 * flag.sides[k]; i++)
      for (let a = 0; a < 3; a++) assert.equal(b.data[7 * i + a], rest[7 * (i - start) + a]);
  }
  scene.restore(worst.key);
  assert.deepEqual(b.relief, still);
  checks++;
}

// 3. El dibujo cabe en la lona y está del derecho: el emblema a lo ancho crece
// hacia la derecha de quien llega en las dos banderas de cada puerta.
for (const patch of PATCHES)
  for (const [x, y] of patch) {
    const h = (GATE.low + GATE.high) / 2 + 0.69 * y;
    assert.ok(Math.abs(0.69 * x) < 0.47 && h > GATE.low + 0.03 && h < GATE.high - 0.03);
  }
for (const c of courses.values()) {
  const b = markers(c);
  for (const f of b.panels) {
    const a = f.edges[0],
      z = a + NU - 1;
    const right =
      (b.data[7 * z] - b.data[7 * a]) * Math.cos(f.p.yaw) +
      (b.data[7 * z + 2] - b.data[7 * a + 2]) * Math.sin(f.p.yaw);
    assert.ok(right * (b.relief[RELIEF * z + 3] - b.relief[RELIEF * a + 3]) > 0.9);
  }
  checks++;
}

// 4. En reposo cada lona cuelga a su manera, siempre la misma, sin exagerar.
let alike = Infinity;
for (const c of courses.values()) {
  const b = markers(c),
    twin = markers(c);
  assert.deepEqual(b.data, twin.data);
  assert.deepEqual(b.relief, twin.relief);
  const shapes = b.panels.map((f) => {
    const { depth, drop } = slack(f.p.d + f.side);
    const out = [];
    for (let j = 0; j < NV; j++)
      for (let k = 0; k < NU; k++) {
        const z = depth(k / (NU - 1), j / (NV - 1));
        assert.ok(z > -0.13 && z < 0.03 && drop(k / (NU - 1)) > -0.02, 'pliegue ' + z.toFixed(3));
        out.push(z);
      }
    return out;
  });
  for (let i = 0; i < shapes.length; i++)
    for (let j = 0; j < i; j++)
      alike = Math.min(alike, Math.max(...shapes[i].map((z, k) => Math.abs(z - shapes[j][k]))));
  checks++;
}
assert.ok(alike > 0.002, 'dos lonas calcadas ' + (1000 * alike).toFixed(1) + ' mm');

// 5. La sombra. Con cada luz, la de los palos arranca en su pie y mide lo que
// dice el sol; la de la lona llega justo a los ejes de los dos, y el lado de
// los palos marcado como cubierto por ella es el que de verdad lo está.
let longest = 0;
for (const light of LIGHTS)
  for (const c of courses.values()) {
    const b = markerShadows(c, light),
      { sun } = b,
      a = b.data;
    const seen = new GateHits(markers(c), b, c).geo;
    b.flags.forEach((flag, key) => {
      const geo = seen[key],
        axis = [[], []];
      [flag.inner, flag.outer].forEach(([start, end], k) => {
        for (let i = 7 * start; i < 7 * end; i += 14) {
          const [x, z] = [(a[i] + a[i + 7]) / 2, (a[i + 2] + a[i + 9]) / 2];
          const [far, h] = [a[i + 4], a[i + 5]];
          axis[k].push([x, z]);
          assert.ok(a[i + 3] < 0 && a[i + 10] > 0 && a[i + 6] === k + 1);
          // El rayo sale del palo a esa altura y acaba en la nieve.
          assert.ok(Math.hypot(x + sun.x * far - geo.x[k], z + sun.z * far - geo.z[k]) < 0.01);
          const miss = geo.y + h - sun.y * far - c.snow.height(x, z);
          assert.ok(Math.abs(miss) < 0.01 || far > 15.9, 'rayo ' + miss.toFixed(3));
          // Ni recortada antes de que acabe la penumbra ni más ancha de lo justo.
          const half = Math.hypot(a[i] - x, a[i + 2] - z);
          assert.ok(half > gauge(k) + 0.00465 * far + 0.05 && half < 0.2);
          longest = Math.max(longest, far);
        }
        const foot = axis[k][0];
        assert.ok(Math.hypot(foot[0] - geo.x[k], foot[1] - geo.z[k]) < 0.02, 'nace en el pie');
      });
      const [start, end] = flag.cloth;
      for (let i = start; i < end; i += 2) {
        assert.equal(a[7 * i + 6], SHEET);
        for (const k of [0, 1]) {
          const q = 7 * (i + k),
            [h, far] = [a[q + 5], a[q + 4]];
          assert.ok(
            Math.hypot(a[q] + sun.x * far - geo.x[k], a[q + 2] + sun.z * far - geo.z[k]) < 0.01 &&
              h > GATE.low - 0.07 &&
              h < GATE.high + 0.07
          );
        }
        // La lona cae del lado positivo de la franja de los dos palos.
        const across = [a[7 * i + 7] - a[7 * i], a[7 * i + 9] - a[7 * i + 2]];
        for (const [k, s] of [
          [0, 1],
          [1, -1],
        ]) {
          const j = 7 * (k ? flag.outer : flag.inner)[0];
          const e = [a[j + 7] - a[j], a[j + 9] - a[j + 2]];
          const side = s * (across[0] * e[0] + across[1] * e[1]);
          assert.ok(side / Math.hypot(...across) / Math.hypot(...e) > -0.15, 'lado de la lona');
        }
      }
    });
    checks++;
  }
// Un palo tumbado de través al sol conserva el ancho de su sombra, y sin lona
// la da él solo.
{
  const c = courses.get('cogulla'),
    hits = pass(c, 8, -1, 1.2, 22),
    shadows = markerShadows(c),
    scene = new GateHits(markers(c), shadows, c);
  const still = shadows.data.slice(),
    tear = hits.find((h) => h.loose),
    flag = shadows.flags[tear.key];
  let slim = Infinity;
  for (let t = hits[0].t; t < tear.t + 3; t += 0.02) {
    scene.update({ hits, clock: t }, camera, 0.02);
    const a = shadows.data;
    [flag.inner, flag.outer].forEach(([start, end], k) => {
      for (let i = start + 2; i < end - 2; i += 2) {
        const q = 7 * i;
        const along = [a[q + 14] - a[q - 14], a[q + 16] - a[q - 12]],
          l = Math.hypot(...along),
          wide = [a[q + 7] - a[q], a[q + 9] - a[q + 2]];
        assert.ok(Number.isFinite(a[q + 4]) && a[q + 4] >= 0);
        if (l > 0.05) slim = Math.min(slim, Math.abs(wide[0] * along[1] - wide[1] * along[0]) / l);
        const torn = t / STEP + 1e-7 >= tear.tick;
        assert.ok(Math.abs(a[q + 6] - (torn ? LONE + gauge(k) : k + 1)) < 1e-5);
      }
    });
  }
  assert.ok(slim > 0.13, 'franja aplastada ' + slim.toFixed(3));
  scene.update({ hits: [], clock: 0 }, camera, 0);
  assert.deepEqual(shadows.data, still);
  checks++;
}

// 6. El arco de meta. Ningún tubo comparte sitio con otro: desde el eje de un
// palo o de un poste hacia fuera sólo se cruza una pared.
function walls(b, x, y, z, reach) {
  const v = (i) => [b.data[7 * i] - x, b.data[7 * i + 1] - y, b.data[7 * i + 2] - z];
  const near = [];
  for (let j = 0; j < b.j; j += 3) {
    const t = [v(b.index[j]), v(b.index[j + 1]), v(b.index[j + 2])];
    if (t.every((p) => p[1] > 0) || t.every((p) => p[1] < 0)) continue;
    if (t.some((p) => Math.hypot(p[0], p[2]) < reach)) near.push(t);
  }
  return [0.3, 1.4, 2.5, 3.6, 4.7, 5.8].map((angle) => {
    const d = [Math.cos(angle), 0, Math.sin(angle)];
    let count = 0;
    for (const [o, p, q] of near) {
      const e1 = sub(p, o),
        e2 = sub(q, o),
        n = cross(d, e2),
        det = dot(e1, n);
      if (Math.abs(det) < 1e-12) continue;
      const u = -dot(o, n) / det,
        w = cross([-o[0], -o[1], -o[2]], e1),
        k = dot(d, w) / det,
        far = dot(e2, w) / det;
      if (u >= 0 && k >= 0 && u + k <= 1 && far > 0 && far < reach) count++;
    }
    return count;
  });
}
const single = (list, label) => assert.ok(list.every((n) => n === 1), label + ': paredes ' + list);
let clearance = Infinity;
for (const [slug, c] of courses) {
  const { finish } = c;
  assert.equal(finish.r, 15);
  const feet = [-1, 1].map((side) => c.at(c.length, 15 * side)),
    top = Math.max(feet[0].y, feet[1].y);
  const [cos, sin] = [Math.cos(finish.yaw), Math.sin(finish.yaw)];
  for (const gpu of [true, false]) {
    const b = markers(c, gpu);
    for (const p of feet) {
      for (const h of [0.3, 1.1, 1.6]) single(walls(b, p.x, p.y + h, p.z, 0.6), slug + ' funda');
      for (const h of [2.4, 3.1, 3.7]) single(walls(b, p.x, p.y + h, p.z, 0.6), slug + ' poste');
      // La funda entra en la nieve por todo su contorno.
      for (let a = 0; a < 6.28; a += 0.5) {
        const snowline = c.snow.height(p.x + arch.PAD * Math.cos(a), p.z + arch.PAD * Math.sin(a));
        assert.ok(snowline > p.y - 0.44, slug + ': la funda no llega a la nieve');
      }
    }
    for (const g of [c.gates[0], c.gates.at(-1)])
      for (const side of [-1, 1]) {
        const p = c.at(g.d, g.offset + side * g.r);
        for (const h of [0.3, 0.6]) single(walls(b, p.x, p.y + h, p.z, 0.3), slug + ' palo');
      }
    // La tela: a 3,8 m en el centro, más alta en los extremos y suelta de los
    // postes, a los que sólo llegan los atados.
    const cloth = [];
    for (let i = 0; i < b.n; i++) {
      const dx = b.data[7 * i] - finish.x,
        dz = b.data[7 * i + 2] - finish.z;
      const x = dx * cos + dz * sin,
        y = b.data[7 * i + 1] - top,
        z = dz * cos - dx * sin;
      if (gpu ? b.relief[RELIEF * i + 5] === BANNER : Math.abs(z) < 0.04 && y > 3 && Math.abs(x) < 14.8)
        cloth.push([x, y]);
    }
    assert.ok(cloth.length > 30, slug + ': falta la pancarta');
    for (const [x, y] of cloth) {
      const up = rise(x, 15);
      assert.ok(y > arch.LOW + up - 1e-3 && y < arch.HIGH + up + 1e-3, slug + ': pancarta a ' + y);
      assert.ok(15 - Math.abs(x) > arch.POST + 0.1, 'la tela atraviesa el poste');
    }
    clearance = Math.min(clearance, ...cloth.map((p) => p[1]));
    if (gpu)
      for (const kind of [FOAM, STEEL])
        assert.ok(b.relief.some((v, i) => i % RELIEF === 5 && v === kind));
  }
  // Con cada luz, la sombra de los dos postes nace en su pie y la de la
  // pancarta es la que da el sol.
  for (const light of LIGHTS) {
    const b = markerShadows(c, light),
      a = b.data,
      { sun } = b;
    const starts = [Infinity, Infinity];
    let cloth = 0;
    for (let i = 0; i < b.n; i++) {
      const [x, y, z, lateral, far, h, kind] = a.subarray(7 * i, 7 * i + 7);
      if (Math.abs(kind - LONE - arch.PAD) < 1e-4)
        feet.forEach((p, k) => (starts[k] = Math.min(starts[k], Math.hypot(x - p.x, z - p.z))));
      if (kind !== BANNER) continue;
      cloth++;
      const at = [finish.x + lateral * cos, finish.z + lateral * sin];
      assert.ok(Math.hypot(x + sun.x * far - at[0], z + sun.z * far - at[1]) < 0.01);
      const miss = top + h + rise(lateral, 15) - sun.y * far - (y - 0.022);
      assert.ok(Math.abs(miss) < 0.01 || far > 39.9, slug + ': sombra de la meta a ' + miss);
    }
    assert.ok(cloth > 60 && Math.max(...starts) < 0.5, slug + ': la meta no da sombra');
  }
  checks++;
}
// El viento: la fórmula del sombreador, leída como JavaScript. En los postes no
// se mueve y en ningún sitio se aparta más de lo previsto.
{
  const body = billow.match(/float billow\(vec2 t\)\{([\s\S]*?)\n\}/)[1];
  const blow = new Function(
    't',
    'breeze',
    'billowing',
    'const {sin}=Math;' + body.replace(/\bfloat /g, 'let ')
  );
  const W = 15 - arch.GAP;
  let widest = 0;
  for (let time = 0; time < 40; time += 0.37)
    for (let x = -W; x <= W + 1e-6; x += W / 40)
      for (const y of [3.8, 4.1, 4.5, 4.9, 5.2]) widest = Math.max(widest, Math.abs(blow({ x, y }, time, 1)));
  assert.ok(widest > 0.09 && widest < BILLOW, 'la pancarta se aparta ' + widest);
  assert.ok(Math.abs(blow({ x: W, y: 4.5 }, 3, 1)) < 1e-9);
  checks++;
}

console.log(
  `Puertas · ${checks} comprobaciones · emblema entre ${(1000 * lowest).toFixed(1)} y ${(1000 * highest).toFixed(0)} mm sobre la tela, en pie, golpeada, suelta y tendida · palos de 32 y 28 mm que giran a ras de su nieve · sombras de hasta ${longest.toFixed(1)} m, desde el pie y sin aplastarse · dos lonas se distinguen en ${(1000 * alike).toFixed(1)} mm o más · la pancarta de meta, a ${clearance.toFixed(2)} m`
);
