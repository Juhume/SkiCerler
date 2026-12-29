import assert from 'node:assert/strict';
import { TrailNetwork } from '../fuentes/red.js';
import { dibujarRecorrido } from '../fuentes/recorrido.js';
import { catalogo } from '../fuentes/catalogo.js';
import fichas from '../datos/catalogo.json' with { type: 'json' };
import references from '../datos/referencias.json' with { type: 'json' };
import profiles from '../datos/perfiles.json' with { type: 'json' };
import resort from '../datos/estacion.json' with { type: 'json' };

const network = new TrailNetwork({ paths: references.paths, profiles, resort });
assert.equal(network.routes.length, 76);
assert.equal(network.lifts.length, 9);

// El contexto anota dónde se sitúan el relieve, los ejes, los círculos de
// terminal y los textos. La proyección de la prueba sale de la imagen de fondo.
function render(w, h, data, hechos, foco = '') {
  const traces = [],
    labels = [],
    marks = [];
  const image = { width: 960, height: 780 };
  const c = {
    path: [],
    dash: [],
    save() {},
    restore() {},
    closePath() {},
    fillRect() {},
    roundRect() {},
    fill() {},
    strokeText() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    setTransform(...args) {
      this.transform = args;
    },
    drawImage(source, left, top, width, height) {
      assert.equal(source, image);
      assert.ok(Math.abs(width / 8000 - height / 6500) < 1e-10);
      this.project = ([x, z]) => [left + ((x + 4000) * width) / 8000, top + ((z + 3250) * height) / 6500];
    },
    beginPath() {
      this.path = [];
    },
    moveTo(x, y) {
      this.path.push([[x, y]]);
    },
    lineTo(x, y) {
      this.path.at(-1).push([x, y]);
    },
    setLineDash(dash) {
      this.dash = dash;
    },
    arc(x, y) {
      marks.push([x, y]);
    },
    stroke() {
      if (!['#0765d9', '#31516b', '#718ba1', '#f44923'].includes(this.strokeStyle)) return;
      for (const points of this.path)
        traces.push({ points, dashed: this.dash.length > 0, ink: this.strokeStyle });
    },
    measureText(text) {
      return { width: text.length * parseFloat(this.font.split(' ')[1]) * 0.52 };
    },
    fillText(text, x, y) {
      const rx = this.measureText(text).width / 2,
        ry = parseFloat(this.font.split(' ')[1]) / 2;
      assert.ok(x - rx >= 0 && y - ry >= 0 && x + rx <= w && y + ry <= h, text);
      for (const q of labels)
        assert.ok(Math.abs(x - q.x) >= rx + q.rx || Math.abs(y - q.y) >= ry + q.ry, q.text + ' / ' + text);
      labels.push({ text, x, y, rx, ry });
    },
  };
  const canvas = {
    width: w,
    height: h,
    style: {},
    get clientWidth() {
      return parseFloat(this.style.width) || this.width;
    },
    get clientHeight() {
      return parseFloat(this.style.height) || this.height;
    },
    getContext: () => c,
  };
  const pick = dibujarRecorrido(canvas, image, data, hechos, foco);
  assert.deepEqual(c.transform, [2, 0, 0, 2, 0, 0]);
  assert.ok(canvas.width >= w * 2 && canvas.height >= h * 2);
  assert.equal(canvas.clientWidth, w);
  assert.equal(canvas.clientHeight, h);
  if (data.lifts.length) {
    assert.ok(labels.length >= 6);
    for (const base of ['El Molino', 'Ampriu', 'Cota 2000'])
      assert.ok(
        labels.some((label) => label.text === base),
        base + ' · ' + foco
      );
  }
  if (foco && data.byKey.get(foco)?.line?.length > 1)
    assert.ok(
      labels.some((label) => label.text === data.byKey.get(foco).name),
      foco
    );
  function at(p) {
    const [x, y] = c.project(p);
    return pick(x / w, y / h);
  }
  return { at, pick, traces, marks, project: c.project, labels };
}

function check(data, w, h) {
  const items = [...data.routes, ...data.lifts].filter((item) => item.line?.length > 1);
  const done = new Set(items.map((item) => item.key));
  const first = render(w, h, data, new Set());
  const last = render(w, h, data, done);
  const partly = new Set(items.filter((item, i) => i % 3 === 0).map((item) => item.key));
  for (const [view, all] of [
    [first, false],
    [last, true],
  ]) {
    const { marks, project, pick } = view;
    const tracks = view.traces;
    assert.equal(tracks.length, items.length);
    assert.equal(tracks.filter((a) => a.dashed).length, 9);
    assert.equal(marks.length, 18);
    for (const [u, v] of [
      [0, 0],
      [1, 1],
      [0.7, 0.15],
      [NaN, 0.5],
      [0.5, -1],
    ])
      assert.equal(pick(u, v), null);
    for (const [i, item] of items.entries()) {
      const path = tracks[i];
      assert.equal(path.dashed, !!item.lift);
      assert.equal(path.ink === '#0765d9', all);
      for (let j = 0; j < item.line.length; j++) {
        const [x, y] = project(item.line[j]);
        const [u, v] = path.points[j];
        assert.ok(Math.abs(x - u) + Math.abs(y - v) < 1e-8);
        assert.ok(x > 0 && x < w && y > 0 && y < h);
      }
    }
  }
  const selected = new Map([['', first.at]]);
  for (const item of items) {
    const { at, traces } = render(w, h, data, partly, item.key);
    selected.set(item.key, at);
    const focus = traces.filter((p) => p.ink === '#f44923');
    assert.equal(focus.length, 1);
    assert.equal(focus[0].dashed, !!item.lift);
    assert.equal(focus[0].points.length, item.line.length);
  }
  // En un eje compartido un segundo toque tras repintar debe permitir
  // elegir la siguiente alternativa, incluso cuando sólo cambia el origen.
  for (const item of items) {
    const i = Math.floor(item.line.length / 2);
    const [x, z] = item.line[i],
      [u, v] = item.line[i - 1];
    const p = [(x + u) / 2, (z + v) / 2];
    let key = '';
    const seen = new Set();
    do {
      seen.add(key);
      key = selected.get(key)(p);
      assert.ok(data.byKey.has(key));
    } while (!seen.has(key));
    assert.ok(seen.has(item.key), item.key);
  }
}
// Los ejes de temporada pueden tener sólo dos vértices y carecer de estación.
const routes = catalogo(references.paths);
const { lifts, stops } = network;
const season = { lifts, stops, routes, byKey: new Map([...lifts, ...routes].map((p) => [p.key, p])) };
assert.equal(routes.length, fichas.filter((p) => p.sections.length).length);
assert.equal(season.byKey.size, routes.length + lifts.length);
for (const [w, h] of [
  [620, 390],
  [330, 240],
]) {
  check(network, w, h);
  check(season, w, h);
}
// No fabricar una línea ni un punto seleccionable a falta de geometría.
const missing = { key: 'pendiente', line: [], name: 'Sin eje' };
const empty = { stops: {}, routes: [missing], lifts: [], byKey: new Map([[missing.key, missing]]) };
const view = render(330, 240, empty, new Set([missing.key]), missing.key);
assert.equal(view.traces.length, 0);
assert.equal(view.pick(0.5, 0.5), null);
assert.ok(!view.labels.some((q) => q.text === missing.name));
console.log(
  'Mapa de Cerler ·',
  routes.length,
  'descensos de temporada, 76 rutas de Jornada y 9 remontes seleccionables en escritorio y móvil.'
);
