// Auditoría reproducible a lo largo de los ejes. Los Perfil_*.csv se
// obtienen sobre el MDT de 50 cm antes de acondicionar la superficie.
// Usar las mismas coordenadas para comparar suelo, nieve y contacto evita
// confundir redondear una curva con cambiar la inclinación de esa ladera.
import { readFileSync, writeFileSync } from 'node:fs';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { Rig } from '../fuentes/camara.js';
import { SkiRun } from '../fuentes/esqui.js';
const source = (name) => new URL('../datos/' + name, import.meta.url);
const read = (name) => readFileSync(source(name), 'utf8');
const terrain = JSON.parse(read('circuitos.json'));
const paths = JSON.parse(read('referencias.json')).paths;
const rad = 180 / Math.PI;
const round = (n) => +n.toFixed(4);
const degrees = (x) => Math.atan(x) * rad;
const p95 = (a) => a.slice().sort((x, y) => x - y)[Math.ceil(0.95 * a.length) - 1];
const report = [];
// El informe de mediciones (herramientas/mediciones.py) cubre las cuatro
// pistas medidas en el navegador. Las nuevas no tienen esas mediciones.
const measured = ['ampriu', 'labert', 'cogulla', 'marmotas'];
for (const def of CIRCUITS.filter((c) => measured.includes(c.slug))) {
  const snow = new PreparedSnow(terrain[def.id]);
  const course = new Course(paths, snow, def);
  const run = new SkiRun(course, 'libre');
  const rig = new Rig({ get: (x, z) => snow.height(x, z) });
  rig.resize(2560, 1600);
  const rows = read('Perfil_' + def.title + '.csv')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const [distance, travel, e, n, h] = line.split(',').map(Number);
      const x = e - 300500,
        z = 4715250 - n;
      return { distance, travel, x, z, h, snow: snow.height(x, z), contact: snow.contactHeight(x, z) };
    });
  const last = rows.at(-1),
    first = rows[0];
  const slope = (a, b, key) => (a[key] - b[key]) / (b.distance - a.distance);
  const profile = rows.map(({ distance, h, snow, contact }) => [distance, h, round(snow), round(contact)]);
  const heights = ['h', 'snow', 'contact'];
  const windows = [];
  for (const span of [5, 10, 25, 50]) {
    const values = [];
    for (let i = 0; i < rows.length - 1 - span; i++) {
      const a = rows[i],
        b = rows[i + span];
      const angles = heights.map((key) => degrees(slope(a, b, key)));
      values.push({ d: a.distance, angles });
    }
    const maxima = heights.map((_, i) =>
      values.reduce((best, p) => (p.angles[i] > best.angles[i] ? p : best))
    );
    const top = maxima[0];
    const errors = values.map(({ angles }) => Math.abs(angles[2] - angles[0]));
    const max = maxima.map(({ angles }, i) => round(angles[i]));
    const percent = round(Math.tan(top.angles[0] / rad) * 100);
    const mid = top.d + span / 2;
    run.place(mid, 16);
    const views = [false, true].map((chase) => {
      rig.ski(run, 1 / 60, chase, true);
      const yaw = run.yaw,
        eye = rig.cam.position;
      const onGround = (m) => {
        const x = run.x + Math.sin(yaw) * m,
          z = run.z - Math.cos(yaw) * m;
        const p = rig.project(x, snow.height(x, z), z);
        return p ? round(p.y / rig.h) : null;
      };
      return {
        chase,
        pitch: round(rig.pitch * rad),
        fov: round(rig.cam.fov),
        sight: round(rig.pitch * rad - run.slope * rad),
        height: round(eye.y - snow.height(eye.x, eye.z)),
        y15: onGround(15),
        y40: onGround(40),
      };
    });
    const window = {
      span,
      start: top.d,
      max,
      atPeak: top.angles.map(round),
      percent,
      p95: round(p95(errors)),
      worst: round(Math.max(...errors)),
      views,
    };
    windows.push(window);
    if (span === 50 || span === 10)
      console.log(
        def.title,
        span + ' m',
        top.d,
        window.atPeak,
        'P95',
        window.p95,
        'máx',
        window.worst,
        'ángulo relativo',
        views.map((v) => v.sight)
      );
  }
  const drop = heights.map((k) => round(first[k] - last[k]));
  report.push({
    id: def.id,
    name: def.title,
    drop,
    length: last.distance,
    travel: last.travel,
    windows,
    profile,
  });
}
if (process.argv.includes('--guardar'))
  writeFileSync(source('pendientes.json'), JSON.stringify(report) + '\n');
