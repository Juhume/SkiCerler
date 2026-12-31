import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Rig } from '../fuentes/camara.js';
import { CIRCUITS } from '../fuentes/circuitos.js';
import { Course, PreparedSnow } from '../fuentes/pista.js';
import { SkiRun } from '../fuentes/esqui.js';
import { Ground, GroundSwitch } from '../fuentes/relieve.js';

const read = (name) => readFileSync(new URL('../datos/' + name, import.meta.url), 'utf8');
const terrain = JSON.parse(read('circuitos.json'));
const paths = JSON.parse(read('referencias.json')).paths;
// Los rellanos de herramientas/rellanos.py son nieve añadida a propósito.
// Se suman al MDT en bruto de los CSV para medir solo lo que hace el filtro.
const patches = JSON.parse(read('rellanos.json'));
const deg = 180 / Math.PI;
let checked = 0;
for (const def of CIRCUITS) {
  const snow = new PreparedSnow(terrain[def.id]);
  const course = new Course(paths, snow, def);
  const fill = patches[def.id] && new PreparedSnow({ ...patches[def.id], step: 1, base: 0 });
  const control = read('Perfil_' + def.title + '.csv')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((txt) => {
      const [d, , e, n, h] = txt.split(',').map(Number);
      const x = e - 300500,
        z = 4715250 - n;
      return { d, h: h + (fill ? fill.contactHeight(x, z) : 0), contact: snow.contactHeight(x, z) };
    });
  const loss = (key) => control[0][key] - control.at(-1)[key];
  assert.ok(Math.abs(loss('h') - loss('contact')) < 0.12, 'Cambio de desnivel en ' + def.title);
  for (let i = 50; i < control.length; i++) {
    const a = control[i - 50],
      b = control[i];
    const slope = (key) => Math.atan((a[key] - b[key]) / (b.d - a.d)) * deg;
    const diff = Math.abs(slope('h') - slope('contact'));
    assert.ok(diff < 0.56, def.title + ' · diferencia de ' + diff + '° en 50 m');
    checked++;
  }
  // Comprobar la geometría emitida por los dos tamaños de malla de juego.
  const survey = {
    snow,
    detailed: false,
    tiles: new Map(),
    grid: () => ({ h: [], n: 1, step: 4, extent: 4096 }),
    base: () => 0,
  };
  for (const cells of [16, 32]) {
    const ground = new Ground(survey, cells);
    for (let d = 0; d < course.length; d += 73) {
      const p = course.at(d),
        x = Math.floor(p.x / cells) * cells,
        z = Math.floor(p.z / cells) * cells;
      const { out } = ground.create(x, z, 1, -1);
      for (let j = 0; j < out.length; j += 7) {
        const err = Math.abs(out[j + 1] - snow.height(out[j], out[j + 2]));
        if (err > 0.0002) assert.fail('El relieve dibujado se apartó de la pista en ' + err + ' m');
      }
    }
  }
  // Comprobar la línea de visión a lo largo del eje desde ambas cámaras.
  const run = new SkiRun(course, 'libre');
  const rig = new Rig({ get: (x, z) => snow.height(x, z) });
  rig.resize(2560, 1600);
  rig.ski(run, 0, false, true);
  // El mapa se puede redibujar o se puede pulsar Esquiar mientras el
  // navegador prepara los bloques. Una precarga interrumpida debe producir
  // la misma geometría, sin importar qué elementos estaban ya en la caché.
  for (const [cells, range] of [
    [32, 232],
    [16, 96],
  ]) {
    const empty = {
      ...survey,
      snow: null,
      get(x, z) {
        return this.snow?.height(x, z) ?? 0;
      },
    };
    const base = new Ground({ ...empty, snow }, cells, range);
    const warm = new Ground(empty, cells, range);
    const start = warm.preload(rig.cam, snow, range);
    assert.ok(!start.next().done);
    assert.equal(warm.dem.snow, null);
    assert.equal(warm.visible.length, 0);
    if (cells === 32) while (!start.next().done) {}
    else start.return();
    warm.dem.snow = snow;
    const expected = base.update(rig.cam),
      real = warm.update(rig.cam);
    assert.ok(real.length > 0 && real.length === expected.length);
    if (cells === 32) assert.equal(warm.stats.generated, 0);
    else assert.ok(warm.stats.generated > 0);
    for (let i = 0; i < real.length; i++) assert.deepEqual(real[i].out, expected[i].out);
    // Al cambiar de calidad, nunca soltar la malla anterior hasta tener
    // preparada la nueva. Comprobar la cancelación y la identidad de la nieve.
    const transition = new GroundSwitch();
    const next = new Ground(empty, cells, range);
    assert.ok(transition.select(base, rig.cam, false) === base);
    assert.ok(transition.select(next, rig.cam, true) === base);
    assert.ok(transition.prepared > 0 && transition.prepared <= 48);
    assert.ok(transition.select(base, rig.cam, true) === base && !transition.work);
    let frame = 0;
    while (transition.select(next, rig.cam, true) !== next) {
      assert.ok(transition.prepared <= 48);
      assert.ok(++frame < 300);
    }
    const switched = next.update(rig.cam);
    assert.equal(next.generated, 0);
    assert.equal(switched.length, expected.length);
    for (let i = 0; i < switched.length; i++) assert.deepEqual(switched[i].out, expected[i].out);
    empty.snow = null;
    assert.ok(transition.select(warm, rig.cam, true) === warm && !transition.work);
  }
  for (const [w, h] of [
    [2560, 1600],
    [390, 800],
    [1920, 1080],
  ]) {
    rig.resize(w, h);
    for (let d = 0; d < course.length; d += 4) {
      for (const [speed, crouch] of [
        [16, 0],
        [70 / 3.6, 0.66],
        [30, 0.66],
      ]) {
        run.place(d, speed);
        run.crouch = crouch;
        run.tuck = crouch ? 1 : 0;
        for (const chase of [false, true]) {
          rig.ski(run, 1 / 60, chase, true);
          assert.ok(rig.p.y - snow.height(rig.p.x, rig.p.z) >= 0.889, 'La cámara roza la nieve');
          const ahead = course.at(Math.min(course.length, d + 18));
          const forward = rig.project(ahead.x, ahead.y, ahead.z);
          if (d < course.length - 18) {
            assert.ok(
              forward && forward.y > 0 && forward.y < h,
              'El eje sale de la vista en ' + def.title + ' ' + d + ' m'
            );
          }
          if (chase) {
            const foot = rig.project(run.x, run.y, run.z);
            assert.ok(foot && foot.y > 0 && foot.y < 0.91 * h, 'Encuadre del esquiador');
          }
        }
      }
    }
  }
}

// En dos planos uniformes el ángulo de la pista debe cambiar en pantalla.
// Si se alinea el eje óptico con la nieve, ambas fugas se superponen.
for (const chase of [false, true]) {
  const rig = new Rig({});
  rig.resize(1920, 1080);
  function observe(degrees) {
    const pitch = -degrees / deg,
      g = Math.tan(pitch);
    const snow = { height: (x, z) => 2000 - g * z, grade: () => g };
    const s = {
      x: 0,
      z: 0,
      y: 2000,
      yaw: 0,
      turn: 0,
      airTurn: 0,
      bank: 0,
      skiAngle: 0,
      speed: 16,
      pitch,
      roll: 0,
      pressure: 0.5,
      crouch: 0,
      flex: 0,
      flexRate: 0,
      push: 0,
      height: 0,
      snow,
    };
    rig.ski(s, 1 / 60, chase, true);
    const p = rig.project(0, snow.height(0, -35), -35);
    return p.y / rig.h;
  }
  const easy = observe(10),
    steep = observe(35);
  assert.ok(steep - easy > 0.085, 'La cámara ha perdido la referencia de la pendiente');
}
console.log(checked + ' tramos de 50 m, relieve a escala y referencia del horizonte verificados');
