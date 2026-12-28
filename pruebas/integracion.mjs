import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const instrument = readFileSync(new URL('./medicion.js', import.meta.url), 'utf8');

// Un segundo recto. El instante del impacto cae dentro de un paso de física
// de 1/120 s y normalmente también entre dos imágenes. El resultado exacto se
// obtiene sin consultar al juego. Variar la escala sirve de control negativo.
function measure(hz, impact, scale = 1) {
  let now = 0;
  let step = 0;
  const hud = { textContent: '' };
  const rider = {
    x: 0,
    y: 0,
    z: 0,
    d: 0,
    clock: 1,
    recovered: 0,
    maxSpeed: 20,
    airborne: true,
    speed: 20,
    completed: false,
    step() {
      const t = step / 120;
      const next = ++step / 120;
      this.clock = next + 1;
      this.flight = null;
      if (t < impact && impact <= next) {
        this.flight = { forward: 20, up: 0, df: 0, du: 0, until: (impact - t) * 120 };
        this.airborne = false;
        this.speed = 12;
      }
    },
  };
  const originalStep = rider.step;
  const app = {
    render: { render() {}, canvas: { width: 2560, height: 1600 } },
    resort: { stats: {} },
    view: 'race',
    run: rider,
    sports: { run: rider },
    photo: {},
    count: 0,
    tick(t) {
      const elapsed = t / 1000;
      while (step < Math.round(120 * elapsed)) this.run.step();
      rider.x = scale * (20 * Math.min(elapsed, impact) + 12 * Math.max(0, elapsed - impact));
      hud.textContent = String(Math.round(3.6 * rider.speed));
      this.render.render();
    },
  };
  const scope = {
    window: { cerler: app },
    performance: { now: () => now },
    document: { hidden: false, querySelector: () => hud },
    devicePixelRatio: 1,
  };
  runInNewContext(instrument, scope)();
  for (let i = 0; i <= hz; i++) {
    now = (1000 * i) / hz;
    app.tick(now);
  }
  const { descent } = scope.window.endMeasurement();
  assert.equal(rider.step, originalStep);
  assert.equal(descent.fps, hz);
  assert.equal(descent.frames, hz + 1);
  assert.equal(descent.browser.integrated, Number((20 * impact + 12 * (1 - impact)).toFixed(3)));
  return descent.browser;
}

for (const hz of [20, 24, 30, 60, 120]) {
  for (const time of [0.367, 0.4, 0.612, 0.739]) {
    const test = measure(hz, time);
    assert.equal(test.secondP95, 0);
    assert.ok(measure(hz, time, 1.03).secondP95 > 1, 'Detectar una distancia un 3 % mayor');
  }
}
const impact = measure(20, 0.367);
assert.ok(impact.endpointSecondP95 > 0.22);
assert.ok(impact.hudSecondP95 > 0);
console.log('Integración temporal · 5 cadencias, contacto dentro del paso y error de escala detectado');
