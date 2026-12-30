import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { boarding } from '../fuentes/accesos.js';
import { crossing, landing, transfer } from '../fuentes/embarque.js';
import { LIGHTS } from '../fuentes/luz.js';
import { Batches } from '../fuentes/mallas.js';
import { Catalogue } from '../fuentes/taller.js';
import { SeatedRider } from '../fuentes/visitantes.js';

// Proyección transversal de los vértices con las mismas doce componentes
// que usan el sombreador y la transformación de instancias de software.
function reach(pass, lane) {
  const { arr, model } = pass.arms;
  const { c, s, gates } = pass;
  let max = -Infinity;
  for (let arm = 0; arm < 3; arm++) {
    const k = 12 * (lane * 3 + arm);
    for (let i = 0; i < model.data.length; i += 7) {
      const u = model.data[i];
      const v = model.data[i + 1] * arr[k + 11] + model.data[i + 2] * arr[k + 8];
      const x = arr[k] + u * arr[k + 4] + v * arr[k + 6] - gates[4 * lane];
      const z = arr[k + 2] + u * arr[k + 5] + v * arr[k + 7] - gates[4 * lane + 2];
      max = Math.max(max, 0.046 + c * x + s * z);
    }
  }
  return max;
}

// Una manopla podía rozar la varilla superior ya plegada. Inspeccionar
// la distancia de los vértices del visitante y su equipo al eje del tubo.
function clearance(rider, arms, lane) {
  const { arr } = arms;
  const v = rider.data;
  let closest = Infinity;
  for (let k = lane * 36; k < (lane + 1) * 36; k += 12) {
    const u = -arr[k + 6] * arr[k + 8],
      h = -arr[k + 9],
      t = -arr[k + 7] * arr[k + 8];
    for (let j = 0; j < rider.n * 7; j += 7) {
      const x = v[j] - arr[k],
        y = v[j + 1] - arr[k + 1],
        z = v[j + 2] - arr[k + 2];
      const d = Math.max(0, Math.min(0.45, u * x + h * y + t * z));
      closest = Math.min(closest, (x - d * u) ** 2 + (y - d * h) ** 2 + (z - d * t) ** 2);
    }
  }
  return Math.sqrt(closest) - 0.02;
}

export function checkTurnstiles(lines, dem, parts) {
  const models = new Catalogue(parts);
  const source = models.get('torno');
  const original = [source.data.slice(), source.index.slice(), source.normals.slice()];
  const calls = [];
  const batches = new Batches({
    api: {
      memory: { buffer: new ArrayBuffer(12 * 2048 * 4) },
      transforms: () => 0,
      instances: (n, j, count) => calls.push([n, j, count]),
      shadowMesh: (n, j, count) => calls.push([n, j, count]),
    },
    vertex: new Float32Array(7 * 16384),
    faces: new Uint16Array(114688),
  });
  const rider = new SeatedRider();
  const view = { camera: { position: new Vector3() }, renderer: { lighting: LIGHTS[1] }, state: {} };
  let crossings = 0,
    minGap = Infinity,
    maxStep = 0;
  for (const line of lines.filter((l) => l.data.seats)) {
    const n = line.data.seats;
    const a = line.supports[0];
    const zero = (line.travel + line.mount - (line.data.id % 31)) / line.speed;
    const pass = (line.lower = landing(line, false, dem));
    for (const detailed of [true, false]) {
      // Ocultar a los visitantes de la cámara no debe detener el torno.
      const w = {
        batches,
        models,
        dem,
        cpu: !detailed,
        distance: () => -1,
        state: {},
        stats: { platforms: 0, sitting: 0, waiting: 0, leaving: 0 },
      };
      batches.clear();
      boarding(w, line, a, a.yaw, detailed ? 4 : 26, true);
      const { gates, arms } = pass;
      const body = batches.groups.get(detailed ? 'tornoAbatible' : 'lectorAbatible');
      assert.equal(body.used, n + 1);
      assert.ok(body.shaded && !body.animated && arms.shaded && arms.animated);
      if (detailed) {
        assert.equal(body.model.j + 3 * arms.model.j, source.j);
        assert.equal(body.model.n + 3 * arms.model.n, source.n);
        for (const m of [body.model, arms.model]) {
          assert.ok(m.index.every((i) => i < m.n));
          assert.equal(m.normals.length, m.n * 3);
          for (let i = 0; i < m.normals.length; i += 3)
            assert.ok(Math.abs(1 - Math.hypot(...m.normals.subarray(i, i + 3))) < 0.02);
        }
      }
      const sample = (t) => {
        batches.clear(true);
        const phase = line.phase((w.state.seconds = zero + t));
        transfer(w, pass, phase);
        assert.equal(arms.used, n * 3);
        return phase;
      };
      const last = new Float64Array(n);
      for (let frame = -720; frame <= 0; frame++) {
        const phase = sample(frame / 60);
        let close = 0,
          near = 0;
        crossing(pass, phase, (person) => {
          const { along, i } = person;
          const gap = Math.abs(along + 8.85);
          if (gap <= 0.85) close |= 1 << i;
          if (gap < 1.64) near |= 1 << i;
          if (detailed && gap < 0.32 && frame % 5 === 0) {
            view.state.seconds = w.state.seconds;
            for (const strength of [0, 1]) {
              rider.wait(view, person, strength);
              minGap = Math.min(minGap, clearance(rider, arms, i));
            }
          }
        });
        for (let i = 0; i < n; i++) {
          const open = gates[i * 4 + 3];
          if (frame > -720) maxStep = Math.max(maxStep, Math.abs(open - last[i]));
          if (close & (1 << i)) {
            assert.equal(open, 1, line.data.name);
            assert.ok(reach(pass, i) < 0.09, 'Una varilla cruza el paso');
            crossings++;
          } else if (!(near & (1 << i))) {
            assert.equal(open, 0);
            if (last[i] || frame === -720) assert.ok(reach(pass, i) > 0.42, 'Torno sin cerrar');
          }
          last[i] = open;
        }
      }
      sample(-7.09);
      const pose = arms.arr.slice();
      sample(-5.41);
      sample(-7.09);
      assert.deepEqual(arms.arr, pose, 'Rebobinado de las bisagras');
      calls.length = 0;
      batches.paintCPU(true, false, true);
      batches.paintCPU(true, true, true);
      const tripods = [arms.model.n, arms.model.j, n * 3];
      assert.deepEqual(calls, [tripods, tripods], 'Mismas instancias de dibujo y sombra');
    }
    line.lower = null;
  }
  assert.deepEqual([source.data, source.index, source.normals], original);
  assert.ok(crossings > 100 && maxStep > 0 && maxStep < 0.12);
  assert.ok(minGap > 0.005 && Number.isFinite(minGap), 'El equipo corta una varilla');
  console.log(
    'Tornos ·',
    crossings,
    'pasos libres, cierre, rebobinado, mallas y sombras. Margen muestreado en cm',
    (100 * minGap).toFixed(2)
  );
}
