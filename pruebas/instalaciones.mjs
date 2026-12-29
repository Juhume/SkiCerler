import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { Resort } from '../fuentes/estacion.js';
import { ViewEnvelope } from '../fuentes/visibilidad.js';

// Recorrer también los postes fuera del encuadre para construir la referencia,
// sin agrupar por sectores ni compartir lecturas entre dos puntos de vista.
export function checkSigns(signs, courses, survey) {
  const camera = new PerspectiveCamera(66, 16 / 9, 0.12, 31000);
  const tanX = 1 / camera.projectionMatrix.elements[0],
    tanY = 1 / camera.projectionMatrix.elements[5];
  let probes = 0,
    exhaustive = 0,
    reads = 0,
    delta = 0;
  const actual = [];
  const w = {
    camera,
    tanX,
    tanY,
    padX: Math.hypot(1, tanX),
    padY: Math.hypot(1, tanY),
    view: camera.matrixWorldInverse.elements,
    envelope: new ViewEnvelope(),
    state: { skiing: true, freeSki: true },
    stats: {},
    quality: 1,
    revision: 10,
    dem: {
      base(x, z) {
        reads++;
        return survey.base(x, z) + delta;
      },
      get(x, z) {
        reads++;
        return survey.get(x, z) + 2 * delta;
      },
    },
    distance: Resort.prototype.distance,
    distanceAtGround(...args) {
      probes++;
      return Resort.prototype.distanceAtGround.call(this, ...args);
    },
    cards: { add() {} },
    batches: {
      use(key) {
        return {
          add(x, y, z, yaw, width, height, len, dy, light, d) {
            if (key === 'redCinta' || key === 'redMalla') actual.push([key, x, y, z, yaw, len, dy, d]);
            else actual.push([x, y, z, d]);
          },
        };
      },
    },
  };
  for (const cpu of [true, false]) {
    w.cpu = cpu;
    const range = cpu ? 265 : 601,
      fine = cpu ? 58 : 146;
    for (const course of courses) {
      for (let i = 0; i <= 20; i++) {
        const { x, y, z, yaw } = course.at((i * course.length) / 20);
        camera.position.set(x, y + 1.6, z);
        camera.rotation.set(-0.2, -yaw + (i % 5 === 3 ? Math.PI : 0), 0, 'YXZ');
        camera.updateMatrixWorld();
        w.envelope.capture(camera, !cpu);
        if (i % 7 === 0) {
          w.revision++;
          delta += 0.17;
        }
        const expected = [];
        const ground = (p) => survey.get(p.x, p.z) + 2 * delta;
        const place = (p, r, limit = range) => {
          exhaustive++;
          const d = w.distance(p.x, survey.base(p.x, p.z) + delta + 1, p.z, r, range);
          if (d < 0 || d > limit) return -1;
          expected.push([p.x, ground(p), p.z, d]);
          return d;
        };
        for (const p of signs.boards) place(p, 5);
        for (const p of signs.badges) place(p, 3, range * 0.62);
        for (const p of signs.poles) place(p, 2, cpu ? 121 : 208);
        for (const p of signs.guns) place(p, p.lance ? 8 : 4);
        for (const parts of signs.nets) {
          for (let j = 0; j < parts.length; j++) {
            const a = parts[j],
              b = parts[j + 1],
              d = place(a, 7, range * 0.62);
            if (!b || d < 0) continue;
            const dx = b.x - a.x,
              dz = b.z - a.z;
            const span = [
              a.x,
              ground(a),
              a.z,
              Math.atan2(dx, -dz),
              Math.hypot(dx, dz),
              ground(b) - ground(a),
              d,
            ];
            expected.push(['redCinta', ...span]);
            if (d < fine * 1.58) expected.push(['redMalla', ...span]);
          }
        }
        for (let pass = 0; pass < 2; pass++) {
          actual.length = 0;
          const before = reads;
          signs.place(w);
          assert.deepEqual(actual, expected);
          if (pass) assert.equal(reads, before, 'Repetir la vista no debe volver a leer el terreno');
        }
      }
    }
  }
  assert.ok(probes < exhaustive); // Dos pasadas agrupadas cuestan menos que una exhaustiva.
  console.log(
    'Balizas y redes ·',
    probes,
    'pruebas de distancia frente a',
    2 * exhaustive,
    'sin agrupación'
  );
}

export function checkDistantChairs(lifts) {
  let searches = 0,
    carriers = 0;
  const lines = lifts.lines.filter((l) => l.data.seats);
  const times = [0, 98.324, -2.64, 15.07];
  for (const line of lines) {
    const route = Object.create(line);
    const positions = new Set();
    route.point = (...args) => {
      const p = line.point(...args);
      positions.add(p);
      return p;
    };
    route.visible = line.spans.map((b) => ({ ...b, range: 540 }));
    for (const seconds of times) {
      const actual = [];
      const w = {
        state: { seconds },
        stats: { carriers: 0 },
        batches: {
          use(key) {
            searches++;
            assert.equal(key, 'silla' + line.data.seats + '-2-0false-0');
            return { hinge: (...args) => actual.push(args) };
          },
        },
      };
      lifts.chairs(w, route);
      assert.equal(actual.length, line.amount);
      assert.equal(w.stats.carriers, line.amount);
      const phase = line.phase(seconds);
      const offset = phase - Math.floor(phase / line.spacing) * line.spacing;
      for (let i = 0; i < line.amount; i++) {
        const p = line.position(offset + i * line.spacing);
        assert.deepEqual(actual[i], [p.x, p.y, p.z, p.yaw, p.pitch, 540]);
      }
      carriers += actual.length;
    }
    assert.equal(positions.size, 1, 'Las sillas del lote pueden compartir la posición temporal');
    assert.notEqual(
      line.position(0),
      line.position(0),
      'Las consultas de cámara necesitan copias independientes'
    );
  }
  assert.equal(searches, times.length * lines.length);
  console.log('Sillas lejanas ·', carriers, 'posiciones y suspensiones con', searches, 'búsquedas de lote');
}
