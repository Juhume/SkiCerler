// Se ejecuta sólo en Playwright. Mismo integrador, cámara, itinerario,
// mandos y tiempos en las tres variantes de la web compilada.
async ({ scene, pass, frames, warmup, iteration }) => {
  const app = window.cerler,
    renderer = app.render,
    layer = renderer.cloudLayer;
  const gl = renderer.gpu.getContext(),
    timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const next = () => new Promise((resolve) => window.originalFrame(resolve));
  if (!timer) throw Error('Sin consultas de GPU WebGL 2');
  const chair = scene === 'silla',
    turn = scene === 'giro',
    visual = pass === 'imagen';
  const medium = scene === 'ampriu';
  app.day.leave();
  app.freeSki = app.chase = app.stable = app.ghostEnabled = false;
  app.setQuality(medium ? 'media' : 'alta');
  app.setLight(chair ? 0 : turn ? 2 : 1);
  renderer.tune = () => {};
  let i;
  if (chair) {
    app.day.enter();
    app.day.select(
      app.day.options.find((x) => x.lift),
      true
    );
    app.day.up();
    app.day.seat(true);
    app.day.time = 48;
    app.day.ride.view(app.day);
    const p = app.rig.cam.position;
    app.dem.request(p.x, p.z, p.y - app.dem.get(p.x, p.z), renderer.quality, true);
    const end = performance.now() + 20000;
    while (app.dem.pending.size || app.dem.wanted.length) {
      if (performance.now() > end) throw Error('No terminan las teselas de la silla');
      await next();
    }
  } else {
    const id = medium ? 1290234898 : turn ? 27153891 : 27160513;
    if (app.course.def.id !== id) await app.selectCourse(id);
    app.mode = 'libre';
    app.chase = scene === 'cogulla';
    app.play(true);
    app.count = -1;
    const run = app.run;
    const offset = medium ? 63 : turn ? 968 : 80;
    run.place(offset, 70 / 3.6);
    run.tuck = 1;
    run.crouch = 0.66;
    run.clock = 20;
    run.ticks = 2400;
    run.next = run.course.gates.filter((b) => b.d < offset).length;
    app.input.advance = (s, dt) =>
      s.advance(dt, {
        steer: (turn ? 0.5 : 0.2) * Math.sin(i * 0.09),
        brake: 0,
        tuck: 1,
        jump: false,
      });
    if (turn) app.input.look = { id: 1 };
  }
  app.lastFrame = 1000;
  layer.lastLight = null;
  renderer.contact.lens.reset();
  const original = layer.render;
  const queries = [],
    rows = [],
    images = {},
    trace = [];
  // Sólo en la serie emparejada, tres historiales independientes dibujan
  // exactamente la misma cámara en el mismo contexto y rotan el orden.
  // Las series de escena siempre mantienen una sola capa.
  const paired = pass === 'pareja';
  const mode = new URLSearchParams(location.search).get('nubes');
  const layers = { [mode]: layer };
  const names = ['original', 'fija', 'adaptativa'];
  if (paired) {
    for (const name of names.slice(0, 2)) {
      const material = layer.mesh.material;
      const copy = new layer.constructor(renderer, '', material.vertexShader);
      copy.mesh.material.fragmentShader = material.fragmentShader;
      copy.refresh = name === 'fija' ? new layer.refresh.constructor(true) : null;
      layers[name] = copy;
    }
  }
  let active;
  if (pass === 'nubes' || paired)
    layer.render = function (...args) {
      let chosen;
      for (let j = 0; j < (paired ? 3 : 1); j++) {
        const name = paired ? names[(i + warmup + j + iteration) % 3] : mode;
        const candidate = layers[name];
        if (active) gl.beginQuery(timer.TIME_ELAPSED_EXT, active[name]);
        original.apply(candidate, args);
        if (active) gl.endQuery(timer.TIME_ELAPSED_EXT);
        if (candidate === layer) chosen = renderer.u.clouds.value;
      }
      renderer.u.clouds.value = chosen;
    };
  gl.getParameter(timer.GPU_DISJOINT_EXT);
  const camera = app.rig.cam;
  const start = Date.now();
  let prev = camera.quaternion.clone();
  try {
    for (i = -warmup; i < frames; i++) {
      await next();
      app.state.cut = i === -warmup || (visual && i === 68);
      app.state.photo = visual && i === 75;
      if (turn) {
        // El gesto desplaza la mirada con RideInput.glance, no modifica
        // la física ni la pose del esquiador. Incluye dos barridos bruscos.
        app.input.tilt = 0.75;
        app.input.pan =
          i < 20
            ? 0.002 * i
            : i < 28
              ? 0.04 + (i - 20) * 0.12
              : i < 40
                ? 1
                : i < 48
                  ? 1 - (i - 40) * 0.22
                  : -0.76;
        if (visual && i === 60) app.setLight(0);
      }
      active =
        i >= 0 && !visual
          ? Object.fromEntries((paired ? names : [mode]).map((k) => [k, gl.createQuery()]))
          : null;
      if (active) queries.push(active);
      if (active && pass === 'escena') gl.beginQuery(timer.TIME_ELAPSED_EXT, active[mode]);
      const time = performance.now();
      app.tick(1000 + ((i + warmup + 1) * 1000) / 60, false);
      const tickMs = performance.now() - time;
      if (active && pass === 'escena') gl.endQuery(timer.TIME_ELAPSED_EXT);
      if (!renderer.u.skyVolume.value || !layer.buffers) throw Error('Capa de vapor inactiva');
      if (pass === 'nubes' && layer.refresh) {
        trace.push([camera.clone(), renderer.u.windTime.value, !app.state.cut, layer.u.refreshSky.value]);
      }
      if (i >= 0) {
        const pos = camera.position;
        const row = {
          pose: [pos.x, pos.y, pos.z, ...camera.quaternion.toArray(), camera.fov, app.state.seconds],
          phase: layer.u.refreshSky.value,
          angle: camera.quaternion.angleTo(prev),
          age: layer.u.elapsedSky.value,
          tickMs,
        };
        if (paired)
          row.phases = Object.fromEntries(names.map((name) => [name, layers[name].u.refreshSky.value]));
        rows.push(row);
        if (
          visual &&
          [0, 13, 14, 20, 21, 24, 25, 28, 33, 34, 39, 41, 42, 46, 47, 49, 55, 59, 60, 68, 75].includes(i)
        )
          images[i] = renderer.canvas.toDataURL('image/png').split(',')[1];
      }
      prev.copy(camera.quaternion);
    }
    const deadline = performance.now() + 10000;
    for (const [j, group] of queries.entries()) {
      if (paired) rows[j].paired = {};
      for (const [key, query] of Object.entries(group)) {
        while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          if (performance.now() > deadline) throw Error('Consulta de GPU caducada');
          await next();
        }
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (paired) rows[j].paired[key] = ms;
        else rows[j].gpuMs = ms;
      }
    }
    if (gl.getParameter(timer.GPU_DISJOINT_EXT) || gl.getError()) throw Error('Medición de GPU inválida');
    const end = Date.now();

    // Repetir sólo la decisión en CPU para resolver tiempos inferiores a
    // un tic del reloj. La cámara y el viento proceden del recorrido real.
    let policyUs = null;
    if (trace.length) {
      const policy = new layer.refresh.constructor(layer.refresh.fixed);
      const history = {};
      function replay(check) {
        for (const [cam, time, valid, expected] of trace) {
          const phase = policy.select(history, renderer, cam, time, valid);
          if (check && phase !== expected) throw Error('La política difiere al reproducir la trayectoria');
          if (phase !== 4) {
            history.origin = cam.position;
            history.lastTime = time;
          }
        }
      }
      replay(true);
      for (let j = 0; j < 100; j++) replay(false);
      const t = performance.now();
      for (let j = 0; j < 500; j++) replay(false);
      policyUs = (1000 * (performance.now() - t)) / (500 * trace.length);
    }
    return {
      start,
      end,
      scene,
      pass,
      warmup,
      rows,
      images,
      policyUs,
      size: [renderer.canvas.width, renderer.canvas.height],
      clouds: [layer.buffers[0].width, layer.buffers[0].height],
      light: renderer.lighting.id,
      quality: renderer.quality,
      lift: chair ? app.day.selected.name : null,
    };
  } finally {
    layer.render = original;
    for (const group of queries) for (const query of Object.values(group)) gl.deleteQuery(query);
    if (paired)
      for (const copy of [layers.original, layers.fija]) {
        copy.buffers?.forEach((b) => b.dispose());
        copy.mesh.geometry.dispose();
        copy.mesh.material.dispose();
      }
  }
};
