import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Rig } from '../fuentes/camara.js';
import { Vector3 } from 'three';
// Sobre un plano inclinado seguimos 16 puntos fijos de nieve a los lados
// del esquiador. Un rayo desde cada punto de pantalla encuentra la nieve.
// Tras avanzar exactamente v/60 metros sobre la ladera proyectamos el
// mismo punto de mundo. Así el movimiento se mide en píxeles por imagen.
function medir(chase, grados, v, ancho = 1920, alto = 1080, estable = false, tuck = 1, Camera = Rig) {
  const pitch = (-grados * Math.PI) / 180;
  const g = Math.tan(pitch),
    rig = new Camera({});
  rig.resize(ancho, alto);
  const s = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    turn: 0,
    airTurn: 0,
    bank: 0,
    skiAngle: 0,
    speed: v / 3.6,
    pitch,
    roll: 0,
    pressure: 0.5,
    crouch: 0.66 * tuck,
    flex: 0,
    flexRate: 0,
    push: 0,
    height: 0,
    snow: { height: (x, z) => -z * g, grade: () => g },
  };
  const step = 1 / 60;
  rig.ski(s, step, chase, true, estable);
  const rays = [];
  for (const horizontal of [-0.7, -0.58, 0.58, 0.7]) {
    for (const fraction of [0.66, 0.7, 0.74, 0.78]) {
      const vertical = 1 - 2 * fraction;
      const ray = new Vector3(horizontal, vertical, 0.5).unproject(rig.cam).sub(rig.p);
      const dist = -(rig.p.y + rig.p.z * g) / (ray.y + ray.z * g);
      assert.ok(dist > 0);
      const onSnow = rig.p.clone().addScaledVector(ray, dist);
      assert.ok(Math.abs(onSnow.y - s.snow.height(onSnow.x, onSnow.z)) < 1e-8);
      const px = onSnow.clone().project(rig.cam);
      rays.push({ px, onSnow });
    }
  }
  s.z -= s.speed * step * Math.cos(pitch);
  s.y = s.snow.height(0, s.z);
  const cameraBefore = rig.p.clone();
  const height = rig.p.y + g * rig.p.z;
  const r = rig.p.z;
  const fov = rig.cam.fov;
  rig.ski(s, step, chase, false, estable);
  assert.ok(
    Math.abs(cameraBefore.distanceTo(rig.p) - s.speed * step) < 1e-7,
    'La cámara acompaña el avance real'
  );
  assert.ok(Math.abs(rig.cam.fov - fov) < 1e-7);
  let flow = 0;
  for (const { px, onSnow } of rays) {
    const proj = onSnow.project(rig.cam);
    if (v <= 70 && ancho === 1920)
      assert.ok(Math.max(Math.abs(proj.x), Math.abs(proj.y)) < 1, 'Punto de referencia fuera de la vista');
    flow += Math.hypot(((proj.x - px.x) * ancho) / 2, ((proj.y - px.y) * alto) / 2);
  }
  return { chase, grados, v, estable, flow: flow / rays.length, height, r, fov };
}

// Mismo ensayo de 70 km/h a 60 Hz en 1920 × 1080 con la cámara anterior.
// Filas de 10°, 20° y 35°. Orden de las columnas, ojos y seguimiento.
const previous = [
  [136.666, 33.151],
  [115.261, 25.033],
  [85.391, 12.534],
];
// El ZIP se puede probar de forma independiente. Con una copia de v1.0.0
// se puede, además, repetir la proyección original y verificar las cifras.
const param = process.argv.indexOf('--anterior');
const Original =
  param < 0
    ? null
    : (await import(pathToFileURL(resolve(process.argv[param + 1], 'fuentes/camara.js')))).Rig;
const records = [];
for (const chase of [false, true]) {
  for (const [index, angle] of [10, 20, 35].entries()) {
    const old = previous[index][+chase];
    if (Original) {
      const observed = medir(chase, angle, 70, 1920, 1080, false, 1, Original);
      assert.equal(+observed.flow.toFixed(3), old);
    }
    const now = medir(chase, angle, 70);
    const ratio = now.flow / old;
    assert.ok(
      ratio > (chase ? 1.4 : 1.15) && ratio < (chase ? 1.84 : 1.3),
      'Ganancia de movimiento lateral sin exagerar'
    );
    records.push({ angle, chase, old, flow: +now.flow.toFixed(3) });
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1600],
      [390, 800],
    ]) {
      for (const tuck of [0, 1]) {
        let current = -1,
          fov = 0;
        for (const speed of [0, 10, 35, 50, 70, 80, 90, 110]) {
          const pose = medir(chase, angle, speed, w, h, false, tuck);
          assert.ok(pose.flow > current && Math.abs(pose.flow) < w, 'Flujo progresivo');
          assert.ok(pose.fov >= fov && pose.fov <= 92);
          assert.ok(pose.height >= 0.89 && pose.height <= 2.5);
          if (!speed) assert.ok(pose.flow < 1e-6);
          current = pose.flow;
          fov = pose.fov;
        }
        const stable = medir(chase, angle, 70, w, h, true, tuck);
        const stopped = medir(chase, angle, 0, w, h, true, tuck);
        assert.equal(stable.fov, stopped.fov, 'Cámara estable sin zoom');
        assert.ok(Math.abs(stable.height - stopped.height) < 1e-7);
        assert.ok(stable.flow < medir(chase, angle, 70, w, h, false, tuck).flow);
      }
    }
  }
}
if (process.argv.includes('--json')) console.log(JSON.stringify(records));
else
  console.log(
    'Movimiento de 16 referencias en tres pendientes, ambas cámaras, tres pantallas y modo estable verificados'
  );
