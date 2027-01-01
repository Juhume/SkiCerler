// En Cine ninguna lona, en pie o doblada por un golpe, tapa a quien baja.
// Se baja cada pista con la guía, se sigue al realizador y, en cada imagen,
// se buscan las lonas que cortan la línea entre la cámara y el cuerpo. Sobre
// el punto de la lona que tapa se repite el tramado de `lightSkier`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3, Vector4 } from 'three';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun, STEP } from '../fuentes/esqui.js';
import { Survey } from '../fuentes/dem.js';
import { Rig } from '../fuentes/camara.js';
import { Take } from '../fuentes/toma.js';
import { Director } from '../fuentes/realizacion.js';
import { gatePanels, replayPanel, GATE } from '../fuentes/golpes.js';
import { revealSubject } from '../fuentes/sombras.js';
import { bannerGap } from '../fuentes/arco.js';

const get = (name) => JSON.parse(readFileSync(new URL('../datos/' + name + '.json', import.meta.url)));
const { paths } = get('referencias'),
  snows = get('circuitos');
const dem = new Survey(get('ligero'));
const rig = new Rig(dem);
rig.resize(1280, 720);
const director = new Director({ dem, rig, stable: false, w: 1280, h: 720 });
const gates = { material: { uniforms: { subject: { value: new Vector4() }, subjectTop: { value: new Vector3() } } } };
const uniforms = gates.material.uniforms;

// Möller–Trumbore: distancia relativa por el rayo o -1.
function hit(o, d, a, b, c) {
  const e1 = b.clone().sub(a),
    e2 = c.clone().sub(a);
  const p = d.clone().cross(e2),
    det = e1.dot(p);
  if (Math.abs(det) < 1e-9) return -1;
  const s = o.clone().sub(a),
    u = s.dot(p) / det;
  if (u < 0 || u > 1) return -1;
  const q = s.cross(e1),
    v = d.dot(q) / det;
  if (v < 0 || u + v > 1) return -1;
  return e2.dot(q) / det;
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Lo mismo que `clearing()` y `keep` en el programa de las puertas.
function keep(x, cam) {
  const near = smooth(0.34, 0.8, x.distanceTo(cam.position));
  const { x: sx, y: sy, z: depth, w: r } = uniforms.subject.value;
  const top = uniforms.subjectTop.value;
  if (r <= 0) return near;
  const view = x.clone().applyMatrix4(cam.matrixWorldInverse);
  const front = smooth(0.3, 0.9, depth + view.z);
  const ndc = x.clone().project(cam);
  const p = [ndc.x * top.z, ndc.y],
    a = [sx * top.z, sy],
    ab = [top.x * top.z - a[0], top.y - a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / Math.max(ab[0] ** 2 + ab[1] ** 2, 1e-8)));
  const gap = Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t) / r;
  return near * (1 - 0.72 * front * (1 - smooth(0.8, 1.5, gap)));
}

const report = [];
let worstLeft = 0,
  nearest = Infinity;
for (const def of CIRCUITS) {
  const course = new Course(paths, new PreparedSnow(snows[def.id]), def);
  dem.snow = course.snow;
  const run = new SkiRun(course, 'guia', undefined, 'pista');
  run.take = new Take(run);
  while (!run.completed && run.clock < 170) run.advance(1 / 60, { tuck: true });
  const take = run.take,
    panels = gatePanels(course);
  const byKey = new Map();
  for (const h of run.hits) {
    if (!byKey.has(h.key)) byKey.set(h.key, []);
    byKey.get(h.key).push(h);
  }
  const cache = new Map();
  director.start({ index: def.id % 4, route: { key: def.slug } }, run);
  let prev = null,
    covered = 0,
    bent = 0,
    left = 0;
  for (let i = take.first; i < take.count; i++) {
    const t = take.time(i),
      s = take.sample(t);
    const external = director.ski(s, course, prev === null ? 0 : t - prev, false);
    prev = t;
    if (!external) continue;
    const cam = rig.cam;
    cam.updateMatrixWorld();
    const gap = bannerGap(course, cam.position);
    nearest = Math.min(nearest, gap);
    assert.ok(gap > 0.5, `${def.slug}: la cámara pasa a ${gap.toFixed(2)} m de la pancarta de meta`);
    revealSubject(gates, cam, s, true);
    const eye = cam.position.clone();
    let hidden = 0,
      shown = 0,
      bentHere = false;
    for (const geo of panels) {
      const cx = 0.5 * (geo.x[0] + geo.x[1]) - s.x,
        cz = 0.5 * (geo.z[0] + geo.z[1]) - s.z;
      if (cx * cx + cz * cz > 900) continue;
      const list = byKey.get(geo.key);
      let poles = [{ ux: 0, uy: 1, uz: 0 }, { ux: 0, uy: 1, uz: 0 }],
        struck = false;
      if (list) {
        const st = replayPanel(geo, list, Math.floor(t / STEP), cache.get(geo.key));
        if (st) {
          cache.set(geo.key, st);
          poles = st.poles;
          struck = !st.idle || poles.some((p) => p.uy < 0.999);
        }
      }
      const corner = (k, h) => new Vector3(geo.x[k] + poles[k].ux * h, geo.y + poles[k].uy * h, geo.z[k] + poles[k].uz * h);
      const A = corner(0, GATE.low),
        B = corner(1, GATE.low),
        C = corner(1, GATE.high),
        D = corner(0, GATE.high);
      for (const height of [0.2, 0.55, 0.9, 1.2, 1.5]) {
        const P = new Vector3(s.x, s.y + height * (1 - 0.22 * s.crouch), s.z);
        const d = P.clone().sub(eye),
          length = d.length();
        let k = hit(eye, d, A, B, C);
        if (k < 0) k = hit(eye, d, A, C, D);
        if (!(k > 0 && k < 1 && (1 - k) * length > 0.6)) continue;
        hidden++;
        if (struck) bentHere = true;
        // Tapa si en ese punto sobrevive más de un tercio del tramado.
        const left = keep(eye.clone().addScaledVector(d, k), cam);
        worstLeft = Math.max(worstLeft, left);
        if (left > 1 / 3) shown++;
      }
    }
    if (hidden >= 2) {
      covered++;
      if (bentHere) bent++;
      if (shown >= 2) left++;
    }
  }
  report.push(`${def.slug} ${covered} imágenes tapadas (${bent} con la lona doblada), ${left} siguen tapadas`);
  assert.ok(covered > 0 || def.slug !== 'ampriu', 'Ampriu tiene que pasar por detrás de la puerta 4');
  assert.equal(left, 0, def.slug + ': la lona sigue tapando a quien baja');
}
// En la foto y en «Ver puerta» las lonas se dibujan tal cual.
revealSubject(gates, rig.cam, { x: 0, y: 0, z: 0 }, false);
assert.equal(uniforms.subject.value.w, 0);
assert.equal(revealSubject({ material: { uniforms: {} } }, rig.cam, { x: 0, y: 0, z: 0 }, true), false);
console.log('Lonas en Cine ·', report.join(' · '), '· tramado que queda, como mucho', worstLeft.toFixed(2), '· la pancarta de meta, a', nearest.toFixed(1), 'm de la cámara');
