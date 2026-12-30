import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { PerspectiveCamera } from 'three';
import { LIGHTS } from '../fuentes/luz.js';

const hooks = registerHooks({
  load(url, context, next) {
    if (!url.endsWith('.glsl')) return next(url, context);
    const text = readFileSync(new URL(url), 'utf8');
    return { format: 'module', source: 'export default ' + JSON.stringify(text), shortCircuit: true };
  },
});
const { CloudLayer } = await import('../fuentes/nubes.js');
hooks.deregister();

function make(mode, width = 1280, y = 2060) {
  const renderer = {
    lighting: LIGHTS[1],
    canvas: { width, height: (width * 9) / 16 },
    u: {
      detailLevel: { value: 2 },
      windTime: { value: 0 },
      cloudiness: { value: 0 },
      skyVolume: { value: false },
      clouds: { value: null },
    },
    gpu: {
      getRenderTarget() {
        return this.current;
      },
      setRenderTarget(target) {
        this.current = target;
      },
      render() {
        assert.notEqual(layer.u.history.value, this.current.texture);
      },
    },
  };
  globalThis.location = { search: '?nubes=' + mode };
  const layer = new CloudLayer(renderer, '', '');
  delete globalThis.location;
  const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 31000);
  camera.position.set(0, y, 0);
  const state = { skiing: true, style: 1 };
  function tick(dt = 1 / 60) {
    renderer.u.windTime.value += dt;
    camera.updateMatrixWorld(true);
    layer.render(renderer, camera, state);
    assert.equal(renderer.gpu.current, undefined);
    return layer.u.refreshSky.value;
  }
  return { renderer, layer, camera, state, tick };
}

for (const mode of ['original', 'fija', 'adaptativa']) {
  const { renderer, layer, camera, state, tick } = make(mode);
  assert.deepEqual(
    Array.from({ length: 5 }, () => tick()),
    [-1, 0, 1, 2, 3]
  );
  const anchor = layer.buffers[1],
    time = layer.lastTime;
  const phases = [];
  let skips = 0,
    prior = 3;
  for (let n = 0; n < 180; n++) {
    camera.position.x += 0.07;
    const phase = tick();
    if (phase === 4) {
      skips++;
      if (mode === 'adaptativa') prior = (prior + 1) % 4;
      assert.equal(renderer.u.clouds.value, layer.buffers[0].texture);
      if (!n) {
        assert.equal(layer.buffers[1], anchor);
        assert.equal(layer.lastTime, time);
      }
    } else {
      assert.equal(phase, (prior + 1) % 4);
      prior = phase;
      assert.equal(renderer.u.clouds.value, layer.buffers[1].texture);
    }
    if (mode === 'adaptativa')
      assert.ok(renderer.u.windTime.value - Math.min(...layer.refresh.refreshed) <= 0.15);
    phases.push(phase);
  }
  if (mode === 'original') assert.equal(skips, 0);
  if (mode === 'fija') assert.equal(skips, 90);
  if (mode === 'adaptativa') {
    assert.ok(skips > 0);
    assert.ok(!phases.join('').includes('444'));
  }
  for (const key of ['still', 'cut', 'photo']) {
    state[key] = true;
    assert.equal(tick(), -1);
    if (key !== 'still') assert.equal(layer.u.retention.value, 0);
    state[key] = false;
  }
  renderer.lighting = LIGHTS[2];
  assert.equal(tick(), -1);
  renderer.canvas.width *= 0.5;
  assert.equal(tick(), -1);
  assert.equal(tick(0.5), -1);
  camera.position.x += 90;
  assert.equal(tick(), -1);
  renderer.u.cloudiness.value = 1;
  tick();
  assert.equal(layer.buffers, null);
  assert.equal(renderer.u.clouds.value, null);
  renderer.u.cloudiness.value = 0;
  assert.equal(tick(), -1);
  state.skiing = false;
  assert.equal(tick(), -1);
  state.riding = true;
  assert.equal(tick(), 0);
  renderer.u.detailLevel.value = 0;
  tick();
  assert.equal(renderer.u.skyVolume.value, false);
  console.log(mode, skips, 'reproyecciones sin actualizar el historial en 180 fotogramas suaves');
}

// Mismo instante tras calentar las cuatro fases. Un giro rápido, el
// teleobjetivo, una traslación grande o entrar en la capa impiden diferir.
function decision({ width, y, turn = 0, move = 0, zoom = 1, dt, backlight = false } = {}) {
  const { camera, tick } = make('adaptativa', width, y);
  if (backlight) camera.lookAt(camera.position.clone().add(LIGHTS[1].sun));
  for (let i = 0; i < 5; i++) tick();
  camera.rotateY(turn);
  camera.position.x += move;
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  return tick(dt);
}
assert.equal(decision(), 4);
for (const change of [{ turn: 0.21 }, { zoom: 1.04 }, { move: 5 }, { y: 3450 }, { dt: 0.11 }])
  assert.equal(decision(change), 0);
assert.equal(decision({ width: 900, turn: 0.012 }), 4);
assert.equal(decision({ width: 2200, turn: 0.012 }), 0);

assert.equal(decision({ turn: 0.01 }), 4);
assert.equal(decision({ turn: 0.01, backlight: true }), 0);
{
  const { tick } = make('adaptativa');
  for (let n = 0; n < 60; n++) assert.notEqual(tick(1 / 30), 4);
}
{
  const { layer, renderer, tick } = make('adaptativa');
  for (let n = 0; n < 5; n++) tick();
  renderer.exportOffset = [0.1, 0.2];
  assert.notEqual(tick(), 4);
  assert.equal(layer.u.phaseSky.value, 0.6);
}
