import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { roofEdge } from '../fuentes/refugios.js';

const stepped = JSON.parse(readFileSync(new URL('../datos/estacion.json', import.meta.url))).houses.filter(
  (h) => h.steps
);
assert.equal(stepped.length, 4);

function projection([x, z], [a, b], [u, v]) {
  const dx = u - a,
    dz = v - b;
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  if (Math.hypot(x - a - dx * t, z - b - dz * t) < 0.0017) return t;
}
const edges = (loop) => loop.map((a, i) => [a, loop[(i + 1) % loop.length]]);
const area = (loop) =>
  Math.abs(edges(loop).reduce((sum, [[x, z], [u, v]]) => sum + x * v - z * u, 0)) * 0.5;
const mix = (a, b, t) => a + (b - a) * t;
let count = 0,
  steps = 0,
  checks = 0;
for (const h of stepped) {
  const footprint = edges(h.base);
  const triangles = h.roof.map((tri) => tri.map(([x, y, z]) => [x, z, y]));
  const roof = triangles.flatMap(edges);
  count += triangles.length;
  steps += h.steps.length;
  const coverage = triangles.reduce((s, t) => s + area(t), 0);
  assert.ok(Math.abs(coverage - area(h.base)) < 0.055, 'Área en planta de ' + h.id);
  for (const [a, b] of footprint) {
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const p = roofEdge(h.roof, a, b, h.eave);
    assert.ok(
      p.length >= 2 && Math.abs(p[0].t) < 0.002 && Math.abs(p.at(-1).t - l) < 0.002,
      'Alero incompleto en ' + h.id
    );
    assert.ok(p.every(({ t, y }, i) => Number.isFinite(y) && (!i || p[i - 1].t <= t)));
  }

  // Los bordes de dos naves pueden coincidir sólo en parte. En cada
  // intervalo común hace falta otra cara o un muro que una ambas cotas.
  for (const edge of roof) {
    const [a, b] = edge;
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cuts = [0, 1];
    for (const [c] of roof) {
      const t = projection(c, a, b);
      if (t !== undefined) cuts.push(t);
    }
    cuts.sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) {
      if ((cuts[i] - cuts[i - 1]) * length < 0.005) continue;
      for (const f of [0.23, 0.5, 0.77]) {
        const t = mix(cuts[i - 1], cuts[i], f);
        const point = a.map((x, j) => mix(x, b[j], t));
        if (footprint.some(([c, d]) => projection(point, c, d) !== undefined)) continue;
        checks++;
        const neighbor = roof.some((other) => {
          if (other === edge) return false;
          const [c, d] = other;
          const r = projection(point, c, d);
          if (r === undefined) return false;
          const y = mix(c[2], d[2], r);
          if (Math.abs(y - point[2]) < 0.009) return true;
          return h.steps.some(([e, g]) => {
            const u = projection(point, e, g);
            if (u === undefined) return false;
            const bottom = mix(e[2], g[2], u),
              top = mix(e[3], g[3], u);
            return (
              Math.abs(Math.min(y, point[2]) - bottom) < 0.01 &&
              Math.abs(Math.max(y, point[2]) - top) < 0.01
            );
          });
        });
        assert.ok(
          neighbor,
          'Junta abierta en ' + h.id + ' en ' + point.map((v) => v.toFixed(3)).join(', ')
        );
      }
    }
  }
}
console.log(
  'Cubiertas · ' +
    stepped.length +
    ' edificios, ' +
    count +
    ' triángulos, ' +
    steps +
    ' muros y ' +
    checks +
    ' comprobaciones de juntas'
);
